import express from 'express';
import mongoose from 'mongoose';
import HarvestRecord from '../models/HarvestRecord.js';
import Farmer from '../models/Farmer.js';
import Machine from '../models/Machine.js';
import FarmerPayment from '../models/FarmerPayment.js';
import { asyncHandler, HttpError } from '../middleware/auth.js';
import {
  buildWhatsAppMessage,
  digitsOnly,
  computeFarmerTotal,
  computeMachineTotal,
  daysSince,
  nextRecordCode,
  parseISTDateTime,
  paymentStatusFor,
  recalcFarmer,
  round2,
  syncSettlement,
  whatsappUrl,
} from '../utils/helpers.js';

const router = express.Router();

const FARMER_PRICING = ['PER_ACRE', 'FIXED'];
const MACHINE_PRICING = ['PER_ACRE', 'PER_DAY', 'FIXED'];
const PAYMENT_METHODS = ['CASH', 'UPI', 'BANK', 'OTHER'];

function parseMoney(value, label, { allowZero = true } = {}) {
  const n = Number(value);
  if (value === '' || value === null || value === undefined || !Number.isFinite(n)) throw new HttpError(400, `${label} is required.`);
  if (n < 0 || (!allowZero && n === 0)) throw new HttpError(400, `${label} must be ${allowZero ? '0 or more' : 'greater than 0'}.`);
  return round2(n);
}

async function resolveFarmer(body, ownerId) {
  if (body.farmerId) {
    if (!mongoose.isValidObjectId(body.farmerId)) throw new HttpError(400, 'Invalid farmer.');
    const farmer = await Farmer.findOne({ _id: body.farmerId, owner: ownerId });
    if (!farmer) throw new HttpError(404, 'Farmer not found.');
    if (farmer.isArchived) throw new HttpError(400, 'This farmer is archived. Restore the farmer first.');
    return farmer;
  }
  const nf = body.newFarmer || {};
  const phone = digitsOnly(nf.phone);
  if (!phone || phone.length < 10) throw new HttpError(400, 'Select a farmer or enter a new farmer phone number (at least 10 digits).');
  const existing = await Farmer.findOne({ owner: ownerId, phone, isArchived: false });
  if (existing) return existing;
  return Farmer.create({
    owner: ownerId,
    name: String(nf.name || '').trim(),
    phone,
    village: String(nf.village || '').trim(),
  });
}

function validateFinancials(body, machine) {
  const acres = Number(body.acres);
  if (!Number.isFinite(acres) || acres <= 0) throw new HttpError(400, 'Acres must be a number greater than 0.');
  const harvestDate = parseISTDateTime(body.harvestDate);
  if (!body.harvestDate || Number.isNaN(harvestDate.getTime())) throw new HttpError(400, 'A valid harvest date is required.');

  if (!FARMER_PRICING.includes(body.farmerPricingType)) throw new HttpError(400, 'Farmer pricing type must be PER_ACRE or FIXED.');
  const farmerRate = parseMoney(body.farmerRate, 'Farmer rate');
  const totalFarmerAmount = computeFarmerTotal(acres, body.farmerPricingType, farmerRate);

  const machinePricingType = MACHINE_PRICING.includes(body.machinePricingType) ? body.machinePricingType : machine.pricingType;
  const machineRate = parseMoney(body.machineRate, 'Machine rate');
  const totalMachineAmount = computeMachineTotal(acres, machinePricingType, machineRate, machine.ownership);

  return {
    acres: round2(acres),
    harvestDate,
    farmerPricingType: body.farmerPricingType,
    farmerRate,
    totalFarmerAmount,
    machinePricingType,
    machineRate,
    totalMachineAmount,
  };
}

async function populateRecord(id, ownerId) {
  return HarvestRecord.findOne({ _id: id, owner: ownerId })
    .populate('farmer', 'name phone village isArchived')
    .populate('machine', 'name ownership ownerName ownerPhone pricingType rate status');
}

/* ------------------------------- List ---------------------------------- */

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { paymentStatus, recordStatus, farmerId, machineId, q, from, to } = req.query;
    const filter = { owner: req.user._id };
    if (['UNPAID', 'PARTIAL', 'PAID'].includes(paymentStatus)) filter.paymentStatus = paymentStatus;
    if (['OPEN', 'CLOSED'].includes(recordStatus)) filter.recordStatus = recordStatus;
    if (mongoose.isValidObjectId(farmerId)) filter.farmer = farmerId;
    if (mongoose.isValidObjectId(machineId)) filter.machine = machineId;
    if (from || to) {
      filter.harvestDate = {};
      if (from) filter.harvestDate.$gte = istDayStart(String(from));
      if (to) filter.harvestDate.$lte = istDayEnd(String(to));
    }
    if (q && String(q).trim()) {
      const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const [farmers, machines] = await Promise.all([
        Farmer.find({ owner: req.user._id, $or: [{ name: rx }, { phone: rx }, { village: rx }] }).select('_id').lean(),
        Machine.find({ owner: req.user._id, $or: [{ name: rx }, { ownerName: rx }] }).select('_id').lean(),
      ]);
      filter.$or = [
        { recordCode: rx },
        ...(farmers.length ? [{ farmer: { $in: farmers.map((f) => f._id) } }] : []),
        ...(machines.length ? [{ machine: { $in: machines.map((m) => m._id) } }] : []),
      ];
    }
    const records = await HarvestRecord.find(filter)
      .populate('farmer', 'name phone village')
      .populate('machine', 'name ownership ownerName')
      .sort({ harvestDate: -1, createdAt: -1 });
    res.json(records);
  })
);

/* ----------------------- Pending farmer payments ------------------------ */

router.get(
  '/pending-payments',
  asyncHandler(async (req, res) => {
    const records = await HarvestRecord.find({ owner: req.user._id, recordStatus: 'OPEN', farmerPendingAmount: { $gt: 0 } })
      .populate('farmer', 'name phone village')
      .populate('machine', 'name ownership ownerName')
      .sort({ harvestDate: 1, createdAt: 1 })
      .lean();
    const pendingPayments = records
      .map((r) => ({ ...r, daysSinceHarvest: daysSince(r.harvestDate) }))
      .sort((a, b) => b.daysSinceHarvest - a.daysSinceHarvest);
    res.json(pendingPayments);
  })
);

/* ------------------------------- Create -------------------------------- */

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    if (!mongoose.isValidObjectId(body.machineId)) throw new HttpError(400, 'Select a machine.');
    const machine = await Machine.findOne({ _id: body.machineId, owner: req.user._id });
    if (!machine) throw new HttpError(404, 'Machine not found.');
    if (machine.isArchived) throw new HttpError(400, 'This machine is archived. Restore it first.');

    const farmer = await resolveFarmer(body, req.user._id);
    const fin = validateFinancials(body, machine);

    let created = null;
    for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
      try {
        const recordCode = await nextRecordCode(req.user._id);
        created = await HarvestRecord.create({
          owner: req.user._id,
          recordCode,
          farmer: farmer._id,
          machine: machine._id,
          harvestDate: fin.harvestDate,
          acres: fin.acres,
          farmerPricingType: fin.farmerPricingType,
          farmerRate: fin.farmerRate,
          totalFarmerAmount: fin.totalFarmerAmount,
          machinePricingType: fin.machinePricingType,
          machineRate: fin.machineRate,
          totalMachineAmount: fin.totalMachineAmount,
          farmerPaidAmount: 0,
          farmerPendingAmount: fin.totalFarmerAmount,
          paymentStatus: 'UNPAID',
          recordStatus: 'OPEN',
          closeReason: null,
          remarks: String(body.remarks || '').trim(),
          whatsappMessages: [],
        });
      } catch (err) {
        if (err?.code === 11000 && attempt < 4) continue;
        throw err;
      }
    }
    if (!created) throw new HttpError(500, 'Could not generate a record code. Try again.');

    await recalcFarmer(farmer._id);
    await syncSettlement(machine._id);
    res.status(201).json(await populateRecord(created._id, req.user._id));
  })
);

/* -------------------------------- Read --------------------------------- */

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid record id.');
    const record = await populateRecord(req.params.id, req.user._id);
    if (!record) throw new HttpError(404, 'Harvest record not found.');
    const payments = await FarmerPayment.find({ owner: req.user._id, harvestRecord: record._id }).sort({
      paidAt: -1,
      createdAt: -1,
    });
    res.json({ ...record.toObject(), daysSinceHarvest: daysSince(record.harvestDate), payments });
  })
);

/* -------------------------------- Update -------------------------------- */

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid record id.');
    const record = await HarvestRecord.findOne({ _id: req.params.id, owner: req.user._id });
    if (!record) throw new HttpError(404, 'Harvest record not found.');
    if (record.recordStatus === 'CLOSED') {
      throw new HttpError(409, 'Closed records cannot be edited.');
    }
    const body = req.body || {};
    const oldMachine = record.machine;
    const oldFarmer = record.farmer;

    let farmerId = record.farmer;
    if (body.farmerId !== undefined && String(body.farmerId) !== String(record.farmer)) {
      if (!mongoose.isValidObjectId(body.farmerId)) throw new HttpError(400, 'Invalid farmer.');
      const farmer = await Farmer.findOne({ _id: body.farmerId, owner: req.user._id });
      if (!farmer) throw new HttpError(404, 'Farmer not found.');
      if (farmer.isArchived) throw new HttpError(400, 'This farmer is archived.');
      farmerId = farmer._id;
    }

    let machineId = record.machine;
    let machine = await Machine.findOne({ _id: record.machine, owner: req.user._id });
    if (body.machineId !== undefined && String(body.machineId) !== String(record.machine)) {
      if (!mongoose.isValidObjectId(body.machineId)) throw new HttpError(400, 'Invalid machine.');
      const next = await Machine.findOne({ _id: body.machineId, owner: req.user._id });
      if (!next) throw new HttpError(404, 'Machine not found.');
      if (next.isArchived) throw new HttpError(400, 'This machine is archived.');
      machineId = next._id;
      machine = next;
    }

    const merged = {
      acres: body.acres !== undefined ? body.acres : record.acres,
      harvestDate: body.harvestDate !== undefined ? body.harvestDate : record.harvestDate,
      farmerPricingType: body.farmerPricingType !== undefined ? body.farmerPricingType : record.farmerPricingType,
      farmerRate: body.farmerRate !== undefined ? body.farmerRate : record.farmerRate,
      machinePricingType: body.machinePricingType !== undefined ? body.machinePricingType : record.machinePricingType,
      machineRate: body.machineRate !== undefined ? body.machineRate : record.machineRate,
    };
    const fin = validateFinancials(merged, machine);

    if (fin.totalFarmerAmount + 0.005 < record.farmerPaidAmount) {
      throw new HttpError(
        400,
        `New total (₹${fin.totalFarmerAmount}) is less than the amount already paid (₹${record.farmerPaidAmount}).`
      );
    }

    record.farmer = farmerId;
    record.machine = machineId;
    record.harvestDate = fin.harvestDate;
    record.acres = fin.acres;
    record.farmerPricingType = fin.farmerPricingType;
    record.farmerRate = fin.farmerRate;
    record.totalFarmerAmount = fin.totalFarmerAmount;
    record.machinePricingType = fin.machinePricingType;
    record.machineRate = fin.machineRate;
    record.totalMachineAmount = fin.totalMachineAmount;
    record.farmerPendingAmount = round2(Math.max(0, fin.totalFarmerAmount - record.farmerPaidAmount));
    record.paymentStatus = paymentStatusFor(fin.totalFarmerAmount, record.farmerPaidAmount);
    if (body.remarks !== undefined) record.remarks = String(body.remarks || '').trim();
    await record.save();

    await recalcFarmer(oldFarmer);
    if (String(oldFarmer) !== String(record.farmer)) await recalcFarmer(record.farmer);
    await syncSettlement(oldMachine);
    if (String(oldMachine) !== String(machineId)) await syncSettlement(machineId);
    res.json(await populateRecord(record._id, req.user._id));
  })
);

/* -------------------------------- Close --------------------------------- */

router.patch(
  '/:id/close',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid record id.');
    const record = await HarvestRecord.findOne({ _id: req.params.id, owner: req.user._id });
    if (!record) throw new HttpError(404, 'Harvest record not found.');
    if (record.recordStatus === 'CLOSED') throw new HttpError(400, 'Record is already closed.');

    const pending = round2(record.farmerPendingAmount);
    const writeOff = req.body?.writeOff === true;

    if (pending > 0.005) {
      if (!writeOff) {
        throw new HttpError(
          400,
          `This record has ₹${pending} pending. Confirm write-off (writeOff: true) to close it with a balance.`
        );
      }
      record.closeReason = 'WRITTEN_OFF';
    } else {
      record.closeReason = 'SETTLED';
    }
    record.recordStatus = 'CLOSED';
    record.closedAt = new Date();
    await record.save();
    await recalcFarmer(record.farmer);
    res.json(await populateRecord(record._id, req.user._id));
  })
);

/* ------------------------------ Payments -------------------------------- */

router.get(
  '/:id/payments',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid record id.');
    const record = await HarvestRecord.findOne({ _id: req.params.id, owner: req.user._id }).select('_id');
    if (!record) throw new HttpError(404, 'Harvest record not found.');
    const payments = await FarmerPayment.find({ owner: req.user._id, harvestRecord: record._id }).sort({
      paidAt: -1,
      createdAt: -1,
    });
    res.json(payments);
  })
);

router.post(
  '/:id/payments',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid record id.');
    const body = req.body || {};
    const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).trim() : '';
    if (!idempotencyKey) throw new HttpError(400, 'idempotencyKey is required to prevent duplicate payments.');

    const record = await HarvestRecord.findOne({ _id: req.params.id, owner: req.user._id });
    if (!record) throw new HttpError(404, 'Harvest record not found.');

    // Duplicate submission with the same key returns the original result.
    const existing = await FarmerPayment.findOne({ owner: req.user._id, idempotencyKey });
    if (existing) {
      const fresh = await populateRecord(record._id, req.user._id);
      return res.status(200).json({ duplicate: true, payment: existing, record: fresh });
    }

    if (record.recordStatus === 'CLOSED') {
      throw new HttpError(400, 'Cannot record a payment on a closed record.');
    }
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, 'Payment amount must be greater than 0.');
    const cleanAmount = round2(amount);
    if (cleanAmount > round2(record.farmerPendingAmount) + 0.005) {
      throw new HttpError(400, `Payment (₹${cleanAmount}) exceeds the pending balance (₹${record.farmerPendingAmount}).`);
    }
    const method = PAYMENT_METHODS.includes(body.method) ? body.method : 'CASH';
    const paidAt = body.paidAt ? parseISTDateTime(body.paidAt) : new Date();
    if (Number.isNaN(paidAt.getTime())) throw new HttpError(400, 'Invalid payment date.');

    let payment;
    try {
      payment = await FarmerPayment.create({
        owner: req.user._id,
        harvestRecord: record._id,
        farmer: record.farmer,
        amount: cleanAmount,
        method,
        paidAt,
        referenceNote: String(body.referenceNote || '').trim(),
        idempotencyKey,
        recordedBy: req.user?._id,
      });
    } catch (err) {
      if (err?.code === 11000) {
        const dup = await FarmerPayment.findOne({ owner: req.user._id, idempotencyKey });
        return res
          .status(200)
          .json({ duplicate: true, payment: dup, record: await populateRecord(record._id, req.user._id) });
      }
      throw err;
    }

    record.farmerPaidAmount = round2(record.farmerPaidAmount + cleanAmount);
    record.farmerPendingAmount = round2(Math.max(0, record.totalFarmerAmount - record.farmerPaidAmount));
    record.paymentStatus = paymentStatusFor(record.totalFarmerAmount, record.farmerPaidAmount);
    await record.save();
    await recalcFarmer(record.farmer);

    res.status(201).json({ payment, record: await populateRecord(record._id, req.user._id) });
  })
);

/* ------------------------------ WhatsApp -------------------------------- */

router.post(
  '/:id/whatsapp',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid record id.');
    const record = await HarvestRecord.findOne({ _id: req.params.id, owner: req.user._id })
      .populate('farmer', 'name phone village')
      .populate('machine', 'name ownership');
    if (!record) throw new HttpError(404, 'Harvest record not found.');
    if (!record.farmer?.phone) throw new HttpError(400, 'Farmer phone number is missing.');
    if (record.recordStatus === 'CLOSED') {
      throw new HttpError(400, 'This record is closed. Reminders are only available for open records.');
    }

    // Live balances, read fresh from the database.
    const total = round2(record.totalFarmerAmount);
    const paid = round2(record.farmerPaidAmount);
    const pending = round2(record.farmerPendingAmount);
    const messageType = record.whatsappMessages.length === 0 ? 'INITIAL' : 'REMINDER';
    const messageContent = buildWhatsAppMessage({
      farmer: record.farmer,
      record,
      machine: record.machine,
      total,
      paid,
      pending,
    });
    const snapshot = {
      messageType,
      messageContent,
      amount: total,
      paidAmount: paid,
      pendingAmount: pending,
      deliveryStatus: 'LINK_OPENED',
      openedAt: new Date(),
    };
    record.whatsappMessages.push(snapshot);
    await record.save();
    const saved = record.whatsappMessages[record.whatsappMessages.length - 1];

    res.status(201).json({
      whatsappUrl: whatsappUrl(record.farmer.phone, messageContent),
      messageType,
      messageContent,
      snapshot: saved,
    });
  })
);

router.get(
  '/:id/whatsapp-history',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid record id.');
    const record = await HarvestRecord.findOne({ _id: req.params.id, owner: req.user._id }).select(
      'whatsappMessages recordCode'
    );
    if (!record) throw new HttpError(404, 'Harvest record not found.');
    const messages = [...record.whatsappMessages].reverse(); // newest first
    res.json({ recordCode: record.recordCode, total: messages.length, messages });
  })
);

export default router;
