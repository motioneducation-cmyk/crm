-- 20 · Every step is independent (v2.14, 22 Dec 2026). Undo: sql/20_rollback.sql
-- All steps of a running center are open at once; anyone with the right can tick their own step any time.
-- How: no step dependencies are left in stage_deps, so ct_activate_ready opens every waiting step
-- (also for centers started later: ct_start_workflow calls ct_activate_ready).

create table if not exists ct_deps_backup as select d.*, now() as backed_up_at from stage_deps d where false;
alter table ct_deps_backup enable row level security;
insert into ct_deps_backup select d.*, now() from stage_deps d;

create table if not exists ct_open_backup (id uuid primary key, status text, activated_at timestamptz, due_at timestamptz,
  activated_by_task uuid, predecessors jsonb, backed_up_at timestamptz default now());
alter table ct_open_backup enable row level security;
insert into ct_open_backup(id, status, activated_at, due_at, activated_by_task, predecessors)
  select id, status, activated_at, due_at, activated_by_task, predecessors from tasks
  where (status='waiting' or activated_by_task is not null) on conflict (id) do nothing;

delete from stage_deps;

-- an undo of a tick must never push another step back to waiting
update tasks set activated_by_task=null where activated_by_task is not null;

-- open every waiting step now (no in-app notices for this batch)
do $$
declare c uuid;
begin
  for c in select distinct cs_id from tasks where status='waiting' loop
    perform ct_activate_ready(c, now(), false, false);
  end loop;
end $$;
