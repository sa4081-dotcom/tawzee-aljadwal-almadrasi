import { useState } from 'react';
import { FileDown, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { WEEK_DAYS } from '../types/school';
import {
  getSavedActivitySlots,
  getSavedEducationDept,
  getSavedPrincipalName,
  getSavedSchoolName,
  isGeneralActivityCell,
  setSavedActivitySlots,
  setSavedEducationDept,
  setSavedPrincipalName,
  setSavedSchoolName,
} from '../services/pdfExport';
import { PdfExportModal } from './PdfExportModal';

export function GeneralTeachersScheduleView() {
  const { classes, subjects, teachers, currentEntries } = useSchool();

  const [schoolName, setSchoolName] = useState(getSavedSchoolName);
  const [educationDept, setEducationDept] = useState(getSavedEducationDept);
  const [principalName, setPrincipalName] = useState(getSavedPrincipalName);
  const [activitySlots, setActivitySlots] = useState<string[]>(
    getSavedActivitySlots
  );
  const [showHeaderEditor, setShowHeaderEditor] = useState(false);
  const [showActivityEditor, setShowActivityEditor] = useState(false);
  const [showPdfModal, setShowPdfModal] = useState(false);

  const classNumberMap = new Map<string, number>();
  classes.forEach((cls, idx) => classNumberMap.set(cls.id, idx + 1));

  const dayPeriods = [0, 1, 2, 3, 4].map((d) => {
    const clsMax = Math.max(0, ...classes.map((c) => c.periodsPerDay[d] ?? 0));
    const entryMax = Math.max(
      0,
      ...currentEntries
        .filter((e) => e.dayIndex === d)
        .map((e) => e.periodIndex + 1)
    );
    return Math.max(clsMax, entryMax);
  });
  const totalPeriodCols = dayPeriods.reduce((a, b) => a + b, 0);

  const toggleGlobalActivitySlot = (dayIndex: number, periodIndex: number) => {
    const key = `${dayIndex}-${periodIndex}`;
    const next = activitySlots.includes(key)
      ? activitySlots.filter((s) => s !== key)
      : [...activitySlots, key];
    setActivitySlots(next);
    setSavedActivitySlots(next);
  };

  const toggleTeacherCellActivity = (
    teacherId: string,
    dayIndex: number,
    periodIndex: number
  ) => {
    const key = `t:${teacherId}:${dayIndex}-${periodIndex}`;
    const next = activitySlots.includes(key)
      ? activitySlots.filter((s) => s !== key)
      : [...activitySlots, key];
    setActivitySlots(next);
    setSavedActivitySlots(next);
  };

  const refreshHeaderFromStorage = () => {
    setSchoolName(getSavedSchoolName());
    setEducationDept(getSavedEducationDept());
    setPrincipalName(getSavedPrincipalName());
  };

  return (
    <div className="space-y-5">
      {/* شريط العنوان والإجراءات */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            الجدول العام للمعلمين
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            العرض الرسمي الشامل بأرقام الفصول بدون أسماء المواد، مع الترقيم التسلسلي وتظليل حصص الفراغ.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowHeaderEditor((v) => !v)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>بيانات المدرسة</span>
          </button>

          {totalPeriodCols > 0 && (
            <button
              type="button"
              onClick={() => setShowActivityEditor((v) => !v)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <Sparkles className="h-4 w-4" />
              <span>تحديد حصة النشاط</span>
            </button>
          )}

          <button
            type="button"
            disabled={classes.length === 0 || teachers.length === 0}
            onClick={() => setShowPdfModal(true)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <FileDown className="h-4 w-4" />
            <span>تصدير PDF - ورقة واحدة</span>
          </button>
        </div>
      </div>

      {/* محرر الترويسة والتذييل اختيارياً */}
      {showHeaderEditor && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              تعديل بيانات الترويسة والتذييل
            </h3>
            <button
              type="button"
              onClick={() => setShowHeaderEditor(false)}
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                إدارة التعليم
              </label>
              <input
                type="text"
                value={educationDept}
                onChange={(e) => {
                  setEducationDept(e.target.value);
                  setSavedEducationDept(e.target.value);
                }}
                placeholder="مثال: إدارة التعليم بمنطقة..."
                className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                اسم المدرسة
              </label>
              <input
                type="text"
                value={schoolName}
                onChange={(e) => {
                  setSchoolName(e.target.value);
                  setSavedSchoolName(e.target.value);
                }}
                placeholder="أدخل اسم المدرسة..."
                className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                قائد المدرسة (اختياري)
              </label>
              <input
                type="text"
                value={principalName}
                onChange={(e) => {
                  setPrincipalName(e.target.value);
                  setSavedPrincipalName(e.target.value);
                }}
                placeholder="يظهر عند التوقيع..."
                className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm focus:border-teal-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>
      )}

      {/* محرر حصص النشاط */}
      {showActivityEditor && totalPeriodCols > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              تحديد حصص النشاط
            </h3>
            <button
              type="button"
              onClick={() => setShowActivityEditor(false)}
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mb-3 text-xs text-slate-600">
            اختر الحصة لتظهر بكلمة «نشاط» لجميع المعلمين (أو اضغط مباشرة على أي خلية في الجدول لتعيينها «نشاط»، كما يتعرف النظام تلقائياً على أي مادة اسمها «نشاط»).
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            {WEEK_DAYS.map((day, dIdx) => {
              const count = dayPeriods[dIdx];
              if (count === 0) return null;
              return (
                <div
                  key={day}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="mb-2 text-xs font-bold text-slate-800">
                    {day}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from({ length: count }, (_, pIdx) => {
                      const active = activitySlots.includes(`${dIdx}-${pIdx}`);
                      return (
                        <button
                          key={pIdx}
                          type="button"
                          onClick={() => toggleGlobalActivitySlot(dIdx, pIdx)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-amber-200 text-amber-950 border border-amber-400'
                              : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          ح{pIdx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ورقة الجدول العام الرسمية */}
      {classes.length === 0 || teachers.length === 0 || totalPeriodCols === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          أضف الفصول والمعلمين ووزع الجدول لعرض الجدول العام للمعلمين.
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-400 bg-white p-5 space-y-4">
          {/* الترويسة الرسمية */}
          <div className="grid grid-cols-1 items-center gap-3 border-b-2 border-slate-700 pb-3 md:grid-cols-3">
            <div className="text-xs leading-relaxed text-slate-900">
              <div className="font-bold">المملكة العربية السعودية</div>
              <div className="font-bold">وزارة التعليم</div>
              <div>
                {educationDept.trim()
                  ? `إدارة التعليم: ${educationDept.trim()}`
                  : 'إدارة التعليم'}
              </div>
              <div className="font-bold">
                {schoolName.trim()
                  ? `المدرسة: ${schoolName.trim()}`
                  : 'المدرسة: ......................'}
              </div>
            </div>

            <div className="justify-self-center rounded-lg border-2 border-slate-700 bg-slate-100 px-6 py-2 text-center text-base font-bold text-slate-900">
              الجدول العام للمعلمين - نسخة
            </div>

            <div className="text-xs text-slate-600 md:text-left">
              اضغط على أي خلية لتعيينها «نشاط»
            </div>
          </div>

          {/* شبكة الجدول العام */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse border-2 border-slate-700 text-center text-xs">
              <thead>
                <tr>
                  <th
                    rowSpan={2}
                    className="w-36 border-b-2 border-l-2 border-slate-700 bg-slate-200 px-2 py-2 font-bold text-slate-900"
                  >
                    المعلم
                  </th>
                  {WEEK_DAYS.map((day, dIdx) => {
                    const count = dayPeriods[dIdx];
                    if (count === 0) return null;
                    const isLastDay = dIdx === 4;
                    return (
                      <th
                        key={day}
                        colSpan={count}
                        className={`border-b border-slate-400 bg-slate-200 py-1.5 font-bold text-slate-900 ${
                          isLastDay ? '' : 'border-l-2 border-l-slate-700'
                        }`}
                      >
                        {day}
                      </th>
                    );
                  })}
                </tr>
                <tr>
                  {WEEK_DAYS.map((day, dIdx) => {
                    const count = dayPeriods[dIdx];
                    if (count === 0) return null;
                    const isLastDay = dIdx === 4;
                    return Array.from({ length: count }, (_, pIdx) => {
                      const isEnd = pIdx === count - 1;
                      return (
                        <th
                          key={`${day}-${pIdx}`}
                          className={`border-b-2 border-b-slate-700 bg-slate-100 py-1 text-[11px] font-bold text-slate-800 ${
                            isEnd && !isLastDay
                              ? 'border-l-2 border-l-slate-700'
                              : isEnd
                                ? ''
                                : 'border-l border-l-slate-400'
                          }`}
                        >
                          {pIdx + 1}
                        </th>
                      );
                    });
                  })}
                </tr>
              </thead>
              <tbody>
                {teachers.map((teacher) => {
                  const teacherEntries = currentEntries.filter(
                    (e) => e.teacherId === teacher.id
                  );
                  return (
                    <tr key={teacher.id}>
                      <td className="border-b border-l-2 border-b-slate-400 border-l-slate-700 bg-slate-50 px-2.5 py-2 text-right font-bold text-slate-900 whitespace-nowrap">
                        {teacher.name}
                      </td>
                      {WEEK_DAYS.map((day, dIdx) => {
                        const count = dayPeriods[dIdx];
                        if (count === 0) return null;
                        const isLastDay = dIdx === 4;
                        return Array.from({ length: count }, (_, pIdx) => {
                          const isEnd = pIdx === count - 1;
                          const match = teacherEntries.find(
                            (e) =>
                              e.dayIndex === dIdx && e.periodIndex === pIdx
                          );
                          const subj = match
                            ? subjects.find((s) => s.id === match.subjectId)
                            : undefined;
                          const isAct = isGeneralActivityCell({
                            dayIndex: dIdx,
                            periodIndex: pIdx,
                            teacherId: teacher.id,
                            subject: subj,
                            activitySlots,
                          });
                          const clsNum = match
                            ? classNumberMap.get(match.classId)
                            : undefined;

                          return (
                            <td
                              key={`${teacher.id}-${day}-${pIdx}`}
                              onClick={() =>
                                toggleTeacherCellActivity(
                                  teacher.id,
                                  dIdx,
                                  pIdx
                                )
                              }
                              title="اضغط لتبديل حالة نشاط"
                              className={`cursor-pointer border-b border-b-slate-400 py-2 font-bold select-none transition-opacity hover:opacity-80 ${
                                isEnd && !isLastDay
                                  ? 'border-l-2 border-l-slate-700'
                                  : isEnd
                                    ? ''
                                    : 'border-l border-l-slate-400'
                              } ${
                                isAct
                                  ? 'bg-amber-100 text-[10px] text-amber-950'
                                  : clsNum !== undefined
                                    ? 'bg-white text-xs text-slate-900'
                                    : 'bg-gray-200'
                              }`}
                            >
                              {isAct ? 'نشاط' : clsNum !== undefined ? clsNum : ''}
                            </td>
                          );
                        });
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* مفتاح أرقام الفصول أسفل الجدول */}
          <div className="border border-slate-700">
            <div className="border-b border-slate-400 bg-slate-200 py-1 text-center text-xs font-bold text-slate-900">
              مفتاح أرقام الفصول
            </div>
            <div className="grid grid-cols-2 gap-0 sm:grid-cols-4 md:grid-cols-6">
              {classes.map((cls, idx) => (
                <div
                  key={cls.id}
                  className="border-b border-l border-slate-200 px-2.5 py-1.5 text-center text-xs font-semibold text-slate-800"
                >
                  {idx + 1} = {cls.name}
                </div>
              ))}
            </div>
          </div>

          {/* التذييل الرسمي */}
          <div className="flex flex-wrap items-start justify-between gap-4 pt-2 text-xs text-slate-900">
            <div className="font-bold">
              تعتمد هذه النسخة ويعمل بها من تاريخه
            </div>
            <div className="min-w-[200px] text-center">
              <div className="font-bold">
                {principalName.trim()
                  ? `قائد المدرسة: ${principalName.trim()}`
                  : 'قائد المدرسة'}
              </div>
              <div className="mt-5 text-[11px] text-slate-600">
                التوقيع: ........................................
              </div>
            </div>
          </div>
        </div>
      )}

      {showPdfModal && (
        <PdfExportModal
          mode="general"
          activitySlotsOverride={activitySlots}
          onHeaderUpdated={refreshHeaderFromStorage}
          onClose={() => setShowPdfModal(false)}
        />
      )}
    </div>
  );
}
