import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { revokedTokens } from '../utils/tokenStore.js';

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return res.status(401).json({ message: 'Not authenticated. Please log in.' });
    if (revokedTokens.has(token)) return res.status(401).json({ message: 'Session ended. Please log in again.' });

    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return res.status(401).json({ message: 'Session expired. Please log in again.' });
    }
    const user = await User.findById(payload.sub).select('-passwordHash');
    if (!user) return res.status(401).json({ message: 'Account not found.' });

    req.user = user;
    req.token = token;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireSuperAdmin(req, res, next) {
  if (req.user?.role !== 'SUPERADMIN') {
    return res.status(403).json({ message: 'Super admin access only.' });
  }
  next();
}

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
