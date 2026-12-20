import express from 'express';
import mongoose from 'mongoose';
import Expense from '../models/Expense.js';
import Machine from '../models/Machine.js';
import { asyncHandler, HttpError } from '../middleware/auth.js';
import { istDayEnd, istDayStart, parseISTDateTime, round2, syncSettlement } from '../utils/helpers.js';

const router = express.Router();
const CATEGORIES = ['DIESEL', 'REPAIRS', 'MAINTENANCE', 'TRANSPORT', 'DRIVER', 'OTHER'];

function parseExpenseBody(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.machine !== undefined) {
    if (!mongoose.isValidObjectId(body.machine)) throw new HttpError(400, 'A valid machine is required.');
    out.machine = body.machine;
  }
  if (!partial || body.category !== undefined) {
    if (!CATEGORIES.includes(body.category)) throw new HttpError(400, 'Category must be one of ' + CATEGORIES.join(', ') + '.');
    out.category = body.category;
  }
  if (body.amount !== undefined || !partial) {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, 'Amount must be greater than 0.');
    out.amount = round2(amount);
  }
  if (!partial || body.expenseDate !== undefined) {
    const d = parseISTDateTime(body.expenseDate);
    if (!body.expenseDate || Number.isNaN(d.getTime())) throw new HttpError(400, 'A valid expense date is required.');
    out.expenseDate = d;
  }
  if (body.description !== undefined) out.description = String(body.description || '').trim();
  if (body.receiptUrl !== undefined) out.receiptUrl = String(body.receiptUrl || '').trim();
  return out;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { machineId, category, from, to, archived = 'false' } = req.query;
    const filter = { owner: req.user._id, isArchived: archived === 'true' };
    if (mongoose.isValidObjectId(machineId)) filter.machine = machineId;
    if (CATEGORIES.includes(category)) filter.category = category;
    if (from || to) {
      filter.expenseDate = {};
      if (from) filter.expenseDate.$gte = istDayStart(String(from));
      if (to) filter.expenseDate.$lte = istDayEnd(String(to));
    }
    const expenses = await Expense.find(filter).populate('machine', 'name ownership ownerName').sort({ expenseDate: -1, createdAt: -1 });
    res.json(expenses);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parseExpenseBody(req.body || {});
    const machine = await Machine.findOne({ _id: data.machine, owner: req.user._id });
    if (!machine) throw new HttpError(404, 'Machine not found.');
    const expense = await Expense.create({ ...data, owner: req.user._id });
    await syncSettlement(machine._id);
    res.status(201).json(await Expense.findById(expense._id).populate('machine', 'name ownership ownerName'));
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid expense id.');
    const expense = await Expense.findOne({ _id: req.params.id, owner: req.user._id });
    if (!expense) throw new HttpError(404, 'Expense not found.');
    if (expense.isArchived) throw new HttpError(400, 'Archived expenses cannot be edited.');
    const data = parseExpenseBody(req.body || {}, { partial: true });
    const oldMachine = expense.machine;
    if (data.machine) {
      const machine = await Machine.findOne({ _id: data.machine, owner: req.user._id });
      if (!machine) throw new HttpError(404, 'Machine not found.');
    }
    Object.assign(expense, data);
    await expense.save();
    await syncSettlement(oldMachine);
    if (expense.machine && String(expense.machine) !== String(oldMachine)) await syncSettlement(expense.machine);
    res.json(await Expense.findById(expense._id).populate('machine', 'name ownership ownerName'));
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid expense id.');
    const expense = await Expense.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { isArchived: true },
      { new: true }
    );
    if (!expense) throw new HttpError(404, 'Expense not found.');
    await syncSettlement(expense.machine);
    res.json({ message: 'Expense archived.', expense });
  })
);

export default router;
