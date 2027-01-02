-- NV Sir Helpdesk · students and parents (Action Plan point 14).
-- Lives in the Readiness Tower's Supabase project; adds only hd_* objects. Changes nothing that exists.
-- Needs universe/sql/projects.sql (mu_*) and universe/sql/branding.sql (bl_ok, bl_centres). Safe to run again. Undo: helpdesk_rollback.sql.
-- Holds no names, numbers or cases: those are only in the database.
-- The public form starts CLOSED. While it is closed only signed-in Motion people can send it, to try it out.

create table if not exists public.hd_members (
  id uuid primary key default gen_random_uuid(), email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role text not null check (role in ('desk','lead','dept')), dept text check (dept in ('Academics','Operations','Finance')),
  added_by text not null, added_at timestamptz not null default now(), check ((role = 'dept') = (dept is not null)));
create unique index if not exists hd_members_u on public.hd_members(email, role, coalesce(dept,''));
create table if not exists public.hd_settings (key text primary key, value jsonb not null);
insert into public.hd_settings values ('open','false'), ('hours','{"Urgent":[2,24],"High":[8,48],"Normal":[24,72]}'), ('contact','{"phone":"","whatsapp":"","email":""}') on conflict (key) do nothing;
create table if not exists public.hd_cases (
  id uuid primary key default gen_random_uuid(), no int generated always as identity (start with 1001),
  code text not null default upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),
  who text not null check (who in ('Student','Parent','Other')), name text not null check (length(btrim(name)) between 2 and 80),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'), email text not null default '' check (length(email) <= 120),
  student text not null default '' check (length(student) <= 80), course text not null default '' check (length(course) <= 80),
  centre_k text not null, centre text not null, topic text not null, body text not null check (length(btrim(body)) between 10 and 2000),
  private boolean not null default false,    -- the person asked that their centre is not told who they are
  sensitive boolean not null default false,  -- safety cases: only the helpdesk, leadership and the one named person
  key_issue boolean not null default false,  -- shown to NV Sir first
  source text not null default 'Form' check (source in ('Form','Call','WhatsApp','Email','Visit')), logged_by text not null default '',
  dept text check (dept in ('Academics','Operations','Finance','Study centre','Helpdesk')), priority text not null default 'Normal' check (priority in ('Urgent','High','Normal')),
  owner text not null default '', state text not null default 'New' check (state in ('New','In progress','Waiting for student','Answered','Closed')),
  reply_due timestamptz not null, due timestamptz not null, first_reply_at timestamptz, waiting_at timestamptz, answered_at timestamptz, closed_at timestamptz,
  reopened int not null default 0, stars int check (stars between 1 and 5), stars_note text not null default '' check (length(stars_note) <= 500),
  gone boolean not null default false, at timestamptz not null default now(), moved_at timestamptz not null default now());
create index if not exists hd_cases_open on public.hd_cases(state) where state <> 'Closed';
create index if not exists hd_cases_phone on public.hd_cases(phone, at desc);
-- kind: public (the student sees it) · note (staff only) · lead (a message from leadership, staff only) · system (staff only)
create table if not exists public.hd_events (id bigint generated always as identity primary key, case_id uuid not null references public.hd_cases(id) on delete cascade,
  at timestamptz not null default now(), who text not null, student boolean not null default false, kind text not null check (kind in ('public','note','lead','system')), body text not null check (length(body) between 1 and 2000));
create index if not exists hd_events_c on public.hd_events(case_id, id);
create table if not exists public.hd_hits (at timestamptz not null default now(), ip text not null, kind text not null);
create index if not exists hd_hits_i on public.hd_hits(ip, kind, at desc);
create table if not exists public.hd_log (id bigint generated always as identity primary key, at timestamptz not null default now(), who text not null, what text not null);

create or replace function public.hd_say(t text) returns void language sql security definer set search_path = public as $$ insert into hd_log(who, what) values (coalesce(nullif(mu_email(),''),'system'), t) $$;
create or replace function public.hd_need(ok boolean) returns void language plpgsql immutable as $$ begin if not coalesce(ok, false) then raise exception 'Your login cannot do this'; end if; end $$;
create or replace function public.hd_ev(c uuid, k text, t text, st boolean default false) returns void language sql security definer set search_path = public as $$
  insert into hd_events(case_id, who, student, kind, body) values (c, case when st then 'Student' else coalesce(nullif(mu_email(),''),'system') end, st, k, t) $$;
create or replace function public.hd_topics() returns table(topic text, dept text, pri text) language sql immutable as $$ values
  ('Classes and teachers','Academics','Normal'), ('Doubts and tests','Academics','Normal'), ('Books, kits and ID card','Operations','Normal'), ('Motion app and login','Operations','High'),
  ('Fees, receipts and refunds','Finance','High'), ('Centre building and staff','Study centre','Normal'), ('Safety, harassment or stress','Helpdesk','Urgent'), ('Something else','Helpdesk','Normal') $$;
-- every centre a student can choose; Kota first
create or replace function public.hd_centres() returns table(k text, name text, poc_email text) language sql stable security definer set search_path = public as $$
  select 'kotacampus', 'Kota main campus', '' union all select c.k, c.name, c.poc_email from bl_centres() c where c.k <> 'kotacampus' $$;

create or replace function public.hd_has(r text) returns boolean language sql stable security definer set search_path = public as $$ select bl_ok() and exists (select 1 from hd_members where email = mu_email() and role = r) $$;
-- admin: Super Admins · desk: the helpdesk team · lead: NV Sir and leadership · dept: a department · poc: an Ops POC, for their centres · staff: may log a case and follow it
create or replace function public.hd_role() returns text language sql stable security definer set search_path = public as $$
  select case when not bl_ok() then 'none' when mu_can_add() then 'admin' when hd_has('desk') then 'desk' when hd_has('lead') then 'lead' when hd_has('dept') then 'dept'
    when exists (select 1 from bl_centres() c where c.poc_email = mu_email()) then 'poc' else 'staff' end $$;
create or replace function public.hd_mine() returns text[] language sql stable security definer set search_path = public as $$ select coalesce(array_agg(c.k), '{}') from bl_centres() c where c.poc_email = mu_email() $$;
create or replace function public.hd_depts() returns text[] language sql stable security definer set search_path = public as $$ select coalesce(array_agg(dept), '{}') from hd_members where email = mu_email() and role = 'dept' $$;
-- a new case is seen only by the helpdesk until it is sent on, because a student may have chosen the wrong topic
-- 0 nothing · 1 follow (the person who logged it) · 2 work on it · 3 everything
create or replace function public.hd_level(c hd_cases, r text, ks text[], ds text[]) returns int language sql stable set search_path = public as $$
  select case when c.gone or r = 'none' then 0 when r in ('admin','desk','lead') then 3 when c.owner = mu_email() and c.owner <> '' then 2
    when not c.sensitive and c.state <> 'New' and c.dept = any(ds) then 2 when not c.sensitive and c.state <> 'New' and c.dept = 'Study centre' and c.centre_k = any(ks) then 2
    when c.logged_by = mu_email() and c.logged_by <> '' then 1 else 0 end $$;
create or replace function public.hd_json(c hd_cases, l int) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', c.id, 'no', c.no, 'who', c.who, 'centre', c.centre, 'k', c.centre_k, 'topic', c.topic, 'body', c.body, 'course', c.course, 'private', c.private, 'sensitive', c.sensitive, 'key', c.key_issue,
    'source', c.source, 'dept', c.dept, 'priority', c.priority, 'owner', c.owner, 'state', c.state, 'reply_due', c.reply_due, 'due', c.due, 'first', c.first_reply_at, 'answered', c.answered_at, 'closed', c.closed_at,
    'reopened', c.reopened, 'stars', c.stars, 'stars_note', c.stars_note, 'at', c.at, 'moved', c.moved_at, 'level', l, 'logged', c.logged_by) ||
    case when l = 2 and c.private and c.dept = 'Study centre' then jsonb_build_object('hidden', true, 'name', 'Name kept private', 'phone', '', 'email', '', 'student', '')
      else jsonb_build_object('hidden', false, 'name', c.name, 'phone', c.phone, 'email', c.email, 'student', c.student) end ||
    case when l = 3 or (l = 1 and c.logged_by <> '') then jsonb_build_object('code', c.code) else '{}' end ||
    jsonb_build_object('events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'who', e.who, 'student', e.student, 'kind', e.kind, 'body', e.body) order by e.id) from hd_events e where e.case_id = c.id and (l >= 2 or e.kind = 'public')), '[]')) $$;

-- ---------- public side (no sign-in) ----------
create or replace function public.hd_open() returns boolean language sql stable security definer set search_path = public as $$ select coalesce((select value = 'true'::jsonb from hd_settings where key = 'open'), false) $$;
-- a one-way mark of the caller's network, only to stop floods; removed after a day
create or replace function public.hd_ip() returns text language plpgsql stable set search_path = public as $$
declare h text := current_setting('request.headers', true); begin return md5('hd' || coalesce(btrim(split_part(nullif(h,'')::jsonb->>'x-forwarded-for', ',', 1)), '-')); exception when others then return 'x'; end $$;
create or replace function public.hd_slow(k text, n int) returns boolean language plpgsql security definer set search_path = public as $$
begin delete from hd_hits where at < now() - interval '1 day'; if (select count(*) from hd_hits where ip = hd_ip() and kind = k and at > now() - interval '1 hour') >= n then return true; end if;
  insert into hd_hits(ip, kind) values (hd_ip(), k); return false; end $$;

create or replace function public.hd_form() returns jsonb language sql stable security definer set search_path = public as $$
  select case when hd_open() or hd_role() <> 'none' then jsonb_build_object('open', hd_open(), 'preview', not hd_open(), 'contact', (select value from hd_settings where key = 'contact'),
    'centres', (select jsonb_agg(jsonb_build_object('k', k, 'name', name) order by k <> 'kotacampus', name) from hd_centres()), 'topics', (select jsonb_agg(topic) from hd_topics())) else jsonb_build_object('open', false, 'preview', false) end $$;
create or replace function public.hd_raise(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare r text := hd_role(); c record; t record; h jsonb; n hd_cases; src text := 'Form'; ph text := right(regexp_replace(coalesce(p->>'phone',''), '[^0-9]', '', 'g'), 10); begin
  if r = 'none' and not hd_open() then raise exception 'The helpdesk form is not open yet'; end if;
  if coalesce(p->>'website','') <> '' then return jsonb_build_object('no', 1000, 'code', 'RECEIVED00'); end if;
  if r = 'none' and hd_slow('raise', 15) then raise exception 'Too many cases from this network in an hour. Please try again later.'; end if;
  if r <> 'none' and p->>'source' in ('Call','WhatsApp','Email','Visit') then src := p->>'source'; end if;
  if ph !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a 10-digit mobile number'; end if;
  if length(btrim(coalesce(p->>'body',''))) < 10 then raise exception 'Tell us a little more about the problem'; end if;
  if r = 'none' and (select count(*) from hd_cases where phone = ph and at > now() - interval '1 day') >= 5 then raise exception 'This number has sent 5 cases today. Please add to a case you already have.'; end if;
  select * into c from hd_centres() x where x.k = p->>'centre'; if c.k is null then raise exception 'Choose your centre'; end if;
  select * into t from hd_topics() x where x.topic = p->>'topic'; if t.topic is null then raise exception 'Choose what it is about'; end if;
  select value->t.pri into h from hd_settings where key = 'hours';
  insert into hd_cases(who, name, phone, email, student, course, centre_k, centre, topic, body, private, sensitive, key_issue, source, logged_by, dept, priority, reply_due, due)
  values (p->>'who', btrim(p->>'name'), ph, btrim(coalesce(p->>'email','')), btrim(coalesce(p->>'student','')), btrim(coalesce(p->>'course','')), c.k, c.name, t.topic, btrim(p->>'body'), coalesce((p->>'private')::boolean, false),
    t.topic like 'Safety%', t.topic like 'Safety%', src, case when r = 'none' then '' else mu_email() end, t.dept, t.pri, now() + (h->>0)::int * interval '1 hour', now() + (h->>1)::int * interval '1 hour') returning * into n;
  perform hd_ev(n.id, 'system', case src when 'Form' then 'Case received from the form' else 'Case logged from: '||src end);
  return jsonb_build_object('no', n.no, 'code', n.code, 'id', case when r <> 'none' then n.id end); end $$;
create or replace function public.hd_find(p_no int, p_code text) returns hd_cases language sql stable security definer set search_path = public as $$
  select c from hd_cases c where c.no = p_no and c.code = upper(btrim(p_code)) and not c.gone $$;
create or replace function public.hd_track(p_no int, p_code text) returns jsonb language plpgsql security definer set search_path = public as $$
declare c hd_cases; begin
  c := hd_find(p_no, p_code);
  if c.id is null then return case when hd_slow('miss', 20) then jsonb_build_object('slow', true) else jsonb_build_object('none', true) end; end if;
  return jsonb_build_object('no', c.no, 'topic', c.topic, 'centre', c.centre, 'body', c.body, 'at', c.at, 'due', case when c.state in ('New','In progress') then c.due end, 'stars', c.stars,
    'state', case c.state when 'New' then 'Received' when 'In progress' then 'Being solved' when 'Waiting for student' then 'We need your reply' else c.state end,
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'me', e.student, 'body', e.body) order by e.id) from hd_events e where e.case_id = c.id and e.kind = 'public'), '[]')); end $$;
-- the student adds a message; if the helpdesk was waiting for it, the clock starts again with the waiting time added
create or replace function public.hd_back(c hd_cases) returns void language sql security definer set search_path = public as $$
  update hd_cases set state = 'In progress', moved_at = now(), due = case when c.state = 'Waiting for student' then c.due + (now() - c.waiting_at) else greatest(c.due, now() + interval '24 hours') end, waiting_at = null, answered_at = null, closed_at = null,
    reopened = c.reopened + case when c.state in ('Answered','Closed') then 1 else 0 end, key_issue = c.key_issue or (c.state in ('Answered','Closed') and c.reopened >= 1) where id = c.id $$;
create or replace function public.hd_reply(p_no int, p_code text, p_text text) returns jsonb language plpgsql security definer set search_path = public as $$
declare c hd_cases; begin
  select * into c from hd_cases where id = (hd_find(p_no, p_code)).id for update; if c.id is null then raise exception 'We could not find this case'; end if;
  if length(btrim(coalesce(p_text,''))) not between 2 and 2000 then raise exception 'Type your message'; end if;
  if (select count(*) from hd_events where case_id = c.id and student and at > now() - interval '1 day') >= 15 then raise exception 'You have sent many messages today. The helpdesk will reply soon.'; end if;
  if c.state = 'Closed' and c.closed_at < now() - interval '30 days' then raise exception 'This case is closed. Please send a new one.'; end if;
  perform hd_ev(c.id, 'public', btrim(p_text), true);
  if c.state in ('Waiting for student','Answered','Closed') then perform hd_back(c); else update hd_cases set moved_at = now() where id = c.id; end if;
  return hd_track(p_no, p_code); end $$;
create or replace function public.hd_rate(p_no int, p_code text, p_ok boolean, p_stars int, p_note text) returns jsonb language plpgsql security definer set search_path = public as $$
declare c hd_cases; begin
  select * into c from hd_cases where id = (hd_find(p_no, p_code)).id for update; if c.id is null then raise exception 'We could not find this case'; end if;
  if c.state not in ('Answered','Closed') then raise exception 'You can rate the case after it is answered'; end if;
  if p_ok then
    if p_stars is null or p_stars not between 1 and 5 then raise exception 'Choose 1 to 5 stars'; end if;
    update hd_cases set stars = p_stars, stars_note = left(btrim(coalesce(p_note,'')), 500), state = 'Closed', closed_at = coalesce(closed_at, now()), moved_at = now(), key_issue = key_issue or p_stars <= 2 where id = c.id;
    perform hd_ev(c.id, 'system', 'Student confirmed it is solved: '||p_stars||' of 5 stars');
  else
    if length(btrim(coalesce(p_note,''))) < 2 then raise exception 'Tell us what is still wrong'; end if;
    if c.state = 'Closed' and c.closed_at < now() - interval '30 days' then raise exception 'This case is closed. Please send a new one.'; end if;
    perform hd_ev(c.id, 'public', left(btrim(p_note), 2000), true); perform hd_back(c); perform hd_ev(c.id, 'system', 'Student said it is not solved, so the case is open again');
  end if; return hd_track(p_no, p_code); end $$;

-- ---------- staff side ----------
create or replace function public.hd_home() returns jsonb language plpgsql security definer set search_path = public as $$
declare r text := hd_role(); ks text[]; ds text[]; x record; begin
  if r = 'none' then raise exception 'This account cannot open the helpdesk'; end if;
  -- an answered case closes by itself after 3 days without a word from the student
  for x in update hd_cases set state = 'Closed', closed_at = now() where state = 'Answered' and answered_at < now() - interval '3 days' and not gone returning id loop insert into hd_events(case_id, who, kind, body) values (x.id, 'system', 'system', 'Closed: no reply for 3 days after the answer'); end loop;
  ks := hd_mine(); ds := hd_depts();
  return jsonb_build_object('me', jsonb_build_object('email', mu_email(), 'role', r, 'depts', ds, 'pocs', cardinality(ks), 'name', coalesce((select full_name from people where dataset = 'live' and lower(email) = mu_email() and removed_at is null limit 1), '')),
    'now', now(), 'open', hd_open(), 'settings', (select jsonb_object_agg(key, value) from hd_settings where key <> 'open'),
    'topics', (select jsonb_agg(jsonb_build_object('t', topic, 'd', dept, 'p', pri)) from hd_topics()),
    'centres', (select jsonb_agg(jsonb_build_object('k', k, 'name', name, 'poc', poc_email <> '') order by k <> 'kotacampus', name) from hd_centres()),
    'cases', coalesce((select jsonb_agg(hd_json(q.c, q.l) order by (q.c).at desc) from (select c, hd_level(c, r, ks, ds) l from hd_cases c where hd_level(c, r, ks, ds) > 0 order by (c.state <> 'Closed') desc, c.at desc limit 1500) q), '[]'),
    'total', (select count(*) from hd_cases c where hd_level(c, r, ks, ds) > 0),
    'members', case when r in ('admin','desk','lead') then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'email', email, 'role', role, 'dept', dept) order by role, dept, email) from hd_members), '[]') end,
    'log', case when r = 'admin' then coalesce((select jsonb_agg(z) from (select jsonb_build_object('at', at, 'who', who, 'what', what) z from hd_log order by id desc limit 50) q), '[]') end); end $$;
create or replace function public.hd_get(p_id uuid, need int) returns hd_cases language plpgsql security definer set search_path = public as $$
declare c hd_cases; begin select * into c from hd_cases where id = p_id for update; perform hd_need(c.id is not null and hd_level(c, hd_role(), hd_mine(), hd_depts()) >= need); return c; end $$;
-- the helpdesk sends a case to a department, sets how urgent it is and, if needed, names one person
create or replace function public.hd_send(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare c hd_cases; d text := p->>'dept'; pr text := p->>'priority'; o text := lower(btrim(coalesce(p->>'owner',''))); h jsonb; k record; begin
  perform hd_need(hd_role() in ('admin','desk')); c := hd_get(p_id, 3);
  if c.state in ('Answered','Closed') then raise exception 'This case is already answered. Reopen it first.'; end if;
  if d is null or pr is null then raise exception 'Choose the department and how urgent it is'; end if;
  select * into k from hd_centres() x where x.k = coalesce(p->>'centre', c.centre_k); if k.k is null then raise exception 'Choose the centre'; end if;
  if o <> '' and not (mu_can_sign_in(o) or cc_role(o) <> 'none') then raise exception 'This email cannot sign in to Motion Universe'; end if;
  if c.sensitive and d <> 'Helpdesk' and o = '' then raise exception 'This is a safety case. Name one person; the rest of the department will not see it.'; end if;
  if not c.sensitive and o = '' and d = 'Study centre' and k.poc_email = '' then raise exception 'No Operations POC is set for this centre. Type the email of the person who will handle it.'; end if;
  if not c.sensitive and o = '' and d in ('Academics','Operations','Finance') and not exists (select 1 from hd_members where role = 'dept' and dept = d) then raise exception 'Nobody is added for % yet. Type an email, or add the team in People.', d; end if;
  select value->pr into h from hd_settings where key = 'hours'; if h is null then raise exception 'Choose how urgent it is'; end if;
  update hd_cases set dept = d, priority = pr, owner = o, centre_k = k.k, centre = k.name, state = case when state = 'New' then 'In progress' else state end, moved_at = now(),
    reply_due = case when pr <> c.priority then c.at + (h->>0)::int * interval '1 hour' else reply_due end, due = case when pr <> c.priority then c.at + (h->>1)::int * interval '1 hour' else due end where id = c.id;
  perform hd_ev(c.id, 'system', 'Sent to '||d||case when o <> '' then ' ('||o||')' else '' end||', '||lower(pr)||' priority'||case when k.k <> c.centre_k then '. Centre changed from '||c.centre||' to '||k.name else '' end);
  if length(btrim(coalesce(p->>'note',''))) > 0 then perform hd_ev(c.id, 'note', left(btrim(p->>'note'), 2000)); end if; end $$;
-- p_kind: reply · ask (waits for the student) · solve · note · lead
create or replace function public.hd_write(p_id uuid, p_kind text, p_text text) returns void language plpgsql security definer set search_path = public as $$
declare c hd_cases; r text := hd_role(); begin c := hd_get(p_id, 2);
  if length(btrim(coalesce(p_text,''))) not between 2 and 2000 then raise exception 'Type your message'; end if;
  if p_kind = 'lead' then perform hd_need(r in ('admin','lead')); perform hd_ev(c.id, 'lead', btrim(p_text)); update hd_cases set key_issue = true, moved_at = now() where id = c.id; return; end if;
  if p_kind = 'note' then perform hd_ev(c.id, 'note', btrim(p_text)); return; end if;
  if p_kind not in ('reply','ask','solve') then raise exception 'Unknown step'; end if;
  if c.state in ('Answered','Closed') then raise exception 'This case is already answered. Reopen it first.'; end if;
  perform hd_ev(c.id, 'public', btrim(p_text));
  update hd_cases set first_reply_at = coalesce(first_reply_at, now()), moved_at = now(),
    state = case p_kind when 'ask' then 'Waiting for student' when 'solve' then 'Answered' else case when state = 'New' then 'In progress' else state end end,
    waiting_at = case p_kind when 'ask' then coalesce(waiting_at, now()) when 'solve' then null else waiting_at end, answered_at = case when p_kind = 'solve' then now() end,
    due = case when p_kind = 'solve' and c.waiting_at is not null then c.due + (now() - c.waiting_at) else c.due end where id = c.id;
  if p_kind <> 'reply' then perform hd_ev(c.id, 'system', case p_kind when 'ask' then 'Waiting for the student' else 'Answered. Waiting for the student to confirm' end); end if; end $$;
create or replace function public.hd_act(p_id uuid, p_what text, p_text text) returns void language plpgsql security definer set search_path = public as $$
declare c hd_cases; r text := hd_role(); t text := btrim(coalesce(p_text,'')); begin c := hd_get(p_id, 2);
  if p_what = 'return' and r not in ('admin','desk','lead') and c.state in ('In progress','Waiting for student') then
    if length(t) < 2 then raise exception 'Say why this is not for your team'; end if;
    update hd_cases set dept = 'Helpdesk', owner = '', state = 'New', moved_at = now(), due = case when waiting_at is not null then due + (now() - waiting_at) else due end, waiting_at = null where id = c.id; perform hd_ev(c.id, 'note', 'Returned to the helpdesk: '||left(t, 1900));
  elsif p_what in ('key','unkey') then perform hd_need(r in ('admin','desk','lead')); update hd_cases set key_issue = (p_what = 'key') where id = c.id; perform hd_ev(c.id, 'system', case p_what when 'key' then 'Marked as a key issue for NV Sir' else 'No longer a key issue' end);
  elsif p_what in ('safe','unsafe') then perform hd_need(r in ('admin','desk')); update hd_cases set sensitive = (p_what = 'safe'), key_issue = key_issue or p_what = 'safe' where id = c.id; perform hd_ev(c.id, 'system', case p_what when 'safe' then 'Marked as a safety case: only the helpdesk, leadership and one named person see it' else 'No longer a safety case' end);
  elsif p_what = 'close' and c.state <> 'Closed' then perform hd_need(r in ('admin','desk')); if length(t) < 2 then raise exception 'Say why you are closing it'; end if;
    update hd_cases set state = 'Closed', closed_at = now(), moved_at = now(), waiting_at = null where id = c.id; perform hd_ev(c.id, 'system', 'Closed by the helpdesk: '||left(t, 1900));
  elsif p_what = 'reopen' and c.state in ('Answered','Closed') then perform hd_need(r in ('admin','desk','lead')); perform hd_back(c); perform hd_ev(c.id, 'system', 'Opened again'||case when t <> '' then ': '||left(t, 1900) else '' end);
  elsif p_what = 'remove' then perform hd_need(r = 'admin'); if length(t) < 2 then raise exception 'Say why you are removing it'; end if; update hd_cases set gone = true where id = c.id; perform hd_say('Removed case '||c.no||': '||left(t, 300));
  else raise exception 'This step is not possible now'; end if; end $$;
create or replace function public.hd_member_add(p_email text, p_role text, p_dept text) returns void language plpgsql security definer set search_path = public as $$
declare m text := lower(btrim(p_email)); begin perform hd_need(hd_role() = 'admin');
  if not (mu_can_sign_in(m) or cc_role(m) <> 'none') then raise exception 'This email cannot sign in to Motion Universe'; end if;
  insert into hd_members(email, role, dept, added_by) values (m, p_role, case when p_role = 'dept' then p_dept end, mu_email()) on conflict do nothing; perform hd_say('Added '||m||' as '||p_role||coalesce(' '||p_dept,'')); end $$;
create or replace function public.hd_member_remove(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare m hd_members; begin perform hd_need(hd_role() = 'admin'); delete from hd_members where id = p_id returning * into m; if m.id is not null then perform hd_say('Removed '||m.email||' as '||m.role); end if; end $$;
create or replace function public.hd_save(p_key text, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare k text; begin perform hd_need(hd_role() = 'admin');
  if p_key = 'open' then
    if jsonb_typeof(p) <> 'boolean' then raise exception 'Unknown step'; end if;
    if p = 'true'::jsonb and not exists (select 1 from hd_members where role = 'desk') then raise exception 'Add the helpdesk owner in People first, so that someone receives the cases'; end if;
  elsif p_key = 'hours' then foreach k in array array['Urgent','High','Normal'] loop
      if (p->k->>0)::int is null or (p->k->>1)::int is null or (p->k->>0)::int not between 1 and 720 or (p->k->>1)::int not between (p->k->>0)::int and 720 then raise exception 'Check the hours for %', k; end if; end loop;
  elsif p_key = 'contact' then if length(p::text) > 400 or coalesce(p->>'whatsapp','') !~ '^([6-9][0-9]{9})?$' then raise exception 'Check the WhatsApp number: 10 digits'; end if;
  else raise exception 'Unknown setting'; end if;
  update hd_settings set value = p where key = p_key; perform hd_say(case p_key when 'open' then case when p = 'true'::jsonb then 'Opened the public form' else 'Closed the public form' end else 'Changed '||p_key end); end $$;

-- no direct table access for anyone; everything goes through the functions above
do $$ declare t text; f record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'hd\_%' loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, public, authenticated', t); end loop;
  for f in select p.oid::regprocedure s, p.proname nm from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hd\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.nm in ('hd_form','hd_raise','hd_track','hd_reply','hd_rate') then execute format('grant execute on function %s to anon, authenticated', f.s); end if;
    if f.nm in ('hd_home','hd_send','hd_write','hd_act','hd_member_add','hd_member_remove','hd_save') then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop; end $$;
