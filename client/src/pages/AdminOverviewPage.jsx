import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  FileText,
  FolderKanban,
  HelpCircle,
  ListChecks,
  ScanText,
  UserCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import ExamCountdownEditor from '../components/ExamCountdownEditor.jsx';

export default function AdminOverviewPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/api/admin/overview')
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading admin metrics...</div>;
  }

  const cards = [
    { label: 'Published PYQs', value: data.stats.publishedPapers, sub: `${data.stats.draftPapers} drafts`, icon: FileText, color: 'text-indigo-600 bg-indigo-50' },
    { label: 'Pending Student Uploads', value: data.stats.pendingUploads ?? 0, sub: `${data.stats.approvedUploads ?? 0} approved`, icon: ListChecks, color: 'text-amber-600 bg-amber-50' },
    { label: 'Digitized Questions', value: data.stats.totalQuestions, sub: `${data.stats.starredQuestions} starred`, icon: HelpCircle, color: 'text-violet-600 bg-violet-50' },
    { label: 'Study Materials & LMR', value: data.stats.totalMaterials, sub: `${data.stats.totalStudents} students`, icon: BookOpen, color: 'text-emerald-600 bg-emerald-50' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Admin Dashboard</h1>
          <p className="text-sm text-slate-500">
            OCR Engine:{' '}
            <span className="font-semibold text-slate-800">
              {data.geminiConfigured ? 'Gemini Vision API + Tesseract.js Fallback' : 'Offline Tesseract.js (GEMINI_API_KEY not set)'}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            to="/admin/ocr-upload"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <ScanText className="h-4 w-4" />
            <span>Digitize Paper (OCR)</span>
          </Link>
          <Link
            to="/admin/manage"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FolderKanban className="h-4 w-4" />
            <span>Manage Resources</span>
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">{c.label}</span>
                <span className={`rounded-xl p-2 ${c.color}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-3xl font-extrabold text-slate-900">{c.value}</p>
              <p className="mt-1 text-xs text-slate-500">{c.sub}</p>
            </div>
          );
        })}
      </div>

      {data.stats.pendingAdmins > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-amber-900">
            <UserCheck className="h-5 w-5 text-amber-600" />
            <span>
              {data.stats.pendingAdmins} new admin account request{data.stats.pendingAdmins > 1 ? 's' : ''} awaiting your approval.
            </span>
          </div>
          <Link
            to="/admin/manage?tab=admins"
            className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700"
          >
            Review Admin Requests &rarr;
          </Link>
        </div>
      )}

      <ExamCountdownEditor />

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Recently Digitized Papers</h2>
          <Link to="/admin/manage" className="text-xs font-semibold text-indigo-600 hover:underline">
            Manage all →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th scope="col" className="py-2.5 pr-4">Title</th>
                <th scope="col" className="py-2.5 pr-4">Subject</th>
                <th scope="col" className="py-2.5 pr-4">Type / Year</th>
                <th scope="col" className="py-2.5 pr-4">Questions</th>
                <th scope="col" className="py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.recentPapers.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 pr-4 font-semibold text-slate-900">{p.title}</td>
                  <td className="py-3 pr-4 text-xs text-slate-600">{p.subject_code} · Sem {p.semester_id}</td>
                  <td className="py-3 pr-4 text-xs text-slate-600">{p.exam_type} · {p.year}</td>
                  <td className="py-3 pr-4 text-xs font-semibold text-slate-700">{p.question_count}</td>
                  <td className="py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        p.status === 'published'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
