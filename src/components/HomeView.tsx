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
  | 'settings';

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
    schoolName,
    clearError,
    setAllowMathInPeriod7,
    loadSavedSchedule,
    deleteSavedSchedule,
  } = useSchool();

  const [showPdfModal, setShowPdfModal] = useState(false);

  const isEmpty =
    classes.length === 0 && subjects.length === 0 && teachers.length === 0;

  return (
    <div className="flex min-h-[calc(100vh-8.5rem)] flex-col justify-between gap-4">
      <div className="space-y-4">
        {/* عنوان الصفحة الرئيسية الجميل */}
        <section className="rounded-3xl border border-slate-200/80 bg-gradient-to-l from-teal-50/70 via-white to-white px-5 py-4 text-center shadow-2xs">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            الجدول المدرسي
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {schoolName.trim()
              ? schoolName.trim()
              : 'إدارة الفصول والمواد والمعلمين وبناء الجداول بذكاء ومرونة'}
          </p>
        </section>

      {isEmpty ? (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
          <p className="text-center text-sm font-medium text-slate-600">
            ابدأ بإضافة الفصول ثم المواد ثم المعلمين
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="flex flex-col items-start rounded-3xl border border-slate-200 bg-slate-50/70 p-4 text-right transition-colors hover:border-teal-700 hover:bg-white"
            >
              <span className="text-[11px] font-semibold text-teal-700 tabular-nums">
                01. الخطوة الأولى
              </span>
              <span className="mt-1 text-sm font-bold text-slate-900">
                إضافة الفصول الدراسية
              </span>
              <span className="mt-1 text-xs leading-relaxed text-slate-500">
                حدد اسم كل فصل وعدد الحصص لكل يوم.
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('subjects')}
              className="flex flex-col items-start rounded-3xl border border-slate-200 bg-slate-50/70 p-4 text-right transition-colors hover:border-teal-700 hover:bg-white"
            >
              <span className="text-[11px] font-semibold text-teal-700 tabular-nums">
                02. الخطوة الثانية
              </span>
              <span className="mt-1 text-sm font-bold text-slate-900">
                إضافة المواد الدراسية
              </span>
              <span className="mt-1 text-xs leading-relaxed text-slate-500">
                اختر اللون وحدد نصاب الحصص لكل فصل.
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('teachers')}
              className="flex flex-col items-start rounded-3xl border border-slate-200 bg-slate-50/70 p-4 text-right transition-colors hover:border-teal-700 hover:bg-white"
            >
              <span className="text-[11px] font-semibold text-teal-700 tabular-nums">
                03. الخطوة الثالثة
              </span>
              <span className="mt-1 text-sm font-bold text-slate-900">
                تسجيل المعلمين
              </span>
              <span className="mt-1 text-xs leading-relaxed text-slate-500">
                سجل المعلم واختر مواده وفصوله المسندة.
              </span>
            </button>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('classes')}
            className="flex items-center justify-between rounded-3xl border border-slate-200 bg-white px-3.5 py-2.5 text-right transition-all hover:border-teal-700 hover:shadow-xs"
          >
            <div>
              <div className="text-[11px] font-medium text-slate-500">الفصول</div>
              <div className="mt-0.5 text-lg sm:text-xl font-bold text-slate-900 tabular-nums">
                {classes.length}
              </div>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
              <DoorOpen className="h-3.5 w-3.5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('subjects')}
            className="flex items-center justify-between rounded-3xl border border-slate-200 bg-white px-3.5 py-2.5 text-right transition-all hover:border-teal-700 hover:shadow-xs"
          >
            <div>
              <div className="text-[11px] font-medium text-slate-500">المواد</div>
              <div className="mt-0.5 text-lg sm:text-xl font-bold text-slate-900 tabular-nums">
                {subjects.length}
              </div>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
              <BookOpen className="h-3.5 w-3.5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('teachers')}
            className="flex items-center justify-between rounded-3xl border border-slate-200 bg-white px-3.5 py-2.5 text-right transition-all hover:border-teal-700 hover:shadow-xs"
          >
            <div>
              <div className="text-[11px] font-medium text-slate-500">المعلمون</div>
              <div className="mt-0.5 text-lg sm:text-xl font-bold text-slate-900 tabular-nums">
                {teachers.length}
              </div>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
              <GraduationCap className="h-3.5 w-3.5" />
            </div>
          </button>
        </section>
      )}

      {/* محرك التوزيع الذكي بأزرار مصغرة ومرتبة وزر توزيع صغير في الوسط */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="text-center">
          <h2 className="text-sm font-bold text-slate-900">
            محرك التوزيع الذكي
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            يبني جدولاً متوازناً بدون تعارضات مع احترام التثبيت اليدوي وحجب المنتدبين.
          </p>
        </div>

        {/* زر التوزيع التلقائي صغير وفي الوسط */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onAutoDistribute}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 text-[11px] font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap shadow-2xs"
          >
            <Sparkles className="h-3 w-3" />
            <span>وزع الجدول تلقائياً</span>
          </button>
        </div>

        {/* بقية الأزرار بحجم صغير ومرتب */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {currentEntries.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="inline-flex h-7 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <CalendarCheck className="h-3 w-3" />
                <span>عرض الجدول الحالي</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPdfModal(true)}
                className="inline-flex h-7 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <FileDown className="h-3 w-3" />
                <span>تصدير جدول المدرسة PDF</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('general')}
                className="inline-flex h-7 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Grid2x2 className="h-3 w-3" />
                <span>الجدول العام للمعلمين</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onNavigate('pin')}
            className="inline-flex h-7 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap"
          >
            <Lock className="h-3 w-3 text-amber-700" />
            <span>
              {pinnedSlots.length > 0
                ? `تثبيت حصص يدوياً (${pinnedSlots.length})`
                : 'تثبيت حصص يدوياً قبل التوزيع'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex h-7 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Settings className="h-3 w-3" />
            <span>الإعدادات والملف</span>
          </button>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 px-3.5 py-2">
          <div>
            <div className="text-[11px] font-bold text-slate-900">
              السماح بالرياضيات في السابعة
            </div>
            <div className="text-[10px] text-slate-500">
              عند الإيقاف يمنع التوزيع التلقائي وضع مادة الرياضيات في الحصة السابعة (إلا إذا ثُبتت يدوياً).
            </div>
          </div>
          <input
            type="checkbox"
            checked={allowMathInPeriod7}
            onChange={(e) => setAllowMathInPeriod7(e.target.checked)}
            className="h-4 w-4 shrink-0 accent-teal-700"
          />
        </label>

        {lastError && (
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <div className="font-bold">تعذر توزيع الجدول</div>
                <p className="mt-0.5 leading-relaxed">{lastError}</p>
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
        <section className="rounded-3xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-slate-900">
            توازن الحصص الأسبوعية للفصول
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            يتحقق التوزيع عند تطابق مجموع حصص المواد في كل فصل مع إجمالي حصص الفصل الأسبوعية.
          </p>
          <div className="mt-3 divide-y divide-slate-100">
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
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900">
                      {cls.name}
                    </span>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500">{cls.stage}</span>
                  </div>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="text-slate-600">
                      الفصل: <strong className="text-slate-900">{clsTotal}</strong>
                    </span>
                    <span className="text-slate-600">
                      المواد: <strong className="text-slate-900">{subjTotal}</strong>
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
        <section className="rounded-3xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-slate-900">الجداول المحفوظة</h3>
          <div className="mt-2.5 divide-y divide-slate-100">
            {savedSchedules.map((saved) => (
              <div
                key={saved.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    loadSavedSchedule(saved);
                    onNavigate('schedule');
                  }}
                  className="min-w-0 flex-1 text-right"
                >
                  <div className="truncate text-xs sm:text-sm font-semibold text-slate-900 hover:text-teal-700">
                    {saved.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                    <span>{saved.isPublished ? 'منشور' : 'مسودة'}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{saved.entries.length} حصة</span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => deleteSavedSchedule(saved.id)}
                  aria-label={`حذف ${saved.title}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
      </div>

      {/* تذييل الصفحة الرئيسية الثابت والهادئ */}
      <footer className="mt-2 border-t border-slate-200/80 pt-3 pb-1 text-center">
        <p className="font-display text-xs font-bold text-slate-700">
          معد التطبيق الأستاذ سليمان المحمودي
        </p>
        <p dir="ltr" className="mt-0.5 text-[11px] font-medium text-slate-500">
          Developed by Mr. Sulaiman Al-Mahmoudi
        </p>
        <p dir="ltr" className="mt-0.5 text-[11px] font-medium text-teal-700">
          sa4081@gmail.com
        </p>
      </footer>

      {showPdfModal && (
        <PdfExportModal
          mode="school"
          onClose={() => setShowPdfModal(false)}
        />
      )}
    </div>
  );
}
