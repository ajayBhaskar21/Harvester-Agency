import 'dotenv/config';
import app from './app.js';
import { connectDB } from './config/db.js';
import { ensureAdmin } from './ensureAdmin.js';
import { startActivitySheetScheduler } from './services/activitySheet.js';

async function start() {
  await connectDB();
  await ensureAdmin();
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
