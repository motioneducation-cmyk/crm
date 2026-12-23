/* Master data: Study Centers + People, live-linked to the "Study Center Master" Google Sheet */
'use strict';
const M = { data: null, at: 0, mode: localStorage.getItem('ct_cmode') || 'tiles', f: { q: '', st: 'active', type: '', tag: '', poc: '', csm: '', wf: '' }, showF: false, sel: new Set(), pq: '' };
const F0 = () => ({ q: '', st: 'active', type: '', tag: '', poc: '', csm: '', wf: '' });
const CORE = { code: 'Study Center Code', name: 'Study Center Name', type: 'Study Center Type', tag: 'New / Old', session: 'Academic Session', ops: 'Operations POC ID',
  csm: 'CSM ID', roy: 'Royalty Owner ID', kits: 'Kits Settlement Owner ID', sets: 'Set Settlement Owner ID', city: 'City', state: 'State', active: 'Active (Yes/No)', remarks: 'Remarks' };
const DEPTS = ['Operations', 'Finance', 'Marketing & Sales', 'Management', 'Administration'];
const SHEET_ROLES = ['Operations POC', 'CSM', 'Finance POC', 'Ops Lead', 'Study Center Admin', 'Management', 'System Admin'];

async function loadMaster() { M.data = await rpc('ct_master_data'); M.at = Date.now(); paintSync(); return M.data; }
function ago(ts) {
  if (!ts) return 'never'; const s = Math.max(0, (Date.now() - new Date(ts)) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return fmt(ts);
}
function paintSync() {
  const el = $('#syncpill'); if (!el || !M.data) return;
  // the sheet checks in every 5 minutes (last_pull_at) and only sends data when something in it changed (last_push_at)
  const sy = M.data.sync || {}, pend = M.data.pending || 0, push = sy.last_push_at, pull = sy.last_pull_at;
  const seen = [push, pull].filter(Boolean).sort().pop();
  const stale = !seen || (Date.now() - new Date(seen)) > 25 * 60 * 1000;
  el.className = 'sync ' + (stale ? 'warn' : pend ? 'busy' : 'ok');
  el.hidden = !stale && !pend;  // everything is live: show the pill only while a portal edit is on its way to the sheet, or if the link stops
  el.innerHTML = `<i></i><span>${pend ? pend + ' change' + (pend > 1 ? 's' : '') + ' going to sheet' : stale ? 'Master Sheet · not checked since ' + ago(seen) : 'Master Sheet · linked · checked ' + ago(seen)}</span>`;
  el.title = `Linked to the Study Center Master sheet. The sheet checks in every 5 minutes.\nLast check: ${seen ? fmtFull(seen) : 'never'}\nLast change sent from the sheet: ${push ? fmtFull(push) : 'never'}\nPortal edits are written into the sheet within 5 minutes.`;
}
function personName(id) { if (!id) return ''; const p = (M.data?.people || []).find(x => x.id === id); return p ? p.name : (S.board?.people?.[id]?.name || id); }
function initials(n) { return String(n || '?').replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?'; }
function avatar(n, cls = '') { let h = 0; for (const c of String(n)) h = (h * 31 + c.charCodeAt(0)) % 360; return `<span class="av ${cls}" style="--h:${h}" title="${esc(n)}">${esc(initials(n))}</span>`; }
function cleanName(n) { return String(n || '').replace(/\s*\((franchisee?|sip)\)/ig, '').trim(); }
function telLinks(v) { if (!v) return '—'; return esc(v).split(/\s*[,/]\s*/).map(p => { const d = p.replace(/[^\d+]/g, ''); return d.length >= 10 ? `<a href="tel:${d}">${p}</a> <a class="wa" href="https://wa.me/${d.replace(/^\+/, '')}" target="_blank" rel="noopener" title="WhatsApp">WA</a>` : p; }).join(', '); }

/* ---------------- Study Centers ---------------- */
function missingOwners(c) { const m = []; if (!c.ops) m.push('Ops POC'); if (c.ctype !== 'SIP' && !c.csm) m.push('CSM'); if (!c.roy) m.push('Royalty'); if (!c.kits) m.push('Admission Form'); if (!c.sets) m.push('Set 2'); return m; }
function centerFilter() {
  const f = M.f, q = f.q.toLowerCase().trim();
  return (M.data?.centers || []).filter(c => {
    if (f.st === 'active' && (!c.active || c.removed)) return false;
    if (f.st === 'inactive' && c.active && !c.removed) return false;
    if (f.type && c.ctype !== f.type) return false;
    if (f.poc === '__none' ? !!c.ops : (f.poc && c.ops !== f.poc)) return false;
    if (f.tag && (c.new_old || '') !== f.tag) return false;
    if (f.csm === '__none' ? (c.csm || c.ctype === 'SIP') : (f.csm && c.csm !== f.csm)) return false;
    if (f.wf === 'upcoming') { if (!c.upcoming) return false; }
    else if (f.wf === 'ready' || f.wf === 'not_ready') { if (c.wf && c.wf !== 'not_started') return false; if ((f.wf === 'ready') !== !missingOwners(c).length) return false; }
    else if (f.wf && (c.wf || 'not_started') !== f.wf) return false;
    if (q) { const hay = [c.name, c.code, c.city, c.state, c.info?.['Unidesk Name'], c.info?.['Coupon Code'], c.info?.['Director 1 Name']].join(' ').toLowerCase(); if (!hay.includes(q)) return false; }
    return true;
  });
}
async function viewCenters(v) {
  if (!M.data) { v.innerHTML = '<div class="skel"></div>'; try { await loadMaster(); } catch (e) { v.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; } }
  const D = M.data, all = D.centers, act = all.filter(c => c.active && !c.removed), f = M.f;
  const list = centerFilter();
  const ppl = D.people.filter(p => p.active);
  const pocs = ppl.filter(p => p.role === 'ops_poc' || p.role === 'ops_manager'), csms = ppl.filter(p => p.role === 'csm');
  const kp = (n, l, sub, set, cls = '') => `<button class="tile kpi ${cls}" data-set='${esc(JSON.stringify(set))}'><div class="v">${n}</div><div class="l">${l}</div>${sub ? `<div class="s">${sub}</div>` : ''}</button>`;
  const noCsm = act.filter(c => c.ctype !== 'SIP' && !c.csm).length, noPoc = act.filter(c => !c.ops).length;
  const started = all.filter(c => c.wf && c.wf !== 'not_started').length;
  const wfL = { upcoming: 'Upcoming', ready: 'Ready to start', not_ready: 'Owner missing', not_started: 'Not started', in_progress: 'In progress', completed: 'Complete' };
  const chips = [];
  if (f.q) chips.push(['q', `“${f.q}”`]);
  if (f.st !== 'active') chips.push(['st', f.st === 'inactive' ? 'Inactive only' : 'Active + inactive']);
  if (f.type) chips.push(['type', f.type]);
  if (f.tag) chips.push(['tag', f.tag + ' centers']);
  if (f.poc) chips.push(['poc', 'Ops POC: ' + (f.poc === '__none' ? 'not mapped' : personName(f.poc))]);
  if (f.csm) chips.push(['csm', 'CSM: ' + (f.csm === '__none' ? 'not mapped' : personName(f.csm))]);
  if (f.wf) chips.push(['wf', 'Workflow: ' + wfL[f.wf]]);
  const nF = ['type', 'tag', 'poc', 'csm', 'wf'].filter(k => f[k]).length;
  v.innerHTML = `
   <div class="kpis">
    ${kp(act.length, 'Active centers', `${act.filter(c => c.ctype === 'SIP').length} SIP · ${act.filter(c => c.ctype !== 'SIP').length} Study Center`, F0())}
    ${kp(all.length - act.length, 'Inactive', 'Red in Ops sheet or Active = No', { ...F0(), st: 'inactive' }, 'mute')}
    ${kp(act.filter(c => c.new_old === 'New').length, 'New this session', '2027-28 openings', { ...F0(), tag: 'New' })}
    ${kp(started, 'Workflow started', 'Tasks open in Task Tracker', { ...F0(), wf: 'in_progress' }, 'grn')}
    ${kp(act.filter(c => c.upcoming).length, 'Upcoming', 'Not started yet', { ...F0(), wf: 'upcoming' }, '')}
    ${kp(noCsm, 'No CSM mapped', 'Study Centers only', { ...F0(), type: 'Study Center', csm: '__none' }, noCsm ? 'amb' : 'grn')}
    ${kp(noPoc, 'No Ops POC', 'Needs mapping', { ...F0(), poc: '__none' }, noPoc ? 'red' : 'grn')}
   </div>
   <div class="toolbar">
    <input class="inp search" type="search" id="cq" placeholder="Search center, code, city, director…" value="${esc(f.q)}">
    <div class="seg" id="cst">${[['active', 'Active'], ['inactive', 'Inactive'], ['all', 'All']].map(([k, l]) => `<button data-k="${k}" aria-pressed="${f.st === k}">${l}</button>`).join('')}</div>
    <button class="btn ${M.showF ? 'on' : ''}" id="cfb"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filters${nF ? `<span class="nb">${nF}</span>` : ''}</button>
    <span class="sp"></span>
    <div class="seg" id="cmode"><button data-m="tiles" aria-pressed="${M.mode === 'tiles'}" title="Tiles">▦</button><button data-m="table" aria-pressed="${M.mode === 'table'}" title="Table">☰</button></div>
    ${D.can_edit ? '<button class="btn pri" id="cadd">＋ Add</button>' : ''}
    <a class="btn" href="${esc(D.sheet_url || C.templateUrl)}" target="_blank" rel="noopener" title="Open the Study Center Master sheet">Sheet ↗</a>
   </div>
   ${M.showF ? `<div class="fpanel">
     <label>Type<select class="inp" data-f="type"><option value="">Any</option>${['Study Center', 'SIP'].map(x => `<option ${f.type === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
     <label>New / Old<select class="inp" data-f="tag"><option value="">Any</option>${['New', 'Old'].map(x => `<option ${f.tag === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
     <label>Ops POC<select class="inp" data-f="poc"><option value="">Anyone</option><option value="__none" ${f.poc === '__none' ? 'selected' : ''}>Not mapped</option>${pocs.map(p => `<option value="${esc(p.id)}" ${f.poc === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
     <label>CSM<select class="inp" data-f="csm"><option value="">Anyone</option><option value="__none" ${f.csm === '__none' ? 'selected' : ''}>Not mapped</option>${csms.map(p => `<option value="${esc(p.id)}" ${f.csm === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
     <label>Workflow<select class="inp" data-f="wf"><option value="">Any</option>${[['upcoming', 'Upcoming (not started yet)'], ['ready', 'Ready to start'], ['not_ready', 'Can’t start – owner missing'], ['not_started', 'Not started (all)'], ['in_progress', 'In progress'], ['completed', 'Complete']].map(([k, l]) => `<option value="${k}" ${f.wf === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
     <button class="btn sm" id="cfclose">Done</button></div>` : ''}
   <div class="fchips">${chips.map(([k, l]) => `<span class="chip">${l}<button data-rm="${k}" aria-label="Remove ${esc(l)}">✕</button></span>`).join('')}
     ${chips.length ? '<button class="btn sm" id="cclear">Clear all filters</button>' : ''}<span class="mut small">${list.length} of ${all.length} centers</span>
     ${M.sel.size ? `<span class="small"><b>${M.sel.size} selected</b></span><button class="btn sm pri" id="cstart">Start workflow</button><button class="btn sm" id="cclr">Unselect</button>` : ''}</div>
   <div id="clist"></div>`;
  drawCenterList(list);
  v.querySelectorAll('.kpi[data-set]').forEach(b => b.onclick = () => { M.f = Object.assign(F0(), JSON.parse(b.dataset.set)); viewCenters(v); });
  let t; $('#cq').oninput = e => { clearTimeout(t); t = setTimeout(() => { M.f.q = e.target.value; viewCenters(v); const q = $('#cq'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 250); };
  $('#cst').onclick = e => { const b = e.target.closest('button'); if (b) { M.f.st = b.dataset.k; viewCenters(v); } };
  $('#cfb').onclick = () => { M.showF = !M.showF; viewCenters(v); };
  if ($('#cfclose')) $('#cfclose').onclick = () => { M.showF = false; viewCenters(v); };
  v.querySelectorAll('[data-f]').forEach(el => el.onchange = () => { M.f[el.dataset.f] = el.value; viewCenters(v); });
  v.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { M.f[b.dataset.rm] = F0()[b.dataset.rm]; viewCenters(v); });
  if ($('#cclear')) $('#cclear').onclick = () => { M.f = F0(); viewCenters(v); };
  $('#cmode').onclick = e => { const b = e.target.closest('button'); if (b) { M.mode = b.dataset.m; localStorage.setItem('ct_cmode', M.mode); viewCenters(v); } };
  if ($('#cadd')) $('#cadd').onclick = () => editCenter(null);
  if ($('#cstart')) $('#cstart').onclick = () => startWorkflows([...M.sel]);
  if ($('#cclr')) $('#cclr').onclick = () => { M.sel.clear(); viewCenters(v); };
}
function wfChip(c) {
  if (c.removed) return '<span class="cap wait">Removed from sheet</span>';
  if (c.upcoming) return '<span class="cap info">Not started yet · upcoming</span>';
  if (!c.active) return '<span class="cap crit">Inactive</span>';
  const r = rows().find(x => x.cs_id === c.cs_id);
  if (!c.wf || c.wf === 'not_started') return '<span class="cap wait">Workflow not started</span>';
  if (c.wf === 'completed') return '<span class="cap done">✓ All stages done</span>';
  if (r) { const ri = rowInfo(r); return `<span class="cap ${ri.worst.st || 'ok'}">${ri.done}/${ri.applicable} stages</span>`; }
  return '<span class="cap ok">In progress</span>';
}
function drawCenterList(list) {
  const el = $('#clist'); if (!el) return; const canStart = S.me.admin_master;
  if (!list.length) { el.innerHTML = '<div class="empty">No Study Centers match these filters.</div>'; return; }
  if (M.mode === 'table') {
    el.innerHTML = `<div class="twrap"><table class="tk mt"><thead><tr>${canStart ? '<th class="f0"><input type="checkbox" id="call"></th>' : ''}<th>Code</th><th>Study Center</th><th>Type</th><th>New/Old</th><th>City</th><th>Ops POC</th><th>CSM</th><th>Director</th><th>Status</th></tr></thead><tbody>
     ${list.map(c => `<tr data-rk="${esc(c.row_key)}" class="${M.sel.has(c.cs_id) ? 'sel' : ''}">${canStart ? `<td class="f0">${c.cs_id && c.active && (!c.wf || c.wf === 'not_started') ? `<input type="checkbox" data-cs="${c.cs_id}" ${M.sel.has(c.cs_id) ? 'checked' : ''}>` : ''}</td>` : ''}
      <td class="nowrap">${esc(c.code || '—')}</td><td class="cn"><b>${esc(cleanName(c.name))}</b>${c.pending ? '<span class="cap info">Saving to sheet…</span>' : ''}</td><td>${esc(c.ctype)}</td><td>${esc(c.new_old || '')}</td>
      <td>${esc(c.city || '')}</td><td>${esc(personName(c.ops) || '—')}</td><td>${c.ctype === 'SIP' ? '<span class="mut">N/A</span>' : esc(personName(c.csm) || '—')}</td>
      <td class="small">${esc(c.info?.['Director 1 Name'] || '')}</td><td>${wfChip(c)}</td></tr>`).join('')}</tbody></table></div>`;
    el.querySelectorAll('tbody tr').forEach(tr => tr.onclick = e => { if (e.target.matches('input')) return; openMasterCenter(tr.dataset.rk); });
    el.querySelectorAll('[data-cs]').forEach(cb => cb.onchange = () => { cb.checked ? M.sel.add(cb.dataset.cs) : M.sel.delete(cb.dataset.cs); viewCenters($('#view')); });
    if ($('#call')) $('#call').onchange = e => { list.forEach(c => { if (c.cs_id && c.active && (!c.wf || c.wf === 'not_started')) e.target.checked ? M.sel.add(c.cs_id) : M.sel.delete(c.cs_id); }); viewCenters($('#view')); };
    return;
  }
  el.innerHTML = `<div class="ctiles">${list.map(c => {
    const poc = personName(c.ops), csm = c.ctype === 'SIP' ? '' : personName(c.csm);
    return `<button class="tile ctile ${!c.active || c.removed ? 'off' : ''}" data-rk="${esc(c.row_key)}">
      <div class="ct-top"><span class="code">${esc(c.code || 'New')}</span><span class="badge ${c.ctype === 'SIP' ? 'sip' : ''}">${c.ctype === 'SIP' ? 'SIP' : 'SC'}</span>${c.new_old === 'New' ? '<span class="badge new">New</span>' : ''}${c.pending ? '<span class="badge info">Saving…</span>' : ''}</div>
      <div class="ct-name">${esc(cleanName(c.name))}</div>
      <div class="ct-loc">${esc([c.city, c.state].filter(Boolean).join(', ') || '—')}</div>
      <div class="ct-ppl">${poc ? avatar(poc) + `<span>${esc(poc.split(' ')[0])}</span>` : '<span class="mut">No POC</span>'}${c.ctype !== 'SIP' ? (csm ? avatar(csm, 'b') + `<span>${esc(csm.split(' ')[0])}</span>` : '<span class="cap ovd">No CSM</span>') : ''}</div>
      <div class="ct-foot">${wfChip(c)}</div></button>`;
  }).join('')}</div>`;
  el.querySelectorAll('.ctile').forEach(b => b.onclick = () => openMasterCenter(b.dataset.rk));
}

function openMasterCenter(rk) {
  const c = (M.data?.centers || []).find(x => x.row_key === rk); if (!c) return;
  S.openCs = null; $('#drawer').classList.add('on'); $('#shade').classList.add('on');
  const I = c.info || {}, D = M.data, can = D.can_edit;
  const row = (l, v) => v ? `<dt>${esc(l)}</dt><dd>${v}</dd>` : '';
  const owner = id => id ? `${avatar(personName(id))} ${esc(personName(id))}` : '<span class="cap ovd">Not mapped</span>';
  $('#dh').innerHTML = `<div style="min-width:0"><div class="eyebrow">${esc(c.code || 'No code yet')} · ${esc(c.ctype)}${c.new_old ? ' · ' + esc(c.new_old) : ''}</div><h2>${esc(cleanName(c.name))}</h2>
    <div class="mut small">${esc([c.city, c.state, I['Region']].filter(Boolean).join(' · '))}</div></div><button class="x" onclick="closeDrawer()" aria-label="Close">✕</button>`;
  const miss = missingOwners(c);
  const wfBtn = c.upcoming ? (D.can_edit ? `<button class="btn pri" id="mup">Activate this center</button>` : '') : c.cs_id && c.active && (!c.wf || c.wf === 'not_started') && S.me.admin_master ? `<button class="btn pri" id="mstart">Start 2027-28 workflow</button>${miss.length ? ` <span class="cap ovd">${esc(miss.join(', '))} not mapped — those steps show “Not mapped”</span>` : ''}` : (c.wf && c.wf !== 'not_started' ? `<button class="btn" id="mtasks">Open task tracker</button>` : '');
  $('#db').innerHTML = `
   <div class="group"><div class="gh">Status</div><div class="gb"><div class="row2">${wfChip(c)} ${c.active ? '<span class="cap done">Active</span>' : '<span class="cap crit">Inactive</span>'} ${I['Ops Team Status'] ? `<span class="cap crit">${esc(I['Ops Team Status'])}</span>` : ''} ${I['Current Status (source)'] ? `<span class="cap info">Unidesk: ${esc(I['Current Status (source)'])}</span>` : ''}</div>
     ${wfBtn || can ? `<div class="acts">${wfBtn}${can ? `<button class="btn" id="medit">Edit</button>${c.active ? '<button class="btn dang" id="moff">Mark inactive</button>' : '<button class="btn" id="mon">Mark active</button>'}` : ''}</div>` : ''}
     ${c.pending ? '<div class="note info" style="margin:10px 0 0">A change from the portal is on its way to the Master Sheet (within 5 minutes).</div>' : ''}</div></div>
   <div class="group"><div class="gh">Owners · ${esc(c.session || '2027-28')}</div><div class="gb"><dl class="dl">
     <dt>Operations POC</dt><dd>${owner(c.ops)}</dd><dt>CSM</dt><dd>${c.ctype === 'SIP' ? '<span class="mut">Not needed for SIP</span>' : owner(c.csm)}</dd>
     <dt>Royalty</dt><dd>${owner(c.roy)}</dd><dt>Admission Form settlement</dt><dd>${owner(c.kits)}</dd><dt>Set 2 settlement</dt><dd>${owner(c.sets)}</dd></dl></div></div>
   <div class="group"><div class="gh">Directors</div><div class="gb"><dl class="dl">
     ${[1, 2].map(n => I['Director ' + n + ' Name'] || I['Director ' + n + ' Contact'] ? row(I['Director ' + n + ' Name'] || 'Director ' + n, telLinks(I['Director ' + n + ' Contact'])) : '').join('')}${row('Other directors', esc(I['Other Directors'] || ''))}
     ${!I['Director 1 Name'] && !I['Director 1 Contact'] ? '<dd class="mut">No director details in the source sheets.</dd>' : ''}</dl></div></div>
   <div class="group"><div class="gh">Center details</div><div class="gb"><dl class="dl">
     ${row('Unidesk name', esc(I['Unidesk Name'] || ''))}${row('Coupon code', esc(I['Coupon Code'] || ''))}${row('Opening session', esc(I['Opening Session'] || ''))}
     ${row('Center email', I['Center Zoho Email'] ? `<a href="mailto:${esc(I['Center Zoho Email'])}">${esc(I['Center Zoho Email'])}</a> ${I['Center Email Status'] ? `<span class="cap ${/active/i.test(I['Center Email Status']) ? 'done' : 'wait'}">${esc(I['Center Email Status'])}</span>` : ''}` : '')}
     ${row('DLP program', esc([I['DLP Program Created'], I['DLP Remark']].filter(Boolean).join(' · ')))}${row('New center infra', esc(I['New Center Infra Status'] || '') + (I['Infra Link'] ? ` <a href="${esc(I['Infra Link'])}" target="_blank" rel="noopener">link ↗</a>` : ''))}
     ${row('Fee structure 2027-28', esc(I['Fee Structure 2027-28 (programs)'] || ''))}${row('Fee remarks', esc(I['Fee Structure Remarks'] || ''))}
     ${row('Remarks', esc(c.remarks || ''))}</dl></div></div>
   <div class="group"><div class="gh">Source</div><div class="gb"><dl class="dl small">
     ${row('Master Sheet row', c.sheet_row ? '#' + c.sheet_row : '')}${row('Found in', esc(I['Matched Sources'] || ''))}${row('Source name', esc(I['Source Centre Name'] || ''))}${row('Portal Row ID', esc(c.row_key))}${row('Last change', fmtFull(c.updated_at))}</dl>
     <p class="mut small" style="margin:8px 0 0">Columns after “Remarks” come from the three source sheets and refresh automatically, so they are read-only here.</p></div></div>`;
  if ($('#medit')) $('#medit').onclick = () => editCenter(c);
  if ($('#moff')) $('#moff').onclick = () => setCenterActive(c, false);
  if ($('#mon')) $('#mon').onclick = () => setCenterActive(c, true);
  if ($('#mstart')) $('#mstart').onclick = () => startWorkflows([c.cs_id]);
  if ($('#mup')) $('#mup').onclick = () => activateUpcoming(c.row_key, cleanName(c.name));
  if ($('#mtasks')) $('#mtasks').onclick = () => { go('tracker'); openCenter(c.cs_id); };
}

function personOptions(roles, sel, allowBlank = true) {
  const ppl = (M.data?.people || []).filter(p => p.active && (!roles || roles.includes(p.role)) && /@/.test(p.id));
  const has = !sel || ppl.some(p => p.id === sel);
  return (allowBlank ? '<option value="">— Not mapped —</option>' : '') + (has ? '' : `<option value="${esc(sel)}" selected>${esc(sel)}</option>`) +
    ppl.map(p => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
}
function editCenter(c) {
  const isNew = !c, v = c ? { code: c.code, name: c.name, type: c.ctype, tag: c.new_old || '', session: c.session || '2027-28', ops: c.ops || '', csm: c.csm || '', roy: c.roy || '', kits: c.kits || '', sets: c.sets || '', city: c.city || '', state: c.state || '', active: c.active ? 'Yes' : 'No', remarks: c.remarks || '' }
    : { code: '', name: '', type: 'Study Center', tag: 'New', session: '2027-28', ops: '', csm: '', roy: '', kits: '', sets: '', city: '', state: '', active: 'Yes', remarks: '' };
  const fin = ['finance'], ops = ['ops_poc', 'ops_manager'];
  openModal(`<div class="mh"><h2>${isNew ? 'Add Study Center' : 'Edit ' + esc(cleanName(c.name))}</h2><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb form"><div class="note info">Saved here first, then written into the <b>Study Center Master</b> sheet within 5 minutes${isNew ? ' as a new row' : ''}. The sync will not overwrite what you type.</div>
    <div class="fgrid">
     <div class="span2"><label>Study Center Name *</label><input class="inp" id="e_name" value="${esc(v.name)}" placeholder="e.g. JAIPUR(FRANCHISEE)"></div>
     <div><label>Study Center Code</label><input class="inp" id="e_code" value="${esc(v.code)}"></div>
     <div><label>Type</label><select class="inp" id="e_type"><option ${v.type !== 'SIP' ? 'selected' : ''}>Study Center</option><option ${v.type === 'SIP' ? 'selected' : ''}>SIP</option></select></div>
     <div><label>New / Old</label><select class="inp" id="e_tag"><option value="">—</option><option ${v.tag === 'New' ? 'selected' : ''}>New</option><option ${v.tag === 'Old' ? 'selected' : ''}>Old</option></select></div>
     <div><label>Academic Session</label><input class="inp" id="e_session" value="${esc(v.session)}"></div>
     <div><label>City</label><input class="inp" id="e_city" value="${esc(v.city)}"></div>
     <div><label>State</label><input class="inp" id="e_state" value="${esc(v.state)}"></div>
     <div><label>Operations POC</label><select class="inp" id="e_ops">${personOptions(ops, v.ops)}</select></div>
     <div><label>CSM</label><select class="inp" id="e_csm">${personOptions(['csm', 'csm_manager'], v.csm)}</select></div>
     <div><label>Royalty owner</label><select class="inp" id="e_roy">${personOptions(fin, v.roy)}</select></div>
     <div><label>Admission Form settlement owner</label><select class="inp" id="e_kits">${personOptions(fin, v.kits)}</select></div>
     <div><label>Set 2 settlement owner</label><select class="inp" id="e_sets">${personOptions(fin, v.sets)}</select></div>
     <div><label>Active</label><select class="inp" id="e_active"><option ${v.active === 'Yes' ? 'selected' : ''}>Yes</option><option ${v.active === 'No' ? 'selected' : ''}>No</option></select></div>
     <div class="span2"><label>Remarks</label><textarea class="inp" id="e_remarks" style="min-height:60px">${esc(v.remarks)}</textarea></div>
    </div></div>
   <div class="mf"><span class="mut small" id="estat" style="margin-right:auto"></span><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="esave">${isNew ? 'Add center' : 'Save changes'}</button></div>`);
  $('#esave').onclick = async () => {
    const out = {}; Object.keys(CORE).forEach(k => { const el = $('#e_' + k); if (!el) return; const nv = el.value.trim(); if (isNew ? nv !== '' : nv !== String(v[k] ?? '')) out[CORE[k]] = nv; });
    if (isNew && !out[CORE.name]) return toast('Enter the Study Center name');
    if (!Object.keys(out).length) return closeModal();
    const b = $('#esave'); b.disabled = true; b.textContent = 'Saving…';
    try {
      const r = await rpc('ct_master_save_center', { p_row_key: isNew ? null : c.row_key, p_fields: out });
      closeModal(); toast(isNew ? 'Study Center added · going into the Master Sheet' : 'Saved · going into the Master Sheet', 3500);
      await refreshAll(); if (!isNew) openMasterCenter(c.row_key); else openMasterCenter(r.row_key);
    } catch (e) { errToast(e); b.disabled = false; b.textContent = isNew ? 'Add center' : 'Save changes'; }
  };
}
function setCenterActive(c, on) {
  openModal(`<div class="mh"><h2>${on ? 'Mark active' : 'Mark inactive'} — ${esc(cleanName(c.name))}</h2><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb form"><p>${on ? 'The center becomes Active again' : 'The row stays in the Master Sheet with <b>Active = No</b>. Nothing is deleted and you can make it active again any time'}.</p>
   <label>Reason (saved in Remarks, optional)</label><input class="inp" id="areason" placeholder="${on ? 'e.g. Re-opened for 2027-28' : 'e.g. Closed by Ops team'}"></div>
   <div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn ${on ? 'pri' : 'dang'}" id="aok">${on ? 'Mark active' : 'Mark inactive'}</button></div>`);
  $('#aok').onclick = async () => { try { await rpc('ct_master_set_center_active', { p_row_key: c.row_key, p_active: on, p_reason: $('#areason').value.trim() || null }); closeModal(); toast(on ? 'Marked active' : 'Marked inactive'); await refreshAll(); openMasterCenter(c.row_key); } catch (e) { errToast(e); } };
}
async function startWorkflows(ids) {
  ids = ids.filter(Boolean); if (!ids.length) return;
  openModal(`<div class="mh"><h2>Start 2027-28 workflow</h2><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb"><p>Start the task workflow for <b>${ids.length}</b> Study Center${ids.length > 1 ? 's' : ''}. Every step opens at once (each is independent; SIP has no Website Push or Program Creation) and each 4-working-hour SLA starts now.</p>
   <div class="note">Email and WhatsApp are not switched on yet, so owners get the task in their portal inbox only — no real message is sent.</div></div>
   <div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="wgo">Start workflow</button></div>`);
  $('#wgo').onclick = async () => {
    const b = $('#wgo'); b.disabled = true; b.textContent = 'Starting…';
    try { const r = await rpc('ct_activate', { p_ds: 'live', p_session: S.session, p_cs: ids }); const ok = r.filter(x => x.ok !== false).length; closeModal(); M.sel.clear(); toast(`Workflow started for ${ok} center(s)`); await refreshAll(); }
    catch (e) { errToast(e); b.disabled = false; b.textContent = 'Start workflow'; }
  };
}

/* ---------------- People ---------------- */
async function viewPeople(v) {
  if (!M.data) { v.innerHTML = '<div class="skel"></div>'; try { await loadMaster(); } catch (e) { v.innerHTML = `<div class="note err">${esc(e.message)}</div>`; return; } }
  const D = M.data, q = M.pq.toLowerCase().trim();
  const cnt = {}; D.centers.filter(c => c.active && !c.removed).forEach(c => ['ops', 'csm', 'roy'].forEach(k => { if (c[k]) { cnt[c[k]] = cnt[c[k]] || { ops: 0, csm: 0, roy: 0 }; cnt[c[k]][k]++; } }));
  const ppl = D.people.filter(p => !q || [p.name, p.email, p.title, p.dept].join(' ').toLowerCase().includes(q));
  const order = ['Management', 'Operations', 'Marketing & Sales', 'Finance', 'Administration'];
  const groups = {}; ppl.forEach(p => { const g = p.dept || 'Other'; (groups[g] = groups[g] || []).push(p); });
  const gk = Object.keys(groups).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  v.innerHTML = `<div class="toolbar"><input class="inp search" type="search" id="pq" placeholder="Search people…" value="${esc(M.pq)}"><span class="sp"></span>
    ${D.can_edit ? '<button class="btn pri" id="padd2">＋ Add person</button>' : ''}<a class="btn" href="${esc(D.sheet_url || C.templateUrl)}" target="_blank" rel="noopener">Open Stakeholder Directory ↗</a></div>
   ${chainHtml(D.people)}
   ${gk.map(g => `<h3 class="sect">${esc(g)} <small>${groups[g].length}</small></h3><div class="ptiles">${groups[g].map(p => {
     const n = cnt[p.id] || {}, load = [n.ops ? n.ops + ' as Ops POC' : '', n.csm ? n.csm + ' as CSM' : '', n.roy ? n.roy + ' finance' : ''].filter(Boolean).join(' · ');
     return `<button class="tile ptile ${p.active ? '' : 'off'}" data-id="${esc(p.id)}">${avatar(p.name, 'lg')}<div class="pt"><b>${esc(p.name)}</b><span>${esc(p.title || ROLE_NAME[p.role] || '')}</span>
       <span class="mut small">${p.manager ? 'Reports to ' + esc(personName(p.manager)) : '&nbsp;'}</span>${load ? `<span class="load">${load} centers</span>` : ''}</div>
       <div class="pchips">${p.has_login ? '<span class="cap done" title="Can sign in to the portal">Login</span>' : ''}${p.editor ? '<span class="cap info">Editor</span>' : ''}${p.escalate ? '<span class="cap ok">Follow-ups</span>' : ''}${!p.email ? '<span class="cap ovd">No email</span>' : ''}${!p.active ? '<span class="cap crit">Inactive</span>' : ''}${p.pending ? '<span class="cap info">Saving…</span>' : ''}</div></button>`;
   }).join('')}</div>`).join('')}`;
  let t; $('#pq').oninput = e => { clearTimeout(t); t = setTimeout(() => { M.pq = e.target.value; viewPeople(v); $('#pq').focus(); $('#pq').setSelectionRange(M.pq.length, M.pq.length); }, 200); };
  v.querySelectorAll('.ptile').forEach(b => b.onclick = () => openPerson(b.dataset.id));
  if ($('#padd2')) $('#padd2').onclick = () => editPerson(null);
}
function chainHtml(ppl) {
  const by = {}; ppl.forEach(p => by[p.id] = p);
  const top = ppl.filter(p => p.active && !p.manager && p.role === 'management');
  if (!top.length) return '';
  const node = (p, d) => { const kids = ppl.filter(x => x.active && x.manager === p.id); return `<li><span class="node">${avatar(p.name)}<b>${esc(p.name)}</b><i>${esc(p.title || '')}</i></span>${kids.length && d < 3 ? `<ul>${kids.map(k => node(k, d + 1)).join('')}</ul>` : ''}</li>`; };
  return `<details class="card chain"><summary>Reporting lines</summary><ul class="tree">${top.map(p => node(p, 0)).join('')}</ul></details>`;
}
function openPerson(id) {
  const p = M.data.people.find(x => x.id === id); if (!p) return;
  const D = M.data, mine = D.centers.filter(c => c.active && !c.removed && [c.ops, c.csm, c.roy, c.kits, c.sets].includes(p.id));
  S.openCs = null; $('#drawer').classList.add('on'); $('#shade').classList.add('on');
  $('#dh').innerHTML = `<div style="display:flex;gap:12px;align-items:center;min-width:0">${avatar(p.name, 'xl')}<div><div class="eyebrow">${esc(p.dept || '')}</div><h2>${esc(p.name)}</h2><div class="mut small">${esc(p.title || ROLE_NAME[p.role] || '')}</div></div></div><button class="x" onclick="closeDrawer()">✕</button>`;
  $('#db').innerHTML = `<div class="group"><div class="gh">Contact</div><div class="gb"><dl class="dl">
     <dt>Zoho email</dt><dd>${p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : '<span class="cap ovd">Not given</span>'}</dd>
     <dt>WhatsApp</dt><dd>${p.whatsapp ? telLinks(p.whatsapp) : '—'}</dd><dt>Reports to</dt><dd>${p.manager ? esc(personName(p.manager)) : '—'}</dd>
     <dt>Portal role</dt><dd>${esc(ROLE_NAME[p.role] || p.role)}${p.escalate ? ' · can send follow-ups' : ''}${p.view_all ? ' · sees all centers' : ''}</dd>
     <dt>Portal login</dt><dd>${p.has_login ? '<span class="cap done">Approved</span>' : '<span class="mut">Not signed up yet — they can use “Request access” with this email</span>'}</dd></dl>
     ${D.can_edit ? '<div class="acts"><button class="btn" id="pedit">Edit</button></div>' : ''}</div></div>
   ${D.sysadmin && p.email ? `<div class="group"><div class="gh">Portal access · Super Admin only</div><div class="gb">
     <label class="sw"><input type="checkbox" id="ax1" ${p.escalate ? 'checked' : ''}><i></i><span><b>Can send follow-ups</b><small>Private reminders to task owners</small></span></label>
     <label class="sw"><input type="checkbox" id="ax2" ${p.view_all ? 'checked' : ''}><i></i><span><b>Sees all centers</b><small>Otherwise only their own centers</small></span></label>
     <label class="sw"><input type="checkbox" id="ax3" ${p.editor ? 'checked' : ''}><i></i><span><b>Can edit master data</b><small>Add / edit centers and people (writes to the Master Sheet)</small></span></label>
     <div class="acts"><button class="btn pri" id="axsave">Save access</button></div>
     <div class="tpw"><b>Sign-in help</b><small>Give ${esc(p.name.split(' ')[0])} a temporary password (share it on WhatsApp/call). At first sign-in they must choose their own.</small>
      <div class="tpwr"><input class="inp" id="tpw" type="text" autocomplete="off" placeholder="Temporary password (8+ characters)"><button class="btn" id="tpwgo">Set temporary password</button></div></div></div></div>` : ''}
   <div class="group"><div class="gh">Study Centers (${mine.length})</div><div class="gb">${mine.length ? `<div class="list">${mine.slice(0, 200).map(c => `<div class="li click" data-rk="${esc(c.row_key)}"><div class="t"><b>${esc(cleanName(c.name))}</b><span>${esc(c.code)} · ${[c.ops === p.id ? 'Ops POC' : '', c.csm === p.id ? 'CSM' : '', c.roy === p.id ? 'Royalty' : '', c.kits === p.id ? 'Admission Form' : '', c.sets === p.id ? 'Set 2' : ''].filter(Boolean).join(', ')}</span></div>›</div>`).join('')}</div>` : '<p class="mut small">No active centers mapped.</p>'}</div></div>`;
  if ($('#pedit')) $('#pedit').onclick = () => editPerson(p);
  if ($('#tpwgo')) $('#tpwgo').onclick = async () => { const v = $('#tpw').value.trim(); if (v.length < 8) return toast('Use at least 8 characters');
    $('#tpwgo').disabled = true; try { await rpc('ct_admin_set_password', { p_email: p.email, p_password: v }); $('#tpw').value = ''; toast('Temporary password set for ' + p.name + ' — share it with them; they will choose their own at first sign-in', 7000); } catch (e) { errToast(e); } $('#tpwgo').disabled = false; };
  if ($('#axsave')) $('#axsave').onclick = async () => { try { await rpc('ct_admin_set_access', { p_email: p.email, p_escalate: $('#ax1').checked, p_view_all: $('#ax2').checked, p_editor: $('#ax3').checked }); toast('Access saved for ' + p.name); await loadMaster(); openPerson(p.id); } catch (e) { errToast(e); } };
  $('#db').querySelectorAll('[data-rk]').forEach(x => x.onclick = () => openMasterCenter(x.dataset.rk));
}
function editPerson(p) {
  const isNew = !p, v = p ? { name: p.name, dept: p.dept || '', role: p.title || '', email: p.email || '', wa: p.whatsapp || '', mgr: p.manager || '', active: p.active ? 'Yes' : 'No' }
    : { name: '', dept: 'Operations', role: 'Operations POC', email: '', wa: '', mgr: '', active: 'Yes' };
  const F = { name: 'Full Name', dept: 'Department', role: 'Role', email: 'Zoho Email', wa: 'WhatsApp Number (+country code)', mgr: 'Reports To ID', active: 'Active (Yes/No)' };
  openModal(`<div class="mh"><h2>${isNew ? 'Add person' : 'Edit ' + esc(p.name)}</h2><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb form"><div class="note info">Written into the <b>Stakeholder Directory</b> tab of the Master Sheet within 5 minutes.</div><div class="fgrid">
    <div class="span2"><label>Full Name *</label><input class="inp" id="q_name" value="${esc(v.name)}"></div>
    <div><label>Department</label><select class="inp" id="q_dept">${DEPTS.map(d => `<option ${d === v.dept ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
    <div><label>Role</label><select class="inp" id="q_role">${SHEET_ROLES.map(d => `<option ${d === v.role ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
    <div><label>Zoho Email</label><input class="inp" id="q_email" type="email" value="${esc(v.email)}" placeholder="name@motion.ac.in"></div>
    <div><label>WhatsApp (+91…)</label><input class="inp" id="q_wa" value="${esc(v.wa)}" placeholder="+91 98xxxxxxxx"></div>
    <div><label>Reports to</label><select class="inp" id="q_mgr"><option value="">—</option>${M.data.people.filter(x => x.active && x.email && x.id !== p?.id).map(x => `<option value="${esc(x.email)}" ${x.email === v.mgr ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
    <div><label>Active</label><select class="inp" id="q_active"><option ${v.active === 'Yes' ? 'selected' : ''}>Yes</option><option ${v.active === 'No' ? 'selected' : ''}>No</option></select></div>
   </div></div><div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="qsave">${isNew ? 'Add person' : 'Save changes'}</button></div>`);
  $('#qsave').onclick = async () => {
    const out = {}; Object.keys(F).forEach(k => { let nv = $('#q_' + k).value.trim(); if (k === 'wa') nv = nv.replace(/[\s\-()]/g, ''); if (k === 'wa' && /^\d{10}$/.test(nv)) nv = '+91' + nv; const ov = k === 'wa' ? String(v.wa).replace(/[\s\-()]/g, '') : String(v[k] ?? ''); if (isNew ? nv !== '' : nv !== ov) out[F[k]] = nv; });
    if (isNew && !out['Full Name']) return toast('Enter the full name');
    if (!Object.keys(out).length) return closeModal();
    const b = $('#qsave'); b.disabled = true;
    try { const r = await rpc('ct_master_save_person', { p_key: isNew ? null : p.id, p_fields: out }); closeModal(); toast('Saved · going into the Stakeholder Directory', 3500); await refreshAll(); openPerson(r.key); }
    catch (e) { errToast(e); b.disabled = false; }
  };
}

/* ---------------- live refresh ---------------- */
async function refreshAll() {
  await Promise.all([loadMaster().catch(errToast), loadBoardQuiet()]);
  if (['centers', 'people'].includes(S.view)) render();
}
async function loadBoardQuiet() { try { if (S.session) { S.board = await rpc('ct_board', { p_ds: S.ds, p_session: S.session }); S.lastLoad = Date.now(); drawNav(); } } catch (e) { console.warn(e); } }
let _ver = null, _vbusy = false;
async function pollVersion() {
  if (!S.me || document.hidden || _vbusy) return; _vbusy = true;
  try {
    const v = await rpc('ct_data_version');
    if (_ver && v !== _ver && !$('#modal').classList.contains('on')) {
      await loadMaster().catch(() => {});
      if (['centers', 'people'].includes(S.view)) { await loadBoardQuiet(); const y = window.scrollY; render(); window.scrollTo(0, y); }
      else await loadBoard();
      const flash = $('#syncpill'); if (flash) { flash.classList.add('pulse'); setTimeout(() => flash.classList.remove('pulse'), 1200); }
    }
    _ver = v; paintSync();
  } catch (e) { /* offline: try again */ } finally { _vbusy = false; }
}
setInterval(pollVersion, 12000);
setInterval(paintSync, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pollVersion(); });


/* ---------------- new-version strip (same as Branding CRM) ---------------- */
async function checkAppVersion() {
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
    const nv = (await r.json()).version;
    if (nv && nv !== C.version && !$('#upd')) {
      document.body.insertAdjacentHTML('afterbegin', `<div class="upd" id="upd"><span>A new version of the Readiness Tower is available.</span><a href="#" id="updgo">Click here to reload</a></div>`);
      $('#updgo').onclick = e => { e.preventDefault(); location.href = location.pathname + '?v=' + encodeURIComponent(nv) + location.hash; };
    }
  } catch (e) { /* offline */ }
}
setInterval(checkAppVersion, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAppVersion(); });
setTimeout(checkAppVersion, 5000);

/* ---------------- pick a person for one step (Ravindra / Tejendra Sir) ---------------- */
const STAGE_KIND = { FEES: 'csm', WEB: 'ops', PROG: 'ops', SET1: 'ops', ORDER: 'sets', ROY: 'roy', KITS: 'kits', SETS: 'sets' };
const KIND_ROLES = { ops: ['ops_poc', 'ops_manager'], csm: ['csm', 'csm_manager'], roy: ['finance'], kits: ['finance'], sets: ['finance'] };
const KIND_LABEL = { ops: 'Operations POC', csm: 'CSM', roy: 'Royalty owner', kits: 'Admission Form settlement owner', sets: 'Set 2 settlement owner' };
async function pickPerson(csId, kind, current, centerName, stageName) {
  if (!M.data) await loadMaster();
  const all = (M.data.people || []).filter(p => p.active && /@/.test(p.id));
  const draw = showAll => {
    const list = showAll ? all : all.filter(p => KIND_ROLES[kind].includes(p.role));
    return list.map(p => `<button class="pp ${p.id === current ? 'on' : ''}" data-id="${esc(p.id)}">${avatar(p.name)}<span><b>${esc(p.name)}</b><small>${esc(p.title || ROLE_NAME[p.role] || '')}</small></span></button>`).join('') || '<p class="mut">Nobody found.</p>';
  };
  openModal(`<div class="mh"><h2>${esc(KIND_LABEL[kind])} — ${esc(centerName)}</h2><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb"><p class="mut small" style="margin-top:0">For <b>${esc(stageName)}</b>${kind === 'ops' ? ' (also the Website and Program steps)' : kind === 'sets' ? ' (also the Study Material Order step)' : ''}. Saved in the portal and written into the Master Sheet within 5 minutes. If the step is open, the person is notified in the portal.</p>
   <div class="pplist" id="pplist">${draw(false)}</div>
   <label class="small" style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" id="ppall"> Show everyone</label></div>
   <div class="mf">${current ? '<button class="btn dang" id="ppclear" style="margin-right:auto">Remove person</button>' : ''}<button class="btn" onclick="closeModal()">Cancel</button></div>`);
  const bind = () => $('#pplist').querySelectorAll('.pp').forEach(b => b.onclick = () => save(b.dataset.id));
  const save = async id => { try { await rpc('ct_assign_owner', { p_cs: csId, p_kind: kind, p_person: id }); closeModal(); toast(id ? 'Saved · ' + personName(id) : 'Person removed', 3000); await refreshAll(); await loadBoard(); } catch (e) { errToast(e); } };
  $('#ppall').onchange = e => { $('#pplist').innerHTML = draw(e.target.checked); bind(); };
  if ($('#ppclear')) $('#ppclear').onclick = () => save('');
  bind();
}
async function activateUpcoming(rk, name) {
  openModal(`<div class="mh"><h2>Activate ${esc(name)}</h2><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb"><p>${esc(name)} becomes a live Study Center and is added as a new row in the Master Sheet (within 5 minutes). Then fill its code and people, and start its workflow.</p></div>
   <div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="upgo">Activate</button></div>`);
  $('#upgo').onclick = async () => { try { await rpc('ct_activate_upcoming', { p_row_key: rk }); closeModal(); toast(name + ' activated', 3000); await refreshAll(); await loadBoard(); } catch (e) { errToast(e); } };
}

boot();
