import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from './models/User.js';
import Farmer from './models/Farmer.js';
import Machine from './models/Machine.js';
import HarvestRecord from './models/HarvestRecord.js';
import FarmerPayment from './models/FarmerPayment.js';
import MachineSettlement from './models/MachineSettlement.js';
import Expense from './models/Expense.js';
import {
  buildWhatsAppMessage,
  computeFarmerTotal,
  computeMachineTotal,
  nextRecordCode,
  paymentStatusFor,
  recalcFarmer,
  round2,
  syncSettlement,
} from './utils/helpers.js';

const daysAgo = (n, hour = 11) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d;
};

export async function ensureAdmin() {
  const phone = process.env.ADMIN_PHONE || '9876543210';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  const name = process.env.ADMIN_NAME || 'Agency Admin';
  let admin = await User.findOne({ phone });
  if (!admin) {
    const passwordHash = await bcrypt.hash(password, 10);
    admin = await User.create({ name, phone, passwordHash, role: 'ADMIN' });
    console.log(`[seed] Admin account created: phone ${phone} / password ${password}`);
  }
  return admin;
}

async function addWhatsApp(record, farmer, machine, messageType) {
  const total = round2(record.totalFarmerAmount);
  const paid = round2(record.farmerPaidAmount);
  const pending = round2(record.farmerPendingAmount);
  const messageContent = buildWhatsAppMessage({ farmer, record, machine, total, paid, pending });
  record.whatsappMessages.push({
    messageType,
    messageContent,
    amount: total,
    paidAmount: paid,
    pendingAmount: pending,
    deliveryStatus: 'LINK_OPENED',
    openedAt: new Date(),
  });
  await record.save();
}

async function addPayment(record, admin, amount, method, paidAt, referenceNote = '') {
  await FarmerPayment.create({
    owner: record.owner,
    harvestRecord: record._id,
    farmer: record.farmer,
    amount,
    method,
    paidAt,
    referenceNote,
    idempotencyKey: crypto.randomUUID(),
    recordedBy: admin._id,
  });
  record.farmerPaidAmount = round2(record.farmerPaidAmount + amount);
  record.farmerPendingAmount = round2(Math.max(0, record.totalFarmerAmount - record.farmerPaidAmount));
  record.paymentStatus = paymentStatusFor(record.totalFarmerAmount, record.farmerPaidAmount);
  await record.save();
  await recalcFarmer(record.farmer);
}

async function seedDemo(admin) {
  const [m1, m2, m3] = await Machine.insertMany([
    {
      name: 'Green Harvester 01',
      registrationNumber: 'MH-12-HV-1001',
      type: 'Combine Harvester',
      ownership: 'AGENCY',
      pricingType: 'PER_ACRE',
      rate: 1800,
      status: 'AVAILABLE',
      notes: 'Agency-owned combine harvester.',
    },
    {
      name: 'Soybean King 02',
      registrationNumber: 'MH-12-HV-2002',
      type: 'Combine Harvester',
      ownership: 'RENTED',
      ownerName: 'Suresh Patil',
      ownerPhone: '9822012345',
      pricingType: 'PER_ACRE',
      rate: 1500,
      status: 'AVAILABLE',
      notes: 'Rented from Suresh Patil. Agency pays diesel and repairs.',
    },
    {
      name: 'Wheat Master 03',
      registrationNumber: 'MH-12-HV-3003',
      type: 'Harvester',
      ownership: 'RENTED',
      ownerName: 'Ramesh Jadhav',
      ownerPhone: '9822098765',
      pricingType: 'PER_DAY',
      rate: 12000,
      status: 'IN_USE',
      notes: 'Rented from Ramesh Jadhav (per day rate).',
    },
  ].map((doc) => ({ ...doc, owner: admin._id })));

  const [f1, f2, f3, f4] = await Farmer.insertMany([
    { name: 'Ramesh Pawar', phone: '9876500001', village: 'Shirur' },
    { name: 'Sunita Deshmukh', phone: '9876500002', village: 'Baramati' },
    { name: 'Ganesh Shinde', phone: '9876500003', village: 'Indapur' },
    { name: 'Kavita More', phone: '9876500004', village: 'Daund' },
  ].map((doc) => ({ ...doc, owner: admin._id })));

  await Expense.insertMany([
    { machine: m2._id, category: 'DIESEL', amount: 1500, expenseDate: daysAgo(15), description: 'Diesel for harvesting at Baramati' },
    { machine: m2._id, category: 'REPAIRS', amount: 1500, expenseDate: daysAgo(10), description: 'Cutter bar repair' },
    { machine: m3._id, category: 'DRIVER', amount: 2000, expenseDate: daysAgo(5), description: 'Driver charges' },
    { machine: m3._id, category: 'DIESEL', amount: 1200, expenseDate: daysAgo(4), description: 'Diesel refill' },
    { machine: m1._id, category: 'DIESEL', amount: 1800, expenseDate: daysAgo(30), description: 'Diesel for agency harvester' },
    { machine: m1._id, category: 'MAINTENANCE', amount: 2500, expenseDate: daysAgo(10), description: 'Regular service' },
  ].map((doc) => ({ ...doc, owner: admin._id })));

  async function createRecord({ farmer, machine, daysAgo: ago, acres, farmerPricingType, farmerRate, machinePricingType, machineRate, remarks = '' }) {
    const recordCode = await nextRecordCode(admin._id);
    const totalFarmerAmount = computeFarmerTotal(acres, farmerPricingType, farmerRate);
    const totalMachineAmount = computeMachineTotal(acres, machinePricingType, machineRate, machine.ownership);
    const record = await HarvestRecord.create({
      owner: admin._id,
      recordCode,
      farmer: farmer._id,
      machine: machine._id,
      harvestDate: daysAgo(ago),
      acres,
      farmerPricingType,
      farmerRate,
      totalFarmerAmount,
      machinePricingType,
      machineRate,
      totalMachineAmount,
      farmerPaidAmount: 0,
      farmerPendingAmount: totalFarmerAmount,
      paymentStatus: 'UNPAID',
      recordStatus: 'OPEN',
      remarks,
    });
    await recalcFarmer(farmer._id);
    await syncSettlement(machine._id);
    return record;
  }

  // HR001 — agency machine, paid in full, closed as settled
  const r1 = await createRecord({ farmer: f1, machine: m1, daysAgo: 35, acres: 4, farmerPricingType: 'PER_ACRE', farmerRate: 1800, machinePricingType: 'PER_ACRE', machineRate: 1800, remarks: 'Paid by cash after harvest' });
  await addWhatsApp(r1, f1, m1, 'INITIAL');
  await addPayment(r1, admin, 7200, 'CASH', daysAgo(34));
  r1.recordStatus = 'CLOSED';
  r1.closeReason = 'SETTLED';
  r1.closedAt = daysAgo(34);
  await r1.save();
  await recalcFarmer(f1._id);

  // HR002 — rented machine, partial payment, reminder sent
  const r2 = await createRecord({ farmer: f2, machine: m2, daysAgo: 20, acres: 6, farmerPricingType: 'PER_ACRE', farmerRate: 2000, machinePricingType: 'PER_ACRE', machineRate: 1500 });
  await addWhatsApp(r2, f2, m2, 'INITIAL');
  await addPayment(r2, admin, 6000, 'UPI', daysAgo(12), 'UPI ref 4821');
  await addWhatsApp(r2, f2, m2, 'REMINDER');

  // HR003 — rented machine, unpaid
  const r3 = await createRecord({ farmer: f3, machine: m2, daysAgo: 12, acres: 5, farmerPricingType: 'FIXED', farmerRate: 8000, machinePricingType: 'PER_ACRE', machineRate: 1500 });
  await addWhatsApp(r3, f3, m2, 'INITIAL');

  // HR004 — rented machine (per day), paid in full, still open
  const r4 = await createRecord({ farmer: f4, machine: m3, daysAgo: 6, acres: 8, farmerPricingType: 'PER_ACRE', farmerRate: 2000, machinePricingType: 'PER_DAY', machineRate: 12000, remarks: 'Full payment received, close the record after review' });
  await addWhatsApp(r4, f4, m3, 'INITIAL');
  await addPayment(r4, admin, 16000, 'BANK', daysAgo(2), 'NEFT transfer');

  // HR005 — rented machine, partial payment
  const r5 = await createRecord({ farmer: f1, machine: m3, daysAgo: 4, acres: 3, farmerPricingType: 'PER_ACRE', farmerRate: 1900, machinePricingType: 'FIXED', machineRate: 6000 });
  await addWhatsApp(r5, f1, m3, 'INITIAL');
  await addPayment(r5, admin, 2000, 'CASH', daysAgo(3));
  await addWhatsApp(r5, f1, m3, 'REMINDER');

  // HR006 — agency machine, unpaid
  const r6 = await createRecord({ farmer: f2, machine: m1, daysAgo: 2, acres: 5, farmerPricingType: 'PER_ACRE', farmerRate: 1800, machinePricingType: 'PER_ACRE', machineRate: 1800 });
  await addWhatsApp(r6, f2, m1, 'INITIAL');

  // Owner payout to Suresh Patil (Harvester 02): partial payout
  const s2 = await MachineSettlement.findOne({ machine: m2._id });
  if (s2) {
    s2.payments.push({ amount: 5000, method: 'CASH', paidAt: daysAgo(8), note: 'Part payment to owner' });
    s2.paidAmount = round2(s2.paidAmount + 5000);
    s2.pendingAmount = round2(s2.netPayable - s2.paidAmount);
    s2.status = s2.pendingAmount <= 0.005 ? 'SETTLED' : 'PARTIAL';
    await s2.save();
  }

  console.log('[seed] Demo data created: 3 machines, 4 farmers, 6 harvest records, expenses, payments and settlements.');
}

export async function ensureSeed({ demo = false } = {}) {
  const admin = await ensureAdmin();
  if (!demo) return admin;
  const [userCount] = await Promise.all([User.countDocuments()]);
  const machineCount = await Machine.countDocuments();
  const farmerCount = await Farmer.countDocuments();
  if (machineCount === 0 && farmerCount === 0 && userCount > 0) {
    await seedDemo(admin);
  }
  return admin;
}

// Allow running directly: node src/seed.js (adds demo data only when run explicitly)
const isDirectRun = process.argv[1] && pathToFileUrl(process.argv[1]) === import.meta.url;
if (isDirectRun) {
  const { connectDB } = await import('./config/db.js');
  await connectDB();
  await ensureSeed({ demo: true });
  await mongoose.disconnect();
  process.exit(0);
}

function pathToFileUrl(p) {
  const normalized = String(p).replace(/\\/g, '/');
  return 'file:///' + (normalized.startsWith('/') ? normalized.slice(1) : normalized);
}
