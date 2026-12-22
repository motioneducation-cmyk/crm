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
    if (f.wf && (f.wf === 'not_started' ? (r.wf && r.wf !== 'not_started') : r.wf !== f.wf)) return false;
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

/* ---------------- Dashboard (v2.14 · management view) ----------------
   Three summary cards — Overall · Study Centers · SIP. The chosen card drives everything below it:
   step-wise progress, who has work pending, states and centers furthest behind, daily ticks.
   Every number opens the matching centers in the Task Tracker. */
function viewDashboard(v) {
  const ALL = rows().filter(r => !r.upcoming), T0 = allTasks().filter(t => !t.row.upcoming);
  const pct = (a, b) => b ? Math.round(a * 100 / b) : 0, J = o => esc(JSON.stringify(o)), N = n => n.toLocaleString('en-IN');
  const isDone = t => t.status === 'completed' || t.na_marked, appl = t => t.status !== 'na' || t.na_marked;
  const tdy = dtDay(Date.now());
  const SEG = { all: { l: 'Overall', f: {}, test: () => true }, sc: { l: 'Study Centers', f: { ctype: 'Study Center' }, test: r => r.ctype !== 'SIP' }, sip: { l: 'SIP', f: { ctype: 'SIP' }, test: r => r.ctype === 'SIP' } };
  const sum = k => {
    const R = ALL.filter(SEG[k].test), T = T0.filter(t => SEG[k].test(t.row) && appl(t));
    const started = R.filter(r => r.wf && r.wf !== 'not_started');
    const done = T.filter(isDone).length, open = T.filter(t => !isDone(t)), nomap = open.filter(t => !t.owner).length;
    return { k, R, T, centers: R.length, started: started.length, ns: R.length - started.length, ready: R.filter(r => r.wf === 'completed').length,
      done, all: T.length, open: open.length, nomap, today: T.filter(t => isDone(t) && t.completed_at && dtDay(t.completed_at) === tdy).length };
  };
  const X = { all: sum('all'), sc: sum('sc'), sip: sum('sip') };
  if (!SEG[S.dseg]) S.dseg = 'all';
  const k = S.dseg, Z = X[k], F = o => J(Object.assign({}, SEG[k].f, o));
  const viewNote = S.me.view_all ? '' : `<div class="note info">You see the Study Centers assigned to you (${esc(ROLE_NAME[S.me.role] || '')}).</div>`;
  const today = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' });
  const sess = (S.me.sessions || []).find(s => s.id === S.session)?.name || '';

  // ---- 1. summary cards ----
  const ring = p => `<svg class="mrg" viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" class="t"/><circle cx="22" cy="22" r="18" class="v" stroke-dasharray="${(p * 1.131).toFixed(1)} 113.1"/></svg>`;
  const card = x => `<div class="msc ${x.k === k ? 'on' : ''}" data-seg="${x.k}" role="button" tabindex="0" aria-pressed="${x.k === k}">
     <div class="msh"><span class="msl">${SEG[x.k].l}</span><span class="msn">${N(x.centers)} centers</span></div>
     <div class="msm"><div class="msr">${ring(pct(x.done, x.all))}<b>${pct(x.done, x.all)}%</b></div>
      <div class="msk"><button class="msbig" data-f="${J(Object.assign({}, SEG[x.k].f, { wf: 'completed' }))}" data-tip="Centers with every step done · click to see them">${N(x.ready)}<small> / ${N(x.centers)}</small></button><span class="mslab">fully ready</span>
       <span class="mssub">${N(x.done)} of ${N(x.all)} steps done</span></div></div>
     <div class="msf">
      <button class="mf" data-f="${J(Object.assign({}, SEG[x.k].f, { _act: true }))}" data-tip="Centers with at least one open step"><b>${N(x.open)}</b>open steps</button>
      ${x.nomap ? `<button class="mf warn" data-f="${J(Object.assign({}, SEG[x.k].f, { _nomap: true }))}" data-tip="Open steps with no person mapped — assign someone"><b>${N(x.nomap)}</b>not mapped</button>` : ''}
      <span class="mf st" data-tip="Steps ticked today (IST)"><b>${N(x.today)}</b>ticked today</span>
      ${x.ns ? `<button class="mf" data-f="${J(Object.assign({}, SEG[x.k].f, { wf: 'not_started' }))}" data-tip="Workflow not started yet"><b>${N(x.ns)}</b>not started</button>` : ''}
     </div></div>`;
  let html = viewNote + `<div class="mhd"><div><h2>Academic Year Readiness <small>${esc(sess)}</small></h2><span class="mut small">${today} · live</span></div>
    <span class="small mut">Pick a card to see its details · click any number to open those centers</span></div>
   <div class="mseg">${card(X.all)}${card(X.sc)}${card(X.sip)}</div>`;

  // ---- 2. step-wise progress for the chosen segment ----
  const steps = STAGES.map(s => { const ts = Z.T.filter(t => t.stage === s); const d = ts.filter(isDone).length, o = ts.filter(t => !isDone(t)); return { s, n: ts.length, d, o: o.length, nm: o.filter(t => !t.owner).length }; }).filter(x => x.n);
  const seg = (x, key, n, cls, lab) => n ? `<i class="${cls}" style="flex:${n}" data-f="${F({ ['s_' + x.s]: key })}" data-tip="${esc(SN[x.s] + '\n' + n + ' ' + lab + '\nClick to see these centers')}"></i>` : '';
  html += `<div class="mgrid"><div class="card dc"><div class="dh"><h3>Step-wise progress <small>${SEG[k].l}</small></h3><div class="lg"><span><i class="sw g"></i>Done</span><span><i class="sw b"></i>Open</span><span><i class="sw r0"></i>Person not mapped</span></div></div>
   <div class="msteps">${steps.map(x => `<div class="mst"><div class="mstn"><b>${SN[x.s]}</b><span>${DEPT[x.s]}</span></div>
     <div class="sbar">${seg(x, 'done', x.d, 'g', 'done')}${seg(x, 'action', x.o - x.nm, 'b', 'open')}${seg(x, 'nomap', x.nm, 'r0', 'with no person mapped')}</div>
     <button class="mstv" data-f="${F({ ['s_' + x.s]: 'action' })}" data-tip="${esc(x.o + ' open · click to see them')}"><b>${pct(x.d, x.n)}%</b><span>${x.d}/${x.n}</span></button></div>`).join('')}</div></div>`;

  // ---- 3. who has work pending (talk-to list) ----
  const RD = { finance: 'Finance', ops_poc: 'Operations', ops_manager: 'Operations', csm: 'Marketing & Sales', csm_manager: 'Marketing & Sales', management: 'Management', sysadmin: 'Management' };
  const P = {};
  for (const t of Z.T) { const o = t.owner || ''; const p = P[o] || (P[o] = { o, tot: 0, done: 0, open: 0, st: {}, today: 0, last: '' }); p.tot++; if (isDone(t)) p.done++; else { p.open++; p.st[t.stage] = (p.st[t.stage] || 0) + 1; } }
  for (const t of Z.T) if (isDone(t) && t.completed_at) { const p = P[t.completed_by || t.owner || '']; if (!p) continue; const d = dtDay(t.completed_at); if (d === tdy) p.today++; if (d > p.last) p.last = d; }
  const PL = Object.values(P).filter(p => p.o || p.open).sort((a, b) => b.open - a.open || pct(a.done, a.tot) - pct(b.done, b.tot));
  const lastTxt = d => !d ? '<span class="mut">no tick yet</span>' : d === tdy ? 'today' : dayLbl(d);
  html += `<div class="card dc"><div class="dh"><h3>Who has work pending <small>${SEG[k].l}</small></h3><span class="small mut">most open steps first · click a name to see their centers</span></div>
   <div class="scroll"><table class="mtb"><thead><tr><th>Person</th><th class="num">Open</th><th>Progress on their steps</th><th class="num">Today</th><th>Last tick</th>${S.me.escalate ? '<th></th>' : ''}</tr></thead><tbody>
   ${PL.map(p => { const pc = pct(p.done, p.tot), team = p.o ? (RD[S.board?.people?.[p.o]?.role] || '') : '';
     return `<tr><td><button class="lnk2" data-f="${p.o ? F({ owner: p.o }) : F({ _act: true })}">${p.o ? esc(pname(p.o)) : '<span class="nm">Not mapped</span>'}</button><small>${esc(team)}${team && p.open ? ' · ' : ''}${STAGES.filter(s => p.st[s]).map(s => SHORT[s] + ' ' + p.st[s]).join(' · ')}</small></td>
      <td class="num"><b class="${p.open ? '' : 'mut'}">${p.open}</b></td>
      <td><div class="pgb"><span class="sbar one">${p.done ? `<i class="g" style="flex:${p.done}"></i>` : ''}${p.tot - p.done ? `<i class="e" style="flex:${p.tot - p.done}"></i>` : ''}</span><span class="pgt">${pc}% · ${p.done}/${p.tot}</span></div></td>
      <td class="num">${p.today || '<span class="mut">0</span>'}</td><td class="small">${p.o ? lastTxt(p.last) : ''}</td>
      ${S.me.escalate ? `<td>${p.o && p.open ? `<button class="btn sm" data-esc="${esc(p.o)}">Follow up</button>` : ''}</td>` : ''}</tr>`; }).join('') || `<tr><td colspan="6" class="mut">Nothing pending.</td></tr>`}
   </tbody></table></div></div></div>`;

  // ---- 4. where to focus: states and centers furthest behind ----
  const started = Z.R.filter(r => r.wf && r.wf !== 'not_started');
  const states = [...new Set(started.map(r => r.state || '—'))].map(sn => { const rs = started.filter(r => (r.state || '—') === sn), ss = rs.map(r => stepsOf(r)); const d = ss.reduce((a, x) => a + x.done, 0), t = ss.reduce((a, x) => a + x.total, 0);
    return { sn, c: rs.length, p: pct(d, t), r: rs.filter(r => r.wf === 'completed').length }; }).sort((a, b) => a.p - b.p || b.c - a.c);
  const behind = started.filter(r => r.wf !== 'completed').map(r => ({ r, x: stepsOf(r) })).sort((a, b) => pct(a.x.done, a.x.total) - pct(b.x.done, b.x.total) || a.r.name.localeCompare(b.r.name)).slice(0, 8);
  html += `<div class="grid g2" style="margin-top:14px"><div class="card dc"><div class="dh"><h3>State-wise readiness</h3><span class="small mut">lowest first · steps done %</span></div><div class="stl">
    ${states.map(x => `<button class="str" data-f="${F({ state: x.sn })}" data-tip="${esc(x.sn + '\n' + x.c + ' centers · ' + x.r + ' fully ready\nClick to see them')}"><span class="stn">${x.sn === '—' ? '<span class="mut">State not set</span>' : esc(x.sn)}</span><span class="stc">${x.c}</span><span class="sbar one">${x.p ? `<i class="g" style="flex:${x.p}"></i>` : ''}${100 - x.p ? `<i class="w" style="flex:${100 - x.p}"></i>` : ''}</span><b>${x.p}%</b></button>`).join('') || '<div class="mut small">No centers started yet.</div>'}</div></div>
   <div class="card dc"><div class="dh"><h3>Centers furthest behind</h3><span class="small mut">fewest steps done · click to open</span></div><div class="list">
    ${behind.map(({ r, x }) => { const op = STAGES.filter(s => r.tasks?.[s] && !isDone(r.tasks[s]) && appl(r.tasks[s]));
      return `<div class="li" data-cs="${r.cs_id}" style="cursor:pointer"><div class="t"><b>${esc(r.name)}</b><span>${[r.ctype === 'SIP' ? 'SIP' : '', r.state || ''].filter(Boolean).join(' · ')}${op.length ? ' · open: ' + op.map(s => SHORT[s]).join(', ') : ''}</span></div><span class="steps">${x.done}/${x.total}</span></div>`; }).join('') || '<div class="mut small">Every started center is fully ready. ✓</div>'}</div></div></div>`;

  // ---- 5. daily ticks by person (same segment) ----
  html += dailyCard(Z.T);
  html += `<p class="small mut" style="margin-top:10px">Live figures for session ${esc(sess)}. Every step is independent and can be ticked any time. A step marked N/A counts as done. Upcoming centers (not opened yet) are not counted.</p>`;

  v.innerHTML = html;
  v.querySelectorAll('[data-seg]').forEach(el => { const pick = () => { S.dseg = el.dataset.seg; render(); }; el.onclick = pick; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }; });
  v.querySelectorAll('[data-f]').forEach(el => el.onclick = e => { e.stopPropagation(); drill(JSON.parse(el.dataset.f)); });
  v.querySelectorAll('[data-cs]').forEach(el => el.onclick = () => openCenter(el.dataset.cs));
  dailyWire(v);
  v.querySelectorAll('[data-esc]').forEach(el => el.onclick = e => { e.stopPropagation(); escalate(Z.T.filter(t => t.owner === el.dataset.esc && t.status === 'active').map(t => t.id)); });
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
   ${next.length ? `<div class="card" style="margin-top:12px"><h3>Coming next <small>not open yet</small></h3><div class="list">${next.slice(0, 60).map(t => `<div class="li">${t.can_done ? `<input type="checkbox" class="mtd" data-id="${t.id}" data-v="${t.version}" style="width:20px;height:20px;accent-color:var(--tint)" aria-label="Already done? Tick it" title="Already done? You can tick it now">` : ''}<div class="t" data-cs="${t.row.cs_id}" style="cursor:pointer"><b>${SN[t.stage]} — ${esc(t.row.name)}</b><span>Waiting for ${esc(waitingFor(t.row, t.stage))} · already done? tick it</span></div><span class="cap wait">Waiting</span></div>`).join('')}</div></div>` : ''}`;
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
  const DD = dailyData(T);
  v.innerHTML = `<div class="fbar"><button class="btn pri" id="x4">Export daily ticks (.xlsx)</button><button class="btn" id="x1">Export full tracker (.xlsx)</button><button class="btn" id="x2">Export (.csv)</button><button class="btn" id="x3">Export person SLA report (.xlsx)</button><button class="btn" onclick="window.print()">Print</button></div>
   ${DD.groups.length ? `<div class="card dc dly" style="margin-bottom:12px"><div class="dh"><h3>Daily ticks by person</h3><span class="small mut">centers each person ticked on each date (IST), from the first tick to today</span></div>${dailyGrid(DD)}</div>` : ''}
   <div class="grid g2"><div class="card"><h3>Person-wise SLA performance <small>completed tasks · working hours</small></h3><div class="scroll"><table class="tbl"><tr><th>Person</th><th>Completed</th><th>Within SLA</th><th>Avg time</th><th>Pending</th><th>Overdue</th></tr>
    ${rowsP.map(p => `<tr><td>${esc(pname(p.o))}</td><td>${p.done}</td><td>${p.pct == null ? '—' : p.pct + '%'}</td><td>${dur(p.avg)}</td><td>${p.act}</td><td ${p.ovd ? 'style="color:var(--r);font-weight:600"' : ''}>${p.ovd}</td></tr>`).join('')}</table></div></div>
   <div class="card"><h3>Stage SLA performance</h3><table class="tbl"><tr><th>Stage</th><th>Completed</th><th>Within SLA</th><th>Avg working time</th></tr>${stageRep.map(r => `<tr><td>${SN[r.s]}</td><td>${r.n}</td><td>${r.n ? Math.round(r.within * 100 / r.n) + '%' : '—'}</td><td>${dur(r.avg)}</td></tr>`).join('')}</table>
   <p class="small mut">“Completed” counts the actual completer (backup completions count for the person who did the work). Session reports for archived sessions: choose the session at the top.</p></div></div>`;
  $('#x4').onclick = exportDaily; dailyWire(v);
  v.querySelectorAll('.dly [data-f]').forEach(el => el.onclick = e => { e.stopPropagation(); drill(JSON.parse(el.dataset.f)); });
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

/* ---------- daily ticks by person (v2.14): centers each person ticked on each date, from the first tick to today ---------- */
const dtDay = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const dayLbl = k => new Date(k + 'T12:00:00+05:30').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' });
const dayWk = k => new Date(k + 'T12:00:00+05:30').toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' });
function dailyData(T) {
  const ticks = T.filter(t => (t.status === 'completed' || t.na_marked) && t.completed_at);
  const today = dtDay(Date.now());
  let first = ticks.reduce((m, t) => { const k = dtDay(t.completed_at); return k < m ? k : m; }, today);
  const days = []; for (let d = new Date(first + 'T12:00:00+05:30'); dtDay(d) <= today && days.length < 400; d = new Date(d.getTime() + 864e5)) days.push(dtDay(d));
  const RD = { finance: 'Finance', ops_poc: 'Operations', ops_manager: 'Operations', csm: 'Marketing & Sales', csm_manager: 'Marketing & Sales', management: 'Management', sysadmin: 'Management' };
  const P = {}, get = o => P[o] || (P[o] = { o, by: {}, done: 0, tot: 0, open: 0, st: {} });
  for (const t of T) { if (!t.owner || (t.status === 'na' && !t.na_marked)) continue; const p = get(t.owner); p.tot++; p.st[t.stage] = 1; if (t.status === 'completed' || t.na_marked) p.done++; else if (t.status === 'active') p.open++; }
  for (const t of ticks) { const p = get(t.completed_by || t.owner), k = dtDay(t.completed_at); const c = p.by[k] || (p.by[k] = { cs: new Map(), s: 0 }); c.s++; c.cs.set(t.row.cs_id, t.row.name); }
  const L = Object.values(P).filter(p => p.o);
  L.forEach(p => { p.dept = RD[S.board?.people?.[p.o]?.role] || 'Other'; p.totC = days.reduce((a, k) => a + (p.by[k] ? p.by[k].cs.size : 0), 0); p.totS = days.reduce((a, k) => a + (p.by[k] ? p.by[k].s : 0), 0); });
  const order = ['Operations', 'Finance', 'Marketing & Sales', 'Management', 'Other'];
  const groups = order.map(g => ({ g, L: L.filter(p => p.dept === g).sort((a, b) => b.totC - a.totC || pname(a.o).localeCompare(pname(b.o))) })).filter(x => x.L.length);
  return { days, today, groups, ticks };
}
function dailyGrid(D) {
  const J = o => esc(JSON.stringify(o));
  const { days, today, groups } = D;
  const cell = (p, k) => { const c = p.by[k]; if (!c) return `<td class="dz${k === today ? ' td' : ''}">·</td>`;
    const names = [...c.cs.values()]; return `<td class="dn1${k === today ? ' td' : ''}" data-tip="${esc(pname(p.o) + ' · ' + dayWk(k) + ' ' + dayLbl(k) + '\n' + c.cs.size + ' center' + (c.cs.size === 1 ? '' : 's') + ' · ' + c.s + ' step' + (c.s === 1 ? '' : 's') + ' ticked\n' + names.slice(0, 12).join(', ') + (names.length > 12 ? ' …' : ''))}"><b>${c.cs.size}</b></td>`; };
  const gsum = (L, k) => { const m = new Set(); L.forEach(p => p.by[k] && p.by[k].cs.forEach((v, id) => m.add(id))); return m.size; };
  const all = groups.flatMap(x => x.L);
  const head = `<tr><th class="dp">Person</th><th class="dtt" data-tip="Centers ticked, added up over all days">Total</th>${days.map(k => `<th class="dd${k === today ? ' td' : ''}"><span>${k === today ? 'Today' : dayWk(k)}</span>${dayLbl(k)}</th>`).join('')}<th class="dpg">Their steps done</th></tr>`;
  const prow = p => { const pc = p.tot ? Math.round(p.done * 100 / p.tot) : 0;
    return `<tr><td class="dp"><button class="lnk2" data-f="${J({ owner: p.o })}" data-tip="${esc(pname(p.o) + '\nClick to see their open steps')}">${esc(pname(p.o))}</button><small>${STAGES.filter(s => p.st[s]).map(s => SHORT[s]).join(' · ') || 'ticked on behalf of others'}</small></td>
      <td class="dtt"><b>${p.totC}</b></td>${days.map(k => cell(p, k)).join('')}<td class="dpg">${p.tot ? `<div class="pgb" data-tip="${esc(p.done + ' of ' + p.tot + ' of their steps done · ' + p.open + ' open')}"><span class="sbar one">${p.done ? `<i class="g" style="flex:${p.done}"></i>` : ''}${p.tot - p.done ? `<i class="b" style="flex:${p.tot - p.done}"></i>` : ''}</span><span class="pgt">${p.done}/${p.tot} · ${pc}%</span></div>` : '<span class="mut small">—</span>'}</td></tr>`; };
  const grow = (label, L, cls) => `<tr class="${cls}"><td class="dp">${label}</td><td class="dtt"><b>${days.reduce((a, k) => a + gsum(L, k), 0)}</b></td>${days.map(k => { const n = gsum(L, k); return `<td class="${n ? '' : 'dz'}${k === today ? ' td' : ''}">${n || '·'}</td>`; }).join('')}<td class="dpg"><span class="pgt">${L.reduce((a, p) => a + p.done, 0)}/${L.reduce((a, p) => a + p.tot, 0)} done</span></td></tr>`;
  return `<div class="dgw"><table class="dgt"><thead>${head}</thead><tbody>${grow('All teams <span class="mut">· centers ticked</span>', all, 'gall')}${groups.map(x => grow(esc(x.g) + ` <span class="mut">· ${x.L.length} ${x.L.length === 1 ? 'person' : 'people'}</span>`, x.L, 'grp') + x.L.map(prow).join('')).join('')}</tbody></table></div>`;
}
function dailyCard(T) {
  const D = dailyData(T); if (!D.groups.length) return '';
  const tC = new Set(D.ticks.filter(t => dtDay(t.completed_at) === D.today).map(t => t.row.cs_id)).size;
  return `<div class="card dc dly"><div class="dh"><h3>Daily ticks by person</h3><span class="small mut">number of centers each person ticked on each date (IST) · today ${tC} center${tC === 1 ? '' : 's'}</span><button class="btn sm" data-dlx="1" style="margin-left:auto">Download (.xlsx)</button></div>${dailyGrid(D)}</div>`;
}
function dailyWire(v) {
  v.querySelectorAll('.dgw').forEach(w => { w.scrollLeft = w.scrollWidth; });
  v.querySelectorAll('[data-daily]').forEach(el => el.onclick = () => $('.dly')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  v.querySelectorAll('[data-dlx]').forEach(el => el.onclick = e => { e.stopPropagation(); exportDaily(); });
}
function exportDaily() {
  const D = dailyData(allTasks()), wb = XLSX.utils.book_new();
  const grid = D.groups.flatMap(x => x.L.map(p => { const o = { Team: x.g, Person: pname(p.o), 'Steps done (own)': p.done, 'Steps total (own)': p.tot, 'Total centers ticked': p.totC }; D.days.forEach(k => { o[dayLbl(k) + ' ' + k.slice(0, 4)] = p.by[k] ? p.by[k].cs.size : 0; }); return o; }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(grid), 'Centers ticked per day');
  const det = D.ticks.slice().sort((a, b) => String(a.completed_at).localeCompare(String(b.completed_at))).map(t => ({ 'Date (IST)': dtDay(t.completed_at), 'Time (IST)': fmt(t.completed_at, false), 'Ticked by': pname(t.completed_by || t.owner), 'Step owner': t.owner ? pname(t.owner) : '', 'Study Center': t.row.name, 'Center code': t.row.code, State: t.row.state || '', Step: SN[t.stage], Result: t.na_marked ? 'N/A (not required)' : 'Done' }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(det), 'Every tick');
  XLSX.writeFile(wb, `Readiness_Tower_daily_ticks_${D.today}.xlsx`);
}
