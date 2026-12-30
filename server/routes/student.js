import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { getDb, parseJsonSafe } from '../db/index.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { config } from '../config.js';
import { invalidateCache, withCache } from '../lib/cache.js';

const router = express.Router();

const communityUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

function detectUploadType(mimeType = '', originalName = '') {
  const lower = `${mimeType} ${originalName}`.toLowerCase();
  if (lower.includes('pdf')) return 'pdf';
  if (mimeType.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(originalName)) {
    return 'photo';
  }
  return 'other';
}

function maskNiatId(niatId) {
  const clean = String(niatId || '').trim().toUpperCase();
  if (!clean.startsWith('N')) return 'N**********';
  return 'N**********';
}

router.use(optionalAuth);

// Bootstrap metadata: semesters, subjects, countdown, and quick stats for selected semester
router.get('/bootstrap', async (req, res) => {
  const db = getDb();
  const semester = Number(req.query.semester) || req.user?.selected_semester || 3;

  const publicData = await withCache(`bootstrap:${semester}`, 60_000, async () => {
    const semesters = await db.query('SELECT * FROM semesters ORDER BY id ASC');
    const subjects = await db.query('SELECT * FROM subjects WHERE semester_id = ? ORDER BY code ASC', [semester]);

    const pyqCount = Number(
      (await db.get("SELECT COUNT(*) AS count FROM papers WHERE semester_id = ? AND status = 'published'", [semester]))
        ?.count || 0
    );
    const starredCount = Number(
      (await db.get('SELECT COUNT(*) AS count FROM questions WHERE semester_id = ? AND is_starred = 1', [semester]))
        ?.count || 0
    );
    const materialsCount = Number(
      (await db.get('SELECT COUNT(*) AS count FROM materials WHERE semester_id = ?', [semester]))?.count || 0
    );
    const approvedUploadsCount = Number(
      (
        await db.get("SELECT COUNT(*) AS count FROM student_uploads WHERE semester_id = ? AND status = 'approved'", [
          semester,
        ])
      )?.count || 0
    );

    const customCountdown = await db.get(
      'SELECT semester_id, exam_title, exam_date, updated_at FROM exam_countdowns WHERE semester_id = ?',
      [semester]
    );

    const examCountdown = customCountdown || {
      semester_id: semester,
      exam_title: subjects[0]?.name || 'End-Semester Examinations',
      exam_date: subjects[0]?.exam_date || new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    };

    return {
      semester,
      semesters,
      subjects,
      examCountdown,
      baseStats: {
        pyqCount,
        starredCount,
        materialsCount,
        approvedUploadsCount,
      },
    };
  });

  let userStarredCount = 0;
  let userMaterialsDone = 0;
  let userRevisionDeckCount = 0;

  if (req.user) {
    userStarredCount = Number(
      (await db.get("SELECT COUNT(*) AS count FROM bookmarks WHERE user_id = ? AND deck_type = 'star'", [req.user.id]))
        ?.count || 0
    );
    userMaterialsDone = Number(
      (
        await db.get("SELECT COUNT(*) AS count FROM bookmarks WHERE user_id = ? AND deck_type = 'material_done'", [
          req.user.id,
        ])
      )?.count || 0
    );
    userRevisionDeckCount = Number(
      (
        await db.get("SELECT COUNT(*) AS count FROM bookmarks WHERE user_id = ? AND deck_type = 'revision_deck'", [
          req.user.id,
        ])
      )?.count || 0
    );
  }

  res.json({
    semester: publicData.semester,
    semesters: publicData.semesters,
    subjects: publicData.subjects,
    examCountdown: publicData.examCountdown,
    stats: {
      ...publicData.baseStats,
      userStarredCount,
      userMaterialsDone,
      userRevisionDeckCount,
    },
  });
});

// List published PYQ papers with filters
router.get('/papers', async (req, res) => {
  const db = getDb();
  const { semester, subjectId, year, examType, q } = req.query;

  const cacheKey = `papers:${semester || ''}:${subjectId || ''}:${year || ''}:${examType || ''}:${q || ''}`;
  const papers = await withCache(cacheKey, 60_000, async () => {
    const conditions = ["p.status = 'published'"];
    const params = [];

    if (semester) {
      conditions.push('p.semester_id = ?');
      params.push(Number(semester));
    }
    if (subjectId) {
      conditions.push('p.subject_id = ?');
      params.push(Number(subjectId));
    }
    if (year) {
      conditions.push('p.year = ?');
      params.push(Number(year));
    }
    if (examType) {
      conditions.push('p.exam_type = ?');
      params.push(String(examType));
    }
    if (q) {
      conditions.push('(p.title LIKE ? OR s.name LIKE ? OR s.code LIKE ?)');
      const like = `%${String(q).trim()}%`;
      params.push(like, like, like);
    }

    const sql = `
      SELECT p.*, s.code AS subject_code, s.name AS subject_name,
        (SELECT COUNT(*) FROM questions q WHERE q.paper_id = p.id) AS question_count,
        (SELECT COUNT(*) FROM questions q WHERE q.paper_id = p.id AND q.is_starred = 1) AS starred_count
      FROM papers p
      JOIN subjects s ON s.id = p.subject_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY p.year DESC, p.exam_type ASC, p.id DESC
    `;
    return db.query(sql, params);
  });

  res.json({ papers });
});

// Single paper + structured questions
router.get('/papers/:paperId', async (req, res) => {
  const db = getDb();
  const paperId = Number(req.params.paperId);

  const paper = await db.get(
    `SELECT p.*, s.code AS subject_code, s.name AS subject_name, sem.short_name AS semester_short
     FROM papers p
     JOIN subjects s ON s.id = p.subject_id
     JOIN semesters sem ON sem.id = p.semester_id
     WHERE p.id = ?`,
    [paperId]
  );

  if (!paper) {
    return res.status(404).json({ error: 'Question paper not found.' });
  }

  const rawQuestions = await db.query('SELECT * FROM questions WHERE paper_id = ? ORDER BY id ASC', [paperId]);

  const userStarSet = new Set();
  const userDeckSet = new Set();
  if (req.user) {
    const bms = await db.query(
      'SELECT question_id, deck_type FROM bookmarks WHERE user_id = ? AND question_id IS NOT NULL',
      [req.user.id]
    );
    for (const b of bms) {
      if (b.deck_type === 'star') userStarSet.add(b.question_id);
      if (b.deck_type === 'revision_deck') userDeckSet.add(b.question_id);
    }
  }

  const questions = rawQuestions.map((q) => ({
    ...q,
    sub_parts: parseJsonSafe(q.sub_parts_json, []),
    is_starred: Boolean(q.is_starred),
    user_starred: userStarSet.has(q.id),
    in_revision_deck: userDeckSet.has(q.id),
  }));

  res.json({ paper, questions });
});

// Star Questions (Must-Solve)
router.get('/star-questions', async (req, res) => {
  const db = getDb();
  const { semester, subjectId, q } = req.query;

  const conditions = ['(q.is_starred = 1'];
  const params = [];

  if (req.user) {
    conditions[0] +=
      " OR EXISTS (SELECT 1 FROM bookmarks b WHERE b.user_id = ? AND b.question_id = q.id AND b.deck_type = 'star'))";
    params.push(req.user.id);
  } else {
    conditions[0] += ')';
  }

  if (semester) {
    conditions.push('q.semester_id = ?');
    params.push(Number(semester));
  }
  if (subjectId) {
    conditions.push('q.subject_id = ?');
    params.push(Number(subjectId));
  }
  if (q) {
    conditions.push('(q.question_text LIKE ? OR q.topic_tag LIKE ? OR s.name LIKE ?)');
    const like = `%${String(q).trim()}%`;
    params.push(like, like, like);
  }

  const rows = await db.query(
    `SELECT q.*, s.code AS subject_code, s.name AS subject_name, p.title AS paper_title, p.year, p.exam_type
     FROM questions q
     JOIN subjects s ON s.id = q.subject_id
     LEFT JOIN papers p ON p.id = q.paper_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY q.frequency_count DESC, q.marks DESC, q.id ASC`,
    params
  );

  const questions = rows.map((row) => ({
    ...row,
    sub_parts: parseJsonSafe(row.sub_parts_json, []),
    is_starred: Boolean(row.is_starred),
  }));

  res.json({ questions });
});

// Study Materials & Last-Minute Revision (LMR)
router.get('/materials', async (req, res) => {
  const db = getDb();
  const { semester, subjectId, category, lmrOnly, q } = req.query;

  const conditions = ['1 = 1'];
  const params = [];

  if (semester) {
    conditions.push('m.semester_id = ?');
    params.push(Number(semester));
  }
  if (subjectId) {
    conditions.push('m.subject_id = ?');
    params.push(Number(subjectId));
  }
  if (category) {
    conditions.push('m.category = ?');
    params.push(String(category));
  }
  if (lmrOnly === 'true' || lmrOnly === '1') {
    conditions.push('m.is_lmr = 1');
  }
  if (q) {
    conditions.push('(m.title LIKE ? OR m.description LIKE ? OR m.tags LIKE ?)');
    const like = `%${String(q).trim()}%`;
    params.push(like, like, like);
  }

  const rows = await db.query(
    `SELECT m.*, s.code AS subject_code, s.name AS subject_name
     FROM materials m
     JOIN subjects s ON s.id = m.subject_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY m.is_lmr DESC, m.id DESC`,
    params
  );

  const doneSet = new Set();
  if (req.user) {
    const bms = await db.query(
      "SELECT material_id FROM bookmarks WHERE user_id = ? AND deck_type = 'material_done'",
      [req.user.id]
    );
    bms.forEach((b) => doneSet.add(b.material_id));
  }

  const materials = rows.map((m) => ({
    ...m,
    is_lmr: Boolean(m.is_lmr),
    completed: doneSet.has(m.id),
  }));

  res.json({ materials });
});

// Syllabus units + progress
router.get('/syllabus', async (req, res) => {
  const db = getDb();
  const { semester, subjectId } = req.query;

  const conditions = ['1 = 1'];
  const params = [];
  if (semester) {
    conditions.push('u.semester_id = ?');
    params.push(Number(semester));
  }
  if (subjectId) {
    conditions.push('u.subject_id = ?');
    params.push(Number(subjectId));
  }

  const rows = await db.query(
    `SELECT u.*, s.code AS subject_code, s.name AS subject_name
     FROM syllabus_units u
     JOIN subjects s ON s.id = u.subject_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY s.code ASC, u.unit_number ASC`,
    params
  );

  const completedMap = new Set();
  if (req.user) {
    const prog = await db.query(
      'SELECT unit_id, topic_id FROM syllabus_progress WHERE user_id = ? AND completed = 1',
      [req.user.id]
    );
    prog.forEach((p) => completedMap.add(`${p.unit_id}:${p.topic_id}`));
  }

  let totalTopics = 0;
  let completedTopics = 0;

  const units = rows.map((u) => {
    const topics = parseJsonSafe(u.topics_json, []).map((t) => {
      const done = completedMap.has(`${u.id}:${t.id}`);
      totalTopics += 1;
      if (done) completedTopics += 1;
      return { ...t, completed: done };
    });
    return { ...u, topics };
  });

  const progressPercent = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;
  res.json({ units, totalTopics, completedTopics, progressPercent });
});

// Toggle syllabus topic completion
router.post('/syllabus/toggle', requireAuth, async (req, res) => {
  const { unitId, topicId, completed } = req.body || {};
  if (!unitId || !topicId) {
    return res.status(400).json({ error: 'unitId and topicId are required.' });
  }
  const db = getDb();
  const nextVal = completed ? 1 : 0;

  await db.run(
    `INSERT INTO syllabus_progress (user_id, unit_id, topic_id, completed, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id, unit_id, topic_id) DO UPDATE SET completed = excluded.completed, updated_at = datetime('now')`,
    [req.user.id, Number(unitId), String(topicId), nextVal]
  );

  res.json({ ok: true, unitId: Number(unitId), topicId: String(topicId), completed: Boolean(nextVal) });
});

// Bookmarks / Revision Deck
router.get('/bookmarks', requireAuth, async (req, res) => {
  const db = getDb();
  const rows = await db.query(
    `SELECT b.id AS bookmark_id, b.deck_type, b.note, b.created_at AS bookmarked_at,
            q.*, s.code AS subject_code, s.name AS subject_name, p.title AS paper_title
     FROM bookmarks b
     JOIN questions q ON q.id = b.question_id
     JOIN subjects s ON s.id = q.subject_id
     LEFT JOIN papers p ON p.id = q.paper_id
     WHERE b.user_id = ? AND b.question_id IS NOT NULL
     ORDER BY b.id DESC`,
    [req.user.id]
  );
  const questions = rows.map((row) => ({ ...row, sub_parts: parseJsonSafe(row.sub_parts_json, []) }));

  const materialDoneIds = (
    await db.query("SELECT material_id FROM bookmarks WHERE user_id = ? AND deck_type = 'material_done'", [req.user.id])
  ).map((r) => r.material_id);

  res.json({ questions, materialDoneIds });
});

router.post('/bookmarks/toggle', requireAuth, async (req, res) => {
  const { questionId, materialId, deckType = 'star', note = '' } = req.body || {};
  if (!questionId && !materialId) {
    return res.status(400).json({ error: 'questionId or materialId is required.' });
  }

  const db = getDb();
  const existing = questionId
    ? await db.get('SELECT id FROM bookmarks WHERE user_id = ? AND question_id = ? AND deck_type = ?', [
        req.user.id,
        Number(questionId),
        deckType,
      ])
    : await db.get('SELECT id FROM bookmarks WHERE user_id = ? AND material_id = ? AND deck_type = ?', [
        req.user.id,
        Number(materialId),
        deckType,
      ]);

  if (existing) {
    await db.run('DELETE FROM bookmarks WHERE id = ?', [existing.id]);
    return res.json({ active: false, deckType });
  }

  await db.run('INSERT INTO bookmarks (user_id, question_id, material_id, deck_type, note) VALUES (?, ?, ?, ?, ?)', [
    req.user.id,
    questionId ? Number(questionId) : null,
    materialId ? Number(materialId) : null,
    deckType,
    note,
  ]);

  return res.json({ active: true, deckType });
});

// Global search across papers, questions, materials, and approved student uploads
router.get('/search', async (req, res) => {
  const db = getDb();
  const query = String(req.query.q || '').trim();
  if (!query) {
    return res.json({ papers: [], questions: [], materials: [], uploads: [] });
  }
  const like = `%${query}%`;

  const papers = await db.query(
    `SELECT p.*, s.code AS subject_code, s.name AS subject_name
     FROM papers p JOIN subjects s ON s.id = p.subject_id
     WHERE p.status = 'published' AND (p.title LIKE ? OR s.code LIKE ? OR s.name LIKE ?)
     LIMIT 6`,
    [like, like, like]
  );

  const questions = await db.query(
    `SELECT q.*, s.code AS subject_code, s.name AS subject_name, p.title AS paper_title
     FROM questions q
     JOIN subjects s ON s.id = q.subject_id
     LEFT JOIN papers p ON p.id = q.paper_id
     WHERE q.question_text LIKE ? OR q.topic_tag LIKE ? OR q.question_number LIKE ?
     LIMIT 8`,
    [like, like, like]
  );

  const materials = await db.query(
    `SELECT m.*, s.code AS subject_code, s.name AS subject_name
     FROM materials m JOIN subjects s ON s.id = m.subject_id
     WHERE m.title LIKE ? OR m.description LIKE ? OR m.tags LIKE ?
     LIMIT 6`,
    [like, like, like]
  );

  const uploads = await db.query(
    `SELECT u.id, u.student_name, u.niat_id_masked, u.semester_id, u.title, u.file_type, u.file_url, u.avg_rating, u.rating_count, s.code AS subject_code
     FROM student_uploads u
     LEFT JOIN subjects s ON s.id = u.subject_id
     WHERE u.status = 'approved' AND (u.title LIKE ? OR u.student_name LIKE ? OR u.description LIKE ?)
     ORDER BY u.avg_rating DESC, u.rating_count DESC
     LIMIT 6`,
    [like, like, like]
  );

  res.json({ papers, questions, materials, uploads });
});

// List approved student uploads sorted by highest rating first (line by line)
router.get('/uploads', async (req, res) => {
  const db = getDb();
  const { semester, subjectId, fileType, raterKey } = req.query;

  const conditions = ["u.status = 'approved'"];
  const params = [];

  if (semester) {
    conditions.push('u.semester_id = ?');
    params.push(Number(semester));
  }
  if (subjectId) {
    conditions.push('u.subject_id = ?');
    params.push(Number(subjectId));
  }
  if (fileType) {
    conditions.push('u.file_type = ?');
    params.push(String(fileType));
  }

  const rows = await db.query(
    `SELECT u.id, u.student_name, u.niat_id_masked, u.semester_id, u.subject_id,
            u.title, u.description, u.file_type, u.file_url, u.original_filename,
            u.status, u.avg_rating, u.rating_count, u.created_at,
            s.code AS subject_code, s.name AS subject_name
     FROM student_uploads u
     LEFT JOIN subjects s ON s.id = u.subject_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY u.avg_rating DESC, u.rating_count DESC, u.id DESC`,
    params
  );

  const effectiveRater = req.user ? `user:${req.user.id}` : raterKey ? String(raterKey) : '';
  const myRatings = new Map();
  if (effectiveRater) {
    const rRows = await db.query('SELECT upload_id, rating FROM upload_ratings WHERE rater_key = ?', [effectiveRater]);
    rRows.forEach((r) => myRatings.set(r.upload_id, r.rating));
  }

  const uploads = rows.map((u) => ({
    ...u,
    my_rating: myRatings.get(u.id) || 0,
  }));

  res.json({ uploads });
});

// Submit a new student upload (supports direct R2 file_url from presigned PUT OR multipart fallback)
router.post('/uploads', communityUpload.single('file'), async (req, res) => {
  try {
    const {
      student_name,
      niat_id,
      semester_id,
      subject_id,
      title,
      description = '',
      file_url: providedFileUrl,
      original_filename: providedOriginalName,
      content_type: providedContentType,
    } = req.body || {};

    if (!req.file && !providedFileUrl) {
      return res.status(400).json({ error: 'Please select a PDF, photo, or study file to upload.' });
    }
    if (!student_name || !String(student_name).trim()) {
      return res.status(400).json({ error: 'Student Name is required.' });
    }
    const cleanNiatId = String(niat_id || '').trim().toUpperCase();
    if (!/^N[A-Z0-9]{4,18}$/i.test(cleanNiatId)) {
      return res.status(400).json({
        error: 'NIAT ID must start with "N" followed by at least 4 letters/digits (e.g., N23CS0412).',
      });
    }
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Please provide a clear title for your upload.' });
    }

    const semId = Math.min(Math.max(Number(semester_id) || 3, 1), 8);
    let fileUrl = providedFileUrl ? String(providedFileUrl).trim() : '';
    let originalFilename = providedOriginalName || req.file?.originalname || 'upload';
    let fileType = detectUploadType(providedContentType || req.file?.mimetype || '', originalFilename);

    if (!fileUrl && req.file) {
      const communityDir = path.join(config.uploadsDir, 'community');
      if (!fs.existsSync(communityDir)) {
        fs.mkdirSync(communityDir, { recursive: true });
      }
      const safeExt = path.extname(req.file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
      const storedName = `student-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${safeExt}`;
      fs.writeFileSync(path.join(communityDir, storedName), req.file.buffer);
      fileUrl = `/uploads/community/${storedName}`;
      originalFilename = req.file.originalname || storedName;
      fileType = detectUploadType(req.file.mimetype, originalFilename);
    }

    const maskedId = maskNiatId(cleanNiatId);
    const db = getDb();
    const result = await db.run(
      `INSERT INTO student_uploads
        (user_id, student_name, niat_id, niat_id_masked, semester_id, subject_id, title, description, file_type, file_url, original_filename, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [
        req.user?.id || null,
        String(student_name).trim(),
        cleanNiatId,
        maskedId,
        semId,
        subject_id ? Number(subject_id) : null,
        String(title).trim(),
        String(description).trim(),
        fileType,
        fileUrl,
        originalFilename,
      ]
    );

    const uploadRecord = await db.get(
      'SELECT id, student_name, niat_id_masked, semester_id, subject_id, title, file_type, file_url, status, created_at FROM student_uploads WHERE id = ?',
      [result.lastInsertRowid]
    );

    return res.status(201).json({
      upload: uploadRecord,
      message: 'Uploaded successfully! It will appear to all students once approved by an Admin.',
    });
  } catch (err) {
    console.error('Student upload error:', err);
    return res.status(500).json({ error: err.message || 'Upload failed.' });
  }
});

// Rate an approved student upload (1-5 stars)
router.post('/uploads/:id/rate', async (req, res) => {
  const uploadId = Number(req.params.id);
  const { rating, raterKey } = req.body || {};
  const numericRating = Number(rating);

  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    return res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
  }

  const db = getDb();
  const existing = await db.get("SELECT id FROM student_uploads WHERE id = ? AND status = 'approved'", [uploadId]);
  if (!existing) {
    return res.status(404).json({ error: 'Approved upload not found.' });
  }

  const effectiveRater = req.user ? `user:${req.user.id}` : String(raterKey || 'guest').slice(0, 80);

  await db.run(
    `INSERT INTO upload_ratings (upload_id, rater_key, rating, created_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(upload_id, rater_key) DO UPDATE SET rating = excluded.rating, created_at = datetime('now')`,
    [uploadId, effectiveRater, numericRating]
  );

  const agg = await db.get('SELECT AVG(rating) AS avg_rating, COUNT(*) AS rating_count FROM upload_ratings WHERE upload_id = ?', [
    uploadId,
  ]);

  const roundedAvg = Math.round((Number(agg.avg_rating) || numericRating) * 10) / 10;
  const count = Number(agg.rating_count) || 1;

  await db.run('UPDATE student_uploads SET avg_rating = ?, rating_count = ? WHERE id = ?', [
    roundedAvg,
    count,
    uploadId,
  ]);
  invalidateCache();

  res.json({
    id: uploadId,
    avg_rating: roundedAvg,
    rating_count: count,
    my_rating: numericRating,
  });
});

export default router;
