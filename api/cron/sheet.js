import { ensureDb } from '../../server/src/config/db.js';
import { localDateStr, syncDay } from '../../server/src/services/activitySheet.js';
import User from '../../server/src/models/User.js';

// Vercel Cron: once a day, send each admin's harvest activity for that day to the Google Sheet.
// Vercel sends "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set in the project.
export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ message: 'Unauthorized.' });
  }
  await ensureDb();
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
}
