-- 17 rollback · puts the step order and functions back exactly as they were in v2.6 (run only if 17_readiness must be undone)
-- 1. N/A marks become normal steps again
update tasks t set na_marked=false, completed_at=null, completed_by=null, completed_by_login=null,
  status = case when exists (select 1 from tasks f where f.cs_id=t.cs_id and f.stage='FEES' and f.status in ('completed','na')) then 'active' else 'waiting' end,
  activated_at = case when exists (select 1 from tasks f where f.cs_id=t.cs_id and f.stage='FEES' and f.status in ('completed','na')) then now() end,
  due_at = case when exists (select 1 from tasks f where f.cs_id=t.cs_id and f.stage='FEES' and f.status in ('completed','na')) then wh_add(now(),240) end,
  version=version+1, updated_at=now()
  where na_marked;
-- 2. old order: Kits and Set after Royalty
delete from stage_deps where (stage, depends_on) in (('KITS','PROG'),('SETS','PROG'));
insert into stage_deps(stage, depends_on) values ('KITS','ROY'),('SETS','ROY') on conflict do nothing;
-- 3. settlement steps that opened only because of the new order go back to waiting
update tasks k set status='waiting', activated_at=null, due_at=null, version=version+1, updated_at=now()
  where k.stage in ('KITS','SETS') and k.status='active'
    and exists (select 1 from tasks r where r.cs_id=k.cs_id and r.stage='ROY' and r.status not in ('completed','na'));
-- 4. functions as in v2.6
create or replace function ct_activate_ready(p_cs uuid, p_at timestamptz, p_notify boolean, p_initial boolean default false)
returns uuid[] language plpgsql security definer set search_path=public as $$
declare t record; ids uuid[] := '{}'; preds jsonb; ds text; sla int; act_at timestamptz;
begin
  for t in select tk.*, s.sla_minutes from tasks tk join stages s on s.code=tk.stage
           where tk.cs_id=p_cs and tk.status='waiting' order by s.ord for update of tk loop
    if exists (select 1 from stage_deps d join tasks x on x.cs_id=p_cs and x.stage=d.depends_on
               where d.stage=t.stage and x.status not in ('completed','na')) then continue; end if;
    select coalesce(jsonb_agg(jsonb_build_object('stage',x.stage,'stage_name',s2.name,'by',x.completed_by,'at',x.completed_at) order by x.completed_at), '[]'::jsonb),
           max(x.completed_at)
      into preds, act_at
      from stage_deps d join tasks x on x.cs_id=p_cs and x.stage=d.depends_on join stages s2 on s2.code=x.stage
      where d.stage=t.stage and x.status='completed';
    act_at := coalesce(greatest(act_at, p_at), p_at);  -- SLA starts from the later predecessor completion
    update tasks set status='active', activation_no=activation_no+1, activated_at=act_at,
      due_at=wh_add(act_at, t.sla_minutes), predecessors=preds, version=version+1, updated_at=now()
      where id=t.id;
    insert into task_events(dataset, task_id, cs_id, event, to_owner, detail, at)
      values (t.dataset, t.id, p_cs, 'activated', t.owner_id, jsonb_build_object('predecessors',preds,'due_at',wh_add(act_at,t.sla_minutes)), act_at);
    ids := ids || t.id; ds := t.dataset;
  end loop;
  if p_notify and array_length(ids,1) > 0 then perform ct_notify_activation(ds, ids, p_initial); end if;
  -- completion of the whole center-session
  if not exists (select 1 from tasks where cs_id=p_cs and status not in ('completed','na')) then
    update center_sessions set workflow_status='completed', completed_at=coalesce(completed_at,p_at), updated_at=now() where id=p_cs;
  end if;
  return ids;
end $$;

create or replace function ct_board(p_ds text, p_session uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); now_ts timestamptz := now(); rows jsonb; ppl jsonb;
begin
  select coalesce(jsonb_agg(x order by x->>'code'),'[]'::jsonb) into rows from (
    select jsonb_build_object(
      'cs_id', cs.id, 'center_id', c.id, 'code', c.code, 'name', c.name, 'ctype', cs.ctype, 'tag', cs.tag, 'active', c.active, 'upcoming', c.upcoming, 'row_key', c.row_key,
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
    where cs.dataset=p_ds and cs.session_id=p_session and c.removed_at is null and ct_can_see_cs(ctx, cs)
  ) q;
  select coalesce(jsonb_object_agg(id, jsonb_build_object('name',full_name,'role',role,'dept',department,'title',role_title,'manager',manager_id,'active',active)),'{}'::jsonb)
    into ppl from people where dataset=p_ds;
  return jsonb_build_object('ctx', ctx, 'now', now_ts, 'rows', rows, 'people', ppl,
    'stages', (select jsonb_agg(to_jsonb(s) order by ord) from stages s),
    'calendar', ct_cal(), 'holidays', (select coalesce(jsonb_agg(to_jsonb(h) order by day),'[]') from holidays h where day >= current_date - 30));
end $$;

drop function if exists ct_set_na(text,uuid,boolean,text);
drop function if exists ct_dep_ok(uuid,text);
