import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { connectDB, usingMemoryDb } from './config/db.js';
import { ensureSeed } from './seed.js';
import { HttpError, requireAuth } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import farmersRoutes from './routes/farmers.js';
import machinesRoutes from './routes/machines.js';
import harvestRecordsRoutes from './routes/harvestRecords.js';
import settlementsRoutes from './routes/settlements.js';
import expensesRoutes from './routes/expenses.js';
import activityLogRoutes from './routes/activityLog.js';
import { startActivitySheetScheduler } from './services/activitySheet.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) return cb(null, true);
      return cb(null, true); // allow other local origins (e.g. Vite preview ports) in dev
    },
  })
);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', database: usingMemoryDb() ? 'in-memory' : 'mongodb', time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', requireAuth, dashboardRoutes);
app.use('/api/farmers', requireAuth, farmersRoutes);
app.use('/api/machines', requireAuth, machinesRoutes);
app.use('/api/harvest-records', requireAuth, harvestRecordsRoutes);
app.use('/api/machine-settlements', requireAuth, settlementsRoutes);
app.use('/api/expenses', requireAuth, expensesRoutes);
app.use('/api/activity-log', requireAuth, activityLogRoutes);

app.use('/api', (req, res) => res.status(404).json({ message: `API route not found: ${req.method} ${req.originalUrl}` }));

// Serve the built frontend when it exists (single-service deployment).
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(path.join(clientDist, 'index.html'))) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

// Central error handler
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof HttpError) return res.status(err.status).json({ message: err.message, details: err.details });
  if (err?.name === 'ValidationError') {
    const first = Object.values(err.errors || {})[0];
    return res.status(400).json({ message: first?.message || 'Validation failed.' });
  }
  if (err?.name === 'CastError') return res.status(400).json({ message: `Invalid value for ${err.path}.` });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ message: 'Request body is not valid JSON.' });
  if (err?.code === 11000) return res.status(409).json({ message: 'Duplicate value: ' + Object.keys(err.keyValue || {}).join(', ') });
  console.error('[error]', err);
  return res.status(500).json({ message: 'Something went wrong on the server.' });
});

async function start() {
  await connectDB();
  await ensureSeed();
  const envPort = Number(process.env.PORT);
  const port = Number.isFinite(envPort) && envPort > 0 ? envPort : 5000;
  const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  app.listen(port, host, () => {
    console.log(`[server] API listening on http://${host}:${port}`);
    console.log(`[server] Login: phone ${process.env.ADMIN_PHONE || '9876543210'} / password ${process.env.ADMIN_PASSWORD || 'admin123'}`);
  });
  startActivitySheetScheduler();
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
