import express from 'express';
import SheetSync from '../models/SheetSync.js';
import { asyncHandler, HttpError } from '../middleware/auth.js';
import { isValidDateStr, localDateStr, syncDay } from '../services/activitySheet.js';

const router = express.Router();

router.get(
  '/status',
  asyncHandler(async (req, res) => {
    const rawHour = Number(process.env.SHEET_SYNC_HOUR ?? 22);
    const hour = Number.isInteger(rawHour) && rawHour >= 0 && rawHour <= 23 ? rawHour : 22;
    const syncs = await SheetSync.find({ owner: req.user._id }).sort({ date: -1 }).limit(14).lean();
    res.json({
      configured: Boolean(process.env.GOOGLE_SHEET_WEBHOOK_URL),
      syncHour: hour,
      today: localDateStr(),
      syncs,
    });
  })
);

// Manual sync: { "date": "YYYY-MM-DD", "force": true } — date defaults to today.
router.post(
  '/sync',
  asyncHandler(async (req, res) => {
    const { date, force = false } = req.body || {};
    const day = String(date || localDateStr());
    if (!isValidDateStr(day)) throw new HttpError(400, 'Use date format YYYY-MM-DD.');
    const result = await syncDay(day, { force: force === true, ownerId: req.user._id });
    res.json(result);
  })
);

export default router;
