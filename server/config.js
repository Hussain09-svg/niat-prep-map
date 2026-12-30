import crypto from 'node:crypto';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '.env') });

export const config = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: (process.env.JWT_SECRET || '').trim() || crypto.randomBytes(32).toString('hex'),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  adminEmail: (process.env.ADMIN_EMAIL || '').trim(),
  adminPassword: (process.env.ADMIN_PASSWORD || '').trim(),
  clientUrl: (process.env.CLIENT_URL || 'https://niat-prep-map.onrender.com').trim(),
  dbPath: process.env.DB_PATH || path.resolve(__dirname, 'data/prepmap.sqlite'),
  uploadsDir: path.resolve(__dirname, 'uploads'),

  // Supabase Postgres & Auth (Free Tier)
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),

  // Cloudflare R2 S3-compatible storage (10 GB Free Tier, $0 egress)
  r2: {
    accountId: (process.env.R2_ACCOUNT_ID || '').trim(),
    accessKeyId: (process.env.R2_ACCESS_KEY_ID || '').trim(),
    secretAccessKey: (process.env.R2_SECRET_ACCESS_KEY || '').trim(),
    bucketName: (process.env.R2_BUCKET_NAME || '').trim(),
    publicUrl: (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, ''),
  },

  smtp: {
    host: (process.env.SMTP_HOST || '').trim(),
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: (process.env.SMTP_USER || '').trim(),
    pass: (process.env.SMTP_PASS || '').trim(),
    from: (process.env.SMTP_FROM || 'NIAT Prep-map <no-reply@example.com>').trim(),
  },
};
