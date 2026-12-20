import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import User from './models/User.js';

// One-time migration: give every existing document an owner.
// Existing data belongs to the first admin (ADMIN_PHONE in server/.env, else the oldest user).
// Also drops the old global unique indexes that would block per-admin record codes and daily syncs.
// Run: npm run migrate-owners (from the server folder)

const COLLECTIONS = [
  'farmers',
  'machines',
  'harvestRecords',
  'expenses',
  'farmerPayments',
  'machineSettlements',
  'sheetSyncs',
];

async function primaryAdmin() {
  const phone = String(process.env.ADMIN_PHONE || '').trim();
  if (phone) {
    const byPhone = await User.findOne({ phone });
    if (byPhone) return byPhone;
  }
  return User.findOne().sort({ createdAt: 1 });
}

export async function migrateOwners() {
  await connectDB();
  const admin = await primaryAdmin();
  if (!admin) {
    throw new Error('No admin user found. Start the server once so ADMIN_* creates the first admin.');
  }
  console.log(`[migrate] Existing data goes to: ${admin.name} (${admin.phone})`);

  const db = mongoose.connection.db;
  for (const name of COLLECTIONS) {
    const col = db.collection(name);
    const res = await col.updateMany({ owner: { $exists: false } }, { $set: { owner: admin._id } });
    console.log(`[migrate] ${name}: ${res.modifiedCount} document(s) updated`);
  }

  const dropIfExists = async (collection, index) => {
    try {
      await db.collection(collection).dropIndex(index);
      console.log(`[migrate] dropped old index ${collection}.${index}`);
    } catch (err) {
      if (err?.codeName !== 'IndexNotFound' && err?.code !== 27) throw err;
    }
  };
  await dropIfExists('harvestRecords', 'recordCode_1');
  await dropIfExists('sheetSyncs', 'date_1');

  // Build the new per-admin indexes now.
  const models = await Promise.all([
    import('./models/Farmer.js'),
    import('./models/Machine.js'),
    import('./models/HarvestRecord.js'),
    import('./models/Expense.js'),
    import('./models/FarmerPayment.js'),
    import('./models/MachineSettlement.js'),
    import('./models/SheetSync.js'),
  ]);
  for (const mod of models) await mod.default.syncIndexes();

  console.log('[migrate] done.');
}

const isDirectRun = process.argv[1] && String(process.argv[1]).replace(/\\/g, '/').endsWith('src/migrateOwners.js');
if (isDirectRun) {
  try {
    await migrateOwners();
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('[migrate] failed:', err.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
}
