-- Motion Study Center Operations Control Tower — schema (P11)
-- All business tables are locked (RLS on, no policies). The browser reaches data only through
-- SECURITY DEFINER RPC functions that check the caller's role server-side.

create extension if not exists pg_cron;

create table if not exists app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz default now(),
  updated_by text
);

-- Login accounts (Supabase auth) -> approval + system-admin flag
create table if not exists app_users (
  auth_uid uuid primary key,
  email text unique not null,
  full_name text,
  approved boolean not null default false,
  is_sysadmin boolean not null default false,
  demo_person_id text,            -- persona used inside the Demo dataset
  requested_at timestamptz default now(),
  approved_at timestamptz,
  approved_by text
);

-- Stakeholder directory, per dataset. id = directory ID (key), never the name.
create table if not exists people (
  id text not null,
  dataset text not null check (dataset in ('demo','live','test')),
  full_name text not null,
  department text,
  role text not null check (role in ('management','ops_manager','ops_poc','finance','csm','csm_manager','sysadmin','other')),
  role_title text,
  email text,
  whatsapp text,
  manager_id text,
  active boolean not null default true,
  can_escalate boolean not null default false,
  can_view_all boolean not null default false,
  can_admin_master boolean not null default false,
  login_email text,               -- links a live person to a login (lower-case)
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  primary key (dataset, id)
);
create index if not exists people_login on people(lower(login_email));

create table if not exists academic_sessions (
  id uuid primary key default gen_random_uuid(),
  dataset text not null check (dataset in ('demo','live','test')),
  name text not null,
  status text not null default 'active' check (status in ('active','closed')),
  is_default boolean not null default false,
  created_at timestamptz default now(),
  closed_at timestamptz,
  unique (dataset, name)
);

create table if not exists centers (
  id uuid primary key default gen_random_uuid(),
  dataset text not null check (dataset in ('demo','live','test')),
  code text not null,
  name text not null,
  ctype text not null check (ctype in ('Study Center','SIP')),
  city text, state text,
  active boolean not null default true,
  remarks text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (dataset, code)
);

create table if not exists center_sessions (
  id uuid primary key default gen_random_uuid(),
  dataset text not null,
  center_id uuid not null references centers(id),
  session_id uuid not null references academic_sessions(id),
  tag text not null check (tag in ('New','Old')),
  ctype text not null check (ctype in ('Study Center','SIP')), -- type snapshot for this session
  ops_poc_id text, csm_id text, roy_owner_id text, kits_owner_id text, sets_owner_id text,
  workflow_status text not null default 'not_started' check (workflow_status in ('not_started','in_progress','completed')),
  activated_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (center_id, session_id)
);

-- Workflow definition
create table if not exists stages (
  code text primary key,
  name text not null,
  ord int not null,
  owner_kind text not null check (owner_kind in ('csm','ops','finance')),
  department text not null,
  applies_std boolean not null default true,
  applies_sip boolean not null default true,
  sla_minutes int not null default 240
);
create table if not exists stage_deps (
  stage text references stages(code),
  depends_on text references stages(code),
  primary key (stage, depends_on)
);

create table if not exists holidays (
  day date primary key,
  name text not null
);

create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  dataset text not null,
  cs_id uuid not null references center_sessions(id),
  stage text not null references stages(code),
  status text not null check (status in ('waiting','active','completed','na')),
  owner_id text,
  activation_no int not null default 0,
  activated_at timestamptz,
  due_at timestamptz,
  completed_at timestamptz,
  completed_by text,
  completed_by_login text,
  predecessors jsonb,             -- [{stage, by, at}] recorded at activation
  blocked boolean not null default false,
  block_reason text,
  remarks text,
  evidence_url text,
  needs_review boolean not null default false,
  version int not null default 1,
  updated_at timestamptz default now(),
  unique (cs_id, stage)
);
create index if not exists tasks_owner on tasks(dataset, owner_id, status);
create index if not exists tasks_cs on tasks(cs_id);

create table if not exists task_events (
  id bigserial primary key,
  dataset text not null,
  task_id uuid references tasks(id),
  cs_id uuid,
  event text not null,            -- activated, completed, reopened, reassigned, blocked, unblocked, deactivated, note, escalated
  actor_id text,
  actor_login text,
  from_owner text, to_owner text,
  detail jsonb,
  at timestamptz not null default now()
);
create index if not exists te_task on task_events(task_id);

-- Notification outbox (handover, reminder, digest, escalation, correction)
create table if not exists outbox (
  id bigserial primary key,
  dataset text not null,
  kind text not null,
  channel text not null check (channel in ('email','whatsapp','inapp')),
  dedupe_key text not null unique,
  recipient_id text,
  recipient_addr text,
  subject text,
  body text not null,
  task_ids uuid[],
  escalation_id bigint,
  status text not null default 'queued' check (status in ('queued','sending','sent','delivered','failed','simulated','test_hold','no_contact','cancelled')),
  is_test boolean not null default true,
  provider_message_id text,
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  read_at timestamptz
);
create index if not exists outbox_rcpt on outbox(dataset, recipient_id, channel);
create index if not exists outbox_status on outbox(status);

create table if not exists escalations (
  id bigserial primary key,
  dataset text not null,
  initiator_id text not null,
  initiator_login text,
  recipient_ids text[] not null,
  task_ids uuid[] not null,
  channel text not null,
  content jsonb,
  is_follow_up boolean default false,
  created_at timestamptz default now(),
  resolved_at timestamptz
);

create table if not exists scheduler_runs (
  id bigserial primary key,
  job text not null,
  started_at timestamptz default now(),
  finished_at timestamptz,
  ok boolean,
  detail jsonb
);

create table if not exists audit_log (
  id bigserial primary key,
  dataset text,
  actor_login text,
  actor_id text,
  action text not null,
  entity text,
  entity_id text,
  detail jsonb,
  at timestamptz default now()
);

create table if not exists import_batches (
  id bigserial primary key,
  dataset text not null,
  source text,
  file_name text,
  actor_login text,
  summary jsonb,
  committed boolean default false,
  created_at timestamptz default now()
);

-- Lock everything: no direct table access from the browser
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='public' loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
end $$;

-- Workflow definition seed
insert into stages(code,name,ord,owner_kind,department,applies_std,applies_sip,sla_minutes) values
 ('FEES','Fees Finalization',1,'csm','Marketing & Sales',true,false,240),
 ('WEB','Website Push',2,'ops','Operations',true,false,240),
 ('PROG','Program Creation',3,'ops','Operations',true,false,240),
 ('ROY','Royalty Updation',4,'finance','Finance',true,true,240),
 ('KITS','Kits Settlement',5,'finance','Finance',true,true,240),
 ('SETS','Set Settlement',6,'finance','Finance',true,true,240),
 ('ORDER','Study Material Order Status',7,'ops','Operations',true,true,240)
on conflict (code) do nothing;
insert into stage_deps values ('WEB','FEES'),('PROG','WEB'),('ROY','PROG'),('KITS','ROY'),('SETS','ROY'),('ORDER','KITS'),('ORDER','SETS')
on conflict do nothing;

insert into app_settings(key,value) values
 ('active_dataset','"demo"'),
 ('work_calendar','{"tz":"Asia/Kolkata","start":"11:00","end":"18:00","weekly_off":[0]}'),
 ('channels','{"email":{"provider":"zoho","configured":false,"live":false},"whatsapp":{"provider":"whatsapp_cloud_api","configured":false,"live":false}}'),
 ('reminders','{"approaching_minutes":60,"after_breach":true,"daily_overdue_list":true,"daily_overdue_time":"11:30"}'),
 ('digest','{"time":"11:00","include_sunday":true,"recipients":[]}'),
 ('master_data_status','"Awaiting real master data + CSM mapping"'),
 ('sysadmin_emails','[]'),
 ('app_url','"https://motioneducation-cmyk.github.io/crm/control-tower/"')
on conflict (key) do nothing;
