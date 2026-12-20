import HarvestRecord from '../models/HarvestRecord.js';
import SheetSync from '../models/SheetSync.js';
import User from '../models/User.js';
import { formatDateTime } from '../utils/helpers.js';

/** True for a real calendar date in YYYY-MM-DD form. */
export function isValidDateStr(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

// Local date as YYYY-MM-DD (server time zone).
export function localDateStr(d = new Date()) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

/**
 * Harvest activity for one day and one admin (by createdAt): each entry has the record id and
 * its sheet row [date & time, farmer name, phone, acres, amount, machine name].
 */
export async function buildEntriesForDay(dateStr, ownerId) {
  if (!ownerId) throw new Error('ownerId is required.');
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) throw new Error('Use date format YYYY-MM-DD.');
  const start = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
  const end = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999);
  const records = await HarvestRecord.find({ owner: ownerId, createdAt: { $gte: start, $lte: end } })
    .populate('farmer', 'name phone')
    .populate('machine', 'name')
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  return records.map((r) => ({
    id: String(r._id),
    row: [
      formatDateTime(r.createdAt),
      r.farmer?.name || '',
      r.farmer?.phone || '',
      String(r.acres ?? ''),
      String(r.totalFarmerAmount ?? ''),
      r.machine?.name || '',
    ],
  }));
}

async function postRows(rows) {
  const url = process.env.GOOGLE_SHEET_WEBHOOK_URL;
  if (!url) throw new Error('GOOGLE_SHEET_WEBHOOK_URL is not set in server/.env.');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: process.env.GOOGLE_SHEET_WEBHOOK_SECRET || '', rows }),
    signal: AbortSignal.timeout(20000),
  });
  const text = (await res.text()).trim();
  if (!res.ok) throw new Error(`Google Sheet webhook returned HTTP ${res.status}: ${text.slice(0, 200)}`);
  // Apps Script answers HTTP 200 even for errors, so read the body.
  let ok = false;
  try {
    const data = JSON.parse(text);
    ok = data?.ok !== false && !data?.error;
  } catch {
    ok = /^ok\b/i.test(text);
  }
  if (!ok) {
    if (/bad secret/i.test(text)) throw new Error('Google Sheet webhook rejected the secret. Check GOOGLE_SHEET_WEBHOOK_SECRET.');
    throw new Error(`Google Sheet webhook did not accept the rows: ${text.slice(0, 200) || 'empty reply'}`);
  }
}

/**
 * Send one admin's harvest activity for one day to the Google Sheet webhook (Apps Script).
 * Only records not yet sent for that day by that admin are posted, so a late record is added
 * without repeating earlier rows. The day is marked SENT only after the webhook accepts.
 */
export async function syncDay(dateStr, { force = false, ownerId } = {}) {
  if (!ownerId) throw new Error('ownerId is required.');
  const date = dateStr || localDateStr();
  if (!isValidDateStr(date)) throw new Error('Use date format YYYY-MM-DD.');

  const existing = await SheetSync.findOne({ owner: ownerId, date }).lean();
  const entries = await buildEntriesForDay(date, ownerId);
  if (!process.env.GOOGLE_SHEET_WEBHOOK_URL) {
    return { date, status: 'NOT_CONFIGURED', rows: entries.length };
  }

  let sentIds = existing?.status === 'SENT' ? existing.recordIds || [] : [];
  // Old sync records (before per-record tracking) stored only a row count:
  // treat the first N records of the day as already sent.
  if (existing?.status === 'SENT' && sentIds.length === 0 && existing.rows > 0) {
    sentIds = entries.slice(0, existing.rows).map((e) => e.id);
  }
  const sentSet = new Set(force ? [] : sentIds);
  const pending = entries.filter((e) => !sentSet.has(e.id));

  if (entries.length === 0) return { date, status: 'NO_ACTIVITY', rows: 0 };
  if (pending.length === 0) {
    return { date, status: 'ALREADY_SENT', rows: entries.length, syncedAt: existing?.syncedAt };
  }

  try {
    await postRows(pending.map((e) => e.row));
    const allIds = [...new Set([...(force ? [] : sentIds), ...pending.map((e) => e.id)])];
    const saved = await SheetSync.findOneAndUpdate(
      { owner: ownerId, date },
      { owner: ownerId, date, status: 'SENT', rows: entries.length, recordIds: allIds, error: '', syncedAt: new Date() },
      { upsert: true, new: true }
    );
    return { date, status: 'SENT', rows: entries.length, added: pending.length, syncedAt: saved.syncedAt };
  } catch (err) {
    await SheetSync.findOneAndUpdate(
      { owner: ownerId, date },
      { owner: ownerId, date, status: 'FAILED', rows: entries.length, recordIds: sentIds, error: err.message, syncedAt: new Date() },
      { upsert: true }
    );
    throw err;
  }
}

let timer = null;
let busy = false;

/**
 * Check every minute. After SHEET_SYNC_HOUR (default 22 = 10 PM, server local time),
 * send each admin's new activity rows for the day. Records added later that day are sent
 * on a later check, because each record is tracked by its id.
 */
export function startActivitySheetScheduler() {
  if (timer) return;
  const rawHour = Number(process.env.SHEET_SYNC_HOUR ?? 22);
  const hour = Number.isInteger(rawHour) && rawHour >= 0 && rawHour <= 23 ? rawHour : 22;

  const tick = async () => {
    if (busy) return;
    if (!process.env.GOOGLE_SHEET_WEBHOOK_URL) return;
    const now = new Date();
    if (now.getHours() < hour) return;
    const date = localDateStr(now);
    busy = true;
    try {
      const users = await User.find().select('_id name').lean();
      for (const user of users) {
        const result = await syncDay(date, { ownerId: user._id });
        if (result.status === 'SENT') {
          console.log(
            `[sheet] Activity log for ${date} (${user.name || user._id}): ${result.status} ` +
              `(${result.added} new row(s), ${result.rows} total)`
          );
        }
      }
    } catch (err) {
      console.error(`[sheet] Activity log failed for ${date}: ${err.message}`);
    } finally {
      busy = false;
    }
  };

  timer = setInterval(tick, 60 * 1000);
  setTimeout(tick, 5000);
  console.log(
    `[sheet] Daily activity log runs at ${String(hour).padStart(2, '0')}:00 (server time). ` +
      (process.env.GOOGLE_SHEET_WEBHOOK_URL ? 'Google Sheet webhook is set.' : 'Set GOOGLE_SHEET_WEBHOOK_URL in server/.env to enable it.')
  );
}
