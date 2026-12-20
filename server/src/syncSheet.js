import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import { localDateStr, syncDay } from './services/activitySheet.js';
import User from './models/User.js';

// Manual run: npm run sync-sheet [-- YYYY-MM-DD] [--force] [--phone 98765xxxxx]
const args = process.argv.slice(2);
const dateArg = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
const date = dateArg || localDateStr();
const force = args.includes('--force');
const phoneArg = args[args.indexOf('--phone') + 1];
const phone = args.includes('--phone') && phoneArg ? phoneArg : process.env.ADMIN_PHONE;

try {
  await connectDB();
  const user = phone
    ? await User.findOne({ phone })
    : await User.findOne().sort({ createdAt: 1 });
  if (!user) {
    throw new Error('No admin user found. Create one first (see README).');
  }
  const result = await syncDay(date, { force, ownerId: user._id });
  console.log('[sheet]', JSON.stringify(result));
  await mongoose.disconnect();
  process.exit(0);
} catch (err) {
  console.error('[sheet] sync failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
}
