-- Demo dataset generator (entirely fictional) — runs through the real workflow + SLA engine
create or replace function ct_seed_demo() returns jsonb language plpgsql security definer set search_path=public as $$
declare sid uuid; i int; code text; nm text; ctype text; tag text; ops text; csm text; roy text; kits text; sets text;
  cid uuid; csid uuid; scen text; chain text[]; k int; e numeric; times timestamptz[]; tcur timestamptz; j int; d numeric;
  tk record; who text; t_k timestamptz; t_s timestamptz; nstd int := 0; nsip int := 0;
  pre text[] := array['Aranya','Bhoomi','Chandra','Dhruv','Ekta','Falgun','Gagan','Hemant','Indra','Jyoti','Kanak','Lalit','Madhu','Neel','Ojas','Pallav','Ratna','Sagar','Tara','Usha','Vasant','Yamuna'];
  suf text[] := array['nagar','pur','gram','vihar','puram','ganj','abad','kunj','wadi','khera'];
  ops_ids text[] := array['DEMO-OPS-01','DEMO-OPS-02','DEMO-OPS-03'];
  csm_ids text[] := array['DEMO-CSM-01','DEMO-CSM-02','DEMO-CSM-03','DEMO-CSM-04','DEMO-CSM-05','DEMO-CSM-06'];
  fin text[] := array['DEMO-FIN-01','DEMO-FIN-02'];
  scen_list text[] := array['complete','complete','complete','active','active','active','active','active','settle_one','blocked','active','active','active','not_started','active','active','complete','active','settle_one','active'];
  el_list numeric[] := array[45,120,200,225,250,275,300,330,390,430,480,560,700,900,1300,1900,2600];
begin
  perform setseed(0.4211);
  delete from outbox where dataset='demo'; delete from escalations where dataset='demo'; delete from task_events where dataset='demo';
  delete from tasks where dataset='demo'; delete from center_sessions where dataset='demo'; delete from centers where dataset='demo';
  delete from academic_sessions where dataset='demo'; delete from people where dataset='demo';
  update app_users set demo_person_id=null;

  insert into people(id,dataset,full_name,department,role,role_title,email,whatsapp,manager_id,can_escalate,can_view_all,can_admin_master) values
   ('DEMO-MG-01','demo','Demo VP (Shiv Sir role)','Management','management','VP — escalation driver','demo.vp@example.invalid','+910000000001',null,true,true,false),
   ('DEMO-MG-02','demo','Demo Ops Head (Ravindra role)','Management','management','Operations lead — same rights as VP','demo.opshead@example.invalid','+910000000002','DEMO-MG-01',true,true,false),
   ('DEMO-MG-03','demo','Demo Chairman (NV Sir role)','Management','management','Organisation-wide view (escalation configurable)','demo.chair@example.invalid','+910000000003',null,false,true,false),
   ('DEMO-OPM-01','demo','Demo Ops Manager (Tejendra Sir role)','Operations','ops_manager','Operations manager — master data admin','demo.opsmgr@example.invalid','+910000000004','DEMO-MG-01',false,true,true),
   ('DEMO-OPS-01','demo','Demo POC Asha','Operations','ops_poc','Operations POC','demo.asha@example.invalid','+910000000011','DEMO-OPM-01',false,false,false),
   ('DEMO-OPS-02','demo','Demo POC Kiran','Operations','ops_poc','Operations POC','demo.kiran@example.invalid','+910000000012','DEMO-OPM-01',false,false,false),
   ('DEMO-OPS-03','demo','Demo POC Neel','Operations','ops_poc','Operations POC','demo.neel@example.invalid',null,'DEMO-OPM-01',false,false,false),
   ('DEMO-FIN-01','demo','Demo Finance Rohit','Finance','finance','Finance — royalty & settlements','demo.rohit@example.invalid','+910000000021','DEMO-MG-01',false,false,false),
   ('DEMO-FIN-02','demo','Demo Finance Meera','Finance','finance','Finance — royalty & settlements','demo.meera@example.invalid','+910000000022','DEMO-MG-01',false,false,false),
   ('DEMO-CSMM-01','demo','Demo CSM Manager','Marketing & Sales','csm_manager','CSM manager (sample — real hierarchy pending)','demo.csmmgr@example.invalid','+910000000030',null,false,false,false),
   ('DEMO-CSM-01','demo','Demo CSM Priya','Marketing & Sales','csm','CSM','demo.priya@example.invalid','+910000000031','DEMO-CSMM-01',false,false,false),
   ('DEMO-CSM-02','demo','Demo CSM Arjun','Marketing & Sales','csm','CSM','demo.arjun@example.invalid','+910000000032','DEMO-CSMM-01',false,false,false),
   ('DEMO-CSM-03','demo','Demo CSM Farah','Marketing & Sales','csm','CSM',null,'+910000000033','DEMO-CSMM-01',false,false,false),
   ('DEMO-CSM-04','demo','Demo CSM Vikram','Marketing & Sales','csm','CSM','demo.vikram@example.invalid','+910000000034','DEMO-CSMM-01',false,false,false),
   ('DEMO-CSM-05','demo','Demo CSM Nisha','Marketing & Sales','csm','CSM','demo.nisha@example.invalid','+910000000035','DEMO-CSMM-01',false,false,false),
   ('DEMO-CSM-06','demo','Demo CSM Tarun','Marketing & Sales','csm','CSM','demo.tarun@example.invalid','+910000000036','DEMO-CSMM-01',false,false,false);

  insert into academic_sessions(dataset,name,status,is_default,closed_at,created_at) values ('demo','DEMO 2026-27','closed',false, now()-interval '200 days', now()-interval '400 days');
  insert into academic_sessions(dataset,name,status,is_default) values ('demo','DEMO 2027-28','active',true) returning id into sid;

  for i in 1..120 loop
    code := 'DEMO-SC-'||lpad(i::text,3,'0');
    nm := 'Demo · '||pre[1+((i*7) % array_length(pre,1))]||suf[1+((i*3) % array_length(suf,1))]||' Study Center';
    ctype := case when i % 5 = 0 then 'SIP' else 'Study Center' end;
    if ctype='SIP' then nm := 'Demo · '||pre[1+((i*7) % array_length(pre,1))]||suf[1+((i*3) % array_length(suf,1))]||' SIP'; nsip := nsip+1; else nstd := nstd+1; end if;
    tag := case when i % 5 in (1,3) then 'New' else 'Old' end;
    ops := ops_ids[1+((i-1)/40)];
    csm := case when ctype='SIP' then null else csm_ids[1+(i % 6)] end;
    roy := fin[1+(i % 2)]; kits := fin[1+(i % 2)]; sets := fin[1+((i/3) % 2)];
    insert into centers(dataset,code,name,ctype,city,state,remarks) values ('demo',code,nm,ctype,'Demo City '||(1+i%12),'Demo State','Synthetic demo record') returning id into cid;
    insert into center_sessions(dataset,center_id,session_id,tag,ctype,ops_poc_id,csm_id,roy_owner_id,kits_owner_id,sets_owner_id)
      values ('demo',cid,sid,tag,ctype,ops,csm,roy,kits,sets) returning id into csid;

    scen := scen_list[1+(i % array_length(scen_list,1))];
    if scen='not_started' then continue; end if;
    chain := case when ctype='SIP' then array['ROY','SETTLE','ORDER'] else array['FEES','WEB','PROG','ROY','SETTLE','ORDER'] end;
    if scen='complete' then k := array_length(chain,1);
    elsif scen='settle_one' then k := array_position(chain,'SETTLE')-1;
    else k := (i*13) % array_length(chain,1); end if;   -- completed steps before the active one
    e := el_list[1+((i*5) % array_length(el_list,1))];
    -- times[j] = completion time of chain step j (backwards from now)
    times := array_fill(null::timestamptz, array[array_length(chain,1)]);
    if scen='complete' then tcur := wh_sub(now(), (60 + floor(random()*2400))::numeric); else tcur := wh_sub(now(), e); end if;
    for j in reverse k..1 loop
      times[j] := tcur;
      d := case when random() < 0.25 then 260 + floor(random()*500) else 35 + floor(random()*200) end;
      tcur := wh_sub(tcur, d);
    end loop;
    -- tcur is now the workflow activation time
    perform ct_start_workflow(csid, tcur, false);
    for j in 1..k loop
      if chain[j]='SETTLE' then
        for tk in select * from tasks where cs_id=csid and stage in ('KITS','SETS') order by stage loop
          who := case when random() < 0.12 then (case when tk.owner_id=fin[1] then fin[2] else fin[1] end) else tk.owner_id end;
          perform ct_complete_internal(tk.id, who, 'demo-seed', greatest(tk.activated_at + interval '10 minutes', times[j] - make_interval(mins => case when tk.stage='KITS' then floor(random()*90)::int else 0 end)), null, null, false);
        end loop;
      else
        select * into tk from tasks where cs_id=csid and stage=chain[j];
        who := tk.owner_id;
        if chain[j] in ('ROY') and random() < 0.12 then who := case when tk.owner_id=fin[1] then fin[2] else fin[1] end; end if;
        perform ct_complete_internal(tk.id, who, 'demo-seed', times[j], null, null, false);
      end if;
    end loop;
    if scen='settle_one' then
      select * into tk from tasks where cs_id=csid and stage = case when i % 2 = 0 then 'KITS' else 'SETS' end;
      perform ct_complete_internal(tk.id, tk.owner_id, 'demo-seed', wh_add(tk.activated_at, least(e*0.4, 200)), null, null, false);
    end if;
    if scen='blocked' then
      update tasks set blocked=true, block_reason=(array['Study Center has not shared fee structure','Payment proof awaited from Study Center','Website login issue raised with IT'])[1+(i%3)]
        where cs_id=csid and status='active';
      insert into task_events(dataset,task_id,cs_id,event,actor_id,detail,at)
        select 'demo', id, cs_id, 'blocked', owner_id, jsonb_build_object('reason',block_reason,'sla_paused',false), activated_at + interval '30 minutes' from tasks where cs_id=csid and status='active';
    end if;
  end loop;
  -- three sample escalations (simulated, never sent)
  insert into escalations(dataset, initiator_id, initiator_login, recipient_ids, task_ids, channel, content, created_at)
  select 'demo', 'DEMO-MG-01', 'demo-seed', array[owner_id], array_agg(id), 'both', '{}'::jsonb, now() - interval '2 hours'
    from (select t.id, t.owner_id from tasks t where t.dataset='demo' and t.status='active' and now() > t.due_at order by t.due_at limit 6) q group by owner_id;
  perform ct_audit('demo','demo_reseed','dataset','demo', jsonb_build_object('centers',120,'standard',nstd,'sip',nsip));
  return jsonb_build_object('ok',true,'centers',120,'standard',nstd,'sip',nsip,
    'tasks', (select jsonb_object_agg(status,n) from (select status, count(*) n from tasks where dataset='demo' group by status) q));
end $$;

create or replace function ct_demo_reset() returns jsonb language plpgsql security definer set search_path=public as $$
begin perform ct_admin_check(); return ct_seed_demo(); end $$;

create or replace function ct_test_reset() returns jsonb language plpgsql security definer set search_path=public as $$
begin
  perform ct_admin_check();
  delete from outbox where dataset='test'; delete from escalations where dataset='test'; delete from task_events where dataset='test';
  delete from tasks where dataset='test'; delete from center_sessions where dataset='test'; delete from centers where dataset='test';
  delete from academic_sessions where dataset='test'; delete from people where dataset='test'; delete from import_batches where dataset='test';
  return jsonb_build_object('ok',true);
end $$;

-- ---------- Lock down function execution ----------
revoke execute on all functions in schema public from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array[
    'ct_register(text)','ct_me(text)','ct_set_persona(text)','ct_board(text,uuid)','ct_task_detail(text,uuid)',
    'ct_complete(text,uuid,integer,text,text)','ct_set_block(text,uuid,boolean,text)','ct_reassign(text,uuid,text,text)','ct_reopen(text,uuid,text)',
    'ct_inbox(text)','ct_inbox_read(text)','ct_escalation_preview(text,uuid[])','ct_escalation_send(text,uuid[],text,jsonb,integer,boolean)','ct_escalation_log(text)',
    'ct_admin_overview()','ct_admin_user(uuid,boolean,boolean)','ct_admin_setting(text,jsonb)','ct_admin_holiday(date,text,boolean)','ct_admin_people(text)',
    'ct_admin_person(text,jsonb)','ct_admin_outbox(text,text,text)','ct_admin_audit(text)','ct_admin_run_now(text)',
    'ct_session_create(text,text,uuid,boolean,boolean)','ct_session_close(text,uuid)','ct_set_tag(text,uuid,text)','ct_activate(text,uuid,uuid[])',
    'ct_import_validate(text,jsonb)','ct_import_commit(text,jsonb,text,text)','ct_demo_reset()','ct_test_reset()'] loop
    execute 'grant execute on function '||f||' to authenticated';
  end loop;
end $$;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ---------- Scheduler (server-side; runs with every browser closed) ----------
select cron.unschedule(jobname) from cron.job where jobname='ct_tick';
select cron.schedule('ct_tick', '*/5 * * * *', 'select public.ct_tick()');
