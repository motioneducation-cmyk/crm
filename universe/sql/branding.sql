-- Motion Branding Repository: approved designs, downloads, and centre requests that go to the Ops POC in Ticketing 360.
-- Lives in the Readiness Tower's Supabase project; adds only bl_* objects, one public-read bucket for request photos (bl-refs)
-- and one storage policy. Changes nothing that exists. Needs universe/sql/projects.sql (mu_*) and Connect 360 (cc_centres).
-- Safe to run again. Undo: branding_rollback.sql. Holds no names, emails, centre data or keys: those are only in the database.

create table if not exists public.bl_designs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,80}$'),
  title text not null check (length(btrim(title)) between 2 and 90), about text not null default '' check (length(about) <= 600),
  places text[] not null check (cardinality(places) between 1 and 6 and places <@ array['classroom','reception','counselling','corridor','outside','desk']),
  kind text not null check (length(kind) between 2 and 40), uses text[] not null default '{}' check (uses <@ array['opening','admission','results','motivation','daily']),
  size text not null default '' check (length(size) <= 120), langs text[] not null default '{}' check (langs <@ array['Hindi','English']),
  edit text not null default 'asis' check (edit in ('asis','details')),     -- asis: print as it is · details: centre name, phone… to be filled
  fill text not null default '' check (length(fill) <= 200),
  tags text[] not null default '{}' check (cardinality(tags) <= 60),
  img text check (img ~ '^[A-Za-z0-9_-]{20,80}$'), ratio numeric,
  files jsonb not null default '[]' check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) between 1 and 8),  -- [{k:PDF|CDR|Image, n:label, id:drive id, mb}]
  parts jsonb not null default '[]' check (jsonb_typeof(parts) = 'array' and jsonb_array_length(parts) <= 30),            -- [{n:name, c:[x,y,w,h], s:spot in the 3D room}]
  state text not null default 'Live' check (state in ('Live','Hidden')), pos int not null default 100,
  added_by text not null, added_at timestamptz not null default now(), updated_at timestamptz not null default now(), updated_by text);
create table if not exists public.bl_members (
  id uuid primary key default gen_random_uuid(), email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role text not null check (role in ('admin','brand','view')), added_by text not null, added_at timestamptz not null default now(), unique (email));
create table if not exists public.bl_requests (
  id uuid primary key default gen_random_uuid(), no int generated always as identity,
  centre_k text not null, centre text not null, by_email text not null, by_name text not null default '' check (length(by_name) <= 80), phone text not null default '' check (length(phone) <= 20),
  poc text not null default '', poc_email text not null default '',
  kind text not null check (length(kind) between 2 and 60), design_id uuid references public.bl_designs(id),
  brief text not null check (length(btrim(brief)) between 5 and 1500), size text not null default '' check (length(size) <= 200),
  priority text not null default 'Medium' check (priority in ('Critical','High','Medium','Low')), need_by date not null,
  links text[] not null default '{}' check (cardinality(links) <= 6),
  state text not null default 'With POC' check (state in ('With POC','Needs details','With branding','Completed','Closed')),
  stage text not null default '', ticket text, output text[] not null default '{}',
  mailed boolean not null default false, at timestamptz not null default now(), moved_at timestamptz not null default now(), done_at timestamptz);
create index if not exists bl_req_c on public.bl_requests(centre_k, at desc);
create table if not exists public.bl_events (
  id bigint generated always as identity primary key, request_id uuid not null references public.bl_requests(id) on delete cascade,
  at timestamptz not null default now(), who text not null, what text not null, note text not null default '' check (length(note) <= 1500));
create index if not exists bl_ev_r on public.bl_events(request_id, id);
create table if not exists public.bl_hits (
  id bigint generated always as identity primary key, at timestamptz not null default now(), kind text not null check (kind in ('dl','search')),
  design_id uuid references public.bl_designs(id) on delete cascade, file text, q text check (length(q) <= 120), found int, email text not null, centre text not null default '');
create index if not exists bl_hits_at on public.bl_hits(at desc);
-- what is in the branding Drive folder, refreshed by the Ticketing script
create table if not exists public.bl_files (
  id text primary key, name text not null, folder text not null default '', bytes bigint not null default 0, modified timestamptz,
  skip boolean not null default false, gone boolean not null default false, seen_at timestamptz not null default now());
create table if not exists public.bl_settings (key text primary key, value jsonb not null);
create table if not exists public.bl_log (id bigint generated always as identity primary key, at timestamptz not null default now(), who text not null, what text not null);

create or replace function public.bl_say(t text) returns void language sql security definer set search_path = public as $$ insert into bl_log(who, what) values (coalesce(nullif(mu_email(),''),'system'), t) $$;
create or replace function public.bl_key(t text) returns text language sql immutable set search_path = public as $$ select regexp_replace(lower(coalesce(t,'')), '[^a-z0-9]', '', 'g') $$;

-- every study centre with its Ops POC. Connect 360 is the source; a live Tower centre missing there is added.
create or replace function public.bl_centres() returns table(k text, name text, poc text, poc_email text, emails text[]) language sql stable security definer set search_path = public as $$
  with c as (
    select bl_key(x.name) k, x.name, coalesce(nullif(btrim(x.ops),''),'') poc, x.emails from cc_centres x where x.active
    union all
    select bl_key(t.name), t.name, coalesce((select p.full_name from center_sessions s join people p on p.id = s.ops_poc_id and p.dataset = s.dataset where s.center_id = t.id order by s.created_at desc limit 1),''), '{}'::text[]
    from centers t where t.dataset = 'live' and t.active and t.removed_at is null and not t.upcoming and t.name !~* '\mSIP\M' and not exists (select 1 from cc_centres x where x.active and bl_key(x.name) = bl_key(t.name)))
  select distinct on (c.k) c.k, c.name, c.poc, coalesce((select lower(p.email) from people p where p.dataset = 'live' and p.active and p.removed_at is null and lower(p.full_name) = lower(c.poc) and p.email is not null limit 1),''), coalesce(c.emails,'{}')
  from c order by c.k, cardinality(c.emails) desc nulls last $$;

create or replace function public.bl_ok() returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (mu_can_sign_in(mu_email()) or cc_role(mu_email()) <> 'none') $$;
create or replace function public.bl_admin() returns boolean language sql stable security definer set search_path = public as $$
  select bl_ok() and (mu_can_add() or exists (select 1 from bl_members where email = mu_email() and role = 'admin')) $$;
create or replace function public.bl_role() returns text language sql stable security definer set search_path = public as $$
  select case when not bl_ok() then 'none' when bl_admin() then 'admin'
    when exists (select 1 from bl_members where email = mu_email() and role = 'brand') then 'brand'
    when exists (select 1 from people where dataset = 'live' and active and removed_at is null and can_view_all and lower(email) = mu_email()) or exists (select 1 from bl_members where email = mu_email() and role = 'view') then 'view'
    when exists (select 1 from bl_centres() c where c.poc_email = mu_email()) then 'poc'
    when exists (select 1 from bl_centres() c where mu_email() = any(c.emails)) then 'centre' else 'staff' end $$;
create or replace function public.bl_brand() returns boolean language sql stable security definer set search_path = public as $$ select bl_role() in ('admin','brand') $$;
create or replace function public.bl_need(ok boolean) returns void language plpgsql immutable as $$ begin if not coalesce(ok, false) then raise exception 'Your login cannot do this'; end if; end $$;

create or replace function public.bl_req_json(r bl_requests) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', r.id, 'no', r.no, 'centre', r.centre, 'by', coalesce(nullif(r.by_name,''), r.by_email), 'poc', r.poc, 'kind', r.kind, 'design', (select slug from bl_designs d where d.id = r.design_id), 'brief', r.brief, 'size', r.size, 'priority', r.priority,
    'need_by', r.need_by, 'links', r.links, 'state', r.state, 'stage', r.stage, 'ticket', r.ticket, 'output', r.output, 'at', r.at, 'moved', r.moved_at, 'done', r.done_at,
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'who', e.who, 'what', e.what, 'note', e.note) order by e.id) from bl_events e where e.request_id = r.id), '[]')) $$;

-- everything one person may see, in one call. An admin can look at it as another login (p_as, with a centre or a POC name); nobody else can.
create or replace function public.bl_home(p_as text default null, p_who text default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me text := mu_email(); real text := bl_role(); r text; cs text[]; allc jsonb; mine jsonb; begin
  if real = 'none' then raise exception 'This account cannot open the Branding Repository'; end if;
  r := real;
  if p_as is not null and p_as in ('centre','poc','brand','view','staff') then perform bl_need(real = 'admin'); r := p_as; end if;
  if r = 'centre' then select array_agg(c.k) into cs from bl_centres() c where case when r = real then me = any(c.emails) else c.k = p_who end;
  elsif r = 'poc' then select array_agg(c.k) into cs from bl_centres() c where case when r = real then c.poc_email = me else c.poc = p_who end; end if;
  cs := coalesce(cs, '{}');
  select coalesce(jsonb_agg(jsonb_build_object('k', c.k, 'name', c.name, 'poc', c.poc) order by c.name), '[]') into allc from bl_centres() c where r in ('admin','staff','view','brand') or c.k = any(cs);
  return jsonb_build_object('me', jsonb_build_object('email', me, 'role', r, 'real', real, 'name', coalesce((select full_name from people where dataset = 'live' and lower(email) = me and removed_at is null limit 1), '')),
    'designs', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'slug', d.slug, 'title', d.title, 'about', d.about, 'places', d.places, 'kind', d.kind, 'uses', d.uses, 'size', d.size, 'langs', d.langs, 'edit', d.edit, 'fill', d.fill, 'tags', d.tags, 'img', d.img, 'ratio', d.ratio, 'files', d.files, 'parts', d.parts, 'state', d.state, 'pos', d.pos, 'added', d.added_at, 'updated', d.updated_at,
        'dl', (select count(*) from bl_hits h where h.design_id = d.id and h.kind = 'dl')) order by d.pos, d.title) from bl_designs d where d.state = 'Live' or r in ('admin','brand')), '[]'),
    'centres', allc,
    'requests', coalesce((select jsonb_agg(x) from (select bl_req_json(q) x from bl_requests q where r in ('admin','brand','view') or q.centre_k = any(cs) or (q.by_email = me and r = real) order by q.at desc limit 300) z), '[]'),
    'pocs', case when real = 'admin' then (select coalesce(jsonb_agg(distinct c.poc), '[]') from bl_centres() c where c.poc <> '') end,
    'allcentres', case when real = 'admin' then (select jsonb_agg(jsonb_build_object('k', c.k, 'name', c.name) order by c.name) from bl_centres() c) end,
    'members', case when r = 'admin' then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'email', email, 'role', role) order by role, email) from bl_members), '[]') end,
    'files', case when r in ('admin','brand') then coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'folder', f.folder, 'mb', round(f.bytes/1e6, 1), 'at', f.modified) order by f.folder, f.name) from bl_files f
        where not f.skip and not f.gone and not exists (select 1 from bl_designs d where d.img = f.id or d.files @> jsonb_build_array(jsonb_build_object('id', f.id)))), '[]') end,
    'gone', case when r in ('admin','brand') then coalesce((select jsonb_agg(distinct d.title) from bl_designs d join bl_files f on f.gone and (d.img = f.id or d.files @> jsonb_build_array(jsonb_build_object('id', f.id)))), '[]') end,
    'scan', (select value from bl_settings where key = 'scan'),
    'stats', case when r in ('admin','brand','view') then jsonb_build_object(
        'dl30', (select count(*) from bl_hits where kind = 'dl' and at > now() - interval '30 days'), 'people30', (select count(distinct email) from bl_hits where at > now() - interval '30 days'),
        'centres30', (select count(distinct centre) from bl_hits where centre <> '' and kind = 'dl' and at > now() - interval '30 days'),
        'top', coalesce((select jsonb_agg(jsonb_build_array(t, n)) from (select d.title t, count(*) n from bl_hits h join bl_designs d on d.id = h.design_id where h.kind = 'dl' and h.at > now() - interval '30 days' group by 1 order by 2 desc, 1 limit 10) q), '[]'),
        'bycentre', coalesce((select jsonb_agg(jsonb_build_array(c, n)) from (select centre c, count(*) n from bl_hits where kind = 'dl' and centre <> '' and at > now() - interval '30 days' group by 1 order by 2 desc, 1 limit 10) q), '[]'),
        'missed', coalesce((select jsonb_agg(jsonb_build_array(t, n)) from (select lower(btrim(q)) t, count(distinct email) n from bl_hits h where h.kind = 'search' and h.found = 0 and h.at > now() - interval '60 days' group by 1 order by 2 desc, max(at) desc limit 15) z), '[]')) end); end $$;

create or replace function public.bl_hit(p_kind text, p_design uuid, p_text text, p_found int) returns void language plpgsql security definer set search_path = public as $$
begin perform bl_need(bl_ok());
  if (select count(*) from bl_hits where email = mu_email() and at > now() - interval '1 hour') > 300 then return; end if;
  insert into bl_hits(kind, design_id, file, q, found, email, centre) values (p_kind, p_design, case when p_kind = 'dl' then left(p_text, 20) end, case when p_kind = 'search' then left(btrim(p_text), 120) end, p_found, mu_email(),
    coalesce((select c.name from bl_centres() c where mu_email() = any(c.emails) limit 1), '')); end $$;

-- a centre (for itself), its POC, or Motion staff raise a request; it always goes to that centre's Ops POC first
create or replace function public.bl_request(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me text := mu_email(); r text := bl_role(); c record; n bl_requests; l text[]; begin
  perform bl_need(r <> 'none');
  select * into c from bl_centres() x where x.k = p->>'centre'; if c.k is null then raise exception 'Choose the study centre'; end if;
  if r = 'centre' then perform bl_need(me = any(c.emails)); end if;
  if (p->>'need_by')::date < (now() at time zone 'Asia/Kolkata')::date then raise exception 'The needed-by date has passed'; end if;
  if (select count(*) from bl_requests where by_email = me and at > now() - interval '1 day') >= 20 then raise exception 'You have sent 20 requests today. Please speak to your Operations POC.'; end if;
  select coalesce(array_agg(btrim(x)), '{}') into l from jsonb_array_elements_text(coalesce(p->'links', '[]')) x where btrim(x) <> '';
  if exists (select 1 from unnest(l) x where x !~* '^https://[^\s<>"]+$' or length(x) > 600) then raise exception 'A reference link must start with https://'; end if;
  insert into bl_requests(centre_k, centre, by_email, by_name, phone, poc, poc_email, kind, design_id, brief, size, priority, need_by, links)
  values (c.k, c.name, me, btrim(coalesce(p->>'name','')), btrim(coalesce(p->>'phone','')), c.poc, c.poc_email, p->>'kind', (select id from bl_designs where slug = p->>'design'), btrim(p->>'brief'), btrim(coalesce(p->>'size','')), coalesce(nullif(p->>'priority',''),'Medium'), (p->>'need_by')::date, l) returning * into n;
  insert into bl_events(request_id, who, what) values (n.id, coalesce(nullif(n.by_name,''), me), 'Request sent to '||coalesce(nullif(c.poc,''),'the Operations team'));
  return bl_req_json(n); end $$;
-- the centre answers a question from the POC, or withdraws the request while it is still with the POC
create or replace function public.bl_reply(p_id uuid, p_act text, p_note text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me text := mu_email(); r bl_requests; begin select * into r from bl_requests where id = p_id for update;
  perform bl_need(r.id is not null and bl_ok() and (r.by_email = me or exists (select 1 from bl_centres() c where c.k = r.centre_k and me = any(c.emails))));
  if p_act = 'answer' and r.state = 'Needs details' then if length(btrim(coalesce(p_note,''))) < 2 then raise exception 'Type your answer'; end if;
    update bl_requests set state = 'With POC', moved_at = now(), mailed = false where id = p_id returning * into r; insert into bl_events(request_id, who, what, note) values (p_id, me, 'Details added', btrim(p_note));
  elsif p_act = 'withdraw' and r.state in ('With POC','Needs details') then
    update bl_requests set state = 'Closed', stage = 'Withdrawn', moved_at = now(), done_at = now() where id = p_id returning * into r; insert into bl_events(request_id, who, what, note) values (p_id, me, 'Withdrawn', btrim(coalesce(p_note,'')));
  else raise exception 'This request has already moved ahead'; end if;
  return bl_req_json(r); end $$;

create or replace function public.bl_design_save(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid; s text; n int := 1; b text; begin perform bl_need(bl_brand());
  if p_id is null then b := btrim(left(regexp_replace(lower(p->>'title'), '[^a-z0-9]+', '-', 'g'), 60), '-'); if length(b) < 2 then b := 'design'; end if; s := b;
    while exists (select 1 from bl_designs where slug = s) loop n := n + 1; s := b||'-'||n; end loop;
    insert into bl_designs(slug, title, places, kind, files, added_by) values (s, btrim(p->>'title'), array(select jsonb_array_elements_text(p->'places')), p->>'kind', p->'files', mu_email()) returning id into i;
  else i := p_id; end if;
  update bl_designs set title = btrim(p->>'title'), about = btrim(coalesce(p->>'about','')), places = array(select jsonb_array_elements_text(p->'places')), kind = p->>'kind', uses = array(select jsonb_array_elements_text(coalesce(p->'uses','[]'))),
    size = btrim(coalesce(p->>'size','')), langs = array(select jsonb_array_elements_text(coalesce(p->'langs','[]'))), edit = coalesce(p->>'edit','asis'), fill = btrim(coalesce(p->>'fill','')), tags = array(select distinct lower(btrim(x)) from jsonb_array_elements_text(coalesce(p->'tags','[]')) x where btrim(x) <> ''),
    img = nullif(p->>'img',''), ratio = (p->>'ratio')::numeric, files = p->'files', parts = case when p ? 'parts' then p->'parts' when nullif(p->>'img','') is distinct from img then '[]' else parts end, state = coalesce(p->>'state','Live'), updated_at = now(), updated_by = mu_email() where id = i;
  if not found then raise exception 'Design not found'; end if;
  if exists (select 1 from jsonb_array_elements(p->'files') f where coalesce(f->>'id','') !~ '^[A-Za-z0-9_-]{20,80}$' or coalesce(f->>'k','') not in ('PDF','CDR','Image')) then raise exception 'Check the Drive links of the files'; end if;
  perform bl_say(case when p_id is null then 'Added ' else 'Changed ' end||btrim(p->>'title')); return i; end $$;
create or replace function public.bl_file_skip(p_id text) returns void language plpgsql security definer set search_path = public as $$ begin perform bl_need(bl_brand()); update bl_files set skip = true where id = p_id; end $$;
create or replace function public.bl_member_add(p_email text, p_role text) returns void language plpgsql security definer set search_path = public as $$
declare m text := lower(btrim(p_email)); begin perform bl_need(bl_admin());
  if not mu_can_sign_in(m) then raise exception 'This email cannot sign in. Use a Motion email address.'; end if; if p_role = 'admin' then perform bl_need(mu_can_add()); end if;
  insert into bl_members(email, role, added_by) values (m, p_role, mu_email()) on conflict (email) do update set role = excluded.role where bl_members.role <> 'admin' or mu_can_add(); perform bl_say('Gave '||m||' the login '||p_role); end $$;
create or replace function public.bl_member_remove(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare m bl_members; begin perform bl_need(bl_admin()); select * into m from bl_members where id = p_id; if m.role = 'admin' then perform bl_need(mu_can_add()); end if; delete from bl_members where id = p_id; if m.id is not null then perform bl_say('Removed '||m.email); end if; end $$;
create or replace function public.bl_log_list() returns jsonb language plpgsql stable security definer set search_path = public as $$ begin perform bl_need(bl_admin()); return coalesce((select jsonb_agg(x) from (select jsonb_build_object('at', at, 'who', who, 'what', what) x from bl_log order by id desc limit 60) q), '[]'); end $$;

-- ---------- the bridge used only by the Ticketing 360 script. It proves itself with a key; only the key's SHA-256 is stored here. ----------
create or replace function public.bl_bridge(p_key text, p_op text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = public as $$
declare h text; r bl_requests; x jsonb; n int := 0; out jsonb; v text; begin
  select value->>'sha256' into h from bl_settings where key = 'bridge';
  if h is null or length(coalesce(p_key,'')) < 32 or encode(sha256(convert_to(p_key, 'UTF8')), 'hex') <> h then raise exception 'Not allowed'; end if;
  if p_op = 'list' then   -- requests for one POC (or every one, for the Ops leads)
    return coalesce((select jsonb_agg(j) from (select bl_req_json(q) || jsonb_build_object('phone', q.phone, 'email', q.by_email, 'poc_email', q.poc_email, 'preview', (select d.img from bl_designs d where d.id = q.design_id), 'design_title', (select d.title from bl_designs d where d.id = q.design_id)) j from bl_requests q
      where (coalesce((p->>'all')::boolean, false) or q.poc_email = lower(p->>'email') or lower(q.poc) = lower(coalesce(p->>'name','-'))) and (q.done_at is null or q.done_at > now() - interval '30 days') order by q.at desc limit 200) z), '[]');
  elsif p_op = 'act' then select * into r from bl_requests where id = (p->>'id')::uuid for update; if r.id is null then raise exception 'Request not found'; end if;
    if not (coalesce((p->>'all')::boolean, false) or r.poc_email = lower(p->>'email') or lower(r.poc) = lower(coalesce(p->>'by','-'))) then raise exception 'This request belongs to another POC'; end if;
    if p->>'act' = 'unsend' and r.state = 'With branding' and r.ticket is null then update bl_requests set state = 'With POC', stage = '' where id = r.id; delete from bl_events where id = (select max(id) from bl_events where request_id = r.id and what = 'Sent to the Branding team'); return '{"ok":true}'; end if;
    if r.state not in ('With POC','Needs details') then raise exception 'This request is already %', lower(r.state); end if;
    if p->>'act' in ('close','ask') and length(btrim(coalesce(p->>'note',''))) < 2 then raise exception 'Write a note for the centre'; end if;
    update bl_requests set state = case p->>'act' when 'close' then 'Closed' when 'ask' then 'Needs details' when 'forward' then 'With branding' end, stage = case p->>'act' when 'close' then 'Closed by POC' when 'forward' then 'Submitted' else '' end, moved_at = now(), done_at = case when p->>'act' = 'close' then now() end where id = r.id;
    insert into bl_events(request_id, who, what, note) values (r.id, p->>'by', case p->>'act' when 'close' then 'Closed by the POC' when 'ask' then 'More details asked' else 'Sent to the Branding team' end, btrim(coalesce(p->>'note','')));
    return '{"ok":true}';
  elsif p_op = 'mail' then with u as (update bl_requests set mailed = true where not mailed and state = 'With POC' returning *) select coalesce(jsonb_agg(bl_req_json(q) || jsonb_build_object('poc_email', q.poc_email)), '[]') into out from bl_requests q where q.id in (select id from u); return out;
  elsif p_op = 'open' then return coalesce((select jsonb_agg(jsonb_build_object('no', no, 'ticket', ticket, 'stage', stage)) from bl_requests where state = 'With branding'), '[]');
  elsif p_op = 'status' then for x in select * from jsonb_array_elements(p->'rows') loop
      select * into r from bl_requests where no = (x->>'no')::int and state = 'With branding' for update; if r.id is null then continue; end if;
      if r.ticket is null and x->>'ticket' is not null then insert into bl_events(request_id, who, what) values (r.id, 'Ticketing 360', 'Ticket '||(x->>'ticket')||' created'); end if;
      v := x->>'stage'; if v is distinct from r.stage then insert into bl_events(request_id, who, what) values (r.id, 'Ticketing 360', v); end if;
      update bl_requests set ticket = coalesce(x->>'ticket', ticket), stage = v, moved_at = case when v is distinct from stage then now() else moved_at end, state = case v when 'Completed' then 'Completed' when 'Cancelled' then 'Closed' else state end, done_at = case when v in ('Completed','Cancelled') then now() end,
        output = coalesce((select array_agg(o) from jsonb_array_elements_text(x->'output') o where o ~ '^https://'), output) where id = r.id; n := n + 1; end loop; return jsonb_build_object('n', n);
  elsif p_op = 'files' then   -- the full list of files in the branding folder
    if jsonb_array_length(p->'rows') < 1 then raise exception 'Empty list'; end if;
    insert into bl_files(id, name, folder, bytes, modified, seen_at) select f->>'id', left(f->>'name', 200), left(coalesce(f->>'folder',''), 300), coalesce((f->>'bytes')::bigint, 0), (f->>'modified')::timestamptz, now() from jsonb_array_elements(p->'rows') f
      on conflict (id) do update set name = excluded.name, folder = excluded.folder, bytes = excluded.bytes, modified = excluded.modified, gone = false, seen_at = now();
    update bl_files set gone = true where seen_at < now() and not gone; insert into bl_settings values ('scan', to_jsonb(now())) on conflict (key) do update set value = excluded.value;
    return jsonb_build_object('n', (select count(*) from bl_files where not gone));
  end if; raise exception 'Unknown step'; end $$;

-- ---------- photos sent with a request ----------
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('bl-refs','bl-refs',true,6291456,array['image/jpeg','application/pdf']) on conflict (id) do nothing;
drop policy if exists bl_ref_in on storage.objects; create policy bl_ref_in on storage.objects for insert to authenticated with check (bucket_id = 'bl-refs' and name ~ '^[0-9a-f-]{36}\.(jpg|pdf)$' and public.bl_ok());

-- no direct table access for anyone; everything goes through the functions above
do $$ declare t text; f record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'bl\_%' loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, public, authenticated', t); end loop;
  for f in select p.oid::regprocedure s, p.proname nm from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'bl\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.nm in ('bl_home','bl_hit','bl_request','bl_reply','bl_design_save','bl_file_skip','bl_member_add','bl_member_remove','bl_log_list','bl_ok') then execute format('grant execute on function %s to authenticated', f.s); end if;
    if f.nm = 'bl_bridge' then execute format('grant execute on function %s to anon, authenticated', f.s); end if;
  end loop; end $$;
