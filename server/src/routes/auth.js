import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { asyncHandler, requireAuth } from '../middleware/auth.js';
import { normalisePhone } from '../utils/helpers.js';
import { revokedTokens } from '../utils/tokenStore.js';

const router = express.Router();

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { phone, password } = req.body || {};
    const portal = String(req.body?.portal || '');
    if (!phone || !password) {
      return res.status(400).json({ message: 'Phone number and password are required.' });
    }
    const normalised = normalisePhone(phone);
    const candidates = [String(phone).trim(), normalised, '91' + normalised];
    const user = await User.findOne({ phone: { $in: candidates } });
    if (!user) return res.status(401).json({ message: 'Invalid phone number or password.' });

    const ok = await bcrypt.compare(String(password), user.passwordHash);
    if (!ok) return res.status(401).json({ message: 'Invalid phone number or password.' });

    if (portal === 'superadmin' && user.role !== 'SUPERADMIN') {
      return res.status(403).json({ message: 'This account is not a super admin.' });
    }

    const token = jwt.sign({ sub: String(user._id), role: user.role }, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    });
    res.json({
      token,
      user: { _id: user._id, name: user.name, phone: user.phone, role: user.role },
    });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  })
);

router.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    revokedTokens.add(req.token);
    res.json({ message: 'Logged out.' });
  })
);

export default router;
