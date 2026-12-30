import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { getDb, initDb } from './db/index.js';
import { applyOneTimeMigrations, ensureConfiguredAdmin, seedDatabaseIfEmpty, seedStudentUploadsIfEmpty } from './db/seed.js';
import authRoutes from './routes/auth.js';
import studentRoutes from './routes/student.js';
import adminRoutes from './routes/admin.js';
import storageRoutes from './routes/storage.js';
import { isR2Configured } from './services/r2Service.js';
import { isSupabaseAuthConfigured } from './services/supabaseAuthService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

if (!fs.existsSync(config.uploadsDir)) {
  fs.mkdirSync(config.uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(config.uploadsDir));

// Initialize DB (Supabase PostgreSQL if DATABASE_URL is set, otherwise local SQLite) and seed
const db = await initDb();
await seedDatabaseIfEmpty();
await applyOneTimeMigrations();
await ensureConfiguredAdmin();
await seedStudentUploadsIfEmpty();

// Ensure sample seeded upload preview files exist on disk
const sampleFiles = {
  'sample-dsa-notes.txt': 'NIAT Prep-map — CS301 DSA Handwritten AVL & Graph Notes (Unit 3-4)\n\n1. AVL Tree Rotations: LL, RR, LR, RL\n2. Dijkstra Shortest Path: Greedy relaxation with min-heap O((V+E) log V)\n',
  'sample-discrete-sheet.txt': 'NIAT Prep-map — MA301 Discrete Math Formula Sheet\n\nEuler Planar Formula: V - E + F = 2\nHandshaking Lemma: Sum(deg) = 2|E|\n',
  'sample-dl-notes.txt': 'NIAT Prep-map — CS801 Scaled Dot-Product Attention Derivation\n\nAttention(Q,K,V) = softmax(QK^T / sqrt(d_k))V\n',
  'sample-os-bankers.txt': 'NIAT Prep-map — CS401 OS Banker Algorithm Numericals\n\nNeed[i] = Max[i] - Allocation[i]\n',
  'sample-midsem-photo.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="#ffffff"/><rect x="24" y="24" width="752" height="452" rx="16" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/><text x="50" y="75" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#0f172a">CS301 Mid-Sem 2024 Solved Scan (Student Upload)</text><text x="50" y="125" font-family="Arial, sans-serif" font-size="16" fill="#334155">Q1. Master Theorem Case 2: T(n) = 2T(n/2) + n log n => Theta(n log^2 n)</text><text x="50" y="165" font-family="Arial, sans-serif" font-size="16" fill="#334155">Q2. Circular Queue Full Condition: (rear + 1) % N == front</text><text x="50" y="205" font-family="Arial, sans-serif" font-size="16" fill="#334155">Q3. Tree from Preorder &amp; Inorder: Root A, Left [D,B,E], Right [F,C]</text></svg>',
  'sample-dl-photo.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="#ffffff"/><rect x="24" y="24" width="752" height="452" rx="16" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/><text x="50" y="75" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#0f172a">CS801 Deep Learning End-Sem 2024 Scan (Student Upload)</text><text x="50" y="125" font-family="Arial, sans-serif" font-size="16" fill="#334155">Q1. Derive Scaled Dot-Product Attention &amp; explain sqrt(d_k) scaling.</text><text x="50" y="165" font-family="Arial, sans-serif" font-size="16" fill="#334155">Q2. Compare BatchNorm vs LayerNorm in Transformer decoders.</text></svg>',
};
for (const [name, content] of Object.entries(sampleFiles)) {
  const dest = path.join(config.uploadsDir, name);
  if (!fs.existsSync(dest)) {
    fs.writeFileSync(dest, content);
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'NIAT Prep-map API',
    database: db.dialect,
    supabaseAuth: isSupabaseAuthConfigured(),
    objectStorage: isR2Configured() ? 'cloudflare-r2' : 'local',
    geminiConfigured: Boolean(config.geminiApiKey),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/storage', storageRoutes);
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

// Serve production frontend build if present; otherwise return API info at root
const clientDist = path.resolve(__dirname, '../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.json({
      ok: true,
      app: 'NIAT Prep-map API',
      health: '/api/health',
    });
  });
}

app.listen(config.port, () => {
  console.log(`NIAT Prep-map server running on port ${config.port} (${config.clientUrl})`);
  console.log(
    `Stack: DB=${db.dialect} | Storage=${isR2Configured() ? 'Cloudflare R2 (Presigned)' : 'Local'} | OCR=${
      config.geminiApiKey ? 'Gemini Vision' : 'Tesseract.js'
    }`
  );
});
