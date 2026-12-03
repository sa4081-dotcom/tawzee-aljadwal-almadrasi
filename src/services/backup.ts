import {
  PinnedSlot,
  SavedSchedule,
  ScheduleEntry,
  SchoolClass,
  Subject,
  Teacher,
  TeacherAssignment,
} from '../types/school';

export const BACKUP_SCHEMA_VERSION = 3;

export interface SchoolSettingsSnapshot {
  schoolName: string;
  educationDept: string;
  principalName: string;
  activitySlots: string[];
  allowMathInPeriod7?: boolean;
}

export interface ParsedSchoolBackup {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  savedSchedules: SavedSchedule[];
  pinnedSlots: PinnedSlot[];
  settings: SchoolSettingsSnapshot;
  exportedAt?: string;
}

function intColorToHex(colorValue: number): string {
  const rgb = colorValue & 0x00ffffff;
  return `#${rgb.toString(16).padStart(6, '0').toUpperCase()}`;
}

function hexColorToInt(hex: string): number {
  const cleaned = hex.trim().replace(/^#/, '');
  if (cleaned.length === 6) {
    const parsed = Number.parseInt(`FF${cleaned}`, 16);
    if (!Number.isNaN(parsed)) return parsed >>> 0;
  }
  return 0xff0f766e;
}

function normalizeSubjectColor(rawColor: unknown, rawColorValue: unknown): string {
  if (typeof rawColor === 'string' && rawColor.trim().length > 0) {
    const trimmed = rawColor.trim();
    if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) {
      return trimmed.toUpperCase();
    }
    if (/^[0-9A-Fa-f]{6}$/.test(trimmed)) {
      return `#${trimmed.toUpperCase()}`;
    }
  }
  if (typeof rawColorValue === 'number' && Number.isFinite(rawColorValue)) {
    return intColorToHex(rawColorValue);
  }
  return '#0F766E';
}

export function normalizeTeacherRecord(raw: unknown): Teacher | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  const id = String(t.id ?? '').trim();
  const name = String(t.name ?? '').trim();
  if (!id || !name) return null;

  const specialty = String(t.specialty ?? '');
  let assignments: TeacherAssignment[] = [];

  if (Array.isArray(t.assignments)) {
    assignments = t.assignments
      .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
      .map((a) => ({
        subjectId: String(a.subjectId ?? ''),
        classIds: Array.isArray(a.classIds)
          ? a.classIds.map((c) => String(c))
          : [],
      }))
      .filter((a) => a.subjectId.length > 0);
  } else {
    // ترحيل تلقائي من الصيغة القديمة (subjectIds + classIds)
    const oldSubjs = Array.isArray(t.subjectIds)
      ? t.subjectIds.map((s) => String(s))
      : [];
    const oldClasses = Array.isArray(t.classIds)
      ? t.classIds.map((c) => String(c))
      : [];
    assignments = oldSubjs
      .filter((sid) => sid.length > 0)
      .map((sid) => ({
        subjectId: sid,
        classIds: [...oldClasses],
      }));
  }

  const blockedSlots = Array.isArray(t.blockedSlots)
    ? t.blockedSlots
        .map((s) => String(s).trim())
        .filter((s) => s.length > 0)
    : [];

  return { id, name, specialty, assignments, blockedSlots };
}

export function normalizeClassRecord(raw: unknown): SchoolClass | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  const id = String(c.id ?? '').trim();
  const name = String(c.name ?? '').trim();
  if (!id || !name) return null;

  const stage = String(c.stage ?? '');
  const rawPeriods = Array.isArray(c.periodsPerDay)
    ? c.periodsPerDay.map((v) => {
        const n = typeof v === 'number' ? v : Number.parseInt(String(v), 10);
        return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
      })
    : [];
  while (rawPeriods.length < 5) rawPeriods.push(0);

  return {
    id,
    name,
    stage,
    periodsPerDay: [
      rawPeriods[0] ?? 0,
      rawPeriods[1] ?? 0,
      rawPeriods[2] ?? 0,
      rawPeriods[3] ?? 0,
      rawPeriods[4] ?? 0,
    ],
  };
}

export function normalizeSubjectRecord(raw: unknown): Subject | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const id = String(s.id ?? '').trim();
  const name = String(s.name ?? '').trim();
  if (!id || !name) return null;

  const color = normalizeSubjectColor(s.color, s.colorValue);
  const periodsPerClass: Record<string, number> = {};
  if (s.periodsPerClass && typeof s.periodsPerClass === 'object') {
    for (const [k, v] of Object.entries(
      s.periodsPerClass as Record<string, unknown>
    )) {
      const n = typeof v === 'number' ? v : Number.parseInt(String(v), 10);
      if (Number.isFinite(n) && n >= 0) {
        periodsPerClass[k] = Math.floor(n);
      }
    }
  }

  return { id, name, color, periodsPerClass };
}

export function normalizeSavedScheduleRecord(raw: unknown): SavedSchedule | null {
  if (!raw || typeof raw !== 'object') return null;
  const sch = raw as Record<string, unknown>;
  const id = String(sch.id ?? '').trim();
  if (!id) return null;

  let createdAt: string;
  if (typeof sch.createdAt === 'number' && Number.isFinite(sch.createdAt)) {
    createdAt = new Date(sch.createdAt).toISOString();
  } else if (typeof sch.createdAt === 'string' && sch.createdAt.trim()) {
    createdAt = sch.createdAt;
  } else {
    createdAt = new Date().toISOString();
  }

  const entries: ScheduleEntry[] = Array.isArray(sch.entries)
    ? sch.entries
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .map((e) => ({
          classId: String(e.classId ?? ''),
          dayIndex: Number(e.dayIndex) || 0,
          periodIndex: Number(e.periodIndex) || 0,
          subjectId: String(e.subjectId ?? ''),
          teacherId: String(e.teacherId ?? ''),
        }))
    : [];

  return {
    id,
    title: String(sch.title ?? 'جدول محفوظ'),
    createdAt,
    isPublished: sch.isPublished === true,
    entries,
  };
}

export function normalizePinnedSlotRecord(raw: unknown): PinnedSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const classId = String(p.classId ?? '').trim();
  const subjectId = String(p.subjectId ?? '').trim();
  const teacherId = String(p.teacherId ?? '').trim();
  if (!classId || !subjectId || !teacherId) return null;
  return {
    classId,
    dayIndex: Number(p.dayIndex) || 0,
    periodIndex: Number(p.periodIndex) || 0,
    subjectId,
    teacherId,
  };
}

/**
 * تصدير كافة بيانات المدرسة إلى نص JSON متوافق مع تطبيق Flutter
 */
export function encodeBackupJson(params: {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  savedSchedules: SavedSchedule[];
  pinnedSlots?: PinnedSlot[];
  settings: SchoolSettingsSnapshot;
}): string {
  const payload = {
    app: 'school_timetable',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    classes: params.classes.map((c) => ({
      id: c.id,
      name: c.name,
      stage: c.stage,
      periodsPerDay: [...c.periodsPerDay],
    })),
    subjects: params.subjects.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      colorValue: hexColorToInt(s.color),
      periodsPerClass: { ...s.periodsPerClass },
    })),
    teachers: params.teachers.map((t) => ({
      id: t.id,
      name: t.name,
      specialty: t.specialty,
      assignments: t.assignments.map((a) => ({
        subjectId: a.subjectId,
        classIds: [...a.classIds],
      })),
      blockedSlots: [...(t.blockedSlots ?? [])],
    })),
    savedSchedules: params.savedSchedules.map((sch) => ({
      id: sch.id,
      title: sch.title,
      createdAt: sch.createdAt,
      isPublished: sch.isPublished,
      entries: sch.entries.map((e) => ({ ...e })),
    })),
    pinnedSlots: (params.pinnedSlots ?? []).map((p) => ({ ...p })),
    settings: {
      schoolName: params.settings.schoolName,
      educationDept: params.settings.educationDept,
      principalName: params.settings.principalName,
      activitySlots: [...params.settings.activitySlots],
      allowMathInPeriod7: params.settings.allowMathInPeriod7 === true,
    },
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * قراءة والتحقق الصارم من ملف النسخة الاحتياطية قبل الكتابة فوق أي بيانات
 */
export function parseAndValidateBackup(rawJson: string): ParsedSchoolBackup {
  let decoded: unknown;
  try {
    decoded = JSON.parse(rawJson.trim());
  } catch {
    throw new Error('ملف النسخة الاحتياطية غير صالح (صيغة JSON غير صحيحة).');
  }

  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
    throw new Error('بنية ملف النسخة الاحتياطية غير صحيحة.');
  }

  const root = decoded as Record<string, unknown>;
  if (
    !Array.isArray(root.classes) ||
    !Array.isArray(root.subjects) ||
    !Array.isArray(root.teachers)
  ) {
    throw new Error('الملف لا يحتوي على بيانات فصول ومواد ومعلمين صالحة.');
  }

  const classes = root.classes
    .map(normalizeClassRecord)
    .filter((x): x is SchoolClass => x !== null);
  const subjects = root.subjects
    .map(normalizeSubjectRecord)
    .filter((x): x is Subject => x !== null);
  const teachers = root.teachers
    .map(normalizeTeacherRecord)
    .filter((x): x is Teacher => x !== null);
  const savedSchedules = Array.isArray(root.savedSchedules)
    ? root.savedSchedules
        .map(normalizeSavedScheduleRecord)
        .filter((x): x is SavedSchedule => x !== null)
    : [];
  const pinnedSlots = Array.isArray(root.pinnedSlots)
    ? root.pinnedSlots
        .map(normalizePinnedSlotRecord)
        .filter((x): x is PinnedSlot => x !== null)
    : [];

  const rawSettings =
    root.settings && typeof root.settings === 'object' && !Array.isArray(root.settings)
      ? (root.settings as Record<string, unknown>)
      : {};

  const activitySlots = Array.isArray(rawSettings.activitySlots)
    ? rawSettings.activitySlots
        .map((s) => String(s).trim())
        .filter((s) => s.length > 0)
    : [];

  return {
    classes,
    subjects,
    teachers,
    savedSchedules,
    pinnedSlots,
    settings: {
      schoolName: String(rawSettings.schoolName ?? ''),
      educationDept: String(rawSettings.educationDept ?? ''),
      principalName: String(rawSettings.principalName ?? ''),
      activitySlots,
      allowMathInPeriod7: rawSettings.allowMathInPeriod7 === true,
    },
    exportedAt:
      typeof root.exportedAt === 'string' ? root.exportedAt : undefined,
  };
}
