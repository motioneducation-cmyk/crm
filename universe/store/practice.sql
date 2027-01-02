-- Practice store: stand-ins for what the real database already has (sign-in, centres, working hours, file storage).
-- Runs only inside the visitor's own browser. Never run this on the real database. All names and figures are samples.
create schema if not exists auth; create schema if not exists storage;
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; create role authenticated; end if; end $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('app.jwt', true), ''), '{}')::jsonb $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (bucket_id text, name text, owner_id text); alter table storage.objects enable row level security;
create table centers (id uuid primary key default gen_random_uuid(), dataset text, name text, city text, active boolean default true, removed_at timestamptz, upcoming boolean default false);
create table people (dataset text, full_name text, email text, login_email text, active boolean default true);
insert into people values ('live','Asha (Finance)','finance@practice',null),('live','Vikram (Accounts)','accounts@practice',null),('live','Pankaj (Sheet Room)','dispatch@practice',null),('live','Neha (Operations)','ops@practice',null),('live','Store Admin','admin@practice',null);
create table app_settings (key text primary key, value jsonb); create table holidays (day date, name text);
create or replace function mu_email() returns text language sql stable as $$ select lower(coalesce(auth.jwt()->>'email','')) $$;
create or replace function mu_can_add() returns boolean language sql stable as $$ select mu_email() = 'admin@practice' $$;
create or replace function mu_can_sign_in(p text) returns boolean language sql stable as $$ select true $$;
create or replace function ct_cal() returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce((select value from app_settings where key='work_calendar'),
    '{"tz":"Asia/Kolkata","start":"11:00","end":"18:00","weekly_off":[0]}'::jsonb)
$$;

create or replace function ct_is_workday(d date, cal jsonb) returns boolean language sql stable security definer set search_path=public as $$
  select not (extract(dow from d)::int in (select jsonb_array_elements_text(cal->'weekly_off')::int))
     and not exists (select 1 from holidays h where h.day = d)
$$;

-- Add working minutes to a start time -> deadline
create or replace function wh_add(p_start timestamptz, p_min numeric) returns timestamptz
language plpgsql stable security definer set search_path=public as $$
declare cal jsonb := ct_cal(); tz text := cal->>'tz';
  d date; s timestamptz; e timestamptz; cur timestamptz := p_start; rem numeric := p_min*60; avail numeric; i int := 0;
begin
  if p_start is null then return null; end if;
  if rem <= 0 then return p_start; end if;
  d := (p_start at time zone tz)::date;
  loop
    i := i+1; if i > 3000 then return null; end if;
    if ct_is_workday(d, cal) then
      s := (d + (cal->>'start')::time) at time zone tz;
      e := (d + (cal->>'end')::time) at time zone tz;
      if cur < s then cur := s; end if;
      if cur < e then
        avail := extract(epoch from (e - cur));
        if rem <= avail then return cur + make_interval(secs => rem); end if;
        rem := rem - avail;
      end if;
    end if;
    d := d + 1;
  end loop;
end $$;

