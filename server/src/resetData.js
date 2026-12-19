import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB, usingMemoryDb } from './config/db.js';

// Deletes all data except admin user accounts.
// Run: npm run reset-data (from the server folder)
export async function resetData() {
  await connectDB();
  if (usingMemoryDb()) {
    throw new Error('Connected to the in-memory database, not MongoDB. Check MONGODB_URI in server/.env.');
  }
  const db = mongoose.connection.db;
  const collections = await db.listCollections().toArray();
  let deleted = 0;
  for (const c of collections) {
    if (c.name === 'users') continue;
    const res = await db.collection(c.name).deleteMany({});
    deleted += res.deletedCount;
    console.log(`[reset] ${c.name}: deleted ${res.deletedCount}`);
  }
  const users = db.collection('users');
  const nonAdmin = await users.deleteMany({ role: { $ne: 'ADMIN' } });
  deleted += nonAdmin.deletedCount;
  const kept = await users.countDocuments({ role: 'ADMIN' });
  console.log(`[reset] users: kept ${kept} admin, deleted ${nonAdmin.deletedCount} other`);
  console.log(`[reset] done. Total deleted documents: ${deleted}`);
  return { deleted, keptAdmins: kept };
}

const isDirectRun = process.argv[1] && String(process.argv[1]).replace(/\\/g, '/').endsWith('src/resetData.js');
if (isDirectRun) {
  try {
    await resetData();
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('[reset] failed:', err.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
}
