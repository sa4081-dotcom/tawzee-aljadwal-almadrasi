export const WEEK_DAYS = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
] as const;

export interface SchoolClass {
  id: string;
  name: string;
  stage: string;
  /** عدد الحصص لكل يوم من الأحد (0) إلى الخميس (4) */
  periodsPerDay: [number, number, number, number, number];
}

export interface Subject {
  id: string;
  name: string;
  color: string;
  /** عدد حصص المادة الأسبوعية لكل فصل على حدة */
  periodsPerClass: Record<string, number>;
}

export interface TeacherAssignment {
  subjectId: string;
  classIds: string[];
}

export interface Teacher {
  id: string;
  name: string;
  specialty: string;
  assignments: TeacherAssignment[];
  /** قائمة الحجب للمنتدبين: 'day:d' لحجب يوم كامل أو 'd-p' لحجب حصة محددة */
  blockedSlots?: string[];
}

export function isTeacherDayBlocked(
  teacher: Teacher,
  dayIndex: number
): boolean {
  return (teacher.blockedSlots ?? []).includes(`day:${dayIndex}`);
}

export function isTeacherSlotBlocked(
  teacher: Teacher,
  dayIndex: number,
  periodIndex: number
): boolean {
  const slots = teacher.blockedSlots ?? [];
  return (
    slots.includes(`day:${dayIndex}`) ||
    slots.includes(`${dayIndex}-${periodIndex}`)
  );
}

export function teacherTeaches(
  teacher: Teacher,
  subjectId: string,
  classId: string
): boolean {
  return teacher.assignments.some(
    (a) => a.subjectId === subjectId && a.classIds.includes(classId)
  );
}

export function getTeacherClassIds(teacher: Teacher): Set<string> {
  const set = new Set<string>();
  for (const a of teacher.assignments) {
    for (const cid of a.classIds) {
      set.add(cid);
    }
  }
  return set;
}

export interface ScheduleEntry {
  classId: string;
  dayIndex: number;
  periodIndex: number;
  subjectId: string;
  teacherId: string;
}

export interface PinnedSlot {
  classId: string;
  dayIndex: number;
  periodIndex: number;
  subjectId: string;
  teacherId: string;
}

export interface SavedSchedule {
  id: string;
  title: string;
  createdAt: string;
  isPublished: boolean;
  entries: ScheduleEntry[];
}

export interface ScheduleGenerationResult {
  success: boolean;
  entries: ScheduleEntry[];
  errorMessage?: string;
  warnings: string[];
}

export const SUBJECT_COLORS = [
  '#0F766E',
  '#0369A1',
  '#1D4ED8',
  '#6D28D9',
  '#BE185D',
  '#B91C1C',
  '#C2410C',
  '#B45309',
  '#15803D',
  '#4338CA',
] as const;

export function getClassWeeklyTotal(cls: SchoolClass): number {
  return cls.periodsPerDay.reduce((sum, n) => sum + n, 0);
}
