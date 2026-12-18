-- 16 · Upcoming centers (portal only until activated), start with unmapped owners, assign a person from any cell

alter table centers add column if not exists upcoming boolean not null default false;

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

create or replace function ct_sheet_push(p_secret text, p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare x jsonb; nc int := 0; np int := 0; skipped int := 0; seen_c text[] := '{}'; seen_p text[] := '{}'; k text; removed_c int := 0; removed_p int := 0;
begin
  perform ct_sync_auth(p_secret);
  for x in select * from jsonb_array_elements(coalesce(p->'people','[]')) loop
    k := ct_person_key(coalesce(nullif(x->'fields'->>'Zoho Email',''), x->'fields'->>'Stakeholder ID'), x->'fields'->>'Full Name');
    if exists (select 1 from sheet_changes c where c.entity='person' and c.applied_at is null and c.row_key=k) then skipped := skipped+1; seen_p := seen_p||k; continue; end if;
    k := ct_person_upsert(x, true);
    if k is not null then seen_p := seen_p||k; np := np+1; end if;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(p->'centers','[]')) loop
    if coalesce(x->>'row_key','') = '' then continue; end if;
    seen_c := seen_c || (x->>'row_key');
    if exists (select 1 from sheet_changes c where c.entity='center' and c.applied_at is null and c.row_key=x->>'row_key') then skipped := skipped+1; continue; end if;
    perform ct_center_upsert(x, true); nc := nc+1;
    update centers set upcoming=false where dataset='live' and row_key=x->>'row_key' and upcoming;
  end loop;
  if coalesce((p->>'full')::boolean,false) then
    update centers set active=false, removed_at=now(), updated_at=now()
      where dataset='live' and removed_at is null and not upcoming and not (row_key = any(seen_c)) and row_key not like 'imp:%'
        and not exists (select 1 from sheet_changes c where c.entity='center' and c.applied_at is null and c.row_key=centers.row_key);
    get diagnostics removed_c = row_count;
    if jsonb_array_length(coalesce(p->'people','[]')) > 0 then
      update people set active=false, removed_at=now(), updated_at=now()
        where dataset='live' and removed_at is null and not (id = any(seen_p))
          and not exists (select 1 from sheet_changes c where c.entity='person' and c.applied_at is null and c.row_key=people.id);
      get diagnostics removed_p = row_count;
    end if;
  end if;
  update app_settings set value = coalesce(value,'{}'::jsonb) || jsonb_build_object('last_push_at', now(), 'centers', jsonb_array_length(coalesce(p->'centers','[]')),
     'people', jsonb_array_length(coalesce(p->'people','[]')), 'reason', p->>'reason'), updated_at=now() where key='sheet_sync';
  if nc > 0 or np > 0 then
    update app_settings set value='"Live — synced with the Study Center Master sheet"' where key='master_data_status';
  end if;
  return jsonb_build_object('ok',true,'centers_written',nc,'people_written',np,'held_for_portal_edit',skipped,'centers_removed',removed_c,'people_removed',removed_p);
end $$;

create or replace function ct_master_data() returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx('live'); sess uuid; all_ boolean;
begin
  all_ := (ctx->>'view_all')::boolean or ct_is_editor();
  select id into sess from academic_sessions where dataset='live' and status='active' order by is_default desc, created_at desc limit 1;
  return jsonb_build_object(
    'can_edit', ct_is_editor(),
    'sysadmin', exists(select 1 from app_users u where u.auth_uid=auth.uid() and u.approved and u.is_sysadmin),
    'sheet_url', ct_setting('master_sheet_url'), 'poke_url', ct_setting('sheet_poke_url'),
    'sync', ct_setting('sheet_sync'),
    'pending', (select count(*) from sheet_changes where applied_at is null),
    'recent_changes', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'entity',entity,'op',op,'row_key',row_key,'fields',fields,'by',actor_name,'at',created_at,'applied_at',applied_at,'result',result) order by id desc),'[]')
        from (select * from sheet_changes order by id desc limit 40) z),
    'centers', (select coalesce(jsonb_agg(jsonb_build_object('row_key',c.row_key,'id',c.id,'code',c.code,'name',c.name,'ctype',c.ctype,'new_old',c.new_old,
        'session',c.session_label,'city',c.city,'state',c.state,'active',c.active,'removed',c.removed_at is not null,'remarks',c.remarks,'info',c.info,
        'sheet_row',c.sheet_row,'updated_at',c.updated_at,'upcoming',c.upcoming,
        'cs_id',cs.id,'ops',cs.ops_poc_id,'csm',cs.csm_id,'roy',cs.roy_owner_id,'kits',cs.kits_owner_id,'sets',cs.sets_owner_id,
        'wf',cs.workflow_status,'activated_at',cs.activated_at,
        'pending', exists(select 1 from sheet_changes s where s.entity='center' and s.applied_at is null and s.row_key=c.row_key)) order by c.sheet_row nulls last, c.name),'[]')
      from centers c left join center_sessions cs on cs.center_id=c.id and cs.session_id=sess
      where c.dataset='live' and (all_ or cs.ops_poc_id = ctx->>'pid' or cs.csm_id = ctx->>'pid')),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'dept',p.department,'role',p.role,'title',p.sheet_role,'email',p.email,
        'whatsapp',case when all_ or p.id = ctx->>'pid' then p.whatsapp end,'manager',p.manager_id,'active',p.active,'removed',p.removed_at is not null,
        'escalate',p.can_escalate,'view_all',p.can_view_all,'admin_master',p.can_admin_master,'editor',ct_is_master_editor(p.email),
        'has_login', exists(select 1 from app_users u where lower(u.email)=lower(p.email) and u.approved),
        'pending', exists(select 1 from sheet_changes s where s.entity='person' and s.applied_at is null and s.row_key=p.id)) order by p.department, p.full_name),'[]')
      from people p where p.dataset='live'));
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


-- assign (or change) the person for one role on a center; written to the Master Sheet like any portal edit
create or replace function ct_assign_owner(p_cs uuid, p_kind text, p_person text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare cs center_sessions; rk text; hdr text; ids uuid[]; r jsonb;
begin
  if not ct_is_editor() then raise exception 'DENIED: Only Ravindra and Tejendra Sir can assign people.'; end if;
  select * into cs from center_sessions where id=p_cs; if cs.id is null then raise exception 'Center not found'; end if;
  select row_key into rk from centers where id=cs.center_id;
  hdr := case p_kind when 'ops' then 'Operations POC ID' when 'csm' then 'CSM ID' when 'roy' then 'Royalty Owner ID'
                     when 'kits' then 'Kits Settlement Owner ID' when 'sets' then 'Set Settlement Owner ID' end;
  if hdr is null then raise exception 'Unknown role'; end if;
  if coalesce(p_person,'') <> '' and not exists (select 1 from people where dataset='live' and id=lower(p_person) and active) then raise exception 'Person not found in the Stakeholder Directory'; end if;
  if exists (select 1 from centers where id=cs.center_id and upcoming) then
    perform ct_center_upsert(jsonb_build_object('row_key',rk,'fields',jsonb_build_object(hdr, coalesce(lower(p_person),''))), false);
  else
    r := ct_master_save_center(rk, jsonb_build_object(hdr, coalesce(lower(p_person),'')));
  end if;
  -- tell the new owner about steps that are already open for them
  select array_agg(t.id) into ids from tasks t where t.cs_id=p_cs and t.status='active' and t.owner_id = lower(p_person)
    and (case t.stage when 'FEES' then 'csm' when 'ROY' then 'roy' when 'KITS' then 'kits' when 'SETS' then 'sets' else 'ops' end) = p_kind;
  if ids is not null then perform ct_notify_activation('live', ids, true); end if;
  return jsonb_build_object('ok',true);
end $$;
grant execute on function ct_assign_owner(uuid,text,text) to authenticated;

-- activate an upcoming center: it becomes a live center and a new row is added to the Master Sheet
create or replace function ct_activate_upcoming(p_row_key text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx('live'); c centers; cs center_sessions; f jsonb;
begin
  if not ct_is_editor() then raise exception 'DENIED: Only Ravindra and Tejendra Sir can activate a center.'; end if;
  select * into c from centers where dataset='live' and row_key=p_row_key; if c.id is null then raise exception 'Center not found'; end if;
  select * into cs from center_sessions where center_id=c.id order by created_at desc limit 1;
  f := jsonb_strip_nulls(jsonb_build_object('Study Center Code',nullif(c.code,''),'Study Center Name',c.name,'Study Center Type',c.ctype,'New / Old',coalesce(c.new_old,'New'),
    'Academic Session',coalesce(c.session_label,'2027-28'),'Operations POC ID',cs.ops_poc_id,'CSM ID',cs.csm_id,'Royalty Owner ID',cs.roy_owner_id,
    'Kits Settlement Owner ID',cs.kits_owner_id,'Set Settlement Owner ID',cs.sets_owner_id,'City',c.city,'State',c.state,'Active (Yes/No)','Yes','Remarks',c.remarks));
  update centers set upcoming=false, active=true, removed_at=null, updated_at=now() where id=c.id;
  insert into sheet_changes(entity, op, row_key, fields, actor_login, actor_name) values ('center','upsert',p_row_key,f,ctx->>'login',ctx->>'name');
  perform ct_audit('live','center_activate_upcoming','centers',p_row_key,f);
  return jsonb_build_object('ok',true);
end $$;
grant execute on function ct_activate_upcoming(text) to authenticated;

