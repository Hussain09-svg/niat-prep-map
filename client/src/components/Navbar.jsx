import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookMarked,
  FileText,
  FileUp,
  GraduationCap,
  LogIn,
  LogOut,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../lib/api.js';
import UploadResourceModal from './UploadResourceModal.jsx';

export default function Navbar({ onOpenBookmarks, onUploadSubmitted }) {
  const { user, logout, selectedSemester } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchWrapRef = useRef(null);
  const uploadDialogRef = useRef(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      setDropdownOpen(false);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await apiRequest(`/api/student/search?q=${encodeURIComponent(trimmed)}`);
        setResults(data);
        setDropdownOpen(true);
      } catch {
        setResults(null);
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    function handleOutside(e) {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, []);

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <Link to="/" className="flex shrink-0 items-center gap-2.5 rounded-lg">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <GraduationCap className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                NIAT Prep-map
              </span>
              <span className="hidden rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 sm:inline-block">
                Sem {selectedSemester}
              </span>
            </div>
            <p className="hidden text-xs text-slate-500 sm:block">
              ExamPrep Hub · PYQs, LMR &amp; Student Notes
            </p>
          </div>
        </Link>

        {/* Global Search */}
        <div ref={searchWrapRef} className="relative flex-1 max-w-md">
          <search>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (results?.papers?.[0]) {
                  setDropdownOpen(false);
                  navigate(`/paper/${results.papers[0].id}`);
                }
              }}
              className="relative"
            >
              <label htmlFor="global-exam-search" className="sr-only">
                Search subjects, topics, or question numbers
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="global-exam-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => {
                  if (results) setDropdownOpen(true);
                }}
                placeholder="Search subjects, Q12, AVL, BCNF..."
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck="false"
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pr-8 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setResults(null);
                    setDropdownOpen(false);
                  }}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </form>
          </search>

          {dropdownOpen && results && (
            <div className="absolute right-0 left-0 z-50 mt-2 max-h-96 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
              {searching && <p className="px-2 py-1 text-xs text-slate-500">Searching archive...</p>}
              {!searching &&
                results.papers?.length === 0 &&
                results.questions?.length === 0 &&
                results.materials?.length === 0 &&
                (results.uploads?.length || 0) === 0 && (
                  <p className="px-2 py-3 text-center text-sm text-slate-500">
                    No matching PYQs, questions, materials, or student uploads found.
                  </p>
                )}

              {results.papers?.length > 0 && (
                <div className="mb-3">
                  <p className="mb-1 px-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    Question Papers
                  </p>
                  <ul className="space-y-1">
                    {results.papers.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setDropdownOpen(false);
                            navigate(`/paper/${p.id}`);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-indigo-50"
                        >
                          <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-slate-900">{p.title}</p>
                            <p className="text-xs text-slate-500">
                              {p.subject_code} · {p.exam_type} · {p.year}
                            </p>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {results.uploads?.length > 0 && (
                <div className="mb-3">
                  <p className="mb-1 px-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    Approved Student Uploads
                  </p>
                  <ul className="space-y-1">
                    {results.uploads.map((u) => (
                      <li key={u.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setDropdownOpen(false);
                            navigate('/?tab=uploads');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-indigo-50"
                        >
                          <FileUp className="h-4 w-4 shrink-0 text-indigo-600" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-slate-900">{u.title}</p>
                            <p className="text-[11px] text-slate-500">
                              {u.student_name} ({u.niat_id_masked}) · ★ {u.avg_rating}
                            </p>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {results.questions?.length > 0 && (
                <div className="mb-2">
                  <p className="mb-1 px-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    Matching Questions
                  </p>
                  <ul className="space-y-1">
                    {results.questions.map((q) => (
                      <li key={q.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setDropdownOpen(false);
                            if (q.paper_id) navigate(`/paper/${q.paper_id}?q=${q.id}`);
                          }}
                          className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-indigo-50"
                        >
                          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-xs font-medium text-slate-900">
                              <span className="font-bold text-indigo-600">{q.question_number}:</span>{' '}
                              {q.question_text}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {q.subject_code} · {q.topic_tag} · {q.marks}M
                            </p>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {results.materials?.length > 0 && (
                <div>
                  <p className="mb-1 px-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    Notes &amp; LMR
                  </p>
                  <ul className="space-y-1">
                    {results.materials.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setDropdownOpen(false);
                            navigate('/?tab=materials');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-indigo-50"
                        >
                          <BookMarked className="h-4 w-4 shrink-0 text-emerald-600" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-slate-900">{m.title}</p>
                            <p className="text-[11px] text-slate-500">
                              {m.subject_code} · {m.category}
                            </p>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Actions: Revision Deck, Admin OCR, Upload (beside Sign In), Sign In / Profile */}
        <nav aria-label="Primary actions" className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenBookmarks}
            className="hidden min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 lg:inline-flex"
          >
            <Star className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <span>Revision Deck</span>
          </button>

          <Link
            to="/admin"
            className="hidden min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 md:inline-flex"
          >
            <ShieldCheck className="h-4 w-4 text-indigo-400" aria-hidden="true" />
            <span>Admin OCR</span>
          </Link>

          {/* Upload PDF / Photo button right beside Sign In */}
          <button
            type="button"
            onClick={() => uploadDialogRef.current?.showModal()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Upload</span>
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 rounded-xl bg-indigo-50 px-3 py-1.5 sm:flex">
                <User className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <div className="text-left leading-tight">
                  <p className="max-w-[120px] truncate text-xs font-semibold text-slate-900">
                    {user.name}
                  </p>
                  <p className="text-[10px] font-medium text-indigo-600 capitalize">{user.role}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign In</span>
            </Link>
          )}
        </nav>
      </div>

      <UploadResourceModal dialogRef={uploadDialogRef} onSuccess={onUploadSubmitted} />
    </header>
  );
}
