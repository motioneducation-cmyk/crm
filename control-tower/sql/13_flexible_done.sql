-- 13 · Tick in any order + 10-minute undo
-- * An owner can tick their step even if the previous step is not done yet ("done early"). The earlier step stays pending and visible.
--   A step's timer still starts only when all its previous steps are done (completed early or on time).
-- * The person who ticked can undo within 10 minutes. After that only the Ops Lead (Tejendra Sir) or the Super Admin can reopen.
alter table tasks add column if not exists done_early boolean not null default false;

create or replace function ct_board(p_ds text, p_session uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); now_ts timestamptz := now(); rows jsonb; ppl jsonb;
begin
  select coalesce(jsonb_agg(x order by x->>'code'),'[]'::jsonb) into rows from (
    select jsonb_build_object(
      'cs_id', cs.id, 'center_id', c.id, 'code', c.code, 'name', c.name, 'ctype', cs.ctype, 'tag', cs.tag,
      'city', c.city, 'state', c.state, 'session', s.name, 'session_status', s.status,
      'ops', cs.ops_poc_id, 'csm', cs.csm_id, 'roy', cs.roy_owner_id, 'kits', cs.kits_owner_id, 'sets', cs.sets_owner_id,
      'wf', cs.workflow_status, 'activated_at', cs.activated_at, 'completed_at', cs.completed_at,
      'last_update', (select max(at) from task_events e where e.cs_id=cs.id),
      'open_escalations', (select count(*) from escalations es where es.dataset=p_ds and es.resolved_at is null
                            and es.task_ids && (select array_agg(id) from tasks where cs_id=cs.id and status='active')),
      'tasks', (select coalesce(jsonb_object_agg(t.stage, jsonb_build_object(
          'id', t.id, 'status', t.status, 'owner', t.owner_id, 'activated_at', t.activated_at, 'due_at', t.due_at,
          'completed_at', t.completed_at, 'completed_by', t.completed_by, 'blocked', t.blocked, 'block_reason', t.block_reason,
          'needs_review', t.needs_review, 'version', t.version, 'sla', st.sla_minutes,
          'elapsed', case when t.status='active' then wh_between(t.activated_at, now_ts)
                          when t.status='completed' then wh_between(t.activated_at, t.completed_at) end,
          'early', t.done_early,
          'can_undo', t.status='completed' and t.completed_by = ctx->>'pid' and t.completed_at > now_ts - interval '10 minutes',
          'can_done', t.status in ('active','waiting') and ((ctx->>'pid') is not null) and (t.owner_id = ctx->>'pid' or (st.owner_kind='finance' and ctx->>'role'='finance') or coalesce((ctx->>'sysadmin')::boolean,false)) and s.status='active'
        )), '{}'::jsonb) from tasks t join stages st on st.code=t.stage where t.cs_id=cs.id)
    ) x
    from center_sessions cs join centers c on c.id=cs.center_id join academic_sessions s on s.id=cs.session_id
    where cs.dataset=p_ds and cs.session_id=p_session and ct_can_see_cs(ctx, cs)
  ) q;
  select coalesce(jsonb_object_agg(id, jsonb_build_object('name',full_name,'role',role,'dept',department,'title',role_title,'manager',manager_id,'active',active)),'{}'::jsonb)
    into ppl from people where dataset=p_ds;
  return jsonb_build_object('ctx', ctx, 'now', now_ts, 'rows', rows, 'people', ppl,
    'stages', (select jsonb_agg(to_jsonb(s) order by ord) from stages s),
    'calendar', ct_cal(), 'holidays', (select coalesce(jsonb_agg(to_jsonb(h) order by day),'[]') from holidays h where day >= current_date - 30));
end $$;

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
  act := ct_complete_internal(p_task, ctx->>'pid', ctx->>'login', now(), p_remarks, p_evidence, true);
  return jsonb_build_object('ok',true,'activated',act);
end $$;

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
grant execute on function ct_undo_done(text,uuid) to authenticated;
