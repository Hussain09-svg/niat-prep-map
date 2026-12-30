import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileUp, Sparkles, UploadCloud, X } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { compressImageForUpload, formatBytes, uploadFileWithPresign } from '../lib/imageCompress.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function UploadResourceModal({ dialogRef, onSuccess }) {
  const { user, selectedSemester } = useAuth();

  const [studentName, setStudentName] = useState(user?.name || '');
  const [niatId, setNiatId] = useState('');
  const [semesterId, setSemesterId] = useState(selectedSemester || 3);
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const [compressionInfo, setCompressionInfo] = useState(null);
  const [compressing, setCompressing] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const fileInputRef = useRef(null);

  useEffect(() => {
    if (user?.name && !studentName) setStudentName(user.name);
  }, [user?.name, studentName]);

  useEffect(() => {
    setSemesterId(selectedSemester || 3);
  }, [selectedSemester]);

  useEffect(() => {
    apiRequest(`/api/student/bootstrap?semester=${semesterId}`)
      .then((data) => {
        const list = data.subjects || [];
        setSubjects(list);
        setSubjectId(list[0]?.id ? String(list[0].id) : '');
      })
      .catch(() => {});
  }, [semesterId]);

  async function handleChooseFile(rawFile) {
    if (!rawFile) return;
    setErrorMsg('');
    setCompressionInfo(null);

    if (rawFile.type?.startsWith('image/')) {
      setCompressing(true);
      try {
        const compressed = await compressImageForUpload(rawFile, {
          maxDimension: 1800,
          targetBytes: 400 * 1024,
        });
        setFile(compressed.file);
        setCompressionInfo(compressed);
      } catch {
        setFile(rawFile);
      } finally {
        setCompressing(false);
      }
    } else {
      setFile(rawFile);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanId = niatId.trim().toUpperCase();
    if (!/^N[A-Z0-9]{4,18}$/i.test(cleanId)) {
      setErrorMsg('NIAT ID must start with "N" followed by at least 4 letters or numbers (e.g. N23CS0412).');
      return;
    }
    if (!file) {
      setErrorMsg('Please attach a PDF, photo, or study file to upload.');
      return;
    }

    setSubmitting(true);
    try {
      // 1. Try Cloudflare R2 presigned direct upload first (returns mode:'local' if R2 env vars aren't set)
      const presignResult = await uploadFileWithPresign(file, {
        semesterId,
        folder: 'community',
      });

      let res;
      if (presignResult.mode === 'r2' && presignResult.publicUrl) {
        res = await apiRequest('/api/student/uploads', {
          method: 'POST',
          body: {
            student_name: studentName.trim(),
            niat_id: cleanId,
            semester_id: Number(semesterId),
            subject_id: subjectId ? Number(subjectId) : null,
            title: title.trim(),
            description: description.trim(),
            file_url: presignResult.publicUrl,
            original_filename: file.name,
            content_type: file.type,
          },
        });
      } else {
        const fd = new FormData();
        fd.append('student_name', studentName.trim());
        fd.append('niat_id', cleanId);
        fd.append('semester_id', String(semesterId));
        if (subjectId) fd.append('subject_id', subjectId);
        fd.append('title', title.trim());
        fd.append('description', description.trim());
        fd.append('file', file);

        res = await apiRequest('/api/student/uploads', {
          method: 'POST',
          body: fd,
        });
      }

      setSuccessMsg(res.message || 'Uploaded! Waiting for Admin approval before appearing to all students.');
      setTitle('');
      setDescription('');
      setFile(null);
      setCompressionInfo(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onSuccess?.(res.upload);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="upload-modal-title"
      className="m-auto w-[min(95vw,38rem)] rounded-3xl border border-slate-200 bg-white p-0 shadow-2xl"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <FileUp className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 id="upload-modal-title" className="text-base font-extrabold text-slate-900">
                Upload Notes, PDF, or Paper Photo
              </h1>
              <p className="text-xs text-slate-500">
                Photos are auto-compressed (&le; 400 KB) before upload. Approved files show to all students.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close upload dialog"
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {errorMsg && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="upload-student-name" className="mb-1 block text-xs font-semibold text-slate-700">
                Student Name <span aria-hidden="true">*</span>
              </label>
              <input
                id="upload-student-name"
                type="text"
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="upload-niat-id" className="mb-1 block text-xs font-semibold text-slate-700">
                NIAT ID (starts with N) <span aria-hidden="true">*</span>
              </label>
              <input
                id="upload-niat-id"
                type="text"
                required
                value={niatId}
                onChange={(e) => setNiatId(e.target.value.toUpperCase())}
                placeholder="e.g. N23CS0412"
                aria-describedby="niat-id-hint"
                className="min-h-11 w-full rounded-xl border border-slate-300 px-3 font-mono text-sm text-slate-900 uppercase"
              />
              <span id="niat-id-hint" className="mt-1 block text-[11px] text-slate-500">
                Displayed publicly as <strong className="font-mono text-indigo-700">N**********</strong>
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="upload-sem" className="mb-1 block text-xs font-semibold text-slate-700">
                Semester
              </label>
              <select
                id="upload-sem"
                value={semesterId}
                onChange={(e) => setSemesterId(Number(e.target.value))}
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              >
                {Array.from({ length: 8 }, (_, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    Sem {idx + 1}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="upload-subject" className="mb-1 block text-xs font-semibold text-slate-700">
                Subject
              </label>
              <select
                id="upload-subject"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              >
                <option value="">General / Other</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="upload-title" className="mb-1 block text-xs font-semibold text-slate-700">
              Document / Photo Title <span aria-hidden="true">*</span>
            </label>
            <input
              id="upload-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Unit 3 Handwritten Notes or End-Sem 2025 Photo"
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="upload-desc" className="mb-1 block text-xs font-semibold text-slate-700">
              Notes / Description (optional)
            </label>
            <input
              id="upload-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What topics or exam paper does this cover?"
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
            />
          </div>

          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-700">
              Attach File (PDF, Photo JPG/PNG/WEBP, or Other) <span aria-hidden="true">*</span>
            </span>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) handleChooseFile(dropped);
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition ${
                dragActive ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 bg-slate-50'
              }`}
            >
              <UploadCloud className="mb-1.5 h-7 w-7 text-indigo-600" />
              <p className="text-xs font-semibold text-slate-800">
                {compressing
                  ? 'Compressing image to <= 400 KB...'
                  : file
                    ? `Ready: ${file.name} (${formatBytes(file.size)})`
                    : 'Drag & drop PDF, Photo, or any study file'}
              </p>
              {compressionInfo?.wasCompressed && (
                <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  <Sparkles className="h-3 w-3" />
                  <span>
                    Compressed {formatBytes(compressionInfo.originalBytes)} &rarr;{' '}
                    {formatBytes(compressionInfo.compressedBytes)} ({compressionInfo.savedPercent}% saved)
                  </span>
                </p>
              )}
              <p className="mt-1 text-[11px] text-slate-500">
                Images auto-compressed to &le; 400 KB · Max 12 MB for PDFs/docs
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.ppt,.pptx,.txt,.zip,image/*,application/pdf"
                className="hidden"
                onChange={(e) => handleChooseFile(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-2.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-bold text-indigo-700 ring-1 ring-slate-300 hover:bg-indigo-50"
              >
                {file ? 'Change File' : 'Browse File'}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting || compressing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              <UploadCloud className="h-4 w-4" />
              <span>{submitting ? 'Uploading...' : 'Submit for Admin Approval'}</span>
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
