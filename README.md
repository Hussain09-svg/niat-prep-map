# NIAT Prep-map (ExamPrep Hub)

A full-stack academic preparation platform for B.Tech CSE students featuring semester-wise Previous Year Question Papers (PYQs), Must-Solve Star Questions, Last-Minute Revision (LMR) cheat sheets, Study Materials, an Official Syllabus Tracker, and community **Student Uploads** with star ratings.

---

## Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, `lucide-react`, `pdfjs-dist`
- **Backend:** Node.js, Express.js, SQLite (`node:sqlite` built-in), JWT + `bcryptjs`, `nodemailer`
- **OCR Engine:** Google Gemini Vision API (`@google/generative-ai`) with offline `tesseract.js` fallback

---

## Project Structure

```text
NIAT Prep-map/
├── .env.example
├── package.json
├── README.md
├── client/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── index.css
│       ├── context/AuthContext.jsx
│       ├── lib/api.js
│       ├── components/
│       │   ├── ExamCountdownEditor.jsx
│       │   ├── ForgotPasswordModal.jsx
│       │   ├── MarkdownRenderer.jsx
│       │   ├── MobileBottomNav.jsx
│       │   ├── Navbar.jsx
│       │   ├── SemesterBar.jsx
│       │   └── UploadResourceModal.jsx
│       └── pages/
│           ├── StudentDashboard.jsx     # /
│           ├── LoginPage.jsx            # /login (Email/Pass, Magic Link, Phone OTP, Reset)
│           └── PaperViewerPage.jsx      # /paper/:paperId
└── server/
    ├── index.js
    ├── config.js
    ├── package.json
    ├── db/
    │   ├── index.js
    │   ├── schema.js
    │   └── seed.js                      # Pre-seeded B.Tech CSE Sem 1–8 curriculum data
    ├── middleware/auth.js
    ├── routes/
    │   ├── auth.js
    │   ├── student.js
    │   └── admin.js
    └── services/
        ├── emailService.js
        └── ocrService.js
```

---

## Setup & Installation

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` in the project root:
```bash
cp .env.example .env
```

Edit `.env`:
- **`JWT_SECRET`**: Set a strong random secret string for signing JWT tokens.
- **`GEMINI_API_KEY`** *(optional)*: Add your Google Gemini API key from [Google AI Studio](https://aistudio.google.com/) for Gemini Vision OCR; leave blank to use offline `tesseract.js`.
- **`SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM`** *(optional)*: Configure SMTP credentials to send 6-digit password reset codes via email.

### 3. Run in Development Mode
Start the backend API (`http://localhost:5000`) and Vite frontend (`http://localhost:5173`) in two terminals:

```bash
# Terminal 1 — Backend API (auto-creates SQLite DB and seeds B.Tech CSE Sem 1–8 data)
npm run dev:server

# Terminal 2 — React + Vite Frontend
npm run dev:client
```

### 4. Production Build & Single-Server Start
```bash
npm run build
npm start
```
When `client/dist` exists, Express serves both `/api/*` and the built React SPA on `http://localhost:5000`.

---

## Student Authentication

Navigate to `/login` to create an account or sign in via:
1. **Email & Password** (includes **Forgot password?** with 6-digit email verification code)
2. **Magic Link**
3. **Phone Number (OTP)**
