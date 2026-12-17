-- Working-hour SLA engine. Mon–Sat (weekly offs configurable), 11:00–18:00 IST, holidays excluded.
-- All timestamps stored as timestamptz (UTC); arithmetic done on IST calendar days.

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

-- Working minutes between two instants (overlap with working windows only)
create or replace function wh_between(p_a timestamptz, p_b timestamptz) returns numeric
language plpgsql stable security definer set search_path=public as $$
declare cal jsonb := ct_cal(); tz text := cal->>'tz';
  d date; dend date; s timestamptz; e timestamptz; tot numeric := 0; lo timestamptz; hi timestamptz;
begin
  if p_a is null or p_b is null or p_b <= p_a then return 0; end if;
  d := (p_a at time zone tz)::date; dend := (p_b at time zone tz)::date;
  while d <= dend loop
    if ct_is_workday(d, cal) then
      s := (d + (cal->>'start')::time) at time zone tz;
      e := (d + (cal->>'end')::time) at time zone tz;
      lo := greatest(s, p_a); hi := least(e, p_b);
      if hi > lo then tot := tot + extract(epoch from (hi - lo)); end if;
    end if;
    d := d + 1;
  end loop;
  return round(tot/60.0, 2);
end $$;

-- Subtract working minutes (used only by the demo seeder to place history in the past)
create or replace function wh_sub(p_end timestamptz, p_min numeric) returns timestamptz
language plpgsql stable security definer set search_path=public as $$
declare cal jsonb := ct_cal(); tz text := cal->>'tz';
  d date; s timestamptz; e timestamptz; cur timestamptz := p_end; rem numeric := p_min*60; avail numeric; i int := 0;
begin
  if rem <= 0 then return p_end; end if;
  d := (p_end at time zone tz)::date;
  loop
    i := i+1; if i > 3000 then return null; end if;
    if ct_is_workday(d, cal) then
      s := (d + (cal->>'start')::time) at time zone tz;
      e := (d + (cal->>'end')::time) at time zone tz;
      if cur > e then cur := e; end if;
      if cur > s then
        avail := extract(epoch from (cur - s));
        if rem <= avail then return cur - make_interval(secs => rem); end if;
        rem := rem - avail;
      end if;
    end if;
    d := d - 1;
  end loop;
end $$;

-- Human aging label per confirmed rules (7 working hours = 1 Day)
create or replace function wh_label(p_elapsed numeric, p_sla numeric) returns text language plpgsql immutable as $$
declare h int := floor(p_elapsed/60); dd int; hh int;
begin
  if p_elapsed <= p_sla then return 'Within SLA'; end if;
  if h < 5 then return 'Overdue'; end if;
  dd := h / 7; hh := h % 7;
  if dd = 0 then return h || ' Hours Pending'; end if;
  return dd || case when dd=1 then ' Day' else ' Days' end ||
         case when hh=0 then '' when hh=1 then ' 1 Hour' else ' '||hh||' Hours' end || ' Pending';
end $$;

create or replace function ct_fmt(p timestamptz) returns text language sql stable as $$
  select to_char(p at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM')
$$;
