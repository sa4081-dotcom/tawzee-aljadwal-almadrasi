import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Lock,
  LockOpen,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  PinnedSlot,
  WEEK_DAYS,
  isTeacherSlotBlocked,
  teacherTeaches,
} from '../types/school';

interface ManualPinViewProps {
  onBack?: () => void;
}

export function ManualPinView({ onBack }: ManualPinViewProps) {
  const {
    classes,
    subjects,
    teachers,
    pinnedSlots,
    pinSlot,
    unpinSlot,
    clearAllPins,
  } = useSchool();

  const [filterClassId, setFilterClassId] = useState<string>('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // حالة حوار الخانة المختارة
  const [slotModal, setSlotModal] = useState<{
    dayIndex: number;
    periodIndex: number;
    editingPin?: PinnedSlot;
    multiSelectList?: boolean;
  } | null>(null);

  const [formClassId, setFormClassId] = useState('');
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formTeacherId, setFormTeacherId] = useState('');

  const selectedFilterClass = classes.find((c) => c.id === filterClassId);

  const maxPeriods = selectedFilterClass
    ? Math.max(0, ...selectedFilterClass.periodsPerDay)
    : Math.max(
        classes.length === 0 ? 7 : 0,
        ...classes.flatMap((c) => c.periodsPerDay),
        ...pinnedSlots.map((p) => p.periodIndex + 1)
      );

  const getDefaultSubjectForClass = (clsId: string): string => {
    const match = subjects.find((s) => (s.periodsPerClass[clsId] ?? 0) > 0);
    return match?.id ?? subjects[0]?.id ?? '';
  };

  const getDefaultTeacherFor = (subjId: string, clsId: string): string => {
    const match = teachers.find((t) => teacherTeaches(t, subjId, clsId));
    return match?.id ?? teachers[0]?.id ?? '';
  };

  const openPickerForCell = (
    dayIndex: number,
    periodIndex: number,
    editingPin?: PinnedSlot
  ) => {
    if (classes.length === 0 || subjects.length === 0 || teachers.length === 0) {
      return;
    }

    if (!filterClassId && !editingPin) {
      const existingAtTime = pinnedSlots.filter(
        (p) => p.dayIndex === dayIndex && p.periodIndex === periodIndex
      );
      if (existingAtTime.length > 0) {
        setSlotModal({ dayIndex, periodIndex, multiSelectList: true });
        return;
      }
    }

    const availableClasses = classes.filter(
      (c) => periodIndex < c.periodsPerDay[dayIndex]
    );
    if (availableClasses.length === 0) return;

    const initClsId =
      editingPin?.classId ??
      (filterClassId && availableClasses.some((c) => c.id === filterClassId)
        ? filterClassId
        : availableClasses[0].id);
    const initSubjId =
      editingPin?.subjectId ?? getDefaultSubjectForClass(initClsId);
    const initTeacherId =
      editingPin?.teacherId ?? getDefaultTeacherFor(initSubjId, initClsId);

    setFormClassId(initClsId);
    setFormSubjectId(initSubjId);
    setFormTeacherId(initTeacherId);
    setSlotModal({
      dayIndex,
      periodIndex,
      editingPin,
      multiSelectList: false,
    });
  };

  const openAddAnotherInCell = (dayIndex: number, periodIndex: number) => {
    const availableClasses = classes.filter(
      (c) => periodIndex < c.periodsPerDay[dayIndex]
    );
    if (availableClasses.length === 0) return;
    const initClsId = availableClasses[0].id;
    const initSubjId = getDefaultSubjectForClass(initClsId);
    const initTeacherId = getDefaultTeacherFor(initSubjId, initClsId);
    setFormClassId(initClsId);
    setFormSubjectId(initSubjId);
    setFormTeacherId(initTeacherId);
    setSlotModal({ dayIndex, periodIndex, multiSelectList: false });
  };

  const handleSavePin = () => {
    if (!slotModal || !formClassId || !formSubjectId || !formTeacherId) return;
    if (
      slotModal.editingPin &&
      slotModal.editingPin.classId !== formClassId
    ) {
      unpinSlot(
        slotModal.editingPin.classId,
        slotModal.dayIndex,
        slotModal.periodIndex
      );
    }
    pinSlot({
      classId: formClassId,
      dayIndex: slotModal.dayIndex,
      periodIndex: slotModal.periodIndex,
      subjectId: formSubjectId,
      teacherId: formTeacherId,
    });
    setSlotModal(null);
  };

  // حساب التحذيرات الفورية داخل حوار التثبيت
  const dialogWarnings: string[] = [];
  if (slotModal && !slotModal.multiSelectList) {
    const selectedTeacher = teachers.find((t) => t.id === formTeacherId);
    const selectedSubj = subjects.find((s) => s.id === formSubjectId);
    const selectedCls = classes.find((c) => c.id === formClassId);

    if (selectedTeacher) {
      if (!teacherTeaches(selectedTeacher, formSubjectId, formClassId)) {
        dialogWarnings.push(
          `المعلم «${selectedTeacher.name}» غير مكلف بتدريس هذه المادة لهذا الفصل.`
        );
      }
      if (
        isTeacherSlotBlocked(
          selectedTeacher,
          slotModal.dayIndex,
          slotModal.periodIndex
        )
      ) {
        dialogWarnings.push(
          `المعلم «${selectedTeacher.name}» محجوب في هذا الوقت (حجب المنتدبين).`
        );
      }
      const otherPin = pinnedSlots.find(
        (p) =>
          p.teacherId === selectedTeacher.id &&
          p.dayIndex === slotModal.dayIndex &&
          p.periodIndex === slotModal.periodIndex &&
          p.classId !== formClassId
      );
      if (otherPin) {
        const otherCls = classes.find((c) => c.id === otherPin.classId);
        dialogWarnings.push(
          `المعلم مثبت مسبقاً في نفس الحصة لفصل «${otherCls?.name ?? ''}».`
        );
      }
    }

    if (selectedSubj && selectedCls) {
      const maxQuota = selectedSubj.periodsPerClass[selectedCls.id] ?? 0;
      const countAlready = pinnedSlots.filter(
        (p) =>
          p.classId === selectedCls.id &&
          p.subjectId === selectedSubj.id &&
          !(
            slotModal.editingPin &&
            p.classId === slotModal.editingPin.classId &&
            p.dayIndex === slotModal.editingPin.dayIndex &&
            p.periodIndex === slotModal.editingPin.periodIndex
          )
      ).length;
      if (maxQuota <= 0) {
        dialogWarnings.push(
          `مادة «${selectedSubj.name}» نصابها 0 في فصل «${selectedCls.name}».`
        );
      } else if (countAlready + 1 > maxQuota) {
        dialogWarnings.push(
          `تجاوز نصاب المادة: المثبت سيكون ${countAlready + 1} من أصل ${maxQuota} حصة.`
        );
      }
    }
  }

  return (
    <div className="space-y-6">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowRight className="h-4 w-4" />
          <span>العودة</span>
        </button>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-amber-600" />
              <h2 className="text-xl font-bold text-slate-900">
                تثبيت حصص يدوياً قبل التوزيع
              </h2>
            </div>
            <p className="mt-1.5 text-sm text-slate-600">
              اضغط على أي خانة في الجدول لاختيار الفصل والمادة والمعلم وتثبيتها. تبقى الحصص المثبتة 🔒 في مكانها ولا تتغير عند التوزيع الأول أو إعادة التوزيع.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              aria-label="نطاق العرض"
              className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-medium text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
            >
              <option value="">كل الفصول (شبكة عامة)</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.stage})
                </option>
              ))}
            </select>

            {pinnedSlots.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap"
              >
                <Trash2 className="h-4 w-4" />
                <span>إلغاء كل التثبيتات ({pinnedSlots.length})</span>
              </button>
            )}
          </div>
        </div>

        {(classes.length === 0 || subjects.length === 0 || teachers.length === 0) && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            لتثبيت الحصص، تأكد من إضافة الفصول والمواد والمعلمين أولاً.
          </div>
        )}
      </div>

      {maxPeriods === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          لا توجد حصص محددة في الفصول لعرض الشبكة.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-center text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="w-24 border-l border-slate-200 px-3 py-3.5 font-bold text-slate-800">
                    الحصة
                  </th>
                  {WEEK_DAYS.map((day) => (
                    <th
                      key={day}
                      className="border-l border-slate-200 px-3 py-3.5 font-bold text-slate-800 last:border-l-0"
                    >
                      {day}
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
                        selectedFilterClass &&
                        pIdx >= selectedFilterClass.periodsPerDay[dIdx]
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

                      if (selectedFilterClass) {
                        const pin = pinnedSlots.find(
                          (p) =>
                            p.classId === selectedFilterClass.id &&
                            p.dayIndex === dIdx &&
                            p.periodIndex === pIdx
                        );
                        if (!pin) {
                          return (
                            <td
                              key={day}
                              onClick={() => openPickerForCell(dIdx, pIdx)}
                              className="cursor-pointer border-l border-slate-100 px-2 py-5 text-xs text-slate-400 transition-colors hover:bg-slate-50 last:border-l-0"
                            >
                              + تثبيت
                            </td>
                          );
                        }
                        const subj = subjects.find(
                          (s) => s.id === pin.subjectId
                        );
                        const teacher = teachers.find(
                          (t) => t.id === pin.teacherId
                        );
                        return (
                          <td
                            key={day}
                            onClick={() => openPickerForCell(dIdx, pIdx, pin)}
                            className="cursor-pointer border-l border-amber-300 bg-amber-100/80 p-2.5 transition-colors hover:bg-amber-200/70 last:border-l-0"
                          >
                            <div className="text-xs font-bold text-amber-950">
                              🔒 {subj?.name ?? 'مادة'}
                            </div>
                            <div className="mt-1 text-[11px] text-amber-900">
                              {teacher?.name ?? ''}
                            </div>
                          </td>
                        );
                      }

                      const cellPins = pinnedSlots.filter(
                        (p) => p.dayIndex === dIdx && p.periodIndex === pIdx
                      );

                      if (cellPins.length === 0) {
                        return (
                          <td
                            key={day}
                            onClick={() => openPickerForCell(dIdx, pIdx)}
                            className="cursor-pointer border-l border-slate-100 px-2 py-5 text-xs text-slate-400 transition-colors hover:bg-slate-50 last:border-l-0"
                          >
                            فارغ
                          </td>
                        );
                      }

                      const firstPin = cellPins[0];
                      const firstCls = classes.find(
                        (c) => c.id === firstPin.classId
                      );
                      const firstSubj = subjects.find(
                        (s) => s.id === firstPin.subjectId
                      );

                      return (
                        <td
                          key={day}
                          onClick={() => openPickerForCell(dIdx, pIdx)}
                          className="cursor-pointer border-l border-amber-300 bg-amber-100/80 p-2 transition-colors hover:bg-amber-200/70 last:border-l-0"
                        >
                          <div className="text-xs font-bold text-amber-950">
                            🔒 {firstCls?.name ?? ''}
                          </div>
                          <div className="mt-0.5 text-[11px] text-amber-900">
                            {firstSubj?.name ?? ''}
                          </div>
                          {cellPins.length > 1 && (
                            <div className="mt-0.5 text-[10px] font-bold text-amber-800">
                              +{cellPins.length - 1} أخرى
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* حوار اختيار/تعديل التثبيت */}
      {slotModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {slotModal.multiSelectList
                  ? `${WEEK_DAYS[slotModal.dayIndex]} - الحصة ${slotModal.periodIndex + 1}`
                  : `${slotModal.editingPin ? 'تعديل التثبيت' : 'تثبيت حصة'} · ${WEEK_DAYS[slotModal.dayIndex]} ح${slotModal.periodIndex + 1}`}
              </h3>
              <button
                type="button"
                onClick={() => setSlotModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {slotModal.multiSelectList ? (
              <div className="mt-4 space-y-3">
                <div className="text-xs font-semibold text-slate-600">
                  الحصص المثبتة في هذا الوقت:
                </div>
                {pinnedSlots
                  .filter(
                    (p) =>
                      p.dayIndex === slotModal.dayIndex &&
                      p.periodIndex === slotModal.periodIndex
                  )
                  .map((pin) => {
                    const cls = classes.find((c) => c.id === pin.classId);
                    const subj = subjects.find((s) => s.id === pin.subjectId);
                    const teacher = teachers.find(
                      (t) => t.id === pin.teacherId
                    );
                    return (
                      <div
                        key={`${pin.classId}-${pin.dayIndex}-${pin.periodIndex}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs"
                      >
                        <div className="font-semibold text-amber-950">
                          🔒 {cls?.name ?? ''} · {subj?.name ?? ''} (
                          {teacher?.name ?? ''})
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            unpinSlot(
                              pin.classId,
                              pin.dayIndex,
                              pin.periodIndex
                            );
                            const remaining = pinnedSlots.filter(
                              (p) =>
                                p.dayIndex === slotModal.dayIndex &&
                                p.periodIndex === slotModal.periodIndex &&
                                p.classId !== pin.classId
                            );
                            if (remaining.length === 0) {
                              setSlotModal(null);
                            }
                          }}
                          className="rounded-lg p-1 text-red-600 hover:bg-red-100"
                          title="إلغاء التثبيت"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSlotModal(null)}
                    className="min-h-[40px] rounded-xl px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
                  >
                    إغلاق
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openAddAnotherInCell(
                        slotModal.dayIndex,
                        slotModal.periodIndex
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
                  >
                    <Plus className="h-4 w-4" />
                    <span>تثبيت فصل آخر هنا</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    الفصل
                  </label>
                  <select
                    value={formClassId}
                    onChange={(e) => {
                      const clsId = e.target.value;
                      setFormClassId(clsId);
                      const nextSubj = getDefaultSubjectForClass(clsId);
                      setFormSubjectId(nextSubj);
                      setFormTeacherId(getDefaultTeacherFor(nextSubj, clsId));
                    }}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                  >
                    {classes
                      .filter(
                        (c) => slotModal.periodIndex < c.periodsPerDay[slotModal.dayIndex]
                      )
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.stage})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    المادة
                  </label>
                  <select
                    value={formSubjectId}
                    onChange={(e) => {
                      const subjId = e.target.value;
                      setFormSubjectId(subjId);
                      setFormTeacherId(
                        getDefaultTeacherFor(subjId, formClassId)
                      );
                    }}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                  >
                    {(subjects.some(
                      (s) => (s.periodsPerClass[formClassId] ?? 0) > 0
                    )
                      ? subjects.filter(
                          (s) => (s.periodsPerClass[formClassId] ?? 0) > 0
                        )
                      : subjects
                    ).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.periodsPerClass[formClassId] ?? 0} حصص)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    المعلم
                  </label>
                  <select
                    value={formTeacherId}
                    onChange={(e) => setFormTeacherId(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                  >
                    {(teachers.some((t) =>
                      teacherTeaches(t, formSubjectId, formClassId)
                    )
                      ? teachers.filter((t) =>
                          teacherTeaches(t, formSubjectId, formClassId)
                        )
                      : teachers
                    ).map((t) => {
                      const blocked = isTeacherSlotBlocked(
                        t,
                        slotModal.dayIndex,
                        slotModal.periodIndex
                      );
                      return (
                        <option key={t.id} value={t.id}>
                          {blocked ? `${t.name} (محجوب)` : t.name}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {dialogWarnings.length > 0 && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <div className="space-y-1">
                      {dialogWarnings.map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  {slotModal.editingPin ? (
                    <button
                      type="button"
                      onClick={() => {
                        unpinSlot(
                          slotModal.editingPin!.classId,
                          slotModal.dayIndex,
                          slotModal.periodIndex
                        );
                        setSlotModal(null);
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      <LockOpen className="h-4 w-4" />
                      <span>إلغاء التثبيت</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSlotModal(null)}
                      className="min-h-[40px] rounded-xl px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      onClick={handleSavePin}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800"
                    >
                      <Lock className="h-4 w-4" />
                      <span>تثبيت</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* تأكيد إلغاء كل التثبيتات */}
      {confirmClearAll && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-lg font-bold text-slate-900">
              إلغاء كل التثبيتات
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              هل تريد إلغاء جميع الحصص المثبتة يدوياً؟ لن تتأثر بيانات الفصول أو المواد أو المعلمين.
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="min-h-[42px] rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
              >
                تراجع
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAllPins();
                  setConfirmClearAll(false);
                }}
                className="min-h-[42px] rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                نعم، إلغاء الكل
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
