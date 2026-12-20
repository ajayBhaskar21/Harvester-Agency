import express from 'express';
import cors from 'cors';
import { ensureDb, usingMemoryDb } from './config/db.js';
import { ensureAdmin } from './ensureAdmin.js';
import { HttpError, requireAuth, requireSuperAdmin } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import farmersRoutes from './routes/farmers.js';
import machinesRoutes from './routes/machines.js';
import harvestRecordsRoutes from './routes/harvestRecords.js';
import settlementsRoutes from './routes/settlements.js';
import expensesRoutes from './routes/expenses.js';
import activityLogRoutes from './routes/activityLog.js';
import cronRoutes from './routes/cron.js';
import superAdminRoutes from './routes/superadmin.js';

const app = express();
app.use(express.json({ limit: '1mb' }));

// Connect to MongoDB and make sure the first admin exists.
// This runs once per server start (local) or per function instance (Vercel).
let initPromise = null;
app.use((req, res, next) => {
  if (!initPromise) {
    initPromise = (async () => {
      await ensureDb();
      await ensureAdmin();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  initPromise.then(() => next(), next);
});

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
app.use('/api/superadmin', requireAuth, requireSuperAdmin, superAdminRoutes);
app.use('/api/cron', cronRoutes);

app.use('/api', (req, res) => res.status(404).json({ message: `API route not found: ${req.method} ${req.originalUrl}` }));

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

export default app;
