/* Views: dashboard, tracker, my tasks, escalations, reports, activity */
'use strict';

function taskMatches(t, s, f) {
  if (t.status !== 'active') return false;
  if (f.stage && s !== f.stage) return false;
  if (f.owner && t.owner !== f.owner) return false;
  if (f.dept && DEPT[s] !== f.dept) return false;
  const st = tstate(t);
  if (f.sla === 'ok' && st !== 'ok') return false;
  if (f.sla === 'overdue_any' && !['ovd', 'crit'].includes(st)) return false;
  if (f.sla === 'ovd' && st !== 'ovd') return false;
  if (f.sla === 'crit' && st !== 'crit') return false;
  if (f.aging) { const e = t.elapsed, b = AGING.find(a => a.k === f.aging); if (!b || !b.test(e, t.sla)) return false; }
  if (f.blocked && !t.blocked) return false;
  return true;
}
const AGING = [
  { k: 'within', l: 'Within SLA', test: (e, s) => e <= s },
  { k: 'o45', l: 'Overdue (4–5 h)', test: (e, s) => e > s && e < 300 },
  { k: 'h5', l: '5–6 hours', test: (e, s) => e > s && e >= 300 && e < 420 },
  { k: 'd1', l: '1 day', test: (e, s) => e > s && e >= 420 && e < 840 },
  { k: 'd2', l: '2–4 days', test: (e, s) => e > s && e >= 840 && e < 1960 },
  { k: 'd5', l: '5+ days', test: (e, s) => e > s && e >= 1960 }
];
function filterRows(f = S.filters) {
  const q = (f.q || '').toLowerCase().trim();
  const taskLevel = f.stage || f.owner || f.dept || f.sla || f.aging || f.blocked;
  return rows().filter(r => {
    if (q && !(r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q) || (r.city || '').toLowerCase().includes(q))) return false;
    if (f.ctype && r.ctype !== f.ctype) return false;
    if (f.tag && r.tag !== f.tag) return false;
    if (f.wf && r.wf !== f.wf) return false;
    if (f.order === 'done' && r.tasks.ORDER?.status !== 'completed') return false;
    if (f.order === 'pending' && (!r.tasks.ORDER || r.tasks.ORDER.status === 'completed')) return false;
    if (f.esc && !r.open_escalations) return false;
    if (f.anyowner && ![r.ops, r.csm, r.roy, r.kits, r.sets].includes(f.anyowner)) return false;
    if (taskLevel && !STAGES.some(s => r.tasks[s] && taskMatches(r.tasks[s], s, f))) return false;
    return true;
  });
}
function riskSort(a, b) { const ia = rowInfo(a), ib = rowInfo(b); return (ib.worst.rank - ia.worst.rank) || (ib.maxEl - ia.maxEl) || a.code.localeCompare(b.code); }
function drill(f) { go('tracker', f); }
const FLABEL = { q: 'Search', ctype: 'Type', tag: 'Tag', wf: 'Workflow', stage: 'Open at', owner: 'With', dept: 'Department', sla: 'Timing', aging: 'Time open', blocked: 'Blocked', esc: 'Followed up', order: 'Order', anyowner: 'Mapped to' };
function fval(k, v) { if (k === 'stage') return SN[v]; if (k === 'owner' || k === 'anyowner') return pname(v); if (k === 'sla') return { ok: 'Within SLA', overdue_any: 'Overdue (all)', ovd: 'Overdue < 1 day', crit: '≥ 1 working day' }[v]; if (k === 'aging') return AGING.find(a => a.k === v)?.l; if (k === 'wf') return { not_started: 'Not started', in_progress: 'In progress', completed: 'Complete' }[v]; if (v === true) return 'Yes'; return v; }

/* ---------------- Dashboard ---------------- */
function viewDashboard(v) {
  const R = rows(), T = allTasks(), act = T.filter(t => t.status === 'active');
  const centers = R.length, comp = R.filter(r => r.wf === 'completed').length, inprog = R.filter(r => r.wf === 'in_progress').length, ns = R.filter(r => r.wf === 'not_started').length;
  const ovd = act.filter(t => t.elapsed > t.sla), crit = act.filter(t => tstate(t) === 'crit');
  const ordDone = R.filter(r => r.tasks.ORDER?.status === 'completed').length;
  const doneT = T.filter(t => t.status === 'completed'), within = doneT.filter(t => t.elapsed <= t.sla).length;
  const withinPct = doneT.length ? Math.round(within * 100 / doneT.length) : 0;
  const centersOvd = new Set(ovd.map(t => t.row.cs_id)).size;
  const unresolvedEsc = R.reduce((a, r) => a + (r.open_escalations ? 1 : 0), 0);
  const k = (val, l, s, f, cls = '') => `<button class="kpi ${cls}" data-f='${esc(JSON.stringify(f))}'><div class="v">${val}</div><div class="l">${l}</div>${s ? `<div class="s">${s}</div>` : ''}</button>`;
  const viewNote = S.me.view_all ? '' : `<div class="note info">You see the Study Centers assigned to you (${esc(ROLE_NAME[S.me.role] || '')}).</div>`;
  let html = viewNote + `<div class="kpis">
    ${k(centers, 'Study Centers', `${R.filter(r => r.ctype === 'Study Center').length} Study Center · ${R.filter(r => r.ctype === 'SIP').length} SIP`, {})}
    ${k(R.filter(r => r.tag === 'New').length + ' / ' + R.filter(r => r.tag === 'Old').length, 'New / Old', 'center count', {})}
    ${k(comp, 'Complete', `${centers ? Math.round(comp * 100 / centers) : 0}% of centers`, { wf: 'completed' }, 'grn')}
    ${k(inprog, 'In progress', ns ? `${ns} not started` : 'center count', { wf: 'in_progress' })}
    ${k(ordDone, 'Orders complete', `${centers - ordDone} pending (centers)`, { order: 'done' }, 'grn')}
    ${k(act.length, 'Action required', 'task count (open, actionable)', { _act: true })}
    ${k(ovd.length, 'Overdue tasks', `across ${centersOvd} centers`, { sla: 'overdue_any' }, 'amb')}
    ${k(crit.length, '≥ 1 working day', 'critical task count', { sla: 'crit' }, 'red')}
    ${k(withinPct + '%', 'Completed within SLA', `${within} of ${doneT.length} completed tasks`, {})}
    ${k(act.filter(t => t.blocked).length, 'Blocked', 'task count (SLA keeps running)', { blocked: true })}
    ${k(unresolvedEsc, 'Centers with open follow-up', 'still actionable', { esc: true }, '')}
  </div>`;
  // funnel
  const fun = STAGES.map(s => { const ts = T.filter(t => t.stage === s); return { s, done: ts.filter(t => t.status === 'completed' || t.na_marked).length, act: ts.filter(t => t.status === 'active').length, ov: ts.filter(t => t.status === 'active' && t.elapsed > t.sla).length, wait: ts.filter(t => t.status === 'waiting').length, na: ts.filter(t => t.status === 'na' && !t.na_marked).length, appl: ts.filter(t => t.status !== 'na' || t.na_marked).length }; });
  const maxAct = Math.max(1, ...fun.map(f => f.act));
  const bott = fun.slice().sort((a, b) => b.act - a.act)[0];
  html += `<div class="grid g2"><div class="card"><h3>Stage pipeline <small>task counts · click to drill down</small></h3><div class="funnel">
    ${fun.map(f => `<div class="row" data-f='${JSON.stringify({ stage: f.s })}'><div><b>${SN[f.s]}</b><div class="small mut">${f.done}/${f.appl} done${f.na ? ` · ${f.na} N/A` : ''}</div></div>
      <div class="bar" title="Done ${f.done} · Pending ${f.act} · Waiting ${f.wait}"><i style="width:${f.appl ? f.done * 100 / f.appl : 0}%;background:var(--g)"></i><i style="width:${f.appl ? (f.act - f.ov) * 100 / f.appl : 0}%;background:#9CA3AF"></i><i style="width:${f.appl ? f.ov * 100 / f.appl : 0}%;background:#E8A23A"></i></div>
      <div class="small right"><b>${f.act}</b> pending${f.ov ? ` · <span style="color:var(--a)">${f.ov} overdue</span>` : ''}</div></div>`).join('')}
    </div><div class="small mut" style="margin-top:8px">Bottleneck: <b>${bott && bott.act ? SN[bott.s] + ' (' + bott.act + ' pending)' : 'none'}</b> · Waiting tasks are not counted against owners.</div></div>`;
  // aging distribution
  const ag = AGING.map(a => ({ ...a, n: act.filter(t => a.test(t.elapsed, t.sla)).length })); const maxAg = Math.max(1, ...ag.map(a => a.n));
  html += `<div class="card"><h3>Aging of pending tasks <small>working hours · 7 h = 1 day</small></h3>
    ${ag.map((a, i) => `<div class="funnel"><div class="row" data-f='${JSON.stringify({ aging: a.k })}' style="grid-template-columns:130px 1fr 50px"><span>${a.l}</span><div class="bar"><i style="width:${a.n * 100 / maxAg}%;background:${i === 0 ? '#9CA3AF' : i === 1 ? '#E8A23A' : i === 2 ? '#D97706' : '#DC2626'}"></i></div><b class="right">${a.n}</b></div></div>`).join('')}
    <h3 style="margin-top:14px">Department accountability <small>pending tasks</small></h3>
    <table class="mx"><tr><th>Department</th><th>Pending</th><th>Overdue</th><th>≥1 day</th><th>Blocked</th></tr>
    ${['Marketing & Sales', 'Operations', 'Finance'].map(d => { const a = act.filter(t => DEPT[t.stage] === d); return `<tr><td>${d}</td><td class="c" data-f='${JSON.stringify({ dept: d })}'>${a.length}</td><td class="c ${a.some(t => t.elapsed > t.sla) ? 'o' : ''}" data-f='${JSON.stringify({ dept: d, sla: 'overdue_any' })}'>${a.filter(t => t.elapsed > t.sla).length}</td><td class="c" data-f='${JSON.stringify({ dept: d, sla: 'crit' })}'>${a.filter(t => tstate(t) === 'crit').length}</td><td class="c" data-f='${JSON.stringify({ dept: d, blocked: true })}'>${a.filter(t => t.blocked).length}</td></tr>`; }).join('')}</table></div></div>`;
  // individual accountability matrix
  const owners = [...new Set(act.map(t => t.owner))].sort((a, b) => act.filter(t => t.owner === b && t.elapsed > t.sla).length - act.filter(t => t.owner === a && t.elapsed > t.sla).length);
  html += `<div class="card" style="margin-top:12px"><h3>Individual accountability <small>pending / overdue tasks per person and stage · click a number to see the tasks</small></h3><div style="overflow:auto"><table class="mx"><tr><th>Person</th><th>Role</th>${STAGES.map(s => `<th>${SHORT[s]}</th>`).join('')}<th>Total</th><th>Overdue</th><th>Oldest</th>${S.me.escalate ? '<th></th>' : ''}</tr>
   ${owners.map(o => { const a = act.filter(t => t.owner === o), od = a.filter(t => t.elapsed > t.sla), oldest = a.reduce((m, t) => Math.max(m, t.elapsed), 0);
     return `<tr><td><b>${esc(pname(o))}</b></td><td class="small mut">${esc(ROLE_NAME[S.board.people[o]?.role] || '')}</td>${STAGES.map(s => { const n = a.filter(t => t.stage === s), no = n.filter(t => t.elapsed > t.sla).length; return `<td class="c" data-f='${JSON.stringify({ owner: o, stage: s })}'>${n.length ? `${n.length}${no ? ` <span class="o">(${no})</span>` : ''}` : '<span class="mut">·</span>'}</td>`; }).join('')}
     <td class="c" data-f='${JSON.stringify({ owner: o })}'><b>${a.length}</b></td><td class="c ${od.length ? 'o' : ''}" data-f='${JSON.stringify({ owner: o, sla: 'overdue_any' })}'>${od.length}</td><td class="small">${oldest > 240 ? agingLabel(oldest, 240) : dur(oldest)}</td>
     ${S.me.escalate ? `<td>${od.length ? `<button class="btn sm" data-esc="${o}">Follow up</button>` : ''}</td>` : ''}</tr>`; }).join('') || `<tr><td colspan="12" class="mut">No pending tasks.</td></tr>`}</table></div></div>`;
  // oldest tasks + escalations
  const oldest = act.filter(t => t.elapsed > t.sla).sort((a, b) => b.elapsed - a.elapsed).slice(0, 10);
  html += `<div class="grid g2" style="margin-top:12px"><div class="card"><h3>Oldest overdue tasks</h3><div class="list">${oldest.map(t => `<div class="li" data-cs="${t.row.cs_id}" style="cursor:pointer"><div class="t"><b>${esc(t.row.name)}</b><span>${SN[t.stage]} · ${esc(pname(t.owner))} · due ${fmt(t.due_at)}</span></div>${capHtml(t)}</div>`).join('') || '<p class="mut">Nothing overdue. 🎉</p>'}</div></div>
    <div class="card"><h3>Centers with open follow-ups</h3><div class="list">${R.filter(r => r.open_escalations).slice(0, 10).map(r => { const ri = rowInfo(r); return `<div class="li" data-cs="${r.cs_id}" style="cursor:pointer"><div class="t"><b>${esc(r.name)}</b><span>${ri.active.map(s => SN[s]).join(', ')} · ${ri.owners.map(pname).join(', ')}</span></div>${ri.worst.t ? capHtml(ri.worst.t, true) : ''}</div>`; }).join('') || '<p class="mut">No open escalations.</p>'}</div></div></div>
    <p class="small mut" style="margin-top:10px">Figures are calculated live from task records (${esc(S.ds)} data, session ${esc((S.me.sessions || []).find(s => s.id === S.session)?.name || '')}). Center counts and task counts are labelled separately — parallel settlement tasks are never double-counted as centers. Working hours: Mon–Sat 11:00–18:00 IST.</p>`;
  v.innerHTML = html;
  v.querySelectorAll('[data-f]').forEach(el => el.onclick = () => drill(JSON.parse(el.dataset.f)));
  v.querySelectorAll('[data-cs]').forEach(el => el.onclick = () => openCenter(el.dataset.cs));
  v.querySelectorAll('[data-esc]').forEach(el => el.onclick = e => { e.stopPropagation(); escalate(act.filter(t => t.owner === el.dataset.esc && t.elapsed > t.sla).map(t => t.id)); });
}

/* Tracker: see js/tracker.js */

/* ---------------- My Tasks ---------------- */
function viewMyTasks(v) {
  const me = S.me.pid;
  if (!me) { v.innerHTML = `<div class="note">${S.ds === 'demo' ? 'You are in admin view without a demo persona. Choose a persona at the top (for example “Demo POC Asha”) to see that person’s checklist — permissions are enforced on the server.' : 'Your login is not linked to a stakeholder in the Live directory yet. The system admin links it in Administration › People (login email).'}</div>`; return; }
  const T = allTasks(), isFin = S.me.role === 'finance';
  const mine = T.filter(t => t.status === 'active' && (t.owner === me || (isFin && DEPT[t.stage] === 'Finance' && S.showTeam)));
  mine.sort((a, b) => { const ra = { crit: 3, ovd: 2, ok: 1 }[tstate(a)], rb = { crit: 3, ovd: 2, ok: 1 }[tstate(b)]; return (rb - ra) || (b.elapsed - a.elapsed); });
  const next = T.filter(t => t.status === 'waiting' && t.owner === me);
  const doneToday = T.filter(t => t.status === 'completed' && t.completed_by === me && new Date(t.completed_at).toDateString() === new Date().toDateString());
  const undoable = T.filter(t => t.can_undo);
  const ov = mine.filter(t => t.elapsed > t.sla).length;
  v.innerHTML = `<div class="kpis"><div class="kpi"><div class="v">${mine.length}</div><div class="l">Actionable now</div></div><div class="kpi ${ov ? 'amb' : ''}"><div class="v">${ov}</div><div class="l">Overdue</div></div><div class="kpi"><div class="v">${next.length}</div><div class="l">Coming next (waiting)</div></div><div class="kpi grn"><div class="v">${doneToday.length}</div><div class="l">Done today</div></div></div>
   ${isFin ? `<div class="fbar"><label class="chip"><input type="checkbox" id="team" ${S.showTeam ? 'checked' : ''}> Include Finance peer's tasks (backup cover — your name is recorded as the completer)</label></div>` : ''}
   ${undoable.length ? `<div class="card" style="margin-bottom:12px"><h3>Just ticked <small>you can undo for 10 minutes</small></h3><div class="list">${undoable.map(t => `<div class="li"><div class="t"><b>${SN[t.stage]} — ${esc(t.row.name)}</b><span>Ticked ${fmt(t.completed_at)}</span></div><button class="btn sm" onclick="undoDone('${t.id}')">↶ Undo</button></div>`).join('')}</div></div>` : ''}
   <div class="card"><h3>Checklist <small>highest risk first</small></h3><div class="list">
   ${mine.map(t => { const nx = { FEES: 'WEB', WEB: 'PROG', PROG: 'ROY', KITS: 'ORDER', SETS: 'ORDER' }[t.stage];
     const pr = t.predecessors;
     return `<div class="li"><input type="checkbox" class="mtd" data-id="${t.id}" data-v="${t.version}" style="width:20px;height:20px;accent-color:var(--tint)" aria-label="Mark Done" ${t.can_done ? '' : 'disabled'}>
      <div class="t" data-cs="${t.row.cs_id}" style="cursor:pointer"><b>${SN[t.stage]} — ${esc(t.row.name)}</b><span>${esc(t.row.ctype)} · ${esc(t.row.tag)} · due ${fmtFull(t.due_at)}${t.owner !== me ? ' · owner ' + esc(pname(t.owner)) : ''}${nx && t.row.tasks[nx] ? ' · next: ' + SN[nx] + (t.stage === 'PROG' ? ', Kits and Set Settlement' : '') : ''}</span></div>${capHtml(t)}</div>`; }).join('') || '<p class="mut">Nothing pending with you right now. ✓</p>'}</div></div>
   ${next.length ? `<div class="card" style="margin-top:12px"><h3>Coming next <small>waiting for an earlier stage — not counted against you</small></h3><div class="list">${next.slice(0, 60).map(t => `<div class="li">${t.can_done ? `<input type="checkbox" class="mtd" data-id="${t.id}" data-v="${t.version}" style="width:20px;height:20px;accent-color:var(--tint)" aria-label="Already done? Tick it" title="Already done? You can tick it now">` : ''}<div class="t" data-cs="${t.row.cs_id}" style="cursor:pointer"><b>${SN[t.stage]} — ${esc(t.row.name)}</b><span>Waiting for ${esc(waitingFor(t.row, t.stage))} · already done? tick it</span></div><span class="cap wait">Waiting</span></div>`).join('')}</div></div>` : ''}`;
  v.querySelectorAll('.mtd').forEach(c => c.onchange = () => { if (c.checked) markDone(c.dataset.id, +c.dataset.v, c); });
  v.querySelectorAll('[data-cs]').forEach(el => el.onclick = () => openCenter(el.dataset.cs));
  if ($('#team')) $('#team').onchange = e => { S.showTeam = e.target.checked; render(); };
}

/* ---------------- Escalations ---------------- */
async function viewEscalations(v) {
  const act = allTasks().filter(t => t.status === 'active'), ovd = act.filter(t => t.elapsed > t.sla);
  const byOwner = {}; ovd.forEach(t => (byOwner[t.owner] = byOwner[t.owner] || []).push(t));
  v.innerHTML = `${S.ds !== 'live' ? '<div class="note info">Test mode: escalations from demo/test data show simulated delivery only.</div>' : ''}
   <div class="grid g2"><div class="card"><h3>Quick follow-up <small>pending tasks past their time, by person</small></h3><div class="list">
   ${Object.entries(byOwner).sort((a, b) => b[1].length - a[1].length).map(([o, ts]) => `<div class="li"><div class="t"><b>${esc(pname(o))}</b><span>${ts.length} overdue · oldest ${agingLabel(Math.max(...ts.map(t => t.elapsed)), 240)}</span></div>${S.me.escalate ? `<button class="btn sm pri" data-o="${o}">Preview & send</button>` : ''}</div>`).join('') || '<p class="mut">No overdue tasks.</p>'}</div>
   ${S.me.escalate && ovd.length ? `<button class="btn" id="allov" style="margin-top:10px">Follow up on all ${ovd.length} (one private message per owner)</button>` : ''}
   <p class="small mut">Tip: in the Task Tracker you can filter, tick rows and send one follow-up, or follow up from a Study Center's detail panel.</p></div>
   <div class="card"><h3>Follow-up log</h3><div id="elog" class="mut small">Loading…</div></div></div>`;
  v.querySelectorAll('[data-o]').forEach(b => b.onclick = () => escalate(byOwner[b.dataset.o].map(t => t.id)));
  if ($('#allov')) $('#allov').onclick = () => escalate(ovd.map(t => t.id));
  try {
    const log = await rpc('ct_escalation_log', { p_ds: S.ds });
    $('#elog').innerHTML = log.length ? `<div class="scroll"><table class="tbl"><tr><th>When</th><th>By</th><th>To</th><th>Tasks</th><th>Channel</th><th>Delivery</th><th>Follow-up</th></tr>${log.map(e => `<tr><td class="nowrap">${fmt(e.at)}</td><td>${esc(pname(e.by))}</td><td>${e.to.map(pname).map(esc).join(', ')}</td><td>${e.tasks}${e.open ? ` <span class="cap ovd">${e.open} open</span>` : ' <span class="cap done">resolved</span>'}</td><td>${esc(e.channel)}${e.follow_up ? ' (follow-up)' : ''}</td><td>${(e.deliveries || []).map(d => `<span class="cap ${d.status === 'simulated' ? 'info' : ['failed', 'no_contact'].includes(d.status) ? 'crit' : d.status === 'test_hold' ? 'ovd' : 'done'}" title="${esc(pname(d.to))}">${esc(d.ch)}: ${esc(d.status)}</span>`).join(' ')}</td><td>${e.open && S.me.escalate ? `<button class="btn sm" data-fu='${e.id}'>Follow up</button>` : ''}</td></tr>`).join('')}</table></div>` : 'No escalations yet.';
    $('#elog').querySelectorAll('[data-fu]').forEach(b => b.onclick = () => { const e = log.find(x => String(x.id) === b.dataset.fu); const ids = act.filter(t => e && e.to.includes(t.owner)).map(t => t.id); escalate(ids); });
  } catch (e) { $('#elog').textContent = e.message; }
}

/* ---------------- Reports ---------------- */
function viewReports(v) {
  const T = allTasks(), people = [...new Set(T.filter(t => t.owner).map(t => t.owner))];
  const rowsP = people.map(o => { const mine = T.filter(t => t.owner === o || t.completed_by === o); const done = T.filter(t => t.status === 'completed' && t.completed_by === o); const within = done.filter(t => t.elapsed <= t.sla).length; const act = T.filter(t => t.status === 'active' && t.owner === o);
    return { o, done: done.length, within, pct: done.length ? Math.round(within * 100 / done.length) : null, avg: done.length ? done.reduce((a, t) => a + t.elapsed, 0) / done.length : null, act: act.length, ovd: act.filter(t => t.elapsed > t.sla).length }; })
    .sort((a, b) => b.ovd - a.ovd);
  const stageRep = STAGES.map(s => { const done = T.filter(t => t.stage === s && t.status === 'completed'); return { s, n: done.length, within: done.filter(t => t.elapsed <= t.sla).length, avg: done.length ? done.reduce((a, t) => a + t.elapsed, 0) / done.length : null }; });
  v.innerHTML = `<div class="fbar"><button class="btn pri" id="x1">Export full tracker (.xlsx)</button><button class="btn" id="x2">Export (.csv)</button><button class="btn" id="x3">Export person SLA report (.xlsx)</button><button class="btn" onclick="window.print()">Print</button></div>
   <div class="grid g2"><div class="card"><h3>Person-wise SLA performance <small>completed tasks · working hours</small></h3><div class="scroll"><table class="tbl"><tr><th>Person</th><th>Completed</th><th>Within SLA</th><th>Avg time</th><th>Pending</th><th>Overdue</th></tr>
    ${rowsP.map(p => `<tr><td>${esc(pname(p.o))}</td><td>${p.done}</td><td>${p.pct == null ? '—' : p.pct + '%'}</td><td>${dur(p.avg)}</td><td>${p.act}</td><td ${p.ovd ? 'style="color:var(--r);font-weight:600"' : ''}>${p.ovd}</td></tr>`).join('')}</table></div></div>
   <div class="card"><h3>Stage SLA performance</h3><table class="tbl"><tr><th>Stage</th><th>Completed</th><th>Within SLA</th><th>Avg working time</th></tr>${stageRep.map(r => `<tr><td>${SN[r.s]}</td><td>${r.n}</td><td>${r.n ? Math.round(r.within * 100 / r.n) + '%' : '—'}</td><td>${dur(r.avg)}</td></tr>`).join('')}</table>
   <p class="small mut">“Completed” counts the actual completer (backup completions count for the person who did the work). Session reports for archived sessions: choose the session at the top.</p></div></div>`;
  $('#x1').onclick = () => exportRows(rows(), 'xlsx'); $('#x2').onclick = () => exportRows(rows(), 'csv');
  $('#x3').onclick = () => { const ws = XLSX.utils.json_to_sheet(rowsP.map(p => ({ Person: pname(p.o), Completed: p.done, 'Within SLA %': p.pct, 'Avg working hours': p.avg == null ? '' : +(p.avg / 60).toFixed(2), Pending: p.act, Overdue: p.ovd }))); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Person SLA'); XLSX.writeFile(wb, `Person_SLA_${S.ds}.xlsx`); };
}

/* ---------------- Activity ---------------- */
async function viewActivity(v) {
  if (!S.me.admin_login) { // management view: recent task events from board data
    const ev = allTasks().filter(t => t.completed_at).sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at)).slice(0, 100);
    v.innerHTML = `<div class="card"><h3>Recent completions</h3><div class="list">${ev.map(t => `<div class="li" data-cs="${t.row.cs_id}" style="cursor:pointer"><div class="t"><b>${SN[t.stage]} — ${esc(t.row.name)}</b><span>${esc(pname(t.completed_by))} · ${fmtFull(t.completed_at)}</span></div>${t.elapsed <= t.sla ? '<span class="cap done">Within SLA</span>' : '<span class="cap ovd">SLA missed</span>'}</div>`).join('')}</div></div>`;
    v.querySelectorAll('[data-cs]').forEach(el => el.onclick = () => openCenter(el.dataset.cs)); return;
  }
  v.innerHTML = '<p class="mut">Loading audit trail…</p>';
  try {
    const a = await rpc('ct_admin_audit', { p_ds: S.ds });
    v.innerHTML = `<div class="card"><h3>Audit trail <small>status, role, schedule, assignment and setting changes · newest first</small></h3><div class="scroll" style="max-height:70vh"><table class="tbl"><tr><th>When (IST)</th><th>Who</th><th>Action</th><th>Entity</th><th>Detail</th></tr>
     ${a.map(x => `<tr><td class="nowrap">${fmt(x.at)}</td><td>${esc(x.who === 'demo-seed' ? 'Demo history' : (S.board.people[x.who]?.name || x.who || 'system'))}</td><td>${esc(x.action)}</td><td>${esc(x.entity || '')} ${x.id && SN[x.id] ? '· ' + SN[x.id] : ''}</td><td class="small mut">${esc(JSON.stringify(x.detail || {})).slice(0, 220)}</td></tr>`).join('')}</table></div></div>`;
  } catch (e) { v.innerHTML = `<div class="note err">${esc(e.message)}</div>`; }
}
