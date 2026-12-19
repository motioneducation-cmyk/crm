-- 17 · Motion Academic Year Readiness Tower (v2.7)
-- * Royalty Updation, Kits Settlement and Set Settlement are independent: all three open once Program Creation is done.
--   Study Material Order still waits for both settlements (not for Royalty).
-- * Website Push can be marked "N/A — not required". A step marked N/A is passed through: the next step opens
--   only when the steps before the N/A one are done.
-- * Board returns the N/A flag and who may set it.
-- * Name change in the follow-up email footer.

alter table tasks add column if not exists na_marked boolean not null default false;

-- 1. step order
delete from stage_deps where (stage, depends_on) in (('KITS','ROY'),('SETS','ROY'));
insert into stage_deps(stage, depends_on) values ('KITS','PROG'),('SETS','PROG') on conflict do nothing;

-- 2. is a predecessor step out of the way? (done, structurally N/A, or marked N/A with its own predecessors out of the way)
create or replace function ct_dep_ok(p_cs uuid, p_stage text) returns boolean
language plpgsql stable security definer set search_path=public as $$
declare x tasks;
begin
  select * into x from tasks where cs_id=p_cs and stage=p_stage;
  if x.id is null then return true; end if;
  if x.status = 'completed' then return true; end if;
  if x.status = 'na' and not x.na_marked then return true; end if;
  if x.status = 'na' and x.na_marked then
    return not exists (select 1 from stage_deps d where d.stage=p_stage and not ct_dep_ok(p_cs, d.depends_on));
  end if;
  return false;
end $$;
revoke execute on function ct_dep_ok(uuid,text) from public, anon, authenticated;

create or replace function ct_activate_ready(p_cs uuid, p_at timestamptz, p_notify boolean, p_initial boolean default false)
returns uuid[] language plpgsql security definer set search_path=public as $$
declare t record; ids uuid[] := '{}'; preds jsonb; ds text; act_at timestamptz;
begin
  for t in select tk.*, s.sla_minutes from tasks tk join stages s on s.code=tk.stage
           where tk.cs_id=p_cs and tk.status='waiting' order by s.ord for update of tk loop
    if exists (select 1 from stage_deps d where d.stage=t.stage and not ct_dep_ok(p_cs, d.depends_on)) then continue; end if;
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
  if not exists (select 1 from tasks where cs_id=p_cs and status not in ('completed','na')) then
    update center_sessions set workflow_status='completed', completed_at=coalesce(completed_at,p_at), updated_at=now() where id=p_cs;
  end if;
  return ids;
end $$;

-- 3. Website Push N/A (owner, Ops Lead / master editors, Super Admin)
create or replace function ct_set_na(p_ds text, p_task uuid, p_na boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); t tasks; sla int; ok boolean; act uuid[];
begin
  select * into t from tasks where id=p_task and dataset=p_ds for update;
  if t.id is null then raise exception 'Task not found'; end if;
  perform ct_session_open(t.cs_id);
  perform ct_require(ctx, t.stage = 'WEB', 'Only Website Push can be marked N/A.');
  perform ct_require(ctx, ((ctx->>'pid') is not null and t.owner_id = ctx->>'pid') or coalesce((ctx->>'admin_master')::boolean,false)
                          or coalesce((ctx->>'sysadmin')::boolean,false) or ct_is_editor(),
     'Only the Website Push owner, Tejendra Sir or the Super Admin can change N/A.');
  if p_na then
    if t.status = 'na' then return jsonb_build_object('ok',true,'already',true); end if;
    perform ct_require(ctx, t.status in ('waiting','active'), 'This step is already done.');
    update tasks set status='na', na_marked=true, completed_at=now(), completed_by=ctx->>'pid', completed_by_login=ctx->>'login',
      remarks=coalesce(nullif(btrim(p_reason),''), remarks), blocked=false, version=version+1, updated_at=now() where id=p_task;
    insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, detail)
      values (p_ds, t.id, t.cs_id, 'marked_na', ctx->>'pid', ctx->>'login', jsonb_build_object('reason', p_reason, 'was', t.status));
    act := ct_activate_ready(t.cs_id, now(), true, false);
    perform ct_audit(p_ds,'mark_na','task',p_task::text, jsonb_build_object('stage',t.stage,'reason',p_reason));
    return jsonb_build_object('ok',true,'activated',act);
  else
    if not t.na_marked then return jsonb_build_object('ok',true,'already',true); end if;
    select sla_minutes into sla from stages where code=t.stage;
    -- open again if its earlier steps are done, or if a later step was already ticked (same rule as an early tick)
    ok := not exists (select 1 from stage_deps d where d.stage=t.stage and not ct_dep_ok(t.cs_id, d.depends_on))
          or exists (select 1 from stage_deps sd join tasks x on x.cs_id=t.cs_id and x.stage=sd.stage where sd.depends_on=t.stage and x.status='completed');
    update tasks set na_marked=false, completed_at=null, completed_by=null, completed_by_login=null,
      status = case when ok then 'active' else 'waiting' end,
      activation_no = activation_no + case when ok then 1 else 0 end,
      activated_at = case when ok then now() end, due_at = case when ok then wh_add(now(), sla) end,
      predecessors = '[]'::jsonb, version=version+1, updated_at=now() where id=p_task;
    update center_sessions set workflow_status='in_progress', completed_at=null where id=t.cs_id and workflow_status='completed';
    insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, detail)
      values (p_ds, t.id, t.cs_id, 'na_removed', ctx->>'pid', ctx->>'login', jsonb_build_object('reason', p_reason));
    perform ct_audit(p_ds,'unmark_na','task',p_task::text, jsonb_build_object('stage',t.stage));
    return jsonb_build_object('ok',true);
  end if;
end $$;
grant execute on function ct_set_na(text,uuid,boolean,text) to authenticated;

-- 4. Board: + na_marked / na_reason / can_na
create or replace function ct_board(p_ds text, p_session uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); now_ts timestamptz := now(); rows jsonb; ppl jsonb;
  na_ok boolean := coalesce((ctx->>'admin_master')::boolean,false) or coalesce((ctx->>'sysadmin')::boolean,false) or ct_is_editor();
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
          'early', t.done_early, 'na_marked', t.na_marked, 'na_reason', case when t.na_marked then t.remarks end,
          'can_na', t.stage='WEB' and s.status='active' and (t.status in ('active','waiting') or t.na_marked)
                    and (na_ok or ((ctx->>'pid') is not null and t.owner_id = ctx->>'pid')),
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

-- 5. running centers: settlements open now wherever Program Creation is already done (no message burst; they show in the tracker)
do $$ declare r record; n int := 0; a uuid[];
begin
  for r in select id from center_sessions where workflow_status='in_progress' loop
    a := ct_activate_ready(r.id, now(), false, false);
    n := n + coalesce(array_length(a,1),0);
  end loop;
  raise notice 'Steps opened by the new order: %', n;
end $$;

-- 6. new name in server-written texts
do $$ declare f record; d text;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where n.nspname='public' and p.prosrc like '%Study Center Control Tower%' loop
    d := pg_get_functiondef(f.oid);
    execute replace(d, 'Motion Study Center Control Tower', 'Motion Academic Year Readiness Tower');
  end loop;
end $$;
