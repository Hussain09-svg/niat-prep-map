import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bold,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  GraduationCap,
  ListChecks,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  Type,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { apiRequest, resolveMediaUrl } from '../lib/api.js';
import { compressImageForUpload, formatBytes, uploadFileWithPresign } from '../lib/imageCompress.js';
import ExamCountdownEditor from '../components/ExamCountdownEditor.jsx';
import MarkdownRenderer from '../components/MarkdownRenderer.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function AdminManagePage() {
  const { user: currentUser } = useAuth();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(searchParams.get('tab') || 'uploads'); // 'uploads' | 'admins' | 'subjects' | 'countdown' | 'questions' | 'materials' | 'syllabus' | 'papers'
  const [overview, setOverview] = useState({ semesters: [], subjects: [] });
  const [studentUploads, setStudentUploads] = useState([]);
  const [adminAccounts, setAdminAccounts] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [syllabusUnits, setSyllabusUnits] = useState([]);
  const [papers, setPapers] = useState([]);

  const [filterSem, setFilterSem] = useState('3');
  const [searchQ, setSearchQ] = useState('');
  const [toast, setToast] = useState('');

  // New Subject form state
  const [subForm, setSubForm] = useState({
    semester_id: 3,
    code: '',
    name: '',
    credits: 4,
    exam_date: '',
  });

  // New Question form state
  const [qForm, setQForm] = useState({
    semester_id: 3,
    subject_id: '',
    paper_id: '',
    question_number: 'Q1',
    question_text: '',
    marks: 5,
    difficulty: 'Medium',
    topic_tag: '',
    frequency_label: '',
    answer_hint: '',
    is_starred: true,
  });

  // New Material form state
  const [matForm, setMatForm] = useState({
    semester_id: 3,
    subject_id: '',
    title: '',
    category: 'LMR',
    content_markdown: '',
    file_url: '',
    tags: '',
  });
  const [matFile, setMatFile] = useState(null);
  const [matUploading, setMatUploading] = useState(false);
  const [matNotePreview, setMatNotePreview] = useState(false);
  const matContentRef = useRef(null);

  // New Syllabus Unit form state
  const [sylForm, setSylForm] = useState({
    semester_id: 3,
    subject_id: '',
    unit_number: 1,
    unit_title: '',
    weightage_percent: 20,
    topicsText: 'Topic 1\nTopic 2',
  });

  async function loadAll() {
    try {
      const [ov, upRes, admRes, qRes, mRes, sRes, pRes] = await Promise.all([
        apiRequest('/api/admin/overview'),
        apiRequest('/api/admin/uploads'),
        apiRequest('/api/admin/admins'),
        apiRequest(
          `/api/admin/questions?${filterSem ? `semester=${filterSem}&` : ''}${searchQ ? `q=${encodeURIComponent(searchQ)}` : ''}`
        ),
        apiRequest(`/api/student/materials?${filterSem ? `semester=${filterSem}` : ''}`),
        apiRequest(`/api/student/syllabus?${filterSem ? `semester=${filterSem}` : ''}`),
        apiRequest('/api/admin/papers'),
      ]);
      setOverview(ov);
      setStudentUploads(upRes.uploads || []);
      setAdminAccounts(admRes.admins || []);
      setQuestions(qRes.questions || []);
      setMaterials(mRes.materials || []);
      setSyllabusUnits(sRes.units || []);
      setPapers(pRes.papers || []);

      const semSubs = (ov.subjects || []).filter((s) => s.semester_id === Number(matForm.semester_id));
      if ((!matForm.subject_id || !semSubs.some((s) => String(s.id) === String(matForm.subject_id))) && semSubs[0]) {
        setMatForm((f) => ({ ...f, subject_id: semSubs[0].id }));
      }
      const sylSemSubs = (ov.subjects || []).filter((s) => s.semester_id === Number(sylForm.semester_id));
      if ((!sylForm.subject_id || !sylSemSubs.some((s) => String(s.id) === String(sylForm.subject_id))) && sylSemSubs[0]) {
        setSylForm((f) => ({ ...f, subject_id: sylSemSubs[0].id }));
      }
      const qSubs = (ov.subjects || []).filter((s) => s.semester_id === Number(qForm.semester_id));
      if ((!qForm.subject_id || !qSubs.some((s) => String(s.id) === String(qForm.subject_id))) && qSubs[0]) {
        setQForm((f) => ({ ...f, subject_id: qSubs[0].id }));
      }
    } catch (err) {
      console.error(err);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterSem, searchQ]);

  function notify(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  async function handleToggleStar(q) {
    const nextStar = !q.is_starred;
    const res = await apiRequest(`/api/admin/questions/${q.id}`, {
      method: 'PATCH',
      body: {
        is_starred: nextStar,
        frequency_label: nextStar ? q.frequency_label || 'High Priority' : '',
      },
    });
    setQuestions((prev) =>
      prev.map((item) => (item.id === q.id ? { ...item, ...res.question } : item))
    );
    notify(nextStar ? 'Marked as Must-Solve Star Question' : 'Removed Star Priority');
  }

  async function handleUpdateFreqLabel(q, label) {
    const res = await apiRequest(`/api/admin/questions/${q.id}`, {
      method: 'PATCH',
      body: { frequency_label: label },
    });
    setQuestions((prev) =>
      prev.map((item) => (item.id === q.id ? { ...item, ...res.question } : item))
    );
    notify('Updated frequency tag');
  }

  async function handleCreateSubject(e) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/subjects', {
        method: 'POST',
        body: subForm,
      });
      setSubForm((f) => ({ ...f, code: '', name: '', exam_date: '' }));
      notify('Subject added');
      loadAll();
    } catch (err) {
      notify(err.message);
    }
  }

  async function handleDeleteSubject(id) {
    await apiRequest(`/api/admin/subjects/${id}`, { method: 'DELETE' });
    notify('Subject deleted');
    loadAll();
  }

  async function handleCreateQuestion(e) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/questions', {
        method: 'POST',
        body: {
          ...qForm,
          paper_id: qForm.paper_id ? Number(qForm.paper_id) : null,
          topic_tag: qForm.topic_tag.trim() || 'Core Concept',
        },
      });
      setQForm((f) => ({ ...f, question_text: '', answer_hint: '', frequency_label: '' }));
      notify('Question added to bank');
      loadAll();
    } catch (err) {
      notify(err.message);
    }
  }

  async function handleDeleteQuestion(id) {
    await apiRequest(`/api/admin/questions/${id}`, { method: 'DELETE' });
    notify('Question deleted');
    loadAll();
  }

  async function handleCreateMaterial(e) {
    e.preventDefault();
    setMatUploading(true);
    try {
      let resolvedFileUrl = matForm.file_url;
      if (matFile) {
        const compressed = await compressImageForUpload(matFile, {
          maxDimension: 1800,
          targetBytes: 400 * 1024,
        });
        const presign = await uploadFileWithPresign(compressed.file, {
          semesterId: matForm.semester_id,
          folder: 'community',
        });
        if (presign.mode === 'r2' && presign.publicUrl) {
          resolvedFileUrl = presign.publicUrl;
        } else {
          const fd = new FormData();
          fd.append('file', compressed.file);
          const up = await apiRequest('/api/admin/materials/upload', { method: 'POST', body: fd });
          resolvedFileUrl = up.file_url;
        }
      }

      await apiRequest('/api/admin/materials', {
        method: 'POST',
        body: {
          ...matForm,
          file_url: resolvedFileUrl || null,
          is_lmr: matForm.category === 'LMR' || matForm.category === 'Formula Sheet',
        },
      });
      setMatForm((f) => ({ ...f, title: '', content_markdown: '', file_url: '', tags: '' }));
      setMatFile(null);
      setMatNotePreview(false);
      notify('Study Material / LMR published');
      loadAll();
    } catch (err) {
      notify(err.message);
    } finally {
      setMatUploading(false);
    }
  }

  function applyNoteFormat(mode) {
    setMatNotePreview(false);
    const el = matContentRef.current;
    const val = matForm.content_markdown || '';
    const start = el ? el.selectionStart : val.length;
    const end = el ? el.selectionEnd : val.length;

    if (mode === 'bold') {
      if (start !== end) {
        const cleanSelected = val.slice(start, end).replace(/\*\*/g, '');
        const replacement = `**${cleanSelected}**`;
        const nextVal = val.slice(0, start) + replacement + val.slice(end);
        setMatForm((f) => ({ ...f, content_markdown: nextVal }));
        requestAnimationFrame(() => {
          if (matContentRef.current) {
            matContentRef.current.focus();
            matContentRef.current.setSelectionRange(start + 2, start + 2 + cleanSelected.length);
          }
        });
      } else {
        const placeholder = 'bold text';
        const insertion = `**${placeholder}**`;
        const nextVal = val.slice(0, start) + insertion + val.slice(end);
        setMatForm((f) => ({ ...f, content_markdown: nextVal }));
        requestAnimationFrame(() => {
          if (matContentRef.current) {
            matContentRef.current.focus();
            matContentRef.current.setSelectionRange(start + 2, start + 2 + placeholder.length);
          }
        });
      }
      return;
    }

    // Normal mode: strip ** bold formatting from selection or current line
    if (start !== end) {
      const cleanSelected = val.slice(start, end).replace(/\*\*/g, '');
      const nextVal = val.slice(0, start) + cleanSelected + val.slice(end);
      setMatForm((f) => ({ ...f, content_markdown: nextVal }));
      requestAnimationFrame(() => {
        if (matContentRef.current) {
          matContentRef.current.focus();
          matContentRef.current.setSelectionRange(start, start + cleanSelected.length);
        }
      });
    } else {
      const lineStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const lineEndIdx = val.indexOf('\n', start);
      const lineEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
      const lineText = val.slice(lineStart, lineEnd);
      const cleanLine = lineText.replace(/\*\*/g, '');
      if (cleanLine !== lineText) {
        const nextVal = val.slice(0, lineStart) + cleanLine + val.slice(lineEnd);
        const removedBeforeCursor = (lineText.slice(0, start - lineStart).match(/\*\*/g) || []).length * 2;
        const nextCursor = Math.max(lineStart, start - removedBeforeCursor);
        setMatForm((f) => ({ ...f, content_markdown: nextVal }));
        requestAnimationFrame(() => {
          if (matContentRef.current) {
            matContentRef.current.focus();
            matContentRef.current.setSelectionRange(nextCursor, nextCursor);
          }
        });
      } else {
        requestAnimationFrame(() => matContentRef.current?.focus());
      }
    }
  }

  async function handleDeleteMaterial(id) {
    await apiRequest(`/api/admin/materials/${id}`, { method: 'DELETE' });
    notify('Material deleted');
    loadAll();
  }

  async function handleCreateSyllabus(e) {
    e.preventDefault();
    const topics = sylForm.topicsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((title) => ({ title, hours: 4 }));

    try {
      await apiRequest('/api/admin/syllabus', {
        method: 'POST',
        body: {
          semester_id: sylForm.semester_id,
          subject_id: sylForm.subject_id,
          unit_number: sylForm.unit_number,
          unit_title: sylForm.unit_title,
          weightage_percent: sylForm.weightage_percent,
          topics,
        },
      });
      setSylForm((f) => ({ ...f, unit_title: '', topicsText: '' }));
      notify('Syllabus unit added');
      loadAll();
    } catch (err) {
      notify(err.message);
    }
  }

  async function handleDeleteSyllabus(id) {
    await apiRequest(`/api/admin/syllabus/${id}`, { method: 'DELETE' });
    notify('Syllabus unit deleted');
    loadAll();
  }

  async function handleTogglePaperStatus(paper) {
    const next = paper.status === 'published' ? 'draft' : 'published';
    await apiRequest(`/api/admin/papers/${paper.id}`, {
      method: 'PATCH',
      body: { status: next },
    });
    notify(`Paper set to ${next}`);
    loadAll();
  }

  async function handleDeletePaper(id) {
    await apiRequest(`/api/admin/papers/${id}`, { method: 'DELETE' });
    notify('Paper deleted');
    loadAll();
  }

  async function handleUpdateUploadStatus(id, status) {
    await apiRequest(`/api/admin/uploads/${id}`, {
      method: 'PATCH',
      body: { status },
    });
    notify(status === 'approved' ? 'Upload approved — now visible to all students!' : `Upload marked ${status}`);
    loadAll();
  }

  async function handleDeleteUpload(id) {
    await apiRequest(`/api/admin/uploads/${id}`, { method: 'DELETE' });
    notify('Student upload deleted');
    loadAll();
  }

  async function handleUpdateAdminStatus(id, admin_status) {
    try {
      await apiRequest(`/api/admin/admins/${id}`, {
        method: 'PATCH',
        body: { admin_status },
      });
      notify(
        admin_status === 'approved'
          ? 'Admin account approved — they can now sign in!'
          : `Admin account marked ${admin_status}`
      );
      loadAll();
    } catch (err) {
      notify(err.message);
    }
  }

  async function handleDeleteAdmin(id) {
    try {
      await apiRequest(`/api/admin/admins/${id}`, { method: 'DELETE' });
      notify('Admin request deleted');
      loadAll();
    } catch (err) {
      notify(err.message);
    }
  }

  const matSubjects = overview.subjects.filter((s) => s.semester_id === Number(matForm.semester_id));
  const sylSubjects = overview.subjects.filter((s) => s.semester_id === Number(sylForm.semester_id));
  const qSubjects = overview.subjects.filter((s) => s.semester_id === Number(qForm.semester_id));
  const qPapers = papers.filter((p) => String(p.subject_id) === String(qForm.subject_id));
  const visibleSubjects = filterSem
    ? overview.subjects.filter((s) => s.semester_id === Number(filterSem))
    : overview.subjects;
  const pendingCount = studentUploads.filter((u) => u.status === 'pending').length;
  const pendingAdminCount = adminAccounts.filter((a) => a.admin_status === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Content &amp; Resource Manager
          </h1>
          <p className="text-sm text-slate-500">
            Approve student uploads, toggle Star priority on questions, manage LMR &amp; Study Materials, and edit Syllabus checklists.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter by semester"
            value={filterSem}
            onChange={(e) => setFilterSem(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
          >
            <option value="">All Semesters</option>
            {Array.from({ length: 8 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                Semester {i + 1}
              </option>
            ))}
          </select>
        </div>
      </div>

      {toast && (
        <div role="status" className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm">
          <CheckCircle2 className="h-4 w-4" />
          <span>{toast}</span>
        </div>
      )}

      {/* Manager Sub-tabs */}
      <div role="tablist" aria-label="Resource manager tabs" className="flex flex-wrap gap-2">
        {[
          { id: 'uploads', label: `Student Uploads (${pendingCount} pending)`, icon: UploadCloud },
          { id: 'admins', label: `Admin Approvals (${pendingAdminCount} pending)`, icon: ShieldCheck },
          { id: 'subjects', label: 'Subjects', icon: GraduationCap },
          { id: 'questions', label: 'Questions & Star Priority', icon: Star },
          { id: 'materials', label: 'Materials & LMR Notes', icon: BookOpen },
          { id: 'syllabus', label: 'Syllabus Units', icon: ListChecks },
          { id: 'papers', label: 'Papers & Drafts', icon: FileText },
          { id: 'countdown', label: 'Exam Countdown', icon: CalendarClock },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab: Exam Countdown Editor */}
      {tab === 'countdown' && <ExamCountdownEditor />}

      {/* Tab: Admin Account Approvals */}
      {tab === 'admins' && (
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-2">
            <h2 className="text-base font-bold text-slate-900">Administrator Account Approvals</h2>
            <p className="text-xs text-slate-500">
              New admin registrations remain locked until an existing approved administrator approves them here.
            </p>
          </div>
          {adminAccounts.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No admin accounts found.</p>
          ) : (
            adminAccounts.map((adm) => {
              const isSelf = currentUser?.id === adm.id;
              return (
                <div
                  key={adm.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                          adm.admin_status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : adm.admin_status === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {adm.admin_status}
                      </span>
                      {isSelf && (
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                          You (Active)
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{adm.name}</h3>
                    <p className="text-xs text-slate-600">{adm.email}</p>
                  </div>

                  {!isSelf && (
                    <div className="flex flex-wrap items-center gap-2">
                      {adm.admin_status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateAdminStatus(adm.id, 'approved')}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </button>
                      )}
                      {adm.admin_status !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateAdminStatus(adm.id, 'rejected')}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>{adm.admin_status === 'approved' ? 'Revoke' : 'Reject'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteAdmin(adm.id)}
                        aria-label={`Delete ${adm.email}`}
                        className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Tab 0: Student Uploads Moderation */}
      {tab === 'uploads' && (
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs">
          {studentUploads.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No student uploads yet.</p>
          ) : (
            studentUploads.map((u) => (
              <div
                key={u.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        u.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : u.status === 'rejected'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {u.status}
                    </span>
                    <span className="rounded bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700 uppercase">
                      {u.file_type}
                    </span>
                    <span className="font-semibold text-slate-600">
                      Sem {u.semester_id} {u.subject_code ? `· ${u.subject_code}` : ''}
                    </span>
                    <span className="font-semibold text-amber-700">
                      ★ {Number(u.avg_rating || 0).toFixed(1)} ({u.rating_count || 0})
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900">{u.title}</h3>
                  <p className="text-xs text-slate-600">
                    Student: <strong>{u.student_name}</strong> · Full NIAT ID:{' '}
                    <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono font-bold text-slate-900">
                      {u.niat_id}
                    </span>{' '}
                    (Public: <span className="font-mono">{u.niat_id_masked}</span>)
                  </p>
                  {u.description && <p className="text-xs text-slate-500">{u.description}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={resolveMediaUrl(u.file_url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <span>Open File</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>

                  {u.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateUploadStatus(u.id, 'approved')}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Approve</span>
                    </button>
                  )}

                  {u.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateUploadStatus(u.id, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeleteUpload(u.id)}
                    aria-label={`Delete ${u.title}`}
                    className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab: Subjects Manager */}
      {tab === 'subjects' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateSubject}
            className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5"
          >
            <h2 className="text-base font-bold text-slate-900">Add New Subject</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Semester</label>
                <select
                  value={subForm.semester_id}
                  onChange={(e) => setSubForm((f) => ({ ...f, semester_id: Number(e.target.value) }))}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs"
                >
                  {Array.from({ length: 8 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      Sem {i + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Subject Code</label>
                <input
                  type="text"
                  required
                  value={subForm.code}
                  onChange={(e) => setSubForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. CS305"
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-bold uppercase"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Subject Name</label>
              <input
                type="text"
                required
                value={subForm.name}
                onChange={(e) => setSubForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Computer Graphics & Visualization"
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Credits</label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={subForm.credits}
                  onChange={(e) => setSubForm((f) => ({ ...f, credits: Number(e.target.value) }))}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Exam Date (Optional)</label>
                <input
                  type="date"
                  value={subForm.exam_date}
                  onChange={(e) => setSubForm((f) => ({ ...f, exam_date: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              <span>Add Subject</span>
            </button>
          </form>

          <div className="space-y-3 lg:col-span-7">
            {visibleSubjects.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                      Sem {s.semester_id} · {s.code}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">{s.credits} Credits</span>
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-slate-900">{s.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteSubject(s.id)}
                  aria-label={`Delete ${s.name}`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 1: Questions & Star Priority */}
      {tab === 'questions' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateQuestion}
            className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5"
          >
            <h2 className="text-base font-bold text-slate-900">Add New Question</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Semester</label>
                <select
                  value={qForm.semester_id}
                  onChange={(e) => {
                    const sem = Number(e.target.value);
                    const firstSub = overview.subjects.find((s) => s.semester_id === sem);
                    setQForm((f) => ({ ...f, semester_id: sem, subject_id: firstSub?.id || '', paper_id: '' }));
                  }}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs"
                >
                  {Array.from({ length: 8 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      Sem {i + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Subject</label>
                <select
                  required
                  value={qForm.subject_id}
                  onChange={(e) => setQForm((f) => ({ ...f, subject_id: e.target.value, paper_id: '' }))}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs"
                >
                  {qSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Link to Question Paper (Optional)
              </label>
              <select
                value={qForm.paper_id}
                onChange={(e) => setQForm((f) => ({ ...f, paper_id: e.target.value }))}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs"
              >
                <option value="">Standalone Star / Practice Question</option>
                {qPapers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Q. No</label>
                <input
                  type="text"
                  required
                  value={qForm.question_number}
                  onChange={(e) => setQForm((f) => ({ ...f, question_number: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Marks</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={qForm.marks}
                  onChange={(e) => setQForm((f) => ({ ...f, marks: Number(e.target.value) }))}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Difficulty</label>
                <select
                  value={qForm.difficulty}
                  onChange={(e) => setQForm((f) => ({ ...f, difficulty: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Question Text</label>
              <textarea
                rows={3}
                required
                value={qForm.question_text}
                onChange={(e) => setQForm((f) => ({ ...f, question_text: e.target.value }))}
                placeholder="Enter full exam question..."
                className="w-full rounded-xl border border-slate-200 p-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Topic Tag</label>
                <input
                  type="text"
                  value={qForm.topic_tag}
                  onChange={(e) => setQForm((f) => ({ ...f, topic_tag: e.target.value }))}
                  placeholder="e.g. AVL Trees"
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Frequency Badge</label>
                <input
                  type="text"
                  value={qForm.frequency_label}
                  onChange={(e) => setQForm((f) => ({ ...f, frequency_label: e.target.value }))}
                  placeholder="e.g. Asked 5x"
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Answer Hint (Optional)</label>
              <input
                type="text"
                value={qForm.answer_hint}
                onChange={(e) => setQForm((f) => ({ ...f, answer_hint: e.target.value }))}
                placeholder="Key formula or approach hint"
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
              <input
                type="checkbox"
                checked={qForm.is_starred}
                onChange={(e) => setQForm((f) => ({ ...f, is_starred: e.target.checked }))}
                className="h-4 w-4 accent-amber-500"
              />
              <span>Mark as Star / Must-Solve Question</span>
            </label>

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              <span>Add Question</span>
            </button>
          </form>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-7">
            <div className="mb-4 flex items-center justify-between gap-3">
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search question text or topic..."
                className="h-10 w-full max-w-md rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm"
              />
              <span className="text-xs font-semibold text-slate-500">{questions.length} questions</span>
            </div>

            <div className="space-y-3">
              {questions.map((q) => (
                <div
                  key={q.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-md bg-slate-900 px-2 py-0.5 font-bold text-white">
                        {q.subject_code} · {q.question_number}
                      </span>
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                        {q.topic_tag}
                      </span>
                      <span className="font-semibold text-slate-500">{q.marks}M</span>
                    </div>
                    <p className="mt-1.5 text-sm text-slate-800">{q.question_text}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <input
                      type="text"
                      defaultValue={q.frequency_label || ''}
                      placeholder="e.g. Asked 5x"
                      onBlur={(e) => {
                        if (e.target.value !== (q.frequency_label || '')) {
                          handleUpdateFreqLabel(q, e.target.value);
                        }
                      }}
                      className="h-9 w-24 rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleToggleStar(q)}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition ${
                        q.is_starred
                          ? 'bg-amber-500 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-amber-50'
                      }`}
                    >
                      <Star className={`h-3.5 w-3.5 ${q.is_starred ? 'fill-white' : ''}`} />
                      <span>{q.is_starred ? 'Starred' : 'Star'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteQuestion(q.id)}
                      aria-label="Delete question"
                      className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Study Materials & LMR */}
      {tab === 'materials' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateMaterial}
            className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5"
          >
            <h2 className="text-base font-bold text-slate-900">Add Study Material / LMR</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Semester</label>
                <select
                  value={matForm.semester_id}
                  onChange={(e) => {
                    const sem = Number(e.target.value);
                    const firstSub = overview.subjects.find((s) => s.semester_id === sem);
                    setMatForm((f) => ({ ...f, semester_id: sem, subject_id: firstSub?.id || '' }));
                  }}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs"
                >
                  {Array.from({ length: 8 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      Sem {i + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Category</label>
                <select
                  value={matForm.category}
                  onChange={(e) => setMatForm((f) => ({ ...f, category: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs"
                >
                  <option value="LMR">LMR (Last-Minute Revision)</option>
                  <option value="Formula Sheet">Formula Sheet (LMR)</option>
                  <option value="Topper Notes">Topper Notes</option>
                  <option value="Lecture Slides">Lecture Slides</option>
                  <option value="Lab Manual">Lab Manual</option>
                  <option value="Question Bank">Question Bank</option>
                  <option value="Only Question">Only Question</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Subject</label>
              <select
                required
                value={matForm.subject_id}
                onChange={(e) => setMatForm((f) => ({ ...f, subject_id: e.target.value }))}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs"
              >
                {matSubjects.length === 0 ? (
                  <option value="">No subjects in Sem {matForm.semester_id} — add one in Subjects tab</option>
                ) : (
                  matSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Title</label>
              <input
                type="text"
                required
                value={matForm.title}
                onChange={(e) => setMatForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Important Questions / Rapid Formula Sheet"
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-600">
                  Markdown Content (Optional Cheat Sheet / Notes)
                </label>
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => applyNoteFormat('normal')}
                    title="Normal plain text (removes bold)"
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-white hover:shadow-2xs"
                  >
                    <Type className="h-3 w-3" />
                    <span>Normal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => applyNoteFormat('bold')}
                    title="Make selected text Bold"
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold text-slate-900 hover:bg-white hover:shadow-2xs"
                  >
                    <Bold className="h-3 w-3" />
                    <span>Bold</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMatNotePreview((p) => !p)}
                    aria-pressed={matNotePreview}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      matNotePreview ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    <Eye className="h-3 w-3" />
                    <span>Preview</span>
                  </button>
                </div>
              </div>
              {matNotePreview ? (
                <div className="min-h-[104px] w-full rounded-xl border border-slate-200 bg-slate-50 p-3">
                  {matForm.content_markdown.trim() ? (
                    <MarkdownRenderer content={matForm.content_markdown} />
                  ) : (
                    <p className="text-xs text-slate-400">Nothing typed yet.</p>
                  )}
                </div>
              ) : (
                <textarea
                  ref={matContentRef}
                  rows={4}
                  value={matForm.content_markdown}
                  onChange={(e) => setMatForm((f) => ({ ...f, content_markdown: e.target.value }))}
                  placeholder="Write normal text or select words and click Bold (**bold**)..."
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs font-mono"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Upload PDF / Photo / Document (Optional)
              </label>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.ppt,.pptx,.txt"
                onChange={(e) => setMatFile(e.target.files?.[0] || null)}
                className="block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-indigo-700"
              />
              {matFile && (
                <p className="mt-1 text-[11px] font-medium text-indigo-700">
                  Selected: {matFile.name} ({formatBytes(matFile.size)})
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">External PDF URL (Optional)</label>
              <input
                type="url"
                value={matForm.file_url}
                onChange={(e) => setMatForm((f) => ({ ...f, file_url: e.target.value }))}
                placeholder="https://..."
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={matUploading}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>{matUploading ? 'Uploading & Publishing...' : 'Publish Material'}</span>
            </button>
          </form>

          <div className="space-y-3 lg:col-span-7">
            {materials.map((m) => (
              <div
                key={m.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div>
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                    {m.subject_code} · {m.category}
                  </span>
                  <h3 className="mt-1.5 text-sm font-bold text-slate-900">{m.title}</h3>
                  {m.description ? <p className="mt-0.5 text-xs text-slate-500">{m.description}</p> : null}
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteMaterial(m.id)}
                  aria-label={`Delete ${m.title}`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Syllabus Units */}
      {tab === 'syllabus' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateSyllabus}
            className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5"
          >
            <h2 className="text-base font-bold text-slate-900">Add Syllabus Unit</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Semester</label>
                <select
                  value={sylForm.semester_id}
                  onChange={(e) => {
                    const sem = Number(e.target.value);
                    const firstSub = overview.subjects.find((s) => s.semester_id === sem);
                    setSylForm((f) => ({ ...f, semester_id: sem, subject_id: firstSub?.id || '' }));
                  }}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs"
                >
                  {Array.from({ length: 8 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      Sem {i + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Subject</label>
                <select
                  required
                  value={sylForm.subject_id}
                  onChange={(e) => setSylForm((f) => ({ ...f, subject_id: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs"
                >
                  {sylSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Unit Number</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={sylForm.unit_number}
                  onChange={(e) => setSylForm((f) => ({ ...f, unit_number: Number(e.target.value) }))}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Weightage (%)</label>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={sylForm.weightage_percent}
                  onChange={(e) => setSylForm((f) => ({ ...f, weightage_percent: Number(e.target.value) }))}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Unit Title</label>
              <input
                type="text"
                required
                value={sylForm.unit_title}
                onChange={(e) => setSylForm((f) => ({ ...f, unit_title: e.target.value }))}
                placeholder="e.g. Greedy & Divide-and-Conquer Paradigms"
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Topics (one per line)
              </label>
              <textarea
                rows={4}
                required
                value={sylForm.topicsText}
                onChange={(e) => setSylForm((f) => ({ ...f, topicsText: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 p-3 text-xs"
              />
            </div>

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              <span>Add Syllabus Unit</span>
            </button>
          </form>

          <div className="space-y-3 lg:col-span-7">
            {syllabusUnits.map((u) => (
              <div
                key={u.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div>
                  <span className="text-xs font-bold text-indigo-600">
                    {u.subject_code} · Unit {u.unit_number} ({u.weightage_percent}%)
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">{u.unit_title}</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {u.topics.map((t) => t.title).join(' • ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteSyllabus(u.id)}
                  aria-label={`Delete ${u.unit_title}`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Papers & Drafts */}
      {tab === 'papers' && (
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs">
          {papers.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      p.status === 'published'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {p.status}
                  </span>
                  <span className="text-xs font-bold text-slate-600">
                    Sem {p.semester_id} · {p.subject_code} · {p.year} · {p.exam_type}
                  </span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-slate-900">{p.title}</h3>
                <p className="text-xs text-slate-500">{p.question_count} questions</p>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  to={`/paper/${p.id}`}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <span>Preview</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => handleTogglePaperStatus(p)}
                  className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  {p.status === 'published' ? 'Move to Draft' : 'Publish'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePaper(p.id)}
                  aria-label={`Delete ${p.title}`}
                  className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
