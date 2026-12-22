-- Undo 20_independent.sql: put the step order back. Steps opened by 20 that are still open go back to waiting.
insert into stage_deps select stage, depends_on from ct_deps_backup
  where (stage, depends_on) not in (select stage, depends_on from stage_deps);
update tasks t set status=b.status, activated_at=b.activated_at, due_at=b.due_at, activated_by_task=b.activated_by_task,
  predecessors=coalesce(b.predecessors, '[]'::jsonb), version=t.version+1, updated_at=now()
  from ct_open_backup b where b.id=t.id and t.status='active' and b.status='waiting';
update tasks t set activated_by_task=b.activated_by_task from ct_open_backup b
  where b.id=t.id and b.activated_by_task is not null and t.activated_by_task is null;
