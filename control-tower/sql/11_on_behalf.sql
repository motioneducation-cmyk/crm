-- 11 · Super Admin can mark any active task Done on behalf of its owner (recorded in remarks + completed_by)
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
          'can_done', t.status='active' and ((ctx->>'pid') is not null) and (t.owner_id = ctx->>'pid' or (st.owner_kind='finance' and ctx->>'role'='finance') or coalesce((ctx->>'sysadmin')::boolean,false)) and s.status='active'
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
  perform ct_require(ctx, t.status='active', 'This task is not actionable yet (waiting for previous stage).');
  perform ct_require(ctx, (ctx->>'pid') is not null and (t.owner_id = ctx->>'pid' or (st.owner_kind='finance' and ctx->>'role'='finance') or coalesce((ctx->>'sysadmin')::boolean,false)),
     'Only the assigned owner (or the Super Admin) can mark this task Done.');
  if p_version is not null and p_version <> t.version then
    raise exception 'CONFLICT: This task changed since you opened it. Refresh and try again.';
  end if;
  if t.owner_id is distinct from ctx->>'pid' then
    p_remarks := btrim('[Done by '||coalesce(ctx->>'name','Super Admin')||' on behalf of '||ct_pname(p_ds,t.owner_id)||'] '||coalesce(p_remarks,''));
  end if;
  act := ct_complete_internal(p_task, ctx->>'pid', ctx->>'login', now(), p_remarks, p_evidence, true);
  return jsonb_build_object('ok',true,'activated',act);
end $$;
