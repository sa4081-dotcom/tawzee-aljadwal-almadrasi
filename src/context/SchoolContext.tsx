import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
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
  safeRemoveItem,
  safeSetItem,
  subscribeStorageModeChange,
} from '../services/safeStorage';
import { supabase } from '../services/supabaseClient';
import {
  DEFAULT_MANAGER_NAME,
  FullCloudSchoolPayload,
  UserProfile,
  ensureCloudSchemaInitialized,
  fetchAllCloudSchoolData,
  pushAllCloudSchoolData,
  updateUserProfileInCloud,
} from '../services/cloudSync';

const STORAGE_KEY = 'school_timetable_app_v1';
const PRE_RESTORE_SNAPSHOT_KEY = 'school_timetable_pre_restore_snapshot_v1';
const SCHEMA_VERSION_KEY = 'school_timetable_schema_version_v1';
const LEGACY_BACKUP_KEY = 'school_timetable_legacy_backup_v1';
const LEGACY_MIGRATED_OWNER_KEY = 'school_timetable_legacy_migrated_owner_v1';

const getUserCacheKey = (userId: string) =>
  `school_timetable_cloud_cache_v1_${userId}`;
const getUserPendingSyncKey = (userId: string) =>
  `school_timetable_pending_sync_v1_${userId}`;

interface PersistedState {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  savedSchedules: SavedSchedule[];
  pinnedSlots: PinnedSlot[];
  allowMathInPeriod7: boolean;
}

interface CachedCloudSnapshot extends PersistedState {
  schoolName: string;
  educationDept: string;
  principalName: string;
  activitySlots: string[];
  profile?: UserProfile;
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

  // حالة الدخول والمزامنة السحابية
  authUser: User | null;
  authSession: Session | null;
  authLoading: boolean;
  isPasswordRecovery: boolean;
  clearPasswordRecovery: () => void;
  profile: UserProfile | null;
  schoolName: string;
  educationDept: string;
  principalName: string;
  activitySlots: string[];
  isOnline: boolean;
  pendingSync: boolean;
  isSyncing: boolean;
  cloudSchemaMissing: boolean;
  syncIssue: boolean;

  saveProfile: (data: {
    fullName: string;
    schoolName: string;
  }) => Promise<{ ok: boolean; message: string }>;
  saveSchoolHeader: (data: {
    schoolName?: string;
    educationDept?: string;
    principalName?: string;
    activitySlots?: string[];
  }) => void;
  retryCloudSync: () => Promise<void>;
  signOut: () => Promise<void>;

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

const EMPTY_STATE: PersistedState = {
  classes: [],
  subjects: [],
  teachers: [],
  savedSchedules: [],
  pinnedSlots: [],
  allowMathInPeriod7: false,
};

function createId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function hasAnySchoolData(state: PersistedState): boolean {
  return (
    state.classes.length > 0 ||
    state.subjects.length > 0 ||
    state.teachers.length > 0 ||
    state.savedSchedules.length > 0 ||
    state.pinnedSlots.length > 0
  );
}

function parsePersistedStateFromKey(storageKey: string): PersistedState {
  let raw: string | null = null;
  try {
    raw = safeGetItem(storageKey);
    if (!raw) return { ...EMPTY_STATE };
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
      if (raw && raw.trim().length > 0 && storageKey === STORAGE_KEY) {
        safeSetItem('school_timetable_corrupt_raw_backup_v1', raw);
      }
    } catch {
      // تجاهل أخطاء التخزين
    }
    return { ...EMPTY_STATE };
  }
}

function loadUserCache(userId: string): CachedCloudSnapshot | null {
  try {
    const raw = safeGetItem(getUserCacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedCloudSnapshot>;
    const normalized = parsePersistedStateFromKey(getUserCacheKey(userId));
    return {
      ...normalized,
      schoolName: String(parsed.schoolName ?? ''),
      educationDept: String(parsed.educationDept ?? ''),
      principalName: String(parsed.principalName ?? ''),
      activitySlots: Array.isArray(parsed.activitySlots)
        ? parsed.activitySlots.filter((x): x is string => typeof x === 'string')
        : [],
      profile: parsed.profile,
    };
  } catch {
    return null;
  }
}

function saveUserCache(userId: string, snapshot: CachedCloudSnapshot): void {
  try {
    safeSetItem(getUserCacheKey(userId), JSON.stringify(snapshot));
  } catch {
    // تجاهل أخطاء التخزين
  }
}

function backupLegacyRawIfNeeded(): void {
  try {
    const existingBackup = safeGetItem(LEGACY_BACKUP_KEY);
    if (existingBackup) return;
    const raw = safeGetItem(STORAGE_KEY);
    if (raw && raw.trim().length > 0) {
      safeSetItem(LEGACY_BACKUP_KEY, raw);
    }
  } catch {
    // تجاهل
  }
}

function pickInitialEntries(savedSchedules: SavedSchedule[]): {
  entries: ScheduleEntry[];
  activeId: string | null;
} {
  const pub =
    savedSchedules.find((s) => s.isPublished) ?? savedSchedules[0] ?? null;
  return {
    entries: pub ? [...pub.entries] : [],
    activeId: pub ? pub.id : null,
  };
}

export function SchoolProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(() =>
    parsePersistedStateFromKey(STORAGE_KEY)
  );
  const [currentEntries, setCurrentEntries] = useState<ScheduleEntry[]>(() => {
    const init = parsePersistedStateFromKey(STORAGE_KEY);
    return pickInitialEntries(init.savedSchedules).entries;
  });
  const [activeScheduleId, setActiveScheduleId] = useState<string | null>(() => {
    const init = parsePersistedStateFromKey(STORAGE_KEY);
    return pickInitialEntries(init.savedSchedules).activeId;
  });
  const [lastWarnings, setLastWarnings] = useState<string[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const [isInMemoryMode, setIsInMemoryMode] = useState<boolean>(() =>
    isUsingInMemoryFallback()
  );

  const [schoolName, setSchoolNameState] = useState<string>(getSavedSchoolName);
  const [educationDept, setEducationDeptState] = useState<string>(
    getSavedEducationDept
  );
  const [principalName, setPrincipalNameState] = useState<string>(
    getSavedPrincipalName
  );
  const [activitySlots, setActivitySlotsState] = useState<string[]>(
    getSavedActivitySlots
  );

  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSync, setPendingSync] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [cloudSchemaMissing, setCloudSchemaMissing] = useState<boolean>(false);
  const [syncIssue, setSyncIssue] = useState<boolean>(false);

  const hydratedUserIdRef = useRef<string | null>(null);
  const suppressNextPushRef = useRef<boolean>(false);
  const syncTimerRef = useRef<number | null>(null);

  const applyPayloadToApp = useCallback(
    (
      nextState: PersistedState,
      meta: {
        schoolName: string;
        educationDept: string;
        principalName: string;
        activitySlots: string[];
        profile?: UserProfile | null;
      },
      userId: string
    ) => {
      suppressNextPushRef.current = true;
      setState(nextState);
      const picked = pickInitialEntries(nextState.savedSchedules);
      setCurrentEntries(picked.entries);
      setActiveScheduleId(picked.activeId);

      setSchoolNameState(meta.schoolName);
      setEducationDeptState(meta.educationDept);
      setPrincipalNameState(meta.principalName);
      setActivitySlotsState(meta.activitySlots);
      if (meta.profile) {
        setProfile(meta.profile);
      }

      setSavedSchoolName(meta.schoolName);
      setSavedEducationDept(meta.educationDept);
      setSavedPrincipalName(meta.principalName);
      setSavedActivitySlots(meta.activitySlots);

      backupLegacyRawIfNeeded();
      safeSetItem(STORAGE_KEY, JSON.stringify(nextState));
      safeSetItem(SCHEMA_VERSION_KEY, String(BACKUP_SCHEMA_VERSION));

      saveUserCache(userId, {
        ...nextState,
        schoolName: meta.schoolName,
        educationDept: meta.educationDept,
        principalName: meta.principalName,
        activitySlots: meta.activitySlots,
        profile: meta.profile ?? undefined,
      });
    },
    []
  );

  const hydrateAndSyncForUser = useCallback(
    async (user: User, forceRemoteCheck = false) => {
      if (!forceRemoteCheck && hydratedUserIdRef.current === user.id) {
        return;
      }

      const cached = loadUserCache(user.id);
      const legacyOwner = safeGetItem(LEGACY_MIGRATED_OWNER_KEY);
      const legacyState = parsePersistedStateFromKey(STORAGE_KEY);
      const legacySchoolName = getSavedSchoolName();
      const legacyDept = getSavedEducationDept();
      const legacyPrincipal = getSavedPrincipalName();
      const legacyActivity = getSavedActivitySlots();
      const canUseLegacyForThisUser = !legacyOwner || legacyOwner === user.id;

      // 1) تهيئة فورية من الكاش المحلي دون انتظار الشبكة (يعمل حتى بدون إنترنت)
      const initialLocalState: PersistedState = cached
        ? {
            classes: cached.classes,
            subjects: cached.subjects,
            teachers: cached.teachers,
            savedSchedules: cached.savedSchedules,
            pinnedSlots: cached.pinnedSlots,
            allowMathInPeriod7: cached.allowMathInPeriod7,
          }
        : canUseLegacyForThisUser
          ? legacyState
          : { ...EMPTY_STATE };

      const initialMeta = cached
        ? {
            schoolName: cached.schoolName,
            educationDept: cached.educationDept,
            principalName: cached.principalName,
            activitySlots: cached.activitySlots,
            profile: cached.profile ?? {
              id: user.id,
              fullName:
                String(user.user_metadata?.full_name ?? '').trim() ||
                DEFAULT_MANAGER_NAME,
              email: user.email ?? '',
              schoolName: cached.schoolName,
              educationDept: cached.educationDept,
              principalName: cached.principalName,
            },
          }
        : {
            schoolName: canUseLegacyForThisUser ? legacySchoolName : '',
            educationDept: canUseLegacyForThisUser ? legacyDept : '',
            principalName: canUseLegacyForThisUser ? legacyPrincipal : '',
            activitySlots: canUseLegacyForThisUser ? legacyActivity : [],
            profile: {
              id: user.id,
              fullName:
                String(user.user_metadata?.full_name ?? '').trim() ||
                DEFAULT_MANAGER_NAME,
              email: user.email ?? '',
              schoolName: canUseLegacyForThisUser ? legacySchoolName : '',
              educationDept: canUseLegacyForThisUser ? legacyDept : '',
              principalName: canUseLegacyForThisUser ? legacyPrincipal : '',
            },
          };

      applyPayloadToApp(initialLocalState, initialMeta, user.id);
      hydratedUserIdRef.current = user.id;

      const hasPendingOffline =
        safeGetItem(getUserPendingSyncKey(user.id)) === '1';
      setPendingSync(hasPendingOffline);

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOnline(false);
        return;
      }

      // 2) مزامنة مع السحابة مع محاولة تهيئة الجداول تلقائياً عند أول دخول
      setIsSyncing(true);
      try {
        let remote = await fetchAllCloudSchoolData(
          user,
          initialMeta.schoolName
        );

        if (!remote.ok && !remote.networkError) {
          const schemaInit = await ensureCloudSchemaInitialized();
          if (schemaInit.networkError) {
            setIsOnline(false);
            return;
          }
          if (schemaInit.ok) {
            remote = await fetchAllCloudSchoolData(
              user,
              initialMeta.schoolName
            );
          }
        }

        if (!remote.ok) {
          if (remote.schemaMissing) setCloudSchemaMissing(true);
          if (remote.networkError) {
            setIsOnline(false);
          } else {
            setSyncIssue(true);
          }
          if (remote.profile) setProfile(remote.profile);
          return;
        }

        setCloudSchemaMissing(false);
        setSyncIssue(false);
        setIsOnline(true);

        if (remote.profile) {
          setProfile(remote.profile);
        }

        // إذا كانت هناك تعديلات محلية معلقة وقت انقطاع الإنترنت -> ارفعها للسحابة
        if (hasPendingOffline) {
          const payloadToPush: FullCloudSchoolPayload = {
            ...initialLocalState,
            schoolName: initialMeta.schoolName,
            educationDept: initialMeta.educationDept,
            principalName: initialMeta.principalName,
            activitySlots: initialMeta.activitySlots,
          };
          const pushRes = await pushAllCloudSchoolData(
            user.id,
            payloadToPush,
            remote.profile ?? initialMeta.profile
          );
          if (pushRes.ok) {
            setSyncIssue(false);
            safeRemoveItem(getUserPendingSyncKey(user.id));
            setPendingSync(false);
          } else if (pushRes.networkError) {
            setIsOnline(false);
          } else {
            if (pushRes.schemaMissing) setCloudSchemaMissing(true);
            setSyncIssue(true);
          }
          return;
        }

        // أول دخول سحابي: إذا لم توجد بيانات في السحابة وتوجد بيانات محلية قديمة -> ارفعها تلقائياً دون حذف المحلية
        const localHasAny =
          hasAnySchoolData(initialLocalState) ||
          initialMeta.schoolName.trim().length > 0 ||
          initialMeta.educationDept.trim().length > 0 ||
          initialMeta.principalName.trim().length > 0 ||
          initialMeta.activitySlots.length > 0;

        if (!remote.hasAnyCloudData && localHasAny) {
          const legacyPayload: FullCloudSchoolPayload = {
            ...initialLocalState,
            schoolName: initialMeta.schoolName,
            educationDept: initialMeta.educationDept,
            principalName: initialMeta.principalName,
            activitySlots: initialMeta.activitySlots,
          };
          const uploadRes = await pushAllCloudSchoolData(
            user.id,
            legacyPayload,
            remote.profile ?? initialMeta.profile
          );
          if (uploadRes.ok) {
            setSyncIssue(false);
            safeSetItem(LEGACY_MIGRATED_OWNER_KEY, user.id);
            safeRemoveItem(getUserPendingSyncKey(user.id));
            setPendingSync(false);
          } else {
            if (uploadRes.schemaMissing) setCloudSchemaMissing(true);
            if (uploadRes.networkError) {
              setIsOnline(false);
              safeSetItem(getUserPendingSyncKey(user.id), '1');
              setPendingSync(true);
            } else {
              setSyncIssue(true);
            }
          }
          return;
        }

        // تحميل بيانات السحابة إلى الجهاز الحالي (عند الدخول من جهاز آخر أو بعد التحديث)
        if (remote.hasAnyCloudData && remote.payload) {
          const cloudState: PersistedState = {
            classes: remote.payload.classes,
            subjects: remote.payload.subjects,
            teachers: remote.payload.teachers,
            savedSchedules: remote.payload.savedSchedules,
            pinnedSlots: remote.payload.pinnedSlots,
            allowMathInPeriod7: remote.payload.allowMathInPeriod7,
          };
          applyPayloadToApp(
            cloudState,
            {
              schoolName: remote.payload.schoolName,
              educationDept: remote.payload.educationDept,
              principalName: remote.payload.principalName,
              activitySlots: remote.payload.activitySlots,
              profile: remote.profile,
            },
            user.id
          );
          if (!legacyOwner) {
            safeSetItem(LEGACY_MIGRATED_OWNER_KEY, user.id);
          }
          safeRemoveItem(getUserPendingSyncKey(user.id));
          setPendingSync(false);
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [applyPayloadToApp]
  );

  // مراقبة وضع الذاكرة المؤقتة (الوضع الخفي)
  useEffect(() => {
    setIsInMemoryMode(isUsingInMemoryFallback());
    return subscribeStorageModeChange(() => {
      setIsInMemoryMode(isUsingInMemoryFallback());
    });
  }, []);

  // مراقبة حالة الاتصال بالإنترنت والمزامنة التلقائية عند عودته
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (authUser) {
        void hydrateAndSyncForUser(authUser, true);
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [authUser, hydrateAndSyncForUser]);

  // مراقبة جلسة Supabase Auth
  useEffect(() => {
    let mounted = true;

    const initAuth = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        const session = data?.session ?? null;
        setAuthSession(session);
        setAuthUser(session?.user ?? null);
        if (session?.user) {
          await hydrateAndSyncForUser(session.user, false);
        }
      } catch {
        // السماح بمتابعة العرض بدون تعليق أو شاشة بيضاء
      } finally {
        if (mounted) {
          setAuthLoading(false);
        }
      }
    };

    void initAuth();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!mounted) return;
        if (event === 'PASSWORD_RECOVERY') {
          setIsPasswordRecovery(true);
        }
        setAuthSession(session);
        setAuthUser(session?.user ?? null);

        if (session?.user) {
          void hydrateAndSyncForUser(session.user, false);
        } else {
          hydratedUserIdRef.current = null;
          setProfile(null);
          setPendingSync(false);
          setCloudSchemaMissing(false);
          setSyncIssue(false);
        }
      }
    );

    return () => {
      mounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, [hydrateAndSyncForUser]);

  // الحفظ المحلي التلقائي + المزامنة السحابية عند كل تغيير بعد تحميل جلسة المستخدم
  useEffect(() => {
    if (!authUser || hydratedUserIdRef.current !== authUser.id) {
      return;
    }

    const snapshot: CachedCloudSnapshot = {
      ...state,
      schoolName,
      educationDept,
      principalName,
      activitySlots,
      profile: profile ?? undefined,
    };

    try {
      saveUserCache(authUser.id, snapshot);
      safeSetItem(STORAGE_KEY, JSON.stringify(state));
      safeSetItem(SCHEMA_VERSION_KEY, String(BACKUP_SCHEMA_VERSION));
    } catch {
      // تجاهل أخطاء مساحة التخزين إن وجدت
    }

    if (suppressNextPushRef.current) {
      suppressNextPushRef.current = false;
      return;
    }

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }

    const userId = authUser.id;
    const currentProfile = profile;
    const payload: FullCloudSchoolPayload = {
      ...state,
      schoolName,
      educationDept,
      principalName,
      activitySlots,
    };

    syncTimerRef.current = window.setTimeout(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOnline(false);
        safeSetItem(getUserPendingSyncKey(userId), '1');
        setPendingSync(true);
        return;
      }

      void (async () => {
        setIsSyncing(true);
        try {
          let res = await pushAllCloudSchoolData(
            userId,
            payload,
            currentProfile ?? undefined
          );
          if (!res.ok && !res.networkError && res.schemaMissing) {
            const schemaInit = await ensureCloudSchemaInitialized();
            if (schemaInit.ok) {
              res = await pushAllCloudSchoolData(
                userId,
                payload,
                currentProfile ?? undefined
              );
            }
          }
          if (res.ok) {
            setCloudSchemaMissing(false);
            setSyncIssue(false);
            setIsOnline(true);
            safeRemoveItem(getUserPendingSyncKey(userId));
            setPendingSync(false);
          } else {
            if (res.schemaMissing) setCloudSchemaMissing(true);
            if (res.networkError) {
              setIsOnline(false);
            } else {
              setSyncIssue(true);
            }
            safeSetItem(getUserPendingSyncKey(userId), '1');
            setPendingSync(true);
          }
        } finally {
          setIsSyncing(false);
        }
      })();
    }, 350);

    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [state, schoolName, educationDept, principalName, activitySlots, authUser, profile]);

  const saveSchoolHeader = useCallback(
    (data: {
      schoolName?: string;
      educationDept?: string;
      principalName?: string;
      activitySlots?: string[];
    }) => {
      if (data.schoolName !== undefined) {
        setSchoolNameState(data.schoolName);
        setSavedSchoolName(data.schoolName);
        setProfile((prev) =>
          prev ? { ...prev, schoolName: data.schoolName! } : prev
        );
      }
      if (data.educationDept !== undefined) {
        setEducationDeptState(data.educationDept);
        setSavedEducationDept(data.educationDept);
        setProfile((prev) =>
          prev ? { ...prev, educationDept: data.educationDept! } : prev
        );
      }
      if (data.principalName !== undefined) {
        setPrincipalNameState(data.principalName);
        setSavedPrincipalName(data.principalName);
        setProfile((prev) =>
          prev ? { ...prev, principalName: data.principalName! } : prev
        );
      }
      if (data.activitySlots !== undefined) {
        setActivitySlotsState(data.activitySlots);
        setSavedActivitySlots(data.activitySlots);
      }
    },
    []
  );

  const saveProfile = useCallback(
    async (data: {
      fullName: string;
      schoolName: string;
    }): Promise<{ ok: boolean; message: string }> => {
      const cleanName = data.fullName.trim() || DEFAULT_MANAGER_NAME;
      const cleanSchool = data.schoolName.trim();

      setSchoolNameState(cleanSchool);
      setSavedSchoolName(cleanSchool);

      const nextProfile: UserProfile = {
        id: authUser?.id ?? '',
        fullName: cleanName,
        email: authUser?.email ?? profile?.email ?? '',
        schoolName: cleanSchool,
        educationDept,
        principalName,
      };
      setProfile(nextProfile);

      if (!authUser) {
        return { ok: true, message: 'تم الحفظ محلياً.' };
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOnline(false);
        safeSetItem(getUserPendingSyncKey(authUser.id), '1');
        setPendingSync(true);
        return {
          ok: true,
          message:
            'تم حفظ الملف مؤقتاً، وسيتم المزامنة مع السحابة عند عودة الإنترنت.',
        };
      }

      const res = await updateUserProfileInCloud(authUser.id, {
        fullName: cleanName,
        email: nextProfile.email,
        schoolName: cleanSchool,
        educationDept,
        principalName,
      });

      if (res.ok) {
        setCloudSchemaMissing(false);
        setSyncIssue(false);
        return { ok: true, message: 'تم حفظ ملف المدير ومزامنته سحابياً بنجاح.' };
      }

      if (res.schemaMissing) {
        setCloudSchemaMissing(true);
        setSyncIssue(true);
        safeSetItem(getUserPendingSyncKey(authUser.id), '1');
        setPendingSync(true);
        return {
          ok: false,
          message: 'حدثت مشكلة في المزامنة، سيتم المحاولة لاحقاً',
        };
      }

      if (res.networkError) {
        setIsOnline(false);
        safeSetItem(getUserPendingSyncKey(authUser.id), '1');
        setPendingSync(true);
        return {
          ok: true,
          message:
            'تم حفظ الملف مؤقتاً، وسيتم المزامنة مع السحابة عند عودة الإنترنت.',
        };
      }

      setSyncIssue(true);
      return {
        ok: false,
        message: 'حدثت مشكلة في المزامنة، سيتم المحاولة لاحقاً',
      };
    },
    [authUser, educationDept, principalName, profile?.email]
  );

  const retryCloudSync = useCallback(async () => {
    if (!authUser) return;
    await hydrateAndSyncForUser(authUser, true);
  }, [authUser, hydrateAndSyncForUser]);

  const signOut = useCallback(async () => {
    // محاولة أخيرة لرفع أي تعديلات معلقة قبل تسجيل الخروج دون مسح بيانات السحابة
    if (
      authUser &&
      pendingSync &&
      (typeof navigator === 'undefined' || navigator.onLine !== false)
    ) {
      try {
        await pushAllCloudSchoolData(
          authUser.id,
          {
            ...state,
            schoolName,
            educationDept,
            principalName,
            activitySlots,
          },
          profile ?? undefined
        );
        safeRemoveItem(getUserPendingSyncKey(authUser.id));
      } catch {
        // المتابعة للخروج مع بقاء الكاش المحلي
      }
    }

    try {
      await supabase.auth.signOut();
    } catch {
      // تجاهل أخطاء الشبكة عند الخروج وإرجاع المستخدم لشاشة الدخول
    }
    hydratedUserIdRef.current = null;
    setAuthSession(null);
    setAuthUser(null);
    setProfile(null);
    setPendingSync(false);
    setCloudSchemaMissing(false);
    setSyncIssue(false);
  }, [
    activitySlots,
    authUser,
    educationDept,
    pendingSync,
    principalName,
    profile,
    schoolName,
    state,
  ]);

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
        schoolName,
        educationDept,
        principalName,
        activitySlots,
        allowMathInPeriod7: state.allowMathInPeriod7,
      },
    });
  };

  const restoreBackup = (backup: ParsedSchoolBackup) => {
    try {
      if (hasAnySchoolData(state)) {
        safeSetItem(PRE_RESTORE_SNAPSHOT_KEY, exportBackupJson());
      }
    } catch {
      // المتابعة حتى لو تعذر حفظ نسخة الأمان المسبقة
    }

    setSchoolNameState(backup.settings.schoolName);
    setEducationDeptState(backup.settings.educationDept);
    setPrincipalNameState(backup.settings.principalName);
    setActivitySlotsState(backup.settings.activitySlots);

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
        authUser,
        authSession,
        authLoading,
        isPasswordRecovery,
        clearPasswordRecovery: () => setIsPasswordRecovery(false),
        profile,
        schoolName,
        educationDept,
        principalName,
        activitySlots,
        isOnline,
        pendingSync,
        isSyncing,
        cloudSchemaMissing,
        syncIssue,
        saveProfile,
        saveSchoolHeader,
        retryCloudSync,
        signOut,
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
