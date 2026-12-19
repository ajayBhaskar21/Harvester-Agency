import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import { localDateStr, syncDay } from './services/activitySheet.js';

// Manual run: npm run sync-sheet [-- YYYY-MM-DD] [--force]
const args = process.argv.slice(2);
const dateArg = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
const date = dateArg || localDateStr();
const force = args.includes('--force');

try {
  await connectDB();
  const result = await syncDay(date, { force });
  console.log('[sheet]', JSON.stringify(result));
  await mongoose.disconnect();
  process.exit(0);
} catch (err) {
  console.error('[sheet] sync failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
}
