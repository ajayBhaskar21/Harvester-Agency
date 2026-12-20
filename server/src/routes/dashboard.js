import express from 'express';
import HarvestRecord from '../models/HarvestRecord.js';
import Farmer from '../models/Farmer.js';
import Machine from '../models/Machine.js';
import Expense from '../models/Expense.js';
import MachineSettlement from '../models/MachineSettlement.js';
import FarmerPayment from '../models/FarmerPayment.js';
import { asyncHandler } from '../middleware/auth.js';
import { daysSince, round2, sum, toIST } from '../utils/helpers.js';

const router = express.Router();

// Months use IST, because the server runs in UTC on Vercel.
const monthKey = (d) => {
  const date = toIST(d);
  if (!date) return '';
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
};

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function lastMonths(count) {
  const out = [];
  const now = toIST();
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push({
      key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
      label: MONTH_SHORT[d.getUTCMonth()] + ' ' + String(d.getUTCFullYear()).slice(2),
    });
  }
  return out;
}

router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const owner = req.user._id;
    const [records, expenses, settlements, activeFarmers, machines, recentPayments] = await Promise.all([
      HarvestRecord.find({ owner })
        .populate('farmer', 'name phone village')
        .populate('machine', 'name ownership ownerName')
        .lean(),
      Expense.find({ owner, isArchived: false }).populate('machine', 'name ownership').lean(),
      MachineSettlement.find({ owner }).populate('machine', 'name ownership ownerName').lean(),
      Farmer.countDocuments({ owner, isArchived: false }),
      Machine.find({ owner, isArchived: false }).lean(),
      FarmerPayment.find({ owner })
        .sort({ paidAt: -1, createdAt: -1 })
        .limit(6)
        .populate('farmer', 'name phone')
        .populate('harvestRecord', 'recordCode')
        .lean(),
    ]);

    const openRecords = records.filter((r) => r.recordStatus === 'OPEN');
    const rentedRecords = records.filter((r) => r.machine?.ownership === 'RENTED');

    const farmerBilled = round2(sum(records, 'totalFarmerAmount'));
    const farmerCollected = round2(sum(records, 'farmerPaidAmount'));
    const farmerPending = round2(openRecords.reduce((a, r) => a + Math.max(0, Number(r.farmerPendingAmount || 0)), 0));
    const writtenOffAmount = round2(
      records.filter((r) => r.closeReason === 'WRITTEN_OFF').reduce((a, r) => a + Number(r.farmerPendingAmount || 0), 0)
    );

    const rentedGross = round2(sum(rentedRecords, 'totalMachineAmount'));
    const expensesRented = round2(expenses.filter((e) => e.machine?.ownership === 'RENTED').reduce((a, e) => a + e.amount, 0));
    const expensesOwned = round2(expenses.filter((e) => e.machine?.ownership === 'AGENCY').reduce((a, e) => a + e.amount, 0));
    const totalExpenses = round2(expensesRented + expensesOwned);

    const ownerPaid = round2(settlements.reduce((a, s) => a + Number(s.paidAmount || 0), 0));
    const ownerPending = round2(
      settlements.filter((s) => s.pendingAmount > 0.005).reduce((a, s) => a + Number(s.pendingAmount || 0), 0)
    );
    const ownerNetPayable = round2(settlements.reduce((a, s) => a + Number(s.netPayable || 0), 0));

    const agencyNetProfit = round2(farmerBilled - rentedGross - expensesOwned);

    // Monthly revenue vs expenses (last 6 months)
    const months = lastMonths(6);
    const chartMap = new Map(months.map((m) => [m.key, { ...m, revenue: 0, expenses: 0, collections: 0, machineGross: 0 }]));
    records.forEach((r) => {
      const bucket = chartMap.get(monthKey(r.harvestDate));
      if (!bucket) return;
      bucket.revenue += Number(r.totalFarmerAmount || 0);
      bucket.collections += Number(r.farmerPaidAmount || 0);
      if (r.machine?.ownership === 'RENTED') bucket.machineGross += Number(r.totalMachineAmount || 0);
    });
    expenses.forEach((e) => {
      const bucket = chartMap.get(monthKey(e.expenseDate));
      if (bucket) bucket.expenses += Number(e.amount || 0);
    });
    const monthly = [...chartMap.values()].map((m) => ({
      ...m,
      revenue: round2(m.revenue),
      expenses: round2(m.expenses),
      collections: round2(m.collections),
      machineGross: round2(m.machineGross),
      profit: round2(m.revenue - m.machineGross - m.expenses),
    }));

    const recentRecords = [...records]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 5)
      .map((r) => ({
        _id: r._id,
        recordCode: r.recordCode,
        farmer: r.farmer,
        machine: r.machine,
        harvestDate: r.harvestDate,
        acres: r.acres,
        totalFarmerAmount: r.totalFarmerAmount,
        farmerPaidAmount: r.farmerPaidAmount,
        farmerPendingAmount: r.farmerPendingAmount,
        paymentStatus: r.paymentStatus,
        recordStatus: r.recordStatus,
      }));

    const pendingFarmers = openRecords
      .filter((r) => r.farmerPendingAmount > 0)
      .map((r) => ({
        _id: r._id,
        recordCode: r.recordCode,
        farmer: r.farmer,
        harvestDate: r.harvestDate,
        acres: r.acres,
        totalFarmerAmount: r.totalFarmerAmount,
        farmerPaidAmount: r.farmerPaidAmount,
        farmerPendingAmount: r.farmerPendingAmount,
        daysSinceHarvest: daysSince(r.harvestDate),
      }))
      .sort((a, b) => b.daysSinceHarvest - a.daysSinceHarvest);

    const pendingOwners = settlements
      .filter((s) => s.pendingAmount > 0.005)
      .map((s) => ({
        _id: s._id,
        machine: s.machine,
        ownerName: s.ownerName || s.machine?.ownerName || '',
        grossMachineAmount: s.grossMachineAmount,
        totalExpensesDeducted: s.totalExpensesDeducted,
        netPayable: s.netPayable,
        paidAmount: s.paidAmount,
        pendingAmount: s.pendingAmount,
        status: s.status,
      }))
      .sort((a, b) => b.pendingAmount - a.pendingAmount);

    res.json({
      kpis: {
        totalFarmers: activeFarmers,
        totalMachines: machines.length,
        ownedMachines: machines.filter((m) => m.ownership === 'AGENCY').length,
        rentedMachines: machines.filter((m) => m.ownership === 'RENTED').length,
        totalRecords: records.length,
        openRecords: openRecords.length,
        closedRecords: records.length - openRecords.length,
        totalAcres: round2(sum(records, 'acres')),
        farmerBilled,
        farmerCollected,
        farmerPending,
        pendingFarmersCount: pendingFarmers.length,
        writtenOffAmount,
        rentedGrossMachineAmount: rentedGross,
        expensesDeducted: expensesRented,
        ownedExpenses: expensesOwned,
        totalExpenses,
        ownerNetPayable,
        ownerPaid,
        ownerPending,
        pendingOwnersCount: pendingOwners.length,
        agencyNetProfit,
      },
      recentRecords,
      recentPayments,
      pendingFarmers: pendingFarmers.slice(0, 5),
      pendingOwners: pendingOwners.slice(0, 5),
      monthly,
    });
  })
);

export default router;
