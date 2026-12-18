-- Browser-facing RPCs. Every function checks the caller server-side.

create or replace function ct_require(ctx jsonb, cond boolean, msg text) returns void language plpgsql as $$
begin if not cond then raise exception 'DENIED: %', msg; end if; end $$;

create or replace function ct_session_open(p_cs uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if exists (select 1 from center_sessions cs join academic_sessions s on s.id=cs.session_id where cs.id=p_cs and s.status='closed') then
    raise exception 'DENIED: This academic session is closed and read-only.';
  end if;
end $$;

-- Login bootstrap: register / fetch my account
create or replace function ct_register(p_full_name text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare em text := ct_login(); admins jsonb := ct_setting('sysadmin_emails'); is_admin boolean; u app_users;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  is_admin := admins ? em;
  insert into app_users(auth_uid, email, full_name, approved, is_sysadmin, approved_at, approved_by)
  values (auth.uid(), em, p_full_name, is_admin, is_admin, case when is_admin then now() end, case when is_admin then 'auto: system admin list' end)
  on conflict (auth_uid) do update set full_name = coalesce(excluded.full_name, app_users.full_name)
  returning * into u;
  return to_jsonb(u);
end $$;

create or replace function ct_me(p_ds text default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare u app_users; ds text; r jsonb;
begin
  select * into u from app_users where auth_uid=auth.uid();
  if u.auth_uid is null then return jsonb_build_object('registered',false); end if;
  if not u.approved then return jsonb_build_object('registered',true,'approved',false,'email',u.email); end if;
  ds := coalesce(p_ds, ct_setting('active_dataset')#>>'{}');
  if not u.is_sysadmin then ds := ct_setting('active_dataset')#>>'{}'; end if;  -- only the system admin can look at another dataset
  r := ct_ctx(ds) || jsonb_build_object('registered',true,'approved',true,'active_dataset', ct_setting('active_dataset')#>>'{}',
     'channels', ct_setting('channels'), 'master_data_status', case when u.is_sysadmin then ct_setting('master_data_status') end,
     'personas', case when u.is_sysadmin and ds='demo' then (select jsonb_agg(jsonb_build_object('id',id,'name',full_name,'role',role,'title',role_title) order by role, id) from people where dataset='demo') end,
     'sessions', (select jsonb_agg(jsonb_build_object('id',id,'name',name,'status',status,'is_default',is_default) order by is_default desc, created_at desc) from academic_sessions where dataset=ds),
     'unread', (select count(*) from outbox o where o.dataset=ds and o.channel='inapp' and o.read_at is null and o.recipient_id = (ct_ctx(ds)->>'pid')));
  return r;
end $$;

create or replace function ct_set_persona(p_person text) returns jsonb language plpgsql security definer set search_path=public as $$
declare u app_users;
begin
  select * into u from app_users where auth_uid=auth.uid();
  if not coalesce(u.is_sysadmin,false) then raise exception 'DENIED: Only the system admin can switch demo personas.'; end if;
  if p_person is not null and not exists (select 1 from people where dataset='demo' and id=p_person) then raise exception 'Unknown demo persona'; end if;
  update app_users set demo_person_id=p_person where auth_uid=auth.uid();
  perform ct_audit('demo','persona_switch','app_users',u.email, jsonb_build_object('persona',p_person));
  return ct_me('demo');
end $$;

-- Main data feed: center-sessions visible to me, with tasks and live SLA figures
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

create or replace function ct_task_detail(p_ds text, p_cs uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); cs center_sessions;
begin
  select * into cs from center_sessions where id=p_cs and dataset=p_ds;
  perform ct_require(ctx, cs.id is not null and ct_can_see_cs(ctx, cs), 'You are not assigned to this Study Center.');
  return jsonb_build_object(
    'events', (select coalesce(jsonb_agg(jsonb_build_object('event',e.event,'stage',t.stage,'actor',e.actor_id,'login',e.actor_login,'from',e.from_owner,'to',e.to_owner,'detail',e.detail,'at',e.at) order by e.at, e.id),'[]')
               from task_events e left join tasks t on t.id=e.task_id where e.cs_id=p_cs),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('kind',o.kind,'channel',o.channel,'to',o.recipient_id,'status',o.status,'test',o.is_test,'subject',o.subject,'body',o.body,'at',o.created_at) order by o.created_at desc),'[]')
               from outbox o where o.task_ids && (select array_agg(id) from tasks where cs_id=p_cs) and o.channel<>'inapp'
               and ((ctx->>'escalate')::boolean or (ctx->>'sysadmin')::boolean or o.recipient_id = ctx->>'pid')),
    'escalations', (select coalesce(jsonb_agg(jsonb_build_object('id',es.id,'by',es.initiator_id,'to',es.recipient_ids,'channel',es.channel,'at',es.created_at,'resolved',es.resolved_at) order by es.created_at desc),'[]')
               from escalations es where es.task_ids && (select array_agg(id) from tasks where cs_id=p_cs)));
end $$;

-- Mark Done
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

create or replace function ct_set_block(p_ds text, p_task uuid, p_blocked boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); t tasks;
begin
  select * into t from tasks where id=p_task and dataset=p_ds for update;
  perform ct_session_open(t.cs_id);
  perform ct_require(ctx, t.status='active', 'Only an actionable task can be marked blocked.');
  perform ct_require(ctx, t.owner_id = ctx->>'pid' or ctx->>'role' in ('ops_manager','management','finance') or (ctx->>'sysadmin')::boolean, 'Not allowed.');
  if p_blocked and coalesce(btrim(p_reason),'')='' then raise exception 'Give a reason for the blocker.'; end if;
  update tasks set blocked=p_blocked, block_reason=case when p_blocked then p_reason end, version=version+1, updated_at=now() where id=p_task;
  insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, detail)
    values (p_ds, p_task, t.cs_id, case when p_blocked then 'blocked' else 'unblocked' end, ctx->>'pid', ctx->>'login', jsonb_build_object('reason',p_reason,'sla_paused',false));
  return jsonb_build_object('ok',true);
end $$;

create or replace function ct_reassign(p_ds text, p_task uuid, p_new_owner text, p_reason text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); t tasks; st stages; np people; col text;
begin
  select * into t from tasks where id=p_task and dataset=p_ds for update;
  perform ct_session_open(t.cs_id);
  select * into st from stages where code=t.stage;
  select * into np from people where dataset=p_ds and id=p_new_owner and active;
  perform ct_require(ctx, np.id is not null, 'Unknown or inactive person.');
  perform ct_require(ctx, t.status in ('waiting','active'), 'Only open tasks can be reassigned.');
  perform ct_require(ctx, (ctx->>'sysadmin')::boolean
     or (st.owner_kind='ops' and ctx->>'role'='ops_manager')
     or (st.owner_kind='finance' and ctx->>'role' in ('finance')), 'You cannot reassign this stage.');
  perform ct_require(ctx, (st.owner_kind='ops' and np.role in ('ops_poc','ops_manager')) or (st.owner_kind='finance' and np.role='finance') or (st.owner_kind='csm' and np.role in ('csm','csm_manager')), 'The new owner must belong to the stage department.');
  if coalesce(btrim(p_reason),'')='' then raise exception 'Give a reason for the reassignment.'; end if;
  update tasks set owner_id=p_new_owner, version=version+1, updated_at=now() where id=p_task;
  col := case t.stage when 'FEES' then 'csm_id' when 'ROY' then 'roy_owner_id' when 'KITS' then 'kits_owner_id' when 'SETS' then 'sets_owner_id' else null end;
  if col is not null then execute format('update center_sessions set %I=$1, updated_at=now() where id=$2', col) using p_new_owner, t.cs_id; end if;
  insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, from_owner, to_owner, detail)
    values (p_ds, p_task, t.cs_id, 'reassigned', ctx->>'pid', ctx->>'login', t.owner_id, p_new_owner, jsonb_build_object('reason',p_reason));
  if t.status='active' then perform ct_notify_activation(p_ds, array[p_task], true); end if;
  perform ct_audit(p_ds,'reassign','task',p_task::text, jsonb_build_object('from',t.owner_id,'to',p_new_owner,'reason',p_reason));
  return jsonb_build_object('ok',true);
end $$;

-- Reopen a completed task: downstream open tasks go back to waiting, completed downstream flagged for review
create or replace function ct_reopen(p_ds text, p_task uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); t tasks; d record; sla int; affected int := 0; url text := ct_setting('app_url')#>>'{}';
begin
  select * into t from tasks where id=p_task and dataset=p_ds for update;
  perform ct_session_open(t.cs_id);
  perform ct_require(ctx, (ctx->>'sysadmin')::boolean or ctx->>'role' = 'ops_manager', 'Only Ops admin / system admin can reopen.');
  perform ct_require(ctx, t.status='completed', 'Only completed tasks can be reopened.');
  if coalesce(btrim(p_reason),'')='' then raise exception 'Give a reason for reopening.'; end if;
  select sla_minutes into sla from stages where code=t.stage;
  for d in with recursive down(stage) as (
      select stage from stage_deps where depends_on=t.stage
      union select sd.stage from stage_deps sd join down on sd.depends_on=down.stage)
    select x.* from tasks x where x.cs_id=t.cs_id and x.stage in (select stage from down) for update loop
    if d.status='active' then
      update tasks set status='waiting', activated_at=null, due_at=null, blocked=false, version=version+1, updated_at=now() where id=d.id;
      insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, detail)
        values (p_ds, d.id, d.cs_id, 'deactivated', ctx->>'pid', ctx->>'login', jsonb_build_object('reason','Upstream task reopened: '||p_reason));
      perform ct_enqueue(p_ds, 'correction', 'correction:'||d.id||':'||d.activation_no, d.owner_id,
        'Update: task on hold — please do not act yet',
        'Hi '||ct_first(ct_pname(p_ds,d.owner_id))||', an earlier stage for this Study Center was reopened ('||p_reason||'). Your task is back to "Waiting for previous stage" — no action needed until you are notified again. '||url||'#cs='||d.cs_id,
        'Hi '||ct_first(ct_pname(p_ds,d.owner_id))||', an earlier stage was reopened ('||p_reason||'). Your task is on hold until you are notified again.', array[d.id]);
      affected := affected+1;
    elsif d.status='completed' then
      update tasks set needs_review=true, version=version+1 where id=d.id;
      insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, detail)
        values (p_ds, d.id, d.cs_id, 'review_flagged', ctx->>'pid', ctx->>'login', jsonb_build_object('reason','Upstream task reopened: '||p_reason));
      affected := affected+1;
    end if;
  end loop;
  update tasks set status='active', activation_no=activation_no+1, activated_at=now(), due_at=wh_add(now(), sla),
    completed_at=null, completed_by=null, completed_by_login=null, version=version+1, updated_at=now() where id=p_task;
  update center_sessions set workflow_status='in_progress', completed_at=null where id=t.cs_id;
  insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, detail)
    values (p_ds, p_task, t.cs_id, 'reopened', ctx->>'pid', ctx->>'login', jsonb_build_object('reason',p_reason,'previous_completed_by',t.completed_by,'previous_completed_at',t.completed_at));
  perform ct_notify_activation(p_ds, array[p_task], true);
  perform ct_audit(p_ds,'reopen','task',p_task::text, jsonb_build_object('reason',p_reason,'downstream_affected',affected));
  return jsonb_build_object('ok',true,'downstream_affected',affected);
end $$;

-- In-app inbox
create or replace function ct_inbox(p_ds text) returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'subject',subject,'body',body,'at',created_at,'read',read_at is not null) order by created_at desc),'[]')
    from (select * from outbox where dataset=p_ds and channel='inapp' and recipient_id = ctx->>'pid' order by created_at desc limit 200) o);
end $$;
create or replace function ct_inbox_read(p_ds text) returns void language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds);
begin update outbox set read_at=now() where dataset=p_ds and channel='inapp' and recipient_id=ctx->>'pid' and read_at is null; end $$;
