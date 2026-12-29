import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { getDb, parseJsonSafe } from '../db/index.js';
import { requireAdmin } from '../middleware/auth.js';
import { extractQuestionsFromUpload } from '../services/ocrService.js';
import { config } from '../config.js';

const router = express.Router();
router.use(requireAdmin);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

// Admin Overview Metrics
router.get('/overview', (_req, res) => {
  const db = getDb();
  const totalPapers = db.prepare('SELECT COUNT(*) AS c FROM papers').get().c;
  const publishedPapers = db.prepare("SELECT COUNT(*) AS c FROM papers WHERE status = 'published'").get().c;
  const draftPapers = db.prepare("SELECT COUNT(*) AS c FROM papers WHERE status = 'draft'").get().c;
  const totalQuestions = db.prepare('SELECT COUNT(*) AS c FROM questions').get().c;
  const starredQuestions = db.prepare('SELECT COUNT(*) AS c FROM questions WHERE is_starred = 1').get().c;
  const totalMaterials = db.prepare('SELECT COUNT(*) AS c FROM materials').get().c;
  const totalSyllabusUnits = db.prepare('SELECT COUNT(*) AS c FROM syllabus_units').get().c;
  const totalStudents = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'student'").get().c;
  const pendingUploads = db.prepare("SELECT COUNT(*) AS c FROM student_uploads WHERE status = 'pending'").get().c;
  const approvedUploads = db.prepare("SELECT COUNT(*) AS c FROM student_uploads WHERE status = 'approved'").get().c;

  const recentPapers = db
    .prepare(
      `SELECT p.*, s.code AS subject_code, s.name AS subject_name,
        (SELECT COUNT(*) FROM questions q WHERE q.paper_id = p.id) AS question_count
       FROM papers p
       JOIN subjects s ON s.id = p.subject_id
       ORDER BY p.id DESC LIMIT 6`
    )
    .all();

  const semesters = db.prepare('SELECT * FROM semesters ORDER BY id ASC').all();
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY semester_id ASC, code ASC').all();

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

    const { semester, subjectName, courseCode, year, examType, preferredEngine = 'auto' } = req.body || {};

    // Persist scan preview to uploads/ so published papers retain source_image_url
    if (!fs.existsSync(config.uploadsDir)) {
      fs.mkdirSync(config.uploadsDir, { recursive: true });
    }
    const ext = path.extname(req.file.originalname) || '.png';
    const fileName = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    const savedPath = path.join(config.uploadsDir, fileName);
    fs.writeFileSync(savedPath, req.file.buffer);
    const imageUrl = `/uploads/${fileName}`;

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
router.post('/papers', (req, res) => {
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
  db.exec('BEGIN');
  try {
    let targetPaperId = paperId ? Number(paperId) : null;

    if (targetPaperId) {
      db.prepare(
        `UPDATE papers SET semester_id = ?, subject_id = ?, title = ?, year = ?, exam_type = ?, duration_minutes = ?, total_marks = ?, source_image_url = COALESCE(?, source_image_url), status = ?
         WHERE id = ?`
      ).run(
        Number(semester_id),
        Number(subject_id),
        String(title).trim(),
        Number(year),
        exam_type,
        Number(duration_minutes) || 180,
        Number(total_marks) || 70,
        source_image_url,
        status === 'draft' ? 'draft' : 'published',
        targetPaperId
      );
      db.prepare('DELETE FROM questions WHERE paper_id = ?').run(targetPaperId);
    } else {
      const pRes = db
        .prepare(
          `INSERT INTO papers (semester_id, subject_id, title, year, exam_type, duration_minutes, total_marks, source_image_url, status, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          Number(semester_id),
          Number(subject_id),
          String(title).trim(),
          Number(year),
          exam_type,
          Number(duration_minutes) || 180,
          Number(total_marks) || 70,
          source_image_url,
          status === 'draft' ? 'draft' : 'published',
          req.user.id
        );
      targetPaperId = Number(pRes.lastInsertRowid);
    }

    const insertQ = db.prepare(
      `INSERT INTO questions (paper_id, semester_id, subject_id, question_number, question_text, sub_parts_json, marks, difficulty, topic_tag, is_starred, frequency_count, frequency_label, answer_hint)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.question_text || !String(q.question_text).trim()) continue;
      insertQ.run(
        targetPaperId,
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
        q.answer_hint || ''
      );
    }

    db.exec('COMMIT');
    const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(targetPaperId);
    return res.status(201).json({ paper, questionCount: questions.length });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Save paper failed:', err);
    return res.status(500).json({ error: 'Failed to save question paper.' });
  }
});

// List all papers for admin management
router.get('/papers', (_req, res) => {
  const db = getDb();
  const papers = db
    .prepare(
      `SELECT p.*, s.code AS subject_code, s.name AS subject_name,
        (SELECT COUNT(*) FROM questions q WHERE q.paper_id = p.id) AS question_count
       FROM papers p
       JOIN subjects s ON s.id = p.subject_id
       ORDER BY p.id DESC`
    )
    .all();
  res.json({ papers });
});

router.patch('/papers/:id', (req, res) => {
  const { status } = req.body || {};
  const db = getDb();
  db.prepare('UPDATE papers SET status = ? WHERE id = ?').run(status === 'draft' ? 'draft' : 'published', Number(req.params.id));
  const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(Number(req.params.id));
  res.json({ paper });
});

router.delete('/papers/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM papers WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// List/filter all questions for Star priority toggling
router.get('/questions', (req, res) => {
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

  const questions = db
    .prepare(
      `SELECT q.*, s.code AS subject_code, s.name AS subject_name, p.title AS paper_title
       FROM questions q
       JOIN subjects s ON s.id = q.subject_id
       LEFT JOIN papers p ON p.id = q.paper_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY q.is_starred DESC, q.id DESC
       LIMIT 100`
    )
    .all(...params)
    .map((r) => ({ ...r, sub_parts: parseJsonSafe(r.sub_parts_json, []), is_starred: Boolean(r.is_starred) }));

  res.json({ questions });
});

router.patch('/questions/:id', (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM questions WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Question not found.' });

  const { is_starred, frequency_label, frequency_count, marks, topic_tag, difficulty, question_text } = req.body || {};

  db.prepare(
    `UPDATE questions SET
      is_starred = COALESCE(?, is_starred),
      frequency_label = COALESCE(?, frequency_label),
      frequency_count = COALESCE(?, frequency_count),
      marks = COALESCE(?, marks),
      topic_tag = COALESCE(?, topic_tag),
      difficulty = COALESCE(?, difficulty),
      question_text = COALESCE(?, question_text)
     WHERE id = ?`
  ).run(
    is_starred === undefined ? null : is_starred ? 1 : 0,
    frequency_label ?? null,
    frequency_count ?? null,
    marks ?? null,
    topic_tag ?? null,
    difficulty ?? null,
    question_text ?? null,
    id
  );

  const updated = db.prepare('SELECT * FROM questions WHERE id = ?').get(id);
  res.json({ question: { ...updated, is_starred: Boolean(updated.is_starred) } });
});

// Materials & LMR CRUD
router.post('/materials', (req, res) => {
  const { semester_id, subject_id, title, category = 'Lecture Slides', description, content_markdown = '', file_url = null, is_lmr = false, tags = '' } = req.body || {};
  if (!semester_id || !subject_id || !title || !description) {
    return res.status(400).json({ error: 'Semester, subject, title, and description are required.' });
  }
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO materials (semester_id, subject_id, title, category, description, content_markdown, file_url, is_lmr, tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(semester_id),
      Number(subject_id),
      String(title).trim(),
      category,
      String(description).trim(),
      content_markdown,
      file_url,
      is_lmr || category === 'LMR' || category === 'Formula Sheet' ? 1 : 0,
      tags
    );
  const material = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ material });
});

router.delete('/materials/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM materials WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Syllabus Units CRUD
router.post('/syllabus', (req, res) => {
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

  const result = db
    .prepare(
      `INSERT INTO syllabus_units (semester_id, subject_id, unit_number, unit_title, weightage_percent, topics_json)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(semester_id),
      Number(subject_id),
      Number(unit_number) || 1,
      String(unit_title).trim(),
      Number(weightage_percent) || 20,
      JSON.stringify(formattedTopics)
    );

  const unit = db.prepare('SELECT * FROM syllabus_units WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ unit: { ...unit, topics: formattedTopics } });
});

router.delete('/syllabus/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM syllabus_units WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Student Uploads Moderation (Pending -> Approved / Rejected)
router.get('/uploads', (req, res) => {
  const db = getDb();
  const { status } = req.query;
  const conditions = ['1 = 1'];
  const params = [];
  if (status) {
    conditions.push('u.status = ?');
    params.push(String(status));
  }

  const uploads = db
    .prepare(
      `SELECT u.*, s.code AS subject_code, s.name AS subject_name
       FROM student_uploads u
       LEFT JOIN subjects s ON s.id = u.subject_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY CASE u.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
                u.avg_rating DESC, u.id DESC`
    )
    .all(...params);

  res.json({ uploads });
});

router.patch('/uploads/:id', (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!['pending', 'approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid upload status.' });
  }
  const db = getDb();
  db.prepare('UPDATE student_uploads SET status = ? WHERE id = ?').run(status, id);
  const uploadRecord = db.prepare('SELECT * FROM student_uploads WHERE id = ?').get(id);
  if (!uploadRecord) return res.status(404).json({ error: 'Upload not found.' });
  res.json({ upload: uploadRecord });
});

router.delete('/uploads/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM student_uploads WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Exam Countdown Management (per semester)
router.get('/countdowns', (_req, res) => {
  const db = getDb();
  const semesters = db.prepare('SELECT * FROM semesters ORDER BY id ASC').all();
  const saved = db.prepare('SELECT * FROM exam_countdowns').all();
  const savedMap = new Map(saved.map((c) => [c.semester_id, c]));

  const countdowns = semesters.map((sem) => {
    const custom = savedMap.get(sem.id);
    if (custom) {
      return {
        semester_id: sem.id,
        short_name: sem.short_name,
        exam_title: custom.exam_title,
        exam_date: custom.exam_date,
        is_custom: true,
      };
    }
    const firstSub = db
      .prepare('SELECT name, exam_date FROM subjects WHERE semester_id = ? ORDER BY code ASC LIMIT 1')
      .get(sem.id);
    return {
      semester_id: sem.id,
      short_name: sem.short_name,
      exam_title: firstSub?.name || 'End-Semester Examinations',
      exam_date: firstSub?.exam_date || new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      is_custom: false,
    };
  });

  res.json({ countdowns });
});

router.put('/countdowns/:semesterId', (req, res) => {
  const semesterId = Number(req.params.semesterId);
  const { exam_title, exam_date, applyToAll = false } = req.body || {};

  if (!exam_title || !String(exam_title).trim() || !exam_date || !/^\d{4}-\d{2}-\d{2}$/.test(String(exam_date))) {
    return res.status(400).json({ error: 'Valid exam title and target date (YYYY-MM-DD) are required.' });
  }

  const db = getDb();
  const upsert = db.prepare(
    `INSERT INTO exam_countdowns (semester_id, exam_title, exam_date, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(semester_id) DO UPDATE SET
       exam_title = excluded.exam_title,
       exam_date = excluded.exam_date,
       updated_at = datetime('now')`
  );

  if (applyToAll) {
    for (let s = 1; s <= 8; s++) {
      upsert.run(s, String(exam_title).trim(), String(exam_date));
    }
  } else {
    if (semesterId < 1 || semesterId > 8) {
      return res.status(400).json({ error: 'Semester ID must be between 1 and 8.' });
    }
    upsert.run(semesterId, String(exam_title).trim(), String(exam_date));
  }

  const updated = db.prepare('SELECT * FROM exam_countdowns WHERE semester_id = ?').get(semesterId);
  res.json({ countdown: updated, applyToAll: Boolean(applyToAll) });
});

export default router;
