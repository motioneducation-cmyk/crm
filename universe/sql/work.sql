-- Motion Universe · Live Work Board. An append-only record of work, with proof, shared by email.
-- Lives in the Readiness Tower's Supabase project; adds only mw_* objects, one private storage bucket (mw-shots)
-- and three storage policies. Changes nothing that exists. Needs universe/sql/projects.sql (mu_* helpers). Safe to run again.
--
-- Trust model, in short:
--   * Entries can be added, never edited or deleted (trigger, for every role including the owner).
--   * The server gives each entry its number, its time and its hash. hash = sha256(prev_hash || '\n' || body), so a change to
--     any old entry breaks every entry after it. The page recomputes the chain in the reader's own browser.
--   * The server, not the sender, decides the source label. A hand-written entry can never look automatic.
--   * A recorder signs in with its own random key. Only the key's hash is stored; a key can be cancelled at any time.
--   * What this cannot stop: a database administrator can switch the trigger off and rebuild the whole chain. That is why each
--     reader's browser remembers the last hash it saw and why the page offers a receipt: a rebuilt chain no longer matches them.

create table if not exists public.mw_boards (
  id uuid primary key default gen_random_uuid(),
  owner_email text not null unique check (owner_email = lower(owner_email)),
  person text not null check (length(btrim(person)) between 1 and 80),
  headline text not null default '' check (length(headline) <= 200),
  created_at timestamptz not null default now());
create table if not exists public.mw_viewers (
  board_id uuid not null references public.mw_boards on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  added_at timestamptz not null default now(), last_opened timestamptz, primary key (board_id, email));
create table if not exists public.mw_devices (
  id uuid primary key default gen_random_uuid(), board_id uuid not null references public.mw_boards on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  source text not null check (source in ('recorder','worklog')),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(), cancelled_at timestamptz,
  last_seen timestamptz, version text, code_sha256 text);
create table if not exists public.mw_entries (
  board_id uuid not null references public.mw_boards on delete restrict,
  seq bigint not null, source text not null check (source in ('recorder','worklog','manual','board')),
  device_id uuid references public.mw_devices, cid uuid not null,
  received_at timestamptz not null, shot_path text, body text not null, prev_hash text not null, hash text not null,
  primary key (board_id, seq), unique (board_id, cid));
create unique index if not exists mw_entries_shot on public.mw_entries(shot_path) where shot_path is not null;
create table if not exists public.mw_hidden (
  board_id uuid not null, seq bigint not null, reason text not null check (length(btrim(reason)) between 3 and 200),
  at timestamptz not null default now(), primary key (board_id, seq), foreign key (board_id, seq) references public.mw_entries);
create table if not exists public.mw_hidden_projects (
  board_id uuid not null references public.mw_boards on delete cascade, project_id uuid not null references public.mu_projects on delete cascade,
  primary key (board_id, project_id));

-- entries are add-only, for everyone
create or replace function public.mw_no_change() returns trigger language plpgsql set search_path = public as $$
begin raise exception 'Work entries can be added, not changed or removed'; end $$;
drop trigger if exists mw_entries_lock on public.mw_entries;
create trigger mw_entries_lock before update or delete on public.mw_entries for each row execute function public.mw_no_change();
drop trigger if exists mw_entries_lock_t on public.mw_entries;
create trigger mw_entries_lock_t before truncate on public.mw_entries for each statement execute function public.mw_no_change();

-- 0 none · 1 can view · 2 owner
create or replace function public.mw_level(b uuid) returns int language sql stable security definer set search_path = public as $$
  select case when mu_email() = '' then 0
    when exists (select 1 from mw_boards where id = b and owner_email = mu_email()) then 2
    when exists (select 1 from mw_viewers where board_id = b and email = mu_email()) then 1 else 0 end $$;

-- the only way an entry is written. Internal: no one can call it directly.
create or replace function public.mw_append(p_board uuid, p_source text, p_device uuid, p_cid uuid, e jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare n bigint; ph text; b text; h text; t timestamptz := clock_timestamp(); happened timestamptz; shot text; ttl text; tech jsonb; link text;
begin
  perform 1 from mw_boards where id = p_board for update;                       -- one writer at a time per board
  select seq into n from mw_entries where board_id = p_board and cid = p_cid;
  if found then return n; end if;                                              -- the same entry sent twice is stored once
  ttl := btrim(coalesce(e->>'title',''));
  if length(ttl) not between 1 and 400 then raise exception 'Entry title must be 1 to 400 characters'; end if;
  if coalesce(e->>'kind','') !~ '^[a-z_]{2,24}$' then raise exception 'Entry kind is not valid'; end if;
  tech := case when jsonb_typeof(e->'tech') = 'object' then e->'tech' else '{}'::jsonb end;
  if length(tech::text) > 12000 then raise exception 'Technical details are too long'; end if;
  link := e->>'link'; if link !~* '^https://[^[:space:]]+$' or length(link) > 2000 then link := null; end if;
  begin happened := (e->>'at')::timestamptz; exception when others then happened := null; end;
  if happened is null or happened > t + interval '5 minutes' then happened := t; end if;
  if p_source = 'recorder' and tech->>'image_sha256' ~ '^[0-9a-f]{64}$' then
    shot := p_board||'/'||(tech->>'image_sha256')||'.jpg';
    if exists (select 1 from mw_entries where shot_path = shot) then shot := null; end if;
  end if;
  select seq, hash into n, ph from mw_entries where board_id = p_board order by seq desc limit 1;
  n := coalesce(n,0) + 1; ph := coalesce(ph, repeat('0',64));
  b := jsonb_build_object('n', n, 'source', p_source, 'kind', e->>'kind', 'project', left(coalesce(nullif(btrim(e->>'project'),''),'General'),80),
    'title', ttl, 'detail', left(e->>'detail',2000), 'link', link, 'tech', tech, 'shot', shot,
    'at', to_char(happened at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'received', to_char(t at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))::text;
  h := encode(sha256(convert_to(ph||E'\n'||b,'UTF8')),'hex');
  insert into mw_entries(board_id, seq, source, device_id, cid, received_at, shot_path, body, prev_hash, hash) values (p_board, n, p_source, p_device, p_cid, t, shot, b, ph, h);
  return n;
end $$;

-- recorders (laptop, AI work log). Checked by key; the source comes from the device record.
create or replace function public.mw_ingest(p_key text, p_entries jsonb, p_info jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare d mw_devices; e jsonb; res jsonb := '[]'; n bigint; today int;
begin
  select * into d from mw_devices where key_hash = encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex') and cancelled_at is null;
  if not found then raise exception 'Unknown or cancelled recorder key' using errcode = '28000'; end if;
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) > 100 then raise exception 'Send a list of up to 100 entries'; end if;
  update mw_devices set last_seen = now(), version = left(p_info->>'version',20),
    code_sha256 = case when p_info->>'code_sha256' ~ '^[0-9a-f]{64}$' then p_info->>'code_sha256' end where id = d.id;
  select count(*) into today from mw_entries where device_id = d.id and received_at > now() - interval '1 day';
  if today + jsonb_array_length(p_entries) > 3000 then raise exception 'Daily limit reached for this recorder'; end if;
  for e in select * from jsonb_array_elements(p_entries) loop
    begin
      n := mw_append(d.board_id, d.source, d.id, (e->>'id')::uuid, e);
      res := res || jsonb_build_object('id', e->>'id', 'n', n, 'shot', (select shot_path from mw_entries where board_id = d.board_id and seq = n));
    exception when others then res := res || jsonb_build_object('id', e->>'id', 'error', sqlerrm); end;   -- one bad entry never blocks the rest
  end loop;
  return jsonb_build_object('ok', true, 'entries', res);
end $$;

create or replace function public.mw_me() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('can_create', mu_can_add() and not exists (select 1 from mw_boards where owner_email = mu_email()),
    'boards', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'person', person, 'headline', headline, 'owner', owner_email = mu_email(), 'since', created_at)
      order by (owner_email = mu_email()) desc, person) from mw_boards where mw_level(id) > 0), '[]')) $$;

create or replace function public.mw_create(p_person text, p_headline text) returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid; begin
  if not mu_can_add() then raise exception 'Only a Super Admin can create a board'; end if;
  insert into mw_boards(owner_email, person, headline) values (mu_email(), p_person, coalesce(p_headline,'')) returning id into i;
  perform mw_append(i, 'board', null, gen_random_uuid(), jsonb_build_object('kind','board','title','Work board created','project','Work board'));
  return i; end $$;

create or replace function public.mw_need(b uuid, l int) returns void language plpgsql stable security definer set search_path = public as $$
begin if mw_level(b) < l then raise exception 'You do not have access to this' using errcode = '42501'; end if; end $$;

-- entries, newest first. A hidden entry keeps its number and hashes; only its content is withheld from everyone but the owner.
create or replace function public.mw_feed(p_board uuid, p_after bigint default null, p_before bigint default null, p_limit int default 300) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform mw_need(p_board, 1);
  return coalesce((select jsonb_agg(jsonb_build_object('n', q.seq, 'body', case when q.reason is null or mw_level(p_board) = 2 then q.body end,
      'source', q.source, 'received', q.received_at, 'prev', q.prev_hash, 'hash', q.hash, 'hidden', q.reason) order by q.seq desc)
    from (select e.*, h.reason from mw_entries e left join mw_hidden h using (board_id, seq)
      where e.board_id = p_board and (p_after is null or e.seq > p_after) and (p_before is null or e.seq < p_before)
      order by case when p_after is null then -e.seq else e.seq end limit least(greatest(p_limit,1),1000)) q), '[]');
end $$;

create or replace function public.mw_status(p_board uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare own boolean := mw_level(p_board) = 2; begin
  perform mw_need(p_board, 1);
  if not own then update mw_viewers set last_opened = now() where board_id = p_board and email = mu_email(); end if;
  return jsonb_build_object(
    'head', (select jsonb_build_object('n', seq, 'hash', hash) from mw_entries where board_id = p_board order by seq desc limit 1),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'source', source, 'since', created_at, 'cancelled', cancelled_at,
       'last_seen', last_seen, 'version', version, 'code_sha256', code_sha256) order by created_at) from mw_devices where board_id = p_board), '[]'),
    'viewers', case when own then coalesce((select jsonb_agg(jsonb_build_object('email', email, 'added', added_at, 'opened', last_opened) order by email) from mw_viewers where board_id = p_board), '[]') end); end $$;

-- the owner's entries in Motion Universe > Projects: title, status and progress only. Notes, details and links stay in Projects.
create or replace function public.mw_projects(p_board uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare own boolean := mw_level(p_board) = 2; begin
  perform mw_need(p_board, 1);
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'ref', p.ref, 'title', p.title, 'kind', p.kind, 'grp', p.grp, 'status', p.status, 'progress', p.progress,
      'due', p.due, 'due_note', p.due_note, 'updated', p.updated_at, 'hidden', h.project_id is not null,
      'steps', (select count(*) from mu_project_steps s where s.project_id = p.id), 'done', (select count(*) from mu_project_steps s where s.project_id = p.id and s.done),
      'log', (select jsonb_agg(jsonb_build_object('t', u.created_at, 'b', u.body) order by u.created_at desc) from mu_project_updates u where u.project_id = p.id and u.auto and u.body like 'Status: %'))
      order by p.ref nulls last, p.created_at)
    from mu_projects p join mw_boards b on b.id = p_board and b.owner_email = p.owner_email
    left join mw_hidden_projects h on h.board_id = p_board and h.project_id = p.id
    where not p.archived and (own or h.project_id is null)), '[]'); end $$;

create or replace function public.mw_share(p_board uuid, p_email text) returns void language plpgsql security definer set search_path = public as $$
declare m text := lower(btrim(p_email)); begin
  perform mw_need(p_board, 2);
  if m = mu_email() then raise exception 'You already own this board'; end if;
  if not mu_can_sign_in(m) then raise exception 'This email cannot sign in to Motion Universe. Use a Motion email, or add the person to the Stakeholder Directory first.'; end if;
  insert into mw_viewers(board_id, email) values (p_board, m) on conflict do nothing; end $$;
create or replace function public.mw_unshare(p_board uuid, p_email text) returns void language plpgsql security definer set search_path = public as $$
begin perform mw_need(p_board, 2); delete from mw_viewers where board_id = p_board and email = lower(btrim(p_email)); end $$;

create or replace function public.mw_add(p_board uuid, p_id uuid, p_entry jsonb) returns bigint language plpgsql security definer set search_path = public as $$
declare t timestamptz; begin perform mw_need(p_board, 2);
  -- the owner may say when the work was done; the server's own time of adding is always kept beside it
  if nullif(p_entry->>'at','') is not null then
    begin t := (p_entry->>'at')::timestamptz; exception when others then raise exception 'The date or time is not valid'; end;
    if t > now() + interval '1 minute' then raise exception 'The date and time cannot be in the future'; end if;
    if t < now() - interval '1 year' then raise exception 'The date cannot be more than a year ago'; end if;
  end if;
  return mw_append(p_board, 'manual', null, p_id, (p_entry - 'at') || case when t is null then '{}'::jsonb else jsonb_build_object('at', t) end
    || jsonb_build_object('tech', jsonb_build_object('added_by', mu_email()) || case when t is null then '{}'::jsonb else '{"time_entered_by_hand":"yes"}'::jsonb end)); end $$;

create or replace function public.mw_connect(p_board uuid, p_name text, p_source text, p_key_hash text) returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid; begin
  perform mw_need(p_board, 2);
  insert into mw_devices(board_id, name, source, key_hash) values (p_board, p_name, p_source, p_key_hash) returning id into i;
  perform mw_append(p_board, 'board', null, gen_random_uuid(), jsonb_build_object('kind','device','title','Connected: '||p_name,'project','Work board')); return i; end $$;
create or replace function public.mw_disconnect(p_board uuid, p_device uuid) returns void language plpgsql security definer set search_path = public as $$
declare nm text; begin
  perform mw_need(p_board, 2);
  update mw_devices set cancelled_at = now() where id = p_device and board_id = p_board and cancelled_at is null returning name into nm;
  if nm is not null then perform mw_append(p_board, 'board', null, gen_random_uuid(), jsonb_build_object('kind','device','title','Disconnected: '||nm,'project','Work board')); end if; end $$;

-- hide something personal that slipped through. The gap stays visible and is itself recorded.
create or replace function public.mw_hide(p_board uuid, p_n bigint, p_reason text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform mw_need(p_board, 2);
  if (select source from mw_entries where board_id = p_board and seq = p_n) = 'board' then raise exception 'Board records cannot be hidden'; end if;
  insert into mw_hidden(board_id, seq, reason) values (p_board, p_n, p_reason);
  perform mw_append(p_board, 'board', null, gen_random_uuid(), jsonb_build_object('kind','hidden','title','Entry '||p_n||' hidden by the owner: '||p_reason,'project','Work board')); end $$;
create or replace function public.mw_project_hidden(p_board uuid, p_project uuid, p_hidden boolean) returns void language plpgsql security definer set search_path = public as $$
begin perform mw_need(p_board, 2);
  if p_hidden then insert into mw_hidden_projects values (p_board, p_project) on conflict do nothing;
  else delete from mw_hidden_projects where board_id = p_board and project_id = p_project; end if; end $$;

-- pictures: a recorder may upload only a file whose fingerprint it has already logged, once; readers see only their boards' pictures
create or replace function public.mw_shot_expected(p_name text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from mw_entries e left join mw_hidden h using (board_id, seq) where e.shot_path = p_name and h.seq is null and e.received_at > now() - interval '2 days') $$;
create or replace function public.mw_shot_readable(p_name text, l int) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from mw_entries e left join mw_hidden h using (board_id, seq) where e.shot_path = p_name and mw_level(e.board_id) >= l and (h.seq is null or mw_level(e.board_id) = 2)) $$;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('mw-shots','mw-shots',false,1048576,array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists mw_shot_in on storage.objects;  create policy mw_shot_in on storage.objects for insert to anon with check (bucket_id = 'mw-shots' and public.mw_shot_expected(name));
drop policy if exists mw_shot_out on storage.objects; create policy mw_shot_out on storage.objects for select to authenticated using (bucket_id = 'mw-shots' and public.mw_shot_readable(name, 1));
drop policy if exists mw_shot_del on storage.objects; create policy mw_shot_del on storage.objects for delete to authenticated using (bucket_id = 'mw-shots' and public.mw_shot_readable(name, 2));

-- no direct table access for anyone; everything goes through the functions above
do $$ declare t text; f record; begin
  foreach t in array array['mw_boards','mw_viewers','mw_devices','mw_entries','mw_hidden','mw_hidden_projects'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, public, authenticated', t); end loop;
  for f in select p.oid::regprocedure s, p.proname nm from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'mw\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.nm in ('mw_me','mw_create','mw_feed','mw_status','mw_projects','mw_share','mw_unshare','mw_add','mw_connect','mw_disconnect','mw_hide','mw_project_hidden','mw_shot_readable')
      then execute format('grant execute on function %s to authenticated', f.s); end if;
    if f.nm in ('mw_ingest','mw_shot_expected') then execute format('grant execute on function %s to anon', f.s); end if;
  end loop; end $$;
