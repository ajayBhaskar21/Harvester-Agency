import mongoose from 'mongoose';
import HarvestRecord from '../models/HarvestRecord.js';
import Farmer from '../models/Farmer.js';
import Machine from '../models/Machine.js';
import Expense from '../models/Expense.js';
import MachineSettlement from '../models/MachineSettlement.js';

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const sum = (arr, pick) => arr.reduce((acc, item) => acc + Number(typeof pick === 'function' ? pick(item) : item[pick] || 0), 0);

export function formatINR(amount) {
  const value = round2(Number(amount) || 0);
  return '₹' + value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

/* ---------- India time helpers ----------
 * The server runs in UTC on Vercel, so reading getHours()/getDate() gives UTC.
 * All dates printed or grouped by the server use a fixed IST offset (+05:30).
 */
export const IST_OFFSET_MINUTES = 330;

/** A date shifted to IST, so getUTC* parts read as IST wall-clock parts. */
export function toIST(date = new Date()) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + IST_OFFSET_MINUTES * 60 * 1000);
}

/** IST calendar date as YYYY-MM-DD. */
export function istDateStr(date = new Date()) {
  const d = toIST(date);
  if (!d) return '';
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Parse a date sent by the app. A value with no time zone (for example
 * "2026-12-19T22:00" from a datetime-local input) is read as IST, not as UTC.
 * The server runs in UTC on Vercel, so a plain new Date() would shift it by 5:30.
 */
export function parseISTDateTime(value) {
  if (value instanceof Date) return value;
  const s = String(value ?? '').trim();
  if (!s) return new Date(NaN);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T00:00:00.000+05:30`);
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) return new Date(s);
  return new Date(`${s}+05:30`);
}

/** First moment of an IST day (YYYY-MM-DD) as a real Date. */
export function istDayStart(dateStr) {
  const d = new Date(`${dateStr}T00:00:00.000+05:30`);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

/** Last moment of an IST day (YYYY-MM-DD) as a real Date. */
export function istDayEnd(dateStr) {
  const start = istDayStart(dateStr);
  return start ? new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1) : null;
}

export function formatDate(date) {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

/** Date with time in IST, e.g. "19 Dec 2026, 07:15 PM". */
export function formatDateTime(date) {
  if (!date) return '';
  const d = toIST(date);
  if (!d) return '';
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = d.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' });
  let hours = d.getUTCHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const minutes = String(d.getUTCMinutes()).padStart(2, '0');
  return `${day} ${month} ${d.getUTCFullYear()}, ${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
}

/** Keep only digits. */
export function digitsOnly(phone) {
  return String(phone || '').replace(/\D/g, '');
}

/** Normalise an Indian phone number for wa.me (adds country code 91 to 10-digit numbers). */
export function phoneForWhatsApp(phone) {
  let d = digitsOnly(phone);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = '91' + d;
  if (d.length === 13 && d.startsWith('091')) d = d.slice(1);
  return d;
}

/** Normalise a phone number for login lookup. */
export function normalisePhone(phone) {
  let d = digitsOnly(phone);
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}

export function computeFarmerTotal(acres, pricingType, rate) {
  const total = pricingType === 'PER_ACRE' ? Number(acres) * Number(rate) : Number(rate);
  return round2(total);
}

export function computeMachineTotal(acres, pricingType, rate, ownership) {
  if (ownership === 'AGENCY') return 0;
  const total = pricingType === 'PER_ACRE' ? Number(acres) * Number(rate) : Number(rate);
  return round2(total);
}

export function paymentStatusFor(total, paid) {
  if (paid <= 0) return 'UNPAID';
  if (paid + 0.005 >= total) return 'PAID';
  return 'PARTIAL';
}

export function daysSince(date) {
  if (!date) return 0;
  const start = istDayStart(istDateStr(new Date(date)));
  const today = istDayStart(istDateStr());
  if (!start || !today) return 0;
  return Math.max(0, Math.round((today - start) / 86400000));
}

/** Build the prefilled WhatsApp text for an INITIAL message or a REMINDER with live balances. */
export function buildWhatsAppMessage({ farmer, record, machine, total, paid, pending }) {
  const lines = [];
  const name = farmer?.name ? farmer.name : 'Farmer';
  lines.push(`Hello ${name},`);
  const machinePart = machine ? ` with ${machine.name}` : '';
  lines.push(`Harvesting completed on ${formatDateTime(record.harvestDate)} for ${record.acres} acre(s)${machinePart}.`);
  if (paid <= 0) {
    lines.push(`Your harvesting amount is ${formatINR(total)}. Please make the payment.`);
  } else if (pending > 0.005) {
    lines.push(`Your harvesting amount is ${formatINR(total)}. You have paid ${formatINR(paid)}. Remaining amount: ${formatINR(pending)}. Kindly pay the balance.`);
  } else {
    lines.push(`Your harvesting amount is ${formatINR(total)}. You have paid ${formatINR(paid)}. Payment is complete. Thank you!`);
  }
  return lines.join('\n');
}

export function whatsappUrl(phone, text) {
  return `https://wa.me/${phoneForWhatsApp(phone)}?text=${encodeURIComponent(text)}`;
}

/** Sequential record code for one owner: HR001, HR002, ... */
export async function nextRecordCode(ownerId) {
  if (!ownerId) throw new Error('ownerId is required.');
  const [row] = await HarvestRecord.aggregate([
    {
      $match: {
        owner: new mongoose.Types.ObjectId(String(ownerId)),
        recordCode: { $type: 'string', $regex: /^HR\d+$/ },
      },
    },
    { $project: { n: { $toInt: { $substrBytes: ['$recordCode', 2, 20] } } } },
    { $group: { _id: null, max: { $max: '$n' } } },
  ]);
  const next = (row?.max || 0) + 1;
  return 'HR' + String(next).padStart(3, '0');
}

/** Recalculate a farmer's rollups from harvest records. */
export async function recalcFarmer(farmerId) {
  if (!farmerId) return;
  const records = await HarvestRecord.find({ farmer: farmerId })
    .select('acres totalFarmerAmount farmerPaidAmount farmerPendingAmount recordStatus')
    .lean();
  const totalRecords = records.length;
  const totalAcres = round2(sum(records, 'acres'));
  const totalBilled = round2(sum(records, 'totalFarmerAmount'));
  const totalPaid = round2(sum(records, 'farmerPaidAmount'));
  const totalPending = round2(
    records.filter((r) => r.recordStatus === 'OPEN').reduce((acc, r) => acc + Number(r.farmerPendingAmount || 0), 0)
  );
  await Farmer.findByIdAndUpdate(farmerId, { totalRecords, totalAcres, totalBilled, totalPaid, totalPending });
}

/**
 * Recalculate (or create) the machine owner settlement ledger for a machine.
 * Rented machines only: net payable = gross machine amount - expenses paid by agency.
 * Agency-owned machines have no owner payout ledger.
 */
export async function syncSettlement(machineId) {
  if (!machineId) return null;
  const machine = await Machine.findById(machineId);
  if (!machine) return null;

  let settlement = await MachineSettlement.findOne({ machine: machine._id, owner: machine.owner });

  if (machine.ownership === 'AGENCY') {
    if (settlement && settlement.payments.length === 0) {
      await settlement.deleteOne();
    }
    return null;
  }

  const records = await HarvestRecord.find({ machine: machine._id })
    .select('acres harvestDate totalMachineAmount')
    .lean();
  const [expenseAgg] = await Expense.aggregate([
    { $match: { machine: machine._id, isArchived: false } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const totalExpensesDeducted = round2(expenseAgg?.total || 0);

  if (!settlement) {
    if (records.length === 0) return null;
    settlement = new MachineSettlement({ owner: machine.owner, machine: machine._id, payments: [] });
  } else if (records.length === 0 && settlement.payments.length === 0) {
    await settlement.deleteOne();
    return null;
  }

  const grossMachineAmount = round2(sum(records, 'totalMachineAmount'));
  const totalAcres = round2(sum(records, 'acres'));
  const paidAmount = round2(sum(settlement.payments, 'amount'));
  const netPayable = round2(grossMachineAmount - totalExpensesDeducted);
  const pendingAmount = round2(netPayable - paidAmount);

  settlement.ownerName = machine.ownerName || '';
  settlement.periodStart = records.length ? new Date(Math.min(...records.map((r) => new Date(r.harvestDate).getTime()))) : null;
  settlement.periodEnd = records.length ? new Date(Math.max(...records.map((r) => new Date(r.harvestDate).getTime()))) : null;
  settlement.totalAcres = totalAcres;
  settlement.grossMachineAmount = grossMachineAmount;
  settlement.totalExpensesDeducted = totalExpensesDeducted;
  settlement.netPayable = netPayable;
  settlement.paidAmount = paidAmount;
  settlement.pendingAmount = pendingAmount;
  if (pendingAmount <= 0.005) {
    settlement.status = paidAmount > 0 || netPayable <= 0 ? 'SETTLED' : 'OPEN';
  } else {
    settlement.status = paidAmount > 0 ? 'PARTIAL' : 'OPEN';
  }
  await settlement.save();
  return settlement;
}
