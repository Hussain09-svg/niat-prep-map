import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { getDb, parseJsonSafe } from '../db/index.js';
import { requireAdmin } from '../middleware/auth.js';
import { extractQuestionsFromUpload } from '../services/ocrService.js';
import { config } from '../config.js';
import { invalidateCache } from '../lib/cache.js';

const router = express.Router();
router.use(requireAdmin);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

// Admin Overview Metrics
router.get('/overview', async (_req, res) => {
  const db = getDb();
  const totalPapers = Number((await db.get('SELECT COUNT(*) AS c FROM papers'))?.c || 0);
  const publishedPapers = Number((await db.get("SELECT COUNT(*) AS c FROM papers WHERE status = 'published'"))?.c || 0);
  const draftPapers = Number((await db.get("SELECT COUNT(*) AS c FROM papers WHERE status = 'draft'"))?.c || 0);
  const totalQuestions = Number((await db.get('SELECT COUNT(*) AS c FROM questions'))?.c || 0);
  const starredQuestions = Number((await db.get('SELECT COUNT(*) AS c FROM questions WHERE is_starred = 1'))?.c || 0);
  const totalMaterials = Number((await db.get('SELECT COUNT(*) AS c FROM materials'))?.c || 0);
  const totalSyllabusUnits = Number((await db.get('SELECT COUNT(*) AS c FROM syllabus_units'))?.c || 0);
  const totalStudents = Number((await db.get("SELECT COUNT(*) AS c FROM users WHERE role = 'student'"))?.c || 0);
  const pendingUploads = Number((await db.get("SELECT COUNT(*) AS c FROM student_uploads WHERE status = 'pending'"))?.c || 0);
  const approvedUploads = Number((await db.get("SELECT COUNT(*) AS c FROM student_uploads WHERE status = 'approved'"))?.c || 0);
  const pendingAdmins = Number(
    (await db.get("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND admin_status = 'pending'"))?.c || 0
  );

  const recentPapers = await db.query(
    `SELECT p.*, s.code AS subject_code, s.name AS subject_name,
      (SELECT COUNT(*) FROM questions q WHERE q.paper_id = p.id) AS question_count
     FROM papers p
     JOIN subjects s ON s.id = p.subject_id
     ORDER BY p.id DESC LIMIT 6`
  );

  const semesters = await db.query('SELECT * FROM semesters ORDER BY id ASC');
  const subjects = await db.query('SELECT * FROM subjects ORDER BY semester_id ASC, code ASC');

  res.json({
    stats: {
      totalPapers,
      publishedPapers,
      draftPapers,
      totalQuestions,
      starredQuestions,
      totalMaterials,
      totalSyllabusUnits,
      totalStudents,
      pendingUploads,
      approvedUploads,
      pendingAdmins,
    },
    recentPapers,
    semesters,
    subjects,
    geminiConfigured: Boolean(config.geminiApiKey),
  });
});

// Photo-to-Text (OCR) Endpoint
router.post('/ocr', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a question paper image or PDF page.' });
    }

    const { semester, subjectName, courseCode, year, examType, preferredEngine = 'auto', r2ImageUrl } = req.body || {};

    let imageUrl = r2ImageUrl ? String(r2ImageUrl).trim() : '';
    if (!imageUrl) {
      if (!fs.existsSync(config.uploadsDir)) {
        fs.mkdirSync(config.uploadsDir, { recursive: true });
      }
      const ext = path.extname(req.file.originalname) || '.webp';
      const fileName = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
      const savedPath = path.join(config.uploadsDir, fileName);
      fs.writeFileSync(savedPath, req.file.buffer);
      imageUrl = `/uploads/${fileName}`;
    }

    const ocrResult = await extractQuestionsFromUpload({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      metadata: { semester, subjectName, courseCode, year, examType },
      preferredEngine,
    });

    return res.json({
      ...ocrResult,
      imageUrl,
    });
  } catch (err) {
    console.error('Admin OCR error:', err);
    return res.status(500).json({ error: err.message || 'OCR extraction failed.' });
  }
});

// Save Draft or Publish Digitized Question Paper
router.post('/papers', async (req, res) => {
  const {
    paperId,
    semester_id,
    subject_id,
    title,
    year,
    exam_type = 'End-Sem',
    duration_minutes = 180,
    total_marks = 70,
    source_image_url = null,
    status = 'published',
    questions = [],
  } = req.body || {};

  if (!semester_id || !subject_id || !title || !year) {
    return res.status(400).json({ error: 'Semester, subject, title, and year are required.' });
  }

  const db = getDb();
  try {
    const targetPaperId = await db.transaction(async (tx) => {
      let id = paperId ? Number(paperId) : null;

      if (id) {
        await tx.run(
          `UPDATE papers SET semester_id = ?, subject_id = ?, title = ?, year = ?, exam_type = ?, duration_minutes = ?, total_marks = ?, source_image_url = COALESCE(?, source_image_url), status = ?
           WHERE id = ?`,
          [
            Number(semester_id),
            Number(subject_id),
            String(title).trim(),
            Number(year),
            exam_type,
            Number(duration_minutes) || 180,
            Number(total_marks) || 70,
            source_image_url,
            status === 'draft' ? 'draft' : 'published',
            id,
          ]
        );
        await tx.run('DELETE FROM questions WHERE paper_id = ?', [id]);
      } else {
        const pRes = await tx.run(
          `INSERT INTO papers (semester_id, subject_id, title, year, exam_type, duration_minutes, total_marks, source_image_url, status, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            Number(semester_id),
            Number(subject_id),
            String(title).trim(),
            Number(year),
            exam_type,
            Number(duration_minutes) || 180,
            Number(total_marks) || 70,
            source_image_url,
            status === 'draft' ? 'draft' : 'published',
            req.user.id,
          ]
        );
        id = Number(pRes.lastInsertRowid);
      }

      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        if (!q.question_text || !String(q.question_text).trim()) continue;
        await tx.run(
          `INSERT INTO questions (paper_id, semester_id, subject_id, question_number, question_text, sub_parts_json, marks, difficulty, topic_tag, is_starred, frequency_count, frequency_label, answer_hint)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            Number(semester_id),
            Number(subject_id),
            q.question_number || `Q${i + 1}`,
            String(q.question_text).trim(),
            JSON.stringify(Array.isArray(q.sub_parts) ? q.sub_parts : []),
            Number(q.marks) || 5,
            ['Easy', 'Medium', 'Hard'].includes(q.difficulty) ? q.difficulty : 'Medium',
            q.topic_tag || 'Core Concept',
            q.is_starred ? 1 : 0,
            Number(q.frequency_count) || (q.is_starred ? 3 : 1),
            q.frequency_label || (q.is_starred ? 'High Priority' : ''),
            q.answer_hint || '',
          ]
        );
      }

      return id;
    });

    invalidateCache();
    const paper = await db.get('SELECT * FROM papers WHERE id = ?', [targetPaperId]);
    return res.status(201).json({ paper, questionCount: questions.length });
  } catch (err) {
    console.error('Save paper failed:', err);
    return res.status(500).json({ error: 'Failed to save question paper.' });
  }
});

// List all papers for admin management
router.get('/papers', async (_req, res) => {
  const db = getDb();
  const papers = await db.query(
    `SELECT p.*, s.code AS subject_code, s.name AS subject_name,
      (SELECT COUNT(*) FROM questions q WHERE q.paper_id = p.id) AS question_count
     FROM papers p
     JOIN subjects s ON s.id = p.subject_id
     ORDER BY p.id DESC`
  );
  res.json({ papers });
});

router.patch('/papers/:id', async (req, res) => {
  const { status } = req.body || {};
  const db = getDb();
  await db.run('UPDATE papers SET status = ? WHERE id = ?', [
    status === 'draft' ? 'draft' : 'published',
    Number(req.params.id),
  ]);
  invalidateCache();
  const paper = await db.get('SELECT * FROM papers WHERE id = ?', [Number(req.params.id)]);
  res.json({ paper });
});

router.delete('/papers/:id', async (req, res) => {
  const db = getDb();
  await db.run('DELETE FROM papers WHERE id = ?', [Number(req.params.id)]);
  invalidateCache();
  res.json({ ok: true });
});

// List/filter all questions for Star priority toggling
router.get('/questions', async (req, res) => {
  const db = getDb();
  const { semester, subjectId, q } = req.query;
  const conditions = ['1 = 1'];
  const params = [];

  if (semester) {
    conditions.push('q.semester_id = ?');
    params.push(Number(semester));
  }
  if (subjectId) {
    conditions.push('q.subject_id = ?');
    params.push(Number(subjectId));
  }
  if (q) {
    conditions.push('(q.question_text LIKE ? OR q.topic_tag LIKE ?)');
    const like = `%${String(q).trim()}%`;
    params.push(like, like);
  }

  const rows = await db.query(
    `SELECT q.*, s.code AS subject_code, s.name AS subject_name, p.title AS paper_title
     FROM questions q
     JOIN subjects s ON s.id = q.subject_id
     LEFT JOIN papers p ON p.id = q.paper_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY q.is_starred DESC, q.id DESC
     LIMIT 100`,
    params
  );

  const questions = rows.map((r) => ({
    ...r,
    sub_parts: parseJsonSafe(r.sub_parts_json, []),
    is_starred: Boolean(r.is_starred),
  }));

  res.json({ questions });
});

router.patch('/questions/:id', async (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = await db.get('SELECT * FROM questions WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Question not found.' });

  const { is_starred, frequency_label, frequency_count, marks, topic_tag, difficulty, question_text } = req.body || {};

  await db.run(
    `UPDATE questions SET
      is_starred = COALESCE(?, is_starred),
      frequency_label = COALESCE(?, frequency_label),
      frequency_count = COALESCE(?, frequency_count),
      marks = COALESCE(?, marks),
      topic_tag = COALESCE(?, topic_tag),
      difficulty = COALESCE(?, difficulty),
      question_text = COALESCE(?, question_text)
     WHERE id = ?`,
    [
      is_starred === undefined ? null : is_starred ? 1 : 0,
      frequency_label ?? null,
      frequency_count ?? null,
      marks ?? null,
      topic_tag ?? null,
      difficulty ?? null,
      question_text ?? null,
      id,
    ]
  );

  invalidateCache();
  const updated = await db.get('SELECT * FROM questions WHERE id = ?', [id]);
  res.json({ question: { ...updated, is_starred: Boolean(updated.is_starred) } });
});

router.post('/questions', async (req, res) => {
  const {
    semester_id,
    subject_id,
    paper_id = null,
    question_number = 'Q1',
    question_text,
    sub_parts = [],
    marks = 5,
    difficulty = 'Medium',
    topic_tag = 'Core Concept',
    is_starred = false,
    frequency_count = 1,
    frequency_label = '',
    answer_hint = '',
  } = req.body || {};

  if (!semester_id || !subject_id || !question_text || !String(question_text).trim()) {
    return res.status(400).json({ error: 'Semester, subject, and question text are required.' });
  }

  const db = getDb();
  const result = await db.run(
    `INSERT INTO questions (paper_id, semester_id, subject_id, question_number, question_text, sub_parts_json, marks, difficulty, topic_tag, is_starred, frequency_count, frequency_label, answer_hint)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      paper_id ? Number(paper_id) : null,
      Number(semester_id),
      Number(subject_id),
      String(question_number || 'Q1').trim(),
      String(question_text).trim(),
      JSON.stringify(Array.isArray(sub_parts) ? sub_parts : []),
      Number(marks) || 5,
      ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : 'Medium',
      String(topic_tag || 'Core Concept').trim(),
      is_starred ? 1 : 0,
      Number(frequency_count) || (is_starred ? 3 : 1),
      String(frequency_label || (is_starred ? 'High Priority' : '')).trim(),
      String(answer_hint || '').trim(),
    ]
  );

  invalidateCache();
  const created = await db.get(
    `SELECT q.*, s.code AS subject_code, s.name AS subject_name
     FROM questions q JOIN subjects s ON s.id = q.subject_id WHERE q.id = ?`,
    [result.lastInsertRowid]
  );
  res.status(201).json({ question: { ...created, is_starred: Boolean(created.is_starred) } });
});

router.delete('/questions/:id', async (req, res) => {
  const db = getDb();
  await db.run('DELETE FROM questions WHERE id = ?', [Number(req.params.id)]);
  invalidateCache();
  res.json({ ok: true });
});

// Subjects CRUD
router.post('/subjects', async (req, res) => {
  const { semester_id, code, name, credits = 4, exam_date = null } = req.body || {};
  if (!semester_id || !code || !String(code).trim() || !name || !String(name).trim()) {
    return res.status(400).json({ error: 'Semester, subject code, and subject name are required.' });
  }
  const sem = Math.min(Math.max(Number(semester_id), 1), 8);
  const cleanCode = String(code).trim().toUpperCase();
  const cleanName = String(name).trim();

  const db = getDb();
  const existing = await db.get('SELECT id FROM subjects WHERE semester_id = ? AND code = ?', [sem, cleanCode]);
  if (existing) {
    return res.status(409).json({ error: `Subject ${cleanCode} already exists in Sem ${sem}.` });
  }

  const result = await db.run(
    'INSERT INTO subjects (semester_id, code, name, credits, exam_date) VALUES (?, ?, ?, ?, ?)',
    [sem, cleanCode, cleanName, Number(credits) || 4, exam_date || null]
  );
  invalidateCache();
  const subject = await db.get('SELECT * FROM subjects WHERE id = ?', [result.lastInsertRowid]);
  res.status(201).json({ subject });
});

router.delete('/subjects/:id', async (req, res) => {
  const db = getDb();
  await db.run('DELETE FROM subjects WHERE id = ?', [Number(req.params.id)]);
  invalidateCache();
  res.json({ ok: true });
});

// Local fallback file upload for Admin Study Materials (when Cloudflare R2 is not configured)
router.post('/materials/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a file to upload.' });
    }
    const dir = path.join(config.uploadsDir, 'materials');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const ext = path.extname(req.file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '') || '.pdf';
    const fileName = `mat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    fs.writeFileSync(path.join(dir, fileName), req.file.buffer);
    return res.status(201).json({ file_url: `/uploads/materials/${fileName}` });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Material file upload failed.' });
  }
});

// Materials & LMR CRUD
router.post('/materials', async (req, res) => {
  const {
    semester_id,
    subject_id,
    title,
    category = 'Lecture Slides',
    description,
    content_markdown = '',
    file_url = null,
    is_lmr = false,
    tags = '',
  } = req.body || {};
  if (!semester_id || !subject_id || !title || !description) {
    return res.status(400).json({ error: 'Semester, subject, title, and description are required.' });
  }
  const db = getDb();
  const result = await db.run(
    `INSERT INTO materials (semester_id, subject_id, title, category, description, content_markdown, file_url, is_lmr, tags)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      Number(semester_id),
      Number(subject_id),
      String(title).trim(),
      category,
      String(description).trim(),
      content_markdown,
      file_url,
      is_lmr || category === 'LMR' || category === 'Formula Sheet' ? 1 : 0,
      tags,
    ]
  );
  invalidateCache();
  const material = await db.get('SELECT * FROM materials WHERE id = ?', [result.lastInsertRowid]);
  res.status(201).json({ material });
});

router.delete('/materials/:id', async (req, res) => {
  const db = getDb();
  await db.run('DELETE FROM materials WHERE id = ?', [Number(req.params.id)]);
  invalidateCache();
  res.json({ ok: true });
});

// Syllabus Units CRUD
router.post('/syllabus', async (req, res) => {
  const { semester_id, subject_id, unit_number, unit_title, weightage_percent = 20, topics = [] } = req.body || {};
  if (!semester_id || !subject_id || !unit_title) {
    return res.status(400).json({ error: 'Semester, subject, and unit title are required.' });
  }
  const db = getDb();
  const formattedTopics = topics.map((t, i) => ({
    id: t.id || `u${unit_number || 1}-t${Date.now()}-${i}`,
    title: typeof t === 'string' ? t : t.title,
    hours: Number(t.hours) || 4,
  }));

  const result = await db.run(
    `INSERT INTO syllabus_units (semester_id, subject_id, unit_number, unit_title, weightage_percent, topics_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      Number(semester_id),
      Number(subject_id),
      Number(unit_number) || 1,
      String(unit_title).trim(),
      Number(weightage_percent) || 20,
      JSON.stringify(formattedTopics),
    ]
  );

  invalidateCache();
  const unit = await db.get('SELECT * FROM syllabus_units WHERE id = ?', [result.lastInsertRowid]);
  res.status(201).json({ unit: { ...unit, topics: formattedTopics } });
});

router.delete('/syllabus/:id', async (req, res) => {
  const db = getDb();
  await db.run('DELETE FROM syllabus_units WHERE id = ?', [Number(req.params.id)]);
  invalidateCache();
  res.json({ ok: true });
});

// Student Uploads Moderation (Pending -> Approved / Rejected)
router.get('/uploads', async (req, res) => {
  const db = getDb();
  const { status } = req.query;
  const conditions = ['1 = 1'];
  const params = [];
  if (status) {
    conditions.push('u.status = ?');
    params.push(String(status));
  }

  const uploads = await db.query(
    `SELECT u.*, s.code AS subject_code, s.name AS subject_name
     FROM student_uploads u
     LEFT JOIN subjects s ON s.id = u.subject_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY CASE u.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
              u.avg_rating DESC, u.id DESC`,
    params
  );

  res.json({ uploads });
});

router.patch('/uploads/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!['pending', 'approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid upload status.' });
  }
  const db = getDb();
  await db.run('UPDATE student_uploads SET status = ? WHERE id = ?', [status, id]);
  invalidateCache();
  const uploadRecord = await db.get('SELECT * FROM student_uploads WHERE id = ?', [id]);
  if (!uploadRecord) return res.status(404).json({ error: 'Upload not found.' });
  res.json({ upload: uploadRecord });
});

router.delete('/uploads/:id', async (req, res) => {
  const db = getDb();
  await db.run('DELETE FROM student_uploads WHERE id = ?', [Number(req.params.id)]);
  invalidateCache();
  res.json({ ok: true });
});

// Exam Countdown Management (per semester)
router.get('/countdowns', async (_req, res) => {
  const db = getDb();
  const semesters = await db.query('SELECT * FROM semesters ORDER BY id ASC');
  const saved = await db.query('SELECT * FROM exam_countdowns');
  const savedMap = new Map(saved.map((c) => [c.semester_id, c]));

  const countdowns = [];
  for (const sem of semesters) {
    const custom = savedMap.get(sem.id);
    if (custom) {
      countdowns.push({
        semester_id: sem.id,
        short_name: sem.short_name,
        exam_title: custom.exam_title,
        exam_date: custom.exam_date,
        is_custom: true,
      });
    } else {
      const firstSub = await db.get(
        'SELECT name, exam_date FROM subjects WHERE semester_id = ? ORDER BY code ASC LIMIT 1',
        [sem.id]
      );
      countdowns.push({
        semester_id: sem.id,
        short_name: sem.short_name,
        exam_title: firstSub?.name || 'End-Semester Examinations',
        exam_date: firstSub?.exam_date || new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        is_custom: false,
      });
    }
  }

  res.json({ countdowns });
});

router.put('/countdowns/:semesterId', async (req, res) => {
  const semesterId = Number(req.params.semesterId);
  const { exam_title, exam_date, applyToAll = false } = req.body || {};

  if (!exam_title || !String(exam_title).trim() || !exam_date || !/^\d{4}-\d{2}-\d{2}$/.test(String(exam_date))) {
    return res.status(400).json({ error: 'Valid exam title and target date (YYYY-MM-DD) are required.' });
  }

  const db = getDb();
  const sql = `INSERT INTO exam_countdowns (semester_id, exam_title, exam_date, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(semester_id) DO UPDATE SET
       exam_title = excluded.exam_title,
       exam_date = excluded.exam_date,
       updated_at = datetime('now')`;

  if (applyToAll) {
    for (let s = 1; s <= 8; s++) {
      await db.run(sql, [s, String(exam_title).trim(), String(exam_date)]);
    }
  } else {
    if (semesterId < 1 || semesterId > 8) {
      return res.status(400).json({ error: 'Semester ID must be between 1 and 8.' });
    }
    await db.run(sql, [semesterId, String(exam_title).trim(), String(exam_date)]);
  }

  invalidateCache();
  const updated = await db.get('SELECT * FROM exam_countdowns WHERE semester_id = ?', [semesterId]);
  res.json({ countdown: updated, applyToAll: Boolean(applyToAll) });
});

// Admin Account Approvals (existing approved admins approve/reject new admin requests)
router.get('/admins', async (_req, res) => {
  const db = getDb();
  const admins = await db.query(
    `SELECT id, name, email, admin_status, created_at
     FROM users
     WHERE role = 'admin'
     ORDER BY CASE admin_status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, id DESC`
  );
  res.json({ admins });
});

router.patch('/admins/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { admin_status } = req.body || {};
  if (!['approved', 'rejected', 'pending'].includes(admin_status)) {
    return res.status(400).json({ error: 'Invalid admin status.' });
  }
  if (id === req.user.id && admin_status !== 'approved') {
    return res.status(400).json({ error: 'You cannot revoke your own admin approval.' });
  }
  const db = getDb();
  const target = await db.get("SELECT id FROM users WHERE id = ? AND role = 'admin'", [id]);
  if (!target) {
    return res.status(404).json({ error: 'Admin account not found.' });
  }
  await db.run('UPDATE users SET admin_status = ? WHERE id = ?', [admin_status, id]);
  const updated = await db.get(
    'SELECT id, name, email, admin_status, created_at FROM users WHERE id = ?',
    [id]
  );
  res.json({ admin: updated });
});

router.delete('/admins/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own active admin account.' });
  }
  const db = getDb();
  await db.run("DELETE FROM users WHERE id = ? AND role = 'admin'", [id]);
  res.json({ ok: true });
});

export default router;
