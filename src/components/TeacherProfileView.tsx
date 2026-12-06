import { useState } from 'react';
import { ArrowRight, Ban, FileDown } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  WEEK_DAYS,
  isTeacherDayBlocked,
  isTeacherSlotBlocked,
} from '../types/school';
import { PdfExportModal } from './PdfExportModal';

interface TeacherProfileViewProps {
  teacherId: string;
  onBack: () => void;
}

export function TeacherProfileView({
  teacherId,
  onBack,
}: TeacherProfileViewProps) {
  const {
    teachers,
    subjects,
    classes,
    currentEntries,
    pinnedSlots,
    toggleTeacherBlockDay,
    toggleTeacherBlockPeriod,
    clearTeacherBlocks,
  } = useSchool();
  const [showPdfModal, setShowPdfModal] = useState(false);
  const teacher = teachers.find((t) => t.id === teacherId);

  if (!teacher) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">لم يتم العثور على هذا المعلم.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 inline-flex h-8 items-center rounded-xl bg-teal-700 px-3.5 text-xs font-medium text-white"
        >
          العودة لقائمة المعلمين
        </button>
      </div>
    );
  }

  const teacherEntries = currentEntries.filter(
    (e) => e.teacherId === teacher.id
  );

  const maxPeriods = Math.max(
    0,
    ...classes.flatMap((c) => c.periodsPerDay),
    ...teacherEntries.map((e) => e.periodIndex + 1)
  );

  const getDayPeriodCount = (dIdx: number) => {
    const m = Math.max(0, ...classes.map((c) => c.periodsPerDay[dIdx] ?? 0));
    return m > 0 ? m : 7;
  };

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-8 items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowRight className="h-3.5 w-3.5" />
        <span>العودة إلى قائمة المعلمين</span>
      </button>

      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-xl font-bold text-teal-800">
            {teacher.name.charAt(0)}
          </div>
          <div>
            <h2 className="text-2xl font-bold text-slate-900">{teacher.name}</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              التخصص: {teacher.specialty}
            </p>
          </div>
        </div>

        <div className="mt-6 border-t border-slate-100 pt-5">
          <h3 className="text-sm font-bold text-slate-900">
            التكليفات (المواد والفصول الخاصة بكل مادة)
          </h3>
          {teacher.assignments.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">لا توجد تكليفات مسندة.</p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {teacher.assignments.map((assign) => {
                const subj = subjects.find((s) => s.id === assign.subjectId);
                const assignedClasses = classes.filter((c) =>
                  assign.classIds.includes(c.id)
                );
                return (
                  <div
                    key={assign.subjectId}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-xs"
                        style={{ backgroundColor: subj?.color ?? '#0F766E' }}
                      />
                      <span className="text-sm font-bold text-slate-900">
                        {subj?.name ?? 'مادة'}
                      </span>
                    </div>
                    <div className="mt-2 text-xs text-slate-600">
                      {assignedClasses.length === 0
                        ? 'بدون فصول محددة'
                        : assignedClasses
                            .map((c) => `${c.name} (${c.stage})`)
                            .join(' · ')}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* قسم الحجب - للمنتدبين */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Ban className="h-4 w-4 text-slate-700" />
              <h3 className="text-base font-bold text-slate-900">
                الحجب - للمنتدبين
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              احجب يوماً كاملاً أو حصصاً محددة لمنع التوزيع من وضع أي حصة للمعلم المنتدب فيها.
            </p>
          </div>
          {(teacher.blockedSlots ?? []).length > 0 && (
            <button
              type="button"
              onClick={() => clearTeacherBlocks(teacher.id)}
              className="rounded-xl px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
            >
              إلغاء كل الحجب
            </button>
          )}
        </div>

        <div className="mt-4 space-y-2.5">
          {WEEK_DAYS.map((day, dIdx) => {
            const pCount = getDayPeriodCount(dIdx);
            const dayBlocked = isTeacherDayBlocked(teacher, dIdx);

            return (
              <div
                key={day}
                className={`rounded-xl border p-3.5 transition-colors ${
                  dayBlocked
                    ? 'border-slate-400 bg-slate-200/70'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">{day}</span>
                  <button
                    type="button"
                    onClick={() => toggleTeacherBlockDay(teacher.id, dIdx)}
                    className={`rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                      dayBlocked
                        ? 'border-slate-600 bg-slate-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {dayBlocked ? 'محجوب اليوم كاملاً' : 'حجب اليوم'}
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {Array.from({ length: pCount }, (_, pIdx) => {
                    const blocked = isTeacherSlotBlocked(teacher, dIdx, pIdx);
                    return (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={() =>
                          toggleTeacherBlockPeriod(
                            teacher.id,
                            dIdx,
                            pIdx,
                            pCount
                          )
                        }
                        className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                          blocked
                            ? 'border-slate-500 bg-slate-300 text-slate-900'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {blocked ? `ح${pIdx + 1}: محجوب` : `ح${pIdx + 1}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-lg font-bold text-slate-900">
              الجدول الأسبوعي للمعلم
            </h3>
            <span className="text-sm text-slate-600 tabular-nums">
              إجمالي الحصص الموزعة: {teacherEntries.length} حصة
            </span>
          </div>
          {currentEntries.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPdfModal(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>تصدير جدول المعلم PDF</span>
            </button>
          )}
        </div>

        {currentEntries.length === 0 || maxPeriods === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            لم يتم توزيع الجدول بعد. اضغط على «وزع الجدول تلقائياً» لعرض جدول المعلم الأسبوعي.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-center text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="w-24 px-3 py-3 font-semibold text-slate-700">
                    الحصة
                  </th>
                  {WEEK_DAYS.map((day, dIdx) => {
                    const count = teacherEntries.filter(
                      (e) => e.dayIndex === dIdx
                    ).length;
                    return (
                      <th
                        key={day}
                        className="px-3 py-3 font-semibold text-slate-800"
                      >
                        <div>{day}</div>
                        <div className="mt-0.5 text-xs font-normal text-slate-500 tabular-nums">
                          {count} حصص
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: maxPeriods }, (_, pIdx) => (
                  <tr key={pIdx} className="border-b border-slate-100">
                    <td className="bg-slate-50/70 px-3 py-3.5 text-xs font-semibold text-slate-700 tabular-nums">
                      الحصة {pIdx + 1}
                    </td>
                    {WEEK_DAYS.map((day, dIdx) => {
                      const entry = teacherEntries.find(
                        (e) => e.dayIndex === dIdx && e.periodIndex === pIdx
                      );
                      if (!entry) {
                        const blocked = isTeacherSlotBlocked(
                          teacher,
                          dIdx,
                          pIdx
                        );
                        if (blocked) {
                          return (
                            <td
                              key={day}
                              className="bg-slate-200 px-2 py-3 text-xs font-bold text-slate-700"
                            >
                              محجوب
                            </td>
                          );
                        }
                        return (
                          <td
                            key={day}
                            className="px-2 py-3 text-xs text-slate-400"
                          >
                            فراغ
                          </td>
                        );
                      }
                      const subj = subjects.find((s) => s.id === entry.subjectId);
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
                          className={`p-2 ${
                            isPinned ? 'bg-amber-100/80 ring-1 ring-inset ring-amber-400' : ''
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
                            className="font-bold text-xs"
                            style={{
                              color: isPinned
                                ? '#92400E'
                                : (subj?.color ?? '#0F766E'),
                            }}
                          >
                            {isPinned ? `🔒 ${subj?.name ?? 'مادة'}` : (subj?.name ?? 'مادة')}
                          </div>
                          <div className="mt-1 text-xs text-slate-700">
                            {cls?.name ?? ''}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showPdfModal && (
        <PdfExportModal
          mode="teacher"
          teacher={teacher}
          onClose={() => setShowPdfModal(false)}
        />
      )}
    </div>
  );
}
