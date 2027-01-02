-- מעקב קריאת מיילים: שלוש טבלאות. רק פונקציית השרת ניגשת אליהן (RLS פעיל ובלי שום policy).
create table if not exists public.mt_messages (
  token       text primary key check (token ~ '^[A-Za-z0-9_-]{22}$'),
  subject     text not null default '',
  recipients  text[] not null default '{}',
  sent_at     timestamptz not null default now()
);
create table if not exists public.mt_events (
  id     bigint generated always as identity primary key,
  token  text not null references public.mt_messages(token) on delete cascade,
  kind   text not null check (kind in ('open', 'gmail', 'auto', 'self')),
  device text not null default '',
  at     timestamptz not null default now()
);
-- שורה אחת: גיבוב SHA-256 של מפתח הגישה. המפתח עצמו לא נשמר בשרת
create table if not exists public.mt_config (
  id        boolean primary key default true check (id),
  key_hash  text not null check (key_hash ~ '^[0-9a-f]{64}$')
);
create index if not exists mt_events_token_at on public.mt_events (token, at);
-- owner: גיבוב המפתח הפרטי של כל דפדפן. account: כתובת הג'ימייל ששלחה. כל אחד רואה רק את שלו
alter table public.mt_messages add column if not exists owner text not null default '';
alter table public.mt_messages add column if not exists account text not null default '';
create index if not exists mt_messages_owner on public.mt_messages (owner, sent_at desc);
create index if not exists mt_messages_sent_at on public.mt_messages (sent_at desc);

alter table public.mt_messages enable row level security;
alter table public.mt_config enable row level security;
alter table public.mt_events enable row level security;
revoke all on public.mt_config, public.mt_messages, public.mt_events from anon, authenticated;
grant select, insert, update, delete on public.mt_messages, public.mt_events to service_role;
grant select on public.mt_config to service_role;
