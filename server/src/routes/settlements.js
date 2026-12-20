import express from 'express';
import mongoose from 'mongoose';
import MachineSettlement from '../models/MachineSettlement.js';
import HarvestRecord from '../models/HarvestRecord.js';
import Expense from '../models/Expense.js';
import { asyncHandler, HttpError } from '../middleware/auth.js';
import { parseISTDateTime, round2 } from '../utils/helpers.js';

const router = express.Router();
const PAYMENT_METHODS = ['CASH', 'UPI', 'BANK', 'OTHER'];

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const settlements = await MachineSettlement.find({ owner: req.user._id })
      .populate('machine', 'name registrationNumber ownership ownerName ownerPhone type status')
      .sort({ pendingAmount: -1, createdAt: -1 });
    res.json(settlements);
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid settlement id.');
    const settlement = await MachineSettlement.findOne({ _id: req.params.id, owner: req.user._id }).populate(
      'machine',
      'name registrationNumber ownership ownerName ownerPhone type status pricingType rate'
    );
    if (!settlement) throw new HttpError(404, 'Settlement not found.');

    const records = await HarvestRecord.find({ owner: req.user._id, machine: settlement.machine._id })
      .populate('farmer', 'name phone village')
      .sort({ harvestDate: -1 });
    const expenses = await Expense.find({ owner: req.user._id, machine: settlement.machine._id, isArchived: false }).sort({
      expenseDate: -1,
    });

    res.json({ settlement, records, expenses });
  })
);

router.post(
  '/:id/payments',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid settlement id.');
    const settlement = await MachineSettlement.findOne({ _id: req.params.id, owner: req.user._id });
    if (!settlement) throw new HttpError(404, 'Settlement not found.');
    const { amount, method, paidAt, note } = req.body || {};
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) throw new HttpError(400, 'Payout amount must be greater than 0.');
    const clean = round2(value);
    const pending = round2(settlement.pendingAmount);
    if (pending <= 0.005) throw new HttpError(400, 'Nothing is pending for this settlement.');
    if (clean > pending + 0.005) {
      throw new HttpError(400, `Payout (₹${clean}) exceeds the pending amount (₹${pending}).`);
    }
    const paidDate = paidAt ? parseISTDateTime(paidAt) : new Date();
    if (Number.isNaN(paidDate.getTime())) throw new HttpError(400, 'Invalid payout date.');
    settlement.payments.push({
      amount: clean,
      method: PAYMENT_METHODS.includes(method) ? method : 'CASH',
      paidAt: paidDate,
      note: String(note || '').trim(),
    });
    settlement.paidAmount = round2(settlement.paidAmount + clean);
    settlement.pendingAmount = round2(settlement.netPayable - settlement.paidAmount);
    settlement.status = settlement.pendingAmount <= 0.005 ? 'SETTLED' : 'PARTIAL';
    await settlement.save();
    res
      .status(201)
      .json(await MachineSettlement.findById(settlement._id).populate('machine', 'name ownership ownerName ownerPhone'));
  })
);

export default router;
