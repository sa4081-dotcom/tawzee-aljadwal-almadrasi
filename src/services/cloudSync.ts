import type { User } from '@supabase/supabase-js';
import {
  PinnedSlot,
  SavedSchedule,
  SchoolClass,
  Subject,
  Teacher,
} from '../types/school';
import {
  normalizeClassRecord,
  normalizePinnedSlotRecord,
  normalizeSavedScheduleRecord,
  normalizeSubjectRecord,
  normalizeTeacherRecord,
} from './backup';
import {
  isMissingTableError,
  isNetworkError,
  supabase,
} from './supabaseClient';

export const DEFAULT_MANAGER_NAME = 'سليمان المحمودي';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  schoolName: string;
  educationDept: string;
  principalName: string;
}

export interface FullCloudSchoolPayload {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  savedSchedules: SavedSchedule[];
  pinnedSlots: PinnedSlot[];
  allowMathInPeriod7: boolean;
  schoolName: string;
  educationDept: string;
  principalName: string;
  activitySlots: string[];
}

export interface FetchCloudResult {
  ok: boolean;
  schemaMissing: boolean;
  networkError: boolean;
  hasAnyCloudData: boolean;
  profile: UserProfile | null;
  payload: FullCloudSchoolPayload | null;
}

export interface PushCloudResult {
  ok: boolean;
  schemaMissing: boolean;
  networkError: boolean;
  errorMessage?: string;
}

export function mapAuthErrorMessage(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : String(err ?? '');
  const lower = raw.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (lower.includes('email not confirmed')) {
    return 'يرجى تأكيد البريد الإلكتروني عبر الرابط المرسل إليك قبل تسجيل الدخول.';
  }
  if (lower.includes('user already registered')) {
    return 'هذا البريد الإلكتروني مسجل مسبقاً، اضغط على زر «دخول».';
  }
  if (lower.includes('password should be at least')) {
    return 'كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.';
  }
  if (lower.includes('unable to validate email address') || lower.includes('invalid email')) {
    return 'صيغة البريد الإلكتروني غير صحيحة.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'تم إرسال طلبات كثيرة خلال وقت قصير، يرجى الانتظار قليلاً ثم المحاولة.';
  }
  if (isNetworkError(err)) {
    return 'لا يوجد اتصال بالإنترنت حالياً، يرجى المحاولة عند عودة الشبكة.';
  }
  return 'تعذر إتمام العملية، يرجى المحاولة مرة أخرى.';
}

type ScheduleTableName = 'schedules' | 'timetables';
let cachedScheduleTable: ScheduleTableName | null = null;

async function resolveScheduleTableName(): Promise<ScheduleTableName> {
  if (cachedScheduleTable) return cachedScheduleTable;
  try {
    const { error: schedErr } = await supabase
      .from('schedules')
      .select('id')
      .limit(1);
    if (!schedErr || !isMissingTableError(schedErr)) {
      cachedScheduleTable = 'schedules';
      return 'schedules';
    }
    const { error: ttErr } = await supabase
      .from('timetables')
      .select('id')
      .limit(1);
    if (!ttErr || !isMissingTableError(ttErr)) {
      cachedScheduleTable = 'timetables';
      return 'timetables';
    }
  } catch {
    // تجاهل
  }
  return 'schedules';
}

function isMissingColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: string; message?: string };
  const code = String(errObj.code ?? '');
  const msg = String(errObj.message ?? '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('could not find the') ||
    (msg.includes('column') && msg.includes('does not exist'))
  );
}

async function checkCloudTablesAvailable(): Promise<{
  ready: boolean;
  schemaMissing: boolean;
  networkError: boolean;
}> {
  try {
    const schedTable = await resolveScheduleTableName();
    const checks = await Promise.all([
      supabase.from('profiles').select('id').limit(1),
      supabase.from('classes').select('id').limit(1),
      supabase.from('subjects').select('id').limit(1),
      supabase.from('teachers').select('id').limit(1),
      supabase.from(schedTable).select('id').limit(1),
      supabase.from('settings').select('user_id').limit(1),
    ]);

    for (const res of checks) {
      if (res.error) {
        if (isNetworkError(res.error)) {
          return { ready: false, schemaMissing: false, networkError: true };
        }
        if (isMissingTableError(res.error)) {
          return { ready: false, schemaMissing: true, networkError: false };
        }
        return { ready: false, schemaMissing: false, networkError: false };
      }
    }
    return { ready: true, schemaMissing: false, networkError: false };
  } catch (err) {
    return {
      ready: false,
      schemaMissing: isMissingTableError(err),
      networkError: isNetworkError(err),
    };
  }
}

/**
 * محاولة تهيئة وإنشاء الجداول السحابية تلقائياً في الخلفية عند أول دخول أو عند طلب إصلاح المزامنة.
 */
export async function ensureCloudSchemaInitialized(): Promise<{
  ok: boolean;
  schemaMissing: boolean;
  networkError: boolean;
}> {
  const initialCheck = await checkCloudTablesAvailable();
  if (initialCheck.ready) {
    return { ok: true, schemaMissing: false, networkError: false };
  }
  if (initialCheck.networkError) {
    return { ok: false, schemaMissing: false, networkError: true };
  }

  // محاولة استدعاء دوال التهيئة الخلفية إن وُجدت في المشروع السحابي
  const rpcNames = ['ensure_school_schema', 'init_school_schema'];
  for (const fnName of rpcNames) {
    try {
      const { error } = await supabase.rpc(fnName);
      if (!error) break;
    } catch {
      // المتابعة للمحاولة التالية
    }
  }

  const fnNames = ['setup-schema', 'ensure-schema'];
  for (const fnName of fnNames) {
    try {
      const { error } = await supabase.functions.invoke(fnName, { body: {} });
      if (!error) break;
    } catch {
      // المتابعة للمحاولة التالية
    }
  }

  // إعادة التحقق من جاهزية الجداول بعد المحاولة التلقائية
  cachedScheduleTable = null;
  const recheck = await checkCloudTablesAvailable();
  return {
    ok: recheck.ready,
    schemaMissing: recheck.schemaMissing,
    networkError: recheck.networkError,
  };
}

export async function ensureUserProfile(
  user: User,
  fallbackSchoolName = ''
): Promise<{
  profile: UserProfile;
  schemaMissing: boolean;
  networkError: boolean;
}> {
  const defaultProfile: UserProfile = {
    id: user.id,
    fullName:
      String(user.user_metadata?.full_name ?? '').trim() ||
      DEFAULT_MANAGER_NAME,
    email: user.email ?? '',
    schoolName:
      String(user.user_metadata?.school_name ?? '').trim() ||
      fallbackSchoolName.trim(),
    educationDept: '',
    principalName: '',
  };

  try {
    let { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, email, school_name, education_dept, principal_name')
      .eq('id', user.id)
      .maybeSingle();

    if (error && isMissingColumnError(error)) {
      const fallback = await supabase
        .from('profiles')
        .select('id, full_name, email, school_name')
        .eq('id', user.id)
        .maybeSingle();
      data = fallback.data
        ? {
            ...fallback.data,
            education_dept: '',
            principal_name: '',
          }
        : null;
      error = fallback.error;
    }

    if (error) {
      return {
        profile: defaultProfile,
        schemaMissing: isMissingTableError(error),
        networkError: isNetworkError(error),
      };
    }

    if (data) {
      return {
        profile: {
          id: user.id,
          fullName: String(data.full_name ?? '').trim() || DEFAULT_MANAGER_NAME,
          email: String(data.email ?? '').trim() || user.email || '',
          schoolName: String(data.school_name ?? '').trim(),
          educationDept: String(data.education_dept ?? '').trim(),
          principalName: String(data.principal_name ?? '').trim(),
        },
        schemaMissing: false,
        networkError: false,
      };
    }

    // إنشاء صف في جدول profiles إذا لم يكن موجوداً
    let { error: insertErr } = await supabase.from('profiles').upsert(
      {
        id: user.id,
        full_name: defaultProfile.fullName,
        email: defaultProfile.email,
        school_name: defaultProfile.schoolName,
        education_dept: defaultProfile.educationDept,
        principal_name: defaultProfile.principalName,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (insertErr && isMissingColumnError(insertErr)) {
      const retryInsert = await supabase.from('profiles').upsert(
        {
          id: user.id,
          full_name: defaultProfile.fullName,
          email: defaultProfile.email,
          school_name: defaultProfile.schoolName,
        },
        { onConflict: 'id' }
      );
      insertErr = retryInsert.error;
    }

    return {
      profile: defaultProfile,
      schemaMissing: isMissingTableError(insertErr),
      networkError: isNetworkError(insertErr),
    };
  } catch (err) {
    return {
      profile: defaultProfile,
      schemaMissing: isMissingTableError(err),
      networkError: isNetworkError(err),
    };
  }
}

export async function updateUserProfileInCloud(
  userId: string,
  profile: Omit<UserProfile, 'id'>
): Promise<PushCloudResult> {
  try {
    const now = new Date().toISOString();
    let { error: profileErr } = await supabase.from('profiles').upsert(
      {
        id: userId,
        full_name: profile.fullName.trim() || DEFAULT_MANAGER_NAME,
        email: profile.email.trim(),
        school_name: profile.schoolName.trim(),
        education_dept: profile.educationDept.trim(),
        principal_name: profile.principalName.trim(),
        updated_at: now,
      },
      { onConflict: 'id' }
    );

    if (profileErr && isMissingColumnError(profileErr)) {
      const retryProfile = await supabase.from('profiles').upsert(
        {
          id: userId,
          full_name: profile.fullName.trim() || DEFAULT_MANAGER_NAME,
          email: profile.email.trim(),
          school_name: profile.schoolName.trim(),
        },
        { onConflict: 'id' }
      );
      profileErr = retryProfile.error;
    }

    if (profileErr) {
      return {
        ok: false,
        schemaMissing: isMissingTableError(profileErr),
        networkError: isNetworkError(profileErr),
        errorMessage: profileErr.message,
      };
    }

    const { error: settingsErr } = await supabase.from('settings').upsert(
      {
        user_id: userId,
        school_name: profile.schoolName.trim(),
        education_dept: profile.educationDept.trim(),
        principal_name: profile.principalName.trim(),
        updated_at: now,
      },
      { onConflict: 'user_id' }
    );

    if (settingsErr && !isMissingTableError(settingsErr)) {
      return {
        ok: false,
        schemaMissing: false,
        networkError: isNetworkError(settingsErr),
        errorMessage: settingsErr.message,
      };
    }

    return { ok: true, schemaMissing: false, networkError: false };
  } catch (err) {
    return {
      ok: false,
      schemaMissing: isMissingTableError(err),
      networkError: isNetworkError(err),
      errorMessage: err instanceof Error ? err.message : undefined,
    };
  }
}

export async function fetchAllCloudSchoolData(
  user: User,
  fallbackSchoolName = ''
): Promise<FetchCloudResult> {
  try {
    const profileRes = await ensureUserProfile(user, fallbackSchoolName);
    if (profileRes.schemaMissing) {
      return {
        ok: false,
        schemaMissing: true,
        networkError: false,
        hasAnyCloudData: false,
        profile: profileRes.profile,
        payload: null,
      };
    }
    if (profileRes.networkError) {
      return {
        ok: false,
        schemaMissing: false,
        networkError: true,
        hasAnyCloudData: false,
        profile: profileRes.profile,
        payload: null,
      };
    }

    const scheduleTable = await resolveScheduleTableName();
    const [clsRes, subjRes, teachRes, schedRes, setRes] = await Promise.all([
      supabase
        .from('classes')
        .select('id, name, stage, periods_per_day, sort_order')
        .eq('user_id', user.id)
        .order('sort_order', { ascending: true }),
      supabase
        .from('subjects')
        .select('id, name, color, periods_per_class, sort_order')
        .eq('user_id', user.id)
        .order('sort_order', { ascending: true }),
      supabase
        .from('teachers')
        .select('id, name, specialty, assignments, blocked_slots, sort_order')
        .eq('user_id', user.id)
        .order('sort_order', { ascending: true }),
      supabase
        .from(scheduleTable)
        .select('id, title, created_at, is_published, entries')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('settings')
        .select(
          'school_name, education_dept, principal_name, activity_slots, pinned_slots, allow_math_in_period7'
        )
        .eq('user_id', user.id)
        .maybeSingle(),
    ]);

    const firstError =
      clsRes.error ??
      subjRes.error ??
      teachRes.error ??
      schedRes.error ??
      setRes.error;

    if (firstError) {
      return {
        ok: false,
        schemaMissing: isMissingTableError(firstError),
        networkError: isNetworkError(firstError),
        hasAnyCloudData: false,
        profile: profileRes.profile,
        payload: null,
      };
    }

    const classes: SchoolClass[] = (clsRes.data ?? [])
      .map((row) =>
        normalizeClassRecord({
          id: row.id,
          name: row.name,
          stage: row.stage,
          periodsPerDay: row.periods_per_day,
        })
      )
      .filter((x): x is SchoolClass => x !== null);

    const subjects: Subject[] = (subjRes.data ?? [])
      .map((row) =>
        normalizeSubjectRecord({
          id: row.id,
          name: row.name,
          color: row.color,
          periodsPerClass: row.periods_per_class,
        })
      )
      .filter((x): x is Subject => x !== null);

    const teachers: Teacher[] = (teachRes.data ?? [])
      .map((row) =>
        normalizeTeacherRecord({
          id: row.id,
          name: row.name,
          specialty: row.specialty,
          assignments: row.assignments,
          blockedSlots: row.blocked_slots,
        })
      )
      .filter((x): x is Teacher => x !== null);

    const savedSchedules: SavedSchedule[] = (schedRes.data ?? [])
      .map((row) =>
        normalizeSavedScheduleRecord({
          id: row.id,
          title: row.title,
          createdAt: row.created_at,
          isPublished: row.is_published,
          entries: row.entries,
        })
      )
      .filter((x): x is SavedSchedule => x !== null);

    const settingsRow = setRes.data;
    const pinnedSlots: PinnedSlot[] = Array.isArray(settingsRow?.pinned_slots)
      ? settingsRow.pinned_slots
          .map(normalizePinnedSlotRecord)
          .filter((x): x is PinnedSlot => x !== null)
      : [];

    const activitySlots: string[] = Array.isArray(settingsRow?.activity_slots)
      ? settingsRow.activity_slots.filter(
          (x: unknown): x is string => typeof x === 'string'
        )
      : [];

    const schoolName =
      String(settingsRow?.school_name ?? '').trim() ||
      profileRes.profile.schoolName;
    const educationDept =
      String(settingsRow?.education_dept ?? '').trim() ||
      profileRes.profile.educationDept;
    const principalName =
      String(settingsRow?.principal_name ?? '').trim() ||
      profileRes.profile.principalName;

    const hasAnyCloudData =
      classes.length > 0 ||
      subjects.length > 0 ||
      teachers.length > 0 ||
      savedSchedules.length > 0 ||
      pinnedSlots.length > 0 ||
      activitySlots.length > 0 ||
      Boolean(settingsRow);

    return {
      ok: true,
      schemaMissing: false,
      networkError: false,
      hasAnyCloudData,
      profile: {
        ...profileRes.profile,
        schoolName,
        educationDept,
        principalName,
      },
      payload: {
        classes,
        subjects,
        teachers,
        savedSchedules,
        pinnedSlots,
        allowMathInPeriod7: settingsRow?.allow_math_in_period7 === true,
        schoolName,
        educationDept,
        principalName,
        activitySlots,
      },
    };
  } catch (err) {
    return {
      ok: false,
      schemaMissing: isMissingTableError(err),
      networkError: isNetworkError(err),
      hasAnyCloudData: false,
      profile: null,
      payload: null,
    };
  }
}

async function syncTableRows<T extends { id: string }>(
  table: 'classes' | 'subjects' | 'teachers' | 'schedules' | 'timetables',
  userId: string,
  items: T[],
  mapRow: (item: T, index: number) => Record<string, unknown>
): Promise<{ ok: boolean; error: unknown }> {
  const rows = items.map((item, idx) => mapRow(item, idx));
  if (rows.length > 0) {
    const { error: upsertErr } = await supabase
      .from(table)
      .upsert(rows, { onConflict: 'user_id,id' });
    if (upsertErr) return { ok: false, error: upsertErr };
  }

  const { data: existing, error: listErr } = await supabase
    .from(table)
    .select('id')
    .eq('user_id', userId);
  if (listErr) return { ok: false, error: listErr };

  const keepIds = new Set(items.map((item) => item.id));
  const idsToDelete = (existing ?? [])
    .map((r) => String(r.id))
    .filter((id) => !keepIds.has(id));

  if (idsToDelete.length > 0) {
    const { error: delErr } = await supabase
      .from(table)
      .delete()
      .eq('user_id', userId)
      .in('id', idsToDelete);
    if (delErr) return { ok: false, error: delErr };
  }

  return { ok: true, error: null };
}

export async function pushAllCloudSchoolData(
  userId: string,
  payload: FullCloudSchoolPayload,
  profile?: Partial<UserProfile>
): Promise<PushCloudResult> {
  try {
    const now = new Date().toISOString();

    const clsSync = await syncTableRows('classes', userId, payload.classes, (c, i) => ({
      id: c.id,
      user_id: userId,
      name: c.name,
      stage: c.stage,
      periods_per_day: c.periodsPerDay,
      sort_order: i,
      updated_at: now,
    }));
    if (!clsSync.ok) {
      return {
        ok: false,
        schemaMissing: isMissingTableError(clsSync.error),
        networkError: isNetworkError(clsSync.error),
      };
    }

    const subjSync = await syncTableRows('subjects', userId, payload.subjects, (s, i) => ({
      id: s.id,
      user_id: userId,
      name: s.name,
      color: s.color,
      periods_per_class: s.periodsPerClass,
      sort_order: i,
      updated_at: now,
    }));
    if (!subjSync.ok) {
      return {
        ok: false,
        schemaMissing: isMissingTableError(subjSync.error),
        networkError: isNetworkError(subjSync.error),
      };
    }

    const teachSync = await syncTableRows('teachers', userId, payload.teachers, (t, i) => ({
      id: t.id,
      user_id: userId,
      name: t.name,
      specialty: t.specialty,
      assignments: t.assignments,
      blocked_slots: t.blockedSlots ?? [],
      sort_order: i,
      updated_at: now,
    }));
    if (!teachSync.ok) {
      return {
        ok: false,
        schemaMissing: isMissingTableError(teachSync.error),
        networkError: isNetworkError(teachSync.error),
      };
    }

    const scheduleTable = await resolveScheduleTableName();
    const schedSync = await syncTableRows(
      scheduleTable,
      userId,
      payload.savedSchedules,
      (s) => ({
        id: s.id,
        user_id: userId,
        title: s.title,
        created_at: s.createdAt,
        is_published: s.isPublished,
        entries: s.entries,
        updated_at: now,
      })
    );
    if (!schedSync.ok) {
      return {
        ok: false,
        schemaMissing: isMissingTableError(schedSync.error),
        networkError: isNetworkError(schedSync.error),
      };
    }

    const { error: setErr } = await supabase.from('settings').upsert(
      {
        user_id: userId,
        school_name: payload.schoolName,
        education_dept: payload.educationDept,
        principal_name: payload.principalName,
        activity_slots: payload.activitySlots,
        pinned_slots: payload.pinnedSlots,
        allow_math_in_period7: payload.allowMathInPeriod7,
        updated_at: now,
      },
      { onConflict: 'user_id' }
    );
    if (setErr) {
      return {
        ok: false,
        schemaMissing: isMissingTableError(setErr),
        networkError: isNetworkError(setErr),
      };
    }

    if (profile) {
      await supabase.from('profiles').upsert(
        {
          id: userId,
          full_name: profile.fullName?.trim() || DEFAULT_MANAGER_NAME,
          email: profile.email?.trim() ?? '',
          school_name: payload.schoolName,
          education_dept: payload.educationDept,
          principal_name: payload.principalName,
          updated_at: now,
        },
        { onConflict: 'id' }
      );
    }

    return { ok: true, schemaMissing: false, networkError: false };
  } catch (err) {
    return {
      ok: false,
      schemaMissing: isMissingTableError(err),
      networkError: isNetworkError(err),
      errorMessage: err instanceof Error ? err.message : undefined,
    };
  }
}
