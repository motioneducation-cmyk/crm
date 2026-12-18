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
const FLABEL = { q: 'Search', ctype: 'Type', tag: 'Tag', wf: 'Workflow', stage: 'Stage', owner: 'Owner', dept: 'Department', sla: 'SLA', aging: 'Aging', blocked: 'Blocked', esc: 'Followed up', order: 'Order', anyowner: 'Mapped to' };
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
  const fun = STAGES.map(s => { const ts = T.filter(t => t.stage === s); return { s, done: ts.filter(t => t.status === 'completed').length, act: ts.filter(t => t.status === 'active').length, ov: ts.filter(t => t.status === 'active' && t.elapsed > t.sla).length, wait: ts.filter(t => t.status === 'waiting').length, na: ts.filter(t => t.status === 'na').length, appl: ts.filter(t => t.status !== 'na').length }; });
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

/* ---------------- Tracker ---------------- */
const OPT = [['session', 'Session'], ['ops', 'Ops POC'], ['csm', 'CSM'], ['fin', 'Finance owners'], ['stage', 'Active stage'], ['owner', 'Current owner'], ['progress', 'Progress'], ['sla', 'SLA'], ['pending', 'Pending duration'], ['upd', 'Last update'], ['esc', 'Follow-ups']];
function viewTracker(v) {
  if (!S.optCols) { try { S.optCols = new Set(JSON.parse(localStorage.getItem('ct_cols') || 'null') || ['progress', 'owner', 'pending']); } catch { S.optCols = new Set(['progress', 'owner', 'pending']); } }
  const f = S.filters;
  let list = filterRows(S.filters);
  if (S.filters._act) list = list.filter(r => rowInfo(r).active.length);
  list.sort(S.sort === 'code' ? (a, b) => a.code.localeCompare(b.code) : riskSort);
  const PG = 100, pages = Math.max(1, Math.ceil(list.length / PG)); if (S.page >= pages) S.page = 0;
  const pageRows = list.slice(S.page * PG, S.page * PG + PG);
  const people = S.board.people, ownerOpts = Object.entries(people).filter(([, p]) => ['ops_poc', 'ops_manager', 'finance', 'csm', 'csm_manager'].includes(p.role)).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const sel = (k, opts, ph) => `<select class="inp" data-k="${k}"><option value="">${ph}</option>${opts.map(([val, l]) => `<option value="${esc(val)}" ${String(f[k] ?? '') === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const chips = Object.entries(f).filter(([k, val]) => val !== undefined && val !== '' && val !== false && !k.startsWith('_')).map(([k, val]) => `<span class="chip">${FLABEL[k] || k}: <b>${esc(fval(k, val))}</b><button data-rm="${k}" aria-label="Remove">✕</button></span>`).join('') + (f._act ? `<span class="chip">Has actionable task<button data-rm="_act">✕</button></span>` : '');
  const canEsc = S.me.escalate;
  v.innerHTML = `<div class="fbar fb1 ${S.fopen ? 'open' : ''}"><input class="inp" type="search" placeholder="Search center, code, city" data-k="q" value="${esc(f.q || '')}" style="width:210px"><button class="btn sm mfil" type="button">Filters ▾</button>
   ${sel('ctype', [['Study Center', 'Study Center'], ['SIP', 'SIP']], 'Type')}${sel('tag', [['New', 'New'], ['Old', 'Old']], 'New/Old')}
   ${sel('stage', STAGES.map(s => [s, SN[s]]), 'Pending at stage')}${sel('owner', ownerOpts.map(([id, p]) => [id, p.name]), 'Pending with')}
   ${sel('dept', [['Marketing & Sales', 'Marketing & Sales'], ['Operations', 'Operations'], ['Finance', 'Finance']], 'Department')}
   ${sel('sla', [['ok', 'Within SLA'], ['overdue_any', 'Overdue (all)'], ['ovd', 'Overdue < 1 day'], ['crit', '≥ 1 working day']], 'SLA')}
   ${sel('aging', AGING.map(a => [a.k, a.l]), 'Aging')}${sel('wf', [['not_started', 'Not started'], ['in_progress', 'In progress'], ['completed', 'Complete']], 'Workflow')}
   <label class="chip"><input type="checkbox" data-k="blocked" ${f.blocked ? 'checked' : ''}> Blocked</label><label class="chip"><input type="checkbox" data-k="esc" ${f.esc ? 'checked' : ''}> Followed up</label>
   <span style="flex:1"></span><select class="inp" id="srt"><option value="risk">Sort: risk first</option><option value="code" ${S.sort === 'code' ? 'selected' : ''}>Sort: code</option></select>
   <button class="btn sm" id="cols">Columns</button><button class="btn sm" id="xls">Export</button></div>
   ${chips ? `<div class="fbar">${chips}<button class="btn sm" id="clr">Clear all</button></div>` : ''}
   <div class="fbar small mut"><span><b>${list.length}</b> Study Centers shown (center count)</span>
   ${canEsc ? `<span style="flex:1"></span><span>${S.sel.size} selected</span><button class="btn sm" id="selall">Select all shown</button><button class="btn sm" id="escsel" ${S.sel.size ? '' : 'disabled'}>Follow up selected</button>` : ''}</div>
   <div class="twrap"><table class="tk"><thead><tr>
    <th class="f0" rowspan="2">${canEsc ? '<input type="checkbox" id="pgall" title="Select page">' : ''}</th><th class="f1" rowspan="2">Study Center Type</th><th class="f2" rowspan="2">Tag<br>(New/Old)</th><th class="f3" rowspan="2">Study Center Name</th>
    <th rowspan="2">Fees Finalization</th><th rowspan="2">Website Push</th><th rowspan="2">Program Creation</th><th rowspan="2">Royalty Updation</th><th colspan="2" style="text-align:center;border-bottom:1px solid var(--line)">Settlement</th><th rowspan="2">Study Material Order Status</th>
    ${OPT.filter(o => S.optCols.has(o[0])).map(o => `<th rowspan="2">${o[1]}</th>`).join('')}</tr>
    <tr class="r2"><th>Kits Settlement</th><th>Set Settlement</th></tr></thead><tbody>
    ${pageRows.map(r => trRow(r)).join('') || `<tr><td colspan="20" class="mut" style="padding:20px">No Study Centers match these filters.</td></tr>`}</tbody></table></div>
   ${pages > 1 ? `<div class="pager">Page ${S.page + 1} of ${pages} <button class="btn sm" id="pp" ${S.page ? '' : 'disabled'}>‹ Prev</button><button class="btn sm" id="pn" ${S.page < pages - 1 ? '' : 'disabled'}>Next ›</button></div>` : ''}
   <p class="small mut">Freeze: type, tag and name stay visible while scrolling. Hover a status for exact working time. Gray = waiting / N/A · neutral = within SLA · amber = overdue · red = ≥ 1 working day.</p>`;
  v.querySelectorAll('[data-k]').forEach(el => { el.oninput = el.onchange = () => { const k = el.dataset.k; const val = el.type === 'checkbox' ? el.checked : el.value; S.filters = { ...S.filters, [k]: val || undefined }; S.page = 0; if (el.type === 'search') { clearTimeout(S._qt); S._qt = setTimeout(() => { render(); const i = $('[data-k=q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); } else render(); }; });
  v.querySelector('.mfil').onclick = () => { S.fopen = !S.fopen; v.querySelector('.fb1').classList.toggle('open', S.fopen); };
  v.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { const f2 = { ...S.filters }; delete f2[b.dataset.rm]; S.filters = f2; render(); });
  if ($('#clr')) $('#clr').onclick = () => { S.filters = {}; render(); };
  $('#srt').onchange = e => { S.sort = e.target.value; render(); };
  $('#xls').onclick = () => exportRows(list, 'xlsx');
  $('#cols').onclick = () => openModal(`<div class="mh"><h2>Optional columns</h2><button class="x" onclick="closeModal()">✕</button></div><div class="mb">${OPT.map(o => `<label class="chip" style="margin:4px"><input type="checkbox" value="${o[0]}" ${S.optCols.has(o[0]) ? 'checked' : ''}> ${o[1]}</label>`).join('')}</div><div class="mf"><button class="btn pri" id="colok">Apply</button></div>`);
  document.addEventListener('click', function once(e) { if (e.target.id === 'colok') { S.optCols = new Set([...$('#mbox').querySelectorAll('input:checked')].map(i => i.value)); localStorage.setItem('ct_cols', JSON.stringify([...S.optCols])); closeModal(); render(); document.removeEventListener('click', once); } });
  if ($('#pp')) $('#pp').onclick = () => { S.page--; render(); }; if ($('#pn')) $('#pn').onclick = () => { S.page++; render(); };
  const tb = v.querySelector('tbody');
  tb.onclick = e => {
    const chk = e.target.closest('.chk input'); if (chk) { e.stopPropagation(); if (chk.checked) markDone(chk.dataset.id, +chk.dataset.v, chk); return; }
    if (e.target.closest('.chk')) return;
    const sl = e.target.closest('.rsel'); if (sl) { e.stopPropagation(); const id = sl.dataset.cs; sl.checked ? S.sel.add(id) : S.sel.delete(id); sl.closest('tr').classList.toggle('sel', sl.checked); updSel(); return; }
    const tr = e.target.closest('tr[data-cs]'); if (tr) openCenter(tr.dataset.cs);
  };
  const updSel = () => { const b = $('#escsel'); if (b) { b.disabled = !S.sel.size; b.previousElementSibling.previousElementSibling.textContent = S.sel.size + ' selected'; } };
  if ($('#pgall')) $('#pgall').onchange = e => { pageRows.forEach(r => e.target.checked ? S.sel.add(r.cs_id) : S.sel.delete(r.cs_id)); render(); };
  if ($('#selall')) $('#selall').onclick = () => { list.forEach(r => S.sel.add(r.cs_id)); render(); };
  if ($('#escsel')) $('#escsel').onclick = () => {
    const f2 = S.filters, taskLevel = f2.stage || f2.owner || f2.dept || f2.sla || f2.aging || f2.blocked;
    const ids = []; rows().filter(r => S.sel.has(r.cs_id)).forEach(r => STAGES.forEach(s => { const t = r.tasks[s]; if (t?.status === 'active' && (!taskLevel || taskMatches(t, s, f2))) ids.push(t.id); }));
    escalate(ids);
  };
}
// a center whose 2027-28 workflow has not been started yet: one clear line instead of seven "Not activated" cells
function notStartedCell(r) {
  if (r.wf && r.wf !== 'not_started') return '';
  if (r.upcoming) return `<td colspan="7"><span class="nstart">Not started yet — upcoming center (not in the Master Sheet yet)</span>${M.data?.can_edit ? ` <button class="btn sm pri" onclick="event.stopPropagation();activateUpcoming('${r.row_key}','${esc(r.name).replace(/'/g, '')}')">Activate</button>` : ''}</td>`;
  const miss = []; if (!r.ops) miss.push('Ops POC'); if (r.ctype !== 'SIP' && !r.csm) miss.push('CSM'); if (!r.roy) miss.push('Royalty owner'); if (!r.kits) miss.push('Kits owner'); if (!r.sets) miss.push('Set owner');
  const msg = 'Workflow not started yet' + (miss.length ? ` — <b>${esc(miss.join(', '))}</b> not mapped` : '');
  return `<td colspan="7"><span class="nstart ${miss.length ? '' : 'ready'}">${msg}</span>${M.data?.can_edit && r.active !== false ? ` <button class="btn sm pri" onclick="event.stopPropagation();startWorkflows(['${r.cs_id}'])">Start workflow</button>` : ''}</td>`;
}
function trRow(r) {
  const ri = rowInfo(r), oc = S.optCols;
  const cell = s => { const t = r.tasks[s]; if (!t) return `<td><span class="cap wait">Not activated</span></td>`;
    const kind = STAGE_KIND[s], canPick = M.data?.can_edit && t.status !== 'na' && t.status !== 'completed';
    const who = t.status === 'completed' ? 'by ' + esc(pname(t.completed_by)) + ' · ' + fmt(t.completed_at)
      : t.status === 'na' ? '' : (t.owner ? esc(pname(t.owner)) : '<span class="nm">Not mapped</span>');
    return `<td><div class="cell">${capHtml(t, true)}${who ? (canPick ? `<button class="ow pick" title="Choose the person for this step" onclick="event.stopPropagation();pickPerson('${r.cs_id}','${kind}','${t.owner || ''}','${esc(r.name).replace(/'/g, '')}','${SN[s]}')">${who} ✎</button>` : `<span class="ow">${who}</span>`) : ''}${t.can_done ? `<label class="chk ${t.status === 'waiting' ? 'early' : ''}" title="${t.status === 'waiting' ? 'Previous step not done yet — you can still tick yours' : 'Mark Done'}"><input type="checkbox" data-id="${t.id}" data-v="${t.version}"> Done</label>` : ''}${t.can_undo ? `<button class="undo" onclick="event.stopPropagation();undoDone('${t.id}')" title="Undo is possible for 10 minutes">↶ Undo</button>` : ''}</div></td>`; };
  const opt = { session: () => `<td>${esc(r.session)}</td>`, ops: () => `<td>${esc(pname(r.ops))}</td>`, csm: () => `<td>${r.ctype === 'SIP' ? '<span class="mut">N/A</span>' : esc(pname(r.csm))}</td>`,
    fin: () => `<td class="small">R: ${esc(pname(r.roy))}<br>K: ${esc(pname(r.kits))} · S: ${esc(pname(r.sets))}</td>`,
    stage: () => `<td>${ri.active.map(s => SHORT[s]).join(', ') || (r.wf === 'completed' ? '<span class="cap done">Complete</span>' : '—')}</td>`,
    owner: () => `<td>${ri.owners.map(o => esc(pname(o))).join('<br>') || '—'}</td>`,
    progress: () => `<td><div class="prog"><i style="width:${ri.pct}%"></i></div><span class="small">${ri.done}/${ri.applicable}</span></td>`,
    sla: () => `<td>${ri.worst.t ? capHtml(ri.worst.t, true) : '—'}</td>`,
    pending: () => `<td class="nowrap">${ri.active.length ? (ri.maxEl > 240 ? agingLabel(ri.maxEl, 240) : dur(ri.maxEl)) : '—'}</td>`,
    upd: () => `<td class="small nowrap">${fmt(r.last_update)}</td>`, esc: () => `<td>${r.open_escalations ? `<span class="cap ok">${r.open_escalations} open</span>` : '—'}</td>` };
  return `<tr data-cs="${r.cs_id}" class="${S.sel.has(r.cs_id) ? 'sel' : ''}"><td class="f0">${S.me.escalate ? `<input type="checkbox" class="rsel" data-cs="${r.cs_id}" ${S.sel.has(r.cs_id) ? 'checked' : ''} ${ri.active.length ? '' : 'disabled'} aria-label="Select">` : ''}</td>
   <td class="f1">${esc(r.ctype)}</td><td class="f2">${r.tag === 'New' ? '<span class="cap info">New</span>' : '<span class="cap wait">Old</span>'}</td>
   <td class="f3 cn"><b title="${esc(r.name)}">${esc(r.name)}</b><span>${esc(r.code)}${ri.blocked ? ' · <span style="color:#2C2C2E;font-weight:600">Blocked</span>' : ''}</span></td>
   ${notStartedCell(r) || ['FEES', 'WEB', 'PROG', 'ROY', 'KITS', 'SETS', 'ORDER'].map(cell).join('')}${OPT.filter(o => oc.has(o[0])).map(o => opt[o[0]]()).join('')}</tr>`;
}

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
   ${mine.map(t => { const nx = { FEES: 'WEB', WEB: 'PROG', PROG: 'ROY', ROY: 'KITS', KITS: 'ORDER', SETS: 'ORDER' }[t.stage];
     const pr = t.predecessors;
     return `<div class="li"><input type="checkbox" class="mtd" data-id="${t.id}" data-v="${t.version}" style="width:20px;height:20px;accent-color:var(--tint)" aria-label="Mark Done" ${t.can_done ? '' : 'disabled'}>
      <div class="t" data-cs="${t.row.cs_id}" style="cursor:pointer"><b>${SN[t.stage]} — ${esc(t.row.name)}</b><span>${esc(t.row.ctype)} · ${esc(t.row.tag)} · due ${fmtFull(t.due_at)}${t.owner !== me ? ' · owner ' + esc(pname(t.owner)) : ''}${nx && t.row.tasks[nx] ? ' · next: ' + SN[t.stage === 'ROY' ? 'KITS' : nx] + (t.stage === 'ROY' ? ' + Set Settlement' : '') : ''}</span></div>${capHtml(t)}</div>`; }).join('') || '<p class="mut">Nothing pending with you right now. ✓</p>'}</div></div>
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
