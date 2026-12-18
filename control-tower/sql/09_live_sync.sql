-- 09 · Live master-sheet link (P11 v2)
-- The "Study Center Master" Google Sheet is the source of truth for centers and people.
--  * Sheet -> portal: the sheet's Apps Script pushes a full snapshot (ct_sheet_push) after every edit and every 10 minutes.
--  * Portal -> sheet: editors change data in the portal; each change is queued in sheet_changes and the sheet's
--    script pulls (ct_sheet_pull), writes it into the sheet and acknowledges (ct_sheet_ack).
-- The sheet script authenticates with a shared secret; only its SHA-256 is stored here.
create extension if not exists pgcrypto;

-- ---------- schema ----------
alter table centers drop constraint if exists centers_dataset_code_key;
alter table centers add column if not exists row_key text;
alter table centers add column if not exists info jsonb not null default '{}'::jsonb;
alter table centers add column if not exists new_old text;
alter table centers add column if not exists session_label text;
alter table centers add column if not exists removed_at timestamptz;
alter table centers add column if not exists src_hash text;
alter table centers add column if not exists sheet_row int;
update centers set row_key = 'imp:'||code where row_key is null;
create unique index if not exists centers_rowkey on centers(dataset, row_key);
alter table people add column if not exists removed_at timestamptz;
alter table people add column if not exists src_hash text;
alter table people add column if not exists sheet_role text;

create table if not exists sheet_changes (
  id bigserial primary key,
  entity text not null check (entity in ('center','person')),
  op text not null check (op in ('upsert','deactivate','activate')),
  row_key text not null,
  fields jsonb not null default '{}'::jsonb,   -- sheet header -> new value
  actor_login text, actor_name text,
  created_at timestamptz default now(),
  applied_at timestamptz,
  result text
);
alter table sheet_changes enable row level security;
create index if not exists sheet_changes_open on sheet_changes(applied_at) where applied_at is null;

insert into app_settings(key,value) values
 ('sheet_sync','{}'),
 ('master_editors','[]'),
 ('people_flags','{}'),
 ('sheet_poke_url','null'),
 ('master_sheet_url','"https://docs.google.com/spreadsheets/d/1BRK4Y6UBbnGQLlgwPSsheIp3pROA-V5UbpMvWjvfQLg/edit"')
on conflict (key) do nothing;

-- ---------- remove demo + test data (approved by Ravindra 18 Dec 2026) ----------
delete from outbox where dataset in ('demo','test');
delete from escalations where dataset in ('demo','test');
delete from task_events where dataset in ('demo','test');
delete from tasks where dataset in ('demo','test');
delete from center_sessions where dataset in ('demo','test');
delete from centers where dataset in ('demo','test');
delete from academic_sessions where dataset in ('demo','test');
delete from people where dataset in ('demo','test');
delete from import_batches where dataset in ('demo','test');
delete from audit_log where dataset in ('demo','test');
update app_users set demo_person_id = null;
update app_settings set value='"live"' where key='active_dataset';
drop function if exists ct_demo_reset();
drop function if exists ct_seed_demo();

-- digest: live only
create or replace function ct_run_digest(p_force boolean default false) returns jsonb language plpgsql security definer set search_path=public as $$
declare cfg jsonb := ct_setting('digest'); ist timestamp := now() at time zone 'Asia/Kolkata'; today date := ist::date;
  sess uuid; d jsonb; rc text; n int := 0; rcpts text[];
begin
  if not p_force then
    if ist::time < coalesce(cfg->>'time','11:00')::time then return jsonb_build_object('skipped','before digest time'); end if;
    if extract(dow from today)=0 and not coalesce((cfg->>'include_sunday')::boolean,true) then return jsonb_build_object('skipped','sunday off'); end if;
  end if;
  select id into sess from academic_sessions where dataset='live' and status='active' order by is_default desc, created_at desc limit 1;
  if sess is null then return jsonb_build_object('skipped','no session'); end if;
  select array_agg(x) into rcpts from jsonb_array_elements_text(coalesce(cfg->'recipients','[]')) x;
  if rcpts is null then return jsonb_build_object('skipped','no recipients'); end if;
  d := ct_digest_text('live', sess);
  foreach rc in array rcpts loop
    n := n + ct_enqueue('live', 'digest', 'digest:'||today||':'||rc, rc, d->>'subject', d->>'email', d->>'wa', null);
  end loop;
  return jsonb_build_object('enqueued', n, 'date', today);
end $$;

-- ---------- helpers ----------
create or replace function ct_sync_auth(p_secret text) returns void language plpgsql security definer set search_path=public as $$
begin
  if p_secret is null or length(p_secret) < 32
     or encode(extensions.digest(p_secret,'sha256'),'hex') is distinct from (ct_setting('sync_secret_sha')#>>'{}') then
    raise exception 'DENIED: bad sync key';
  end if;
end $$;

create or replace function ct_norm_session(p text) returns text language sql immutable as $$
  select case
    when btrim(coalesce(p,'')) ~ '^\d{4}\s*-\s*\d{4}$' then substr(btrim(p),1,4)||'-'||right(btrim(p),2)
    when btrim(coalesce(p,'')) ~ '^\d{4}\s*-\s*\d{2}$' then regexp_replace(btrim(p),'\s','','g')
    else null end
$$;

-- Directory "Department + Role" -> portal role
create or replace function ct_role_from_sheet(p_dept text, p_role text, p_reports int) returns text language plpgsql immutable as $$
declare d text := lower(coalesce(p_dept,'')); r text := lower(coalesce(p_role,''));
begin
  if r ~ 'system admin' then return 'sysadmin'; end if;
  if r = 'csm' then return 'csm'; end if;
  if r ~ 'finance' or d ~ 'financ' then return 'finance'; end if;
  if r ~ 'operations poc' or r ~ 'poc' then return 'ops_poc'; end if;
  if r ~ 'ops lead' then return 'ops_manager'; end if;
  if r ~ 'management' and d ~ '(marketing|sales)' then return 'csm_manager'; end if;
  if r ~ 'management' then return 'management'; end if;
  if r ~ 'study center admin' then return 'other'; end if;
  return ct_map_role(p_dept, p_role);
end $$;

create or replace function ct_person_key(p_email text, p_name text) returns text language sql immutable as $$
  select case when coalesce(btrim(p_email),'') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then lower(btrim(p_email))
              else 'name:'||lower(regexp_replace(btrim(coalesce(p_name,'')),'\s+',' ','g')) end
$$;

create or replace function ct_is_editor() returns boolean language sql stable security definer set search_path=public as $$
  select exists (select 1 from app_users u where u.auth_uid=auth.uid() and u.approved
     and (u.is_sysadmin or (ct_setting('master_editors') ? lower(u.email))))
$$;

create or replace function ct_session_id(p_name text) returns uuid language plpgsql security definer set search_path=public as $$
declare sid uuid;
begin
  select id into sid from academic_sessions where dataset='live' and name=p_name;
  if sid is null then
    insert into academic_sessions(dataset,name,status,is_default)
    values ('live', p_name, 'active', not exists(select 1 from academic_sessions where dataset='live')) returning id into sid;
  end if;
  return sid;
end $$;

-- the ID column in the master sheet holds an email; owners are people ids (= lower email)
create or replace function ct_owner_ref(p text) returns text language sql immutable as $$
  select nullif(lower(btrim(coalesce(p,''))),'')
$$;

-- write one center (from a sheet row object or a portal edit) into centers + center_sessions
create or replace function ct_center_upsert(x jsonb, p_from_sheet boolean) returns uuid language plpgsql security definer set search_path=public as $$
declare rk text := x->>'row_key'; cid uuid; sess text; sid uuid; ctype text; tag text; h text; old centers;
  info jsonb; hdr text;
  core text[] := array['Study Center Code','Study Center Name','Study Center Type','New / Old','Academic Session','Operations POC ID','CSM ID',
    'Royalty Owner ID','Kits Settlement Owner ID','Set Settlement Owner ID','City','State','Active (Yes/No)','Remarks','Portal Row ID'];
  f jsonb := coalesce(x->'fields','{}'::jsonb);
begin
  select * into old from centers where dataset='live' and row_key=rk;
  if p_from_sheet then
    h := md5(f::text);
    if old.id is not null and old.src_hash = h and old.removed_at is null then return old.id; end if;
  end if;
  -- portal edits send only changed headers: merge over what we have
  if old.id is not null and not p_from_sheet then
    f := jsonb_build_object('Study Center Code',old.code,'Study Center Name',old.name,'Study Center Type',old.ctype,'New / Old',old.new_old,
      'Academic Session',old.session_label,'City',old.city,'State',old.state,'Active (Yes/No)',case when old.active then 'Yes' else 'No' end,
      'Remarks',old.remarks) || coalesce((select jsonb_build_object('Operations POC ID',cs.ops_poc_id,'CSM ID',cs.csm_id,'Royalty Owner ID',cs.roy_owner_id,
        'Kits Settlement Owner ID',cs.kits_owner_id,'Set Settlement Owner ID',cs.sets_owner_id) from center_sessions cs where cs.center_id=old.id
        order by cs.created_at desc limit 1),'{}'::jsonb) || old.info || f;
  end if;
  ctype := case when lower(btrim(coalesce(f->>'Study Center Type',''))) = 'sip' then 'SIP' else 'Study Center' end;
  tag := case when lower(btrim(coalesce(f->>'New / Old',''))) = 'new' then 'New' else 'Old' end;
  sess := coalesce(ct_norm_session(f->>'Academic Session'), '2027-28');
  info := '{}'::jsonb;
  for hdr in select jsonb_object_keys(f) loop
    if not (hdr = any(core)) then info := info || jsonb_build_object(hdr, f->hdr); end if;
  end loop;
  insert into centers(dataset,row_key,code,name,ctype,city,state,active,remarks,info,new_old,session_label,removed_at,src_hash,sheet_row,updated_at)
  values ('live', rk, coalesce(btrim(f->>'Study Center Code'),''), coalesce(nullif(btrim(f->>'Study Center Name'),''),'(no name)'), ctype,
    nullif(btrim(f->>'City'),''), nullif(btrim(f->>'State'),''), lower(btrim(coalesce(f->>'Active (Yes/No)','yes'))) not in ('no','n','false','0'),
    nullif(btrim(f->>'Remarks'),''), info, nullif(btrim(f->>'New / Old'),''), nullif(btrim(f->>'Academic Session'),''), null,
    case when p_from_sheet then md5(coalesce(x->'fields','{}'::jsonb)::text) end, nullif(x->>'sheet_row','')::int, now())
  on conflict (dataset,row_key) do update set code=excluded.code, name=excluded.name, ctype=excluded.ctype, city=excluded.city, state=excluded.state,
    active=excluded.active, remarks=excluded.remarks, info=excluded.info, new_old=excluded.new_old, session_label=excluded.session_label,
    removed_at=null, src_hash=coalesce(excluded.src_hash, centers.src_hash), sheet_row=coalesce(excluded.sheet_row, centers.sheet_row), updated_at=now()
  returning id into cid;
  sid := ct_session_id(sess);
  insert into center_sessions(dataset, center_id, session_id, tag, ctype, ops_poc_id, csm_id, roy_owner_id, kits_owner_id, sets_owner_id)
  values ('live', cid, sid, tag, ctype, ct_owner_ref(f->>'Operations POC ID'), case when ctype='SIP' then null else ct_owner_ref(f->>'CSM ID') end,
    ct_owner_ref(f->>'Royalty Owner ID'), ct_owner_ref(f->>'Kits Settlement Owner ID'), ct_owner_ref(f->>'Set Settlement Owner ID'))
  on conflict (center_id, session_id) do update set tag=excluded.tag,
    ctype=case when center_sessions.activated_at is null then excluded.ctype else center_sessions.ctype end,
    ops_poc_id=excluded.ops_poc_id, csm_id=excluded.csm_id, roy_owner_id=excluded.roy_owner_id,
    kits_owner_id=excluded.kits_owner_id, sets_owner_id=excluded.sets_owner_id, updated_at=now();
  -- owner changes on tasks that are not finished yet follow the sheet
  update tasks t set owner_id = case t.stage when 'FEES' then cs.csm_id when 'ROY' then cs.roy_owner_id when 'KITS' then cs.kits_owner_id
      when 'SETS' then cs.sets_owner_id else cs.ops_poc_id end, version=t.version+1, updated_at=now()
    from center_sessions cs where cs.center_id=cid and cs.session_id=sid and t.cs_id=cs.id and t.status in ('waiting','active')
      and t.owner_id is distinct from (case t.stage when 'FEES' then cs.csm_id when 'ROY' then cs.roy_owner_id when 'KITS' then cs.kits_owner_id
      when 'SETS' then cs.sets_owner_id else cs.ops_poc_id end);
  return cid;
end $$;

create or replace function ct_person_upsert(x jsonb, p_from_sheet boolean) returns text language plpgsql security definer set search_path=public as $$
declare f jsonb := coalesce(x->'fields','{}'::jsonb); k text; old people; email text; nm text; flags jsonb; h text; role text; wa text; mgr text;
begin
  nm := btrim(coalesce(f->>'Full Name',''));
  email := lower(btrim(coalesce(nullif(f->>'Zoho Email',''), nullif(f->>'Stakeholder ID',''), '')));
  if email !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then email := null; end if;
  k := coalesce(x->>'key', ct_person_key(email, nm));
  if nm = '' and k is null then return null; end if;
  select * into old from people where dataset='live' and id=k;
  -- a person known only by name who now has an email: move the record to the email key
  if old.id is null and email is not null then
    select * into old from people where dataset='live' and id = ct_person_key(null, nm);
    if old.id is not null then
      update people set id=email where dataset='live' and id=old.id;
      update center_sessions set ops_poc_id=email where dataset='live' and ops_poc_id=old.id;
      update tasks set owner_id=email where dataset='live' and owner_id=old.id;
      update people set manager_id=email where dataset='live' and manager_id=old.id;
      k := email; select * into old from people where dataset='live' and id=k;
    end if;
  end if;
  if not p_from_sheet and old.id is not null then
    f := jsonb_build_object('Full Name',old.full_name,'Department',old.department,'Role',old.sheet_role,'Zoho Email',old.email,
      'WhatsApp Number (+country code)',old.whatsapp,'Reports To ID',old.manager_id,'Active (Yes/No)',case when old.active then 'Yes' else 'No' end) || f;
    nm := btrim(coalesce(f->>'Full Name',''));
  end if;
  h := md5(f::text);
  if p_from_sheet and old.id is not null and old.src_hash = h and old.removed_at is null then return k; end if;
  flags := coalesce(ct_setting('people_flags')->coalesce(email, old.email, ''),'{}'::jsonb);
  role := ct_role_from_sheet(f->>'Department', f->>'Role', 0);
  wa := regexp_replace(coalesce(f->>'WhatsApp Number (+country code)',''), '[\s\-()]', '', 'g');
  if wa ~ '^[0-9]{10}$' then wa := '+91'||wa; end if;
  mgr := nullif(lower(btrim(coalesce(f->>'Reports To ID',''))),'');
  insert into people(id, dataset, full_name, department, role, role_title, sheet_role, email, whatsapp, manager_id, active, login_email,
     can_escalate, can_view_all, can_admin_master, removed_at, src_hash, updated_at)
  values (k, 'live', coalesce(nullif(nm,''),k), nullif(btrim(f->>'Department'),''), role, nullif(btrim(f->>'Role'),''), nullif(btrim(f->>'Role'),''),
     coalesce(email, case when not p_from_sheet then old.email end), case when wa ~ '^\+[1-9][0-9]{9,14}$' then wa end, mgr,
     lower(btrim(coalesce(f->>'Active (Yes/No)','yes'))) not in ('no','n','false','0'), coalesce(email, old.login_email),
     coalesce((flags->>'escalate')::boolean, role='management'), coalesce((flags->>'view_all')::boolean, role in ('management','ops_manager','finance')),
     coalesce((flags->>'admin_master')::boolean, role='ops_manager'), null, case when p_from_sheet then h end, now())
  on conflict (dataset,id) do update set full_name=excluded.full_name, department=excluded.department, role=excluded.role, role_title=excluded.role_title,
     sheet_role=excluded.sheet_role, email=excluded.email, whatsapp=excluded.whatsapp, manager_id=excluded.manager_id, active=excluded.active,
     login_email=excluded.login_email, can_escalate=excluded.can_escalate, can_view_all=excluded.can_view_all, can_admin_master=excluded.can_admin_master,
     removed_at=null, src_hash=coalesce(excluded.src_hash, people.src_hash), updated_at=now();
  return k;
end $$;

-- ---------- sheet script endpoints (secret-checked; callable with the public key) ----------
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

create or replace function ct_sheet_pull(p_secret text) returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform ct_sync_auth(p_secret);
  update app_settings set value = coalesce(value,'{}'::jsonb) || jsonb_build_object('last_pull_at', now()) where key='sheet_sync';
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'entity',entity,'op',op,'row_key',row_key,'fields',fields,'by',actor_name,'at',created_at) order by id)
    from sheet_changes where applied_at is null), '[]'::jsonb);
end $$;

create or replace function ct_sheet_ack(p_secret text, p_results jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare x jsonb; n int := 0;
begin
  perform ct_sync_auth(p_secret);
  for x in select * from jsonb_array_elements(coalesce(p_results,'[]')) loop
    update sheet_changes set applied_at=now(), result=coalesce(x->>'result','ok') where id=(x->>'id')::bigint and applied_at is null;
    if x ? 'sheet_row' then update centers set sheet_row=(x->>'sheet_row')::int where dataset='live' and row_key=x->>'row_key'; end if;
    n := n+1;
  end loop;
  return jsonb_build_object('ok',true,'acked',n);
end $$;

-- ---------- portal: master data ----------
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
        'sheet_row',c.sheet_row,'updated_at',c.updated_at,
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

create or replace function ct_master_save_center(p_row_key text, p_fields jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx('live'); rk text := nullif(p_row_key,''); f jsonb := '{}'; k text; allowed text[] := array['Study Center Code','Study Center Name',
  'Study Center Type','New / Old','Academic Session','Operations POC ID','CSM ID','Royalty Owner ID','Kits Settlement Owner ID','Set Settlement Owner ID',
  'City','State','Active (Yes/No)','Remarks'];
begin
  if not ct_is_editor() then raise exception 'DENIED: Only master-data editors can change master data.'; end if;
  for k in select jsonb_object_keys(coalesce(p_fields,'{}')) loop
    if k = any(allowed) then f := f || jsonb_build_object(k, btrim(coalesce(p_fields->>k,''))); end if;
  end loop;
  if f = '{}'::jsonb then raise exception 'Nothing to save.'; end if;
  if rk is null then
    if coalesce(f->>'Study Center Name','') = '' then raise exception 'Study Center Name is required.'; end if;
    rk := 'P-'||upper(substr(md5(gen_random_uuid()::text),1,10));
    f := jsonb_build_object('Active (Yes/No)','Yes','Academic Session','2027-28') || f;
  elsif not exists (select 1 from centers where dataset='live' and row_key=rk) then raise exception 'Study Center not found.';
  end if;
  perform ct_center_upsert(jsonb_build_object('row_key',rk,'fields',f), false);
  insert into sheet_changes(entity, op, row_key, fields, actor_login, actor_name) values ('center','upsert',rk,f,ctx->>'login',ctx->>'name');
  perform ct_audit('live', case when p_row_key is null then 'center_add' else 'center_edit' end, 'centers', rk, f);
  return jsonb_build_object('ok',true,'row_key',rk);
end $$;

create or replace function ct_master_set_center_active(p_row_key text, p_active boolean, p_reason text) returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx('live'); f jsonb;
begin
  if not ct_is_editor() then raise exception 'DENIED: Only master-data editors can change master data.'; end if;
  if not exists (select 1 from centers where dataset='live' and row_key=p_row_key) then raise exception 'Study Center not found.'; end if;
  f := jsonb_build_object('Active (Yes/No)', case when p_active then 'Yes' else 'No' end);
  if coalesce(btrim(p_reason),'') <> '' then f := f || jsonb_build_object('Remarks', btrim(p_reason)); end if;
  perform ct_center_upsert(jsonb_build_object('row_key',p_row_key,'fields',f), false);
  insert into sheet_changes(entity, op, row_key, fields, actor_login, actor_name)
    values ('center', case when p_active then 'activate' else 'deactivate' end, p_row_key, f, ctx->>'login', ctx->>'name');
  perform ct_audit('live', case when p_active then 'center_activate' else 'center_deactivate' end, 'centers', p_row_key, f);
  return jsonb_build_object('ok',true);
end $$;

create or replace function ct_master_save_person(p_key text, p_fields jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx('live'); f jsonb := '{}'; k text; key text := nullif(p_key,''); allowed text[] := array['Full Name','Department','Role','Zoho Email',
  'WhatsApp Number (+country code)','Reports To ID','Active (Yes/No)'];
begin
  if not ct_is_editor() then raise exception 'DENIED: Only master-data editors can change master data.'; end if;
  for k in select jsonb_object_keys(coalesce(p_fields,'{}')) loop
    if k = any(allowed) then f := f || jsonb_build_object(k, btrim(coalesce(p_fields->>k,''))); end if;
  end loop;
  if f = '{}'::jsonb then raise exception 'Nothing to save.'; end if;
  if key is null then
    if coalesce(f->>'Full Name','') = '' then raise exception 'Full Name is required.'; end if;
    key := ct_person_key(f->>'Zoho Email', f->>'Full Name');
    if exists (select 1 from people where dataset='live' and id=key) then raise exception 'This person is already in the directory.'; end if;
    f := jsonb_build_object('Active (Yes/No)','Yes') || f;
  end if;
  if (f ? 'Zoho Email') and coalesce(f->>'Zoho Email','') <> '' and (f->>'Zoho Email') !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then raise exception 'Zoho Email does not look valid.'; end if;
  key := ct_person_upsert(jsonb_build_object('key',key,'fields',f), false);
  insert into sheet_changes(entity, op, row_key, fields, actor_login, actor_name) values ('person','upsert',key,
     f || jsonb_build_object('_key', coalesce(p_key, key)), ctx->>'login', ctx->>'name');
  perform ct_audit('live', case when p_key is null then 'person_add' else 'person_edit' end, 'people', key, f);
  return jsonb_build_object('ok',true,'key',key);
end $$;

-- cheap change detector for the portal's live refresh
create or replace function ct_data_version() returns text language sql stable security definer set search_path=public as $$
  select md5(concat_ws('|',
    (select max(updated_at) from centers where dataset='live'), (select max(updated_at) from people where dataset='live'),
    (select max(updated_at) from center_sessions where dataset='live'), (select max(updated_at) from tasks where dataset='live'),
    (select max(id) from task_events where dataset='live'), (select count(*) from sheet_changes where applied_at is null),
    (select max(applied_at) from sheet_changes)))
$$;

-- ---------- grants ----------
revoke execute on function ct_sync_auth(text), ct_center_upsert(jsonb,boolean), ct_person_upsert(jsonb,boolean), ct_session_id(text) from public, anon, authenticated;
grant execute on function ct_sheet_push(text,jsonb), ct_sheet_pull(text), ct_sheet_ack(text,jsonb) to anon, authenticated;
grant execute on function ct_master_data(), ct_master_save_center(text,jsonb), ct_master_set_center_active(text,boolean,text),
  ct_master_save_person(text,jsonb), ct_data_version() to authenticated;
