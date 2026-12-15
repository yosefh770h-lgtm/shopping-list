-- מתאים: טבלאות לבדיקת השוק (פיילוט)
-- מריצים פעם אחת ב-Supabase: SQL Editor -> New query -> להדביק -> Run
-- בסוף הקובץ: להוסיף את המייל שלך כמנהל.

create extension if not exists pgcrypto;

-- מנהלים: רק מי שהמייל שלו כאן רואה את לוח המנהל
create table if not exists public.pilot_admins (email text primary key);
alter table public.pilot_admins enable row level security;

create or replace function public.pilot_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pilot_admins where email = lower(auth.jwt() ->> 'email'));
$$;
grant execute on function public.pilot_is_admin() to authenticated;

-- משרות שבעלי עסקים מפרסמים. כל משרה חדשה מחכה לאישור (pending)
create table if not exists public.pilot_jobs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','live','closed','rejected')),
  biz_name text not null check (char_length(biz_name) between 2 and 80),
  contact text check (char_length(contact) <= 60),
  phone text not null check (phone ~ '^[0-9+ -]{9,15}$'),
  area text check (char_length(area) <= 20),
  cat text check (char_length(cat) <= 20),
  title text not null check (char_length(title) between 3 and 120),
  about text check (char_length(about) <= 1000),
  scope text check (char_length(scope) <= 20),
  salary int check (salary between 0 and 100000),
  tags text[] not null default '{}' check (cardinality(tags) <= 10)
);
alter table public.pilot_jobs enable row level security;

create or replace function public.pilot_job_is_live(j uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pilot_jobs where id = j and status = 'live');
$$;
grant execute on function public.pilot_job_is_live(uuid) to anon, authenticated;

-- פניות של מחפשי עבודה
create table if not exists public.pilot_apps (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  job_id uuid not null references public.pilot_jobs(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  phone text not null check (phone ~ '^[0-9+ -]{9,15}$'),
  note text check (char_length(note) <= 500),
  status text not null default 'new' check (status in ('new','sent','hired','no'))
);
alter table public.pilot_apps enable row level security;

-- שיחות עם בעלי עסקים (רק למנהל)
create index if not exists pilot_apps_job_id_idx on public.pilot_apps(job_id);

create table if not exists public.pilot_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  biz_name text not null check (char_length(biz_name) between 2 and 80),
  phone text check (char_length(phone) <= 20),
  area text check (char_length(area) <= 20),
  status text not null default 'called' check (status in ('called','interested','posted','no')),
  note text check (char_length(note) <= 500)
);
alter table public.pilot_leads enable row level security;

-- הרשאות: כל אחד יכול לשלוח משרה (ממתינה) ופנייה (רק למשרה פעילה). רק מנהל קורא ומעדכן.
drop policy if exists pilot_jobs_insert on public.pilot_jobs;
create policy pilot_jobs_insert on public.pilot_jobs for insert to anon, authenticated with check (status = 'pending');
drop policy if exists pilot_jobs_admin on public.pilot_jobs;
create policy pilot_jobs_admin on public.pilot_jobs for all to authenticated using (public.pilot_is_admin()) with check (public.pilot_is_admin());

drop policy if exists pilot_apps_insert on public.pilot_apps;
create policy pilot_apps_insert on public.pilot_apps for insert to anon, authenticated with check (status = 'new' and public.pilot_job_is_live(job_id));
drop policy if exists pilot_apps_admin on public.pilot_apps;
create policy pilot_apps_admin on public.pilot_apps for all to authenticated using (public.pilot_is_admin()) with check (public.pilot_is_admin());

drop policy if exists pilot_leads_admin on public.pilot_leads;
create policy pilot_leads_admin on public.pilot_leads for all to authenticated using (public.pilot_is_admin()) with check (public.pilot_is_admin());

-- מה שהציבור רואה: רק משרות פעילות, ורק עמודות ציבוריות (בלי הטלפון ושם איש הקשר)
revoke select on public.pilot_jobs from anon;
grant select (id, created_at, status, biz_name, area, cat, title, about, scope, salary, tags) on public.pilot_jobs to anon;
drop policy if exists pilot_jobs_public_read on public.pilot_jobs;
create policy pilot_jobs_public_read on public.pilot_jobs for select to anon using (status = 'live');
create or replace view public.pilot_jobs_public with (security_invoker = true) as
  select id, created_at, biz_name, area, cat, title, about, scope, salary, tags
  from public.pilot_jobs where status = 'live';
grant select on public.pilot_jobs_public to anon, authenticated;
-- רק משתמש מחובר צריך לשאול "האם אני מנהל"
revoke execute on function public.pilot_is_admin() from anon, public;

-- להחליף במייל שלך (אותו מייל שתיצור לו משתמש ב-Authentication -> Users):
-- insert into public.pilot_admins (email) values ('המייל-שלך@example.com');
