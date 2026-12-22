/* Task Tracker (v2.7): full-height table, resizable frozen area, column filters, steps done, Royalty days */
'use strict';

const OPT = [['session', 'Session'], ['ops', 'Ops POC'], ['csm', 'CSM'], ['fin', 'Finance owners'], ['stage', 'Open steps'], ['owner', 'With'], ['sla', 'Timing'], ['pending', 'Time open'], ['upd', 'Last update'], ['esc', 'Follow-ups']];
const COLS = ['WEB', 'PROG', 'ROY', 'KITS', 'SET1', 'SETS', 'ORDER'];
const ST_OPTS = [['done', 'Done'], ['action', 'Action required'], ['waiting', 'Waiting for an earlier step'], ['na', 'N/A'], ['nomap', 'Person not mapped'], ['notstarted', 'Workflow not started']];
const SORTS = [['attention', 'Needs attention first'], ['name', 'Name A–Z'], ['name_d', 'Name Z–A'], ['code', 'Code'], ['steps_d', 'Most steps done'], ['steps_a', 'Fewest steps done'], ['state', 'State'], ['roy_d', 'Days since Program Creation'], ['upd', 'Recently updated']];
const STEP_OPS = [['eq', '='], ['ge', '≥'], ['le', '≤'], ['gt', '>'], ['lt', '<']];

/* ---------- per-row helpers ---------- */
function stepsOf(r) {                                   // N/A marked by a person counts as done; structural N/A (SIP) is not a step
  const total = r.ctype === 'SIP' ? 5 : 7;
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
const daysWord = n => n === 0 ? 'today' : n === 1 ? '1 day' : n + ' days';
// v2.14: every step is independent — no step waits for another (kept for the Royalty-days figure only)
function depsOf(r, s) { return []; }
function depsOfOld(r, s) {
  const sip = r.ctype === 'SIP', d = { PROG: ['WEB'], ROY: sip ? [] : ['PROG'], KITS: sip ? [] : ['PROG'], SETS: sip ? [] : ['PROG'], ORDER: ['KITS', 'SETS'] }[s] || [];
  return d.flatMap(x => r.tasks?.[x]?.na_marked ? depsOf(r, x) : [x]).filter(x => r.tasks?.[x] && !(r.tasks[x].status === 'na' && !r.tasks[x].na_marked));
}
function pendDays(t) { return t && t.activated_at ? dayDiff(t.activated_at, new Date()) : 0; }
// hover text: what the day count is measured from
function stepTip(r, s, t) {
  const L = [SN[s]], deps = depsOf(r, s), done = deps.map(d => r.tasks[d]).filter(x => x && x.status === 'completed').sort((a, b) => String(b.completed_at).localeCompare(String(a.completed_at)));
  const start = 'the 2027-28 workflow start' + (r.activated_at ? ' (' + fmt(r.activated_at) + ')' : '');
  if (t.na_marked) { L.push('Not required · marked by ' + pname(t.completed_by) + ' on ' + fmt(t.completed_at)); if (t.na_reason) L.push('“' + t.na_reason + '”'); return L.join('\n'); }
  if (t.status === 'na') { L.push('Not part of the ' + r.ctype + ' workflow'); return L.join('\n'); }
  if (t.status === 'completed') {
    L.push('Done by ' + pname(t.completed_by) + ' on ' + fmtFull(t.completed_at));
    if (done[0] && done[0].completed_at <= t.completed_at) L.push(daysWord(dayDiff(done[0].completed_at, t.completed_at)).replace('today', 'Same day') + ' after ' + SN[deps.find(d => r.tasks[d] === done[0])] + ' was done');
    else if (!deps.length && r.activated_at) L.push(daysWord(dayDiff(r.activated_at, t.completed_at)).replace('today', 'Same day') + ' after the workflow started');
    if (t.completed_by && t.owner && t.completed_by !== t.owner) L.push('Step owner: ' + pname(t.owner));
    return L.join('\n');
  }
  if (t.status === 'waiting') {
    const open = deps.filter(d => r.tasks[d].status !== 'completed');
    L.push('Waiting for ' + (open.map(d => SN[d] + ' (' + (r.tasks[d].owner ? pname(r.tasks[d].owner) : 'not mapped') + ')').join(' and ') || 'an earlier step'));
    L.push('With ' + (t.owner ? pname(t.owner) : 'nobody yet — person not mapped') + ' once it opens');
    return L.join('\n');
  }
  L.push('Open · with ' + (t.owner ? pname(t.owner) : 'nobody — person not mapped'));
  if (t.raised) L.push('Raised to Finance by ' + pname(t.raised_by) + ' on ' + fmt(t.raised_at));
  return L.join('\n');
}
function pendCap(t) { return `<span class="cap open">Open</span>`; }
// one line beside the name: who it is pending with and for how long
function withLine(r) {
  if (!r.wf || r.wf === 'not_started') return '';
  if (r.wf === 'completed') return '<div class="with done">✓ All steps done</div>';
  const act = STAGES.filter(s => r.tasks?.[s]?.status === 'active').map(s => ({ s, t: r.tasks[s], n: pendDays(r.tasks[s]) })).sort((a, b) => b.n - a.n);
  if (!act.length) return '';
  const who = [...new Set(act.map(a => a.t.owner ? pname(a.t.owner) : 'Not mapped'))], n = act[0].n;
  const tip = act.map(a => `${SN[a.s]} — ${a.t.owner ? pname(a.t.owner) : 'not mapped'} — open · ${daysWord(a.n)}`).join('\n');
  return `<div class="with" data-tip="${esc(tip)}"><i class="odot ${n >= 3 ? 'warm' : ''}"></i>With <b>${esc(who[0])}</b>${who.length > 1 ? ` +${who.length - 1}` : ''} · ${daysWord(n)}</div>`;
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
  if (f._nomap) list = list.filter(r => STAGES.some(s => cellState(r, s) === 'nomap'));
  if (f.state) list = list.filter(r => (r.state || '—') === f.state);
  if (f.steps) list = list.filter(r => stepsTest(f.steps, stepsOf(r)));
  if (f.aged) list = list.filter(r => STAGES.some(s => r.tasks?.[s]?.status === 'active' && pendDays(r.tasks[s]) >= 3));
  if (f.mine && S.me.pid) list = list.filter(r => STAGES.some(s => r.tasks?.[s]?.owner === S.me.pid) || [r.ops, r.csm, r.roy, r.kits, r.sets].includes(S.me.pid));
  for (const s of COLS) {
    const p = f['p_' + s], st = f['s_' + s];
    if (p) list = list.filter(r => { const t = r.tasks?.[s]; const o = t ? t.owner : ({ FEES: r.csm, WEB: r.ops, PROG: r.ops, SET1: r.ops, ORDER: r.sets, ROY: r.roy, KITS: r.kits, SETS: r.sets }[s]); return p === '__none' ? !o && cellState(r, s) !== 'na' : o === p; });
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
  if (!S.optCols) { try { S.optCols = new Set(JSON.parse(localStorage.getItem('ct_cols2') || '[]')); } catch { S.optCols = new Set(); } }
  const f = S.filters, list = trackerRows();
  const PG = 200, pages = Math.max(1, Math.ceil(list.length / PG)); if (S.page >= pages) S.page = 0;
  const pageRows = list.slice(S.page * PG, S.page * PG + PG);
  const states = [...new Set(rows().map(r => r.state || '—'))].sort((a, b) => a === '—' ? 1 : b === '—' ? -1 : a.localeCompare(b));
  const canEsc = S.me.escalate;
  // chips: every active filter is removable
  const chipList = [];
  for (const [k, val] of Object.entries(f)) {
    if (val === undefined || val === '' || val === false) continue;
    if (k === '_act') { chipList.push([k, 'Has a step with action required']); continue; }
    if (k === '_nomap') { chipList.push([k, 'Has a step with no person mapped']); continue; }
    if (k === 'q') chipList.push([k, `“${val}”`]);
    else if (k === 'state') chipList.push([k, 'State: ' + val]);
    else if (k === 'steps') chipList.push([k, stepsLabel(val)]);
    else if (k === 'mine') chipList.push([k, 'Only my centers']);
    else if (k === 'aged') chipList.push([k, 'A step open 3+ days']);
    else if (k.startsWith('p_')) chipList.push([k, SN[k.slice(2)] + ': ' + (val === '__none' ? 'not mapped' : pname(val))]);
    else if (k.startsWith('s_')) chipList.push([k, SN[k.slice(2)] + ': ' + (ST_OPTS.find(o => o[0] === val)?.[1] || val)]);
    else if (k === 'ctype' || k === 'tag') chipList.push([k, val]);
    else chipList.push([k, (FLABEL[k] || k) + ': ' + fval(k, val)]);
  }
  const rd = list.map(royDays).filter(d => d && !d.sip), avg = rd.length ? rd.reduce((a, d) => a + d.days, 0) / rd.length : null;
  const hf = (col, label, extra = '') => { const on = col === 'name' ? !!(f.steps || f.ctype || f.tag) : col === 'type' ? !!f.ctype : col === 'tag' ? !!f.tag : !!(f['p_' + col] || f['s_' + col]);
    return `<div class="th"><span>${label}</span><button class="hf ${on ? 'on' : ''}" data-col="${col}" title="Filter and sort" aria-label="Filter ${esc(label)}"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg></button></div>${extra}`; };
  const ic = { s: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    cols: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/></svg>',
    xls: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3"/></svg>' };
  v.innerHTML = `<div class="trk">
   <div class="tbar fb1 ${S.fopen ? 'open' : ''}">
    <label class="srch">${ic.s}<input type="search" placeholder="Search center, code, city" data-k="q" value="${esc(f.q || '')}"></label><button class="btn sm mfil" type="button">Filters ▾</button>
    <select class="tsel ${f.state ? 'on' : ''}" data-k="state"><option value="">All states</option>${states.map(s => `<option ${f.state === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
    <select class="tsel ${f.steps ? 'on' : ''}" data-k="steps"><option value="">Steps: any</option>${[['all', 'All steps done'], ['ge:5', '5 or more done'], ['ge:3', '3 or more done'], ['lt:3', 'Less than 3 done'], ['lt:2', 'Less than 2 done'], ['eq:0', 'None done yet']].map(([k, l]) => `<option value="${k}" ${f.steps === k ? 'selected' : ''}>${l}</option>`).join('')}${f.steps && !['all', 'ge:5', 'ge:3', 'lt:3', 'lt:2', 'eq:0'].includes(f.steps) ? `<option value="${esc(f.steps)}" selected>${esc(stepsLabel(f.steps))}</option>` : ''}</select>
    ${S.me.pid ? `<label class="tog ${f.mine ? 'on' : ''}"><input type="checkbox" data-k="mine" ${f.mine ? 'checked' : ''}>Only mine</label>` : ''}
    ${chipList.filter(([k]) => !['q', 'state', 'steps', 'mine'].includes(k)).map(([k, l]) => `<span class="chip fc">${esc(l)}<button data-rm="${k}" aria-label="Remove">✕</button></span>`).join('')}
    ${chipList.length ? '<button class="lnk" id="clr">Clear all</button>' : ''}
    <span class="sp"></span>
    ${canEsc && S.sel.size ? `<button class="btn sm pri" id="escsel">Follow up ${S.sel.size} selected</button><button class="lnk" id="selnone">Unselect</button>` : ''}
    <span class="cnt"><b>${list.length}</b> centers</span>
    <select class="tsel" id="srt" title="Sort">${SORTS.map(([k, l]) => `<option value="${k}" ${(S.sort || 'attention') === k ? 'selected' : ''}>↕ ${l}</option>`).join('')}</select>
    <button class="ibtn" id="cols" title="Extra columns">${ic.cols}</button><button class="ibtn" id="xls" title="Export to Excel">${ic.xls}</button></div>
   <div class="twrap" id="twrap"><table class="tk" id="tk"><thead><tr>
    <th class="f0" rowspan="2">${canEsc ? '<input type="checkbox" id="pgall" title="Select page">' : ''}</th>
    <th class="f3" rowspan="2">${hf('name', 'Study Center')}<span class="nres" id="nres" title="Drag to resize the frozen columns · double-click to reset"></span></th>
    <th rowspan="2">${hf('WEB', 'Website Push')}</th><th rowspan="2">${hf('PROG', 'Program Creation')}</th>
    <th rowspan="2">${hf('ROY', 'Royalty Updation', avg == null ? '' : `<div class="hsub" data-tip="Average whole days from Program Creation to Royalty Updation for the ${rd.length} Study Centers shown.\nFinished: days taken · still open: days so far">avg ${avg.toFixed(1)} days after Program Creation</div>`)}</th>
    <th colspan="3" class="grp">Settlement</th><th rowspan="2">${hf('ORDER', 'Study Material Order')}</th>
    ${OPT.filter(o => S.optCols.has(o[0])).map(o => `<th rowspan="2">${o[1]}</th>`).join('')}</tr>
    <tr class="r2"><th>${hf('KITS', 'Admission Form Settlement')}</th><th>${hf('SET1', 'Set 1 Settlement')}</th><th>${hf('SETS', 'Set 2 Settlement')}</th></tr></thead><tbody>
    ${pageRows.map(r => trRow(r)).join('') || `<tr><td colspan="20" class="mut" style="padding:20px">No Study Centers match these filters.</td></tr>`}</tbody></table></div>
   ${pages > 1 ? `<div class="pager">Page ${S.page + 1} of ${pages} <button class="btn sm" id="pp" ${S.page ? '' : 'disabled'}>‹ Prev</button><button class="btn sm" id="pn" ${S.page < pages - 1 ? '' : 'disabled'}>Next ›</button></div>` : ''}</div>`;
  const bar = v.querySelector('.tbar'), hs = $('#hslot'); if (hs && bar) hs.replaceChildren(bar);
  const setF = (k, val) => { const f2 = { ...S.filters }; if (val === undefined || val === '' || val === false) delete f2[k]; else f2[k] = val; S.filters = f2; S.page = 0; };
  bar.querySelectorAll('[data-k]').forEach(el => { el.oninput = el.onchange = () => { const k = el.dataset.k; setF(k, el.type === 'checkbox' ? el.checked : el.value);
    if (el.type === 'search') { clearTimeout(S._qt); S._qt = setTimeout(() => { render(); const i = $('[data-k=q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); } else render(); }; });
  bar.querySelector('.mfil').onclick = () => { S.fopen = !S.fopen; bar.classList.toggle('open', S.fopen); };
  bar.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { setF(b.dataset.rm); render(); });
  if ($('#clr')) $('#clr').onclick = () => { S.filters = {}; S.page = 0; render(); };
  $('#srt').onchange = e => { S.sort = e.target.value; render(); };
  $('#xls').onclick = () => exportRows(list, 'xlsx');
  $('#cols').onclick = () => {
    openModal(`<div class="mh"><h2>Extra columns</h2><button class="x" onclick="closeModal()">✕</button></div><div class="mb">${OPT.map(o => `<label class="chip" style="margin:4px"><input type="checkbox" value="${o[0]}" ${S.optCols.has(o[0]) ? 'checked' : ''}> ${o[1]}</label>`).join('')}</div><div class="mf"><button class="btn pri" id="colok">Apply</button></div>`);
    $('#colok').onclick = () => { S.optCols = new Set([...$('#mbox').querySelectorAll('input:checked')].map(i => i.value)); localStorage.setItem('ct_cols2', JSON.stringify([...S.optCols])); closeModal(); render(); };
  };
  if ($('#pp')) $('#pp').onclick = () => { S.page--; render(); }; if ($('#pn')) $('#pn').onclick = () => { S.page++; render(); };
  v.querySelectorAll('.hf').forEach(b => b.onclick = e => { e.stopPropagation(); colPop(b); });
  const tb = v.querySelector('tbody');
  tb.onclick = e => {
    const chk = e.target.closest('.chk input'); if (chk) { e.stopPropagation(); if (chk.checked) markDone(chk.dataset.id, +chk.dataset.v, chk); return; }
    if (e.target.closest('.chk')) return;
    const na = e.target.closest('[data-na]'); if (na) { e.stopPropagation(); e.preventDefault(); setNA(na.dataset.na, na.dataset.on === '1', na.dataset.cn, na.dataset.sn); return; }
    const rz = e.target.closest('[data-raise]'); if (rz) { e.stopPropagation(); raiseFin(rz.dataset.raise, rz.dataset.on === '1', rz.dataset.cn); return; }
    const sl = e.target.closest('.rsel'); if (sl) { e.stopPropagation(); const id = sl.dataset.cs; sl.checked ? S.sel.add(id) : S.sel.delete(id); sl.closest('tr').classList.toggle('sel', sl.checked); clearTimeout(S._selT); S._selT = setTimeout(render, 400); return; }
    const tr = e.target.closest('tr[data-cs]'); if (tr) openCenter(tr.dataset.cs);
  };
  if ($('#pgall')) $('#pgall').onchange = e => { pageRows.forEach(r => e.target.checked ? S.sel.add(r.cs_id) : S.sel.delete(r.cs_id)); render(); };
  if ($('#selnone')) $('#selnone').onclick = () => { S.sel.clear(); render(); };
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
    const kind = { FEES: 'csm', WEB: 'ops', PROG: 'ops', SET1: 'ops', ORDER: 'sets', ROY: 'roy', KITS: 'kits', SETS: 'sets' }[col];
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
     <div class="pg"><div class="pl">Type</div><div class="pchips"><button class="pc ${!f.ctype ? 'on' : ''}" data-v="" data-key="ctype">Any</button>${['Study Center', 'SIP'].map(o => `<button class="pc ${f.ctype === o ? 'on' : ''}" data-v="${o}" data-key="ctype">${o}</button>`).join('')}</div></div>
     <div class="pg"><div class="pl">New / Old</div><div class="pchips"><button class="pc ${!f.tag ? 'on' : ''}" data-v="" data-key="tag">Any</button>${['New', 'Old'].map(o => `<button class="pc ${f.tag === o ? 'on' : ''}" data-v="${o}" data-key="tag">${o}</button>`).join('')}</div></div>
     <div class="pg"><div class="pl">Steps done (out of 6, SIP out of 4)</div><div class="prow"><select class="inp" id="sop">${STEP_OPS.map(([k, l]) => `<option value="${k}" ${op === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input class="inp" id="sn" type="number" min="0" max="6" value="${esc(n || '')}" placeholder="0–6" style="width:70px"><button class="btn sm pri" id="sapply">Apply</button></div>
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
  const sa = pop.querySelector('#sapply'); if (sa) { const go2 = () => { const n = pop.querySelector('#sn').value; if (n === '') return; set('steps', pop.querySelector('#sop').value + ':' + Math.max(0, Math.min(6, +n))); }; sa.onclick = go2; pop.querySelector('#sn').onkeydown = e => { if (e.key === 'Enter') go2(); }; }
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
  if (r.upcoming) return `<td colspan="7" class="nsc"><span class="nstart">Not started yet — upcoming center (not in the Master Sheet yet)</span>${M.data?.can_edit ? ` <button class="btn sm pri" onclick="event.stopPropagation();activateUpcoming('${r.row_key}','${esc(r.name).replace(/'/g, '')}')">Activate</button>` : ''}</td>`;
  const miss = []; if (!r.ops) miss.push('Ops POC'); if (r.ctype !== 'SIP' && !r.csm) miss.push('CSM'); if (!r.roy) miss.push('Royalty owner'); if (!r.kits) miss.push('Admission Form owner'); if (!r.sets) miss.push('Set 2 owner');
  const msg = 'Workflow not started yet' + (miss.length ? ` — <b>${esc(miss.join(', '))}</b> not mapped` : '');
  return `<td colspan="7" class="nsc"><span class="nstart ${miss.length ? '' : 'ready'}">${msg}</span>${M.data?.can_edit && r.active !== false ? ` <button class="btn sm pri" onclick="event.stopPropagation();startWorkflows(['${r.cs_id}'])">Start workflow</button>` : ''}</td>`;
}
function trRow(r) {
  const ri = rowInfo(r), oc = S.optCols, st = stepsOf(r), cn = esc(r.name).replace(/'/g, '');
  const cell = s => {
    const t = r.tasks[s]; if (!t) return `<td><span class="cq">—</span></td>`;
    const kind = STAGE_KIND[s], tip = esc(stepTip(r, s, t)), canPick = M.data?.can_edit && t.status !== 'na' && t.status !== 'completed';
    const pick = (label, cls) => canPick ? `<button class="ow pick ${cls || ''}" title="Choose the person for this step" onclick="event.stopPropagation();pickPerson('${r.cs_id}','${kind}','${t.owner || ''}','${cn}','${SN[s]}')">${label}</button>` : `<span class="ow ${cls || ''}">${label}</span>`;
    if (t.status === 'completed') return `<td class="sc"><div class="cell dn" data-tip="${tip}"><span class="cd">✓ ${fmt(t.completed_at).split(',')[0]}</span>${t.can_undo ? `<span class="cdt"><button class="undo" onclick="event.stopPropagation();undoDone('${t.id}')">Undo</button></span>` : ''}</div></td>`;
    if (t.na_marked) return `<td class="sc"><div class="cell" data-tip="${tip}"><span class="cq">N/A · not required</span>${t.can_na ? `<button class="undo" data-na="${t.id}" data-on="0" data-cn="${cn}">Undo N/A</button>` : ''}</div></td>`;
    if (t.status === 'na') return `<td class="sc"><div class="cell" data-tip="${tip}"><span class="cq">N/A</span></div></td>`;
    const ck = t.can_done ? `<label class="chk ck" title="Tick to mark Done"><input type="checkbox" data-id="${t.id}" data-v="${t.version}"><i></i></label>` : '<span class="ck0"></span>';
    const nab = t.can_na ? `<label class="nack" data-na="${t.id}" data-on="1" data-cn="${cn}" data-sn="${esc(SN[s])}" title="Not required for this center — mark N/A"><input type="checkbox" tabindex="-1"><i></i>N/A</label>` : '';
    let rz = '';
    if (s === 'SET1') rz = t.raised ? `<span class="rzd">Raised to Finance</span>${t.can_raise ? `<button class="rzb back" data-raise="${t.id}" data-on="0" data-cn="${cn}">Take back</button>` : ''}`
      : (t.can_raise ? `<button class="rzb" data-raise="${t.id}" data-on="1" data-cn="${cn}" title="Send this step to Finance (${esc(pname(r.sets || r.kits || r.roy))})">Raise to Finance ›</button>` : '');
    return `<td class="sc"><div class="oc ${t.raised ? 'raised' : ''}" data-tip="${tip}"><div class="cks">${ck}${nab}</div><div class="ot"><span class="ost">Open</span>${pick(t.owner ? esc(pname(t.owner)) : '<span class="nm">Not mapped</span>')}${rz}</div></div></td>`;
  };
  const opt = { session: () => `<td>${esc(r.session)}</td>`, ops: () => `<td>${esc(pname(r.ops))}</td>`, csm: () => `<td>${r.ctype === 'SIP' ? '<span class="mut">N/A</span>' : esc(pname(r.csm))}</td>`,
    fin: () => `<td class="small">Royalty: ${esc(pname(r.roy))}<br>Adm. Form: ${esc(pname(r.kits))} · Set 2: ${esc(pname(r.sets))}</td>`,
    stage: () => `<td>${ri.active.map(s => SHORT[s]).join(', ') || (r.wf === 'completed' ? '<span class="cap done">Complete</span>' : '—')}</td>`,
    owner: () => `<td>${ri.owners.map(o => esc(pname(o))).join('<br>') || '—'}</td>`,
    sla: () => `<td>${ri.worst.t ? capHtml(ri.worst.t, true) : '—'}</td>`,
    pending: () => `<td class="nowrap">${ri.active.length ? (ri.maxEl > 240 ? agingLabel(ri.maxEl, 240) : dur(ri.maxEl)) : '—'}</td>`,
    upd: () => `<td class="small nowrap">${fmt(r.last_update)}</td>`, esc: () => `<td>${r.open_escalations ? `<span class="cap ok">${r.open_escalations} open</span>` : '—'}</td>` };
  const full = st.total && st.done >= st.total;
  return `<tr data-cs="${r.cs_id}" class="${S.sel.has(r.cs_id) ? 'sel' : ''}"><td class="f0">${S.me.escalate ? `<input type="checkbox" class="rsel" data-cs="${r.cs_id}" ${S.sel.has(r.cs_id) ? 'checked' : ''} ${ri.active.length ? '' : 'disabled'} aria-label="Select">` : ''}</td>
   <td class="f3 cn"><div class="nmrow"><b title="${esc(r.name)}">${esc(r.name)}</b><span class="steps ${full ? 'full' : ''}" data-tip="${st.done} of ${st.total} steps done">${st.done}/${st.total}</span></div>
    <div class="meta">${[esc(r.code), r.state ? esc(r.state) : '', r.ctype === 'SIP' ? 'SIP' : '', r.tag === 'New' ? 'New' : ''].filter(Boolean).join(' · ')}${ri.blocked ? '<span class="mini">Blocked</span>' : ''}${r.wf === 'completed' ? '<span class="alld">✓ All done</span>' : ''}</div></td>
   ${notStartedCell(r) || COLS.map(cell).join('')}${OPT.filter(o => oc.has(o[0])).map(o => opt[o[0]]()).join('')}</tr>`;
}

/* ---------- N/A on any step ---------- */
function setNA(taskId, on, centerName, stageName) {
  const sn = stageName || 'This step';
  openModal(`<div class="mh"><h2>${on ? 'Mark N/A' : 'Undo N/A'} — ${esc(centerName)}</h2><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb form">${on ? `<p><b>${esc(sn)}</b> is not required for this center. It is marked <b>N/A</b> and counts as done.</p><label>Reason (optional)</label><input class="inp" id="nar" placeholder="e.g. not applicable this year">`
     : `<p><b>${esc(sn)}</b> becomes a normal open step again.</p>`}</div>
   <div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="naok">${on ? 'Mark N/A' : 'Undo N/A'}</button></div>`);
  $('#naok').onclick = async () => {
    const b = $('#naok'); b.disabled = true;
    try { await rpc('ct_set_na', { p_ds: S.ds, p_task: taskId, p_na: on, p_reason: on ? ($('#nar').value.trim() || null) : null });
      closeModal(); toast(on ? sn + ' marked N/A' : 'N/A removed'); await loadBoard(); }
    catch (e) { errToast(e); b.disabled = false; }
  };
}
/* ---------- Set 1 Settlement: raise to Finance / take back ---------- */
function raiseFin(taskId, on, centerName) {
  const r = rows().find(x => x.tasks?.SET1?.id === taskId), fin = r ? pname(r.sets || r.kits || r.roy) : 'Finance';
  openModal(`<div class="mh"><h2>${on ? 'Raise to Finance' : 'Take back'} — ${esc(centerName)}</h2><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb form">${on ? `<p>Set 1 Settlement moves to <b>${esc(fin)}</b> (Finance), who can then tick it. You can take it back later.</p><label>Note for Finance (optional)</label><input class="inp" id="rzn" placeholder="e.g. payment details shared on mail">`
     : `<p>Set 1 Settlement comes back to the Operations POC <b>${esc(r ? pname(r.ops) : '')}</b>.</p>`}</div>
   <div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="rzok">${on ? 'Raise to Finance' : 'Take back'}</button></div>`);
  $('#rzok').onclick = async () => {
    const b = $('#rzok'); b.disabled = true;
    try { await rpc('ct_raise_finance', { p_ds: S.ds, p_task: taskId, p_raise: on, p_note: on ? ($('#rzn').value.trim() || null) : null });
      closeModal(); toast(on ? 'Raised to ' + fin : 'Taken back'); await loadBoard(); }
    catch (e) { errToast(e); b.disabled = false; }
  };
}

/* ---------- hover tooltip (cells, names, header) ---------- */
(function () {
  let tipEl = null, cur = null;
  const hide = () => { if (tipEl) tipEl.style.opacity = 0; cur = null; };
  document.addEventListener('mouseover', e => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (el === cur) return; if (!el) return hide();
    cur = el; if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tipbox'; document.body.appendChild(tipEl); }
    const lines = el.dataset.tip.split('\n'); tipEl.innerHTML = '<b>' + esc(lines[0]) + '</b>' + lines.slice(1).map(l => '<div>' + esc(l) + '</div>').join('');
    const r = el.getBoundingClientRect(); tipEl.style.opacity = 1;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let x = Math.min(Math.max(8, r.left), innerWidth - w - 8), y = r.bottom + 6; if (y + h > innerHeight - 8) y = r.top - h - 6;
    tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
  });
  document.addEventListener('scroll', hide, true);
})();
