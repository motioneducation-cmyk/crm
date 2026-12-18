-- 14 · When a step is ticked before earlier steps are done, every earlier step that has not started yet
-- starts its timer now (same 4-working-hour rule), so the earlier owners must still do their part.
alter table tasks add column if not exists activated_by_task uuid;

create or replace function ct_activate_upstream(p_task uuid, p_at timestamptz) returns uuid[]
language plpgsql security definer set search_path=public as $$
declare t tasks; u record; ids uuid[] := '{}';
begin
  select * into t from tasks where id=p_task;
  for u in with recursive up(stage) as (
             select depends_on from stage_deps where stage=t.stage
             union select sd.depends_on from stage_deps sd join up on sd.stage=up.stage)
           select x.*, s.sla_minutes from tasks x join stages s on s.code=x.stage
           where x.cs_id=t.cs_id and x.stage in (select stage from up) and x.status='waiting' for update of x loop
    update tasks set status='active', activation_no=activation_no+1, activated_at=p_at, due_at=wh_add(p_at, u.sla_minutes),
      predecessors='[]'::jsonb, activated_by_task=p_task, version=version+1, updated_at=now() where id=u.id;
    insert into task_events(dataset, task_id, cs_id, event, to_owner, detail, at)
      values (u.dataset, u.id, u.cs_id, 'activated', u.owner_id,
        jsonb_build_object('reason','A later step was ticked first','by_task',p_task,'due_at',wh_add(p_at,u.sla_minutes)), p_at);
    ids := ids || u.id;
  end loop;
  if array_length(ids,1) > 0 then perform ct_notify_activation(t.dataset, ids, true); end if;
  return ids;
end $$;
revoke execute on function ct_activate_upstream(uuid,timestamptz) from public, anon, authenticated;

create or replace function ct_complete(p_ds text, p_task uuid, p_version int, p_remarks text default null, p_evidence text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); t tasks; st stages; act uuid[];
begin
  select * into t from tasks where id=p_task and dataset=p_ds for update;
  if t.id is null then raise exception 'Task not found'; end if;
  perform ct_session_open(t.cs_id);
  select * into st from stages where code=t.stage;
  if t.status = 'completed' then
    return jsonb_build_object('ok',true,'already',true,'message','Already completed by '||ct_pname(p_ds,t.completed_by)||' at '||ct_fmt(t.completed_at)||' IST');
  end if;
  perform ct_require(ctx, t.status in ('active','waiting'), 'This step is not part of this center''s workflow.');
  perform ct_require(ctx, (ctx->>'pid') is not null and (t.owner_id = ctx->>'pid' or (st.owner_kind='finance' and ctx->>'role'='finance') or coalesce((ctx->>'sysadmin')::boolean,false)),
     'Only the assigned owner (or the Super Admin) can mark this task Done.');
  if p_version is not null and p_version <> t.version then
    raise exception 'CONFLICT: This task changed since you opened it. Refresh and try again.';
  end if;
  if t.owner_id is distinct from ctx->>'pid' then
    p_remarks := btrim('[Done by '||coalesce(ctx->>'name','Super Admin')||' on behalf of '||ct_pname(p_ds,t.owner_id)||'] '||coalesce(p_remarks,''));
  end if;
  -- ticked before the previous step was done: recorded as done early (it never had a running timer)
  update tasks set done_early = (t.status = 'waiting') where id = p_task;
  -- earlier steps that have not started yet get the same timer from now, so their owners must act too
  if t.status = 'waiting' then perform ct_activate_upstream(t.id, now()); end if;
  act := ct_complete_internal(p_task, ctx->>'pid', ctx->>'login', now(), p_remarks, p_evidence, true);
  return jsonb_build_object('ok',true,'activated',act);
end $$;

-- undo of an early tick also stops the timers it started on earlier steps (unless they are ready on their own)
create or replace function ct_undo_upstream(p_task uuid) returns int language plpgsql security definer set search_path=public as $$
declare n int;
begin
  update tasks set status='waiting', activated_at=null, due_at=null, activated_by_task=null, blocked=false, version=version+1, updated_at=now()
    where activated_by_task=p_task and status='active';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function ct_undo_upstream(uuid) from public, anon, authenticated;

create or replace function ct_undo_done(p_ds text, p_task uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); t tasks; d record; n int := 0;
begin
  select * into t from tasks where id=p_task and dataset=p_ds for update;
  if t.id is null then raise exception 'Task not found'; end if;
  perform ct_session_open(t.cs_id);
  if t.status <> 'completed' then return jsonb_build_object('ok',true,'already',true); end if;
  perform ct_require(ctx, t.completed_by = ctx->>'pid', 'Only the person who ticked it can undo. Please ask Tejendra Sir to change it.');
  perform ct_require(ctx, t.completed_at > now() - interval '10 minutes', 'Undo is possible for 10 minutes only. Please ask Tejendra Sir to change it.');
  -- next steps opened by this tick go back to waiting; if one is already done, Tejendra Sir must handle it
  if exists (select 1 from stage_deps sd join tasks x on x.cs_id=t.cs_id and x.stage=sd.stage
             where sd.depends_on=t.stage and x.status='completed' and not x.done_early) then
    raise exception 'The next step is already done, so this cannot be undone here. Please ask Tejendra Sir.';
  end if;
  for d in select x.* from stage_deps sd join tasks x on x.cs_id=t.cs_id and x.stage=sd.stage
           where sd.depends_on=t.stage and x.status='active' for update of x loop
    update tasks set status='waiting', activated_at=null, due_at=null, blocked=false, version=version+1, updated_at=now() where id=d.id;
    insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, detail)
      values (p_ds, d.id, d.cs_id, 'deactivated', ctx->>'pid', ctx->>'login', jsonb_build_object('reason','Previous step was un-ticked within 10 minutes'));
    perform ct_enqueue(p_ds, 'correction', 'undo:'||d.id||':'||d.activation_no, d.owner_id,
      'Update: please wait — previous step was un-ticked',
      'Hi '||ct_first(ct_pname(p_ds,d.owner_id))||', the previous step for this Study Center was un-ticked by mistake. Your step is back to waiting; you will be told again when it is ready.',
      'Hi '||ct_first(ct_pname(p_ds,d.owner_id))||', the previous step was un-ticked by mistake. Your step is back to waiting.', array[d.id]);
    n := n + 1;
  end loop;
  -- the step itself: back to how it was (its timer keeps its original start)
  update tasks set status = case when activated_at is null then 'waiting' else 'active' end,
    completed_at=null, completed_by=null, completed_by_login=null, done_early=false, version=version+1, updated_at=now() where id=p_task;
  update center_sessions set workflow_status='in_progress', completed_at=null where id=t.cs_id and workflow_status='completed';
  insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, detail)
    values (p_ds, p_task, t.cs_id, 'undone', ctx->>'pid', ctx->>'login', jsonb_build_object('ticked_at', t.completed_at, 'next_steps_back_to_waiting', n));
  perform ct_undo_upstream(p_task);
  -- if it was ticked early but its previous steps are done now, its timer starts now
  perform ct_activate_ready(t.cs_id, now(), true, false);
  perform ct_audit(p_ds,'undo_done','task',p_task::text, jsonb_build_object('stage',t.stage));
  return jsonb_build_object('ok',true,'next_steps_back_to_waiting',n);
end $$;
