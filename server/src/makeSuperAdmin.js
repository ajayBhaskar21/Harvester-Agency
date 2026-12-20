import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import User from './models/User.js';

const [phone] = process.argv.slice(2);
if (!phone) {
  console.error('Usage: npm run make-superadmin -- 9876500009');
  process.exit(1);
}

await connectDB();
const clean = String(phone).replace(/\D/g, '');
const user = await User.findOne({ phone: { $in: [clean, '91' + clean] } });
if (!user) {
  console.error('No user found with this phone number.');
  await mongoose.disconnect();
  process.exit(1);
}
user.role = 'SUPERADMIN';
await user.save();
console.log(`Super admin: ${user.name} (${user.phone})`);
await mongoose.disconnect();
