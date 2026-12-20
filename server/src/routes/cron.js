import express from 'express';
import User from '../models/User.js';
import { localDateStr, syncDay } from '../services/activitySheet.js';

const router = express.Router();

// Vercel Cron calls GET /api/cron/sheet once a day.
// Vercel sends "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set in the project.
router.get('/sheet', async (req, res, next) => {
  try {
    const secret = process.env.CRON_SECRET;
    if (secret && req.headers.authorization !== `Bearer ${secret}`) {
      return res.status(401).json({ message: 'Unauthorized.' });
    }
    const date = localDateStr();
    const users = await User.find().select('_id name').lean();
    const results = [];
    for (const user of users) {
      const who = user.name || String(user._id);
      try {
        const result = await syncDay(date, { ownerId: user._id });
        results.push({ user: who, ...result });
      } catch (err) {
        results.push({ user: who, date, status: 'FAILED', error: err.message });
      }
    }
    return res.json({ date, results });
  } catch (err) {
    return next(err);
  }
});

export default router;
