-- ملف إعداد جداول مشروع الجدول المدرسي في Supabase مع تفعيل Row Level Security (RLS)
-- نفّذ هذا السكربت مرة واحدة داخل Supabase Dashboard -> SQL Editor

-- 1. جدول ملفات المستخدمين (المدير)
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

-- 2. جدول الفصول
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

-- 3. جدول المواد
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

-- 4. جدول المعلمين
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

-- 5. جدول الجداول المحفوظة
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

-- 6. جدول الإعدادات والحصص المثبتة يدوياً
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

-- تفعيل Row Level Security على جميع الجداول
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.subjects enable row level security;
alter table public.teachers enable row level security;
alter table public.schedules enable row level security;
alter table public.settings enable row level security;

-- سياسات الأمان: كل مستخدم يقرأ ويكتب بياناته فقط بناءً على user_id / id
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

-- إنشاء صف تلقائي في profiles عند تسجيل أي مستخدم جديد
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
  for each row execute procedure public.handle_new_user_profile();

grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles,
  public.classes,
  public.subjects,
  public.teachers,
  public.schedules,
  public.settings
to authenticated;

create or replace function public.ensure_school_schema()
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  return true;
end;
$$;
grant execute on function public.ensure_school_schema() to authenticated;
