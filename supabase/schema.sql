-- =====================================================================
-- Albay Early Warning System (EWS) — Supabase / PostgreSQL schema
-- =====================================================================
-- Run this first in the Supabase SQL Editor (or `supabase db push`),
-- then run supabase/seed.sql to load the Albay LGU catalog.
--
-- Access model
--   * The Express API (server.ts on Vercel) connects with the
--     SERVICE ROLE key, which bypasses Row Level Security.
--   * The browser (anon key) may only READ public, non-personal data
--     (LGUs, barangays, sensor nodes, thresholds, issued alerts) and
--     INSERT a subscriber registration. It can never read phone numbers.
--   * Staff who sign in with Supabase Auth and are linked to a row in
--     staff_accounts (auth_user_id) can read data for their own LGU;
--     the provincial admin can read everything.
--
-- Safe to re-run: every object is created with IF NOT EXISTS /
-- CREATE OR REPLACE, and enum types are guarded.
-- =====================================================================


-- ---------------------------------------------------------------------
-- Enum types (mirror src/types/ews.ts)
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'alert_level') then
    create type alert_level as enum ('Normal', 'Advisory', 'Watch', 'Alert', 'Evacuate');
  end if;
  if not exists (select 1 from pg_type where typname = 'hazard_zone') then
    create type hazard_zone as enum ('mayon_ring', 'coastal', 'inland_upland');
  end if;
  if not exists (select 1 from pg_type where typname = 'lgu_type') then
    create type lgu_type as enum ('city', 'municipality');
  end if;
  if not exists (select 1 from pg_type where typname = 'metric_key') then
    create type metric_key as enum ('rainfall', 'waterLevel', 'seismic', 'wind');
  end if;
  if not exists (select 1 from pg_type where typname = 'alert_status') then
    create type alert_status as enum ('Active', 'Updated', 'Stand-down');
  end if;
  if not exists (select 1 from pg_type where typname = 'staff_role') then
    create type staff_role as enum ('admin', 'lgu');
  end if;
  if not exists (select 1 from pg_type where typname = 'staff_group') then
    create type staff_group as enum ('Provincial', 'Component cities', 'Municipalities');
  end if;
  if not exists (select 1 from pg_type where typname = 'sensor_node_type') then
    create type sensor_node_type as enum
      ('Rain Gauge', 'Water Level', 'Seismic (RSAM)', 'Anemometer', 'Siren Relay');
  end if;
  if not exists (select 1 from pg_type where typname = 'sms_status') then
    create type sms_status as enum ('Pilot - Logged (No SMS Gateway)', 'Queued', 'Sent', 'Failed');
  end if;
end
$$;

-- Numeric rank so levels can be compared (Normal=0 … Evacuate=4)
create or replace function alert_level_rank(l alert_level)
returns int language sql immutable as $$
  select array_position(enum_range(null::alert_level), l) - 1
$$;

-- Generic updated_at trigger
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- ---------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------

-- Cities and municipalities of Albay, with their latest evaluated state
create table if not exists lgus (
  id                   text primary key,                 -- e.g. 'legazpi'
  name                 text not null,
  type                 lgu_type not null,
  lat                  double precision not null check (lat between -90 and 90),
  lng                  double precision not null check (lng between -180 and 180),
  zone                 hazard_zone not null,
  hazard_profile       text[] not null default '{}',
  has_seismic          boolean not null default false,

  -- latest evaluated state
  current_level        alert_level not null default 'Normal',
  dominant_hazard      text not null default 'Awaiting live feed',
  rainfall_mm_hr       numeric(8,2) not null default 0 check (rainfall_mm_hr >= 0),
  water_level_m        numeric(8,2) not null default 0 check (water_level_m >= 0),
  seismic_rsam         numeric(8,2) not null default 0 check (seismic_rsam >= 0),
  wind_kph             numeric(8,2) not null default 0 check (wind_kph >= 0),
  wind_gusts_kph       numeric(8,2),
  humidity_pct         numeric(5,2),
  pressure_hpa         numeric(7,2),
  soil_moisture        numeric(6,3),
  rainfall_24h_mm      numeric(8,2),
  river_discharge_m3s  numeric(12,3),
  river_source         text check (river_source in ('River discharge model', 'Runoff model')),
  data_source_label    text,
  headline_en          text,
  headline_fil         text,
  last_updated         timestamptz not null default now(),

  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table if not exists barangays (
  id             text primary key,                       -- e.g. 'legazpi-b1'
  lgu_id         text not null references lgus(id) on delete cascade,
  name           text not null,
  population     integer not null default 0 check (population >= 0),
  status         alert_level not null default 'Normal',
  exposure_note  text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (lgu_id, name)
);
create index if not exists barangays_lgu_idx on barangays (lgu_id);

create table if not exists sensor_nodes (
  id          text primary key,                          -- e.g. 'ND-LEG-RN1'
  lgu_id      text not null references lgus(id) on delete cascade,
  type        sensor_node_type not null,
  location    text not null,
  source      text not null,
  online      boolean not null default false,
  battery     numeric(5,2) check (battery between 0 and 100),
  signal      numeric(5,2) check (signal between 0 and 100),
  last_seen   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists sensor_nodes_lgu_idx on sensor_nodes (lgu_id);

-- Alert thresholds per metric (DEFAULT_THRESHOLDS in src/utils/thresholds.ts)
create table if not exists thresholds (
  metric      metric_key primary key,
  label       text not null,
  unit        text not null,
  advisory    numeric(10,2) not null,
  watch       numeric(10,2) not null,
  alert       numeric(10,2) not null,
  evacuate    numeric(10,2) not null,
  updated_at  timestamptz not null default now(),
  check (advisory < watch and watch < alert and alert < evacuate)
);

-- ---------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------
create table if not exists staff_accounts (
  id            text primary key,                        -- e.g. 'staff-legazpi'
  username      text not null unique,
  display_name  text not null,
  role          staff_role not null,
  lgu_id        text references lgus(id) on delete set null,
  staff_group   staff_group not null,
  office        text not null,
  -- link to Supabase Auth once real sign-in is enabled
  auth_user_id  uuid unique references auth.users(id) on delete set null,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint staff_lgu_required check (role = 'admin' or lgu_id is not null)
);

-- Password sign-in (scrypt hashes written by `npm run accounts:create`)
alter table staff_accounts add column if not exists password_hash text
  check (password_hash is null or password_hash like 'scrypt$%');
alter table staff_accounts add column if not exists password_updated_at timestamptz;

-- Password hashes are never readable from the browser, even by signed-in staff:
-- only the server (service role) can read them.
revoke select on staff_accounts from anon, authenticated;
grant select (id, username, display_name, role, lgu_id, staff_group, office, active, created_at, updated_at)
  on staff_accounts to authenticated;

-- ---------------------------------------------------------------------
-- Operational records
-- ---------------------------------------------------------------------

-- SMS alert subscribers (personal data: phone numbers)
create table if not exists subscribers (
  id           uuid primary key default gen_random_uuid(),
  name         text check (char_length(name) <= 120),
  phone        text not null check (phone ~ '^\+639[0-9]{9}$'),   -- normalized +639XXXXXXXXX
  lgu_id       text not null references lgus(id) on delete cascade,
  barangay_id  text not null references barangays(id) on delete cascade,
  min_level    alert_level not null default 'Advisory',
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (phone, barangay_id)
);
create index if not exists subscribers_lgu_idx on subscribers (lgu_id) where active;

-- Advisories issued by operators (always human-confirmed)
create table if not exists alerts (
  id                 uuid primary key default gen_random_uuid(),
  lgu_id             text not null references lgus(id) on delete cascade,
  barangay           text not null,
  level              alert_level not null,
  trigger            text not null,
  advisory_text      text not null,
  advisory_text_fil  text,
  sms_text           text check (char_length(sms_text) <= 160),
  issued_by          text not null,
  issued_by_staff_id text references staff_accounts(id) on delete set null,
  status             alert_status not null default 'Active',
  created_at         timestamptz not null default now()
);
create index if not exists alerts_lgu_time_idx on alerts (lgu_id, created_at desc);

create table if not exists sms_logs (
  id             uuid primary key default gen_random_uuid(),
  alert_id       uuid references alerts(id) on delete set null,
  subscriber_id  uuid references subscribers(id) on delete set null,
  phone          text not null,
  lgu_id         text not null references lgus(id) on delete cascade,
  text           text not null check (char_length(text) <= 160),
  status         sms_status not null default 'Pilot - Logged (No SMS Gateway)',
  created_at     timestamptz not null default now()
);
create index if not exists sms_logs_lgu_time_idx on sms_logs (lgu_id, created_at desc);

create table if not exists siren_logs (
  id            uuid primary key default gen_random_uuid(),
  alert_id      uuid references alerts(id) on delete set null,
  node_id       text not null,
  lgu_id        text references lgus(id) on delete set null,
  level         alert_level not null default 'Alert',
  triggered_by  text not null default 'Operator',
  created_at    timestamptz not null default now()
);
create index if not exists siren_logs_time_idx on siren_logs (created_at desc);

-- Telemetry history (POST /readings and live-feed snapshots)
create table if not exists readings (
  id           bigint generated always as identity primary key,
  lgu_id       text not null references lgus(id) on delete cascade,
  metric       metric_key not null,
  value        numeric(12,3) not null check (value >= 0),
  unit         text not null,
  source       text not null default 'manual',          -- 'manual', 'weather', 'river', 'earthquake'
  observed_at  timestamptz not null default now(),
  created_at   timestamptz not null default now()
);
create index if not exists readings_lgu_metric_time_idx on readings (lgu_id, metric, observed_at desc);

-- Earthquakes near Mayon (deduplicated by feed event id)
create table if not exists seismic_events (
  id           text primary key,                        -- earthquake feed event id
  mag          numeric(4,2) not null,
  place        text not null,
  depth_km     numeric(7,2),
  distance_km  numeric(7,2),
  event_time   timestamptz not null,
  url          text,
  created_at   timestamptz not null default now()
);
create index if not exists seismic_events_time_idx on seismic_events (event_time desc);

-- ---------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['lgus','barangays','sensor_nodes','thresholds','staff_accounts']
  loop
    execute format('drop trigger if exists %I_updated_at on %I', t, t);
    execute format(
      'create trigger %I_updated_at before update on %I for each row execute function set_updated_at()',
      t, t);
  end loop;
end
$$;

-- Subscriber's barangay must belong to the chosen LGU
create or replace function check_subscriber_barangay()
returns trigger language plpgsql as $$
begin
  if not exists (select 1 from barangays b where b.id = new.barangay_id and b.lgu_id = new.lgu_id) then
    raise exception 'Barangay % does not belong to LGU %', new.barangay_id, new.lgu_id;
  end if;
  return new;
end
$$;
drop trigger if exists subscribers_barangay_check on subscribers;
create trigger subscribers_barangay_check
  before insert or update on subscribers
  for each row execute function check_subscriber_barangay();

-- ---------------------------------------------------------------------
-- Helper functions and views
-- ---------------------------------------------------------------------

-- Subscribers who should receive an alert (same rule as App.tsx):
-- everyone in the LGU on a Stand-down, otherwise min_level <= alert level.
create or replace function subscribers_for_alert(
  p_lgu_id text, p_level alert_level, p_status alert_status
)
returns setof subscribers
language sql stable security definer set search_path = public as $$
  select s.*
  from subscribers s
  where s.active
    and s.lgu_id = p_lgu_id
    and (p_status = 'Stand-down' or alert_level_rank(s.min_level) <= alert_level_rank(p_level))
$$;
revoke all on function subscribers_for_alert(text, alert_level, alert_status) from public, anon, authenticated;

-- Province-wide counts for the dashboard / LED wall (no personal data)
create or replace view province_summary with (security_invoker = true) as
select
  count(*)                                                    as lgus_monitored,
  count(*) filter (where alert_level_rank(current_level) >= 2) as lgus_watch_plus,
  count(*) filter (where current_level = 'Advisory')          as lgus_advisory,
  count(*) filter (where current_level = 'Watch')             as lgus_watch,
  count(*) filter (where current_level = 'Alert')             as lgus_alert,
  count(*) filter (where current_level = 'Evacuate')          as lgus_evacuate,
  max(last_updated)                                           as last_updated
from lgus;

-- Signed-in staff member for the current Supabase Auth user
create or replace function current_staff()
returns staff_accounts
language sql stable security definer set search_path = public as $$
  select * from staff_accounts where auth_user_id = auth.uid() and active limit 1
$$;

create or replace function is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from staff_accounts
                   where auth_user_id = auth.uid() and active limit 1), false)
$$;

create or replace function staff_lgu()
returns text language sql stable security definer set search_path = public as $$
  select lgu_id from staff_accounts where auth_user_id = auth.uid() and active limit 1
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table lgus            enable row level security;
alter table barangays       enable row level security;
alter table sensor_nodes    enable row level security;
alter table thresholds      enable row level security;
alter table staff_accounts  enable row level security;
alter table subscribers     enable row level security;
alter table alerts          enable row level security;
alter table sms_logs        enable row level security;
alter table siren_logs      enable row level security;
alter table readings        enable row level security;
alter table seismic_events  enable row level security;

-- Public, non-personal data: anyone may read
drop policy if exists "public read lgus" on lgus;
create policy "public read lgus" on lgus for select using (true);

drop policy if exists "public read barangays" on barangays;
create policy "public read barangays" on barangays for select using (true);

drop policy if exists "public read sensor_nodes" on sensor_nodes;
create policy "public read sensor_nodes" on sensor_nodes for select using (true);

drop policy if exists "public read thresholds" on thresholds;
create policy "public read thresholds" on thresholds for select using (true);

drop policy if exists "public read alerts" on alerts;
create policy "public read alerts" on alerts for select using (true);

drop policy if exists "public read readings" on readings;
create policy "public read readings" on readings for select using (true);

drop policy if exists "public read seismic_events" on seismic_events;
create policy "public read seismic_events" on seismic_events for select using (true);

-- Residents may register themselves, but never read the list back
drop policy if exists "public register subscriber" on subscribers;
create policy "public register subscriber" on subscribers
  for insert to anon, authenticated
  with check (active and char_length(phone) = 13);

-- Staff (Supabase Auth): admin sees all, LGU operator sees own LGU
drop policy if exists "staff read subscribers" on subscribers;
create policy "staff read subscribers" on subscribers
  for select to authenticated
  using (is_admin() or lgu_id = staff_lgu());

drop policy if exists "staff read sms_logs" on sms_logs;
create policy "staff read sms_logs" on sms_logs
  for select to authenticated
  using (is_admin() or lgu_id = staff_lgu());

drop policy if exists "staff read siren_logs" on siren_logs;
create policy "staff read siren_logs" on siren_logs
  for select to authenticated
  using (is_admin() or lgu_id = staff_lgu());

drop policy if exists "staff read own account" on staff_accounts;
create policy "staff read own account" on staff_accounts
  for select to authenticated
  using (is_admin() or auth_user_id = auth.uid());

drop policy if exists "operators issue alerts" on alerts;
create policy "operators issue alerts" on alerts
  for insert to authenticated
  with check (is_admin() or lgu_id = staff_lgu());

-- All other writes (telemetry updates, SMS/siren logs, staff management)
-- go through the server with the service role key, which bypasses RLS.

-- ---------------------------------------------------------------------
-- Realtime: push level changes and new alerts to dashboards / LED wall
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table lgus, alerts;
    exception when duplicate_object then null;
    end;
  end if;
end
$$;
