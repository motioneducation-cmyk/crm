-- Identity, permissions, workflow transitions, notifications outbox

create or replace function ct_login() returns text language sql stable as $$
  select lower(coalesce(auth.jwt()->>'email',''))
$$;

create or replace function ct_setting(k text) returns jsonb language sql stable security definer set search_path=public as $$
  select value from app_settings where key=k
$$;

-- Caller context for a dataset: who they act as and what they may do
create or replace function ct_ctx(p_ds text) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare u app_users; p people; r jsonb;
begin
  select * into u from app_users where auth_uid = auth.uid();
  if u.auth_uid is null or not u.approved then
    raise exception 'ACCESS: Your login is not approved yet. Ask the system admin to approve it.';
  end if;
  if p_ds = 'demo' then
    if u.demo_person_id is not null then
      select * into p from people where dataset='demo' and id=u.demo_person_id;
    end if;
  else
    select * into p from people where dataset=p_ds and lower(login_email)=lower(u.email) and active limit 1;
  end if;
  r := jsonb_build_object(
    'login', u.email, 'admin_login', u.is_sysadmin,
    'sysadmin', u.is_sysadmin and not (p_ds='demo' and p.id is not null),  -- acting as a demo persona = that persona's rights only
    'dataset', p_ds,
    'pid', p.id, 'name', coalesce(p.full_name, u.full_name, u.email), 'role', coalesce(p.role, case when u.is_sysadmin then 'sysadmin' else 'none' end),
    'department', p.department,
    'view_all', coalesce(p.can_view_all,false) or (u.is_sysadmin and not (p_ds='demo' and p.id is not null)) or coalesce(p.role in ('management','ops_manager','finance','sysadmin'),false),
    'escalate', coalesce(p.can_escalate,false),
    'admin_master', coalesce(p.can_admin_master,false) or (u.is_sysadmin and not (p_ds='demo' and p.id is not null)) or coalesce(p.role='ops_manager',false),
    'acting_as_demo', p_ds='demo' and p.id is not null);
  return r;
end $$;

create or replace function ct_audit(p_ds text, p_action text, p_entity text, p_id text, p_detail jsonb)
returns void language sql security definer set search_path=public as $$
  insert into audit_log(dataset, actor_login, actor_id, action, entity, entity_id, detail)
  values (p_ds, ct_login(), (select u.demo_person_id from app_users u where u.auth_uid=auth.uid()), p_action, p_entity, p_id, p_detail);
$$;

-- Visible center-session ids for a context
create or replace function ct_can_see_cs(ctx jsonb, cs center_sessions) returns boolean language plpgsql stable security definer set search_path=public as $$
begin
  if (ctx->>'view_all')::boolean then return true; end if;
  if ctx->>'role' = 'ops_poc' then return cs.ops_poc_id = ctx->>'pid'; end if;
  if ctx->>'role' = 'csm' then return cs.csm_id = ctx->>'pid'; end if;
  if ctx->>'role' = 'csm_manager' then
    return exists (select 1 from people x where x.dataset=cs.dataset and x.id=cs.csm_id and x.manager_id = ctx->>'pid');
  end if;
  return false;
end $$;

-- ---------- Notifications ----------
create or replace function ct_channel_status(p_ds text, p_channel text, p_addr text) returns text
language plpgsql stable security definer set search_path=public as $$
declare ch jsonb := ct_setting('channels');
begin
  if p_channel = 'inapp' then return 'sent'; end if;
  if p_ds <> 'live' then return 'simulated'; end if;          -- demo / test data never sends
  if p_addr is null or btrim(p_addr) = '' then return 'no_contact'; end if;
  if coalesce((ch->p_channel->>'live')::boolean,false) and coalesce((ch->p_channel->>'configured')::boolean,false) then
    return 'queued';                                          -- picked up by the server sender
  end if;
  return 'test_hold';                                         -- live data, channel not switched on: held, not sent
end $$;

create or replace function ct_enqueue(p_ds text, p_kind text, p_key text, p_rcpt text, p_subject text,
  p_email text, p_wa text, p_tasks uuid[], p_channels text[] default array['email','whatsapp','inapp'], p_esc bigint default null)
returns int language plpgsql security definer set search_path=public as $$
declare p people; ch text; addr text; n int := 0; st text;
begin
  select * into p from people where dataset=p_ds and id=p_rcpt;
  foreach ch in array p_channels loop
    addr := case ch when 'email' then p.email when 'whatsapp' then p.whatsapp else p_rcpt end;
    st := ct_channel_status(p_ds, ch, addr);
    insert into outbox(dataset, kind, channel, dedupe_key, recipient_id, recipient_addr, subject, body, task_ids, escalation_id, status, is_test, sent_at)
    values (p_ds, p_kind, ch, p_key||':'||ch||':'||coalesce(p_rcpt,'-'), p_rcpt, addr, p_subject,
            case when ch='whatsapp' then p_wa else p_email end, p_tasks, p_esc, st,
            st in ('simulated','test_hold') or p_ds<>'live',
            case when st in ('sent','simulated') then now() end)
    on conflict (dedupe_key) do nothing;
    if found then n := n+1; end if;
  end loop;
  return n;
end $$;

create or replace function ct_first(n text) returns text language sql immutable as $$
  select split_part(regexp_replace(coalesce(n,''), '^(Demo|Test)\s+((POC|CSM|Finance|Ops)\s+)?', ''),' ',1)
$$;

create or replace function ct_pname(p_ds text, p_id text) returns text language sql stable security definer set search_path=public as $$
  select coalesce((select full_name from people where dataset=p_ds and id=p_id), p_id)
$$;

-- Handover notification for newly activated tasks, grouped per recipient
create or replace function ct_notify_activation(p_ds text, p_task_ids uuid[], p_initial boolean)
returns void language plpgsql security definer set search_path=public as $$
declare r record; url text := ct_setting('app_url')#>>'{}'; stages_txt text; prev_txt text; due_txt text;
  body text; wa text; subj text; key text; cnt int;
begin
  for r in
    select t.owner_id, array_agg(t.id order by s.ord) ids, array_agg(s.name order by s.ord) names, min(t.due_at) due,
           min(c.name) cname, min(cs.ctype) ctype, min(ss.name) sname, min(t.cs_id::text) csid,
           string_agg(t.id::text||'#'||t.activation_no, ',' order by t.id) k, (array_agg(t.predecessors))[1] preds
    from tasks t join stages s on s.code=t.stage join center_sessions cs on cs.id=t.cs_id
    join centers c on c.id=cs.center_id join academic_sessions ss on ss.id=cs.session_id
    where t.id = any(p_task_ids) and t.status='active'
    group by t.owner_id
  loop
    if r.owner_id is null then continue; end if;
    cnt := array_length(r.names,1);
    stages_txt := case when cnt=1 then r.names[1] else array_to_string(r.names[1:cnt-1], ', ')||' and '||r.names[cnt] end;
    due_txt := ct_fmt(r.due);
    if p_initial or r.preds is null or jsonb_array_length(r.preds)=0 then
      prev_txt := stages_txt || ' for '||r.cname||' ('||r.ctype||', '||r.sname||') '||case when cnt=1 then 'has' else 'have' end||' been activated and assigned to you.';
    else
      select string_agg(ct_pname(p_ds, x->>'by')||' completed '||(x->>'stage_name')||' at '||ct_fmt((x->>'at')::timestamptz)||' IST', ' and ')
        into prev_txt from jsonb_array_elements(r.preds) x;
      prev_txt := prev_txt||' for '||r.cname||' ('||r.sname||'). '||stages_txt||' '||case when cnt=1 then 'is' else 'are' end||' now assigned to you.';
    end if;
    body := 'Hi '||ct_first(ct_pname(p_ds, r.owner_id))||', '||prev_txt||' Due '||due_txt||' IST (4 working hours). Please mark Done when completed: '||url||'#cs='||r.csid;
    subj := 'Action: '||stages_txt||' — '||r.cname;
    key := 'handover:'||md5(r.k);
    perform ct_enqueue(p_ds, 'handover', key, r.owner_id, subj, body, body, r.ids);
  end loop;
end $$;

-- ---------- Workflow core ----------
create or replace function ct_owner_for(cs center_sessions, p_stage text) returns text language sql immutable as $$
  select case p_stage when 'FEES' then cs.csm_id when 'WEB' then cs.ops_poc_id when 'PROG' then cs.ops_poc_id
    when 'ORDER' then cs.ops_poc_id when 'ROY' then cs.roy_owner_id when 'KITS' then cs.kits_owner_id when 'SETS' then cs.sets_owner_id end
$$;

-- Activate every waiting task whose predecessors are all completed / N/A. Returns activated ids.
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

-- Create the task rows and start the workflow for one center-session
create or replace function ct_start_workflow(p_cs uuid, p_at timestamptz, p_notify boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
declare cs center_sessions; s record; missing text[] := '{}'; applies boolean;
begin
  select * into cs from center_sessions where id=p_cs for update;
  if cs.activated_at is not null then return jsonb_build_object('ok',false,'reason','Already activated'); end if;
  for s in select * from stages order by ord loop
    applies := case when cs.ctype='SIP' then s.applies_sip else s.applies_std end;
    if applies and ct_owner_for(cs, s.code) is null then missing := missing || s.name; end if;
  end loop;
  -- owners that are not mapped yet do not block the start: those steps show "Not mapped" until someone is assigned
  for s in select * from stages order by ord loop
    applies := case when cs.ctype='SIP' then s.applies_sip else s.applies_std end;
    insert into tasks(dataset, cs_id, stage, status, owner_id)
      values (cs.dataset, cs.id, s.code, case when applies then 'waiting' else 'na' end, case when applies then ct_owner_for(cs, s.code) end)
      on conflict (cs_id, stage) do nothing;
  end loop;
  update center_sessions set activated_at=p_at, workflow_status='in_progress', updated_at=now() where id=p_cs;
  insert into task_events(dataset, cs_id, event, detail, at) values (cs.dataset, cs.id, 'workflow_activated', jsonb_build_object('type',cs.ctype,'not_mapped',missing), p_at);
  perform ct_activate_ready(p_cs, p_at, p_notify, true);
  return jsonb_build_object('ok',true,'not_mapped',missing);
end $$;

-- Internal completion (also used by the demo seeder with historical timestamps)
create or replace function ct_complete_internal(p_task uuid, p_actor text, p_login text, p_at timestamptz,
  p_remarks text, p_evidence text, p_notify boolean) returns uuid[]
language plpgsql security definer set search_path=public as $$
declare t tasks;
begin
  select * into t from tasks where id=p_task for update;
  update tasks set status='completed', completed_at=p_at, completed_by=p_actor, completed_by_login=p_login,
    remarks=coalesce(p_remarks, remarks), evidence_url=coalesce(p_evidence, evidence_url), blocked=false,
    needs_review=false, version=version+1, updated_at=now() where id=p_task;
  insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, detail, at)
    values (t.dataset, t.id, t.cs_id, 'completed', p_actor, p_login,
      jsonb_build_object('remarks',p_remarks,'evidence',p_evidence,'owner',t.owner_id,
        'working_minutes', wh_between(t.activated_at, p_at), 'due_at', t.due_at, 'within_sla', p_at <= t.due_at), p_at);
  return ct_activate_ready(t.cs_id, p_at, p_notify, false);
end $$;
