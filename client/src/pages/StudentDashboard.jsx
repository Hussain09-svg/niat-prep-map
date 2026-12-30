import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  File,
  FileImage,
  FileText,
  Flame,
  FolderOpen,
  Layers,
  ListChecks,
  Star,
  UploadCloud,
  X,
  Zap,
} from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import SemesterBar from '../components/SemesterBar.jsx';
import MobileBottomNav from '../components/MobileBottomNav.jsx';
import MarkdownRenderer from '../components/MarkdownRenderer.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest, getRaterKey, resolveMediaUrl } from '../lib/api.js';

const SECTION_TABS = [
  { id: 'all', label: 'Overview', icon: Layers },
  { id: 'uploads', label: 'Student Uploads', icon: UploadCloud },
  { id: 'pyqs', label: 'PYQ Papers', icon: FileText },
  { id: 'starred', label: 'Star Questions', icon: Star },
  { id: 'lmr', label: 'Last-Minute LMR', icon: Zap },
  { id: 'materials', label: 'Study Materials', icon: BookOpen },
  { id: 'syllabus', label: 'Syllabus Tracker', icon: ListChecks },
];

export default function StudentDashboard() {
  const { user, selectedSemester, updateSemester } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = searchParams.get('tab') || 'all';
  const [activeTab, setActiveTab] = useState(initialTab);

  const [bootstrap, setBootstrap] = useState({ semesters: [], subjects: [], stats: {} });
  const [papers, setPapers] = useState([]);
  const [starQuestions, setStarQuestions] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [studentUploads, setStudentUploads] = useState([]);
  const [syllabus, setSyllabus] = useState({ units: [], totalTopics: 0, completedTopics: 0, progressPercent: 0 });

  // Filters
  const [filterSubject, setFilterSubject] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [filterExamType, setFilterExamType] = useState('');
  const [materialCategoryFilter, setMaterialCategoryFilter] = useState('');
  const [uploadTypeFilter, setUploadTypeFilter] = useState('');

  // Guest syllabus fallback in localStorage when not signed in
  const [guestTopics, setGuestTopics] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('prepmap_guest_syllabus') || '{}');
    } catch {
      return {};
    }
  });

  // Modals (native <dialog>)
  const materialDialogRef = useRef(null);
  const [activeMaterial, setActiveMaterial] = useState(null);

  const uploadPreviewDialogRef = useRef(null);
  const [activeUpload, setActiveUpload] = useState(null);

  const bookmarksDialogRef = useRef(null);
  const [bookmarksData, setBookmarksData] = useState({ questions: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam) setActiveTab(tabParam);
  }, [searchParams]);

  function switchTab(id) {
    setActiveTab(id);
    if (id === 'all') setSearchParams({});
    else setSearchParams({ tab: id });
  }

  async function loadSemesterData() {
    setLoading(true);
    try {
      const raterKey = getRaterKey();
      const [boot, pRes, sRes, mRes, uRes, sylRes] = await Promise.all([
        apiRequest(`/api/student/bootstrap?semester=${selectedSemester}`),
        apiRequest(
          `/api/student/papers?semester=${selectedSemester}${filterSubject ? `&subjectId=${filterSubject}` : ''}${
            filterYear ? `&year=${filterYear}` : ''
          }${filterExamType ? `&examType=${encodeURIComponent(filterExamType)}` : ''}`
        ),
        apiRequest(
          `/api/student/star-questions?semester=${selectedSemester}${filterSubject ? `&subjectId=${filterSubject}` : ''}`
        ),
        apiRequest(`/api/student/materials?semester=${selectedSemester}`),
        apiRequest(
          `/api/student/uploads?semester=${selectedSemester}${
            uploadTypeFilter ? `&fileType=${encodeURIComponent(uploadTypeFilter)}` : ''
          }&raterKey=${encodeURIComponent(raterKey)}`
        ),
        apiRequest(`/api/student/syllabus?semester=${selectedSemester}`),
      ]);

      setBootstrap(boot);
      setPapers(pRes.papers || []);
      setStarQuestions(sRes.questions || []);
      setMaterials(mRes.materials || []);
      setStudentUploads(uRes.uploads || []);
      setSyllabus(sylRes);
    } catch (err) {
      console.error('Failed to load semester data:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setFilterSubject('');
  }, [selectedSemester]);

  useEffect(() => {
    loadSemesterData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSemester, filterSubject, filterYear, filterExamType, uploadTypeFilter, user?.id]);

  // Days until next exam (driven by Admin Exam Countdown settings, falling back to semester subject)
  const countdown = useMemo(() => {
    const targetStr =
      bootstrap.examCountdown?.exam_date ||
      bootstrap.subjects?.[0]?.exam_date ||
      user?.exam_target_date;
    const target = targetStr ? new Date(`${targetStr}T00:00:00`) : new Date(Date.now() + 18 * 24 * 60 * 60 * 1000);
    const diffDays = Math.max(0, Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
    return {
      days: diffDays,
      nextSubject:
        bootstrap.examCountdown?.exam_title ||
        bootstrap.subjects?.[0]?.name ||
        'End-Semester Examinations',
      dateLabel: target.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
    };
  }, [bootstrap.examCountdown, bootstrap.subjects, user?.exam_target_date]);

  // Syllabus progress merging server + guest state
  const computedSyllabus = useMemo(() => {
    if (user) return syllabus;
    let total = 0;
    let done = 0;
    const units = (syllabus.units || []).map((u) => {
      const topics = u.topics.map((t) => {
        total += 1;
        const checked = Boolean(guestTopics[`${u.id}:${t.id}`]);
        if (checked) done += 1;
        return { ...t, completed: checked };
      });
      return { ...u, topics };
    });
    return {
      units,
      totalTopics: total,
      completedTopics: done,
      progressPercent: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  }, [user, syllabus, guestTopics]);

  async function handleToggleTopic(unitId, topicId, nextCompleted) {
    if (!user) {
      const next = { ...guestTopics, [`${unitId}:${topicId}`]: nextCompleted };
      setGuestTopics(next);
      localStorage.setItem('prepmap_guest_syllabus', JSON.stringify(next));
      return;
    }

    setSyllabus((prev) => {
      let total = 0;
      let done = 0;
      const units = prev.units.map((u) => {
        const topics = u.topics.map((t) => {
          const isTarget = u.id === unitId && t.id === topicId;
          const comp = isTarget ? nextCompleted : t.completed;
          total += 1;
          if (comp) done += 1;
          return isTarget ? { ...t, completed: nextCompleted } : t;
        });
        return { ...u, topics };
      });
      return {
        units,
        totalTopics: total,
        completedTopics: done,
        progressPercent: total > 0 ? Math.round((done / total) * 100) : 0,
      };
    });

    try {
      await apiRequest('/api/student/syllabus/toggle', {
        method: 'POST',
        body: { unitId, topicId, completed: nextCompleted },
      });
    } catch (err) {
      console.error(err);
    }
  }

  async function handleRateUpload(uploadId, rating) {
    try {
      const res = await apiRequest(`/api/student/uploads/${uploadId}/rate`, {
        method: 'POST',
        body: { rating, raterKey: getRaterKey() },
      });
      // Update rating and immediately re-sort highest rating FIRST, line by line
      setStudentUploads((prev) => {
        const updated = prev.map((u) =>
          u.id === uploadId
            ? {
                ...u,
                avg_rating: res.avg_rating,
                rating_count: res.rating_count,
                my_rating: res.my_rating,
              }
            : u
        );
        return [...updated].sort(
          (a, b) =>
            b.avg_rating - a.avg_rating ||
            b.rating_count - a.rating_count ||
            b.id - a.id
        );
      });
    } catch (err) {
      console.error(err);
    }
  }

  async function handleToggleMaterialDone(matId) {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const res = await apiRequest('/api/student/bookmarks/toggle', {
        method: 'POST',
        body: { materialId: matId, deckType: 'material_done' },
      });
      setMaterials((prev) => prev.map((m) => (m.id === matId ? { ...m, completed: res.active } : m)));
      loadSemesterData();
    } catch (err) {
      console.error(err);
    }
  }

  async function openBookmarksModal() {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const data = await apiRequest('/api/student/bookmarks');
      setBookmarksData(data);
      bookmarksDialogRef.current?.showModal();
    } catch (err) {
      console.error(err);
    }
  }

  function openMaterialReader(mat) {
    setActiveMaterial(mat);
    materialDialogRef.current?.showModal();
  }

  function openUploadPreview(upload) {
    setActiveUpload(upload);
    uploadPreviewDialogRef.current?.showModal();
  }

  const lmrMaterials = materials.filter((m) => m.is_lmr);
  const studyMaterials = materials.filter((m) =>
    materialCategoryFilter ? m.category === materialCategoryFilter : true
  );

  const showSection = (id) => activeTab === 'all' || activeTab === id;

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-20 md:pb-12">
      <Navbar onOpenBookmarks={openBookmarksModal} onUploadSubmitted={loadSemesterData} />
      <SemesterBar
        semesters={bootstrap.semesters}
        selectedSemester={selectedSemester}
        onSelectSemester={updateSemester}
      />

      <main id="main-content" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Hero Countdown & Quick Stats */}
        <section aria-label="Exam readiness summary" className="mb-6 grid gap-4 lg:grid-cols-12">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 p-6 text-white shadow-sm lg:col-span-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-indigo-100">
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Exam Countdown · Sem {selectedSemester}</span>
                </span>
                <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
                  {countdown.days} Days Left
                </h1>
                <p className="mt-1 text-sm text-indigo-100">
                  Next: <strong className="text-white">{countdown.nextSubject}</strong> ({countdown.dateLabel})
                </p>
              </div>
              <div className="hidden rounded-2xl bg-white/10 p-3 sm:block">
                <Flame className="h-7 w-7 text-amber-300" aria-hidden="true" />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => switchTab('lmr')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-indigo-700 shadow-xs hover:bg-indigo-50"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>Open LMR Sheets</span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('uploads')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/25"
              >
                <UploadCloud className="h-3.5 w-3.5 text-amber-300" />
                <span>Top-Rated Student Uploads</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-7">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Starred Questions</span>
                <span className="rounded-lg bg-amber-50 p-1.5 text-amber-600">
                  <Star className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {bootstrap.stats?.starredCount ?? starQuestions.length}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">High-priority PYQ repeats</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">PYQs Available</span>
                <span className="rounded-lg bg-indigo-50 p-1.5 text-indigo-600">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {bootstrap.stats?.pyqCount ?? papers.length}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Digitized Question Papers</p>
            </div>

            <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:col-span-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Notes &amp; Syllabus</span>
                <span className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {computedSyllabus.progressPercent}%
              </p>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${computedSyllabus.progressPercent}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {bootstrap.stats?.userMaterialsDone || 0} / {bootstrap.stats?.materialsCount || materials.length} notes done
              </p>
            </div>
          </div>
        </section>

        {/* Section Filter Pills */}
        <div
          role="tablist"
          aria-label="ExamPrep sections"
          className="no-scrollbar mb-6 flex items-center gap-2 overflow-x-auto pb-1"
        >
          {SECTION_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-200 hover:text-indigo-700'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {loading && (
          <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            Loading Semester {selectedSemester} archive...
          </div>
        )}

        <div className="space-y-8">
          {/* Approved Student Uploads — Ranked Highest Rating First, Line by Line */}
          {showSection('uploads') && (
            <section
              aria-labelledby="heading-student-uploads"
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6"
            >
              <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 id="heading-student-uploads" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                    <UploadCloud className="h-5 w-5 text-indigo-600" aria-hidden="true" />
                    <span>Approved Student Uploads (Sorted by Highest Rating)</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Admin-verified PDFs, photos, and notes from NIAT students — highest-rated items appear first.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label="Filter student uploads by type"
                    value={uploadTypeFilter}
                    onChange={(e) => setUploadTypeFilter(e.target.value)}
                    className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700"
                  >
                    <option value="">All File Types</option>
                    <option value="pdf">PDFs</option>
                    <option value="photo">Photos</option>
                    <option value="other">Other Files</option>
                  </select>
                </div>
              </div>

              {studentUploads.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  No approved student uploads for Semester {selectedSemester} yet. Use the <strong>Upload</strong> button beside Sign In to share a PDF or photo!
                </div>
              ) : (
                <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  {studentUploads.map((item, idx) => {
                    const TypeIcon =
                      item.file_type === 'photo'
                        ? FileImage
                        : item.file_type === 'pdf'
                          ? FileText
                          : File;

                    return (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between gap-3 px-4 py-3.5 transition hover:bg-slate-50/80 md:flex-row md:items-center"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-xs font-extrabold text-indigo-700">
                            #{idx + 1}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 uppercase">
                                <TypeIcon className="h-3 w-3 text-indigo-600" />
                                {item.file_type}
                              </span>
                              {item.subject_code && (
                                <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                                  {item.subject_code}
                                </span>
                              )}
                              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                Admin Approved
                              </span>
                            </div>

                            <h3 className="mt-1 truncate text-sm font-bold text-slate-900">
                              {item.title}
                            </h3>

                            <p className="mt-0.5 text-xs text-slate-500">
                              Uploaded by <strong className="text-slate-700">{item.student_name}</strong> ·{' '}
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                                {item.niat_id_masked || 'N**********'}
                              </span>
                              {item.description ? ` · ${item.description}` : ''}
                            </p>
                          </div>
                        </div>

                        {/* Interactive Star Rating + Open/Download */}
                        <div className="flex flex-wrap items-center justify-between gap-3 md:justify-end">
                          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-1.5">
                            <div className="flex items-center gap-0.5" role="group" aria-label={`Rate ${item.title}`}>
                              {[1, 2, 3, 4, 5].map((starVal) => {
                                const filled = starVal <= Math.round(item.my_rating || item.avg_rating);
                                return (
                                  <button
                                    key={starVal}
                                    type="button"
                                    onClick={() => handleRateUpload(item.id, starVal)}
                                    title={`Rate ${starVal} star${starVal > 1 ? 's' : ''}`}
                                    aria-label={`Rate ${starVal} star${starVal > 1 ? 's' : ''}`}
                                    className="p-0.5 transition hover:scale-110"
                                  >
                                    <Star
                                      className={`h-4 w-4 ${
                                        filled ? 'fill-amber-400 text-amber-500' : 'text-slate-300 hover:text-amber-400'
                                      }`}
                                    />
                                  </button>
                                );
                              })}
                            </div>
                            <span className="text-xs font-extrabold text-amber-900">
                              {Number(item.avg_rating || 0).toFixed(1)}
                            </span>
                            <span className="text-[11px] text-amber-700">({item.rating_count || 0})</span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openUploadPreview(item)}
                              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                            >
                              <span>Preview</span>
                              <ExternalLink className="h-3 w-3" />
                            </button>
                            <a
                              href={resolveMediaUrl(item.file_url)}
                              download={item.original_filename}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 1. Previous Year Exam Papers (PYQs) */}
          {showSection('pyqs') && (
            <section aria-labelledby="heading-pyqs" className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
              <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 id="heading-pyqs" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                    <FileText className="h-5 w-5 text-indigo-600" aria-hidden="true" />
                    <span>Previous Year Exam Papers (PYQs)</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Filter by subject, year, or exam type and open in Paper Viewer.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter papers by subject"
                    value={filterSubject}
                    onChange={(e) => setFilterSubject(e.target.value)}
                    className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700"
                  >
                    <option value="">All Subjects</option>
                    {bootstrap.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} · {s.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter papers by year"
                    value={filterYear}
                    onChange={(e) => setFilterYear(e.target.value)}
                    className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700"
                  >
                    <option value="">All Years</option>
                    <option value="2025">2025</option>
                    <option value="2024">2024</option>
                    <option value="2023">2023</option>
                  </select>

                  <select
                    aria-label="Filter papers by exam type"
                    value={filterExamType}
                    onChange={(e) => setFilterExamType(e.target.value)}
                    className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700"
                  >
                    <option value="">Mid &amp; End-Sem</option>
                    <option value="End-Sem">End-Sem</option>
                    <option value="Mid-Sem">Mid-Sem</option>
                  </select>
                </div>
              </div>

              {papers.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                  <p className="text-sm font-medium text-slate-700">No papers match the current filter.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setFilterSubject('');
                      setFilterYear('');
                      setFilterExamType('');
                    }}
                    className="mt-2 text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {papers.map((paper) => (
                    <article
                      key={paper.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/50 p-4 transition hover:border-indigo-300 hover:bg-white hover:shadow-sm"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                            {paper.subject_code}
                          </span>
                          <div className="flex items-center gap-1.5 text-xs font-semibold">
                            <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-slate-700">
                              {paper.year}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 ${
                                paper.exam_type === 'End-Sem'
                                  ? 'bg-violet-50 text-violet-700'
                                  : 'bg-sky-50 text-sky-700'
                              }`}
                            >
                              {paper.exam_type}
                            </span>
                          </div>
                        </div>

                        <h3 className="mt-2.5 text-base font-bold text-slate-900">{paper.title}</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {paper.subject_name} · {paper.question_count} Questions · {paper.total_marks} Marks ·{' '}
                          <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600">
                            <Star className="h-3 w-3 fill-amber-400" /> {paper.starred_count} Must-Solve
                          </span>
                        </p>
                      </div>

                      <div className="mt-4 flex items-center gap-2">
                        <Link
                          to={`/paper/${paper.id}`}
                          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>Open Paper Viewer</span>
                        </Link>
                        <Link
                          to={`/paper/${paper.id}?print=1`}
                          title="Open printable PDF view"
                          className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">PDF</span>
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 2. Star Questions (Must-Solve) */}
          {showSection('starred') && (
            <section aria-labelledby="heading-starred" className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h2 id="heading-starred" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                    <Star className="h-5 w-5 fill-amber-400 text-amber-500" aria-hidden="true" />
                    <span>Star Questions (Must-Solve)</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    High-frequency repeated questions curated from previous years&apos; papers.
                  </p>
                </div>
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                  {starQuestions.length} Priority Questions
                </span>
              </div>

              <div className="space-y-3">
                {(activeTab === 'all' ? starQuestions.slice(0, 5) : starQuestions).map((q) => (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 transition hover:border-amber-300 hover:bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                          {q.subject_code} · {q.question_number}
                        </span>
                        {q.frequency_label && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                            <Flame className="h-3 w-3" /> {q.frequency_label}
                          </span>
                        )}
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                          {q.topic_tag}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-slate-600">{q.marks} Marks</span>
                    </div>

                    <p className="mt-2.5 text-sm leading-relaxed font-medium text-slate-800">
                      {q.question_text}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-slate-500">{q.paper_title || q.subject_name}</span>
                      {q.paper_id && (
                        <Link
                          to={`/paper/${q.paper_id}?q=${q.id}`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>Open in Paper</span>
                        </Link>
                      )}
                    </div>
                  </div>
                ))}

                {activeTab === 'all' && starQuestions.length > 5 && (
                  <button
                    type="button"
                    onClick={() => switchTab('starred')}
                    className="w-full rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-indigo-600 hover:bg-indigo-50"
                  >
                    View all {starQuestions.length} Must-Solve Star Questions →
                  </button>
                )}
              </div>
            </section>
          )}

          {/* 3. Last-Minute Revision (LMR) & 4. Study Materials */}
          <div className={`grid gap-6 ${activeTab === 'all' ? 'lg:grid-cols-2' : ''}`}>
            {showSection('lmr') && (
              <section aria-labelledby="heading-lmr" className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 id="heading-lmr" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                      <Zap className="h-5 w-5 text-amber-500" aria-hidden="true" />
                      <span>Last-Minute Revision (LMR)</span>
                    </h2>
                    <p className="text-xs text-slate-500">
                      Bite-sized cheat sheets, formula sheets &amp; rapid revision packs.
                    </p>
                  </div>
                </div>

                {lmrMaterials.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                    No LMR packs uploaded for Semester {selectedSemester} yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {lmrMaterials.map((mat) => (
                      <div
                        key={mat.id}
                        className="rounded-2xl border border-amber-200/70 bg-amber-50/40 p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                            {mat.subject_code} · {mat.category}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleMaterialDone(mat.id)}
                            className={`text-xs font-semibold ${
                              mat.completed ? 'text-emerald-700' : 'text-slate-500 hover:text-indigo-600'
                            }`}
                          >
                            {mat.completed ? '✓ Revised' : 'Mark Revised'}
                          </button>
                        </div>
                        <h3 className="mt-2 text-sm font-bold text-slate-900">{mat.title}</h3>
                        {mat.description ? <p className="mt-1 text-xs text-slate-600">{mat.description}</p> : null}
                        <button
                          type="button"
                          onClick={() => openMaterialReader(mat)}
                          className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 ring-1 ring-slate-200 hover:bg-indigo-50"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          <span>Open Cheat Sheet</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {showSection('materials') && (
              <section aria-labelledby="heading-materials" className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 id="heading-materials" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                      <BookOpen className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                      <span>Study Materials</span>
                    </h2>
                    <p className="text-xs text-slate-500">
                      Lecture slides, handwritten topper notes, lab manuals &amp; question banks.
                    </p>
                  </div>
                  <select
                    aria-label="Filter materials by category"
                    value={materialCategoryFilter}
                    onChange={(e) => setMaterialCategoryFilter(e.target.value)}
                    className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-700"
                  >
                    <option value="">All Categories</option>
                    <option value="Topper Notes">Topper Notes</option>
                    <option value="Lecture Slides">Lecture Slides</option>
                    <option value="Lab Manual">Lab Manual</option>
                    <option value="Question Bank">Question Bank</option>
                    <option value="Only Question">Only Question</option>
                    <option value="LMR">LMR</option>
                    <option value="Formula Sheet">Formula Sheet</option>
                  </select>
                </div>

                {studyMaterials.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                    No materials found for Semester {selectedSemester}.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {studyMaterials.map((mat) => (
                      <div
                        key={mat.id}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                              {mat.category}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-500">{mat.subject_code}</span>
                          </div>
                          <h3 className="mt-1.5 text-sm font-bold text-slate-900">{mat.title}</h3>
                          {mat.description ? <p className="mt-0.5 text-xs text-slate-600">{mat.description}</p> : null}
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-2">
                          <button
                            type="button"
                            onClick={() => openMaterialReader(mat)}
                            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            <span>View</span>
                            <ExternalLink className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleMaterialDone(mat.id)}
                            className={`text-[11px] font-semibold ${
                              mat.completed ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-900'
                            }`}
                          >
                            {mat.completed ? '✓ Completed' : 'Mark Done'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* 5. Official Syllabus Tracker */}
          {showSection('syllabus') && (
            <section aria-labelledby="heading-syllabus" className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
              <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 id="heading-syllabus" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                    <ListChecks className="h-5 w-5 text-indigo-600" aria-hidden="true" />
                    <span>Official Syllabus Tracker</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tick off unit topics to track your exam coverage. {!user && 'Sign in to sync across devices.'}
                  </p>
                </div>

                <div className="flex items-center gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 px-4 py-2.5">
                  <div>
                    <p className="text-xs font-semibold text-indigo-700">
                      {computedSyllabus.progressPercent}% Covered
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {computedSyllabus.completedTopics} of {computedSyllabus.totalTopics} topics
                    </p>
                  </div>
                  <div className="h-2.5 w-28 overflow-hidden rounded-full bg-white">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${computedSyllabus.progressPercent}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {computedSyllabus.units.map((unit) => {
                  const unitDone = unit.topics.filter((t) => t.completed).length;
                  return (
                    <div key={unit.id} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                      <div className="mb-3 flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-bold tracking-wide text-indigo-600 uppercase">
                            {unit.subject_code} · Unit {unit.unit_number}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900">{unit.unit_title}</h3>
                        </div>
                        <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200">
                          {unit.weightage_percent}% Weightage
                        </span>
                      </div>

                      <div className="space-y-2">
                        {unit.topics.map((topic) => (
                          <label
                            key={topic.id}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs ring-1 ring-slate-200/70 hover:ring-indigo-300"
                          >
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={Boolean(topic.completed)}
                                onChange={(e) => handleToggleTopic(unit.id, topic.id, e.target.checked)}
                                className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
                              />
                              <span className={topic.completed ? 'text-slate-400 line-through' : 'font-medium text-slate-800'}>
                                {topic.title}
                              </span>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-400">
                              <Clock className="h-3 w-3" /> {topic.hours}h
                            </span>
                          </label>
                        ))}
                      </div>

                      <p className="mt-2.5 text-right text-[11px] font-semibold text-slate-500">
                        {unitDone}/{unit.topics.length} completed
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Student Upload Preview Modal */}
      <dialog
        ref={uploadPreviewDialogRef}
        closedby="any"
        aria-labelledby="upload-preview-title"
        className="m-auto w-[min(95vw,48rem)] rounded-3xl border border-slate-200 bg-white p-0 shadow-2xl"
      >
        {activeUpload && (
          <div className="flex max-h-[88dvh] flex-col">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700 uppercase">
                    {activeUpload.file_type}
                  </span>
                  <span className="text-xs font-semibold text-slate-600">
                    {activeUpload.student_name} · <span className="font-mono">{activeUpload.niat_id_masked}</span>
                  </span>
                </div>
                <h1 id="upload-preview-title" className="mt-1 text-lg font-bold text-slate-900">
                  {activeUpload.title}
                </h1>
              </div>
              <button
                type="button"
                onClick={() => uploadPreviewDialogRef.current?.close()}
                aria-label="Close upload preview"
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {activeUpload.description && (
                <p className="mb-4 text-sm text-slate-600">{activeUpload.description}</p>
              )}

              {activeUpload.file_type === 'photo' ? (
                <img
                  src={resolveMediaUrl(activeUpload.file_url)}
                  alt={activeUpload.title}
                  className="mx-auto max-h-[55dvh] rounded-2xl border border-slate-200 object-contain bg-slate-50"
                />
              ) : (
                <iframe
                  title={activeUpload.title}
                  src={resolveMediaUrl(activeUpload.file_url)}
                  className="h-[55dvh] w-full rounded-2xl border border-slate-200 bg-slate-50"
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-3">
              <span className="text-xs font-semibold text-amber-700">
                Rating: ★ {Number(activeUpload.avg_rating || 0).toFixed(1)} ({activeUpload.rating_count || 0})
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={resolveMediaUrl(activeUpload.file_url)}
                  download={activeUpload.original_filename}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Download className="h-4 w-4" />
                  <span>Download File</span>
                </a>
                <button
                  type="button"
                  onClick={() => uploadPreviewDialogRef.current?.close()}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </dialog>

      {/* Material / LMR Reader Modal */}
      <dialog
        ref={materialDialogRef}
        closedby="any"
        aria-labelledby="material-dialog-title"
        className="m-auto w-[min(94vw,46rem)] rounded-3xl border border-slate-200 bg-white p-0 shadow-2xl"
      >
        {activeMaterial && (
          <div className="flex max-h-[85dvh] flex-col">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                  {activeMaterial.subject_code} · {activeMaterial.category}
                </span>
                <h1 id="material-dialog-title" className="mt-1.5 text-lg font-bold text-slate-900">
                  {activeMaterial.title}
                </h1>
              </div>
              <button
                type="button"
                onClick={() => materialDialogRef.current?.close()}
                aria-label="Close material reader"
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {activeMaterial.description ? (
                <p className="mb-4 text-sm text-slate-600">{activeMaterial.description}</p>
              ) : null}
              {activeMaterial.content_markdown ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <MarkdownRenderer content={activeMaterial.content_markdown} />
                </div>
              ) : null}
              {activeMaterial.file_url && (
                <a
                  href={resolveMediaUrl(activeMaterial.file_url)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
                >
                  <Download className="h-4 w-4" />
                  <span>Open Attached File</span>
                </a>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-3">
              <button
                type="button"
                onClick={() => handleToggleMaterialDone(activeMaterial.id)}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                {activeMaterial.completed ? 'Completed ✓' : 'Mark as Completed'}
              </button>
              <button
                type="button"
                onClick={() => materialDialogRef.current?.close()}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* Bookmarks & Revision Deck Modal */}
      <dialog
        ref={bookmarksDialogRef}
        closedby="any"
        aria-labelledby="bookmarks-dialog-title"
        className="m-auto w-[min(94vw,42rem)] rounded-3xl border border-slate-200 bg-white p-0 shadow-2xl"
      >
        <div className="flex max-h-[82dvh] flex-col">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h1 id="bookmarks-dialog-title" className="text-lg font-bold text-slate-900">
              My Starred &amp; Revision Deck
            </h1>
            <button
              type="button"
              onClick={() => bookmarksDialogRef.current?.close()}
              aria-label="Close revision deck"
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-6">
            {bookmarksData.questions.length === 0 ? (
              <p className="text-center text-sm text-slate-500">
                No questions saved yet. Star or bookmark a question inside any Paper Viewer!
              </p>
            ) : (
              bookmarksData.questions.map((item) => (
                <div key={item.bookmark_id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                      {item.subject_code} · {item.question_number} ·{' '}
                      {item.deck_type === 'revision_deck' ? 'Revision Deck' : 'Starred'}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">{item.marks}M</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-800">{item.question_text}</p>
                  {item.paper_id && (
                    <Link
                      to={`/paper/${item.paper_id}?q=${item.id}`}
                      onClick={() => bookmarksDialogRef.current?.close()}
                      className="mt-2.5 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Open in Paper Viewer</span>
                    </Link>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </dialog>

      <MobileBottomNav
        activeTab={activeTab === 'all' ? 'pyqs' : activeTab}
        onSelectTab={(id) => switchTab(id)}
      />
    </div>
  );
}
