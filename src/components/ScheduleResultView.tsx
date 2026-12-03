import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileDown,
  Grid2x2,
  Lock,
  RefreshCw,
  Save,
  Send,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { Teacher, WEEK_DAYS, isTeacherSlotBlocked } from '../types/school';
import { PdfExportModal } from './PdfExportModal';

interface ScheduleResultViewProps {
  onOpenGeneral?: () => void;
  onOpenPin?: () => void;
}

export function ScheduleResultView({
  onOpenGeneral,
  onOpenPin,
}: ScheduleResultViewProps) {
  const {
    classes,
    subjects,
    teachers,
    pinnedSlots,
    allowMathInPeriod7,
    currentEntries,
    lastWarnings,
    lastError,
    setAllowMathInPeriod7,
    generateSchedule,
    saveCurrentSchedule,
  } = useSchool();

  const [mode, setMode] = useState<'class' | 'teacher'>('class');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [pdfModal, setPdfModal] = useState<{
    mode: 'school' | 'teacher';
    teacher?: Teacher;
  } | null>(null);

  useEffect(() => {
    if (
      classes.length > 0 &&
      (!selectedClassId || !classes.some((c) => c.id === selectedClassId))
    ) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  useEffect(() => {
    if (
      teachers.length > 0 &&
      (!selectedTeacherId || !teachers.some((t) => t.id === selectedTeacherId))
    ) {
      setSelectedTeacherId(teachers[0].id);
    }
  }, [teachers, selectedTeacherId]);

  const handleRedistribute = () => {
    setStatusMessage(null);
    const res = generateSchedule();
    if (res.success) {
      setStatusMessage('تمت إعادة توزيع الجدول بنجاح.');
    }
  };

  const handleSave = (publish: boolean) => {
    saveCurrentSchedule(publish);
    setStatusMessage(
      publish ? 'تم نشر الجدول وحفظه بنجاح.' : 'تم حفظ الجدول كمسودة.'
    );
  };

  if (currentEntries.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
        <h2 className="text-xl font-bold text-slate-900">لا يوجد جدول موزع بعد</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          أضف الفصول والمواد والمعلمين ثم اضغط على «وزع الجدول تلقائياً» لبناء الجدول وعرضه هنا.
        </p>
        <button
          type="button"
          onClick={handleRedistribute}
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-800"
        >
          <RefreshCw className="h-4 w-4" />
          <span>وزع الجدول تلقائياً</span>
        </button>
        {lastError && (
          <div className="mx-auto mt-4 max-w-lg rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {lastError}
          </div>
        )}
      </div>
    );
  }

  const selectedClass = classes.find((c) => c.id === selectedClassId);
  const selectedTeacher = teachers.find((t) => t.id === selectedTeacherId);

  const maxPeriods =
    mode === 'class' && selectedClass
      ? Math.max(0, ...selectedClass.periodsPerDay)
      : Math.max(
          0,
          ...classes.flatMap((c) => c.periodsPerDay),
          ...currentEntries.map((e) => e.periodIndex + 1)
        );

  const teacherEntries = selectedTeacher
    ? currentEntries.filter((e) => e.teacherId === selectedTeacher.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">نتائج توزيع الجدول</h2>
          <p className="mt-1 text-sm text-slate-600">
            استعرض جدول كل فصل أو جدول كل معلم مع خيارات إعادة التوزيع والنشر والحفظ كمسودة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onOpenPin && (
            <button
              type="button"
              onClick={onOpenPin}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-950 transition-colors hover:bg-amber-100 whitespace-nowrap"
            >
              <Lock className="h-4 w-4 text-amber-700" />
              <span>
                {pinnedSlots.length > 0
                  ? `التثبيت اليدوي (${pinnedSlots.length})`
                  : 'التثبيت اليدوي'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRedistribute}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className="h-4 w-4" />
            <span>إعادة التوزيع</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave(false)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <Save className="h-4 w-4" />
            <span>حفظ كمسودة</span>
          </button>
          <button
            type="button"
            onClick={() => setPdfModal({ mode: 'school' })}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <FileDown className="h-4 w-4" />
            <span>تصدير جدول المدرسة PDF</span>
          </button>
          {onOpenGeneral && (
            <button
              type="button"
              onClick={onOpenGeneral}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Grid2x2 className="h-4 w-4" />
              <span>الجدول العام للمعلمين</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleSave(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
          >
            <Send className="h-4 w-4" />
            <span>نشر الجدول</span>
          </button>
        </div>
      </div>

      <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm">
        <span className="font-semibold text-slate-800">
          السماح بالرياضيات في السابعة (عند إعادة التوزيع)
        </span>
        <input
          type="checkbox"
          checked={allowMathInPeriod7}
          onChange={(e) => setAllowMathInPeriod7(e.target.checked)}
          className="h-4 w-4 accent-teal-700"
        />
      </label>

      {statusMessage && (
        <div className="flex items-center gap-2.5 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-medium text-teal-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700" />
          <span>{statusMessage}</span>
        </div>
      )}

      {lastError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {lastError}
        </div>
      )}

      {lastWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {lastWarnings.join(' ')}
        </div>
      )}

      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 self-start">
          <button
            type="button"
            onClick={() => setMode('class')}
            className={`min-h-[40px] rounded-lg px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'class'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            جدول الفصول
          </button>
          <button
            type="button"
            onClick={() => setMode('teacher')}
            className={`min-h-[40px] rounded-lg px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'teacher'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            جدول المعلمين
          </button>
        </div>

        <div className="min-w-[240px]">
          {mode === 'class' ? (
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              aria-label="اختر الفصل"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-medium text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.stage})
                </option>
              ))}
            </select>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={selectedTeacherId}
                onChange={(e) => setSelectedTeacherId(e.target.value)}
                aria-label="اختر المعلم"
                className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-medium text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} - {t.specialty}
                  </option>
                ))}
              </select>
              {selectedTeacher && (
                <button
                  type="button"
                  onClick={() =>
                    setPdfModal({ mode: 'teacher', teacher: selectedTeacher })
                  }
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <FileDown className="h-4 w-4" />
                  <span>تصدير جدول المعلم PDF</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {mode === 'teacher' && selectedTeacher && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-sm text-slate-700 tabular-nums">
          <span className="font-semibold text-slate-900">
            توزيع حصص {selectedTeacher.name}:
          </span>
          {WEEK_DAYS.map((day, dIdx) => {
            const count = teacherEntries.filter((e) => e.dayIndex === dIdx).length;
            return (
              <span key={day}>
                {day}: <strong className="text-slate-900">{count}</strong>
              </span>
            );
          })}
          <span>
            الإجمالي:{' '}
            <strong className="text-teal-700">{teacherEntries.length}</strong> حصة
          </span>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-center text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="w-24 border-l border-slate-200 px-3 py-3.5 font-bold text-slate-800">
                  الحصة
                </th>
                {WEEK_DAYS.map((day, dIdx) => (
                  <th
                    key={day}
                    className="border-l border-slate-200 px-3 py-3.5 font-bold text-slate-800 last:border-l-0"
                  >
                    <div>{day}</div>
                    {mode === 'class' && selectedClass && (
                      <div className="mt-0.5 text-xs font-normal text-slate-500 tabular-nums">
                        {selectedClass.periodsPerDay[dIdx]} حصص
                      </div>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: maxPeriods }, (_, pIdx) => (
                <tr
                  key={pIdx}
                  className="border-b border-slate-100 last:border-b-0"
                >
                  <td className="border-l border-slate-200 bg-slate-50/60 px-3 py-4 text-xs font-bold text-slate-700 tabular-nums">
                    الحصة {pIdx + 1}
                  </td>
                  {WEEK_DAYS.map((day, dIdx) => {
                    if (
                      mode === 'class' &&
                      selectedClass &&
                      pIdx >= selectedClass.periodsPerDay[dIdx]
                    ) {
                      return (
                        <td
                          key={day}
                          className="border-l border-slate-100 bg-slate-50/70 px-2 py-4 text-xs text-slate-300 last:border-l-0"
                        >
                          —
                        </td>
                      );
                    }

                    const entry = currentEntries.find((e) => {
                      if (e.dayIndex !== dIdx || e.periodIndex !== pIdx) {
                        return false;
                      }
                      if (mode === 'class') return e.classId === selectedClassId;
                      return e.teacherId === selectedTeacherId;
                    });

                    if (!entry) {
                      const blocked =
                        mode === 'teacher' &&
                        selectedTeacher &&
                        isTeacherSlotBlocked(selectedTeacher, dIdx, pIdx);
                      if (blocked) {
                        return (
                          <td
                            key={day}
                            className="border-l border-slate-100 bg-slate-200 px-2 py-4 text-xs font-bold text-slate-700 last:border-l-0"
                          >
                            محجوب
                          </td>
                        );
                      }
                      return (
                        <td
                          key={day}
                          className="border-l border-slate-100 px-2 py-4 text-xs text-slate-400 last:border-l-0"
                        >
                          {mode === 'teacher' ? 'فراغ' : 'غير موزع'}
                        </td>
                      );
                    }

                    const subj = subjects.find((s) => s.id === entry.subjectId);
                    const teacher = teachers.find(
                      (t) => t.id === entry.teacherId
                    );
                    const cls = classes.find((c) => c.id === entry.classId);
                    const isPinned = pinnedSlots.some(
                      (p) =>
                        p.classId === entry.classId &&
                        p.dayIndex === entry.dayIndex &&
                        p.periodIndex === entry.periodIndex
                    );

                    return (
                      <td
                        key={day}
                        className={`border-l border-slate-100 p-2.5 last:border-l-0 ${
                          isPinned
                            ? 'bg-amber-100/80 ring-1 ring-inset ring-amber-400'
                            : ''
                        }`}
                        style={
                          isPinned
                            ? undefined
                            : {
                                backgroundColor: subj
                                  ? `${subj.color}14`
                                  : '#f8fafc',
                              }
                        }
                      >
                        <div
                          className="text-sm font-bold"
                          style={{
                            color: isPinned
                              ? '#92400E'
                              : (subj?.color ?? '#0F766E'),
                          }}
                        >
                          {isPinned
                            ? `🔒 ${subj?.name ?? 'مادة'}`
                            : (subj?.name ?? 'مادة')}
                        </div>
                        <div className="mt-1 text-xs text-slate-700">
                          {mode === 'class'
                            ? teacher?.name ?? ''
                            : cls?.name ?? ''}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {pdfModal && (
        <PdfExportModal
          mode={pdfModal.mode}
          teacher={pdfModal.teacher}
          onClose={() => setPdfModal(null)}
        />
      )}
    </div>
  );
}
