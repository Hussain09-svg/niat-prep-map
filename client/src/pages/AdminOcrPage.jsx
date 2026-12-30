import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  CheckCircle2,
  Crop,
  FileImage,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  ScanText,
  Send,
  Sparkles,
  Star,
  Trash2,
  UploadCloud,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { compressImageForUpload, formatBytes, uploadFileWithPresign } from '../lib/imageCompress.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export default function AdminOcrPage() {
  const navigate = useNavigate();

  // Catalog metadata
  const [overview, setOverview] = useState({ semesters: [], subjects: [], geminiConfigured: false });
  const [semesterId, setSemesterId] = useState(3);
  const [subjectId, setSubjectId] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [year, setYear] = useState(2025);
  const [examType, setExamType] = useState('End-Sem');
  const [paperTitle, setPaperTitle] = useState('');
  const [totalMarks, setTotalMarks] = useState(70);

  // Uploaded file / PDF page preview
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [uploadedServerImageUrl, setUploadedServerImageUrl] = useState('');
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pdfPageNum, setPdfPageNum] = useState(1);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);
  const [dragActive, setDragActive] = useState(false);

  // Image transform & crop controls
  const [zoom, setZoom] = useState(1);
  const [cropMode, setCropMode] = useState(false);
  const [cropRect, setCropRect] = useState(null); // { x, y, w, h } in % of image box
  const [cropDragStart, setCropDragStart] = useState(null);
  const [showRawText, setShowRawText] = useState(false);
  const previewImgRef = useRef(null);

  // OCR state & extracted questions
  const [preferredEngine, setPreferredEngine] = useState('auto');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrMeta, setOcrMeta] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const fileInputRef = useRef(null);

  useEffect(() => {
    apiRequest('/api/admin/overview')
      .then((data) => {
        setOverview(data);
        const sem3Subs = (data.subjects || []).filter((s) => s.semester_id === 3);
        if (sem3Subs[0]) {
          setSubjectId(sem3Subs[0].id);
          setCourseCode(sem3Subs[0].code);
          setPaperTitle(`${sem3Subs[0].code} ${sem3Subs[0].name} — ${examType} ${year}`);
        } else if (data.subjects?.[0]) {
          setSemesterId(data.subjects[0].semester_id);
          setSubjectId(data.subjects[0].id);
          setCourseCode(data.subjects[0].code);
          setPaperTitle(`${data.subjects[0].code} ${data.subjects[0].name} — ${examType} ${year}`);
        }
      })
      .catch(console.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredSubjects = overview.subjects.filter((s) => s.semester_id === Number(semesterId));

  function handleSemesterChange(nextSem) {
    setSemesterId(nextSem);
    const first = overview.subjects.find((s) => s.semester_id === nextSem);
    if (first) {
      setSubjectId(first.id);
      setCourseCode(first.code);
      setPaperTitle(`${first.code} ${first.name} — ${examType} ${year}`);
    } else {
      setSubjectId('');
      setCourseCode('');
      setPaperTitle('');
    }
  }

  function handleSubjectChange(nextSubId) {
    setSubjectId(nextSubId);
    const sub = overview.subjects.find((s) => String(s.id) === String(nextSubId));
    if (sub) {
      setCourseCode(sub.code);
      setPaperTitle(`${sub.code} ${sub.name} — ${examType} ${year}`);
    }
  }

  async function renderPdfPageToDataUrl(doc, pageNo) {
    const page = await doc.getPage(pageNo);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL('image/png');
  }

  async function handleFileSelected(file) {
    if (!file) return;
    setErrorMsg('');
    setSuccessMsg('');
    setCropRect(null);
    setCropMode(false);
    setZoom(1);

    try {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const buffer = await file.arrayBuffer();
        const doc = await pdfjsLib.getDocument({ data: buffer }).promise;
        setPdfDoc(doc);
        setPdfTotalPages(doc.numPages);
        setPdfPageNum(1);
        const dataUrl = await renderPdfPageToDataUrl(doc, 1);
        setPreviewDataUrl(dataUrl);
        await runOcrFromDataUrl(dataUrl, 'paper-page-1.png');
      } else {
        setPdfDoc(null);
        setPdfTotalPages(0);
        const compressed = await compressImageForUpload(file, {
          maxDimension: 1800,
          targetBytes: 400 * 1024,
        });
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result);
          setPreviewDataUrl(dataUrl);
          if (compressed.wasCompressed) {
            setSuccessMsg(
              `Compressed photo ${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)} (${compressed.savedPercent}% saved). Running OCR...`
            );
          }
          await runOcrFromDataUrl(dataUrl, compressed.file.name);
        };
        reader.readAsDataURL(compressed.file);
      }
    } catch (err) {
      setErrorMsg(`Failed to load file: ${err.message}`);
    }
  }

  async function handleSwitchPdfPage(nextPage) {
    if (!pdfDoc || nextPage < 1 || nextPage > pdfTotalPages) return;
    setPdfPageNum(nextPage);
    const dataUrl = await renderPdfPageToDataUrl(pdfDoc, nextPage);
    setPreviewDataUrl(dataUrl);
    await runOcrFromDataUrl(dataUrl, `paper-page-${nextPage}.png`);
  }

  /**
   * Rotates previewDataUrl by deltaDeg (-90 or +90) directly on a canvas so crop and OCR always match WYSIWYG.
   */
  function handleRotateImage(deltaDeg) {
    if (!previewDataUrl) return;
    const img = new Image();
    img.onload = () => {
      const rad = (deltaDeg * Math.PI) / 180;
      const sin = Math.abs(Math.sin(rad));
      const cos = Math.abs(Math.cos(rad));
      const w = Math.round(img.width * cos + img.height * sin);
      const h = Math.round(img.width * sin + img.height * cos);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2);
      ctx.rotate(rad);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      setPreviewDataUrl(canvas.toDataURL('image/png'));
      setCropRect(null);
    };
    img.src = previewDataUrl;
  }

  /**
   * Produces a PNG blob from the current previewDataUrl and optional cropRect.
   */
  async function buildProcessedImageBlob(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        if (cropRect && cropRect.w > 2 && cropRect.h > 2) {
          const sx = Math.round((cropRect.x / 100) * img.width);
          const sy = Math.round((cropRect.y / 100) * img.height);
          const sw = Math.max(20, Math.round((cropRect.w / 100) * img.width));
          const sh = Math.max(20, Math.round((cropRect.h / 100) * img.height));
          canvas.width = sw;
          canvas.height = sh;
          canvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        } else {
          canvas.width = img.width;
          canvas.height = img.height;
          canvas.getContext('2d').drawImage(img, 0, 0);
        }

        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Could not encode canvas image'));
          },
          'image/webp',
          0.82
        );
      };
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = dataUrl;
    });
  }

  async function runOcrFromDataUrl(sourceDataUrl, filename = 'scan.webp') {
    const targetUrl = sourceDataUrl || previewDataUrl;
    if (!targetUrl) return;
    setOcrLoading(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const rawBlob = await buildProcessedImageBlob(targetUrl);
      const rawFile = new File([rawBlob], filename.replace(/\.[^.]+$/, '.webp'), {
        type: rawBlob.type || 'image/webp',
      });
      const compressed = await compressImageForUpload(rawFile, {
        maxDimension: 1800,
        targetBytes: 400 * 1024,
      });

      // Upload scan directly to Cloudflare R2 if configured
      let r2ImageUrl = '';
      try {
        const presignRes = await uploadFileWithPresign(compressed.file, {
          semesterId,
          folder: 'ocr-scans',
        });
        if (presignRes.mode === 'r2' && presignRes.publicUrl) {
          r2ImageUrl = presignRes.publicUrl;
        }
      } catch {
        // Fallback to server local upload if presign fails
      }

      const subObj = overview.subjects.find((s) => String(s.id) === String(subjectId));
      const formData = new FormData();
      formData.append('file', compressed.file, compressed.file.name);
      formData.append('semester', String(semesterId));
      formData.append('subjectName', subObj?.name || 'Computer Science');
      formData.append('courseCode', courseCode);
      formData.append('year', String(year));
      formData.append('examType', examType);
      formData.append('preferredEngine', preferredEngine);
      if (r2ImageUrl) formData.append('r2ImageUrl', r2ImageUrl);

      const res = await apiRequest('/api/admin/ocr', {
        method: 'POST',
        body: formData,
      });

      setUploadedServerImageUrl(res.imageUrl || '');
      setOcrMeta({
        engine: res.engine,
        model: res.model,
        fallbackReason: res.fallbackReason,
        rawText: res.rawText,
      });
      setQuestions(res.questions || []);
      if ((res.questions || []).length === 0) {
        setErrorMsg(
          `OCR (${res.engine}) completed but found 0 questions. Try switching OCR Engine to Tesseract.js or zooming/cropping closer to the questions.`
        );
      } else {
        setSuccessMsg(`Extracted ${res.questions.length} structured questions via ${res.engine}.`);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setOcrLoading(false);
    }
  }

  /**
   * Generates a clean synthetic university question paper PNG on a canvas for instant OCR testing.
   */
  async function handleGenerateSampleScan() {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 1100;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 26px Arial';
    ctx.fillText('NIAT — END SEMESTER EXAMINATION 2025', 80, 75);
    ctx.font = 'bold 20px Arial';
    ctx.fillText(`${courseCode} : Data Structures & Algorithms (Max Marks: 70)`, 80, 115);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(80, 135);
    ctx.lineTo(880, 135);
    ctx.stroke();

    const lines = [
      'Q1. Explain AVL Tree rotations (LL, RR, LR, RL) and insert keys',
      '45, 20, 60, 12, 30, 50 into an empty AVL Tree showing balance factors. [8 Marks]',
      '',
      'Q2. Apply Dijkstra shortest path algorithm on a weighted directed graph',
      'and explain why it fails for negative edge weights. [10 Marks]',
      '',
      'Q3. Solve the 0/1 Knapsack problem using Dynamic Programming for',
      'weights W = [2, 3, 4] and values V = [3, 4, 5], capacity C = 5. [10 Marks]',
      '',
      'Q4. Compare Open Addressing collision resolution techniques:',
      'Linear Probing, Quadratic Probing, and Double Hashing. [7 Marks]',
    ];

    ctx.font = '21px Arial';
    let y = 200;
    for (const line of lines) {
      ctx.fillText(line, 80, y);
      y += 46;
    }

    const dataUrl = canvas.toDataURL('image/png');
    setPreviewDataUrl(dataUrl);
    setZoom(1);
    setCropRect(null);
    await runOcrFromDataUrl(dataUrl, 'sample-exam-scan.png');
  }

  function addManualQuestion() {
    setQuestions((prev) => [
      ...prev,
      {
        question_number: `Q${prev.length + 1}`,
        question_text: '',
        sub_parts: [],
        marks: 5,
        difficulty: 'Medium',
        topic_tag: 'Core Concept',
        is_starred: false,
        frequency_label: '',
        answer_hint: '',
      },
    ]);
  }

  function updateQuestion(idx, patch) {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  }

  function removeQuestion(idx) {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSavePaper(status) {
    if (!subjectId || !paperTitle.trim()) {
      setErrorMsg('Please select a Subject and enter a Paper Title.');
      return;
    }
    if (questions.length === 0) {
      setErrorMsg('Add or extract at least one question before saving.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await apiRequest('/api/admin/papers', {
        method: 'POST',
        body: {
          semester_id: Number(semesterId),
          subject_id: Number(subjectId),
          title: paperTitle.trim(),
          year: Number(year),
          exam_type: examType,
          total_marks: Number(totalMarks) || 70,
          source_image_url: uploadedServerImageUrl || null,
          status,
          questions,
        },
      });
      setSuccessMsg(
        status === 'published'
          ? `Published "${res.paper.title}" to the Student Portal!`
          : `Saved draft "${res.paper.title}".`
      );
      if (status === 'published') {
        setTimeout(() => navigate(`/paper/${res.paper.id}`), 1100);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  // Interactive crop box mouse handlers
  function getRelativePercent(e) {
    const rect = previewImgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    return { x, y };
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Question Paper Photo-to-Text (OCR) Digitizer
          </h1>
          <p className="text-sm text-slate-500">
            Upload scanned exam photos or PDFs, inspect side-by-side, edit extracted questions, and publish to students.
          </p>
        </div>
        <button
          type="button"
          onClick={handleGenerateSampleScan}
          disabled={ocrLoading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
        >
          <Sparkles className="h-4 w-4" />
          <span>Load Sample Exam Scan &amp; Run OCR</span>
        </button>
      </div>

      {/* Metadata Header */}
      <section aria-label="Paper metadata" className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label htmlFor="ocr-sem" className="mb-1 block text-xs font-semibold text-slate-600">
              Semester
            </label>
            <select
              id="ocr-sem"
              value={semesterId}
              onChange={(e) => handleSemesterChange(Number(e.target.value))}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold"
            >
              {Array.from({ length: 8 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  Sem {i + 1}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="ocr-subject" className="mb-1 block text-xs font-semibold text-slate-600">
              Subject
            </label>
            <select
              id="ocr-subject"
              value={subjectId}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold"
            >
              {filteredSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ocr-code" className="mb-1 block text-xs font-semibold text-slate-600">
              Course Code
            </label>
            <input
              id="ocr-code"
              type="text"
              value={courseCode}
              onChange={(e) => setCourseCode(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-bold"
            />
          </div>

          <div>
            <label htmlFor="ocr-year" className="mb-1 block text-xs font-semibold text-slate-600">
              Year
            </label>
            <input
              id="ocr-year"
              type="number"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-bold"
            />
          </div>

          <div>
            <label htmlFor="ocr-type" className="mb-1 block text-xs font-semibold text-slate-600">
              Exam Type
            </label>
            <select
              id="ocr-type"
              value={examType}
              onChange={(e) => setExamType(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold"
            >
              <option value="End-Sem">End-Sem</option>
              <option value="Mid-Sem">Mid-Sem</option>
            </select>
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-7">
            <label htmlFor="ocr-title" className="mb-1 block text-xs font-semibold text-slate-600">
              Paper Title
            </label>
            <input
              id="ocr-title"
              type="text"
              value={paperTitle}
              onChange={(e) => setPaperTitle(e.target.value)}
              placeholder="e.g. CS301 Data Structures & Algorithms — End-Sem 2025"
              className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-medium"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="ocr-marks" className="mb-1 block text-xs font-semibold text-slate-600">
              Total Marks
            </label>
            <input
              id="ocr-marks"
              type="number"
              value={totalMarks}
              onChange={(e) => setTotalMarks(Number(e.target.value))}
              className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="ocr-engine" className="mb-1 block text-xs font-semibold text-slate-600">
              OCR Engine
            </label>
            <select
              id="ocr-engine"
              value={preferredEngine}
              onChange={(e) => setPreferredEngine(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold"
            >
              <option value="auto">
                {overview.geminiConfigured ? 'Auto (Gemini Vision + Fallback)' : 'Auto (Tesseract.js Offline)'}
              </option>
              <option value="tesseract">Tesseract.js (Offline Local)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Drag & Drop Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const file = e.dataTransfer.files?.[0];
          if (file) handleFileSelected(file);
        }}
        className={`flex flex-col items-center justify-center rounded-3xl border-2 border-dashed p-6 text-center transition ${
          dragActive ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 bg-white hover:border-indigo-300'
        }`}
      >
        <UploadCloud className="mb-2 h-8 w-8 text-indigo-600" />
        <p className="text-sm font-bold text-slate-900">
          Drag &amp; drop a physical exam paper scan (JPG, PNG, WEBP, or PDF)
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Automatically extracts questions, sub-parts, marks, and equations into editable cards.
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          className="hidden"
          onChange={(e) => handleFileSelected(e.target.files?.[0])}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <FileImage className="h-4 w-4" />
          <span>Choose Image or PDF File</span>
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Side-by-Side OCR Preview */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Scanned Image with Zoom, Rotate, and Crop */}
        <section className="flex flex-col rounded-3xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold text-slate-900">Original Scanned Paper</h2>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                title="Zoom out"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="px-1.5 text-xs font-semibold text-slate-600">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                title="Zoom in"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleRotateImage(-90)}
                title="Rotate left"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleRotateImage(90)}
                title="Rotate right"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <RotateCw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCropMode((m) => !m);
                  setCropRect(null);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold ${
                  cropMode
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Crop className="h-3.5 w-3.5" />
                <span>{cropMode ? 'Cropping...' : 'Crop'}</span>
              </button>
            </div>
          </div>

          {pdfTotalPages > 1 && (
            <div className="mb-2 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-1.5 text-xs">
              <span className="font-semibold text-slate-600">
                PDF Page {pdfPageNum} of {pdfTotalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={pdfPageNum <= 1}
                  onClick={() => handleSwitchPdfPage(pdfPageNum - 1)}
                  className="rounded bg-white px-2 py-0.5 font-semibold ring-1 ring-slate-200 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={pdfPageNum >= pdfTotalPages}
                  onClick={() => handleSwitchPdfPage(pdfPageNum + 1)}
                  className="rounded bg-white px-2 py-0.5 font-semibold ring-1 ring-slate-200 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          <div className="relative flex min-h-[420px] flex-1 items-center justify-center overflow-auto rounded-2xl border border-slate-200 bg-slate-100 p-4">
            {!previewDataUrl ? (
              <div className="text-center text-xs text-slate-500">
                <ScanText className="mx-auto mb-2 h-8 w-8 text-slate-400" />
                Upload a scan or click &ldquo;Load Sample Exam Scan&rdquo; above.
              </div>
            ) : (
              <div
                className="relative inline-block select-none"
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: 'center center',
                  transition: 'transform 150ms ease',
                }}
                onPointerDown={(e) => {
                  if (!cropMode) return;
                  const pt = getRelativePercent(e);
                  setCropDragStart(pt);
                  setCropRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
                }}
                onPointerMove={(e) => {
                  if (!cropMode || !cropDragStart) return;
                  const pt = getRelativePercent(e);
                  setCropRect({
                    x: Math.min(cropDragStart.x, pt.x),
                    y: Math.min(cropDragStart.y, pt.y),
                    w: Math.abs(pt.x - cropDragStart.x),
                    h: Math.abs(pt.y - cropDragStart.y),
                  });
                }}
                onPointerUp={() => setCropDragStart(null)}
              >
                <img
                  ref={previewImgRef}
                  src={previewDataUrl}
                  alt="Uploaded question paper scan"
                  draggable={false}
                  className="max-h-[520px] rounded-lg object-contain shadow-sm"
                />
                {cropMode && cropRect && cropRect.w > 1 && (
                  <div
                    className="pointer-events-none absolute border-2 border-indigo-600 bg-indigo-500/20"
                    style={{
                      left: `${cropRect.x}%`,
                      top: `${cropRect.y}%`,
                      width: `${cropRect.w}%`,
                      height: `${cropRect.h}%`,
                    }}
                  />
                )}
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-slate-500">
                {ocrMeta ? `Last run: ${ocrMeta.engine} (${ocrMeta.model})` : 'Ready for OCR'}
              </span>
              {ocrMeta?.rawText && (
                <button
                  type="button"
                  onClick={() => setShowRawText((s) => !s)}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline"
                >
                  {showRawText ? 'Hide Raw Text' : 'View Raw Text'}
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={!previewDataUrl || ocrLoading}
              onClick={() => runOcrFromDataUrl(previewDataUrl)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {ocrLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span>{ocrLoading ? 'Extracting...' : 'Re-run OCR Engine'}</span>
            </button>
          </div>
          {showRawText && ocrMeta?.rawText && (
            <pre className="mt-3 max-h-40 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] whitespace-pre-wrap text-slate-700">
              {ocrMeta.rawText}
            </pre>
          )}
        </section>

        {/* Right: Extracted Editable Question Cards */}
        <section className="flex flex-col rounded-3xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Extracted Question Cards ({questions.length})
              </h2>
              <p className="text-[11px] text-slate-500">Edit text, marks, topic tags, and Star priority.</p>
            </div>
            <button
              type="button"
              onClick={addManualQuestion}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Question Manually</span>
            </button>
          </div>

          <div className="max-h-[540px] flex-1 space-y-3 overflow-y-auto pr-1">
            {questions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
                {ocrLoading
                  ? 'Running OCR engine on scan...'
                  : 'No questions extracted yet. Upload a scan or click "Add Question Manually".'}
              </div>
            ) : (
              questions.map((q, idx) => (
                <div key={idx} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label="Question number"
                        value={q.question_number}
                        onChange={(e) => updateQuestion(idx, { question_number: e.target.value })}
                        className="h-8 w-16 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-indigo-700"
                      />
                      <input
                        type="number"
                        aria-label="Marks"
                        min={1}
                        max={30}
                        value={q.marks}
                        onChange={(e) => updateQuestion(idx, { marks: Number(e.target.value) })}
                        className="h-8 w-16 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold"
                      />
                      <span className="text-[11px] font-medium text-slate-500">Marks</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(q.is_starred)}
                        onClick={() => updateQuestion(idx, { is_starred: !q.is_starred })}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                          q.is_starred
                            ? 'bg-amber-500 text-white'
                            : 'border border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        <Star className={`h-3.5 w-3.5 ${q.is_starred ? 'fill-white' : ''}`} />
                        <span>{q.is_starred ? 'Starred' : 'Star'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => removeQuestion(idx)}
                        aria-label="Remove question"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={3}
                    aria-label="Question text"
                    value={q.question_text}
                    onChange={(e) => updateQuestion(idx, { question_text: e.target.value })}
                    placeholder="Enter or refine extracted question text..."
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs leading-relaxed text-slate-900"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      aria-label="Topic tag"
                      value={q.topic_tag}
                      onChange={(e) => updateQuestion(idx, { topic_tag: e.target.value })}
                      placeholder="Topic Tag (e.g. AVL Trees)"
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                    <select
                      aria-label="Difficulty"
                      value={q.difficulty}
                      onChange={(e) => updateQuestion(idx, { difficulty: e.target.value })}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    >
                      <option value="Easy">Easy</option>
                      <option value="Medium">Medium</option>
                      <option value="Hard">Hard</option>
                    </select>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={saving || questions.length === 0}
              onClick={() => handleSavePaper('draft')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Save className="h-4 w-4" />
              <span>Save Draft</span>
            </button>
            <button
              type="button"
              disabled={saving || questions.length === 0}
              onClick={() => handleSavePaper('published')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
              <span>Approve &amp; Publish to Student Portal</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
