import bcrypt from 'bcryptjs';
import User from './models/User.js';

// Creates the first account from ADMIN_NAME / ADMIN_PHONE / ADMIN_PASSWORD when it does not exist.
// The first account is the super admin. No demo data is created.
export async function ensureAdmin() {
  const phone = process.env.ADMIN_PHONE?.trim();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME || 'Agency Admin';
  const userCount = await User.estimatedDocumentCount();
  if (!phone || !password) {
    if (userCount === 0) {
      throw new Error('ADMIN_PHONE and ADMIN_PASSWORD must be set before initializing an empty database.');
    }
    return null;
  }

  const existing = await User.findOne({ phone });
  if (existing) {
    // One-time promotion so the owner can open the super admin portal.
    const hasSuper = await User.findOne({ role: 'SUPERADMIN' }).select('_id').lean();
    if (!hasSuper && existing.role !== 'SUPERADMIN') {
      existing.role = 'SUPERADMIN';
      await existing.save();
      console.log(`[admin] Promoted ${phone} to super admin.`);
    }
    return existing;
  }
  const passwordHash = await bcrypt.hash(password, 10);
  const isFirst = userCount === 0;
  const admin = await User.create({ name, phone, passwordHash, role: isFirst ? 'SUPERADMIN' : 'ADMIN' });
  console.log(`[admin] Admin account created: phone ${phone} (${isFirst ? 'super admin' : 'admin'})`);
  return admin;
}
