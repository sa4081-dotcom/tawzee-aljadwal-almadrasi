import React, { useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  SchoolClass,
  WEEK_DAYS,
  getClassWeeklyTotal,
} from '../types/school';

export function ClassesView() {
  const { classes, addClass, updateClass, deleteClass } = useSchool();
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SchoolClass | null>(null);

  const [name, setName] = useState('');
  const [stage, setStage] = useState('');
  const [dayInputs, setDayInputs] = useState<[string, string, string, string, string]>([
    '',
    '',
    '',
    '',
    '',
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = classes.filter((c) => {
    const q = search.trim();
    if (!q) return true;
    return c.name.includes(q) || c.stage.includes(q);
  });

  const openAdd = () => {
    setEditingClass(null);
    setName('');
    setStage('');
    setDayInputs(['', '', '', '', '']);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEdit = (cls: SchoolClass) => {
    setEditingClass(cls);
    setName(cls.name);
    setStage(cls.stage);
    setDayInputs([
      String(cls.periodsPerDay[0]),
      String(cls.periodsPerDay[1]),
      String(cls.periodsPerDay[2]),
      String(cls.periodsPerDay[3]),
      String(cls.periodsPerDay[4]),
    ]);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('يرجى إدخال اسم الفصل.');
      return;
    }
    if (!stage.trim()) {
      setFormError('يرجى إدخال المرحلة الدراسية.');
      return;
    }

    const parsed: number[] = [];
    for (let i = 0; i < 5; i++) {
      const raw = dayInputs[i].trim();
      if (raw === '') {
        setFormError(`يرجى إدخال عدد الحصص ليوم ${WEEK_DAYS[i]}.`);
        return;
      }
      const num = Number(raw);
      if (!Number.isInteger(num) || num < 0) {
        setFormError(`عدد الحصص ليوم ${WEEK_DAYS[i]} يجب أن يكون رقماً صحيحاً.`);
        return;
      }
      parsed.push(num);
    }

    const periodsTuple: [number, number, number, number, number] = [
      parsed[0],
      parsed[1],
      parsed[2],
      parsed[3],
      parsed[4],
    ];

    if (editingClass) {
      updateClass({
        ...editingClass,
        name: name.trim(),
        stage: stage.trim(),
        periodsPerDay: periodsTuple,
      });
    } else {
      addClass({
        name: name.trim(),
        stage: stage.trim(),
        periodsPerDay: periodsTuple,
      });
    }
    setIsModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">الفصول الدراسية</h2>
          <p className="mt-1 text-sm text-slate-600">
            أضف الفصول وحدد عدد حصص كل فصل لكل يوم من الأحد إلى الخميس بشكل مستقل.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>إضافة فصل</span>
        </button>
      </div>

      {classes.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم الفصل أو المرحلة..."
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-10 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
          />
        </div>
      )}

      {classes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <h3 className="text-lg font-bold text-slate-900">لا توجد فصول مسجلة</h3>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
            ابدأ بإضافة الفصل الأول وتحديد عدد حصصه اليومية للأحد والاثنين والثلاثاء والأربعاء والخميس.
          </p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة أول فصل</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          لا توجد فصول مطابقة لعبارة البحث.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((cls) => {
            const total = getClassWeeklyTotal(cls);
            return (
              <div
                key={cls.id}
                className="rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-lg font-bold text-slate-900">
                      {cls.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 tabular-nums">
                      <span>{cls.stage}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>الإجمالي الأسبوعي: {total} حصة</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(cls)}
                      aria-label={`تعديل ${cls.name}`}
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(cls)}
                      aria-label={`حذف ${cls.name}`}
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-red-600 transition-colors hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <div className="grid grid-cols-5 gap-2 text-center">
                    {WEEK_DAYS.map((day, idx) => (
                      <div key={day} className="py-1">
                        <div className="text-xs text-slate-500">{day}</div>
                        <div className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
                          {cls.periodsPerDay[idx]}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {editingClass ? 'تعديل بيانات الفصل' : 'إضافة فصل جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="إغلاق"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  اسم الفصل
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: أول أ"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  المرحلة الدراسية
                </label>
                <input
                  type="text"
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                  placeholder="مثال: الصف الأول الابتدائي"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-2 text-sm font-semibold text-slate-800">
                  عدد الحصص لكل يوم (الأحد إلى الخميس)
                </div>
                <div className="space-y-2.5">
                  {WEEK_DAYS.map((day, idx) => (
                    <div
                      key={day}
                      className="flex items-center justify-between gap-4"
                    >
                      <span className="w-24 text-sm font-medium text-slate-700">
                        {day}
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={dayInputs[idx]}
                        onChange={(e) => {
                          const next = [...dayInputs] as [
                            string,
                            string,
                            string,
                            string,
                            string,
                          ];
                          next[idx] = e.target.value;
                          setDayInputs(next);
                        }}
                        placeholder="عدد الحصص"
                        className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:bg-white focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {formError && (
                <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800"
                >
                  {editingClass ? 'حفظ التعديل' : 'إضافة الفصل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-lg font-bold text-slate-900">حذف الفصل</h3>
            <p className="mt-2 text-sm text-slate-600">
              هل تريد حذف الفصل «{deleteTarget.name}» وإزالة ارتباطاته من المواد والمعلمين؟
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteClass(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="min-h-[44px] rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                حذف
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
