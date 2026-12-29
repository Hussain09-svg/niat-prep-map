import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { createWorker } from 'tesseract.js';
import { config } from '../config.js';

const TOPIC_KEYWORDS = [
  { pattern: /\b(avl|tree|bst|b-tree|heap|traversal|inorder|preorder|postorder)\b/i, topic: 'Trees & Heaps' },
  { pattern: /\b(graph|dijkstra|kruskal|prim|bfs|dfs|topological|mst|planar)\b/i, topic: 'Graph Algorithms' },
  { pattern: /\b(knapsack|dp|dynamic programming|memoization|lcs|bellman)\b/i, topic: 'Dynamic Programming' },
  { pattern: /\b(sort|quick sort|merge sort|heap sort|master theorem|recurrence|asymptotic)\b/i, topic: 'Sorting & Complexity' },
  { pattern: /\b(stack|queue|postfix|infix|linked list|floyd|cycle|deque)\b/i, topic: 'Linear Data Structures' },
  { pattern: /\b(hash|probing|collision)\b/i, topic: 'Hashing' },
  { pattern: /\b(schedule|deadlock|banker|semaphore|paging|lru|fifo|belady|virtual memory)\b/i, topic: 'Operating Systems' },
  { pattern: /\b(bcnf|3nf|normalization|serializability|acid|sql|fd|candidate key|aries)\b/i, topic: 'DBMS & Normalization' },
  { pattern: /\b(subnet|cidr|vlsm|tcp|udp|cwnd|routing|ospf|bgp|handshake)\b/i, topic: 'Computer Networks' },
  { pattern: /\b(pipeline|cache|hazard|booth|risc|alu)\b/i, topic: 'Computer Architecture' },
  { pattern: /\b(laplace|fourier|ode|matrix|eigen|induction|equivalence|relation)\b/i, topic: 'Engineering Mathematics' },
  { pattern: /\b(gradient|regression|svm|lasso|ridge|attention|transformer|neural)\b/i, topic: 'AI & Machine Learning' },
];

function inferTopic(text, fallbackSubject = 'Core Concept') {
  for (const rule of TOPIC_KEYWORDS) {
    if (rule.pattern.test(text)) return rule.topic;
  }
  return fallbackSubject || 'Core Concept';
}

function inferDifficulty(marks, text) {
  if (marks >= 8 || /\b(prove|derive|construct|design|bcnf|knapsack|dijkstra|banker)\b/i.test(text)) {
    return marks >= 9 ? 'Hard' : 'Medium';
  }
  if (marks <= 4) return 'Easy';
  return 'Medium';
}

/**
 * Parses raw OCR text from an exam paper into structured question objects.
 */
export function parseQuestionsFromRawText(rawText, subjectName = 'Core Concept') {
  const cleaned = (rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();

  if (!cleaned) return [];

  // Split on common exam question markers like "Q1.", "Q.1)", "1.", "1)", "Question 1:"
  const blocks = cleaned
    .split(/(?=(?:^|\n)\s*(?:Q\.?\s*\d+\s*[\.\):,\-]?|Question\s+\d+\s*[\.\):,\-]?|\d{1,2}\s*[\.\)])\s+)/gi)
    .map((b) => b.trim())
    .filter((b) => b.length > 8);

  const questions = [];
  blocks.forEach((block, idx) => {
    // Extract marks like [10], (5 Marks), [5M], (8M)
    const marksMatch =
      block.match(/[\[\(]\s*(\d{1,2})\s*(?:marks?|m)\s*[\]\)]/i) ||
      block.match(/[\[\(]\s*(\d{1,2})\s*[\]\)]\s*$/m);
    const marks = marksMatch ? Number(marksMatch[1]) : 5;

    // Extract question number
    const numMatch = block.match(/^(?:Q\.?\s*(\d+)\s*[\.\):,\-]?|Question\s+(\d+)\s*[\.\):,\-]?|(\d{1,2})\s*[\.\)])/i);
    const qNum = numMatch ? `Q${numMatch[1] || numMatch[2] || numMatch[3]}` : `Q${idx + 1}`;

    let body = block
      .replace(/^(?:Q\.?\s*\d+\s*[\.\):,\-]?|Question\s+\d+\s*[\.\):,\-]?|\d{1,2}\s*[\.\)])\s*/i, '')
      .replace(/[\[\(]\s*\d{1,2}\s*(?:marks?|m)?\s*[\]\)]\s*$/im, '')
      .trim();

    // Extract sub-parts like (a) ... (b) ...
    const subParts = [];
    const subMatches = body.match(/\([a-d]\)\s+[^\n]+/gi);
    if (subMatches && subMatches.length > 1) {
      subMatches.forEach((s) => subParts.push(s.trim()));
    }

    if (!body) body = block;

    questions.push({
      question_number: qNum,
      question_text: body,
      sub_parts: subParts,
      marks: Math.min(Math.max(marks, 1), 25),
      difficulty: inferDifficulty(marks, body),
      topic_tag: inferTopic(body, subjectName),
      is_starred: false,
      frequency_count: 1,
      frequency_label: '',
      answer_hint: '',
    });
  });

  if (questions.length === 0 && cleaned.length > 0) {
    questions.push({
      question_number: 'Q1',
      question_text: cleaned,
      sub_parts: [],
      marks: 10,
      difficulty: 'Medium',
      topic_tag: inferTopic(cleaned, subjectName),
      is_starred: false,
      frequency_count: 1,
      frequency_label: '',
      answer_hint: '',
    });
  }

  return questions;
}

async function runGeminiVisionOcr({ buffer, mimeType, metadata }) {
  const genAI = new GoogleGenerativeAI(config.geminiApiKey);
  const modelsToTry = ['gemini-2.5-flash', 'gemini-1.5-flash'];
  const prompt = `You are an expert university exam paper digitizer for "${metadata?.subjectName || 'Computer Science'}".
Extract EVERY question from this scanned exam question paper accurately, preserving mathematical formulas (in clean readable text/LaTeX), code snippets, and sub-parts.

Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "rawText": "full plain text transcript of the paper",
  "questions": [
    {
      "question_number": "Q1",
      "question_text": "main question stem",
      "sub_parts": ["(a) sub-part one", "(b) sub-part two"],
      "marks": 5,
      "difficulty": "Easy" | "Medium" | "Hard",
      "topic_tag": "concise topic name",
      "answer_hint": "1-sentence key formula or approach hint"
    }
  ]
}`;

  let lastError = null;
  for (const modelName of modelsToTry) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent([
        prompt,
        {
          inlineData: {
            data: buffer.toString('base64'),
            mimeType: mimeType || 'image/png',
          },
        },
      ]);
      const text = result.response.text().trim();
      const jsonStr = text.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(jsonStr);
      const questions = (parsed.questions || []).map((q, idx) => ({
        question_number: q.question_number || `Q${idx + 1}`,
        question_text: q.question_text || '',
        sub_parts: Array.isArray(q.sub_parts) ? q.sub_parts : [],
        marks: Number(q.marks) || 5,
        difficulty: ['Easy', 'Medium', 'Hard'].includes(q.difficulty) ? q.difficulty : 'Medium',
        topic_tag: q.topic_tag || inferTopic(q.question_text || '', metadata?.subjectName),
        is_starred: false,
        frequency_count: 1,
        frequency_label: '',
        answer_hint: q.answer_hint || '',
      }));

      return {
        engine: 'gemini-vision',
        model: modelName,
        rawText: parsed.rawText || questions.map((q) => `${q.question_number}. ${q.question_text}`).join('\n\n'),
        questions,
      };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('Gemini Vision OCR failed');
}

async function runTesseractOcr({ buffer, mimeType, metadata }) {
  if (mimeType === 'application/pdf') {
    throw new Error(
      'Offline Tesseract.js requires an image buffer (PNG/JPG/WEBP). Render PDF pages in the browser before submitting, or configure GEMINI_API_KEY.'
    );
  }
  const cacheDir = path.resolve(path.dirname(config.dbPath), 'tessdata');
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  let worker = null;
  let timedOut = false;
  try {
    let workerError = null;
    const workerPromise = createWorker('eng', 1, {
      cachePath: cacheDir,
      errorHandler: (err) => {
        workerError = err;
      },
    });
    // Ensure a late-resolving worker terminates cleanly if timeout wins
    workerPromise
      .then((w) => {
        if (timedOut && w) w.terminate().catch(() => {});
      })
      .catch(() => {});

    worker = await Promise.race([
      workerPromise,
      new Promise((_, reject) =>
        setTimeout(() => {
          timedOut = true;
          reject(new Error('Timed out initializing Tesseract.js worker'));
        }, 45000)
      ),
    ]);

    if (workerError) {
      throw workerError;
    }
    const {
      data: { text },
    } = await worker.recognize(buffer);
    const questions = parseQuestionsFromRawText(text, metadata?.subjectName);
    return {
      engine: 'tesseract.js',
      model: 'eng-lstm',
      rawText: text.trim(),
      questions,
    };
  } catch (err) {
    throw new Error(
      `Tesseract.js OCR failed (${err?.message || 'unable to initialize eng.traineddata'}). Add GEMINI_API_KEY in .env or ensure internet access on first run to cache eng.traineddata.`
    );
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}

/**
 * Extracts structured questions from an uploaded question paper scan using Gemini Vision API,
 * falling back cleanly to local Tesseract.js OCR if Gemini is unavailable or offline mode is chosen.
 */
export async function extractQuestionsFromUpload({ buffer, mimeType, metadata = {}, preferredEngine = 'auto' }) {
  const canUseGemini = Boolean(config.geminiApiKey) && preferredEngine !== 'tesseract';

  if (canUseGemini) {
    try {
      const geminiResult = await runGeminiVisionOcr({ buffer, mimeType, metadata });
      if (geminiResult.questions && geminiResult.questions.length > 0) {
        return geminiResult;
      }
      // If Gemini returned empty questions on an image, try Tesseract fallback when in auto mode
      if (preferredEngine === 'auto' && mimeType !== 'application/pdf') {
        try {
          const tessResult = await runTesseractOcr({ buffer, mimeType, metadata });
          if (tessResult.questions.length > 0) {
            return {
              ...tessResult,
              fallbackReason: 'Gemini returned 0 structured questions; extracted with Tesseract.js',
            };
          }
        } catch {
          // Return Gemini's original result if Tesseract also fails
        }
      }
      return geminiResult;
    } catch (geminiErr) {
      console.warn('Gemini Vision OCR failed, falling back to Tesseract.js:', geminiErr.message);
      if (preferredEngine === 'gemini') {
        throw geminiErr;
      }
      const fallbackResult = await runTesseractOcr({ buffer, mimeType, metadata });
      return {
        ...fallbackResult,
        fallbackReason: geminiErr.message,
      };
    }
  }

  return await runTesseractOcr({ buffer, mimeType, metadata });
}
