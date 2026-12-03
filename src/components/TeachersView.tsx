import React, { useState } from 'react';
import { ChevronLeft, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { Teacher, TeacherAssignment } from '../types/school';

interface TeachersViewProps {
  onSelectTeacher: (teacherId: string) => void;
}

interface DraftAssignment {
  subjectId: string | null;
  classIds: string[];
}

export function TeachersView({ onSelectTeacher }: TeachersViewProps) {
  const { teachers, subjects, classes, addTeacher, updateTeacher, deleteTeacher } =
    useSchool();

  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Teacher | null>(null);

  const [name, setName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [draftAssignments, setDraftAssignments] = useState<DraftAssignment[]>(
    []
  );
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = teachers.filter((t) => {
    const q = search.trim();
    if (!q) return true;
    return t.name.includes(q) || t.specialty.includes(q);
  });

  const openAdd = () => {
    setEditingTeacher(null);
    setName('');
    setSpecialty('');
    setDraftAssignments([]);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEdit = (teacher: Teacher) => {
    setEditingTeacher(teacher);
    setName(teacher.name);
    setSpecialty(teacher.specialty);
    setDraftAssignments(
      teacher.assignments.map((a) => ({
        subjectId: a.subjectId,
        classIds: [...a.classIds],
      }))
    );
    setFormError(null);
    setIsModalOpen(true);
  };

  const addAssignmentCard = () => {
    setFormError(null);
    setDraftAssignments((prev) => [...prev, { subjectId: null, classIds: [] }]);
  };

  const removeAssignmentCard = (index: number) => {
    setFormError(null);
    setDraftAssignments((prev) => prev.filter((_, i) => i !== index));
  };

  const selectAssignmentSubject = (index: number, subjectId: string) => {
    setFormError(null);
    setDraftAssignments((prev) =>
      prev.map((item, i) =>
        i === index ? { ...item, subjectId } : item
      )
    );
  };

  const toggleAssignmentClass = (index: number, classId: string) => {
    setFormError(null);
    setDraftAssignments((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        const exists = item.classIds.includes(classId);
        return {
          ...item,
          classIds: exists
            ? item.classIds.filter((c) => c !== classId)
            : [...item.classIds, classId],
        };
      })
    );
  };

  const addButtonLabel =
    draftAssignments.length === 0
      ? 'إضافة مادة'
      : draftAssignments.length === 1
        ? 'إضافة مادة ثانية'
        : 'إضافة مادة أخرى';

  const hasMoreSubjects = subjects.some(
    (s) => !draftAssignments.some((d) => d.subjectId === s.id)
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('يرجى إدخال اسم المعلم.');
      return;
    }
    if (!specialty.trim()) {
      setFormError('يرجى إدخال تخصص المعلم.');
      return;
    }
    if (draftAssignments.length === 0) {
      setFormError('اضغط على «إضافة مادة» لتحديد تكليف واحد على الأقل للمعلم.');
      return;
    }

    const finalAssignments: TeacherAssignment[] = [];
    for (let i = 0; i < draftAssignments.length; i++) {
      const draft = draftAssignments[i];
      if (!draft.subjectId) {
        setFormError(`يرجى اختيار المادة في البطاقة رقم ${i + 1} أو حذفها.`);
        return;
      }
      if (draft.classIds.length === 0) {
        const subjName =
          subjects.find((s) => s.id === draft.subjectId)?.name ?? 'المحددة';
        setFormError(`يرجى اختيار فصل واحد على الأقل لمادة «${subjName}».`);
        return;
      }
      finalAssignments.push({
        subjectId: draft.subjectId,
        classIds: [...draft.classIds],
      });
    }

    if (editingTeacher) {
      updateTeacher({
        ...editingTeacher,
        name: name.trim(),
        specialty: specialty.trim(),
        assignments: finalAssignments,
      });
    } else {
      addTeacher({
        name: name.trim(),
        specialty: specialty.trim(),
        assignments: finalAssignments,
      });
    }
    setIsModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">المعلمون</h2>
          <p className="mt-1 text-sm text-slate-600">
            سجل المعلمين وحدد تكليفات كل معلم (كل مادة مع الفصول الخاصة بها فقط). اضغط على أي معلم لعرض صفحته الخاصة.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>إضافة معلم</span>
        </button>
      </div>

      {teachers.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم المعلم أو التخصص..."
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-10 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
          />
        </div>
      )}

      {teachers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <h3 className="text-lg font-bold text-slate-900">لا يوجد معلمون مسجلون</h3>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
            أضف المعلمين وحدد لكل معلم مواده والفصول الخاصة بكل مادة على حدة.
          </p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة أول معلم</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          لا يوجد معلمون مطابقون للبحث.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((teacher) => (
            <div
              key={teacher.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onSelectTeacher(teacher.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-right"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-base font-bold text-teal-800">
                    {teacher.name.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold text-slate-900">
                      {teacher.name}
                    </h3>
                    <p className="truncate text-xs text-slate-500">
                      {teacher.specialty}
                    </p>
                    {(teacher.blockedSlots?.length ?? 0) > 0 && (
                      <p className="mt-0.5 text-[11px] font-semibold text-slate-600">
                        منتدب · مواضع محجوبة: {teacher.blockedSlots?.length}
                      </p>
                    )}
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(teacher)}
                    aria-label={`تعديل ${teacher.name}`}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(teacher)}
                    aria-label={`حذف ${teacher.name}`}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                {teacher.assignments.length === 0 ? (
                  <p className="text-slate-400">لا توجد تكليفات مضافة.</p>
                ) : (
                  teacher.assignments.map((assign) => {
                    const subj = subjects.find((s) => s.id === assign.subjectId);
                    const clsNames = assign.classIds
                      .map((cid) => classes.find((c) => c.id === cid)?.name)
                      .filter(Boolean)
                      .join('، ');
                    return (
                      <div key={assign.subjectId} className="flex items-start gap-2">
                        <span
                          className="mt-1 h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{ backgroundColor: subj?.color ?? '#0F766E' }}
                        />
                        <div>
                          <span className="font-semibold text-slate-800">
                            {subj?.name ?? 'مادة'}:{' '}
                          </span>
                          <span>{clsNames || 'بدون فصول'}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                onClick={() => onSelectTeacher(teacher.id)}
                className="mt-3 inline-flex min-h-[40px] items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                <span>فتح صفحة المعلم</span>
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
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
                {editingTeacher ? 'تعديل بيانات المعلم' : 'إضافة معلم جديد'}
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
                  اسم المعلم
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: أ. محمد الأحمد"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  التخصص
                </label>
                <input
                  type="text"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="مثال: رياضيات وعلوم"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="space-y-3">
                <div className="text-sm font-semibold text-slate-800">
                  تكليفات المعلم (كل مادة مع الفصول الخاصة بها)
                </div>

                {subjects.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                    أضف المواد أولاً من شاشة المواد.
                  </p>
                ) : (
                  <>
                    {draftAssignments.map((draft, idx) => {
                      const usedElsewhere = new Set(
                        draftAssignments
                          .filter((_, i) => i !== idx)
                          .map((d) => d.subjectId)
                          .filter((id): id is string => Boolean(id))
                      );
                      const availableSubjects = subjects.filter(
                        (s) => !usedElsewhere.has(s.id)
                      );
                      const chosenSubject = draft.subjectId
                        ? subjects.find((s) => s.id === draft.subjectId)
                        : null;

                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              {chosenSubject && (
                                <span
                                  className="h-3.5 w-3.5 shrink-0 rounded-xs"
                                  style={{ backgroundColor: chosenSubject.color }}
                                />
                              )}
                              <span className="text-sm font-bold text-slate-900">
                                {chosenSubject
                                  ? chosenSubject.name
                                  : 'اختر مادة واحدة'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeAssignmentCard(idx)}
                              aria-label="حذف هذه المادة"
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>حذف المادة</span>
                            </button>
                          </div>

                          {!chosenSubject ? (
                            <div className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                              {availableSubjects.length === 0 ? (
                                <div className="p-3 text-xs text-slate-500">
                                  تمت إضافة جميع المواد المتاحة.
                                </div>
                              ) : (
                                availableSubjects.map((subj) => (
                                  <button
                                    key={subj.id}
                                    type="button"
                                    onClick={() =>
                                      selectAssignmentSubject(idx, subj.id)
                                    }
                                    className="flex min-h-[44px] w-full items-center justify-between px-3.5 py-2 text-right text-sm text-slate-800 transition-colors hover:bg-slate-50"
                                  >
                                    <span className="flex items-center gap-2.5">
                                      <span
                                        className="h-3 w-3 rounded-xs"
                                        style={{ backgroundColor: subj.color }}
                                      />
                                      <span className="font-medium">
                                        {subj.name}
                                      </span>
                                    </span>
                                    <ChevronLeft className="h-4 w-4 text-slate-400" />
                                  </button>
                                ))
                              )}
                            </div>
                          ) : (
                            <div className="mt-3 border-t border-slate-200 pt-3">
                              <div className="mb-2 text-xs font-semibold text-slate-700">
                                اختر الفصول الخاصة بمادة «{chosenSubject.name}»:
                              </div>
                              {classes.length === 0 ? (
                                <p className="text-xs text-slate-500">
                                  لا توجد فصول مسجلة بعد.
                                </p>
                              ) : (
                                <div className="space-y-1.5">
                                  {classes.map((cls) => {
                                    const checked = draft.classIds.includes(
                                      cls.id
                                    );
                                    return (
                                      <label
                                        key={cls.id}
                                        className="flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-lg bg-white px-3 py-2 text-sm text-slate-800 hover:bg-slate-50"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() =>
                                            toggleAssignmentClass(idx, cls.id)
                                          }
                                          className="h-4 w-4 accent-teal-700"
                                        />
                                        <span>
                                          {cls.name}{' '}
                                          <span className="text-xs text-slate-500">
                                            ({cls.stage})
                                          </span>
                                        </span>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {hasMoreSubjects && (
                      <button
                        type="button"
                        onClick={addAssignmentCard}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-teal-700 bg-teal-50/40 px-4 py-2 text-sm font-semibold text-teal-800 transition-colors hover:bg-teal-50"
                      >
                        <Plus className="h-4 w-4" />
                        <span>{addButtonLabel}</span>
                      </button>
                    )}
                  </>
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
                  {editingTeacher ? 'حفظ التعديل' : 'إضافة المعلم'}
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
            <h3 className="text-lg font-bold text-slate-900">حذف المعلم</h3>
            <p className="mt-2 text-sm text-slate-600">
              هل تريد حذف المعلم «{deleteTarget.name}»؟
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
                  deleteTeacher(deleteTarget.id);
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
