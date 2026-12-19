-- One-click management escalation, reminders, daily 11 AM digest, scheduler

create or replace function ct_esc_build(p_ds text, p_tasks uuid[], p_initiator text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r record; out jsonb := '[]'; url text := ct_setting('app_url')#>>'{}'; lines text; wal text; n int; subj text; dup int;
begin
  for r in
    select t.owner_id, array_agg(t.id order by t.due_at) ids, count(*) n,
      string_agg(format('• %s (%s, %s) — %s | prev: %s | due %s IST | %s working hrs elapsed%s',
        c.name, cs.ctype, ss.name, s.name,
        coalesce((select string_agg(ct_pname(p_ds,x->>'by')||' '||ct_fmt((x->>'at')::timestamptz), '; ') from jsonb_array_elements(t.predecessors) x), 'workflow activation'),
        ct_fmt(t.due_at), round(wh_between(t.activated_at, now())/60.0,1),
        case when now() > t.due_at then ' ('||round((wh_between(t.activated_at, now())-s.sla_minutes)/60.0,1)||' hrs beyond SLA)' else '' end),
        E'\n' order by t.due_at) lines,
      string_agg(format('• %s — %s (%s)', c.name, s.name, wh_label(wh_between(t.activated_at, now()), s.sla_minutes)), E'\n' order by t.due_at) walines,
      (select count(*) from escalations es where es.dataset=p_ds and es.created_at > now() - interval '24 hours' and es.task_ids && array_agg(t.id)) dup
    from tasks t join stages s on s.code=t.stage join center_sessions cs on cs.id=t.cs_id
      join centers c on c.id=cs.center_id join academic_sessions ss on ss.id=cs.session_id
    where t.id = any(p_tasks) and t.dataset=p_ds and t.status='active'
    group by t.owner_id
  loop
    subj := 'Action required: '||r.n||' pending Study Center task'||case when r.n>1 then 's' else '' end||' — '||ct_pname(p_ds, r.owner_id);
    out := out || jsonb_build_object('recipient_id', r.owner_id, 'recipient_name', ct_pname(p_ds, r.owner_id),
      'email', (select email from people where dataset=p_ds and id=r.owner_id),
      'whatsapp', (select whatsapp from people where dataset=p_ds and id=r.owner_id),
      'task_ids', to_jsonb(r.ids), 'count', r.n, 'recent_escalations', r.dup,
      'subject', subj,
      'email_body', 'Hi '||ct_first(ct_pname(p_ds,r.owner_id))||E',\n\nThe following Study Center task'||case when r.n>1 then 's are' else ' is' end||E' pending with you and need'||case when r.n>1 then '' else 's' end||E' action today:\n\n'||r.lines||
         E'\n\nPlease complete and mark Done here: '||url||E'#mytasks\n\nRegards,\n'||ct_pname(p_ds,p_initiator)||E'\n(sent via Motion Academic Year Readiness Tower)',
      'wa_body', 'Hi '||ct_first(ct_pname(p_ds,r.owner_id))||', action required on '||r.n||' pending Study Center task'||case when r.n>1 then 's' else '' end||E':\n'||r.walines||E'\nPlease mark Done: '||url||E'#mytasks\n— '||ct_pname(p_ds,p_initiator));
  end loop;
  return out;
end $$;

create or replace function ct_escalation_preview(p_ds text, p_tasks uuid[]) returns jsonb
language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); active_ids uuid[];
begin
  perform ct_require(ctx, (ctx->>'escalate')::boolean, 'Escalation is available to authorized management only.');
  select array_agg(id) into active_ids from tasks where id = any(p_tasks) and dataset=p_ds and status='active';
  return jsonb_build_object('messages', ct_esc_build(p_ds, p_tasks, ctx->>'pid'),
    'selected', coalesce(array_length(p_tasks,1),0), 'actionable', coalesce(array_length(active_ids,1),0),
    'omitted', coalesce(array_length(p_tasks,1),0) - coalesce(array_length(active_ids,1),0),
    'channels', ct_setting('channels'), 'dataset', p_ds);
end $$;

-- p_edits: {recipient_id: {subject, email_body, wa_body}}; p_expected: number of actionable tasks shown in preview
create or replace function ct_escalation_send(p_ds text, p_tasks uuid[], p_channel text, p_edits jsonb, p_expected int, p_follow_up boolean default false)
returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds); msgs jsonb; m jsonb; eid bigint; chans text[]; res jsonb := '[]'; active_ids uuid[]; dupn int; e jsonb;
begin
  perform ct_require(ctx, (ctx->>'escalate')::boolean, 'Escalation is available to authorized management only.');
  if p_channel not in ('email','whatsapp','both') then raise exception 'Choose Email, WhatsApp or Both'; end if;
  select array_agg(id) into active_ids from tasks where id = any(p_tasks) and dataset=p_ds and status='active';
  if coalesce(array_length(active_ids,1),0) = 0 then return jsonb_build_object('ok',false,'status','nothing','message','All selected tasks are already completed — nothing to send.'); end if;
  if p_expected is not null and array_length(active_ids,1) <> p_expected then
    return jsonb_build_object('ok',false,'status','changed','message','Selection changed since preview: '||array_length(active_ids,1)||' task(s) still actionable (was '||p_expected||'). Review the preview again.');
  end if;
  select count(*) into dupn from escalations es where es.dataset=p_ds and es.created_at > now()-interval '24 hours' and es.task_ids && active_ids;
  if dupn > 0 and not p_follow_up then
    return jsonb_build_object('ok',false,'status','duplicate','message','Some of these tasks were already escalated in the last 24 hours. Send again as an intentional follow-up?');
  end if;
  msgs := ct_esc_build(p_ds, active_ids, ctx->>'pid');
  chans := case p_channel when 'both' then array['email','whatsapp','inapp'] when 'email' then array['email','inapp'] else array['whatsapp','inapp'] end;
  insert into escalations(dataset, initiator_id, initiator_login, recipient_ids, task_ids, channel, content, is_follow_up)
    values (p_ds, coalesce(ctx->>'pid','sysadmin'), ctx->>'login',
      (select array_agg(x->>'recipient_id') from jsonb_array_elements(msgs) x), active_ids, p_channel, coalesce(p_edits,'{}'), p_follow_up)
    returning id into eid;
  for m in select * from jsonb_array_elements(msgs) loop
    e := coalesce(p_edits -> (m->>'recipient_id'), '{}');
    perform ct_enqueue(p_ds, 'escalation', 'esc:'||eid||':'||(m->>'recipient_id'), m->>'recipient_id',
      coalesce(e->>'subject', m->>'subject'), coalesce(e->>'email_body', m->>'email_body'), coalesce(e->>'wa_body', m->>'wa_body'),
      array(select jsonb_array_elements_text(m->'task_ids')::uuid), chans, eid);
  end loop;
  insert into task_events(dataset, task_id, cs_id, event, actor_id, actor_login, detail)
    select p_ds, t.id, t.cs_id, 'escalated', ctx->>'pid', ctx->>'login', jsonb_build_object('escalation_id',eid,'channel',p_channel,'follow_up',p_follow_up)
    from tasks t where t.id = any(active_ids);
  perform ct_audit(p_ds,'escalation_send','escalation',eid::text, jsonb_build_object('tasks',array_length(active_ids,1),'channel',p_channel));
  select coalesce(jsonb_agg(jsonb_build_object('recipient',recipient_id,'channel',channel,'status',status,'addr_present',recipient_addr is not null and recipient_addr<>'','test',is_test)),'[]')
    into res from outbox where escalation_id=eid and channel<>'inapp';
  return jsonb_build_object('ok',true,'escalation_id',eid,'deliveries',res,
    'omitted', coalesce(array_length(p_tasks,1),0)-array_length(active_ids,1));
end $$;

create or replace function ct_escalation_log(p_ds text) returns jsonb language plpgsql security definer set search_path=public as $$
declare ctx jsonb := ct_ctx(p_ds);
begin
  perform ct_require(ctx, (ctx->>'escalate')::boolean or (ctx->>'sysadmin')::boolean, 'Management only.');
  return (select coalesce(jsonb_agg(jsonb_build_object('id',es.id,'by',es.initiator_id,'login',es.initiator_login,'to',es.recipient_ids,'tasks',cardinality(es.task_ids),
     'open', (select count(*) from tasks t where t.id=any(es.task_ids) and t.status='active'),
     'channel',es.channel,'follow_up',es.is_follow_up,'at',es.created_at,'resolved',es.resolved_at,
     'deliveries',(select jsonb_agg(jsonb_build_object('to',o.recipient_id,'ch',o.channel,'status',o.status,'test',o.is_test)) from outbox o where o.escalation_id=es.id and o.channel<>'inapp')) order by es.created_at desc),'[]')
   from escalations es where es.dataset=p_ds);
end $$;

-- Mark escalations resolved once none of their tasks is still active (called by scheduler)
create or replace function ct_resolve_escalations() returns int language sql security definer set search_path=public as $$
  with u as (update escalations es set resolved_at=now() where resolved_at is null
    and not exists (select 1 from tasks t where t.id=any(es.task_ids) and t.status='active') returning 1)
  select count(*)::int from u;
$$;

-- ---------- Reminders ----------
create or replace function ct_run_reminders() returns jsonb language plpgsql security definer set search_path=public as $$
declare cfg jsonb := ct_setting('reminders'); t record; n_app int:=0; n_br int:=0; n_daily int:=0; el numeric; url text := ct_setting('app_url')#>>'{}';
  today date := (now() at time zone 'Asia/Kolkata')::date; r record; cal jsonb := ct_cal();
begin
  for t in select tk.*, s.sla_minutes, s.name sname, c.name cname, ss.status sess_status
           from tasks tk join stages s on s.code=tk.stage join center_sessions cs on cs.id=tk.cs_id
           join centers c on c.id=cs.center_id join academic_sessions ss on ss.id=cs.session_id
           where tk.status='active' and tk.owner_id is not null and ss.status='active' loop
    el := wh_between(t.activated_at, now());
    if el >= t.sla_minutes - coalesce((cfg->>'approaching_minutes')::int,60) and el <= t.sla_minutes then
      n_app := n_app + ct_enqueue(t.dataset,'reminder','rem-approach:'||t.id||':'||t.activation_no||':'||t.owner_id, t.owner_id,
        'Reminder: '||t.sname||' due soon — '||t.cname,
        'Hi '||ct_first(ct_pname(t.dataset,t.owner_id))||', '||t.sname||' for '||t.cname||' is due at '||ct_fmt(t.due_at)||' IST (about 1 working hour left). Please mark Done when completed: '||url||'#cs='||t.cs_id,
        'Reminder: '||t.sname||' for '||t.cname||' due '||ct_fmt(t.due_at)||' IST. Mark Done: '||url||'#cs='||t.cs_id, array[t.id]);
    elsif el > t.sla_minutes and coalesce((cfg->>'after_breach')::boolean,true) then
      n_br := n_br + ct_enqueue(t.dataset,'reminder','rem-breach:'||t.id||':'||t.activation_no||':'||t.owner_id, t.owner_id,
        'Overdue: '||t.sname||' — '||t.cname,
        'Hi '||ct_first(ct_pname(t.dataset,t.owner_id))||', '||t.sname||' for '||t.cname||' crossed its 4-working-hour SLA (due '||ct_fmt(t.due_at)||' IST). Please complete it and mark Done: '||url||'#cs='||t.cs_id,
        'Overdue: '||t.sname||' for '||t.cname||' (due '||ct_fmt(t.due_at)||' IST). Mark Done: '||url||'#cs='||t.cs_id, array[t.id]);
    end if;
  end loop;
  -- consolidated daily overdue list, working days only, after configured time
  if coalesce((cfg->>'daily_overdue_list')::boolean,true) and ct_is_workday(today, cal)
     and (now() at time zone 'Asia/Kolkata')::time >= coalesce(cfg->>'daily_overdue_time','11:30')::time then
    for r in select tk.dataset, tk.owner_id, array_agg(tk.id) ids, count(*) n,
               string_agg('• '||c.name||' — '||s.name||' ('||wh_label(wh_between(tk.activated_at, now()), s.sla_minutes)||')', E'\n' order by tk.due_at) lines
             from tasks tk join stages s on s.code=tk.stage join center_sessions cs on cs.id=tk.cs_id join centers c on c.id=cs.center_id
             join academic_sessions ss on ss.id=cs.session_id
             where tk.status='active' and ss.status='active' and tk.owner_id is not null and now() > tk.due_at
             group by tk.dataset, tk.owner_id loop
      n_daily := n_daily + ct_enqueue(r.dataset,'reminder','rem-daily:'||today||':'||r.owner_id, r.owner_id,
        'Your overdue Study Center tasks ('||r.n||') — '||to_char(today,'DD Mon'),
        'Hi '||ct_first(ct_pname(r.dataset,r.owner_id))||E', these tasks are overdue:\n'||r.lines||E'\nOpen My Tasks: '||url||'#mytasks',
        'Overdue today ('||r.n||E'):\n'||r.lines||E'\nMy Tasks: '||url||'#mytasks', r.ids);
    end loop;
  end if;
  return jsonb_build_object('approaching',n_app,'breach',n_br,'daily',n_daily);
end $$;

-- ---------- Daily digest ----------
create or replace function ct_digest_text(p_ds text, p_session uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare tot int; done int; inprog int; ord_done int; ord_pend int; act int; ovd int; crit int; today_done int; since_done int; blk int; unres int;
  oldest record; bott record; dept text; ppl text; v_sess text; url text := ct_setting('app_url')#>>'{}'; last_dg timestamptz; top text;
begin
  select name into v_sess from academic_sessions where id=p_session;
  select count(*), count(*) filter (where workflow_status='completed'), count(*) filter (where workflow_status='in_progress')
    into tot, done, inprog from center_sessions where session_id=p_session;
  select count(*) filter (where t.status='completed'), count(*) filter (where t.status in ('waiting','active'))
    into ord_done, ord_pend from tasks t join center_sessions cs on cs.id=t.cs_id where cs.session_id=p_session and t.stage='ORDER';
  select count(*) filter (where t.status='active'), count(*) filter (where t.status='active' and now()>t.due_at),
         count(*) filter (where t.status='active' and wh_between(t.activated_at, now()) >= greatest(s.sla_minutes + 1, 420)),
         count(*) filter (where t.status='active' and t.blocked)
    into act, ovd, crit, blk from tasks t join stages s on s.code=t.stage join center_sessions cs on cs.id=t.cs_id where cs.session_id=p_session;
  select max(created_at) into last_dg from outbox where dataset=p_ds and kind='digest' and channel='email' and created_at < now() - interval '1 hour';
  select count(*) filter (where t.completed_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
         count(*) filter (where t.completed_at >= coalesce(last_dg, now()-interval '1 day'))
    into today_done, since_done from tasks t join center_sessions cs on cs.id=t.cs_id where cs.session_id=p_session and t.status='completed';
  select count(*) into unres from escalations es where es.dataset=p_ds and es.resolved_at is null;
  select c.name cname, s.name sname, t.owner_id, wh_between(t.activated_at, now()) el, s.sla_minutes into oldest
    from tasks t join stages s on s.code=t.stage join center_sessions cs on cs.id=t.cs_id join centers c on c.id=cs.center_id
    where cs.session_id=p_session and t.status='active' and now()>t.due_at order by t.due_at asc limit 1;
  select s.name, count(*) n into bott from tasks t join stages s on s.code=t.stage join center_sessions cs on cs.id=t.cs_id
    where cs.session_id=p_session and t.status='active' group by s.name order by count(*) desc limit 1;
  select string_agg(department||': '||n, ' | ' order by n desc) into dept from (
    select s.department, count(*) n from tasks t join stages s on s.code=t.stage join center_sessions cs on cs.id=t.cs_id
    where cs.session_id=p_session and t.status='active' group by s.department) q;
  select string_agg(ct_pname(p_ds, owner_id)||' '||n||case when o>0 then ' ('||o||' overdue)' else '' end, ', ' order by o desc, n desc) into ppl from (
    select t.owner_id, count(*) n, count(*) filter (where now()>t.due_at) o from tasks t join center_sessions cs on cs.id=t.cs_id
    where cs.session_id=p_session and t.status='active' group by t.owner_id) q;
  select string_agg(format('%s. %s — %s — %s (%s)', rn, cname, sname, ct_pname(p_ds, owner_id), wh_label(el, sla)), E'\n') into top from (
    select row_number() over (order by t.due_at) rn, c.name cname, s.name sname, t.owner_id, wh_between(t.activated_at, now()) el, s.sla_minutes sla
    from tasks t join stages s on s.code=t.stage join center_sessions cs on cs.id=t.cs_id join centers c on c.id=cs.center_id
    where cs.session_id=p_session and t.status='active' and now()>t.due_at order by t.due_at limit 15) q;
  return jsonb_build_object(
    'subject', 'Study Center status — '||to_char(now() at time zone 'Asia/Kolkata','DD Mon YYYY')||' 11 AM digest ('||v_sess||')',
    'email', format(E'Session %s\nStudy Centers: %s total | %s complete | %s in progress | %s not started\nStudy Material Orders: %s completed | %s pending\nTasks completed today: %s | since previous report: %s\nAction required: %s tasks | Overdue: %s | Critical (1+ working day over SLA): %s | Blocked: %s\nOldest overdue: %s\nBottleneck stage: %s\nPending by department: %s\nPending by person: %s\nUnresolved escalations: %s\n\nTop overdue tasks:\n%s\n\nOpen dashboard: %s#dashboard',
      v_sess, tot, done, inprog, tot-done-inprog, ord_done, ord_pend, today_done, since_done, act, ovd, crit, blk,
      coalesce(oldest.cname||' — '||oldest.sname||' — '||ct_pname(p_ds,oldest.owner_id)||' — '||round(oldest.el/60.0,1)||' working hrs ('||wh_label(oldest.el, oldest.sla_minutes)||')','none'),
      coalesce(bott.name||' ('||bott.n||' open)','none'), coalesce(dept,'none'), coalesce(ppl,'none'), unres, coalesce(top,'none'), url),
    'wa', format(E'Study Center digest %s (%s)\nCenters %s: %s complete, %s in progress\nOrders: %s done, %s pending\nToday done: %s | Action req: %s | Overdue: %s | Critical: %s\nOldest: %s\nBottleneck: %s\nDashboard: %s#dashboard',
      to_char(now() at time zone 'Asia/Kolkata','DD Mon'), v_sess, tot, done, inprog, ord_done, ord_pend, today_done, act, ovd, crit,
      coalesce(oldest.cname||' – '||oldest.sname||' – '||ct_pname(p_ds,oldest.owner_id)||' ('||wh_label(oldest.el, oldest.sla_minutes)||')','none'),
      coalesce(bott.name,'none'), url));
end $$;

create or replace function ct_run_digest(p_force boolean default false) returns jsonb language plpgsql security definer set search_path=public as $$
declare cfg jsonb := ct_setting('digest'); ist timestamp := now() at time zone 'Asia/Kolkata'; today date := ist::date;
  ds text; sess uuid; d jsonb; rc text; n int := 0; rcpts text[];
begin
  if not p_force then
    if ist::time < coalesce(cfg->>'time','11:00')::time then return jsonb_build_object('skipped','before digest time'); end if;
    if extract(dow from today)=0 and not coalesce((cfg->>'include_sunday')::boolean,true) then return jsonb_build_object('skipped','sunday off'); end if;
  end if;
  foreach ds in array array['demo','live'] loop
    select id into sess from academic_sessions where dataset=ds and status='active' order by is_default desc, created_at desc limit 1;
    if sess is null then continue; end if;
    if ds='demo' then
      select array_agg(id) into rcpts from people where dataset='demo' and role='management' and can_escalate and active;
    else
      select array_agg(x) into rcpts from jsonb_array_elements_text(coalesce(cfg->'recipients','[]')) x;
    end if;
    if rcpts is null then continue; end if;
    d := ct_digest_text(ds, sess);
    foreach rc in array rcpts loop
      n := n + ct_enqueue(ds, 'digest', 'digest:'||today||':'||rc, rc, d->>'subject', d->>'email', d->>'wa', null);
    end loop;
  end loop;
  return jsonb_build_object('enqueued', n, 'date', today);
end $$;

-- Scheduler entry point (pg_cron, every 5 minutes; also catches up after downtime)
create or replace function ct_tick() returns jsonb language plpgsql security definer set search_path=public as $$
declare rid bigint; r jsonb; d jsonb; e int;
begin
  insert into scheduler_runs(job) values ('tick') returning id into rid;
  begin r := ct_run_reminders(); exception when others then r := jsonb_build_object('error',sqlerrm); end;
  begin d := ct_run_digest(false); exception when others then d := jsonb_build_object('error',sqlerrm); end;
  begin e := ct_resolve_escalations(); exception when others then e := -1; end;
  update scheduler_runs set finished_at=now(), ok = not (r ? 'error' or d ? 'error' or e < 0),
    detail=jsonb_build_object('reminders',r,'digest',d,'escalations_resolved',e) where id=rid;
  delete from scheduler_runs where started_at < now() - interval '30 days';
  return jsonb_build_object('reminders',r,'digest',d);
end $$;
