import express from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/index.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { config } from '../config.js';
import { sendPasswordResetEmail } from '../services/emailService.js';
import {
  getSupabaseAdminClient,
  getSupabaseClient,
  isSupabaseAuthConfigured,
} from '../services/supabaseAuthService.js';

const router = express.Router();

function sanitizeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    admin_status: u.admin_status || 'approved',
    selected_semester: u.selected_semester,
    exam_target_date: u.exam_target_date,
  };
}

// Register student with email & password (uses Supabase Auth when configured + syncs Postgres/SQLite)
router.post('/register', async (req, res) => {
  const { name, email, password, selected_semester = 3 } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const db = getDb();
  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = await db.get('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  let supabaseUid = null;
  if (isSupabaseAuthConfigured()) {
    const sb = getSupabaseClient();
    const { data, error } = await sb.auth.signUp({
      email: normalizedEmail,
      password: String(password),
      options: { data: { name: String(name).trim() } },
    });
    if (error) {
      return res.status(400).json({ error: error.message });
    }
    supabaseUid = data?.user?.id || null;
  }

  const hash = bcrypt.hashSync(password, 10);
  const sem = Math.min(Math.max(Number(selected_semester) || 3, 1), 8);
  const targetDate = new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const result = await db.run(
    `INSERT INTO users (supabase_uid, name, email, password_hash, role, selected_semester, exam_target_date)
     VALUES (?, ?, ?, ?, 'student', ?, ?)`,
    [supabaseUid, String(name).trim(), normalizedEmail, hash, sem, targetDate]
  );

  const user = await db.get('SELECT * FROM users WHERE id = ?', [result.lastInsertRowid]);
  return res.status(201).json({ token: signToken(user), user: sanitizeUser(user) });
});

// Create new Admin account (requires approval from an existing approved admin unless 0 admins exist)
router.post('/admin/register', async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const db = getDb();
  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = await db.get('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  let supabaseUid = null;
  if (isSupabaseAuthConfigured()) {
    const sb = getSupabaseClient();
    const { data, error } = await sb.auth.signUp({
      email: normalizedEmail,
      password: String(password),
      options: { data: { name: String(name).trim() } },
    });
    if (error) {
      return res.status(400).json({ error: error.message });
    }
    supabaseUid = data?.user?.id || null;
  }

  const approvedAdminCount = Number(
    (await db.get("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND admin_status = 'approved'"))?.c || 0
  );
  const nextStatus = approvedAdminCount === 0 ? 'approved' : 'pending';

  const hash = bcrypt.hashSync(String(password), 10);
  const targetDate = new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const result = await db.run(
    `INSERT INTO users (supabase_uid, name, email, password_hash, role, admin_status, selected_semester, exam_target_date)
     VALUES (?, ?, ?, ?, 'admin', ?, 3, ?)`,
    [supabaseUid, String(name).trim(), normalizedEmail, hash, nextStatus, targetDate]
  );

  const created = await db.get('SELECT * FROM users WHERE id = ?', [result.lastInsertRowid]);
  if (nextStatus === 'pending') {
    return res.status(201).json({
      pendingApproval: true,
      user: sanitizeUser(created),
      message:
        'Admin account request created! An existing administrator must approve your account before you can sign in.',
    });
  }

  return res.status(201).json({
    pendingApproval: false,
    token: signToken(created),
    user: sanitizeUser(created),
    message: 'Founding admin account created and activated!',
  });
});

// Email + password login (student or admin)
router.post('/login', async (req, res) => {
  const { email, password, expectedRole } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const db = getDb();
  const normalizedEmail = String(email).trim().toLowerCase();
  let user = await db.get('SELECT * FROM users WHERE email = ?', [normalizedEmail]);

  const checkAdminApproval = (targetUser) => {
    if (targetUser.role === 'admin' && targetUser.admin_status !== 'approved') {
      return targetUser.admin_status === 'rejected'
        ? 'Your admin account request was declined by an administrator.'
        : 'Your admin account is awaiting approval from an existing administrator.';
    }
    return null;
  };

  // If Supabase Auth is configured, allow authenticating via Supabase Auth too
  if (isSupabaseAuthConfigured()) {
    const sb = getSupabaseClient();
    const { data, error } = await sb.auth.signInWithPassword({
      email: normalizedEmail,
      password: String(password),
    });
    if (!error && data?.user) {
      if (!user) {
        const targetDate = new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const ins = await db.run(
          `INSERT INTO users (supabase_uid, name, email, role, selected_semester, exam_target_date)
           VALUES (?, ?, ?, 'student', 3, ?)`,
          [data.user.id, data.user.user_metadata?.name || normalizedEmail.split('@')[0], normalizedEmail, targetDate]
        );
        user = await db.get('SELECT * FROM users WHERE id = ?', [ins.lastInsertRowid]);
      }
      if (expectedRole && user.role !== expectedRole) {
        return res.status(403).json({
          error:
            expectedRole === 'admin'
              ? 'This account does not have Admin privileges.'
              : 'Please use the Admin Portal to sign in as an administrator.',
        });
      }
      const approvalErr = checkAdminApproval(user);
      if (approvalErr) {
        return res.status(403).json({ error: approvalErr });
      }
      return res.json({ token: signToken(user), user: sanitizeUser(user) });
    }
  }

  if (!user || !user.password_hash || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  if (expectedRole && user.role !== expectedRole) {
    return res.status(403).json({
      error:
        expectedRole === 'admin'
          ? 'This account does not have Admin privileges.'
          : 'Please use the Admin Portal to sign in as an administrator.',
    });
  }

  const approvalErr = checkAdminApproval(user);
  if (approvalErr) {
    return res.status(403).json({ error: approvalErr });
  }

  return res.json({ token: signToken(user), user: sanitizeUser(user) });
});

// Magic link request
router.post('/magic-link/request', async (req, res) => {
  const { email } = req.body || {};
  if (!email || !String(email).includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const tokenCode = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  const db = getDb();
  await db.run(
    `INSERT INTO auth_tokens (identifier, type, code, expires_at) VALUES (?, 'magic_link', ?, ?)`,
    [normalizedEmail, tokenCode, expiresAt]
  );

  const magicUrl = `${config.clientUrl}/login?magicToken=${tokenCode}&email=${encodeURIComponent(normalizedEmail)}`;

  return res.json({
    message: 'Magic sign-in link generated.',
    devMagicToken: config.nodeEnv !== 'production' ? tokenCode : undefined,
    devMagicUrl: config.nodeEnv !== 'production' ? magicUrl : undefined,
  });
});

// Magic link verify
router.post('/magic-link/verify', async (req, res) => {
  const { email, token } = req.body || {};
  if (!email || !token) {
    return res.status(400).json({ error: 'Email and magic token are required.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const db = getDb();
  const record = await db.get(
    `SELECT * FROM auth_tokens
     WHERE identifier = ? AND type = 'magic_link' AND code = ? AND used = 0
     ORDER BY id DESC LIMIT 1`,
    [normalizedEmail, String(token).trim()]
  );

  if (!record || new Date(record.expires_at).getTime() < Date.now()) {
    return res.status(401).json({ error: 'Magic link is invalid or expired.' });
  }

  await db.run('UPDATE auth_tokens SET used = 1 WHERE id = ?', [record.id]);

  let user = await db.get('SELECT * FROM users WHERE email = ?', [normalizedEmail]);
  if (!user) {
    const inferredName = normalizedEmail.split('@')[0].replace(/[._-]+/g, ' ');
    const displayName = inferredName.replace(/\b\w/g, (c) => c.toUpperCase()) || 'Student';
    const targetDate = new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const ins = await db.run(
      `INSERT INTO users (name, email, role, selected_semester, exam_target_date)
       VALUES (?, ?, 'student', 3, ?)`,
      [displayName, normalizedEmail, targetDate]
    );
    user = await db.get('SELECT * FROM users WHERE id = ?', [ins.lastInsertRowid]);
  }

  return res.json({ token: signToken(user), user: sanitizeUser(user) });
});

// Phone OTP request
router.post('/otp/request', async (req, res) => {
  const { phone } = req.body || {};
  const cleanedPhone = String(phone || '').replace(/[\s\-()]/g, '');
  if (cleanedPhone.length < 10) {
    return res.status(400).json({ error: 'Enter a valid 10-digit phone number (with optional country code).' });
  }

  const otpCode = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const db = getDb();
  await db.run(`INSERT INTO auth_tokens (identifier, type, code, expires_at) VALUES (?, 'otp', ?, ?)`, [
    cleanedPhone,
    otpCode,
    expiresAt,
  ]);

  return res.json({
    message: 'OTP sent to your phone number.',
    phone: cleanedPhone,
    devOtp: config.nodeEnv !== 'production' ? otpCode : undefined,
  });
});

// Phone OTP verify
router.post('/otp/verify', async (req, res) => {
  const { phone, otp, name } = req.body || {};
  const cleanedPhone = String(phone || '').replace(/[\s\-()]/g, '');
  if (!cleanedPhone || !otp) {
    return res.status(400).json({ error: 'Phone number and 6-digit OTP are required.' });
  }

  const db = getDb();
  const record = await db.get(
    `SELECT * FROM auth_tokens
     WHERE identifier = ? AND type = 'otp' AND code = ? AND used = 0
     ORDER BY id DESC LIMIT 1`,
    [cleanedPhone, String(otp).trim()]
  );

  if (!record || new Date(record.expires_at).getTime() < Date.now()) {
    return res.status(401).json({ error: 'Invalid or expired OTP.' });
  }

  await db.run('UPDATE auth_tokens SET used = 1 WHERE id = ?', [record.id]);

  let user = await db.get('SELECT * FROM users WHERE phone = ?', [cleanedPhone]);
  if (!user) {
    const targetDate = new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const ins = await db.run(
      `INSERT INTO users (name, phone, role, selected_semester, exam_target_date)
       VALUES (?, ?, 'student', 3, ?)`,
      [name?.trim() || `Student ${cleanedPhone.slice(-4)}`, cleanedPhone, targetDate]
    );
    user = await db.get('SELECT * FROM users WHERE id = ?', [ins.lastInsertRowid]);
  }

  return res.json({ token: signToken(user), user: sanitizeUser(user) });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

router.patch('/me', requireAuth, async (req, res) => {
  const { selected_semester, name, exam_target_date } = req.body || {};
  const db = getDb();

  const sem = selected_semester
    ? Math.min(Math.max(Number(selected_semester), 1), 8)
    : req.user.selected_semester;
  const nextName = name ? String(name).trim() : req.user.name;
  const nextExamDate = exam_target_date !== undefined ? exam_target_date : req.user.exam_target_date;

  await db.run('UPDATE users SET name = ?, selected_semester = ?, exam_target_date = ? WHERE id = ?', [
    nextName,
    sem,
    nextExamDate,
    req.user.id,
  ]);

  const updated = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
  res.json({ user: sanitizeUser(updated) });
});

// Forgot Password: send 6-digit verification code to email
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body || {};
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const db = getDb();
  const user = await db.get('SELECT id, name, email FROM users WHERE email = ?', [normalizedEmail]);
  if (!user) {
    return res.status(404).json({ error: 'No account found with that email address.' });
  }

  const resetCode = String(crypto.randomInt(100000, 1000000));
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  await db.run('UPDATE password_resets SET used = 1 WHERE email = ? AND used = 0', [normalizedEmail]);
  await db.run('INSERT INTO password_resets (email, code, expires_at) VALUES (?, ?, ?)', [
    normalizedEmail,
    resetCode,
    expiresAt,
  ]);

  try {
    const mailResult = await sendPasswordResetEmail({
      toEmail: normalizedEmail,
      userName: user.name,
      code: resetCode,
    });

    return res.json({
      message:
        mailResult.sentVia === 'smtp'
          ? `A 6-digit password reset code has been sent to ${normalizedEmail}.`
          : `Reset code generated for ${normalizedEmail}. (Configure SMTP in .env for live email delivery, or use the dev code below.)`,
      emailSentVia: mailResult.sentVia,
      devResetCode: mailResult.sentVia !== 'smtp' && config.nodeEnv !== 'production' ? resetCode : undefined,
    });
  } catch (err) {
    console.error('Failed to send password reset email:', err);
    return res.status(500).json({
      error: `Failed to send email (${err.message}). Check SMTP settings in .env.`,
    });
  }
});

// Reset Password: verify 6-digit code and update password (syncing Supabase Auth if configured)
router.post('/reset-password', async (req, res) => {
  const { email, code, newPassword } = req.body || {};
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const cleanCode = String(code || '').trim();

  if (!normalizedEmail || !cleanCode || !newPassword) {
    return res.status(400).json({ error: 'Email, 6-digit code, and new password are required.' });
  }
  if (String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  const db = getDb();
  const record = await db.get(
    `SELECT * FROM password_resets
     WHERE email = ? AND code = ? AND used = 0
     ORDER BY id DESC LIMIT 1`,
    [normalizedEmail, cleanCode]
  );

  if (!record || new Date(record.expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'Invalid or expired reset code.' });
  }

  const hash = bcrypt.hashSync(String(newPassword), 10);
  const existingUser = await db.get('SELECT supabase_uid FROM users WHERE email = ?', [normalizedEmail]);

  if (existingUser?.supabase_uid) {
    const sbAdmin = getSupabaseAdminClient();
    if (sbAdmin) {
      await sbAdmin.auth.admin.updateUserById(existingUser.supabase_uid, {
        password: String(newPassword),
      });
    }
  }

  await db.transaction(async (tx) => {
    await tx.run('UPDATE users SET password_hash = ? WHERE email = ?', [hash, normalizedEmail]);
    await tx.run('UPDATE password_resets SET used = 1 WHERE id = ?', [record.id]);
  });

  return res.json({
    ok: true,
    message: 'Password reset successful! You can now sign in with your new password.',
  });
});

export default router;
