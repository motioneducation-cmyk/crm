-- 21 · v2.15 (22 Dec 2026). Undo: sql/21_rollback.sql
--  * Kits Settlement  -> "Admission Form Settlement";  Set Settlement -> "Set 2 Settlement"
--  * New step "Set 1 Settlement" (SET1), owned by the center's Operations POC, for Study Centers and SIP.
--    The Ops POC can tick it, or "Raise to Finance": the step moves to the center's Set 2 owner (Finance)
--    and can be taken back. The master-sheet sync never moves a raised step back.
--  * Every open step can be marked N/A (not only Website Push) by whoever may tick it, Tejendra Sir or the Super Admin.
--  * Rajneesh Kumar is shown as "K.Rajneesh".
-- No email/WhatsApp is sent; the new Set 1 steps are opened without notices.

-- backups
create table if not exists ct_fn_backup21 (fn text primary key, def text, backed_up_at timestamptz default now());
alter table ct_fn_backup21 enable row level security;
insert into ct_fn_backup21(fn, def)
  select p.oid::regprocedure::text, pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('ct_owner_for','ct_set_na','ct_board','ct_center_upsert')
  on conflict (fn) do nothing;
create table if not exists ct_misc_backup21 (k text primary key, v jsonb, backed_up_at timestamptz default now());
alter table ct_misc_backup21 enable row level security;
insert into ct_misc_backup21(k, v) values
  ('stages', (select jsonb_agg(to_jsonb(s)) from stages s)),
  ('rajneesh_name', (select to_jsonb(full_name) from people where id='kumar.rajneesh@motion.ac.in' and dataset='live'))
  on conflict (k) do nothing;

-- stage names + new SET1 step between Admission Form and Set 2
update stages set name='Admission Form Settlement' where code='KITS';
update stages set name='Set 2 Settlement' where code='SETS';
update stages set ord=8 where code='ORDER';
update stages set ord=7 where code='SETS';
insert into stages(code,name,ord,owner_kind,department,applies_std,applies_sip,sla_minutes)
  values ('SET1','Set 1 Settlement',6,'ops','Operations',true,true,240) on conflict (code) do nothing;

-- raised-to-finance flag
alter table tasks add column if not exists raised_fin boolean not null default false;
alter table tasks add column if not exists raised_at timestamptz;
alter table tasks add column if not exists raised_by text;

-- owner of SET1 = Operations POC
create or replace function public.ct_owner_for(cs center_sessions, p_stage text)
 returns text language sql immutable as $f$
  select case p_stage when 'FEES' then cs.csm_id when 'WEB' then cs.ops_poc_id when 'PROG' then cs.ops_poc_id
    when 'SET1' then cs.ops_poc_id
    when 'ORDER' then cs.sets_owner_id when 'ROY' then cs.roy_owner_id when 'KITS' then cs.kits_owner_id when 'SETS' then cs.sets_owner_id end
$f$;

-- patch function bodies in place (each replace must hit, or the whole script stops)
do $p$
declare d text; n text;
begin
  -- 1. master-sheet sync must not pull a raised Set 1 step back to the Ops POC
  d := pg_get_functiondef('ct_center_upsert(jsonb,boolean)'::regprocedure);
  n := replace(d, $o$t.cs_id=cs.id and t.status in ('waiting','active')$o$, $o$t.cs_id=cs.id and t.status in ('waiting','active') and not t.raised_fin$o$);
  if n = d then raise exception 'patch ct_center_upsert failed'; end if; execute n;

  -- 2. N/A on any step
  d := pg_get_functiondef('ct_set_na(text,uuid,boolean,text)'::regprocedure);
  n := replace(d, $o$  perform ct_require(ctx, t.stage = 'WEB', 'Only Website Push can be marked N/A.');
$o$, '');
  n := replace(n, $o$((ctx->>'pid') is not null and t.owner_id = ctx->>'pid') or coalesce((ctx->>'admin_master')::boolean,false)$o$,
                  $o$((ctx->>'pid') is not null and t.owner_id = ctx->>'pid') or (ctx->>'role' = 'finance' and exists (select 1 from stages st where st.code=t.stage and st.owner_kind='finance')) or coalesce((ctx->>'admin_master')::boolean,false)$o$);
  n := replace(n, $o$'Only the Website Push owner, Tejendra Sir or the Super Admin can change N/A.'$o$, $o$'Only the step owner, Tejendra Sir or the Super Admin can change N/A.'$o$);
  if n = d or position('Only Website Push' in n) > 0 then raise exception 'patch ct_set_na failed'; end if; execute n;

  -- 3. board: can_na on every step, raised flag, can_raise on Set 1
  d := pg_get_functiondef('ct_board(text,uuid)'::regprocedure);
  n := replace(d, $o$'can_na', t.stage='WEB' and s.status='active' and (t.status in ('active','waiting') or t.na_marked)
                    and (na_ok or ((ctx->>'pid') is not null and t.owner_id = ctx->>'pid')),$o$,
    $o$'can_na', s.status='active' and (t.status in ('active','waiting') or t.na_marked)
                    and (na_ok or ((ctx->>'pid') is not null and t.owner_id = ctx->>'pid') or (st.owner_kind='finance' and ctx->>'role'='finance')),
          'raised', t.raised_fin, 'raised_at', t.raised_at, 'raised_by', t.raised_by,
          'can_raise', t.stage='SET1' and s.status='active' and t.status in ('active','waiting') and (ctx->>'pid') is not null
                    and (na_ok or t.owner_id = ctx->>'pid' or cs.ops_poc_id = ctx->>'pid' or ctx->>'role'='finance'),$o$);
  if n = d then raise exception 'patch ct_board failed'; end if; execute n;
end $p$;

-- Raise a Set 1 step to Finance (p_raise=true) or take it back to the Ops POC (false)
create or replace function public.ct_raise_finance(p_ds text, p_task uuid, p_raise boolean, p_note text default null)
 returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare ctx jsonb := ct_ctx(p_ds); t tasks; cs center_sessions; who text; sla int;
  adm boolean := coalesce((ctx->>'admin_master')::boolean,false) or coalesce((ctx->>'sysadmin')::boolean,false) or ct_is_editor();
begin
  select * into t from tasks where id=p_task and dataset=p_ds for update;
  if t.id is null then raise exception 'Task not found'; end if;
  perform ct_session_open(t.cs_id);
  perform ct_require(ctx, t.stage='SET1', 'Only Set 1 Settlement can be raised to Finance.');
  perform ct_require(ctx, t.status in ('active','waiting'), 'This step is already done.');
  select * into cs from center_sessions where id=t.cs_id;
  sla := (select sla_minutes from stages where code='SET1');
  if p_raise then
    if t.raised_fin then return jsonb_build_object('ok',true,'already',true); end if;
    perform ct_require(ctx, adm or ((ctx->>'pid') is not null and (t.owner_id = ctx->>'pid' or cs.ops_poc_id = ctx->>'pid')),
      'Only the Operations POC of this center, Tejendra Sir or the Super Admin can raise it to Finance.');
    who := coalesce(cs.sets_owner_id, cs.kits_owner_id, cs.roy_owner_id);
    perform ct_require(ctx, who is not null, 'No Finance owner is mapped for this center yet.');
    update tasks set owner_id=who, raised_fin=true, raised_at=now(), raised_by=ctx->>'pid', status='active',
      activation_no=activation_no+1, activated_at=now(), due_at=wh_add(now(), sla),
      remarks=coalesce(nullif(btrim(p_note),''), remarks), version=version+1, updated_at=now() where id=p_task;
    insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, to_owner, detail)
      values (p_ds, t.id, t.cs_id, 'raised_to_finance', ctx->>'pid', ctx->>'login', who, jsonb_build_object('from', t.owner_id, 'note', p_note));
    perform ct_notify_activation(p_ds, array[t.id], false);
  else
    if not t.raised_fin then return jsonb_build_object('ok',true,'already',true); end if;
    perform ct_require(ctx, adm or ((ctx->>'pid') is not null and (t.owner_id = ctx->>'pid' or cs.ops_poc_id = ctx->>'pid' or t.raised_by = ctx->>'pid')),
      'Only the Operations POC, Finance owner, Tejendra Sir or the Super Admin can take it back.');
    update tasks set owner_id=cs.ops_poc_id, raised_fin=false, raised_at=null, raised_by=null,
      activation_no=activation_no+1, activated_at=now(), due_at=wh_add(now(), sla), version=version+1, updated_at=now() where id=p_task;
    insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, to_owner, detail)
      values (p_ds, t.id, t.cs_id, 'raise_taken_back', ctx->>'pid', ctx->>'login', cs.ops_poc_id, jsonb_build_object('from', t.owner_id));
  end if;
  perform ct_audit(p_ds, case when p_raise then 'raise_finance' else 'unraise_finance' end, 'task', p_task::text, jsonb_build_object('stage',t.stage));
  return jsonb_build_object('ok',true);
end $f$;
revoke all on function public.ct_raise_finance(text,uuid,boolean,text) from public, anon;
grant execute on function public.ct_raise_finance(text,uuid,boolean,text) to authenticated;

-- Set 1 step for every center whose workflow already started (opened now, no notices)
insert into tasks(dataset, cs_id, stage, status, owner_id, activation_no, activated_at, due_at, predecessors)
  select cs.dataset, cs.id, 'SET1', 'active', cs.ops_poc_id, 1, now(), wh_add(now(), 240), '[]'::jsonb
  from center_sessions cs where cs.activated_at is not null
  on conflict (cs_id, stage) do nothing;
insert into task_events(dataset, task_id, cs_id, event, to_owner, detail, at)
  select t.dataset, t.id, t.cs_id, 'activated', t.owner_id, jsonb_build_object('new_step','Set 1 Settlement'), now()
  from tasks t where t.stage='SET1' and not exists (select 1 from task_events e where e.task_id=t.id);
update center_sessions set workflow_status='in_progress', completed_at=null
  where workflow_status='completed' and exists (select 1 from tasks t where t.cs_id=center_sessions.id and t.stage='SET1' and t.status='active');

-- display name
update people set full_name='K.Rajneesh' where id='kumar.rajneesh@motion.ac.in';
