import { createClient } from '@supabase/supabase-js';
import { safeGetItem, safeRemoveItem, safeSetItem } from './safeStorage';

const DEFAULT_SUPABASE_URL = 'https://mmzbvbaejoqbbvapfyhp.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'sb_publishable_dHK_2iqs2TJbIxYylbRC8Q_9toI-VKT';

const rawUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ||
  DEFAULT_SUPABASE_URL;
const supabaseUrl = rawUrl.replace(/\/+$/, '');

const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  DEFAULT_SUPABASE_ANON_KEY;

const safeAuthStorage = {
  getItem: (key: string): string | null => safeGetItem(key),
  setItem: (key: string, value: string): void => safeSetItem(key, value),
  removeItem: (key: string): void => safeRemoveItem(key),
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: safeAuthStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as {
    code?: string;
    message?: string;
    status?: number;
  };
  const code = String(errObj.code ?? '');
  const msg = String(errObj.message ?? '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    errObj.status === 404 ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!error) return false;
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '').toLowerCase()
        : String(error).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('fetch')
  );
}

export const SUPABASE_SETUP_SQL = `-- نفّذ هذا الكود مرة واحدة في Supabase -> SQL Editor
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'سليمان المحمودي',
  email text not null default '',
  school_name text not null default '',
  education_dept text not null default '',
  principal_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.classes (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  stage text not null default '',
  periods_per_day jsonb not null default '[0,0,0,0,0]'::jsonb,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.subjects (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#0F766E',
  periods_per_class jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.teachers (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  specialty text not null default '',
  assignments jsonb not null default '[]'::jsonb,
  blocked_slots jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.schedules (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  created_at text not null,
  is_published boolean not null default false,
  entries jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  school_name text not null default '',
  education_dept text not null default '',
  principal_name text not null default '',
  activity_slots jsonb not null default '[]'::jsonb,
  pinned_slots jsonb not null default '[]'::jsonb,
  allow_math_in_period7 boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.subjects enable row level security;
alter table public.teachers enable row level security;
alter table public.schedules enable row level security;
alter table public.settings enable row level security;

drop policy if exists "profiles_own_all" on public.profiles;
create policy "profiles_own_all" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "classes_own_all" on public.classes;
create policy "classes_own_all" on public.classes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "subjects_own_all" on public.subjects;
create policy "subjects_own_all" on public.subjects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "teachers_own_all" on public.teachers;
create policy "teachers_own_all" on public.teachers
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "schedules_own_all" on public.schedules;
create policy "schedules_own_all" on public.schedules
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "settings_own_all" on public.settings;
create policy "settings_own_all" on public.settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, school_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), 'سليمان المحمودي'),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'school_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user_profile();`;
