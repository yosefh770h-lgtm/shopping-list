-- פרסום 4 פרסום — כל מה שצריך במסד הנתונים.
-- מריצים פעם אחת: Supabase ← SQL Editor ← מדביקים את כל הקובץ ← Run.
-- אפשר להריץ שוב בלי נזק (הכול "if not exists" / "or replace").
--
-- איך זה עובד:
--   כל אתר חבר מדביק אצלו את embed.js עם המפתח שלו (site_key).
--   embed.js קורא ל-p4p_serve ⟶ מקבל פרסומת של חבר אחר (או של האתר) ⟶ מציג.
--   כשהפרסומת באמת נראתה על המסך שנייה שלמה ⟶ p4p_seen:
--       המארח מקבל 0.8 קרדיט, בעל הפרסומת יורד בקרדיט 1.
--   לחיצה עוברת דרך c.html ⟶ p4p_click ⟶ נספרת ⟶ ממשיכים ליעד.
--   20% מההצגות הן "משבצות הבית" — פרסומות שלך (ובהמשך של מפרסמים בתשלום).

create extension if not exists pgcrypto;

-- ───────────── טבלאות ─────────────

create table if not exists p4p_settings(
  id int primary key default 1 check (id = 1),
  ratio numeric not null default 0.8,          -- כמה קרדיט מקבל המארח על כל הצגה אצלו
  house_share numeric not null default 0.2,    -- איזה חלק מההצגות הולך לפרסומות הבית
  welcome_credits numeric not null default 50  -- קרדיט פתיחה לאתר שאושר
);
insert into p4p_settings default values on conflict do nothing;

create table if not exists p4p_admins(user_id uuid primary key);

create table if not exists p4p_sites(
  id uuid primary key default gen_random_uuid(),
  owner uuid not null,
  name text not null check (length(name) between 2 and 80),
  url text not null check (url ~* '^https?://[^ ]+$'),
  category text not null default 'כללי',
  monthly_visits int,
  site_key text not null unique default encode(gen_random_bytes(9), 'hex'),
  status text not null default 'pending' check (status in ('pending','approved','blocked')),
  credits numeric not null default 0,
  welcomed boolean not null default false,
  shown int not null default 0,        -- כמה פרסומות של אחרים הוצגו אצלי
  received int not null default 0,     -- כמה פעמים הפרסומת שלי הוצגה אצל אחרים
  clicks_out int not null default 0,   -- לחיצות אצלי על פרסומות של אחרים
  clicks_in int not null default 0,    -- לחיצות על הפרסומת שלי
  last_served_at timestamptz,          -- הפעם האחרונה שהקוד באתר שלו ביקש פרסומת
  last_page text,
  note text,                           -- הערת מנהל (למשל למה נחסם)
  created_at timestamptz not null default now()
);
create index if not exists p4p_sites_owner on p4p_sites(owner);

create table if not exists p4p_ads(
  id uuid primary key default gen_random_uuid(),
  site_id uuid references p4p_sites(id) on delete cascade,  -- ריק = פרסומת בית
  is_house boolean not null default false,
  title text not null check (length(title) between 2 and 60),
  body text check (body is null or length(body) <= 140),
  image_url text check (image_url is null or image_url ~* '^https://'),
  link_url text not null check (link_url ~* '^https?://[^ ]+$'),
  status text not null default 'pending' check (status in ('pending','approved','rejected','paused')),
  reject_reason text,
  views int not null default 0,
  clicks int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_house or site_id is not null)
);
create index if not exists p4p_ads_site on p4p_ads(site_id);

create table if not exists p4p_impressions(
  id bigserial primary key,
  token uuid not null unique default gen_random_uuid(),
  host_site_id uuid not null references p4p_sites(id) on delete cascade,
  ad_id uuid not null references p4p_ads(id) on delete cascade,
  ad_site_id uuid references p4p_sites(id) on delete cascade,
  page text,
  ip_hash text,
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  clicked_at timestamptz,
  credited boolean not null default false
);
create index if not exists p4p_imp_host on p4p_impressions(host_site_id, created_at);
create index if not exists p4p_imp_adsite on p4p_impressions(ad_site_id, created_at);
create index if not exists p4p_imp_ip on p4p_impressions(ip_hash, created_at);

-- ───────────── הרשאות ─────────────
-- הכול נעול. קוראים רק דרך המדיניות למטה, וכותבים רק דרך הפונקציות.

alter table p4p_settings enable row level security;
alter table p4p_admins enable row level security;
alter table p4p_sites enable row level security;
alter table p4p_ads enable row level security;
alter table p4p_impressions enable row level security;

revoke all on p4p_settings, p4p_admins, p4p_sites, p4p_ads, p4p_impressions from anon, authenticated;
grant select on p4p_sites, p4p_ads, p4p_settings to authenticated;

create or replace function p4p_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from p4p_admins where user_id = auth.uid());
$$;

drop policy if exists p4p_sites_read on p4p_sites;
create policy p4p_sites_read on p4p_sites for select to authenticated
  using (owner = auth.uid() or p4p_is_admin());

drop policy if exists p4p_ads_read on p4p_ads;
create policy p4p_ads_read on p4p_ads for select to authenticated
  using (p4p_is_admin() or exists(select 1 from p4p_sites s where s.id = site_id and s.owner = auth.uid()));

drop policy if exists p4p_settings_read on p4p_settings;
create policy p4p_settings_read on p4p_settings for select to authenticated using (true);

-- ───────────── עזר ─────────────

-- טביעת אצבע של הגולש: IP מעורבב עם התאריך — לא שומרים את ה-IP עצמו, ומחר זה כבר מספר אחר
create or replace function p4p_ip_hash() returns text
language sql stable set search_path = public as $$
  select md5(coalesce(split_part(
           coalesce(current_setting('request.headers', true), '{}')::json ->> 'x-forwarded-for', ',', 1), '')
         || '|' || current_date::text || '|p4p');
$$;

-- ───────────── מה שהקוד באתרי החברים קורא (גם בלי התחברות) ─────────────

create or replace function p4p_serve(p_key text, p_page text default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  h p4p_sites;
  s p4p_settings;
  a p4p_ads;
  ip text := p4p_ip_hash();
  tok uuid;
begin
  select * into h from p4p_sites where site_key = p_key;
  if not found or h.status <> 'approved' then return null; end if;
  select * into s from p4p_settings where id = 1;

  -- הוכחה שהקוד עדיין יושב באתר שלו
  update p4p_sites set last_served_at = now(), last_page = left(p_page, 300) where id = h.id;

  -- גולש שמבקש עשרות פרסומות בכמה דקות — כנראה סקריפט, לא אדם
  if (select count(*) from p4p_impressions where ip_hash = ip and created_at > now() - interval '10 minutes') > 60 then
    return null;
  end if;

  if random() >= s.house_share then
    select ad.* into a from p4p_ads ad join p4p_sites st on st.id = ad.site_id
     where ad.status = 'approved' and not ad.is_house
       and st.status = 'approved' and st.id <> h.id and st.credits >= 1
     order by random() limit 1;
  end if;
  if a.id is null then
    select * into a from p4p_ads where is_house and status = 'approved' order by random() limit 1;
  end if;
  if a.id is null then return null; end if;

  insert into p4p_impressions(host_site_id, ad_id, ad_site_id, page, ip_hash)
  values (h.id, a.id, a.site_id, left(p_page, 300), ip)
  returning token into tok;

  return jsonb_build_object(
    't', tok, 'title', a.title, 'body', a.body, 'image', a.image_url,
    'domain', regexp_replace(a.link_url, '^https?://(www\.)?([^/?#]+).*$', '\2'));
end $$;

-- הפרסומת נראתה על המסך — רק עכשיו מחלקים קרדיט
create or replace function p4p_seen(p_token uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  i p4p_impressions;
  s p4p_settings;
begin
  update p4p_impressions set seen_at = now()
   where token = p_token and seen_at is null and created_at > now() - interval '30 minutes'
  returning * into i;
  if not found then return false; end if;

  -- אותו גולש באותו אתר שוב תוך דקה (ריענון חוזר) — נספר כצפייה, בלי קרדיט
  if exists(select 1 from p4p_impressions
             where host_site_id = i.host_site_id and ip_hash = i.ip_hash and credited
               and seen_at > now() - interval '60 seconds' and id <> i.id) then
    return true;
  end if;

  select * into s from p4p_settings where id = 1;
  update p4p_impressions set credited = true where id = i.id;
  update p4p_sites set credits = credits + s.ratio, shown = shown + 1 where id = i.host_site_id;
  if i.ad_site_id is not null then
    update p4p_sites set credits = greatest(credits - 1, 0), received = received + 1 where id = i.ad_site_id;
  end if;
  update p4p_ads set views = views + 1 where id = i.ad_id;
  return true;
end $$;

-- לחיצה: נספרת פעם אחת, ומחזירה לאן להמשיך
create or replace function p4p_click(p_token uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  i p4p_impressions;
  l text;
begin
  update p4p_impressions set clicked_at = now()
   where token = p_token and clicked_at is null and created_at > now() - interval '1 day'
  returning * into i;
  if found then
    update p4p_ads set clicks = clicks + 1 where id = i.ad_id;
    update p4p_sites set clicks_out = clicks_out + 1 where id = i.host_site_id;
    if i.ad_site_id is not null then
      update p4p_sites set clicks_in = clicks_in + 1 where id = i.ad_site_id;
    end if;
  end if;
  select ad.link_url into l from p4p_impressions im join p4p_ads ad on ad.id = im.ad_id where im.token = p_token;
  return l;
end $$;

-- ───────────── חברים מחוברים ─────────────

create or replace function p4p_register_site(p_name text, p_url text, p_category text, p_visits int)
returns p4p_sites
language plpgsql volatile security definer set search_path = public as $$
declare r p4p_sites;
begin
  if auth.uid() is null then raise exception 'צריך להתחבר'; end if;
  if (select count(*) from p4p_sites where owner = auth.uid()) >= 5 then
    raise exception 'אפשר לרשום עד 5 אתרים';
  end if;
  insert into p4p_sites(owner, name, url, category, monthly_visits)
  values (auth.uid(), trim(p_name), trim(p_url), coalesce(nullif(trim(p_category), ''), 'כללי'), p_visits)
  returning * into r;
  return r;
end $$;

create or replace function p4p_save_ad(p_site uuid, p_title text, p_body text, p_image text, p_link text)
returns p4p_ads
language plpgsql volatile security definer set search_path = public as $$
declare r p4p_ads;
begin
  if not exists(select 1 from p4p_sites where id = p_site and owner = auth.uid()) then
    raise exception 'האתר הזה לא שלך';
  end if;
  -- בינתיים פרסומת אחת לכל אתר: עדכון מחליף אותה וחוזר לאישור
  update p4p_ads set title = trim(p_title), body = nullif(trim(p_body), ''),
         image_url = nullif(trim(p_image), ''), link_url = trim(p_link),
         status = 'pending', reject_reason = null, updated_at = now()
   where site_id = p_site
  returning * into r;
  if not found then
    insert into p4p_ads(site_id, title, body, image_url, link_url)
    values (p_site, trim(p_title), nullif(trim(p_body), ''), nullif(trim(p_image), ''), trim(p_link))
    returning * into r;
  end if;
  return r;
end $$;

-- 14 הימים האחרונים, לגרף בלוח הבקרה
create or replace function p4p_daily(p_site uuid, p_days int default 14)
returns table(day date, shown bigint, received bigint, clicks_in bigint)
language sql stable security definer set search_path = public as $$
  with d as (select generate_series(current_date - (least(p_days, 90) - 1), current_date, '1 day')::date as day)
  select d.day,
    (select count(*) from p4p_impressions i where i.host_site_id = p_site and i.credited and i.seen_at::date = d.day),
    (select count(*) from p4p_impressions i where i.ad_site_id = p_site and i.credited and i.seen_at::date = d.day),
    (select count(*) from p4p_impressions i where i.ad_site_id = p_site and i.clicked_at::date = d.day)
  from d
  where exists(select 1 from p4p_sites s where s.id = p_site and (s.owner = auth.uid() or p4p_is_admin()))
  order by d.day;
$$;

-- ───────────── מנהל ─────────────

create or replace function p4p_admin_site(p_id uuid, p_status text, p_note text default null, p_add_credits numeric default 0)
returns void
language plpgsql volatile security definer set search_path = public as $$
declare s p4p_settings;
begin
  if not p4p_is_admin() then raise exception 'רק מנהל'; end if;
  select * into s from p4p_settings where id = 1;
  update p4p_sites set
    status = coalesce(p_status, status),
    note = coalesce(p_note, note),
    credits = credits + coalesce(p_add_credits, 0)
            + case when p_status = 'approved' and not welcomed then s.welcome_credits else 0 end,
    welcomed = welcomed or coalesce(p_status = 'approved', false)
  where id = p_id;
end $$;

create or replace function p4p_admin_ad(p_id uuid, p_status text, p_reason text default null)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not p4p_is_admin() then raise exception 'רק מנהל'; end if;
  update p4p_ads set status = p_status, reject_reason = p_reason, updated_at = now() where id = p_id;
end $$;

create or replace function p4p_admin_house_ad(p_id uuid, p_title text, p_body text, p_image text, p_link text, p_active boolean)
returns p4p_ads
language plpgsql volatile security definer set search_path = public as $$
declare r p4p_ads;
begin
  if not p4p_is_admin() then raise exception 'רק מנהל'; end if;
  if p_id is null then
    insert into p4p_ads(is_house, title, body, image_url, link_url, status)
    values (true, trim(p_title), nullif(trim(p_body), ''), nullif(trim(p_image), ''), trim(p_link),
            case when p_active then 'approved' else 'paused' end)
    returning * into r;
  else
    update p4p_ads set title = trim(p_title), body = nullif(trim(p_body), ''), image_url = nullif(trim(p_image), ''),
           link_url = trim(p_link), status = case when p_active then 'approved' else 'paused' end, updated_at = now()
     where id = p_id and is_house
    returning * into r;
  end if;
  return r;
end $$;

create or replace function p4p_admin_delete_ad(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not p4p_is_admin() then raise exception 'רק מנהל'; end if;
  delete from p4p_ads where id = p_id and is_house;
end $$;

create or replace function p4p_admin_settings(p_ratio numeric, p_house_share numeric, p_welcome numeric)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not p4p_is_admin() then raise exception 'רק מנהל'; end if;
  if p_ratio not between 0.1 and 1 or p_house_share not between 0 and 0.9 or p_welcome < 0 then
    raise exception 'ערכים לא הגיוניים';
  end if;
  update p4p_settings set ratio = p_ratio, house_share = p_house_share, welcome_credits = p_welcome where id = 1;
end $$;

-- כמה הצגות היו ב-30 הימים האחרונים, וכמה מהן היו שלך (המשבצות למכירה)
create or replace function p4p_admin_totals() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not p4p_is_admin() then raise exception 'רק מנהל'; end if;
  return (select jsonb_build_object(
    'seen', count(*) filter (where credited),
    'house', count(*) filter (where credited and ad_site_id is null),
    'clicks', count(*) filter (where clicked_at is not null),
    'sites', (select count(*) from p4p_sites where status = 'approved'),
    'silent', (select count(*) from p4p_sites where status = 'approved'
                 and (last_served_at is null or last_served_at < now() - interval '48 hours')))
    from p4p_impressions where created_at > now() - interval '30 days');
end $$;

revoke all on function p4p_ip_hash() from public, anon, authenticated;
grant execute on function p4p_serve(text, text), p4p_seen(uuid), p4p_click(uuid) to anon, authenticated;
revoke execute on function p4p_register_site(text, text, text, int), p4p_save_ad(uuid, text, text, text, text),
  p4p_daily(uuid, int), p4p_admin_site(uuid, text, text, numeric), p4p_admin_ad(uuid, text, text),
  p4p_admin_house_ad(uuid, text, text, text, text, boolean), p4p_admin_delete_ad(uuid),
  p4p_admin_settings(numeric, numeric, numeric), p4p_admin_totals() from public, anon;
grant execute on function p4p_register_site(text, text, text, int), p4p_save_ad(uuid, text, text, text, text),
  p4p_daily(uuid, int), p4p_admin_site(uuid, text, text, numeric), p4p_admin_ad(uuid, text, text),
  p4p_admin_house_ad(uuid, text, text, text, text, boolean), p4p_admin_delete_ad(uuid),
  p4p_admin_settings(numeric, numeric, numeric), p4p_admin_totals() to authenticated;

-- ───────────── תמונות הפרסומות ─────────────
-- כל משתמש מעלה רק לתיקייה שלו; כולם יכולים לראות (הפרסומות מוצגות באתרים אחרים)

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('p4p-ads', 'p4p-ads', true, 1048576, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do nothing;

drop policy if exists p4p_ads_upload on storage.objects;
create policy p4p_ads_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'p4p-ads' and (storage.foldername(name))[1] = auth.uid()::text);

-- ───────────── אחרי ההרצה הראשונה ─────────────
-- 1. נכנסים לאתר ומתחברים פעם אחת עם המייל שלך.
-- 2. מריצים (עם המייל שלך):
--      insert into p4p_admins(user_id) select id from auth.users where email = 'המייל-שלך';
-- 3. בבק אופיס (admin.html) רושמים את האתר עצמו ומאשרים אותו, ואת המפתח שלו שמים ב-js/config.js.
