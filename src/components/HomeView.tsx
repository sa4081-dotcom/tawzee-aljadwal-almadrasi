import { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarCheck,
  DoorOpen,
  FileDown,
  GraduationCap,
  Grid2x2,
  Lock,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { getClassWeeklyTotal } from '../types/school';
import { PdfExportModal } from './PdfExportModal';

export type AppTab =
  | 'home'
  | 'classes'
  | 'subjects'
  | 'teachers'
  | 'pin'
  | 'schedule'
  | 'general'
  | 'settings'
  | 'flutter';

interface HomeViewProps {
  onNavigate: (tab: AppTab) => void;
  onAutoDistribute: () => void;
}

export function HomeView({ onNavigate, onAutoDistribute }: HomeViewProps) {
  const {
    classes,
    subjects,
    teachers,
    savedSchedules,
    pinnedSlots,
    allowMathInPeriod7,
    currentEntries,
    lastError,
    clearError,
    setAllowMathInPeriod7,
    loadSavedSchedule,
    deleteSavedSchedule,
  } = useSchool();

  const [showPdfModal, setShowPdfModal] = useState(false);

  const isEmpty =
    classes.length === 0 && subjects.length === 0 && teachers.length === 0;

  return (
    <div className="space-y-8">
      {isEmpty ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 md:p-10">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold text-slate-900">
              توزيع الجدول المدرسي
            </h1>
            <p className="mt-3 text-base leading-relaxed text-slate-600">
              ابدأ بإضافة الفصول ثم المواد ثم المعلمين
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50/70 p-5 text-right transition-colors hover:border-teal-700 hover:bg-white"
            >
              <span className="text-xs font-semibold text-teal-700 tabular-nums">
                01. الخطوة الأولى
              </span>
              <span className="mt-1.5 text-base font-bold text-slate-900">
                إضافة الفصول الدراسية
              </span>
              <span className="mt-1 text-xs leading-relaxed text-slate-600">
                حدد اسم كل فصل والمرحلة وعدد الحصص لكل يوم من الأحد للخميس.
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('subjects')}
              className="flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50/70 p-5 text-right transition-colors hover:border-teal-700 hover:bg-white"
            >
              <span className="text-xs font-semibold text-teal-700 tabular-nums">
                02. الخطوة الثانية
              </span>
              <span className="mt-1.5 text-base font-bold text-slate-900">
                إضافة المواد الدراسية
              </span>
              <span className="mt-1 text-xs leading-relaxed text-slate-600">
                اختر لون المادة وحدد عدد حصصها الأسبوعية لكل فصل على حدة.
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('teachers')}
              className="flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50/70 p-5 text-right transition-colors hover:border-teal-700 hover:bg-white"
            >
              <span className="text-xs font-semibold text-teal-700 tabular-nums">
                03. الخطوة الثالثة
              </span>
              <span className="mt-1.5 text-base font-bold text-slate-900">
                تسجيل المعلمين
              </span>
              <span className="mt-1 text-xs leading-relaxed text-slate-600">
                سجل المعلم وتخصصه واختر المواد والفصول المسندة إليه.
              </span>
            </button>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('classes')}
            className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 text-right transition-colors hover:border-teal-700"
          >
            <div>
              <div className="text-sm text-slate-600">الفصول الدراسية</div>
              <div className="mt-1 text-3xl font-bold text-slate-900 tabular-nums">
                {classes.length}
              </div>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <DoorOpen className="h-6 w-6" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('subjects')}
            className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 text-right transition-colors hover:border-teal-700"
          >
            <div>
              <div className="text-sm text-slate-600">المواد الدراسية</div>
              <div className="mt-1 text-3xl font-bold text-slate-900 tabular-nums">
                {subjects.length}
              </div>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <BookOpen className="h-6 w-6" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('teachers')}
            className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 text-right transition-colors hover:border-teal-700"
          >
            <div>
              <div className="text-sm text-slate-600">المعلمون</div>
              <div className="mt-1 text-3xl font-bold text-slate-900 tabular-nums">
                {teachers.length}
              </div>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <GraduationCap className="h-6 w-6" />
            </div>
          </button>
        </section>
      )}

      {/* الزر الكبير للتوزيع التلقائي */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              محرك التوزيع الذكي
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              يقرأ جميع الفصول والمواد والمعلمين ويبني جدولاً متوازناً بدون تعارضات أو تكرار غير ضروري.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {currentEntries.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('schedule')}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <CalendarCheck className="h-4 w-4" />
                  <span>عرض الجدول الحالي</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPdfModal(true)}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <FileDown className="h-4 w-4" />
                  <span>تصدير جدول المدرسة PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('general')}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Grid2x2 className="h-4 w-4" />
                  <span>الجدول العام للمعلمين</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Settings className="h-4 w-4" />
              <span>الإعدادات والنسخ الاحتياطي</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pin')}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap"
            >
              <Lock className="h-4 w-4 text-amber-700" />
              <span>
                {pinnedSlots.length > 0
                  ? `تثبيت حصص يدوياً قبل التوزيع (${pinnedSlots.length})`
                  : 'تثبيت حصص يدوياً قبل التوزيع'}
              </span>
            </button>
            <button
              type="button"
              onClick={onAutoDistribute}
              className="inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl bg-teal-700 px-7 py-3 text-base font-bold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
            >
              <Sparkles className="h-5 w-5" />
              <span>وزع الجدول تلقائياً</span>
            </button>
          </div>
        </div>

        <label className="mt-4 flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3">
          <div>
            <div className="text-sm font-bold text-slate-900">
              السماح بالرياضيات في السابعة
            </div>
            <div className="text-xs text-slate-600">
              عند الإيقاف يمنع التوزيع التلقائي وضع مادة الرياضيات في الحصة السابعة (إلا إذا ثُبتت يدوياً).
            </div>
          </div>
          <input
            type="checkbox"
            checked={allowMathInPeriod7}
            onChange={(e) => setAllowMathInPeriod7(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-teal-700"
          />
        </label>

        {lastError && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div>
                <div className="font-bold">تعذر توزيع الجدول</div>
                <p className="mt-1 leading-relaxed">{lastError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearError}
              className="shrink-0 text-xs font-semibold text-red-700 underline"
            >
              إخفاء
            </button>
          </div>
        )}
      </section>

      {/* فحص تطابق حصص الفصول مع حصص المواد */}
      {classes.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h3 className="text-base font-bold text-slate-900">
            توازن الحصص الأسبوعية للفصول
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            يتحقق التوزيع عند تطابق مجموع حصص المواد في كل فصل مع إجمالي حصص الفصل الأسبوعية.
          </p>
          <div className="mt-4 divide-y divide-slate-100">
            {classes.map((cls) => {
              const clsTotal = getClassWeeklyTotal(cls);
              const subjTotal = subjects.reduce(
                (acc, s) => acc + (s.periodsPerClass[cls.id] ?? 0),
                0
              );
              const matched = clsTotal > 0 && clsTotal === subjTotal;
              return (
                <div
                  key={cls.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <span className="font-semibold text-slate-900">
                      {cls.name}
                    </span>
                    <span className="mx-2 text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs text-slate-500">{cls.stage}</span>
                  </div>
                  <div className="flex items-center gap-4 text-xs tabular-nums">
                    <span className="text-slate-600">
                      حصص الفصل: <strong className="text-slate-900">{clsTotal}</strong>
                    </span>
                    <span className="text-slate-600">
                      حصص المواد:{' '}
                      <strong className="text-slate-900">{subjTotal}</strong>
                    </span>
                    <span
                      className={`font-semibold ${
                        matched ? 'text-teal-700' : 'text-amber-700'
                      }`}
                    >
                      {matched ? 'متطابق' : 'غير متطابق'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* الجداول المحفوظة */}
      {savedSchedules.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h3 className="text-base font-bold text-slate-900">الجداول المحفوظة</h3>
          <div className="mt-3 divide-y divide-slate-100">
            {savedSchedules.map((saved) => (
              <div
                key={saved.id}
                className="flex items-center justify-between gap-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => {
                    loadSavedSchedule(saved);
                    onNavigate('schedule');
                  }}
                  className="min-w-0 flex-1 text-right"
                >
                  <div className="truncate text-sm font-semibold text-slate-900 hover:text-teal-700">
                    {saved.title}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    <span>{saved.isPublished ? 'منشور' : 'مسودة'}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{saved.entries.length} حصة</span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => deleteSavedSchedule(saved.id)}
                  aria-label={`حذف ${saved.title}`}
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {showPdfModal && (
        <PdfExportModal
          mode="school"
          onClose={() => setShowPdfModal(false)}
        />
      )}
    </div>
  );
}
