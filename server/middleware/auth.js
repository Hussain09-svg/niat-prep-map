import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { isSupabaseAuthConfigured, verifySupabaseToken } from '../services/supabaseAuthService.js';

export function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      email: user.email,
      phone: user.phone,
      name: user.name,
    },
    config.jwtSecret,
    { expiresIn: '7d' }
  );
}

/**
 * Attaches req.user when a valid local JWT or Supabase Auth access token is present.
 */
export async function optionalAuth(req, _res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }

  const token = header.slice(7).trim();
  const db = getDb();

  // 1. Try local JWT first
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const user = await db.get(
      'SELECT id, name, email, phone, role, admin_status, selected_semester, exam_target_date FROM users WHERE id = ?',
      [payload.id]
    );
    if (user) {
      if (user.role === 'admin' && user.admin_status !== 'approved') {
        req.user = null;
        return next();
      }
      req.user = user;
      return next();
    }
  } catch {
    // Fall through to Supabase Auth token verification if configured
  }

  // 2. Try Supabase Auth JWT if configured
  if (isSupabaseAuthConfigured()) {
    const sbUser = await verifySupabaseToken(token);
    if (sbUser) {
      let localUser = await db.get(
        'SELECT id, name, email, phone, role, admin_status, selected_semester, exam_target_date FROM users WHERE supabase_uid = ? OR (email IS NOT NULL AND email = ?)',
        [sbUser.id, sbUser.email || '']
      );
      if (!localUser) {
        const displayName =
          sbUser.user_metadata?.name ||
          (sbUser.email ? sbUser.email.split('@')[0] : null) ||
          (sbUser.phone ? `Student ${sbUser.phone.slice(-4)}` : 'Student');
        const targetDate = new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const ins = await db.run(
          `INSERT INTO users (supabase_uid, name, email, phone, role, selected_semester, exam_target_date)
           VALUES (?, ?, ?, ?, 'student', 3, ?)`,
          [sbUser.id, displayName, sbUser.email || null, sbUser.phone || null, targetDate]
        );
        localUser = await db.get(
          'SELECT id, name, email, phone, role, admin_status, selected_semester, exam_target_date FROM users WHERE id = ?',
          [ins.lastInsertRowid]
        );
      }
      if (localUser?.role === 'admin' && localUser.admin_status !== 'approved') {
        req.user = null;
        return next();
      }
      req.user = localUser || null;
      return next();
    }
  }

  req.user = null;
  next();
}

export async function requireAuth(req, res, next) {
  await optionalAuth(req, res, () => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    next();
  });
}

export async function requireAdmin(req, res, next) {
  await optionalAuth(req, res, () => {
    if (!req.user) {
      return res.status(401).json({ error: 'Admin authentication required.' });
    }
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: Admin privileges required.' });
    }
    next();
  });
}
