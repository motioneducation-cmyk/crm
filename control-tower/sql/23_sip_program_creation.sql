-- 23 · Program Creation applies to SIP too (requested by Akshay, 29 Dec 2026). Undo: sql/23_rollback.sql
create table if not exists ct_sip_prog_backup (id uuid primary key, status text, owner_id text, backed_up_at timestamptz default now());
alter table ct_sip_prog_backup enable row level security;
insert into ct_sip_prog_backup(id, status, owner_id)
  select t.id, t.status, t.owner_id from tasks t join center_sessions cs on cs.id=t.cs_id
  where t.stage='PROG' and cs.ctype='SIP' on conflict (id) do nothing;
update stages set applies_sip = true where code='PROG';
-- open Program Creation now on every running SIP center (owner = its Operations POC; no notices)
update tasks t set status='active', owner_id=cs.ops_poc_id, activation_no=t.activation_no+1, activated_at=now(),
  due_at=wh_add(now(), 240), predecessors='[]'::jsonb, completed_at=null, completed_by=null, version=t.version+1, updated_at=now()
  from center_sessions cs where cs.id=t.cs_id and cs.ctype='SIP' and t.stage='PROG' and t.status='na' and not t.na_marked
    and cs.activated_at is not null;
insert into task_events(dataset, task_id, cs_id, event, to_owner, detail, at)
  select t.dataset, t.id, t.cs_id, 'activated', t.owner_id, jsonb_build_object('reason','Program Creation now applies to SIP'), now()
  from tasks t join ct_sip_prog_backup b on b.id=t.id where b.status='na' and t.status='active';
update center_sessions cs set workflow_status='in_progress', completed_at=null
  where cs.ctype='SIP' and cs.workflow_status='completed' and exists (select 1 from tasks t where t.cs_id=cs.id and t.stage='PROG' and t.status='active');
