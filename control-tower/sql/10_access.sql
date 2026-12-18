-- 10 · System admin sets a person's portal rights from the People page (stored in people_flags / master_editors so the sheet sync keeps them)
create or replace function ct_admin_set_access(p_email text, p_escalate boolean, p_view_all boolean, p_editor boolean) returns jsonb
language plpgsql security definer set search_path=public as $$
declare e text := lower(btrim(coalesce(p_email,''))); fl jsonb; ed jsonb;
begin
  if not exists (select 1 from app_users u where u.auth_uid=auth.uid() and u.approved and u.is_sysadmin) then raise exception 'DENIED: Only the system admin can change access.'; end if;
  if e !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then raise exception 'This person needs a Zoho email before access can be set.'; end if;
  fl := coalesce(ct_setting('people_flags'),'{}'::jsonb) || jsonb_build_object(e, jsonb_build_object('escalate',p_escalate,'view_all',p_view_all,'admin_master',p_editor));
  update app_settings set value=fl, updated_at=now() where key='people_flags';
  select coalesce(jsonb_agg(x),'[]'::jsonb) into ed from (select distinct x from jsonb_array_elements_text(coalesce(ct_setting('master_editors'),'[]')) x where x <> e
     union select e where p_editor) z;
  update app_settings set value=ed, updated_at=now() where key='master_editors';
  update people set can_escalate=p_escalate, can_view_all=p_view_all, can_admin_master=p_editor, updated_at=now() where dataset='live' and lower(email)=e;
  perform ct_audit('live','access_change','people',e,jsonb_build_object('escalate',p_escalate,'view_all',p_view_all,'editor',p_editor));
  return jsonb_build_object('ok',true);
end $$;
grant execute on function ct_admin_set_access(text,boolean,boolean,boolean) to authenticated;

-- people list: include whether the person can edit master data
create or replace function ct_is_master_editor(p_email text) returns boolean language sql stable security definer set search_path=public as $$
  select coalesce(ct_setting('master_editors') ? lower(coalesce(p_email,'')), false)
$$;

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
