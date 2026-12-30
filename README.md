# NIAT Prep-map (ExamPrep Hub)

A full-stack academic preparation platform for B.Tech CSE students featuring semester-wise Previous Year Question Papers (PYQs), Must-Solve Star Questions, Last-Minute Revision (LMR) cheat sheets, Study Materials, an Official Syllabus Tracker, and community **Student Uploads** with star ratings.

---

## Free-Tier Architecture

- **Frontend:** React 19, Vite, Tailwind CSS v4, `lucide-react`, `pdfjs-dist`
- **Client-Side Image Compression:** Exam paper photos are automatically resized (`<= 1800px`) and compressed to **`<= 400 KB` (WebP/JPEG)** via HTML5 Canvas (`client/src/lib/imageCompress.js`) before upload—letting **10 GB** of free storage hold **25,000+ pages**.
- **Metadata & Authentication:** **Supabase PostgreSQL** (`DATABASE_URL`) + **Supabase Auth** (`SUPABASE_URL`, `SUPABASE_ANON_KEY`), with automatic **local SQLite** (`node:sqlite`) fallback when running offline without `.env` credentials.
- **PDF & Image Storage:** **Cloudflare R2** via S3-compatible **presigned PUT URLs** (`POST /api/storage/presign`) so files upload directly from the browser (`10 GB free`, `$0 egress`), with local `/uploads` fallback when R2 is unconfigured.
- **OCR Engine:** Google Gemini Vision API (`@google/generative-ai`) with offline `tesseract.js` fallback.

---

## Setup & Installation

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Free-Tier Environment Variables
Copy `.env.example` to `.env` in the project root:
```bash
cp .env.example .env
```

Edit `.env`:
- **`JWT_SECRET`**: Strong random secret for signing session tokens.
- **`DATABASE_URL`**: Supabase PostgreSQL connection string *(leave blank to use local SQLite in dev)*.
- **`SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY`** *(optional)*: Enable Supabase Auth sync.
- **`R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET_NAME` / `R2_PUBLIC_URL`** *(optional)*: Enable direct browser-to-Cloudflare R2 presigned uploads (`10 GB free`, `$0 egress`).
- **`GEMINI_API_KEY`** *(optional)*: Enable Gemini Vision OCR; leave blank for offline `tesseract.js`.
- **`SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM`** *(optional)*: Enable live email delivery for 6-digit password reset codes.

### 3. Run in Development Mode
```bash
# Terminal 1 — Backend API (auto-creates schema & seeds B.Tech CSE Sem 1–8 data)
npm run dev:server

# Terminal 2 — React + Vite Frontend
npm run dev:client
```

### 4. Production Build & Single-Server Start
```bash
npm run build
npm start
```
When `client/dist` exists, Express serves both `/api/*` and the built React SPA (live deployment: `https://niat-prep-map.onrender.com`).

---

## Student Authentication

Navigate to `/login` to create an account or sign in via:
1. **Email & Password** (includes **Forgot password?** with 6-digit email verification code)
2. **Magic Link**
3. **Phone Number (OTP)**
