-- Motion Universe · Projects. Private work list with per-entry sharing.
-- Lives in the Readiness Tower's Supabase project; adds only mu_* objects and changes nothing that exists.
-- Safe to run again. Holds no project data: that is only in the database.

create or replace function public.mu_email() returns text language sql stable set search_path = public as $$
  select lower(coalesce(auth.jwt()->>'email','')) $$;

create table if not exists public.mu_projects (
  id uuid primary key default gen_random_uuid(),
  owner_email text not null default public.mu_email(),
  ref text, title text not null check (length(btrim(title)) between 1 and 200),
  details text check (length(details) <= 8000),
  kind text not null default 'task' check (kind in ('project','sheet','slides','doc','task')),
  grp text not null default 'General' check (length(grp) <= 80), area text check (length(area) <= 60),
  status text not null default 'Planned' check (status in ('Planned','In progress','Waiting','On hold','Completed')),
  progress int check (progress between 0 and 100),
  priority text not null default 'Normal' check (priority in ('High','Normal')),
  due date, due_note text check (length(due_note) <= 80), responsible text check (length(responsible) <= 200),
  archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.mu_project_members (
  project_id uuid not null references public.mu_projects on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role text not null default 'view' check (role in ('view','edit')),
  added_at timestamptz not null default now(), primary key (project_id, email));
create table if not exists public.mu_project_links (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.mu_projects on delete cascade,
  title text not null check (length(title) <= 200), url text not null check (url ~* '^https?://' and length(url) <= 2000),
  created_at timestamptz not null default now());
create table if not exists public.mu_project_steps (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.mu_projects on delete cascade,
  body text not null check (length(body) between 1 and 500), done boolean not null default false,
  created_at timestamptz not null default now());
create table if not exists public.mu_project_updates (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.mu_projects on delete cascade,
  body text not null check (length(body) between 1 and 4000), by_email text not null default public.mu_email(),
  auto boolean not null default false, created_at timestamptz not null default now());
-- each person's own order and pins
create table if not exists public.mu_project_prefs (
  email text not null default public.mu_email(), project_id uuid not null references public.mu_projects on delete cascade,
  pinned boolean not null default false, pos double precision, primary key (email, project_id));
create index if not exists mu_pm_email on public.mu_project_members(email);
create index if not exists mu_pl_p on public.mu_project_links(project_id);
create index if not exists mu_ps_p on public.mu_project_steps(project_id);
create index if not exists mu_pu_p on public.mu_project_updates(project_id, created_at desc);

-- 0 none · 1 view · 2 edit · 3 owner
create or replace function public.mu_level(p uuid) returns int language sql stable security definer set search_path = public as $$
  select case when mu_email() = '' then 0
    when exists (select 1 from mu_projects where id = p and owner_email = mu_email()) then 3
    else coalesce((select case role when 'edit' then 2 else 1 end from mu_project_members where project_id = p and email = mu_email()), 0) end $$;
-- who may add entries: the portal's Super Admins
create or replace function public.mu_can_add() returns boolean language sql stable security definer set search_path = public as $$
  select mu_email() <> '' and exists (select 1 from app_users where auth_uid = auth.uid() and is_sysadmin) $$;
-- how many people an email could reach: may this address sign in to Motion Universe?
create or replace function public.mu_can_sign_in(p_email text) returns boolean language sql stable security definer set search_path = public as $$
  select mu_email() <> '' and (lower(btrim(p_email)) ~ '^[^@[:space:]]+@(motion\.ac\.in|motioniitjee\.com)$' or ct_team_email(p_email)) $$;

-- every status change and share is written to the entry's log
create or replace function public.mu_log() returns trigger language plpgsql security definer set search_path = public as $$
declare who text := coalesce(nullif(mu_email(),''),'system');
begin
  if tg_table_name = 'mu_projects' then
    new.updated_at := now(); new.owner_email := old.owner_email; new.created_at := old.created_at;
    if new.status is distinct from old.status then
      if new.status = 'Completed' then new.progress := 100; end if;
      insert into mu_project_updates(project_id, body, by_email, auto) values (new.id, 'Status: '||old.status||' → '||new.status, who, true); end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    insert into mu_project_updates(project_id, body, by_email, auto) values (new.project_id, 'Shared with '||new.email||case new.role when 'edit' then ' (can edit)' else ' (can view)' end, who, true); return new;
  end if;
  if exists (select 1 from mu_projects where id = old.project_id) then
    insert into mu_project_updates(project_id, body, by_email, auto) values (old.project_id, 'Removed '||old.email, who, true); end if;
  return old;
end $$;
drop trigger if exists mu_log_p on public.mu_projects;
create trigger mu_log_p before update on public.mu_projects for each row execute function public.mu_log();
drop trigger if exists mu_log_m on public.mu_project_members;
create trigger mu_log_m after insert or delete on public.mu_project_members for each row execute function public.mu_log();
-- a new line in any entry moves it to "recently updated"
create or replace function public.mu_touch() returns trigger language plpgsql security definer set search_path = public as $$
begin update mu_projects set updated_at = now() where id = coalesce(new.project_id, old.project_id); return null; end $$;
drop trigger if exists mu_touch_l on public.mu_project_links;
create trigger mu_touch_l after insert or delete on public.mu_project_links for each row execute function public.mu_touch();
drop trigger if exists mu_touch_s on public.mu_project_steps;
create trigger mu_touch_s after insert or update or delete on public.mu_project_steps for each row execute function public.mu_touch();

do $$ declare t text; begin
  foreach t in array array['mu_projects','mu_project_members','mu_project_links','mu_project_steps','mu_project_updates','mu_project_prefs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, public, authenticated', t); end loop; end $$;
grant select, insert, update, delete on public.mu_projects, public.mu_project_links, public.mu_project_steps, public.mu_project_prefs, public.mu_project_members to authenticated;
grant select, delete on public.mu_project_updates to authenticated;
grant insert (project_id, body) on public.mu_project_updates to authenticated;

drop policy if exists mu_p_s on public.mu_projects;  create policy mu_p_s on public.mu_projects for select to authenticated using (owner_email = mu_email() or mu_level(id) >= 1);
drop policy if exists mu_p_i on public.mu_projects;  create policy mu_p_i on public.mu_projects for insert to authenticated with check (owner_email = mu_email() and mu_can_add());
drop policy if exists mu_p_u on public.mu_projects;  create policy mu_p_u on public.mu_projects for update to authenticated using (mu_level(id) >= 2) with check (mu_level(id) >= 2);
drop policy if exists mu_p_d on public.mu_projects;  create policy mu_p_d on public.mu_projects for delete to authenticated using (mu_level(id) = 3);
drop policy if exists mu_m_s on public.mu_project_members;  create policy mu_m_s on public.mu_project_members for select to authenticated using (mu_level(project_id) >= 1);
drop policy if exists mu_m_i on public.mu_project_members;  create policy mu_m_i on public.mu_project_members for insert to authenticated with check (mu_level(project_id) = 3 and email <> mu_email() and mu_can_sign_in(email));
drop policy if exists mu_m_u on public.mu_project_members;  create policy mu_m_u on public.mu_project_members for update to authenticated using (mu_level(project_id) = 3) with check (mu_level(project_id) = 3 and mu_can_sign_in(email));
drop policy if exists mu_m_d on public.mu_project_members;  create policy mu_m_d on public.mu_project_members for delete to authenticated using (mu_level(project_id) = 3 or email = mu_email());
drop policy if exists mu_l_s on public.mu_project_links;  create policy mu_l_s on public.mu_project_links for select to authenticated using (mu_level(project_id) >= 1);
drop policy if exists mu_l_w on public.mu_project_links;  create policy mu_l_w on public.mu_project_links for all to authenticated using (mu_level(project_id) >= 2) with check (mu_level(project_id) >= 2);
drop policy if exists mu_t_s on public.mu_project_steps;  create policy mu_t_s on public.mu_project_steps for select to authenticated using (mu_level(project_id) >= 1);
drop policy if exists mu_t_w on public.mu_project_steps;  create policy mu_t_w on public.mu_project_steps for all to authenticated using (mu_level(project_id) >= 2) with check (mu_level(project_id) >= 2);
drop policy if exists mu_u_s on public.mu_project_updates;  create policy mu_u_s on public.mu_project_updates for select to authenticated using (mu_level(project_id) >= 1);
drop policy if exists mu_u_i on public.mu_project_updates;  create policy mu_u_i on public.mu_project_updates for insert to authenticated with check (mu_level(project_id) >= 2 and by_email = mu_email());
drop policy if exists mu_u_d on public.mu_project_updates;  create policy mu_u_d on public.mu_project_updates for delete to authenticated using (not auto and by_email = mu_email() and mu_level(project_id) >= 2);
drop policy if exists mu_f_a on public.mu_project_prefs;  create policy mu_f_a on public.mu_project_prefs for all to authenticated using (email = mu_email()) with check (email = mu_email() and mu_level(project_id) >= 1);

revoke all on function public.mu_level(uuid), public.mu_can_add(), public.mu_can_sign_in(text), public.mu_email(), public.mu_log(), public.mu_touch() from public, anon;
grant execute on function public.mu_level(uuid), public.mu_can_add(), public.mu_can_sign_in(text), public.mu_email() to authenticated;
