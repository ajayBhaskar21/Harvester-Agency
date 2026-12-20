import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Farmer from '../models/Farmer.js';
import Machine from '../models/Machine.js';
import HarvestRecord from '../models/HarvestRecord.js';
import Expense from '../models/Expense.js';
import MachineSettlement from '../models/MachineSettlement.js';
import FarmerPayment from '../models/FarmerPayment.js';
import { asyncHandler, HttpError } from '../middleware/auth.js';
import {
  computeFarmerTotal,
  computeMachineTotal,
  digitsOnly,
  normalisePhone,
  parseISTDateTime,
  paymentStatusFor,
  recalcFarmer,
  round2,
  syncSettlement,
} from '../utils/helpers.js';

const router = express.Router();

const ROLES = ['ADMIN', 'SUPERADMIN'];
const OWNERSHIPS = ['AGENCY', 'RENTED'];
const PRICING_TYPES = ['PER_ACRE', 'PER_DAY', 'FIXED'];
const FARMER_PRICING = ['PER_ACRE', 'FIXED'];
const MACHINE_STATUS = ['AVAILABLE', 'IN_USE', 'MAINTENANCE'];
const EXPENSE_CATEGORIES = ['DIESEL', 'REPAIRS', 'MAINTENANCE', 'TRANSPORT', 'DRIVER', 'OTHER'];
const PAYMENT_METHODS = ['CASH', 'UPI', 'BANK', 'OTHER'];

const ENTITY = {
  farmers: { model: Farmer, populate: [] },
  machines: { model: Machine, populate: [] },
  harvestRecords: {
    model: HarvestRecord,
    populate: [
      { path: 'farmer', select: 'name phone village' },
      { path: 'machine', select: 'name ownership' },
    ],
  },
  expenses: { model: Expense, populate: [{ path: 'machine', select: 'name ownership' }] },
  settlements: { model: MachineSettlement, populate: [{ path: 'machine', select: 'name ownership ownerName' }] },
  payments: {
    model: FarmerPayment,
    populate: [
      { path: 'farmer', select: 'name' },
      { path: 'harvestRecord', select: 'recordCode' },
    ],
  },
};

function entityFor(type) {
  const found = ENTITY[type];
  if (!found) throw new HttpError(400, 'Unknown data type.');
  return found;
}

function assertObjectId(id, label = 'id') {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, `Invalid ${label}.`);
}

function assertOwnerMatch(doc, ownerId, label) {
  if (!doc) throw new HttpError(404, `${label} not found.`);
  if (String(doc.owner) !== String(ownerId)) throw new HttpError(400, `${label} does not belong to this admin.`);
}

/* ------------------------------ Users ---------------------------------- */

function publicUser(user) {
  return {
    _id: user._id,
    name: user.name,
    phone: user.phone,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

async function countsByOwner(model) {
  const rows = await model.aggregate([{ $group: { _id: '$owner', n: { $sum: 1 } } }]);
  const map = new Map();
  rows.forEach((r) => map.set(String(r._id), r.n));
  return map;
}

async function countsFor(ownerId) {
  const filter = { owner: ownerId };
  const [farmers, machines, harvestRecords, expenses, payments, settlements] = await Promise.all([
    Farmer.countDocuments(filter),
    Machine.countDocuments(filter),
    HarvestRecord.countDocuments(filter),
    Expense.countDocuments(filter),
    FarmerPayment.countDocuments(filter),
    MachineSettlement.countDocuments(filter),
  ]);
  return { farmers, machines, harvestRecords, expenses, payments, settlements };
}

async function ensureAnotherSuperAdmin(excludeId) {
  const other = await User.findOne({ _id: { $ne: excludeId }, role: 'SUPERADMIN' }).select('_id').lean();
  if (!other) throw new HttpError(400, 'You cannot remove the last super admin.');
}

router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const users = await User.find().select('-passwordHash').sort({ role: 1, createdAt: 1 }).lean();
    const [farmerCounts, machineCounts, recordCounts, expenseCounts, paymentCounts, settlementCounts] = await Promise.all([
      countsByOwner(Farmer),
      countsByOwner(Machine),
      countsByOwner(HarvestRecord),
      countsByOwner(Expense),
      countsByOwner(FarmerPayment),
      countsByOwner(MachineSettlement),
    ]);

    const [harvestAgg] = await HarvestRecord.aggregate([
      {
        $group: {
          _id: null,
          billed: { $sum: '$totalFarmerAmount' },
          collected: { $sum: '$farmerPaidAmount' },
          pending: {
            $sum: { $cond: [{ $eq: ['$recordStatus', 'OPEN'] }, '$farmerPendingAmount', 0] },
          },
        },
      },
    ]);
    const [expenseAgg] = await Expense.aggregate([
      { $match: { isArchived: false } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);
    const [payoutAgg] = await MachineSettlement.aggregate([
      { $group: { _id: null, paid: { $sum: '$paidAmount' }, pending: { $sum: '$pendingAmount' } } },
    ]);

    res.json({
      totals: {
        users: users.length,
        superAdmins: users.filter((u) => u.role === 'SUPERADMIN').length,
        farmers: await Farmer.countDocuments(),
        machines: await Machine.countDocuments(),
        harvestRecords: await HarvestRecord.countDocuments(),
        expenses: await Expense.countDocuments(),
        payments: await FarmerPayment.countDocuments(),
        settlements: await MachineSettlement.countDocuments(),
        billed: round2(harvestAgg?.billed || 0),
        collected: round2(harvestAgg?.collected || 0),
        pending: round2(harvestAgg?.pending || 0),
        expenseTotal: round2(expenseAgg?.total || 0),
        ownerPayoutPaid: round2(payoutAgg?.paid || 0),
        ownerPayoutPending: round2(payoutAgg?.pending || 0),
      },
      users: users.map((u) => ({
        ...publicUser(u),
        counts: {
          farmers: farmerCounts.get(String(u._id)) || 0,
          machines: machineCounts.get(String(u._id)) || 0,
          harvestRecords: recordCounts.get(String(u._id)) || 0,
          expenses: expenseCounts.get(String(u._id)) || 0,
          payments: paymentCounts.get(String(u._id)) || 0,
          settlements: settlementCounts.get(String(u._id)) || 0,
        },
      })),
    });
  })
);

router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const users = await User.find().select('-passwordHash').sort({ role: 1, createdAt: 1 }).lean();
    res.json(users.map(publicUser));
  })
);

router.post(
  '/users',
  asyncHandler(async (req, res) => {
    const { name, phone, password } = req.body || {};
    const role = ROLES.includes(req.body?.role) ? req.body.role : 'ADMIN';
    const cleanName = String(name || '').trim();
    const cleanPhone = digitsOnly(phone);
    if (!cleanName) throw new HttpError(400, 'Name is required.');
    if (!cleanPhone || cleanPhone.length < 10) throw new HttpError(400, 'A valid phone number (at least 10 digits) is required.');
    if (!password || String(password).length < 6) throw new HttpError(400, 'Password must be at least 6 characters.');

    const candidates = [cleanPhone, '91' + cleanPhone];
    const duplicate = await User.findOne({ phone: { $in: candidates } });
    if (duplicate) throw new HttpError(409, 'A user with this phone number already exists.');

    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await User.create({ name: cleanName, phone: cleanPhone, passwordHash, role });
    res.status(201).json(publicUser(user));
  })
);

router.patch(
  '/users/:id',
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, 'user id');
    const user = await User.findById(req.params.id);
    if (!user) throw new HttpError(404, 'User not found.');
    const body = req.body || {};

    if (body.name !== undefined) {
      const cleanName = String(body.name || '').trim();
      if (!cleanName) throw new HttpError(400, 'Name is required.');
      user.name = cleanName;
    }
    if (body.phone !== undefined) {
      const cleanPhone = normalisePhone(body.phone);
      if (!cleanPhone || cleanPhone.length < 10) throw new HttpError(400, 'A valid phone number is required.');
      const duplicate = await User.findOne({ _id: { $ne: user._id }, phone: { $in: [cleanPhone, '91' + cleanPhone] } });
      if (duplicate) throw new HttpError(409, 'Another user already uses this phone number.');
      user.phone = cleanPhone;
    }
    if (body.role !== undefined) {
      if (!ROLES.includes(body.role)) throw new HttpError(400, 'Role must be ADMIN or SUPERADMIN.');
      if (user.role === 'SUPERADMIN' && body.role !== 'SUPERADMIN') await ensureAnotherSuperAdmin(user._id);
      user.role = body.role;
    }
    if (body.password) {
      if (String(body.password).length < 6) throw new HttpError(400, 'Password must be at least 6 characters.');
      user.passwordHash = await bcrypt.hash(String(body.password), 10);
    }
    await user.save();
    res.json(publicUser(user));
  })
);

/* Delete one admin. Without purge=true the delete is blocked while the admin owns data. */
router.delete(
  '/users/:id',
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, 'user id');
    if (String(req.params.id) === String(req.user._id)) throw new HttpError(400, 'You cannot delete your own account.');
    const user = await User.findById(req.params.id);
    if (!user) throw new HttpError(404, 'User not found.');
    if (user.role === 'SUPERADMIN') await ensureAnotherSuperAdmin(user._id);

    const counts = await countsFor(user._id);
    const hasData = Object.values(counts).some((n) => n > 0);
    if (hasData && req.query.purge !== 'true') {
      throw new HttpError(
        409,
        'This admin still has data. Send purge=true to delete the account and all of its data, or delete the data first.'
      );
    }
    if (hasData) await purgeOwner(user._id);
    await user.deleteOne();
    res.json({ message: 'User deleted.', purged: hasData });
  })
);

/* --------------------------- Owner data -------------------------------- */

async function purgeOwner(ownerId) {
  const records = await HarvestRecord.find({ owner: ownerId }).select('_id').lean();
  const recordIds = records.map((r) => r._id);
  await FarmerPayment.deleteMany({ owner: ownerId });
  if (recordIds.length) await FarmerPayment.deleteMany({ harvestRecord: { $in: recordIds } });
  await HarvestRecord.deleteMany({ owner: ownerId });
  await Expense.deleteMany({ owner: ownerId });
  await MachineSettlement.deleteMany({ owner: ownerId });
  await Farmer.deleteMany({ owner: ownerId });
  await Machine.deleteMany({ owner: ownerId });
}

router.get(
  '/users/:id/data',
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, 'user id');
    const type = String(req.query.type || '');
    const { model, populate } = entityFor(type);
    const owner = await User.findById(req.params.id).select('name phone role').lean();
    if (!owner) throw new HttpError(404, 'User not found.');

    const filter = { owner: owner._id };
    const q = String(req.query.q || '').trim();
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      if (type === 'farmers') filter.$or = [{ name: rx }, { phone: rx }, { village: rx }];
      else if (type === 'machines') filter.$or = [{ name: rx }, { registrationNumber: rx }, { ownerName: rx }];
      else if (type === 'harvestRecords') filter.recordCode = rx;
      else if (type === 'expenses') filter.description = rx;
    }

    const limit = Math.min(Number(req.query.limit) || 300, 500);
    const query = model.find(filter).sort({ createdAt: -1 }).limit(limit);
    populate.forEach((p) => query.populate(p));
    res.json(await query.lean());
  })
);

/* All records of one type across every admin (or filtered by owner). */
router.get(
  '/data',
  asyncHandler(async (req, res) => {
    const type = String(req.query.type || '');
    const { model, populate } = entityFor(type);
    const filter = {};
    if (req.query.owner && mongoose.isValidObjectId(req.query.owner)) filter.owner = req.query.owner;
    const q = String(req.query.q || '').trim();
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      if (type === 'farmers') filter.$or = [{ name: rx }, { phone: rx }, { village: rx }];
      else if (type === 'machines') filter.$or = [{ name: rx }, { registrationNumber: rx }, { ownerName: rx }];
      else if (type === 'harvestRecords') filter.recordCode = rx;
      else if (type === 'expenses') filter.description = rx;
    }
    const query = model.find(filter).sort({ createdAt: -1 }).limit(300);
    query.populate({ path: 'owner', select: 'name phone' });
    populate.forEach((p) => query.populate(p));
    res.json(await query.lean());
  })
);

router.post(
  '/users/:id/purge',
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, 'user id');
    if (String(req.params.id) === String(req.user._id)) throw new HttpError(400, 'You cannot delete your own data.');
    const owner = await User.findById(req.params.id).select('_id').lean();
    if (!owner) throw new HttpError(404, 'User not found.');
    await purgeOwner(owner._id);
    res.json({ message: 'All data of this admin deleted.' });
  })
);

/* --------------------------- Single record ----------------------------- */

async function loadDoc(type, id) {
  const { model } = entityFor(type);
  assertObjectId(id, 'record id');
  const doc = await model.findById(id);
  if (!doc) throw new HttpError(404, 'Record not found.');
  return doc;
}

router.get(
  '/data/:type/:id',
  asyncHandler(async (req, res) => {
    const doc = await loadDoc(req.params.type, req.params.id);
    res.json(doc.toObject());
  })
);

async function recalcRecordTotals(recordId) {
  const record = await HarvestRecord.findById(recordId);
  if (!record) return;
  const payments = await FarmerPayment.find({ harvestRecord: record._id }).lean();
  const paid = round2(payments.reduce((a, p) => a + Number(p.amount || 0), 0));
  record.farmerPaidAmount = paid;
  record.farmerPendingAmount = round2(Math.max(0, record.totalFarmerAmount - paid));
  record.paymentStatus = paymentStatusFor(record.totalFarmerAmount, paid);
  await record.save();
  await recalcFarmer(record.farmer);
}

async function updateFarmer(doc, body) {
  if (body.name !== undefined) doc.name = String(body.name || '').trim();
  if (body.phone !== undefined) {
    const phone = digitsOnly(body.phone);
    if (!phone || phone.length < 10) throw new HttpError(400, 'A valid phone number is required.');
    doc.phone = phone;
  }
  if (body.village !== undefined) doc.village = String(body.village || '').trim();
  if (body.isArchived !== undefined) doc.isArchived = Boolean(body.isArchived);
  await doc.save();
  await recalcFarmer(doc._id);
  return doc;
}

async function updateMachine(doc, body) {
  if (body.name !== undefined) {
    if (!String(body.name || '').trim()) throw new HttpError(400, 'Machine name is required.');
    doc.name = String(body.name).trim();
  }
  if (body.registrationNumber !== undefined) doc.registrationNumber = String(body.registrationNumber || '').trim();
  if (body.type !== undefined) doc.type = String(body.type || '').trim();
  if (body.ownership !== undefined) {
    if (!OWNERSHIPS.includes(body.ownership)) throw new HttpError(400, 'Ownership must be AGENCY or RENTED.');
    doc.ownership = body.ownership;
  }
  if (body.ownerName !== undefined) doc.ownerName = String(body.ownerName || '').trim();
  if (body.ownerPhone !== undefined) doc.ownerPhone = String(body.ownerPhone || '').trim();
  if (body.pricingType !== undefined) {
    if (!PRICING_TYPES.includes(body.pricingType)) throw new HttpError(400, 'Invalid pricing type.');
    doc.pricingType = body.pricingType;
  }
  if (body.rate !== undefined) {
    const rate = Number(body.rate);
    if (!Number.isFinite(rate) || rate < 0) throw new HttpError(400, 'Rate must be 0 or more.');
    doc.rate = round2(rate);
  }
  if (body.status !== undefined) {
    if (!MACHINE_STATUS.includes(body.status)) throw new HttpError(400, 'Invalid machine status.');
    doc.status = body.status;
  }
  if (body.notes !== undefined) doc.notes = String(body.notes || '').trim();
  if (body.isArchived !== undefined) doc.isArchived = Boolean(body.isArchived);
  if (doc.ownership === 'RENTED' && (!doc.ownerName || !doc.ownerPhone)) {
    throw new HttpError(400, 'Owner name and owner phone are required for a rented machine.');
  }
  await doc.save();
  await syncSettlement(doc._id);
  return doc;
}

async function updateHarvestRecord(doc, body) {
  const oldFarmer = doc.farmer;
  const oldMachine = doc.machine;

  if (body.farmerId !== undefined && String(body.farmerId) !== String(doc.farmer)) {
    assertObjectId(body.farmerId, 'farmer id');
    const farmer = await Farmer.findOne({ _id: body.farmerId, owner: doc.owner });
    assertOwnerMatch(farmer, doc.owner, 'Farmer');
    doc.farmer = farmer._id;
  }
  if (body.machineId !== undefined && String(body.machineId) !== String(doc.machine)) {
    assertObjectId(body.machineId, 'machine id');
    const machine = await Machine.findOne({ _id: body.machineId, owner: doc.owner });
    assertOwnerMatch(machine, doc.owner, 'Machine');
    doc.machine = machine._id;
  }
  const machine = await Machine.findById(doc.machine);
  if (!machine) throw new HttpError(404, 'Machine not found.');

  const acres = body.acres !== undefined ? Number(body.acres) : doc.acres;
  if (!Number.isFinite(acres) || acres <= 0) throw new HttpError(400, 'Acres must be greater than 0.');

  const farmerPricingType = body.farmerPricingType !== undefined ? body.farmerPricingType : doc.farmerPricingType;
  if (!FARMER_PRICING.includes(farmerPricingType)) throw new HttpError(400, 'Farmer pricing must be PER_ACRE or FIXED.');
  const farmerRate = body.farmerRate !== undefined ? Number(body.farmerRate) : doc.farmerRate;
  if (!Number.isFinite(farmerRate) || farmerRate < 0) throw new HttpError(400, 'Farmer rate must be 0 or more.');

  const machinePricingType = body.machinePricingType !== undefined ? body.machinePricingType : doc.machinePricingType;
  if (!PRICING_TYPES.includes(machinePricingType)) throw new HttpError(400, 'Invalid machine pricing type.');
  const machineRate = body.machineRate !== undefined ? Number(body.machineRate) : doc.machineRate;
  if (!Number.isFinite(machineRate) || machineRate < 0) throw new HttpError(400, 'Machine rate must be 0 or more.');

  const harvestDate = body.harvestDate !== undefined ? parseISTDateTime(body.harvestDate) : doc.harvestDate;
  if (Number.isNaN(new Date(harvestDate).getTime())) throw new HttpError(400, 'A valid harvest date is required.');

  const totalFarmerAmount = computeFarmerTotal(acres, farmerPricingType, farmerRate);
  if (totalFarmerAmount + 0.005 < doc.farmerPaidAmount) {
    throw new HttpError(
      400,
      `New total (₹${totalFarmerAmount}) is less than the amount already paid (₹${doc.farmerPaidAmount}).`
    );
  }
  const totalMachineAmount = computeMachineTotal(acres, machinePricingType, machineRate, machine.ownership);

  doc.acres = round2(acres);
  doc.harvestDate = harvestDate;
  doc.farmerPricingType = farmerPricingType;
  doc.farmerRate = round2(farmerRate);
  doc.totalFarmerAmount = totalFarmerAmount;
  doc.machinePricingType = machinePricingType;
  doc.machineRate = round2(machineRate);
  doc.totalMachineAmount = totalMachineAmount;
  doc.farmerPendingAmount = round2(Math.max(0, totalFarmerAmount - doc.farmerPaidAmount));
  doc.paymentStatus = paymentStatusFor(totalFarmerAmount, doc.farmerPaidAmount);
  if (body.remarks !== undefined) doc.remarks = String(body.remarks || '').trim();
  if (body.recordStatus !== undefined) {
    if (!['OPEN', 'CLOSED'].includes(body.recordStatus)) throw new HttpError(400, 'Record status must be OPEN or CLOSED.');
    if (body.recordStatus === 'OPEN') {
      doc.recordStatus = 'OPEN';
      doc.closeReason = null;
      doc.closedAt = null;
    } else if (doc.recordStatus !== 'CLOSED') {
      doc.recordStatus = 'CLOSED';
      doc.closeReason = doc.farmerPendingAmount > 0.005 ? 'WRITTEN_OFF' : 'SETTLED';
      doc.closedAt = new Date();
    }
  }
  await doc.save();

  await recalcFarmer(oldFarmer);
  if (String(oldFarmer) !== String(doc.farmer)) await recalcFarmer(doc.farmer);
  await syncSettlement(oldMachine);
  if (String(oldMachine) !== String(doc.machine)) await syncSettlement(doc.machine);
  return doc;
}

async function updateExpense(doc, body) {
  const oldMachine = doc.machine;
  if (body.machineId !== undefined) {
    assertObjectId(body.machineId, 'machine id');
    const machine = await Machine.findOne({ _id: body.machineId, owner: doc.owner });
    assertOwnerMatch(machine, doc.owner, 'Machine');
    doc.machine = machine._id;
  }
  if (body.category !== undefined) {
    if (!EXPENSE_CATEGORIES.includes(body.category)) throw new HttpError(400, 'Invalid expense category.');
    doc.category = body.category;
  }
  if (body.amount !== undefined) {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, 'Amount must be greater than 0.');
    doc.amount = round2(amount);
  }
  if (body.expenseDate !== undefined) {
    const date = parseISTDateTime(body.expenseDate);
    if (Number.isNaN(date.getTime())) throw new HttpError(400, 'A valid expense date is required.');
    doc.expenseDate = date;
  }
  if (body.description !== undefined) doc.description = String(body.description || '').trim();
  if (body.receiptUrl !== undefined) doc.receiptUrl = String(body.receiptUrl || '').trim();
  if (body.isArchived !== undefined) doc.isArchived = Boolean(body.isArchived);
  await doc.save();
  await syncSettlement(oldMachine);
  if (String(oldMachine) !== String(doc.machine)) await syncSettlement(doc.machine);
  return doc;
}

async function updatePayment(doc, body) {
  if (body.amount !== undefined) {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, 'Amount must be greater than 0.');
    doc.amount = round2(amount);
  }
  if (body.method !== undefined) {
    if (!PAYMENT_METHODS.includes(body.method)) throw new HttpError(400, 'Invalid payment method.');
    doc.method = body.method;
  }
  if (body.paidAt !== undefined) {
    const date = parseISTDateTime(body.paidAt);
    if (Number.isNaN(date.getTime())) throw new HttpError(400, 'A valid payment date is required.');
    doc.paidAt = date;
  }
  if (body.referenceNote !== undefined) doc.referenceNote = String(body.referenceNote || '').trim();
  await doc.save();
  await recalcRecordTotals(doc.harvestRecord);
  return doc;
}

router.patch(
  '/data/:type/:id',
  asyncHandler(async (req, res) => {
    const type = String(req.params.type);
    entityFor(type);
    const doc = await loadDoc(type, req.params.id);
    const body = req.body || {};
    let updated;
    if (type === 'farmers') updated = await updateFarmer(doc, body);
    else if (type === 'machines') updated = await updateMachine(doc, body);
    else if (type === 'harvestRecords') updated = await updateHarvestRecord(doc, body);
    else if (type === 'expenses') updated = await updateExpense(doc, body);
    else if (type === 'payments') updated = await updatePayment(doc, body);
    else throw new HttpError(400, 'Settlements are calculated. Edit the harvest records, expenses or payouts instead.');
    res.json(updated.toObject());
  })
);

/* ------------------------------ Deletes -------------------------------- */

async function deleteFarmerHard(doc) {
  const records = await HarvestRecord.find({ farmer: doc._id });
  const machineIds = [...new Set(records.map((r) => String(r.machine)))];
  await FarmerPayment.deleteMany({ farmer: doc._id });
  await HarvestRecord.deleteMany({ farmer: doc._id });
  await doc.deleteOne();
  for (const machineId of machineIds) await syncSettlement(machineId);
}

async function deleteMachineHard(doc) {
  const records = await HarvestRecord.find({ machine: doc._id });
  const farmerIds = [...new Set(records.map((r) => String(r.farmer)))];
  const recordIds = records.map((r) => r._id);
  if (recordIds.length) await FarmerPayment.deleteMany({ harvestRecord: { $in: recordIds } });
  await HarvestRecord.deleteMany({ machine: doc._id });
  await Expense.deleteMany({ machine: doc._id });
  await MachineSettlement.deleteMany({ machine: doc._id });
  await doc.deleteOne();
  for (const farmerId of farmerIds) await recalcFarmer(farmerId);
}

router.delete(
  '/data/:type/:id',
  asyncHandler(async (req, res) => {
    const type = String(req.params.type);
    entityFor(type);
    const doc = await loadDoc(type, req.params.id);
    const force = req.query.force === 'true';

    if (type === 'farmers') {
      const records = await HarvestRecord.countDocuments({ farmer: doc._id });
      if (records > 0 && !force) {
        throw new HttpError(409, `This farmer has ${records} harvest record(s). Send force=true to delete the farmer and all of that data.`);
      }
      await deleteFarmerHard(doc);
    } else if (type === 'machines') {
      const [records, expenses] = await Promise.all([
        HarvestRecord.countDocuments({ machine: doc._id }),
        Expense.countDocuments({ machine: doc._id }),
      ]);
      if ((records > 0 || expenses > 0) && !force) {
        throw new HttpError(
          409,
          `This machine has ${records} harvest record(s) and ${expenses} expense(s). Send force=true to delete the machine and all of that data.`
        );
      }
      await deleteMachineHard(doc);
    } else if (type === 'harvestRecords') {
      const machineId = doc.machine;
      const farmerId = doc.farmer;
      await FarmerPayment.deleteMany({ harvestRecord: doc._id });
      await doc.deleteOne();
      await recalcFarmer(farmerId);
      await syncSettlement(machineId);
    } else if (type === 'expenses') {
      const machineId = doc.machine;
      await doc.deleteOne();
      await syncSettlement(machineId);
    } else if (type === 'payments') {
      const recordId = doc.harvestRecord;
      await doc.deleteOne();
      await recalcRecordTotals(recordId);
    } else if (type === 'settlements') {
      await doc.deleteOne();
    }

    res.json({ message: 'Record deleted.' });
  })
);

export default router;
