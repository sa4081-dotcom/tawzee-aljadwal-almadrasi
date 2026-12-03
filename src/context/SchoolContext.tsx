import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  PinnedSlot,
  SavedSchedule,
  ScheduleEntry,
  ScheduleGenerationResult,
  SchoolClass,
  Subject,
  Teacher,
} from '../types/school';
import { generateSchedule as runScheduler } from '../services/scheduler';
import {
  BACKUP_SCHEMA_VERSION,
  ParsedSchoolBackup,
  encodeBackupJson,
  normalizeClassRecord,
  normalizePinnedSlotRecord,
  normalizeSavedScheduleRecord,
  normalizeSubjectRecord,
  normalizeTeacherRecord,
} from '../services/backup';
import {
  getSavedActivitySlots,
  getSavedEducationDept,
  getSavedPrincipalName,
  getSavedSchoolName,
  setSavedActivitySlots,
  setSavedEducationDept,
  setSavedPrincipalName,
  setSavedSchoolName,
} from '../services/pdfExport';
import {
  isUsingInMemoryFallback,
  safeGetItem,
  safeSetItem,
  subscribeStorageModeChange,
} from '../services/safeStorage';

const STORAGE_KEY = 'school_timetable_app_v1';
const PRE_RESTORE_SNAPSHOT_KEY = 'school_timetable_pre_restore_snapshot_v1';
const SCHEMA_VERSION_KEY = 'school_timetable_schema_version_v1';

interface PersistedState {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  savedSchedules: SavedSchedule[];
  pinnedSlots: PinnedSlot[];
  allowMathInPeriod7: boolean;
}

interface SchoolContextValue {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  savedSchedules: SavedSchedule[];
  pinnedSlots: PinnedSlot[];
  allowMathInPeriod7: boolean;
  currentEntries: ScheduleEntry[];
  lastWarnings: string[];
  lastError: string | null;
  activeScheduleId: string | null;
  isInMemoryMode: boolean;

  addClass: (data: Omit<SchoolClass, 'id'>) => void;
  updateClass: (updated: SchoolClass) => void;
  deleteClass: (id: string) => void;

  addSubject: (data: Omit<Subject, 'id'>) => void;
  updateSubject: (updated: Subject) => void;
  deleteSubject: (id: string) => void;

  addTeacher: (data: Omit<Teacher, 'id'>) => void;
  updateTeacher: (updated: Teacher) => void;
  deleteTeacher: (id: string) => void;

  toggleTeacherBlockDay: (teacherId: string, dayIndex: number) => void;
  toggleTeacherBlockPeriod: (
    teacherId: string,
    dayIndex: number,
    periodIndex: number,
    dayPeriodCount?: number
  ) => void;
  clearTeacherBlocks: (teacherId: string) => void;

  pinSlot: (slot: PinnedSlot) => void;
  unpinSlot: (classId: string, dayIndex: number, periodIndex: number) => void;
  clearAllPins: () => void;
  setAllowMathInPeriod7: (allow: boolean) => void;

  generateSchedule: () => ScheduleGenerationResult;
  saveCurrentSchedule: (publish: boolean, customTitle?: string) => SavedSchedule;
  loadSavedSchedule: (schedule: SavedSchedule) => void;
  deleteSavedSchedule: (id: string) => void;
  clearError: () => void;

  exportBackupJson: () => string;
  restoreBackup: (backup: ParsedSchoolBackup) => void;
}

const SchoolContext = createContext<SchoolContextValue | null>(null);

function createId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function loadInitialState(): PersistedState {
  let raw: string | null = null;
  try {
    raw = safeGetItem(STORAGE_KEY);
    if (!raw) {
      return {
        classes: [],
        subjects: [],
        teachers: [],
        savedSchedules: [],
        pinnedSlots: [],
        allowMathInPeriod7: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedState>;

    const classes = Array.isArray(parsed.classes)
      ? parsed.classes
          .map(normalizeClassRecord)
          .filter((x): x is SchoolClass => x !== null)
      : [];

    const subjects = Array.isArray(parsed.subjects)
      ? parsed.subjects
          .map(normalizeSubjectRecord)
          .filter((x): x is Subject => x !== null)
      : [];

    const teachers = Array.isArray(parsed.teachers)
      ? parsed.teachers
          .map(normalizeTeacherRecord)
          .filter((x): x is Teacher => x !== null)
      : [];

    const savedSchedules = Array.isArray(parsed.savedSchedules)
      ? parsed.savedSchedules
          .map(normalizeSavedScheduleRecord)
          .filter((x): x is SavedSchedule => x !== null)
      : [];

    const pinnedSlots = Array.isArray(parsed.pinnedSlots)
      ? parsed.pinnedSlots
          .map(normalizePinnedSlotRecord)
          .filter((x): x is PinnedSlot => x !== null)
      : [];

    return {
      classes,
      subjects,
      teachers,
      savedSchedules,
      pinnedSlots,
      allowMathInPeriod7: parsed.allowMathInPeriod7 === true,
    };
  } catch {
    try {
      if (raw && raw.trim().length > 0) {
        safeSetItem('school_timetable_corrupt_raw_backup_v1', raw);
      }
    } catch {
      // تجاهل أخطاء التخزين
    }
    return {
      classes: [],
      subjects: [],
      teachers: [],
      savedSchedules: [],
      pinnedSlots: [],
      allowMathInPeriod7: false,
    };
  }
}

export function SchoolProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [currentEntries, setCurrentEntries] = useState<ScheduleEntry[]>(() => {
    const init = loadInitialState();
    const pub =
      init.savedSchedules.find((s) => s.isPublished) ?? init.savedSchedules[0];
    return pub ? pub.entries : [];
  });
  const [activeScheduleId, setActiveScheduleId] = useState<string | null>(() => {
    const init = loadInitialState();
    const pub =
      init.savedSchedules.find((s) => s.isPublished) ?? init.savedSchedules[0];
    return pub ? pub.id : null;
  });
  const [lastWarnings, setLastWarnings] = useState<string[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const [isInMemoryMode, setIsInMemoryMode] = useState<boolean>(() =>
    isUsingInMemoryFallback()
  );

  useEffect(() => {
    setIsInMemoryMode(isUsingInMemoryFallback());
    return subscribeStorageModeChange(() => {
      setIsInMemoryMode(isUsingInMemoryFallback());
    });
  }, []);

  useEffect(() => {
    try {
      safeSetItem(STORAGE_KEY, JSON.stringify(state));
      safeSetItem(SCHEMA_VERSION_KEY, String(BACKUP_SCHEMA_VERSION));
    } catch {
      // تجاهل أخطاء مساحة التخزين إن وجدت
    }
  }, [state]);

  const addClass = (data: Omit<SchoolClass, 'id'>) => {
    const newClass: SchoolClass = { ...data, id: createId() };
    setState((prev) => ({ ...prev, classes: [...prev.classes, newClass] }));
  };

  const updateClass = (updated: SchoolClass) => {
    setState((prev) => ({
      ...prev,
      classes: prev.classes.map((c) => (c.id === updated.id ? updated : c)),
    }));
  };

  const deleteClass = (id: string) => {
    setState((prev) => ({
      ...prev,
      classes: prev.classes.filter((c) => c.id !== id),
      subjects: prev.subjects.map((s) => {
        if (!(id in s.periodsPerClass)) return s;
        const nextPeriods = { ...s.periodsPerClass };
        delete nextPeriods[id];
        return { ...s, periodsPerClass: nextPeriods };
      }),
      teachers: prev.teachers.map((t) => ({
        ...t,
        assignments: t.assignments.map((a) => ({
          ...a,
          classIds: a.classIds.filter((cid) => cid !== id),
        })),
      })),
      pinnedSlots: prev.pinnedSlots.filter((p) => p.classId !== id),
    }));
  };

  const addSubject = (data: Omit<Subject, 'id'>) => {
    const newSubj: Subject = { ...data, id: createId() };
    setState((prev) => ({ ...prev, subjects: [...prev.subjects, newSubj] }));
  };

  const updateSubject = (updated: Subject) => {
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => (s.id === updated.id ? updated : s)),
    }));
  };

  const deleteSubject = (id: string) => {
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.filter((s) => s.id !== id),
      teachers: prev.teachers.map((t) => ({
        ...t,
        assignments: t.assignments.filter((a) => a.subjectId !== id),
      })),
      pinnedSlots: prev.pinnedSlots.filter((p) => p.subjectId !== id),
    }));
  };

  const addTeacher = (data: Omit<Teacher, 'id'>) => {
    const newTeacher: Teacher = {
      ...data,
      id: createId(),
      blockedSlots: data.blockedSlots ?? [],
    };
    setState((prev) => ({
      ...prev,
      teachers: [...prev.teachers, newTeacher],
    }));
  };

  const updateTeacher = (updated: Teacher) => {
    setState((prev) => ({
      ...prev,
      teachers: prev.teachers.map((t) => (t.id === updated.id ? updated : t)),
    }));
  };

  const deleteTeacher = (id: string) => {
    setState((prev) => ({
      ...prev,
      teachers: prev.teachers.filter((t) => t.id !== id),
      pinnedSlots: prev.pinnedSlots.filter((p) => p.teacherId !== id),
    }));
  };

  const toggleTeacherBlockDay = (teacherId: string, dayIndex: number) => {
    const dayKey = `day:${dayIndex}`;
    setState((prev) => ({
      ...prev,
      teachers: prev.teachers.map((t) => {
        if (t.id !== teacherId) return t;
        const curr = new Set(t.blockedSlots ?? []);
        if (curr.has(dayKey)) {
          curr.delete(dayKey);
          for (const k of [...curr]) {
            if (k.startsWith(`${dayIndex}-`)) curr.delete(k);
          }
        } else {
          curr.add(dayKey);
          for (const k of [...curr]) {
            if (k.startsWith(`${dayIndex}-`)) curr.delete(k);
          }
        }
        return { ...t, blockedSlots: [...curr] };
      }),
    }));
  };

  const toggleTeacherBlockPeriod = (
    teacherId: string,
    dayIndex: number,
    periodIndex: number,
    dayPeriodCount = 7
  ) => {
    const dayKey = `day:${dayIndex}`;
    const slotKey = `${dayIndex}-${periodIndex}`;
    setState((prev) => ({
      ...prev,
      teachers: prev.teachers.map((t) => {
        if (t.id !== teacherId) return t;
        const curr = new Set(t.blockedSlots ?? []);
        if (curr.has(dayKey)) {
          curr.delete(dayKey);
          for (let p = 0; p < dayPeriodCount; p++) {
            if (p !== periodIndex) curr.add(`${dayIndex}-${p}`);
          }
        } else if (curr.has(slotKey)) {
          curr.delete(slotKey);
        } else {
          curr.add(slotKey);
        }
        return { ...t, blockedSlots: [...curr] };
      }),
    }));
  };

  const clearTeacherBlocks = (teacherId: string) => {
    setState((prev) => ({
      ...prev,
      teachers: prev.teachers.map((t) =>
        t.id === teacherId ? { ...t, blockedSlots: [] } : t
      ),
    }));
  };

  const pinSlot = (slot: PinnedSlot) => {
    setState((prev) => ({
      ...prev,
      pinnedSlots: [
        ...prev.pinnedSlots.filter(
          (p) =>
            !(
              p.classId === slot.classId &&
              p.dayIndex === slot.dayIndex &&
              p.periodIndex === slot.periodIndex
            )
        ),
        slot,
      ],
    }));
  };

  const unpinSlot = (
    classId: string,
    dayIndex: number,
    periodIndex: number
  ) => {
    setState((prev) => ({
      ...prev,
      pinnedSlots: prev.pinnedSlots.filter(
        (p) =>
          !(
            p.classId === classId &&
            p.dayIndex === dayIndex &&
            p.periodIndex === periodIndex
          )
      ),
    }));
  };

  const clearAllPins = () => {
    setState((prev) => ({ ...prev, pinnedSlots: [] }));
  };

  const setAllowMathInPeriod7 = (allow: boolean) => {
    setState((prev) => ({ ...prev, allowMathInPeriod7: allow }));
  };

  const generateSchedule = (): ScheduleGenerationResult => {
    const result = runScheduler(state.classes, state.subjects, state.teachers, {
      pinnedSlots: state.pinnedSlots,
      allowMathInPeriod7: state.allowMathInPeriod7,
    });
    if (result.success) {
      setCurrentEntries(result.entries);
      setLastWarnings(result.warnings);
      setLastError(null);
      setActiveScheduleId(null);
    } else {
      setLastError(result.errorMessage ?? 'تعذر توزيع الجدول.');
      setLastWarnings([]);
    }
    return result;
  };

  const saveCurrentSchedule = (
    publish: boolean,
    customTitle?: string
  ): SavedSchedule => {
    const now = new Date();
    const formattedDate = now.toLocaleDateString('ar-SA');
    const formattedTime = now.toLocaleTimeString('ar-SA', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const newSchedule: SavedSchedule = {
      id: createId(),
      title:
        customTitle?.trim() ||
        (publish
          ? `الجدول المنشور (${formattedDate})`
          : `مسودة جدول (${formattedTime})`),
      createdAt: now.toISOString(),
      isPublished: publish,
      entries: [...currentEntries],
    };

    setState((prev) => ({
      ...prev,
      savedSchedules: [
        newSchedule,
        ...prev.savedSchedules.map((s) =>
          publish ? { ...s, isPublished: false } : s
        ),
      ],
    }));
    setActiveScheduleId(newSchedule.id);
    return newSchedule;
  };

  const loadSavedSchedule = (schedule: SavedSchedule) => {
    setCurrentEntries([...schedule.entries]);
    setActiveScheduleId(schedule.id);
    setLastError(null);
    setLastWarnings([]);
  };

  const deleteSavedSchedule = (id: string) => {
    setState((prev) => ({
      ...prev,
      savedSchedules: prev.savedSchedules.filter((s) => s.id !== id),
    }));
    if (activeScheduleId === id) {
      setActiveScheduleId(null);
    }
  };

  const clearError = () => setLastError(null);

  const exportBackupJson = (): string => {
    return encodeBackupJson({
      classes: state.classes,
      subjects: state.subjects,
      teachers: state.teachers,
      savedSchedules: state.savedSchedules,
      pinnedSlots: state.pinnedSlots,
      settings: {
        schoolName: getSavedSchoolName(),
        educationDept: getSavedEducationDept(),
        principalName: getSavedPrincipalName(),
        activitySlots: getSavedActivitySlots(),
        allowMathInPeriod7: state.allowMathInPeriod7,
      },
    });
  };

  const restoreBackup = (backup: ParsedSchoolBackup) => {
    try {
      if (
        state.classes.length > 0 ||
        state.subjects.length > 0 ||
        state.teachers.length > 0 ||
        state.savedSchedules.length > 0
      ) {
        safeSetItem(PRE_RESTORE_SNAPSHOT_KEY, exportBackupJson());
      }
    } catch {
      // المتابعة حتى لو تعذر حفظ نسخة الأمان المسبقة
    }

    setSavedSchoolName(backup.settings.schoolName);
    setSavedEducationDept(backup.settings.educationDept);
    setSavedPrincipalName(backup.settings.principalName);
    setSavedActivitySlots(backup.settings.activitySlots);

    const nextState: PersistedState = {
      classes: backup.classes,
      subjects: backup.subjects,
      teachers: backup.teachers,
      savedSchedules: backup.savedSchedules,
      pinnedSlots: backup.pinnedSlots ?? [],
      allowMathInPeriod7: backup.settings.allowMathInPeriod7 === true,
    };

    try {
      safeSetItem(STORAGE_KEY, JSON.stringify(nextState));
      safeSetItem(SCHEMA_VERSION_KEY, String(BACKUP_SCHEMA_VERSION));
    } catch {
      // تجاهل أخطاء مساحة التخزين إن وجدت
    }

    setState(nextState);
    const pub =
      backup.savedSchedules.find((s) => s.isPublished) ??
      backup.savedSchedules[0];
    setCurrentEntries(pub ? [...pub.entries] : []);
    setActiveScheduleId(pub ? pub.id : null);
    setLastError(null);
    setLastWarnings([]);
  };

  return (
    <SchoolContext.Provider
      value={{
        classes: state.classes,
        subjects: state.subjects,
        teachers: state.teachers,
        savedSchedules: state.savedSchedules,
        pinnedSlots: state.pinnedSlots,
        allowMathInPeriod7: state.allowMathInPeriod7,
        currentEntries,
        lastWarnings,
        lastError,
        activeScheduleId,
        isInMemoryMode,
        addClass,
        updateClass,
        deleteClass,
        addSubject,
        updateSubject,
        deleteSubject,
        addTeacher,
        updateTeacher,
        deleteTeacher,
        toggleTeacherBlockDay,
        toggleTeacherBlockPeriod,
        clearTeacherBlocks,
        pinSlot,
        unpinSlot,
        clearAllPins,
        setAllowMathInPeriod7,
        generateSchedule,
        saveCurrentSchedule,
        loadSavedSchedule,
        deleteSavedSchedule,
        clearError,
        exportBackupJson,
        restoreBackup,
      }}
    >
      {children}
    </SchoolContext.Provider>
  );
}

export function useSchool() {
  const ctx = useContext(SchoolContext);
  if (!ctx) {
    throw new Error('useSchool must be used inside SchoolProvider');
  }
  return ctx;
}
