import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import User from './models/User.js';

const [name, phone, password] = process.argv.slice(2);
if (!name || !phone || !password) {
  console.error('Usage: node src/addAdmin.js "Name" "9876500009" "password"');
  process.exit(1);
}

await connectDB();
if (await User.findOne({ phone })) {
  console.error('A user with this phone already exists.');
  process.exit(1);
}
const passwordHash = await bcrypt.hash(password, 10);
await User.create({ name, phone, passwordHash, role: 'ADMIN' });
console.log(`Admin created: ${name} (${phone})`);
await mongoose.disconnect();