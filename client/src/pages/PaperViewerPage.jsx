import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Flame,
  Lightbulb,
  Printer,
  Star,
} from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import { apiRequest, resolveMediaUrl } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function PaperViewerPage() {
  const { paperId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [paper, setPaper] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [highlightedQId, setHighlightedQId] = useState(null);
  const [openHints, setOpenHints] = useState({});
  const [showOriginalScan, setShowOriginalScan] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest(`/api/student/papers/${paperId}`)
      .then((data) => {
        if (!active) return;
        setPaper(data.paper);
        setQuestions(data.questions || []);

        const qIdParam = Number(searchParams.get('q'));
        if (qIdParam) {
          setHighlightedQId(qIdParam);
        }
        if (searchParams.get('print') === '1') {
          setTimeout(() => window.print(), 400);
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [paperId, searchParams]);

  async function handleToggleBookmark(q, deckType) {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const res = await apiRequest('/api/student/bookmarks/toggle', {
        method: 'POST',
        body: { questionId: q.id, deckType },
      });
      setQuestions((prev) =>
        prev.map((item) => {
          if (item.id !== q.id) return item;
          if (deckType === 'star') return { ...item, user_starred: res.active };
          if (deckType === 'revision_deck') return { ...item, in_revision_deck: res.active };
          return item;
        })
      );
    } catch (err) {
      console.error(err);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <Navbar />

      {/* Sub-header */}
      <div className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Dashboard</span>
            </Link>
            {paper && (
              <div>
                <h1 className="text-sm font-extrabold text-slate-900 sm:text-base">{paper.title}</h1>
                <p className="text-xs text-slate-500">
                  {paper.semester_short} · {paper.subject_code} · {paper.exam_type} · {paper.total_marks} Marks
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {paper?.source_image_url && (
              <button
                type="button"
                onClick={() => setShowOriginalScan((s) => !s)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Eye className="h-3.5 w-3.5 text-indigo-600" />
                <span>{showOriginalScan ? 'Hide Scan' : 'View Original Scan'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / PDF</span>
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="mx-auto my-12 max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading question paper...
        </div>
      ) : error ? (
        <div className="mx-auto my-12 max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm font-semibold text-rose-700">
          {error}
        </div>
      ) : (
        <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 space-y-4 px-4 py-6 sm:px-6">
          {showOriginalScan && paper?.source_image_url && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-3">
              <p className="mb-2 text-xs font-bold text-slate-600">Original Digitized Exam Scan</p>
              <img
                src={resolveMediaUrl(paper.source_image_url)}
                alt={`Scanned paper for ${paper.title}`}
                className="max-h-96 w-full rounded-xl bg-slate-100 object-contain"
              />
            </div>
          )}

          {/* Printable Header */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-bold tracking-wide text-indigo-600 uppercase">
                  NIAT Prep-map · {paper.subject_code}
                </p>
                <h2 className="text-lg font-extrabold text-slate-900">{paper.subject_name}</h2>
              </div>
              <div className="flex items-center gap-3 text-xs font-semibold text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> {paper.duration_minutes} mins
                </span>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-900">
                  Max Marks: {paper.total_marks}
                </span>
              </div>
            </div>
            <p className="mt-2.5 text-xs text-slate-500">
              Star questions or save them to your Revision Deck, and reveal answer hints where available.
            </p>
          </div>

          {/* Question Cards */}
          <div className="space-y-3">
            {questions.map((q) => {
              const isHighlighted = highlightedQId === q.id;
              const starred = q.is_starred || q.user_starred;
              const hintOpen = Boolean(openHints[q.id]);
              return (
                <article
                  key={q.id}
                  className={`rounded-2xl border p-4 transition sm:p-5 ${
                    isHighlighted
                      ? 'border-indigo-400 bg-white ring-2 ring-indigo-100'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-extrabold text-white">
                        {q.question_number}
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                        {q.marks} Marks
                      </span>
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                        {q.topic_tag}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          q.difficulty === 'Hard'
                            ? 'bg-rose-50 text-rose-700'
                            : q.difficulty === 'Easy'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {q.difficulty}
                      </span>
                      {q.frequency_label && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          <Flame className="h-3 w-3" /> {q.frequency_label}
                        </span>
                      )}
                    </div>

                    <div className="no-print flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleBookmark(q, 'star')}
                        aria-pressed={starred}
                        title={starred ? 'Starred question' : 'Star this question'}
                        className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                          starred
                            ? 'border-amber-300 bg-amber-50 text-amber-500'
                            : 'border-slate-200 bg-white text-slate-400 hover:text-amber-500'
                        }`}
                      >
                        <Star className={`h-4 w-4 ${starred ? 'fill-amber-400' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleBookmark(q, 'revision_deck')}
                        aria-pressed={q.in_revision_deck}
                        title="Add to My Revision Deck"
                        className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                          q.in_revision_deck
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-600'
                            : 'border-slate-200 bg-white text-slate-400 hover:text-indigo-600'
                        }`}
                      >
                        <Bookmark className={`h-4 w-4 ${q.in_revision_deck ? 'fill-emerald-500' : ''}`} />
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed font-medium text-slate-900">
                    {q.question_text}
                  </p>

                  {q.sub_parts?.length > 0 && (
                    <ul className="mt-2.5 space-y-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                      {q.sub_parts.map((sp, idx) => (
                        <li key={idx}>{sp}</li>
                      ))}
                    </ul>
                  )}

                  {q.answer_hint && (
                    <div className="no-print mt-3 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        aria-expanded={hintOpen}
                        onClick={() => setOpenHints((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800"
                      >
                        <Lightbulb className="h-3.5 w-3.5" />
                        <span>{hintOpen ? 'Hide Answer Hint' : 'Show Answer Hint'}</span>
                        {hintOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {hintOpen && (
                        <p className="mt-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-slate-800">
                          {q.answer_hint}
                        </p>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </main>
      )}
    </div>
  );
}
