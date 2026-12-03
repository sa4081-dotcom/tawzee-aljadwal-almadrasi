import { useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { Teacher } from '../types/school';
import {
  generateGeneralTeachersPdfBlob,
  generateSchoolPdfBlob,
  generateTeacherPdfBlob,
  getSavedActivitySlots,
  getSavedEducationDept,
  getSavedPrincipalName,
  getSavedSchoolName,
  setSavedEducationDept,
  setSavedPrincipalName,
  setSavedSchoolName,
} from '../services/pdfExport';

interface PdfExportModalProps {
  mode: 'teacher' | 'school' | 'general';
  teacher?: Teacher;
  activitySlotsOverride?: string[];
  onHeaderUpdated?: () => void;
  onClose: () => void;
}

export function PdfExportModal({
  mode,
  teacher,
  activitySlotsOverride,
  onHeaderUpdated,
  onClose,
}: PdfExportModalProps) {
  const { classes, subjects, teachers, currentEntries } = useSchool();
  const [schoolName, setSchoolName] = useState(getSavedSchoolName);
  const [educationDept, setEducationDept] = useState(getSavedEducationDept);
  const [principalName, setPrincipalName] = useState(getSavedPrincipalName);
  const [exportAll, setExportAll] = useState(true);
  const [selectedClassId, setSelectedClassId] = useState(
    classes[0]?.id ?? ''
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedBlob, setGeneratedBlob] = useState<Blob | null>(null);
  const [generatedFileName, setGeneratedFileName] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleGenerate = async () => {
    setIsGenerating(true);
    setFeedback(null);
    setSavedSchoolName(schoolName);
    if (mode === 'general') {
      setSavedEducationDept(educationDept);
      setSavedPrincipalName(principalName);
      onHeaderUpdated?.();
    }

    try {
      if (mode === 'general') {
        const blob = await generateGeneralTeachersPdfBlob({
          schoolName,
          educationDept,
          principalName,
          classes,
          subjects,
          teachers,
          entries: currentEntries,
          activitySlots: activitySlotsOverride ?? getSavedActivitySlots(),
        });
        setGeneratedBlob(blob);
        setGeneratedFileName('الجدول_العام_للمعلمين.pdf');
      } else if (mode === 'teacher' && teacher) {
        const blob = await generateTeacherPdfBlob({
          schoolName,
          teacher,
          entries: currentEntries,
          classes,
          subjects,
        });
        setGeneratedBlob(blob);
        setGeneratedFileName(`جدول_المعلم_${teacher.name}.pdf`);
      } else {
        const targetClasses = exportAll
          ? classes
          : classes.filter((c) => c.id === selectedClassId);
        const blob = await generateSchoolPdfBlob({
          schoolName,
          targetClasses,
          entries: currentEntries,
          subjects,
          teachers,
        });
        setGeneratedBlob(blob);
        setGeneratedFileName(
          targetClasses.length === 1
            ? `جدول_فصل_${targetClasses[0].name}.pdf`
            : 'الجدول_المدرسي_كامل.pdf'
        );
      }
    } catch {
      setFeedback('حدث خطأ أثناء تجهيز ملف PDF.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveToDevice = () => {
    if (!generatedBlob) return;
    const url = URL.createObjectURL(generatedBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = generatedFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setFeedback(`تم حفظ الملف: ${generatedFileName}`);
  };

  const handleShare = async () => {
    if (!generatedBlob) return;
    const file = new File([generatedBlob], generatedFileName, {
      type: 'application/pdf',
    });
    if (
      typeof navigator !== 'undefined' &&
      navigator.share &&
      navigator.canShare?.({ files: [file] })
    ) {
      try {
        await navigator.share({
          title: generatedFileName,
          files: [file],
        });
        return;
      } catch {
        // إذا ألغى المستخدم المشاركة أو تعذرت، ننتقل للتنزيل المباشر
      }
    }
    handleSaveToDevice();
    setFeedback(
      'تم تنزيل الملف لأن المتصفح الحالي لا يدعم نافذة المشاركة المباشرة للملفات.'
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h3 className="text-lg font-bold text-slate-900">
            {mode === 'general'
              ? 'تصدير الجدول العام للمعلمين PDF'
              : mode === 'teacher'
                ? 'تصدير جدول المعلم PDF'
                : 'تصدير جدول المدرسة PDF'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {mode === 'general' && (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                إدارة التعليم
              </label>
              <input
                type="text"
                value={educationDept}
                onChange={(e) => {
                  setEducationDept(e.target.value);
                  setGeneratedBlob(null);
                }}
                placeholder="مثال: إدارة التعليم بمنطقة الرياض..."
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              اسم المدرسة (يظهر في أعلى ملف PDF)
            </label>
            <input
              type="text"
              value={schoolName}
              onChange={(e) => {
                setSchoolName(e.target.value);
                setGeneratedBlob(null);
              }}
              placeholder="أدخل اسم المدرسة..."
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            />
          </div>

          {mode === 'general' && (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                اسم قائد المدرسة (اختياري)
              </label>
              <input
                type="text"
                value={principalName}
                onChange={(e) => {
                  setPrincipalName(e.target.value);
                  setGeneratedBlob(null);
                }}
                placeholder="يظهر أسفل الورقة عند التوقيع..."
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {mode === 'school' && (
            <div className="space-y-2.5 border-t border-slate-100 pt-3">
              <div className="text-sm font-semibold text-slate-800">
                نطاق التصدير
              </div>
              <label className="flex min-h-[42px] cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                <input
                  type="radio"
                  name="scope"
                  checked={exportAll}
                  onChange={() => {
                    setExportAll(true);
                    setGeneratedBlob(null);
                  }}
                  className="h-4 w-4 accent-teal-700"
                />
                <span>كل الفصول (جدول المدرسة في صفحة واحدة)</span>
              </label>
              <label className="flex min-h-[42px] cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                <input
                  type="radio"
                  name="scope"
                  checked={!exportAll}
                  onChange={() => {
                    setExportAll(false);
                    setGeneratedBlob(null);
                  }}
                  className="h-4 w-4 accent-teal-700"
                />
                <span>فصل واحد فقط (في صفحة واحدة)</span>
              </label>

              {!exportAll && (
                <select
                  value={selectedClassId}
                  onChange={(e) => {
                    setSelectedClassId(e.target.value);
                    setGeneratedBlob(null);
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.stage})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {!generatedBlob ? (
            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={isGenerating}
                onClick={handleGenerate}
                className="min-h-[44px] rounded-xl bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {isGenerating ? 'جارٍ تجهيز الملف...' : 'إنشاء PDF - ورقة واحدة'}
              </button>
            </div>
          ) : (
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <div className="rounded-xl bg-teal-50 px-4 py-3 text-xs font-medium text-teal-900">
                الملف جاهز: {generatedFileName}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleSaveToDevice}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                >
                  <Download className="h-4 w-4" />
                  <span>حفظ في الجهاز</span>
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
                >
                  <Share2 className="h-4 w-4" />
                  <span>مشاركة</span>
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <div className="rounded-xl bg-slate-100 px-3.5 py-2.5 text-xs text-slate-700">
              {feedback}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
