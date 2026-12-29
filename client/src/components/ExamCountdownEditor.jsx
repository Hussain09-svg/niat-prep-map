import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Save } from 'lucide-react';
import { apiRequest } from '../lib/api.js';

export default function ExamCountdownEditor() {
  const [countdowns, setCountdowns] = useState([]);
  const [selectedSem, setSelectedSem] = useState(3);
  const [examTitle, setExamTitle] = useState('');
  const [examDate, setExamDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  async function loadCountdowns(preserveSem = selectedSem) {
    try {
      const res = await apiRequest('/api/admin/countdowns');
      const list = res.countdowns || [];
      setCountdowns(list);
      const current = list.find((c) => c.semester_id === Number(preserveSem)) || list[0];
      if (current) {
        setSelectedSem(current.semester_id);
        setExamTitle(current.exam_title);
        setExamDate(current.exam_date);
      }
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  useEffect(() => {
    loadCountdowns(3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSelectSemester(semId) {
    const nextSem = Number(semId);
    setSelectedSem(nextSem);
    setStatusMsg('');
    setErrorMsg('');
    const found = countdowns.find((c) => c.semester_id === nextSem);
    if (found) {
      setExamTitle(found.exam_title);
      setExamDate(found.exam_date);
    }
  }

  const previewDaysLeft = useMemo(() => {
    if (!examDate) return 0;
    const target = new Date(`${examDate}T00:00:00`);
    return Math.max(0, Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
  }, [examDate]);

  async function handleSave(applyToAll = false) {
    setSaving(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      await apiRequest(`/api/admin/countdowns/${selectedSem}`, {
        method: 'PUT',
        body: {
          exam_title: examTitle.trim(),
          exam_date: examDate,
          applyToAll,
        },
      });
      await loadCountdowns(selectedSem);
      setStatusMsg(
        applyToAll
          ? 'Updated Exam Countdown across all semesters (Sem 1–8)!'
          : `Updated Exam Countdown for Sem ${selectedSem}!`
      );
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="admin-countdown-heading"
      className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <CalendarClock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="admin-countdown-heading" className="text-base font-bold text-slate-900">
              Edit Exam Countdown
            </h2>
            <p className="text-xs text-slate-500">
              Customize the exam title and target date shown on the Student Dashboard.
            </p>
          </div>
        </div>

        <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-extrabold text-indigo-700">
          Preview: {previewDaysLeft} Days Left
        </span>
      </div>

      {errorMsg && (
        <div role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div role="status" className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSave(false);
        }}
        className="grid gap-3 sm:grid-cols-12 sm:items-end"
      >
        <div className="sm:col-span-3">
          <label htmlFor="countdown-sem" className="mb-1 block text-xs font-semibold text-slate-600">
            Semester
          </label>
          <select
            id="countdown-sem"
            value={selectedSem}
            onChange={(e) => handleSelectSemester(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800"
          >
            {Array.from({ length: 8 }, (_, idx) => (
              <option key={idx + 1} value={idx + 1}>
                Sem {idx + 1}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-5">
          <label htmlFor="countdown-title" className="mb-1 block text-xs font-semibold text-slate-600">
            Exam / Next Paper Title
          </label>
          <input
            id="countdown-title"
            type="text"
            required
            value={examTitle}
            onChange={(e) => setExamTitle(e.target.value)}
            placeholder="e.g. End-Semester Examinations (CS301)"
            className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-900"
          />
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="countdown-date" className="mb-1 block text-xs font-semibold text-slate-600">
            Target Exam Date
          </label>
          <input
            id="countdown-date"
            type="date"
            required
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-900"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:col-span-12 sm:justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
          >
            <span>Apply to All Semesters</span>
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : `Save Sem ${selectedSem} Countdown`}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
