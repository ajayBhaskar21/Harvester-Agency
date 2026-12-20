import bcrypt from 'bcryptjs';
import User from './models/User.js';

// Creates the first admin from ADMIN_NAME / ADMIN_PHONE / ADMIN_PASSWORD when it does not exist.
// No demo data is created.
export async function ensureAdmin() {
  const phone = process.env.ADMIN_PHONE || '9876543210';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  const name = process.env.ADMIN_NAME || 'Agency Admin';
  const existing = await User.findOne({ phone });
  if (existing) return existing;
  const passwordHash = await bcrypt.hash(password, 10);
  const admin = await User.create({ name, phone, passwordHash, role: 'ADMIN' });
  console.log(`[admin] Admin account created: phone ${phone}`);
  return admin;
}
