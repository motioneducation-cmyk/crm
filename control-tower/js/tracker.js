/* Task Tracker (v2.7): full-height table, resizable frozen area, column filters, steps done, Royalty days */
'use strict';

const OPT = [['session', 'Session'], ['ops', 'Ops POC'], ['csm', 'CSM'], ['fin', 'Finance owners'], ['stage', 'Open steps'], ['owner', 'With'], ['sla', 'Timing'], ['pending', 'Time open'], ['upd', 'Last update'], ['esc', 'Follow-ups']];
const COLS = ['FEES', 'WEB', 'PROG', 'ROY', 'KITS', 'SETS', 'ORDER'];
const ST_OPTS = [['done', 'Done'], ['action', 'Action required'], ['waiting', 'Waiting for an earlier step'], ['na', 'N/A'], ['nomap', 'Person not mapped'], ['notstarted', 'Workflow not started']];
const SORTS = [['attention', 'Needs attention first'], ['name', 'Name A–Z'], ['name_d', 'Name Z–A'], ['code', 'Code'], ['steps_d', 'Most steps done'], ['steps_a', 'Fewest steps done'], ['state', 'State'], ['roy_d', 'Days since Program Creation'], ['upd', 'Recently updated']];
const STEP_OPS = [['eq', '='], ['ge', '≥'], ['le', '≤'], ['gt', '>'], ['lt', '<']];

/* ---------- per-row helpers ---------- */
function stepsOf(r) {                                   // N/A marked by a person counts as done; structural N/A (SIP) is not a step
  const total = r.ctype === 'SIP' ? 4 : 7;
  if (!r.wf || r.wf === 'not_started') return { done: 0, total };
  let done = 0, n = 0;
  for (const s of STAGES) { const t = r.tasks[s]; if (!t) continue; if (t.status === 'na' && !t.na_marked) continue; n++; if (t.status === 'completed' || t.na_marked) done++; }
  return { done, total: n || total };
}
const istDay = ts => new Date(ts).toLocaleDateString('en-CA', IST);
function dayDiff(a, b) { return Math.max(0, Math.round((Date.parse(istDay(b)) - Date.parse(istDay(a))) / 86400000)); }
function royDays(r) {                                   // whole days, Program Creation done → Royalty done (or today)
  const t = r.tasks?.ROY; if (!t || t.status === 'na') return null;
  const sip = r.ctype === 'SIP', p = r.tasks.PROG;
  const base = sip ? (t.activated_at || r.activated_at) : (p && p.status === 'completed' ? p.completed_at : null);
  if (!base) return null;
  const done = t.status === 'completed';
  return { days: dayDiff(base, done ? t.completed_at : new Date()), done, sip };
}
function daysTxt(d) { return d.days === 0 ? (d.done ? 'same day' : 'today') : d.days + (d.days === 1 ? ' day' : ' days'); }
function cellState(r, s) {
  const t = r.tasks?.[s];
  if (!t) return 'notstarted';
  if (t.status === 'completed' || t.na_marked) return 'done';
  if (t.status === 'na') return 'na';
  if (!t.owner) return 'nomap';
  return t.status === 'active' ? 'action' : 'waiting';
}
function stepsTest(v, x) {
  if (!v) return true; if (v === 'all') return x.done >= x.total && x.total > 0;
  const [op, n0] = String(v).split(':'), n = +n0, d = x.done;
  return op === 'eq' ? d === n : op === 'ge' ? d >= n : op === 'le' ? d <= n : op === 'gt' ? d > n : op === 'lt' ? d < n : true;
}
function stepsLabel(v) { if (v === 'all') return 'All steps done'; const [op, n] = String(v).split(':'); return (STEP_OPS.find(o => o[0] === op)?.[1] || op) + ' ' + n + ' steps done'; }

/* column + top filters on top of the drill-down filters from the Dashboard */
function trackerRows() {
  const f = S.filters;
  let list = filterRows(f);
  if (f._act) list = list.filter(r => rowInfo(r).active.length);
  if (f.state) list = list.filter(r => (r.state || '—') === f.state);
  if (f.steps) list = list.filter(r => stepsTest(f.steps, stepsOf(r)));
  if (f.mine && S.me.pid) list = list.filter(r => STAGES.some(s => r.tasks?.[s]?.owner === S.me.pid) || [r.ops, r.csm, r.roy, r.kits, r.sets].includes(S.me.pid));
  for (const s of COLS) {
    const p = f['p_' + s], st = f['s_' + s];
    if (p) list = list.filter(r => { const t = r.tasks?.[s]; const o = t ? t.owner : ({ FEES: r.csm, WEB: r.ops, PROG: r.ops, ORDER: r.ops, ROY: r.roy, KITS: r.kits, SETS: r.sets }[s]); return p === '__none' ? !o && cellState(r, s) !== 'na' : o === p; });
    if (st) list = list.filter(r => cellState(r, s) === st);
  }
  const by = S.sort || 'attention', nm = r => (r.name || '').toLowerCase();
  const cmp = {
    attention: riskSort, name: (a, b) => nm(a).localeCompare(nm(b)), name_d: (a, b) => nm(b).localeCompare(nm(a)), code: (a, b) => (+a.code || 1e9) - (+b.code || 1e9) || a.code.localeCompare(b.code),
    steps_d: (a, b) => stepsOf(b).done - stepsOf(a).done || nm(a).localeCompare(nm(b)), steps_a: (a, b) => stepsOf(a).done - stepsOf(b).done || nm(a).localeCompare(nm(b)),
    state: (a, b) => (a.state || 'zz').localeCompare(b.state || 'zz') || nm(a).localeCompare(nm(b)),
    roy_d: (a, b) => { const x = royDays(a), y = royDays(b); return (y && !y.done ? y.days : -1) - (x && !x.done ? x.days : -1) || nm(a).localeCompare(nm(b)); },
    upd: (a, b) => String(b.last_update || '').localeCompare(String(a.last_update || ''))
  }[by] || riskSort;
  return list.sort(cmp);
}

/* ---------- view ---------- */
function viewTracker(v) {
  if (!S.optCols) { try { S.optCols = new Set(JSON.parse(localStorage.getItem('ct_cols') || 'null') || ['owner', 'pending']); } catch { S.optCols = new Set(['owner', 'pending']); } S.optCols.delete('progress'); }
  const f = S.filters, list = trackerRows();
  const PG = 100, pages = Math.max(1, Math.ceil(list.length / PG)); if (S.page >= pages) S.page = 0;
  const pageRows = list.slice(S.page * PG, S.page * PG + PG);
  const states = [...new Set(rows().map(r => r.state || '—'))].sort((a, b) => a === '—' ? 1 : b === '—' ? -1 : a.localeCompare(b));
  const canEsc = S.me.escalate;
  // chips: every active filter is removable
  const chipList = [];
  for (const [k, val] of Object.entries(f)) {
    if (val === undefined || val === '' || val === false) continue;
    if (k === '_act') { chipList.push([k, 'Has a step with action required']); continue; }
    if (k === 'q') chipList.push([k, `“${val}”`]);
    else if (k === 'state') chipList.push([k, 'State: ' + val]);
    else if (k === 'steps') chipList.push([k, stepsLabel(val)]);
    else if (k === 'mine') chipList.push([k, 'Only my centers']);
    else if (k.startsWith('p_')) chipList.push([k, SN[k.slice(2)] + ': ' + (val === '__none' ? 'not mapped' : pname(val))]);
    else if (k.startsWith('s_')) chipList.push([k, SN[k.slice(2)] + ': ' + (ST_OPTS.find(o => o[0] === val)?.[1] || val)]);
    else if (k === 'ctype' || k === 'tag') chipList.push([k, val]);
    else chipList.push([k, (FLABEL[k] || k) + ': ' + fval(k, val)]);
  }
  const rd = list.map(royDays).filter(d => d && !d.sip), avg = rd.length ? rd.reduce((a, d) => a + d.days, 0) / rd.length : null;
  const hf = (col, label, extra = '') => { const on = col === 'name' ? !!f.steps : col === 'type' ? !!f.ctype : col === 'tag' ? !!f.tag : !!(f['p_' + col] || f['s_' + col]);
    return `<div class="th"><span>${label}</span><button class="hf ${on ? 'on' : ''}" data-col="${col}" title="Filter and sort" aria-label="Filter ${esc(label)}"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg></button></div>${extra}`; };
  v.innerHTML = `<div class="trk">
   <div class="fbar fb1 ${S.fopen ? 'open' : ''}">
    <input class="inp" type="search" placeholder="Search center, code, city" data-k="q" value="${esc(f.q || '')}" style="width:220px"><button class="btn sm mfil" type="button">Filters ▾</button>
    <select class="inp" data-k="state"><option value="">All states</option>${states.map(s => `<option ${f.state === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
    <select class="inp" data-k="steps"><option value="">Steps done: any</option>${[['all', 'All steps done'], ['ge:6', '6 or more done'], ['ge:5', '5 or more done'], ['ge:3', '3 or more done'], ['lt:3', 'Less than 3 done'], ['lt:2', 'Less than 2 done'], ['eq:0', 'None done yet']].map(([k, l]) => `<option value="${k}" ${f.steps === k ? 'selected' : ''}>${l}</option>`).join('')}${f.steps && !['all', 'ge:6', 'ge:5', 'ge:3', 'lt:3', 'lt:2', 'eq:0'].includes(f.steps) ? `<option value="${esc(f.steps)}" selected>${esc(stepsLabel(f.steps))}</option>` : ''}</select>
    ${S.me.pid ? `<label class="chip tog"><input type="checkbox" data-k="mine" ${f.mine ? 'checked' : ''}> Only my centers</label>` : ''}
    <span style="flex:1"></span>
    <label class="srt">Sort<select class="inp" id="srt">${SORTS.map(([k, l]) => `<option value="${k}" ${(S.sort || 'attention') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <button class="btn sm" id="cols">Columns</button><button class="btn sm" id="xls">Export</button></div>
   <div class="fbar fb2">${chipList.map(([k, l]) => `<span class="chip fc">${esc(l)}<button data-rm="${k}" aria-label="Remove">✕</button></span>`).join('')}
    ${chipList.length ? '<button class="btn sm" id="clr">Clear all</button>' : '<span class="small mut">Tip: use the <b>≡</b> button in any column heading to filter by person or status.</span>'}
    <span style="flex:1"></span><span class="small mut"><b>${list.length}</b> Study Centers</span>
    ${canEsc ? `<span class="small mut">· ${S.sel.size} selected</span><button class="btn sm" id="selall">Select all shown</button><button class="btn sm" id="escsel" ${S.sel.size ? '' : 'disabled'}>Follow up selected</button>` : ''}</div>
   <div class="twrap" id="twrap"><table class="tk" id="tk"><thead><tr>
    <th class="f0" rowspan="2">${canEsc ? '<input type="checkbox" id="pgall" title="Select page">' : ''}</th><th class="f1" rowspan="2">${hf('type', 'Type')}</th><th class="f2" rowspan="2">${hf('tag', 'New/Old')}</th>
    <th class="f3" rowspan="2">${hf('name', 'Study Center · steps done')}<span class="nres" id="nres" title="Drag to resize the frozen columns · double-click to reset"></span></th>
    <th rowspan="2">${hf('FEES', 'Fees Finalization')}</th><th rowspan="2">${hf('WEB', 'Website Push')}</th><th rowspan="2">${hf('PROG', 'Program Creation')}</th>
    <th rowspan="2">${hf('ROY', 'Royalty Updation', avg == null ? '' : `<div class="hsub" title="Average whole days from Program Creation to Royalty Updation, for the ${rd.length} Study Centers shown (finished: days taken · open: days so far)">avg ${avg.toFixed(1)} days after Program Creation</div>`)}</th>
    <th colspan="2" class="grp">Settlement</th><th rowspan="2">${hf('ORDER', 'Study Material Order')}</th>
    ${OPT.filter(o => S.optCols.has(o[0])).map(o => `<th rowspan="2">${o[1]}</th>`).join('')}</tr>
    <tr class="r2"><th>${hf('KITS', 'Kits Settlement')}</th><th>${hf('SETS', 'Set Settlement')}</th></tr></thead><tbody>
    ${pageRows.map(r => trRow(r)).join('') || `<tr><td colspan="20" class="mut" style="padding:20px">No Study Centers match these filters.</td></tr>`}</tbody></table></div>
   ${pages > 1 ? `<div class="pager">Page ${S.page + 1} of ${pages} <button class="btn sm" id="pp" ${S.page ? '' : 'disabled'}>‹ Prev</button><button class="btn sm" id="pn" ${S.page < pages - 1 ? '' : 'disabled'}>Next ›</button></div>` : ''}</div>`;
  const setF = (k, val) => { const f2 = { ...S.filters }; if (val === undefined || val === '' || val === false) delete f2[k]; else f2[k] = val; S.filters = f2; S.page = 0; };
  v.querySelectorAll('.fb1 [data-k]').forEach(el => { el.oninput = el.onchange = () => { const k = el.dataset.k; setF(k, el.type === 'checkbox' ? el.checked : el.value);
    if (el.type === 'search') { clearTimeout(S._qt); S._qt = setTimeout(() => { render(); const i = $('[data-k=q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); } else render(); }; });
  v.querySelector('.mfil').onclick = () => { S.fopen = !S.fopen; v.querySelector('.fb1').classList.toggle('open', S.fopen); };
  v.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { setF(b.dataset.rm); render(); });
  if ($('#clr')) $('#clr').onclick = () => { S.filters = {}; S.page = 0; render(); };
  $('#srt').onchange = e => { S.sort = e.target.value; render(); };
  $('#xls').onclick = () => exportRows(list, 'xlsx');
  $('#cols').onclick = () => {
    openModal(`<div class="mh"><h2>Extra columns</h2><button class="x" onclick="closeModal()">✕</button></div><div class="mb">${OPT.map(o => `<label class="chip" style="margin:4px"><input type="checkbox" value="${o[0]}" ${S.optCols.has(o[0]) ? 'checked' : ''}> ${o[1]}</label>`).join('')}</div><div class="mf"><button class="btn pri" id="colok">Apply</button></div>`);
    $('#colok').onclick = () => { S.optCols = new Set([...$('#mbox').querySelectorAll('input:checked')].map(i => i.value)); localStorage.setItem('ct_cols', JSON.stringify([...S.optCols])); closeModal(); render(); };
  };
  if ($('#pp')) $('#pp').onclick = () => { S.page--; render(); }; if ($('#pn')) $('#pn').onclick = () => { S.page++; render(); };
  v.querySelectorAll('.hf').forEach(b => b.onclick = e => { e.stopPropagation(); colPop(b); });
  const tb = v.querySelector('tbody');
  tb.onclick = e => {
    const chk = e.target.closest('.chk input'); if (chk) { e.stopPropagation(); if (chk.checked) markDone(chk.dataset.id, +chk.dataset.v, chk); return; }
    if (e.target.closest('.chk')) return;
    const na = e.target.closest('[data-na]'); if (na) { e.stopPropagation(); setNA(na.dataset.na, na.dataset.on === '1', na.dataset.cn); return; }
    const sl = e.target.closest('.rsel'); if (sl) { e.stopPropagation(); const id = sl.dataset.cs; sl.checked ? S.sel.add(id) : S.sel.delete(id); sl.closest('tr').classList.toggle('sel', sl.checked); return; }
    const tr = e.target.closest('tr[data-cs]'); if (tr) openCenter(tr.dataset.cs);
  };
  if ($('#pgall')) $('#pgall').onchange = e => { pageRows.forEach(r => e.target.checked ? S.sel.add(r.cs_id) : S.sel.delete(r.cs_id)); render(); };
  if ($('#selall')) $('#selall').onclick = () => { list.forEach(r => S.sel.add(r.cs_id)); render(); };
  if ($('#escsel')) $('#escsel').onclick = () => {
    const f2 = S.filters, taskLevel = f2.stage || f2.owner || f2.dept || f2.sla || f2.aging || f2.blocked;
    const ids = []; rows().filter(r => S.sel.has(r.cs_id)).forEach(r => STAGES.forEach(s => { const t = r.tasks[s]; if (t?.status === 'active' && (!taskLevel || taskMatches(t, s, f2))) ids.push(t.id); }));
    escalate(ids);
  };
  nameResizer(); fitTable();
}

/* ---------- column filter popover ---------- */
function colPop(btn) {
  closeColPop();
  const col = btn.dataset.col, f = S.filters, isStage = COLS.includes(col);
  let html = '';
  const sortBtns = list => `<div class="pg"><div class="pl">Sort</div><div class="pchips">${list.map(([k, l]) => `<button class="pc ${S.sort === k ? 'on' : ''}" data-sort="${k}">${l}</button>`).join('')}</div></div>`;
  if (isStage) {
    const kind = { FEES: 'csm', WEB: 'ops', PROG: 'ops', ORDER: 'ops', ROY: 'roy', KITS: 'kits', SETS: 'sets' }[col];
    const ids = new Set(); rows().forEach(r => { const t = r.tasks?.[col]; const o = t ? t.owner : r[kind]; if (o) ids.add(o); });
    const ppl = [...ids].map(id => [id, pname(id)]).sort((a, b) => a[1].localeCompare(b[1]));
    const cur = f['p_' + col] || '', cs = f['s_' + col] || '';
    html = `<div class="pt">${esc(SN[col])}</div>
     <div class="pg"><div class="pl">Person</div><input class="inp ps" placeholder="Find a name…"><div class="plist">
      <button class="pi ${!cur ? 'on' : ''}" data-p="">Everyone</button>${ppl.map(([id, n]) => `<button class="pi ${cur === id ? 'on' : ''}" data-p="${esc(id)}">${avatar(n)} ${esc(n)}${S.me.pid === id ? ' <span class="mut">(me)</span>' : ''}</button>`).join('')}
      <button class="pi ${cur === '__none' ? 'on' : ''}" data-p="__none"><span class="mut">Not mapped</span></button></div></div>
     <div class="pg"><div class="pl">Status</div><div class="pchips"><button class="pc ${!cs ? 'on' : ''}" data-s="">Any</button>${ST_OPTS.map(([k, l]) => `<button class="pc ${cs === k ? 'on' : ''}" data-s="${k}">${l}</button>`).join('')}</div></div>
     ${col === 'ROY' ? sortBtns([['roy_d', 'Most days since Program Creation first']]) : ''}`;
  } else if (col === 'name') {
    const [op, n] = (f.steps && f.steps !== 'all' ? f.steps : 'ge:').split(':');
    html = `<div class="pt">Study Center</div>
     <div class="pg"><div class="pl">Steps done (out of 7, SIP out of 4)</div><div class="prow"><select class="inp" id="sop">${STEP_OPS.map(([k, l]) => `<option value="${k}" ${op === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input class="inp" id="sn" type="number" min="0" max="7" value="${esc(n || '')}" placeholder="0–7" style="width:70px"><button class="btn sm pri" id="sapply">Apply</button></div>
      <div class="pchips" style="margin-top:6px"><button class="pc ${f.steps === 'all' ? 'on' : ''}" data-steps="all">All steps done</button><button class="pc" data-steps="">Any</button></div></div>
     ${sortBtns([['name', 'A–Z'], ['name_d', 'Z–A'], ['code', 'Code'], ['steps_d', 'Most steps done'], ['steps_a', 'Fewest steps done'], ['state', 'State']])}`;
  } else {
    const k = col === 'type' ? 'ctype' : 'tag', opts = col === 'type' ? ['Study Center', 'SIP'] : ['New', 'Old'];
    html = `<div class="pt">${col === 'type' ? 'Type' : 'New / Old'}</div><div class="pg"><div class="pchips"><button class="pc ${!f[k] ? 'on' : ''}" data-v="" data-key="${k}">Any</button>${opts.map(o => `<button class="pc ${f[k] === o ? 'on' : ''}" data-v="${o}" data-key="${k}">${o}</button>`).join('')}</div></div>`;
  }
  const pop = document.createElement('div'); pop.className = 'colpop'; pop.id = 'colpop'; pop.innerHTML = html; document.body.appendChild(pop);
  const r = btn.getBoundingClientRect(), w = pop.offsetWidth;
  pop.style.left = Math.max(8, Math.min(r.left - 8, innerWidth - w - 8)) + 'px'; pop.style.top = Math.min(r.bottom + 6, innerHeight - pop.offsetHeight - 8) + 'px';
  const set = (k, val) => { const f2 = { ...S.filters }; if (!val) delete f2[k]; else f2[k] = val; S.filters = f2; S.page = 0; closeColPop(); render(); };
  pop.querySelectorAll('[data-p]').forEach(b => b.onclick = () => set('p_' + col, b.dataset.p));
  pop.querySelectorAll('[data-s]').forEach(b => b.onclick = () => set('s_' + col, b.dataset.s));
  pop.querySelectorAll('[data-key]').forEach(b => b.onclick = () => set(b.dataset.key, b.dataset.v));
  pop.querySelectorAll('[data-steps]').forEach(b => b.onclick = () => set('steps', b.dataset.steps));
  pop.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => { S.sort = b.dataset.sort; closeColPop(); render(); });
  const ps = pop.querySelector('.ps'); if (ps) { ps.focus(); ps.oninput = () => { const q = ps.value.toLowerCase(); pop.querySelectorAll('.pi[data-p]').forEach(b => b.hidden = q && !b.textContent.toLowerCase().includes(q)); }; }
  const sa = pop.querySelector('#sapply'); if (sa) { const go2 = () => { const n = pop.querySelector('#sn').value; if (n === '') return; set('steps', pop.querySelector('#sop').value + ':' + Math.max(0, Math.min(7, +n))); }; sa.onclick = go2; pop.querySelector('#sn').onkeydown = e => { if (e.key === 'Enter') go2(); }; }
  setTimeout(() => document.addEventListener('mousedown', S._popOut = e => { if (!e.target.closest('#colpop')) closeColPop(); }), 0);
}
function closeColPop() { const p = $('#colpop'); if (p) p.remove(); if (S._popOut) { document.removeEventListener('mousedown', S._popOut); S._popOut = null; } }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeColPop(); });

/* ---------- layout: full-height table, resizable frozen area ---------- */
function fitTable() {
  const tw = $('#twrap'); if (!tw) return;
  const r1 = tw.querySelector('thead tr'); if (r1) tw.querySelectorAll('thead tr.r2 th').forEach(th => th.style.top = r1.offsetHeight + 'px');
  const top = tw.getBoundingClientRect().top + window.scrollY, pager = $('.trk .pager') ? 44 : 0;
  tw.style.height = Math.max(320, innerHeight - top - pager - (innerWidth <= 900 ? 110 : 18)) + 'px';
}
window.addEventListener('resize', () => { if (S.view === 'tracker') fitTable(); });
function nameResizer() {
  const tk = $('#tk'), h = $('#nres'); if (!tk || !h) return;
  const saved = +localStorage.getItem('ct_nw'); if (saved) tk.style.setProperty('--nw', saved + 'px');
  h.onmousedown = e => {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, w0 = tk.querySelector('thead .f3').getBoundingClientRect().width; document.body.classList.add('resizing');
    const mv = ev => { const w = Math.max(150, Math.min(520, w0 + ev.clientX - x0)); tk.style.setProperty('--nw', w + 'px'); };
    const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); document.body.classList.remove('resizing');
      localStorage.setItem('ct_nw', parseInt(getComputedStyle(tk).getPropertyValue('--nw')) || 240); };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
  };
  h.ondblclick = e => { e.stopPropagation(); localStorage.removeItem('ct_nw'); tk.style.removeProperty('--nw'); };
}

/* ---------- rows ---------- */
// a center whose 2027-28 workflow has not been started yet: one clear line instead of seven empty cells
function notStartedCell(r) {
  if (r.wf && r.wf !== 'not_started') return '';
  if (r.upcoming) return `<td colspan="7"><span class="nstart">Not started yet — upcoming center (not in the Master Sheet yet)</span>${M.data?.can_edit ? ` <button class="btn sm pri" onclick="event.stopPropagation();activateUpcoming('${r.row_key}','${esc(r.name).replace(/'/g, '')}')">Activate</button>` : ''}</td>`;
  const miss = []; if (!r.ops) miss.push('Ops POC'); if (r.ctype !== 'SIP' && !r.csm) miss.push('CSM'); if (!r.roy) miss.push('Royalty owner'); if (!r.kits) miss.push('Kits owner'); if (!r.sets) miss.push('Set owner');
  const msg = 'Workflow not started yet' + (miss.length ? ` — <b>${esc(miss.join(', '))}</b> not mapped` : '');
  return `<td colspan="7"><span class="nstart ${miss.length ? '' : 'ready'}">${msg}</span>${M.data?.can_edit && r.active !== false ? ` <button class="btn sm pri" onclick="event.stopPropagation();startWorkflows(['${r.cs_id}'])">Start workflow</button>` : ''}</td>`;
}
function trRow(r) {
  const ri = rowInfo(r), oc = S.optCols, st = stepsOf(r), cn = esc(r.name).replace(/'/g, '');
  const cell = s => {
    const t = r.tasks[s]; if (!t) return `<td><span class="cap wait">Not activated</span></td>`;
    const kind = STAGE_KIND[s], canPick = M.data?.can_edit && t.status !== 'na' && t.status !== 'completed';
    const who = t.status === 'completed' ? 'by ' + esc(pname(t.completed_by)) + ' · ' + fmt(t.completed_at)
      : t.na_marked ? 'by ' + esc(pname(t.completed_by)) + ' · ' + fmt(t.completed_at)
      : t.status === 'na' ? '' : (t.owner ? esc(pname(t.owner)) : '<span class="nm">Not mapped</span>');
    let cap = capHtml(t, true), extra = '';
    if (s === 'ROY') { const d = royDays(r);
      if (t.status === 'active') cap = '<span class="cap ok">● Action required</span>';
      if (d) extra = `<span class="days">${d.done ? (d.sip ? 'took ' : 'done ') + daysTxt(d) + (d.sip ? '' : ' after Program Creation') : (d.sip ? daysTxt(d) + ' since start' : (d.days ? daysTxt(d) + ' since Program Creation' : 'Program Creation done today'))}</span>`; }
    const naBtn = s === 'WEB' && t.can_na && (t.na_marked || ['active', 'waiting'].includes(t.status)) ? (t.na_marked ? `<button class="undo" data-na="${t.id}" data-on="0" data-cn="${cn}">Undo N/A</button>` : `<button class="nabtn" data-na="${t.id}" data-on="1" data-cn="${cn}" title="Website push is not needed for this center">N/A</button>`) : '';
    return `<td><div class="cell">${cap}${extra}${who ? (canPick ? `<button class="ow pick" title="Choose the person for this step" onclick="event.stopPropagation();pickPerson('${r.cs_id}','${kind}','${t.owner || ''}','${cn}','${SN[s]}')">${who} ✎</button>` : `<span class="ow">${who}</span>`) : ''}<div class="cacts">${t.can_done ? `<label class="chk" title="Mark Done"><input type="checkbox" data-id="${t.id}" data-v="${t.version}"> Done</label>` : ''}${naBtn}${t.can_undo ? `<button class="undo" onclick="event.stopPropagation();undoDone('${t.id}')" title="Undo is possible for 10 minutes">↶ Undo</button>` : ''}</div></div></td>`;
  };
  const opt = { session: () => `<td>${esc(r.session)}</td>`, ops: () => `<td>${esc(pname(r.ops))}</td>`, csm: () => `<td>${r.ctype === 'SIP' ? '<span class="mut">N/A</span>' : esc(pname(r.csm))}</td>`,
    fin: () => `<td class="small">R: ${esc(pname(r.roy))}<br>K: ${esc(pname(r.kits))} · S: ${esc(pname(r.sets))}</td>`,
    stage: () => `<td>${ri.active.map(s => SHORT[s]).join(', ') || (r.wf === 'completed' ? '<span class="cap done">Complete</span>' : '—')}</td>`,
    owner: () => `<td>${ri.owners.map(o => esc(pname(o))).join('<br>') || '—'}</td>`,
    sla: () => `<td>${ri.worst.t ? capHtml(ri.worst.t, true) : '—'}</td>`,
    pending: () => `<td class="nowrap">${ri.active.length ? (ri.maxEl > 240 ? agingLabel(ri.maxEl, 240) : dur(ri.maxEl)) : '—'}</td>`,
    upd: () => `<td class="small nowrap">${fmt(r.last_update)}</td>`, esc: () => `<td>${r.open_escalations ? `<span class="cap ok">${r.open_escalations} open</span>` : '—'}</td>` };
  const full = st.total && st.done >= st.total;
  return `<tr data-cs="${r.cs_id}" class="${S.sel.has(r.cs_id) ? 'sel' : ''}"><td class="f0">${S.me.escalate ? `<input type="checkbox" class="rsel" data-cs="${r.cs_id}" ${S.sel.has(r.cs_id) ? 'checked' : ''} ${ri.active.length ? '' : 'disabled'} aria-label="Select">` : ''}</td>
   <td class="f1">${r.ctype === 'SIP' ? '<span class="badge sip">SIP</span>' : '<span class="badge">Study Center</span>'}</td><td class="f2">${r.tag === 'New' ? '<span class="cap info">New</span>' : '<span class="cap wait">Old</span>'}</td>
   <td class="f3 cn"><div class="nmrow"><b title="${esc(r.name)}">${esc(r.name)}</b><span class="steps ${full ? 'full' : ''}" title="${st.done} of ${st.total} steps done">${st.done}/${st.total}</span></div><span>${esc(r.code)}${r.state ? ' · ' + esc(r.state) : ''}${ri.blocked ? ' · <span style="color:#2C2C2E;font-weight:600">Blocked</span>' : ''}</span></td>
   ${notStartedCell(r) || COLS.map(cell).join('')}${OPT.filter(o => oc.has(o[0])).map(o => opt[o[0]]()).join('')}</tr>`;
}

/* ---------- Website Push N/A ---------- */
function setNA(taskId, on, centerName) {
  openModal(`<div class="mh"><h2>${on ? 'Website Push not required' : 'Undo N/A'} — ${esc(centerName)}</h2><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb form">${on ? '<p>Website Push is marked <b>N/A</b> for this center and counts as done. Program Creation opens as soon as Fees Finalization is done.</p><label>Reason (optional)</label><input class="inp" id="nar" placeholder="e.g. Website already live">'
     : '<p>Website Push becomes a normal step again. If Fees Finalization is done, its 4-working-hour timer starts now. Steps that already opened stay as they are.</p>'}</div>
   <div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="naok">${on ? 'Mark N/A' : 'Undo N/A'}</button></div>`);
  $('#naok').onclick = async () => {
    const b = $('#naok'); b.disabled = true;
    try { const r = await rpc('ct_set_na', { p_ds: S.ds, p_task: taskId, p_na: on, p_reason: on ? ($('#nar').value.trim() || null) : null });
      closeModal(); toast(on ? 'Website Push marked N/A' + (r.activated?.length ? ' · next step opened' : '') : 'N/A removed'); await loadBoard(); }
    catch (e) { errToast(e); b.disabled = false; }
  };
}
