import app from '../server/src/app.js';
import { ensureDb } from '../server/src/config/db.js';
import { ensureAdmin } from '../server/src/ensureAdmin.js';

let adminChecked = false;

// Vercel function: all /api/* requests (except the cron job) come here.
export default async function handler(req, res) {
  await ensureDb();
  if (!adminChecked) {
    await ensureAdmin();
    adminChecked = true;
  }
  return app(req, res);
}
