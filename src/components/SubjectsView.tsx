import React, { useState } from 'react';
import { Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { SUBJECT_COLORS, Subject } from '../types/school';

export function SubjectsView() {
  const { classes, subjects, addSubject, updateSubject, deleteSubject } =
    useSchool();
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);

  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(SUBJECT_COLORS[0]);
  const [classInputs, setClassInputs] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = subjects.filter((s) => {
    const q = search.trim();
    return !q || s.name.includes(q);
  });

  const openAdd = () => {
    setEditingSubject(null);
    setName('');
    setColor(SUBJECT_COLORS[0]);
    const initial: Record<string, string> = {};
    for (const c of classes) initial[c.id] = '';
    setClassInputs(initial);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEdit = (subj: Subject) => {
    setEditingSubject(subj);
    setName(subj.name);
    setColor(subj.color);
    const initial: Record<string, string> = {};
    for (const c of classes) {
      initial[c.id] =
        c.id in subj.periodsPerClass ? String(subj.periodsPerClass[c.id]) : '';
    }
    setClassInputs(initial);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('يرجى إدخال اسم المادة.');
      return;
    }

    const periodsPerClass: Record<string, number> = {};
    for (const cls of classes) {
      const raw = (classInputs[cls.id] ?? '').trim();
      if (raw === '') {
        periodsPerClass[cls.id] = 0;
        continue;
      }
      const num = Number(raw);
      if (!Number.isInteger(num) || num < 0) {
        setFormError(`عدد الحصص للفصل «${cls.name}» غير صالح.`);
        return;
      }
      periodsPerClass[cls.id] = num;
    }

    if (editingSubject) {
      updateSubject({
        ...editingSubject,
        name: name.trim(),
        color,
        periodsPerClass,
      });
    } else {
      addSubject({
        name: name.trim(),
        color,
        periodsPerClass,
      });
    }
    setIsModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">المواد الدراسية</h2>
          <p className="mt-1 text-sm text-slate-600">
            أضف المواد واختر لون كل مادة وحدد عدد حصصها الأسبوعية لكل فصل على حدة.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>إضافة مادة</span>
        </button>
      </div>

      {subjects.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم المادة..."
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-10 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
          />
        </div>
      )}

      {subjects.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <h3 className="text-lg font-bold text-slate-900">لا توجد مواد مسجلة</h3>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
            أضف المواد الدراسية وحدد عدد حصص كل مادة في كل فصل حسب خطتك الدراسية.
          </p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة أول مادة</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          لا توجد مواد مطابقة للبحث.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((subj) => {
            const total = Object.values(subj.periodsPerClass).reduce(
              (a, b) => a + b,
              0
            );
            return (
              <div
                key={subj.id}
                className="rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="h-5 w-5 shrink-0 rounded-md"
                      style={{ backgroundColor: subj.color }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <h3 className="truncate text-lg font-bold text-slate-900">
                        {subj.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                        الإجمالي عبر الفصول: {total} حصة
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(subj)}
                      aria-label={`تعديل ${subj.name}`}
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(subj)}
                      aria-label={`حذف ${subj.name}`}
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-red-600 transition-colors hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {classes.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600 tabular-nums">
                      {classes.map((cls) => (
                        <span key={cls.id}>
                          {cls.name}:{' '}
                          <strong className="font-semibold text-slate-900">
                            {subj.periodsPerClass[cls.id] ?? 0}
                          </strong>{' '}
                          حصة
                        </span>
                      ))}
                    </div>
                  </div>
                )}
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
                {editingSubject ? 'تعديل المادة' : 'إضافة مادة جديدة'}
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

            <form onSubmit={handleSubmit} className="mt-4 space-y-5">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  اسم المادة
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: الرياضيات"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-2 text-sm font-medium text-slate-700">
                  لون المادة
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {SUBJECT_COLORS.map((c) => {
                    const active = color === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColor(c)}
                        aria-label={`اختيار اللون ${c}`}
                        className={`flex h-10 w-10 items-center justify-center rounded-xl transition-transform ${
                          active ? 'ring-2 ring-slate-900 ring-offset-2' : ''
                        }`}
                        style={{ backgroundColor: c }}
                      >
                        {active && <Check className="h-4 w-4 text-white" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 text-sm font-semibold text-slate-800">
                  عدد حصص المادة لكل فصل على حدة
                </div>
                {classes.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                    لم تتم إضافة فصول بعد. يمكنك إضافة الفصول ثم تعديل حصص المادة لكل فصل لاحقاً.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {classes.map((cls) => (
                      <div
                        key={cls.id}
                        className="flex items-center justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-slate-800">
                            {cls.name}
                          </div>
                          <div className="text-xs text-slate-500">{cls.stage}</div>
                        </div>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={classInputs[cls.id] ?? ''}
                          onChange={(e) =>
                            setClassInputs((prev) => ({
                              ...prev,
                              [cls.id]: e.target.value,
                            }))
                          }
                          placeholder="0"
                          className="min-h-[44px] w-28 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:bg-white focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}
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
                  {editingSubject ? 'حفظ التعديل' : 'إضافة المادة'}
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
            <h3 className="text-lg font-bold text-slate-900">حذف المادة</h3>
            <p className="mt-2 text-sm text-slate-600">
              هل تريد حذف مادة «{deleteTarget.name}» وإزالتها من المعلمين؟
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
                  deleteSubject(deleteTarget.id);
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
