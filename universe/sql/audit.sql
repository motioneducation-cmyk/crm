-- Motion Quarterly Audit.
-- Lives in the Readiness Tower's Supabase project; adds only qa_* objects, one private storage bucket (qa-photos)
-- and two storage policies. Changes nothing that exists. Needs universe/sql/projects.sql (mu_* helpers). Safe to run again.
-- Undo: audit_rollback.sql. Holds no centre names, contacts or scores: those are only in the database.

create table if not exists public.qa_docs (
  col text not null check (col in ('types','audits','lists')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) <= 800000),
  gone boolean not null default false,               -- a deleted audit stays here and can be brought back
  rev bigint not null, by_email text not null, at timestamptz not null default now(), primary key (col, id));
create unique index if not exists qa_docs_rev on public.qa_docs(rev);
create sequence if not exists public.qa_rev;
create table if not exists public.qa_members (
  email text primary key check (email = lower(btrim(email)) and email like '%_@_%'),
  role text not null check (role in ('admin','auditor','viewer')), added_by text not null, at timestamptz not null default now());
create table if not exists public.qa_log (id bigint generated always as identity primary key, at timestamptz not null default now(), who text not null, op text not null, path text not null, patch jsonb);

-- who may do what: Super Admins are admins; a role given in the app comes next; then the Operations team (auditor) and management (viewer) of the Stakeholder Directory
create or replace function public.qa_role() returns text language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null or not mu_can_sign_in(mu_email()) then null
    when mu_can_add() then 'admin'
    else coalesce((select role from qa_members where email = mu_email()),
      (select case when bool_or(role in ('ops_poc','ops_manager')) then 'auditor' when bool_or(role = 'management') then 'viewer' end
         from people where dataset = 'live' and active and removed_at is null and lower(email) = mu_email())) end $$;

-- deep merge: objects merge key by key, anything else replaces. Keys are plain ids, because the page uses them in its markup.
create or replace function public.qa_merge(a jsonb, b jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb := case when jsonb_typeof(a) = 'object' then a else '{}'::jsonb end; k text; v jsonb; begin
  for k, v in select * from jsonb_each(b) loop
    if k !~ '^[A-Za-z0-9_-]{1,40}$' then raise exception 'This change is not valid'; end if;
    r := r || jsonb_build_object(k, case when jsonb_typeof(v) = 'object' then qa_merge(r->k, v) else v end);
  end loop; return r; end $$;

-- everything that changed since p_since (0 = everything)
create or replace function public.qa_pull(p_since bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare ro text := qa_role(); begin
  if ro is null then return jsonb_build_object('role', null); end if;
  return jsonb_build_object('role', ro, 'rev', coalesce((select max(rev) from qa_docs), 0),
    'docs', coalesce((select jsonb_agg(jsonb_build_object('c', col, 'i', id, 'r', rev, 'x', gone, 'd', case when gone then null else data end) order by rev) from qa_docs where rev > p_since and (p_since > 0 or not gone)), '[]')); end $$;

create or replace function public.qa_write(p_col text, p_id text, p_op text, p_data jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare ro text := qa_role(); o qa_docs; n qa_docs; d jsonb; begin
  if ro is null or ro = 'viewer' then raise exception 'You can view audits but not change them'; end if;
  if ro <> 'admin' and p_col <> 'audits' then raise exception 'Only an admin can change checklists and centres'; end if;
  if p_op not in ('set','up','del') or (p_op = 'del' and p_col <> 'audits') then raise exception 'This change is not valid'; end if;
  if p_op <> 'del' and jsonb_typeof(p_data) is distinct from 'object' then raise exception 'This change is not valid'; end if;
  perform pg_advisory_xact_lock(hashtext('qa_docs'));          -- one change at a time, so revisions are seen in order
  select * into o from qa_docs where col = p_col and id = p_id;
  if p_op <> 'set' and (o.id is null or o.gone) then
    if p_op = 'del' then return null; end if; raise exception 'This record was deleted'; end if;
  d := case p_op when 'set' then qa_merge('{}', p_data) when 'up' then qa_merge(o.data, p_data) else o.data end;
  insert into qa_docs(col, id, data, gone, rev, by_email) values (p_col, p_id, d, p_op = 'del', nextval('qa_rev'), mu_email())
  on conflict (col, id) do update set data = excluded.data, gone = excluded.gone, rev = excluded.rev, by_email = excluded.by_email, at = now() returning * into n;
  insert into qa_log(who, op, path, patch) values (mu_email(), p_op, p_col||'/'||p_id, p_data);
  return jsonb_build_object('r', n.rev, 'd', case when n.gone then null else n.data end); end $$;

create or replace function public.qa_people() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin if qa_role() is distinct from 'admin' then raise exception 'Only an admin can do this'; end if;
  return jsonb_build_object('members', coalesce((select jsonb_agg(jsonb_build_object('email', email, 'role', role) order by email) from qa_members), '[]'),
   'auto', coalesce((select jsonb_agg(jsonb_build_object('email', e, 'name', n, 'role', r) order by n) from (
      select lower(email) e, min(full_name) n, case when bool_or(role in ('ops_poc','ops_manager')) then 'auditor' else 'viewer' end r from people
      where dataset = 'live' and active and removed_at is null and email like '%_@_%' and role in ('ops_poc','ops_manager','management') group by 1) q
      where not exists (select 1 from qa_members m where m.email = q.e)), '[]')); end $$;
-- p_role null = remove
create or replace function public.qa_member_set(p_email text, p_role text) returns void language plpgsql security definer set search_path = public as $$
declare m text := lower(btrim(p_email)); begin
  if qa_role() is distinct from 'admin' then raise exception 'Only an admin can do this'; end if;
  if p_role is null then delete from qa_members where email = m;
  else if not coalesce(mu_can_sign_in(m), false) then raise exception 'This email cannot sign in to Motion Universe. Use a Motion email.'; end if;
    insert into qa_members(email, role, added_by) values (m, p_role, mu_email()) on conflict (email) do update set role = excluded.role, added_by = excluded.added_by, at = now(); end if;
  insert into qa_log(who, op, path, patch) values (mu_email(), 'access', m, to_jsonb(p_role)); end $$;

-- photos
create or replace function public.qa_can_photo(p_write boolean) returns boolean language sql stable security definer set search_path = public as $$
  select case when p_write then coalesce(qa_role() in ('admin','auditor'), false) else qa_role() is not null end $$;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('qa-photos','qa-photos',false,2097152,array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists qa_photo_in on storage.objects;  create policy qa_photo_in on storage.objects for insert to authenticated with check (bucket_id = 'qa-photos' and name ~ '^[0-9a-f-]{32,36}$' and public.qa_can_photo(true));
drop policy if exists qa_photo_out on storage.objects; create policy qa_photo_out on storage.objects for select to authenticated using (bucket_id = 'qa-photos' and public.qa_can_photo(false));

-- no direct table access for anyone; everything goes through the functions above
do $$ declare t text; f record; begin
  foreach t in array array['qa_docs','qa_members','qa_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, public, authenticated', t); end loop;
  revoke all on sequence public.qa_rev from anon, public, authenticated;
  for f in select p.oid::regprocedure s, p.proname nm from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'qa\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    if f.nm in ('qa_pull','qa_write','qa_people','qa_member_set','qa_can_photo') then execute format('grant execute on function %s to authenticated', f.s); end if;
  end loop; end $$;
