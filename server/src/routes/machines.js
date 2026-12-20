import express from 'express';
import mongoose from 'mongoose';
import Machine from '../models/Machine.js';
import HarvestRecord from '../models/HarvestRecord.js';
import Expense from '../models/Expense.js';
import MachineSettlement from '../models/MachineSettlement.js';
import { asyncHandler, HttpError } from '../middleware/auth.js';
import { round2, sum, syncSettlement } from '../utils/helpers.js';

const router = express.Router();

const OWNERSHIPS = ['AGENCY', 'RENTED'];
const PRICING_TYPES = ['PER_ACRE', 'PER_DAY', 'FIXED'];
const STATUSES = ['AVAILABLE', 'IN_USE', 'MAINTENANCE'];

function validateMachineFields(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.name !== undefined) {
    if (!body.name || !String(body.name).trim()) throw new HttpError(400, 'Machine name is required.');
    out.name = String(body.name).trim();
  }
  if (!partial || body.ownership !== undefined) {
    if (!OWNERSHIPS.includes(body.ownership)) throw new HttpError(400, 'Ownership must be AGENCY or RENTED.');
    out.ownership = body.ownership;
  }
  if (body.registrationNumber !== undefined) out.registrationNumber = String(body.registrationNumber || '').trim();
  if (body.type !== undefined) out.type = String(body.type || '').trim();
  if (body.ownerName !== undefined) out.ownerName = String(body.ownerName || '').trim();
  if (body.ownerPhone !== undefined) out.ownerPhone = String(body.ownerPhone || '').trim();
  if (body.pricingType !== undefined) {
    if (!PRICING_TYPES.includes(body.pricingType)) throw new HttpError(400, 'Invalid machine pricing type.');
    out.pricingType = body.pricingType;
  }
  if (body.rate !== undefined) {
    const rate = Number(body.rate);
    if (!Number.isFinite(rate) || rate < 0) throw new HttpError(400, 'Rate must be a number of 0 or more.');
    out.rate = round2(rate);
  }
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) throw new HttpError(400, 'Invalid machine status.');
    out.status = body.status;
  }
  if (body.notes !== undefined) out.notes = String(body.notes || '').trim();
  if (body.isArchived !== undefined) out.isArchived = Boolean(body.isArchived);
  return out;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search = '', archived = 'false', ownership } = req.query;
    const filter = { owner: req.user._id, isArchived: archived === 'true' };
    if (ownership && OWNERSHIPS.includes(ownership)) filter.ownership = ownership;
    if (search) {
      const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { registrationNumber: rx }, { ownerName: rx }, { ownerPhone: rx }];
    }
    const machines = await Machine.find(filter).sort({ createdAt: -1 });
    res.json(machines);
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid machine id.');
    const machine = await Machine.findOne({ _id: req.params.id, owner: req.user._id });
    if (!machine) throw new HttpError(404, 'Machine not found.');
    res.json(machine);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = validateMachineFields(req.body || {});
    if (data.pricingType === undefined) data.pricingType = 'PER_ACRE';
    if (data.rate === undefined) data.rate = 0;
    if (data.ownership === 'RENTED' && (!data.ownerName || !data.ownerPhone)) {
      throw new HttpError(400, 'Owner name and owner phone are required for a rented machine.');
    }
    const machine = await Machine.create({ ...data, owner: req.user._id });
    res.status(201).json(machine);
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid machine id.');
    const machine = await Machine.findOne({ _id: req.params.id, owner: req.user._id });
    if (!machine) throw new HttpError(404, 'Machine not found.');
    const data = validateMachineFields(req.body || {}, { partial: true });
    Object.assign(machine, data);
    if (machine.ownership === 'RENTED' && (!machine.ownerName || !machine.ownerPhone)) {
      throw new HttpError(400, 'Owner name and owner phone are required for a rented machine.');
    }
    await machine.save();
    await syncSettlement(machine._id);
    res.json(machine);
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid machine id.');
    const machine = await Machine.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { isArchived: true },
      { new: true }
    );
    if (!machine) throw new HttpError(404, 'Machine not found.');
    res.json({ message: 'Machine archived. History is kept.', machine });
  })
);

router.patch(
  '/:id/status',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid machine id.');
    const { status } = req.body || {};
    if (!STATUSES.includes(status)) throw new HttpError(400, 'Status must be AVAILABLE, IN_USE or MAINTENANCE.');
    const machine = await Machine.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { status },
      { new: true, runValidators: true }
    );
    if (!machine) throw new HttpError(404, 'Machine not found.');
    res.json(machine);
  })
);

router.get(
  '/:id/summary',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid machine id.');
    const machine = await Machine.findOne({ _id: req.params.id, owner: req.user._id });
    if (!machine) throw new HttpError(404, 'Machine not found.');

    const records = await HarvestRecord.find({ owner: req.user._id, machine: machine._id })
      .select('harvestDate acres totalMachineAmount totalFarmerAmount')
      .lean();
    const expenses = await Expense.find({ owner: req.user._id, machine: machine._id, isArchived: false })
      .select('amount category')
      .lean();
    const expensesTotal = round2(sum(expenses, 'amount'));
    const settlement = await MachineSettlement.findOne({ owner: req.user._id, machine: machine._id }).lean();

    const isRented = machine.ownership === 'RENTED';
    const grossMachineAmount = round2(sum(records, 'totalMachineAmount'));
    const deductedExpenses = isRented ? expensesTotal : 0;
    const netPayable = isRented ? round2(grossMachineAmount - deductedExpenses) : 0;
    const paidAmount = isRented ? round2(settlement?.paidAmount || 0) : 0;
    const pendingAmount = isRented ? round2(netPayable - paidAmount) : 0;

    res.json({
      machine,
      jobs: records.length,
      totalAcres: round2(sum(records, 'acres')),
      farmerBilled: round2(sum(records, 'totalFarmerAmount')),
      grossMachineAmount,
      expensesTotal,
      deductedExpenses,
      agencyExpenses: isRented ? 0 : expensesTotal,
      netPayable,
      paidAmount,
      pendingAmount,
      settlementId: settlement?._id || null,
      lastHarvestDate: records.length ? new Date(Math.max(...records.map((r) => new Date(r.harvestDate).getTime()))) : null,
    });
  })
);

router.get(
  '/:id/settlements',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid machine id.');
    const settlements = await MachineSettlement.find({ owner: req.user._id, machine: req.params.id }).sort({ createdAt: -1 });
    res.json(settlements);
  })
);

export default router;
