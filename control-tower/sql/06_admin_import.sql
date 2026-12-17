-- Administration, sessions, import (Excel/CSV/Google Sheet rows parsed in browser, validated here)

create or replace function ct_admin_check() returns jsonb language plpgsql stable security definer set search_path=public as $$
declare u app_users;
begin
  select * into u from app_users where auth_uid=auth.uid();
  if not coalesce(u.is_sysadmin,false) or not u.approved then raise exception 'DENIED: System admin only.'; end if;
  return to_jsonb(u);
end $$;

create or replace function ct_admin_overview() returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform ct_admin_check();
  return jsonb_build_object(
    'users', (select coalesce(jsonb_agg(to_jsonb(u) order by u.requested_at desc),'[]') from app_users u),
    'settings', (select jsonb_object_agg(key, value) from app_settings),
    'holidays', (select coalesce(jsonb_agg(to_jsonb(h) order by day),'[]') from holidays h),
    'scheduler', (select coalesce(jsonb_agg(to_jsonb(r) order by r.started_at desc),'[]') from (select * from scheduler_runs order by started_at desc limit 25) r),
    'cron', (select coalesce(jsonb_agg(jsonb_build_object('job',jobname,'schedule',schedule,'active',active)),'[]') from cron.job),
    'outbox_stats', (select coalesce(jsonb_agg(jsonb_build_object('dataset',dataset,'channel',channel,'status',status,'n',n)),'[]') from
        (select dataset, channel, status, count(*) n from outbox group by 1,2,3 order by 1,2,3) q),
    'counts', (select jsonb_object_agg(ds, jsonb_build_object(
        'people',(select count(*) from people where dataset=ds),
        'centers',(select count(*) from centers where dataset=ds),
        'center_sessions',(select count(*) from center_sessions where dataset=ds),
        'activated',(select count(*) from center_sessions where dataset=ds and activated_at is not null),
        'sessions',(select count(*) from academic_sessions where dataset=ds))) from unnest(array['demo','live']) ds),
    'imports', (select coalesce(jsonb_agg(to_jsonb(b) order by created_at desc),'[]') from (select id,dataset,source,file_name,actor_login,committed,created_at,summary from import_batches order by created_at desc limit 20) b)
  );
end $$;

create or replace function ct_admin_user(p_uid uuid, p_approved boolean, p_sysadmin boolean) returns void language plpgsql security definer set search_path=public as $$
declare me jsonb := ct_admin_check();
begin
  if p_uid = auth.uid() and (not p_sysadmin or not p_approved) then raise exception 'You cannot remove your own admin access.'; end if;
  update app_users set approved=p_approved, is_sysadmin=p_sysadmin, approved_at=case when p_approved then coalesce(approved_at,now()) end, approved_by=me->>'email' where auth_uid=p_uid;
  perform ct_audit(null,'user_access','app_users',p_uid::text, jsonb_build_object('approved',p_approved,'sysadmin',p_sysadmin));
end $$;

create or replace function ct_admin_setting(p_key text, p_value jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare ch jsonb;
begin
  perform ct_admin_check();
  if p_key not in ('active_dataset','reminders','digest','work_calendar','app_url','channels') then raise exception 'Setting not editable here'; end if;
  if p_key='active_dataset' then
    if p_value#>>'{}' not in ('demo','live','test') then raise exception 'Invalid dataset'; end if;
    if p_value#>>'{}'='live' and not exists (select 1 from center_sessions where dataset='live') then
      raise exception 'Import and confirm real master data before switching the portal to Live.';
    end if;
  end if;
  if p_key='channels' then
    -- a channel can be switched live only after the integration marked it configured and verified
    ch := ct_setting('channels');
    if coalesce((p_value->'email'->>'live')::boolean,false) and not coalesce((ch->'email'->>'configured')::boolean,false) then raise exception 'Zoho Mail is not configured yet — cannot go live.'; end if;
    if coalesce((p_value->'whatsapp'->>'live')::boolean,false) and not coalesce((ch->'whatsapp'->>'configured')::boolean,false) then raise exception 'WhatsApp Business API is not configured yet — cannot go live.'; end if;
    p_value := jsonb_set(jsonb_set(ch, '{email,live}', coalesce(p_value->'email'->'live','false')), '{whatsapp,live}', coalesce(p_value->'whatsapp'->'live','false'));
  end if;
  update app_settings set value=p_value, updated_at=now(), updated_by=ct_login() where key=p_key;
  perform ct_audit(null,'setting','app_settings',p_key, p_value);
  return p_value;
end $$;

create or replace function ct_admin_holiday(p_day date, p_name text, p_remove boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  perform ct_admin_check();
  if p_remove then delete from holidays where day=p_day;
  else insert into holidays(day,name) values (p_day,p_name) on conflict (day) do update set name=excluded.name; end if;
  perform ct_audit(null,'holiday','holidays',p_day::text, jsonb_build_object('name',p_name,'removed',p_remove));
end $$;

create or replace function ct_admin_people(p_ds text) returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform ct_admin_check();
  return (select coalesce(jsonb_agg(to_jsonb(p) order by role, id),'[]') from people p where dataset=p_ds);
end $$;

create or replace function ct_admin_person(p_ds text, p jsonb) returns void language plpgsql security definer set search_path=public as $$
begin
  perform ct_admin_check();
  insert into people(id, dataset, full_name, department, role, role_title, email, whatsapp, manager_id, active, can_escalate, can_view_all, can_admin_master, login_email)
  values (p->>'id', p_ds, p->>'full_name', p->>'department', p->>'role', p->>'role_title', nullif(p->>'email',''), nullif(p->>'whatsapp',''), nullif(p->>'manager_id',''),
    coalesce((p->>'active')::boolean,true), coalesce((p->>'can_escalate')::boolean,false), coalesce((p->>'can_view_all')::boolean,false),
    coalesce((p->>'can_admin_master')::boolean,false), lower(nullif(p->>'login_email','')))
  on conflict (dataset,id) do update set full_name=excluded.full_name, department=excluded.department, role=excluded.role, role_title=excluded.role_title,
    email=excluded.email, whatsapp=excluded.whatsapp, manager_id=excluded.manager_id, active=excluded.active, can_escalate=excluded.can_escalate,
    can_view_all=excluded.can_view_all, can_admin_master=excluded.can_admin_master, login_email=excluded.login_email, updated_at=now();
  perform ct_audit(p_ds,'person_upsert','people',p->>'id', p);
end $$;

create or replace function ct_admin_outbox(p_ds text, p_kind text default null, p_status text default null) returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform ct_admin_check();
  return (select coalesce(jsonb_agg(to_jsonb(o) order by o.created_at desc),'[]') from (
    select id, kind, channel, recipient_id, recipient_addr, subject, left(body,600) body, status, is_test, provider_message_id, attempts, last_error, created_at, sent_at
    from outbox where dataset=p_ds and channel<>'inapp' and (p_kind is null or kind=p_kind) and (p_status is null or status=p_status)
    order by created_at desc limit 300) o);
end $$;

create or replace function ct_admin_audit(p_ds text) returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform ct_admin_check();
  return (select coalesce(jsonb_agg(x order by (x->>'at') desc),'[]') from (
    select jsonb_build_object('at',at,'who',actor_login,'action',action,'entity',entity,'id',entity_id,'detail',detail) x from audit_log where dataset is null or dataset=p_ds
    union all
    select jsonb_build_object('at',e.at,'who',coalesce(e.actor_login,e.actor_id,'system'),'action',e.event,'entity',c.name,'id',t.stage,'detail',e.detail)
      from task_events e left join tasks t on t.id=e.task_id left join center_sessions cs on cs.id=e.cs_id left join centers c on c.id=cs.center_id
      where e.dataset=p_ds and e.event not in ('activated') order by 1 desc limit 400) q);
end $$;

create or replace function ct_admin_run_now(p_job text) returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform ct_admin_check();
  if p_job='digest' then return ct_run_digest(true); end if;
  return ct_tick();
end $$;

-- ---------- Sessions ----------
create or replace function ct_session_create(p_ds text, p_name text, p_clone_from uuid, p_preview boolean, p_set_default boolean default true)
returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); sid uuid; n int;
begin
  perform ct_require(ctx, (ctx->>'sysadmin')::boolean or (ctx->>'admin_master')::boolean, 'Admin only.');
  if exists (select 1 from academic_sessions where dataset=p_ds and name=p_name) then raise exception 'Session % already exists', p_name; end if;
  select count(*) into n from center_sessions cs join centers c on c.id=cs.center_id where cs.session_id=p_clone_from and c.active;
  if p_preview then return jsonb_build_object('preview',true,'centers_to_clone',coalesce(n,0)); end if;
  insert into academic_sessions(dataset,name,status,is_default) values (p_ds,p_name,'active',false) returning id into sid;
  if p_set_default then update academic_sessions set is_default = (id=sid) where dataset=p_ds; end if;
  if p_clone_from is not null then
    insert into center_sessions(dataset, center_id, session_id, tag, ctype, ops_poc_id, csm_id, roy_owner_id, kits_owner_id, sets_owner_id)
    select cs.dataset, cs.center_id, sid, 'Old', c.ctype, cs.ops_poc_id, cs.csm_id, cs.roy_owner_id, cs.kits_owner_id, cs.sets_owner_id
    from center_sessions cs join centers c on c.id=cs.center_id where cs.session_id=p_clone_from and c.active;
  end if;
  perform ct_audit(p_ds,'session_create','academic_sessions',sid::text, jsonb_build_object('name',p_name,'cloned_from',p_clone_from,'centers',n));
  return jsonb_build_object('ok',true,'session_id',sid,'cloned',coalesce(n,0));
end $$;

create or replace function ct_session_close(p_ds text, p_session uuid) returns void language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds);
begin
  perform ct_require(ctx, (ctx->>'sysadmin')::boolean, 'System admin only.');
  update academic_sessions set status='closed', closed_at=now(), is_default=false where id=p_session and dataset=p_ds;
  perform ct_audit(p_ds,'session_close','academic_sessions',p_session::text, null);
end $$;

create or replace function ct_set_tag(p_ds text, p_cs uuid, p_tag text) returns void language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds);
begin
  perform ct_require(ctx, (ctx->>'admin_master')::boolean, 'Ops admin only.');
  perform ct_session_open(p_cs);
  update center_sessions set tag=p_tag, updated_at=now() where id=p_cs and dataset=p_ds;
  perform ct_audit(p_ds,'set_tag','center_sessions',p_cs::text, jsonb_build_object('tag',p_tag));
end $$;

-- Activate workflows (sends initial assignment alerts; live sends stay in Test hold until channels are live)
create or replace function ct_activate(p_ds text, p_session uuid, p_cs uuid[]) returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); r record; res jsonb := '[]'; x jsonb;
begin
  perform ct_require(ctx, (ctx->>'admin_master')::boolean, 'Ops admin / system admin only.');
  for r in select cs.id, c.code, c.name from center_sessions cs join centers c on c.id=cs.center_id
           join academic_sessions s on s.id=cs.session_id
           where cs.dataset=p_ds and cs.session_id=p_session and cs.activated_at is null and s.status='active' and c.active
             and (p_cs is null or cs.id = any(p_cs)) loop
    x := ct_start_workflow(r.id, now(), true);
    res := res || (x || jsonb_build_object('code',r.code,'name',r.name));
  end loop;
  perform ct_audit(p_ds,'activate','center_sessions',p_session::text, jsonb_build_object('results',jsonb_array_length(res)));
  return res;
end $$;

-- ---------- Import ----------
create or replace function ct_map_role(p_dept text, p_role text) returns text language plpgsql immutable as $$
declare d text := lower(coalesce(p_dept,'')); r text := lower(coalesce(p_role,''));
begin
  if r ~ 'admin' and r ~ 'system' then return 'sysadmin'; end if;
  if r ~ 'csm' and r ~ '(manager|head|lead)' then return 'csm_manager'; end if;
  if r ~ 'csm' or d ~ '(marketing|sales)' then return 'csm'; end if;
  if d ~ 'financ' or r ~ 'financ' then return 'finance'; end if;
  if r ~ 'poc' or r ~ 'spoc' then return 'ops_poc'; end if;
  if d ~ 'operat' and r ~ '(manager|head|lead)' then return 'ops_manager'; end if;
  if d ~ 'manage' or r ~ '(vp|vice president|director|ceo|chairman|founder)' then return 'management'; end if;
  if d ~ 'operat' then return 'ops_poc'; end if;
  return 'other';
end $$;

create or replace function ct_norm_type(p text, p_name text) returns text language plpgsql immutable as $$
declare v text := lower(btrim(coalesce(p,'')));
begin
  if v in ('sip') then return 'SIP'; end if;
  if v in ('study center','study centre','sc','franchise','franchisee','center','centre') then return 'Study Center'; end if;
  if v = '' and p_name ~* '\(sip\)' then return 'SIP?'; end if;
  if v = '' and p_name ~* '\(franchisee?\)' then return 'Study Center?'; end if;
  return null;
end $$;

create or replace function ct_clean_name(p text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(coalesce(p,''), '\s*\((franchisee?|sip)\)', '', 'gi'), '\s+', ' ', 'g'))
$$;

-- Validate (dry run). payload: {default_session, people:[...], centers:[...]}
create or replace function ct_import_validate(p_ds text, payload jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); p jsonb; c jsonb; errs text[]; warns text[]; out_p jsonb := '[]'; out_c jsonb := '[]';
  ids text[] := '{}'; dir jsonb := '{}'; ex people; act text; ctype text; tag text; sess text; nm text; key text; keys text[] := '{}'; dupkeys text[];
  ecs record; v_role text; wa text; changes text[]; fld text; owner_kind text; owner_id text; rk text;
begin
  perform ct_require(ctx, (ctx->>'sysadmin')::boolean, 'Only the system admin can import master data.');
  if p_ds not in ('live','test') then raise exception 'Imports go into the Live dataset (or the Test sandbox), never into Demo.'; end if;
  -- directory from file + existing
  select coalesce(jsonb_object_agg(id, role),'{}') into dir from people where dataset=p_ds;
  for p in select * from jsonb_array_elements(coalesce(payload->'people','[]')) loop
    if coalesce(p->>'id','')<>'' then dir := dir || jsonb_build_object(p->>'id', ct_map_role(p->>'department', p->>'role_title')); end if;
  end loop;
  for p in select * from jsonb_array_elements(coalesce(payload->'people','[]')) loop
    errs := '{}'; warns := '{}'; changes := '{}';
    if coalesce(btrim(p->>'id'),'')='' then errs := array_append(errs, ('Missing Stakeholder ID')::text); end if;
    if coalesce(btrim(p->>'full_name'),'')='' then errs := array_append(errs, ('Missing name')::text); end if;
    if p->>'id' = any(ids) then errs := array_append(errs, ('Duplicate Stakeholder ID in file')::text); end if;
    ids := ids || (p->>'id');
    v_role := ct_map_role(p->>'department', p->>'role_title');
    if v_role='other' then warns := array_append(warns, ('Role not recognised — set it in Admin › People after import')::text); end if;
    if coalesce(p->>'email','')<>'' and (p->>'email') !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then warns := array_append(warns, ('Invalid email — will not be used')::text); end if;
    if coalesce(p->>'email','')='' then warns := array_append(warns, ('No Zoho email')::text); end if;
    wa := regexp_replace(coalesce(p->>'whatsapp',''), '[\s\-()]', '', 'g');
    if wa<>'' and wa !~ '^\+[1-9][0-9]{9,14}$' then warns := array_append(warns, ('WhatsApp number not in +country format — will not be used')::text); end if;
    if wa='' then warns := array_append(warns, ('No WhatsApp number')::text); end if;
    if coalesce(p->>'manager_id','')<>'' and not dir ? (p->>'manager_id') then warns := array_append(warns, (('Reports-to ID '||(p->>'manager_id')||' not found'))::text); end if;
    select * into ex from people where dataset=p_ds and id=p->>'id';
    if ex.id is null then act := 'insert';
    else
      if ex.full_name is distinct from p->>'full_name' then changes := array_append(changes, ('name')::text); end if;
      if ex.email is distinct from nullif(p->>'email','') then changes := array_append(changes, ('email')::text); end if;
      if ex.whatsapp is distinct from nullif(wa,'') then changes := array_append(changes, ('whatsapp')::text); end if;
      if ex.role is distinct from v_role then changes := array_append(changes, ('role')::text); end if;
      if ex.manager_id is distinct from nullif(p->>'manager_id','') then changes := array_append(changes, ('reports-to')::text); end if;
      act := case when array_length(changes,1)>0 then 'update' else 'unchanged' end;
    end if;
    out_p := out_p || jsonb_build_object('row',p->'row','id',p->>'id','name',p->>'full_name','role',v_role,'action',case when array_length(errs,1)>0 then 'error' else act end,
      'errors',to_jsonb(errs),'warnings',to_jsonb(warns),'changes',to_jsonb(changes));
  end loop;

  -- duplicate code+session within file
  select array_agg(k) into dupkeys from (
    select lower(btrim(x->>'code'))||'|'||coalesce(nullif(btrim(x->>'session'),''), payload->>'default_session') k
    from jsonb_array_elements(coalesce(payload->'centers','[]')) x where coalesce(btrim(x->>'code'),'')<>'' group by 1 having count(*)>1) q;

  for c in select * from jsonb_array_elements(coalesce(payload->'centers','[]')) loop
    errs := '{}'; warns := '{}'; changes := '{}';
    sess := coalesce(nullif(btrim(c->>'session'),''), payload->>'default_session');
    nm := ct_clean_name(c->>'name');
    if coalesce(btrim(c->>'code'),'')='' then errs := array_append(errs, ('Missing Study Center Code (assign an ID before activation)')::text); end if;
    if nm='' then errs := array_append(errs, ('Missing Study Center Name')::text); end if;
    if nm <> btrim(coalesce(c->>'name','')) and nm<>'' then warns := array_append(warns, (('Display name cleaned to "'||nm||'"'))::text); end if;
    ctype := ct_norm_type(c->>'ctype', c->>'name');
    if ctype is null then errs := array_append(errs, (('Invalid or missing type "'||coalesce(c->>'ctype','')||'" (use Study Center or SIP)'))::text);
    elsif right(ctype,1)='?' then ctype := left(ctype, length(ctype)-1); warns := array_append(warns, (('Type blank — inferred '||ctype||' from name)::text); please confirm');
    end if;
    if lower(coalesce(c->>'ctype','')) ~ 'franchis' then warns := array_append(warns, ('Type "Franchise" mapped to Study Center')::text); end if;
    tag := initcap(btrim(coalesce(c->>'tag','')));
    if tag not in ('New','Old') then errs := array_append(errs, ('New / Old must be New or Old')::text); end if;
    if coalesce(sess,'')='' then errs := array_append(errs, ('Missing Academic Session')::text); end if;
    if dupkeys is not null and (lower(btrim(c->>'code'))||'|'||coalesce(sess,'')) = any(dupkeys) then errs := array_append(errs, ('Duplicate code + session in file')::text); end if;
    foreach fld in array array['ops','csm','roy','kits','sets'] loop
      owner_id := nullif(btrim(c->>fld),'');
      owner_kind := case fld when 'ops' then 'ops' when 'csm' then 'csm' else 'finance' end;
      if owner_id is not null then
        if not dir ? owner_id then errs := array_append(errs, ((upper(fld)||' ID '||owner_id||' not in Stakeholder Directory'))::text);
        else
          rk := dir->>owner_id;
          if (owner_kind='ops' and rk not in ('ops_poc','ops_manager')) or (owner_kind='csm' and rk not in ('csm','csm_manager')) or (owner_kind='finance' and rk<>'finance') then
            warns := array_append(warns, ((upper(fld)||' ID '||owner_id||' is not a '||owner_kind||' role'))::text);
          end if;
        end if;
      end if;
    end loop;
    if ctype='Study Center' and coalesce(c->>'csm','')='' then warns := array_append(warns, ('No CSM mapped — activation blocked until mapped')::text); end if;
    if ctype='SIP' and coalesce(c->>'csm','')<>'' then warns := array_append(warns, ('CSM ignored for SIP (Fees Finalization is N/A)')::text); end if;
    if coalesce(c->>'ops','')='' then warns := array_append(warns, ('No Operations POC — activation blocked')::text); end if;
    if coalesce(c->>'roy','')='' or coalesce(c->>'kits','')='' or coalesce(c->>'sets','')='' then warns := array_append(warns, ('Finance owner missing for a stage — activation blocked')::text); end if;
    -- existing
    select cs.*, ce.name cname, ce.ctype cctype into ecs from center_sessions cs join centers ce on ce.id=cs.center_id
      join academic_sessions s on s.id=cs.session_id where ce.dataset=p_ds and ce.code=btrim(c->>'code') and s.name=sess;
    if ecs.id is null then
      act := case when exists (select 1 from centers where dataset=p_ds and code=btrim(c->>'code')) then 'insert_session' else 'insert' end;
    else
      if ecs.cname is distinct from nm then changes := array_append(changes, ('name')::text); end if;
      if ecs.ctype is distinct from ctype then changes := array_append(changes, ('type')::text); end if;
      if ecs.tag is distinct from tag then changes := array_append(changes, ('tag')::text); end if;
      if ecs.ops_poc_id is distinct from nullif(c->>'ops','') or ecs.csm_id is distinct from nullif(c->>'csm','')
         or ecs.roy_owner_id is distinct from nullif(c->>'roy','') or ecs.kits_owner_id is distinct from nullif(c->>'kits','')
         or ecs.sets_owner_id is distinct from nullif(c->>'sets','') then
        changes := array_append(changes, ('owners')::text);
        if ecs.activated_at is not null then errs := array_append(errs, ('Conflict: workflow already active — change owners with Reassign, not import')::text); end if;
      end if;
      if ecs.activated_at is not null and ecs.ctype is distinct from ctype then errs := array_append(errs, ('Conflict: type cannot change after activation')::text); end if;
      act := case when array_length(changes,1)>0 then 'update' else 'unchanged' end;
    end if;
    out_c := out_c || jsonb_build_object('row',c->'row','code',btrim(coalesce(c->>'code','')),'name',nm,'ctype',ctype,'tag',tag,'session',sess,
      'action',case when array_length(errs,1)>0 then 'error' else act end,'errors',to_jsonb(errs),'warnings',to_jsonb(warns),'changes',to_jsonb(changes));
  end loop;
  return jsonb_build_object('people',out_p,'centers',out_c,
    'summary', jsonb_build_object(
      'people_total', jsonb_array_length(out_p), 'people_errors', (select count(*) from jsonb_array_elements(out_p) x where x->>'action'='error'),
      'centers_total', jsonb_array_length(out_c), 'centers_errors', (select count(*) from jsonb_array_elements(out_c) x where x->>'action'='error'),
      'centers_new', (select count(*) from jsonb_array_elements(out_c) x where x->>'action' in ('insert','insert_session')),
      'centers_update', (select count(*) from jsonb_array_elements(out_c) x where x->>'action'='update'),
      'centers_unchanged', (select count(*) from jsonb_array_elements(out_c) x where x->>'action'='unchanged')));
end $$;

-- Commit only confirmed, error-free rows. Never activates workflows or sends notifications.
create or replace function ct_import_commit(p_ds text, payload jsonb, p_source text, p_file text) returns jsonb language plpgsql security definer set search_path=public as $$
declare v jsonb := ct_import_validate(p_ds, payload); p jsonb; c jsonb; vr jsonb; sid uuid; cid uuid; np int := 0; nc int := 0; skipped int := 0;
  sess text; nm text; ctype text; wa text; bid bigint; sel jsonb := payload->'selected_rows';
begin
  for p in select * from jsonb_array_elements(coalesce(payload->'people','[]')) loop
    select x into vr from jsonb_array_elements(v->'people') x where x->>'id' = p->>'id' limit 1;
    if vr->>'action' in ('error','unchanged') then if vr->>'action'='error' then skipped := skipped+1; end if; continue; end if;
    wa := regexp_replace(coalesce(p->>'whatsapp',''), '[\s\-()]', '', 'g');
    insert into people(id, dataset, full_name, department, role, role_title, email, whatsapp, manager_id, active, login_email)
    values (p->>'id', p_ds, btrim(p->>'full_name'), p->>'department', ct_map_role(p->>'department', p->>'role_title'), p->>'role_title',
      case when (p->>'email') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then lower(p->>'email') end,
      case when wa ~ '^\+[1-9][0-9]{9,14}$' then wa end, nullif(p->>'manager_id',''),
      coalesce(lower(p->>'active') not in ('no','n','false','0'), true),
      case when (p->>'email') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then lower(p->>'email') end)
    on conflict (dataset,id) do update set full_name=excluded.full_name, department=excluded.department, role=excluded.role, role_title=excluded.role_title,
      email=excluded.email, whatsapp=excluded.whatsapp, manager_id=excluded.manager_id, active=excluded.active,
      login_email=coalesce(people.login_email, excluded.login_email), updated_at=now();
    np := np+1;
  end loop;
  for c in select * from jsonb_array_elements(coalesce(payload->'centers','[]')) loop
    if sel is not null and jsonb_typeof(sel)='array' and not (sel @> jsonb_build_array(c->'row')) then continue; end if;
    select x into vr from jsonb_array_elements(v->'centers') x where x->'row' = c->'row' limit 1;
    if vr->>'action'='error' then skipped := skipped+1; continue; end if;
    if vr->>'action'='unchanged' then continue; end if;
    sess := vr->>'session'; nm := vr->>'name'; ctype := vr->>'ctype';
    select id into sid from academic_sessions where dataset=p_ds and name=sess;
    if sid is null then
      insert into academic_sessions(dataset,name,status,is_default) values (p_ds, sess, 'active', not exists(select 1 from academic_sessions where dataset=p_ds)) returning id into sid;
    end if;
    insert into centers(dataset, code, name, ctype, city, state, active, remarks)
    values (p_ds, vr->>'code', nm, ctype, nullif(c->>'city',''), nullif(c->>'state',''), coalesce(lower(c->>'active') not in ('no','n','false','0'), true), nullif(c->>'remarks',''))
    on conflict (dataset, code) do update set name=excluded.name, ctype=excluded.ctype, city=coalesce(excluded.city, centers.city),
      state=coalesce(excluded.state, centers.state), active=excluded.active, remarks=coalesce(excluded.remarks, centers.remarks), updated_at=now()
    returning id into cid;
    insert into center_sessions(dataset, center_id, session_id, tag, ctype, ops_poc_id, csm_id, roy_owner_id, kits_owner_id, sets_owner_id)
    values (p_ds, cid, sid, vr->>'tag', ctype, nullif(c->>'ops',''), case when ctype='SIP' then null else nullif(c->>'csm','') end,
      nullif(c->>'roy',''), nullif(c->>'kits',''), nullif(c->>'sets',''))
    on conflict (center_id, session_id) do update set tag=excluded.tag,
      ctype=case when center_sessions.activated_at is null then excluded.ctype else center_sessions.ctype end,
      ops_poc_id=case when center_sessions.activated_at is null then excluded.ops_poc_id else center_sessions.ops_poc_id end,
      csm_id=case when center_sessions.activated_at is null then excluded.csm_id else center_sessions.csm_id end,
      roy_owner_id=case when center_sessions.activated_at is null then excluded.roy_owner_id else center_sessions.roy_owner_id end,
      kits_owner_id=case when center_sessions.activated_at is null then excluded.kits_owner_id else center_sessions.kits_owner_id end,
      sets_owner_id=case when center_sessions.activated_at is null then excluded.sets_owner_id else center_sessions.sets_owner_id end,
      updated_at=now();
    nc := nc+1;
  end loop;
  insert into import_batches(dataset, source, file_name, actor_login, summary, committed)
    values (p_ds, p_source, p_file, ct_login(), jsonb_build_object('people_written',np,'centers_written',nc,'skipped_errors',skipped) || (v->'summary'), true) returning id into bid;
  perform ct_audit(p_ds,'import_commit','import_batches',bid::text, jsonb_build_object('people',np,'centers',nc,'skipped',skipped,'file',p_file));
  if nc > 0 and p_ds='live' then update app_settings set value='"Real master data imported — review owners, then activate workflows"' where key='master_data_status'; end if;
  return jsonb_build_object('ok',true,'batch',bid,'people_written',np,'centers_written',nc,'skipped_errors',skipped);
end $$;
