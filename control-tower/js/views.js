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
  const st = R.map(r => stepsOf(r)), ns = R.filter(r => !r.wf || r.wf === 'not_started').length;
  const ready = R.filter(r => r.wf === 'completed').length, stepsDone = st.reduce((a, x) => a + x.done, 0), stepsAll = st.reduce((a, x) => a + x.total, 0);
  const openCenters = new Set(act.map(t => t.row.cs_id)).size, long = act.filter(t => pendDays(t) >= 3);
  const avgOpen = act.length ? act.reduce((a, t) => a + pendDays(t), 0) / act.length : 0;
  const pct = (a, b) => b ? Math.round(a * 100 / b) : 0, J = o => esc(JSON.stringify(o));
  const IC = { c: '<path d="M4 20V6l8-3 8 3v14M9 20v-5h6v5M8 9h.01M12 9h.01M16 9h.01M8 12h.01M16 12h.01"/>', ok: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>', o: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', w: '<path d="M12 3 2 21h20L12 3z"/><path d="M12 10v4M12 17.5h.01"/>' };
  const tile = (val, label, sub, f, ic, cls) => `<button class="dk ${cls}" data-f="${J(f)}" data-tip="${esc(sub + '\nClick to see these centers')}"><span class="dki"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${IC[ic]}</svg></span><span class="dkt"><b class="dv">${val}</b><span class="dl">${label}</span></span></button>`;
  const viewNote = S.me.view_all ? '' : `<div class="note info">You see the Study Centers assigned to you (${esc(ROLE_NAME[S.me.role] || '')}).</div>`;
  const hr = +new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }) % 24;
  const today = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'short' });
  const mineOpen = S.me.pid ? act.filter(t => t.owner === S.me.pid).length : 0;
  let html = viewNote + `<div class="hero"><div class="hdt">${today}</div><div class="hh">${hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'}, ${esc((S.me.name || '').split(' ')[0])}</div>
   <div class="hs">${pct(stepsDone, stepsAll)}% of all steps done · ${act.length} open step${act.length === 1 ? '' : 's'}${long.length ? ` · ${long.length} open 3+ days` : ''}</div>
   <div class="hbs">${S.me.pid ? `<button class="hbtn" id="hmine">My tasks · ${mineOpen} ›</button>` : ''}${long.length ? `<button class="hbtn" data-f="${J({ aged: true })}">Open 3+ days · ${long.length} ›</button>` : ''}</div></div>
   <div class="dks">
    ${tile(R.length, 'Study Centers', `${R.filter(r => r.ctype !== 'SIP').length} Study Centers · ${R.filter(r => r.ctype === 'SIP').length} SIP${ns ? ` · ${ns} not started` : ''}`, {}, 'c', 'b')}
    ${tile(ready, 'Fully ready', `${pct(ready, R.length)}% of centers have every step done`, { wf: 'completed' }, 'ok', 'g')}
    ${tile(act.length, 'Open steps', `at ${openCenters} centers · ${avgOpen < 1 ? 'mostly opened today' : 'open ' + avgOpen.toFixed(1) + ' days on average'}`, { _act: true }, 'o', 'a')}
    ${tile(long.length, 'Open 3+ days', long.length ? `at ${new Set(long.map(t => t.row.cs_id)).size} centers · worth a nudge` : 'nothing is waiting long', { aged: true }, 'w', 'r')}
  </div>`;
  // step progress: done / open / waiting per step
  const fun = STAGES.map(s => { const ts = T.filter(t => t.stage === s && (t.status !== 'na' || t.na_marked)); const d = ts.filter(t => t.status === 'completed' || t.na_marked).length, o = ts.filter(t => t.status === 'active'), w = ts.filter(t => t.status === 'waiting').length;
    return { s, n: ts.length, d, o: o.length, w, avg: o.length ? o.reduce((a, t) => a + pendDays(t), 0) / o.length : 0 }; });
  html += `<div class="slab">Where open steps are</div><div class="wstrip">${fun.map((f, i) => `<button class="wsc" style="--c:${['#2BA4DA', '#E0453A', '#1F6FD8', '#EE5A2A', '#13A38B', '#B4530F'][i]}" data-f="${J({ ['s_' + f.s]: 'action' })}" data-tip="${esc(SN[f.s] + ': ' + f.o + ' open' + (f.o ? ' · avg ' + f.avg.toFixed(1) + ' days' : '') + '\nClick to see these centers')}"><b>${f.o}</b><span>${SN[f.s]}</span></button>`).join('')}</div>`;
  html += dailyCard(T, J);
  const seg = (f, k, n, cls, label) => n ? `<i class="${cls}" style="flex:${n}" data-f="${J({ ['s_' + f.s]: k })}" data-tip="${esc(SN[f.s] + '\n' + n + ' ' + label + ' (' + pct(n, f.n) + '%)\nClick to see these centers')}"></i>` : '';
  html += `<div class="card dc"><div class="dh"><h3>Step progress</h3><div class="lg"><span><i class="sw g"></i>Done</span><span><i class="sw b"></i>Open now</span><span><i class="sw w"></i>Waiting for an earlier step</span></div></div>
   <div class="sp7">${fun.map(f => `<div class="spr"><div class="spn"><b>${SN[f.s]}</b><span>${f.o ? `${f.o} open · ${f.avg < 1 ? 'opened today' : 'avg ' + f.avg.toFixed(1) + ' days'}` : f.d === f.n && f.n ? 'all done' : '&nbsp;'}</span></div>
     <div class="sbar">${seg(f, 'done', f.d, 'g', 'done')}${seg(f, 'action', f.o, 'b', 'open now')}${seg(f, 'waiting', f.w, 'w', 'waiting')}</div>
     <div class="spv"><b>${pct(f.d, f.n)}%</b> done</div></div>`).join('')}</div></div>`;
  // centers by steps done (0..7)
  const bins = [0, 1, 2, 3, 4, 5, 6].map(n => ({ n, c: R.filter((r, i) => st[i].done === n && st[i].total).length })), maxB = Math.max(1, ...bins.map(b => b.c));
  html += `<div class="grid g2"><div class="card dc"><div class="dh"><h3>Centers by steps done</h3><span class="small mut">how far each center has got · SIP has 4 steps</span></div>
   <div class="cols">${bins.map(b => `<button class="col" data-f="${J({ steps: 'eq:' + b.n })}" data-tip="${esc(b.c + ' centers with ' + b.n + ' step' + (b.n === 1 ? '' : 's') + ' done\nClick to see them')}"><span class="cv">${b.c || ''}</span><i style="height:${b.c ? Math.max(4, b.c * 100 / maxB) : 0}%" class="${b.n === 6 ? 'g' : ''}"></i><span class="cx">${b.n}</span></button>`).join('')}</div>
   <div class="small mut" style="text-align:center;margin-top:4px">steps done</div></div>`;
  // state-wise readiness
  const states = [...new Set(R.map(r => r.state || '—'))].map(sn => { const rs = R.filter(r => (r.state || '—') === sn), ss = rs.map(r => stepsOf(r)); const d = ss.reduce((a, x) => a + x.done, 0), t = ss.reduce((a, x) => a + x.total, 0);
    return { sn, c: rs.length, p: pct(d, t), r: rs.filter(r => r.wf === 'completed').length, o: rs.reduce((a, r) => a + STAGES.filter(s => r.tasks?.[s]?.status === 'active').length, 0) }; }).sort((a, b) => b.c - a.c);
  html += `<div class="card dc"><div class="dh"><h3>State-wise readiness</h3><span class="small mut">steps done as % of all steps</span></div><div class="stl">
   ${states.map(x => `<button class="str" data-f="${J({ state: x.sn })}" data-tip="${esc(x.sn + '\n' + x.c + ' centers · ' + x.r + ' fully ready\n' + x.o + ' open steps')}"><span class="stn">${x.sn === '—' ? '<span class="mut">State not set</span>' : esc(x.sn)}</span><span class="stc">${x.c}</span><span class="sbar one"><i class="g" style="flex:${x.p}"></i><i class="w" style="flex:${100 - x.p}"></i></span><b>${x.p}%</b></button>`).join('')}</div></div></div>`;
  // open steps by person
  const owners = [...new Set(act.map(t => t.owner || ''))].map(o => { const a = act.filter(t => (t.owner || '') === o); return { o, a, n: a.length, l: a.filter(t => pendDays(t) >= 3).length, max: a.reduce((m, t) => Math.max(m, pendDays(t)), 0) }; }).sort((a, b) => b.n - a.n);
  const maxO = Math.max(1, ...owners.map(x => x.n));
  html += `<div class="grid g2" style="margin-top:12px"><div class="card dc"><div class="dh"><h3>Open steps by person</h3><span class="small mut">click a name to see their centers</span></div><div class="pl2">
   ${owners.map(x => `<div class="pr2" data-f="${J(x.o ? { owner: x.o } : { _act: true })}"><div class="pn2"><b>${x.o ? esc(pname(x.o)) : '<span class="nm">Not mapped</span>'}</b><span>${[...new Set(x.a.map(t => SHORT[t.stage]))].join(' · ')}</span></div>
     <span class="sbar one" data-tip="${esc((x.o ? pname(x.o) : 'Not mapped') + '\n' + STAGES.filter(s => x.a.some(t => t.stage === s)).map(s => SN[s] + ': ' + x.a.filter(t => t.stage === s).length).join('\n') + '\nLongest open: ' + daysWord(x.max))}"><i class="b" style="flex:${x.n}"></i><i class="e" style="flex:${maxO - x.n}"></i></span>
     <span class="pv2"><b>${x.n}</b>${x.l ? ` <em>${x.l} for 3+ days</em>` : ''}</span>${S.me.escalate && x.o && x.l ? `<button class="btn sm" data-esc="${esc(x.o)}">Follow up</button>` : '<span></span>'}</div>`).join('') || '<div class="mut small">No open steps.</div>'}</div></div>`;
  // longest open steps
  const lg = act.slice().sort((a, b) => pendDays(b) - pendDays(a) || String(a.activated_at).localeCompare(String(b.activated_at))).slice(0, 10);
  html += `<div class="card dc"><div class="dh"><h3>Longest open steps</h3><span class="small mut">click to open the center</span></div><div class="list">
   ${lg.map(t => `<div class="li" data-cs="${t.row.cs_id}" style="cursor:pointer"><div class="t"><b>${esc(t.row.name)}</b><span>${SN[t.stage]} · ${t.owner ? esc(pname(t.owner)) : 'not mapped'}</span></div>${pendCap(t)}</div>`).join('') || '<div class="mut small">No open steps.</div>'}</div></div></div>
   <p class="small mut" style="margin-top:10px">Live figures for session ${esc((S.me.sessions || []).find(s => s.id === S.session)?.name || '')}. Days are calendar days (IST). A step marked N/A counts as done.</p>`;
  v.innerHTML = html;
  v.querySelectorAll('[data-f]').forEach(el => el.onclick = e => { e.stopPropagation(); drill(JSON.parse(el.dataset.f)); });
  v.querySelectorAll('[data-cs]').forEach(el => el.onclick = () => openCenter(el.dataset.cs));
  if ($('#hmine')) $('#hmine').onclick = () => go('mytasks');
  v.querySelectorAll('[data-esc]').forEach(el => el.onclick = e => { e.stopPropagation(); escalate(act.filter(t => t.owner === el.dataset.esc && pendDays(t) >= 3).map(t => t.id)); });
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

/* ---------- daily ticks by person (v2.13): how many steps each person ticked Done per day, and how far along they are ---------- */
function dailyCard(T, J) {
  const key = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const days = [...Array(7)].map((_, i) => key(Date.now() - (6 - i) * 864e5)), tK = days[6], yK = days[5];
  const dname = k => new Date(k + 'T12:00:00+05:30').toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' });
  const by = {};
  for (const t of T) {
    if (!t.owner || (t.status === 'na' && !t.na_marked)) continue;
    const p = by[t.owner] || (by[t.owner] = { o: t.owner, tot: 0, done: 0, open: 0, todo: 0, d: Object.fromEntries(days.map(k => [k, 0])), st: {} });
    p.tot++; p.st[t.stage] = (p.st[t.stage] || 0) + 1;
    if (t.status === 'completed' || t.na_marked) { p.done++; const k = t.completed_at ? key(t.completed_at) : null; if (k && k in p.d) p.d[k]++; }
    else if (t.status === 'active') p.open++; else p.todo++;
  }
  const P = Object.values(by); if (!P.length) return '';
  const RD = { finance: 'Finance', ops_poc: 'Operations', ops_manager: 'Operations', csm: 'Marketing & Sales', csm_manager: 'Marketing & Sales' };
  P.forEach(p => { const main = Object.entries(p.st).sort((a, b) => b[1] - a[1])[0][0]; p.dept = RD[S.board?.people?.[p.o]?.role] || DEPT[main] || 'Other'; p.wk = days.reduce((a, k) => a + p.d[k], 0); p.t = p.d[tK]; p.y = p.d[yK]; });
  const maxD = Math.max(1, ...P.flatMap(p => days.map(k => p.d[k])));
  const eta = p => { const left = p.tot - p.done; if (!left) return '<span class="dg">All done</span>'; const rate = p.wk / 7; if (!rate) return '<span class="mut">no ticks this week</span>'; const n = Math.ceil(left / rate); return `~${n} day${n === 1 ? '' : 's'}`; };
  const delta = (a, b) => a > b ? `<span class="up" data-tip="${a - b} more than yesterday">▲${a - b}</span>` : '';
  const row = p => { const pc = p.tot ? Math.round(p.done * 100 / p.tot) : 0;
    return `<tr><td class="pn"><button class="lnk2" data-f="${J({ owner: p.o })}" data-tip="${esc(pname(p.o) + '\nClick to see their open steps')}">${esc(pname(p.o))}</button><small>${Object.keys(p.st).sort((a, b) => STAGES.indexOf(a) - STAGES.indexOf(b)).map(s => SHORT[s]).join(' · ')}</small></td>
     <td class="num"><b class="${p.t ? 'hot' : 'zero'}">${p.t}</b>${delta(p.t, p.y)}</td><td class="num">${p.y}</td>
     <td><div class="spk" data-tip="${esc(pname(p.o) + ' · steps ticked Done\n' + days.map(k => dname(k) + ': ' + p.d[k]).join('\n'))}">${days.map(k => `<i class="${k === tK ? 't' : ''}" style="height:${p.d[k] ? Math.max(12, p.d[k] * 100 / maxD) : 4}%${p.d[k] ? '' : ';opacity:.35'}"></i>`).join('')}</div><span class="wk">${p.wk} this week</span></td>
     <td><div class="pgb" data-tip="${esc(p.done + ' of ' + p.tot + ' steps done · ' + p.open + ' open now · ' + p.todo + ' not open yet')}"><span class="sbar one">${p.done ? `<i class="g" style="flex:${p.done}"></i>` : ''}${p.open ? `<i class="b" style="flex:${p.open}"></i>` : ''}${p.todo ? `<i class="w" style="flex:${p.todo}"></i>` : ''}</span><span class="pgt">${p.done}/${p.tot} · ${pc}%</span></div></td>
     <td class="num">${p.open}</td><td class="num eta">${eta(p)}</td></tr>`; };
  const groups = ['Operations', 'Finance', 'Marketing & Sales', 'Other'].map(g => ({ g, L: P.filter(p => p.dept === g).sort((a, b) => b.t - a.t || b.wk - a.wk || pname(a.o).localeCompare(pname(b.o))) })).filter(x => x.L.length);
  const sum = (L, f) => L.reduce((a, p) => a + f(p), 0);
  const allT = sum(P, p => p.t), allY = sum(P, p => p.y);
  return `<div class="card dc dly"><div class="dh"><h3>Daily ticks by person</h3><span class="small mut">steps ticked Done each day (IST) on each person's own steps · today <b>${allT}</b> · yesterday <b>${allY}</b></span></div>
   <div class="dtw"><table class="dtb"><thead><tr><th>Person</th><th class="num">Today</th><th class="num">Yesterday</th><th>Last 7 days</th><th>Progress</th><th class="num">Open now</th><th class="num" data-tip="Days to finish their remaining steps at this week's pace">Finish at this pace</th></tr></thead>
   <tbody>${groups.map(x => `<tr class="grp"><td>${esc(x.g)} <span class="mut">· ${x.L.length} ${x.L.length === 1 ? 'person' : 'people'}</span></td><td class="num">${sum(x.L, p => p.t)}</td><td class="num">${sum(x.L, p => p.y)}</td><td><span class="wk">${sum(x.L, p => p.wk)} this week</span></td><td><span class="pgt">${sum(x.L, p => p.done)}/${sum(x.L, p => p.tot)} done</span></td><td class="num">${sum(x.L, p => p.open)}</td><td></td></tr>${x.L.map(row).join('')}`).join('')}</tbody></table></div></div>`;
}
