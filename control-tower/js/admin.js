/* Administration: users, people, sessions & activation, import, calendar, notifications, scheduler, demo */
'use strict';
const ADM = { tab: 'overview', data: null, imp: null };
const CF = [['code', 'Study Center Code', ['center code', 'code', 'unidesk code']], ['name', 'Study Center Name', ['center name', 'name', 'study centre name']], ['ctype', 'Study Center Type', ['type', 'center type', 'study centre type']],
  ['tag', 'New / Old', ['new/old', 'tag', 'study center tag', 'new old']], ['session', 'Academic Session', ['session']], ['ops', 'Operations POC ID', ['ops poc id', 'ops poc', 'operations poc']],
  ['csm', 'CSM ID', ['csm']], ['roy', 'Royalty Owner ID', ['royalty owner', 'royalty']], ['kits', 'Kits Settlement Owner ID', ['kits owner', 'kits']], ['sets', 'Set Settlement Owner ID', ['set owner', 'sets owner', 'set settlement']],
  ['city', 'City', []], ['state', 'State', []], ['active', 'Active (Yes/No)', ['active']], ['remarks', 'Remarks', []]];
const PF = [['id', 'Stakeholder ID', ['id', 'directory id']], ['full_name', 'Full Name', ['name']], ['department', 'Department', ['dept']], ['role_title', 'Role', ['designation']],
  ['email', 'Zoho Email', ['email', 'zoho mail']], ['whatsapp', 'WhatsApp Number (+country code)', ['whatsapp', 'whatsapp number', 'mobile']], ['manager_id', 'Reports To ID', ['reports to', 'manager id']], ['active', 'Active (Yes/No)', ['active']]];
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

async function viewAdmin(v) {
  const m = S.me;
  const tabs = [['overview', 'Overview'], ['sessions', 'Sessions & activation'], ['users', 'Logins'], ['notify', 'Notifications'], ['calendar', 'Working calendar']]
    .filter(t => m.admin_login || t[0] === 'sessions');
  if (!tabs.find(t => t[0] === ADM.tab)) ADM.tab = tabs[0][0];
  v.innerHTML = `<div class="tabs">${tabs.map(t => `<button data-t="${t[0]}" aria-pressed="${ADM.tab === t[0]}">${t[1]}</button>`).join('')}</div><div id="adm"><p class="mut">Loading…</p></div>`;
  v.querySelector('.tabs').onclick = e => { const b = e.target.closest('button'); if (b) { ADM.tab = b.dataset.t; viewAdmin(v); } };
  const a = $('#adm');
  try {
    if (m.admin_login && ['overview', 'users', 'notify', 'calendar'].includes(ADM.tab)) ADM.data = await rpc('ct_admin_overview');
    ({ overview: admOverview, sessions: admSessions, import: admImport, people: admPeople, users: admUsers, notify: admNotify, calendar: admCalendar, demo: admDemo })[ADM.tab](a);
  } catch (e) { a.innerHTML = `<div class="note err">${esc(e.message)}</div>`; }
}

function admOverview(a) {
  const d = ADM.data, st = d.settings, last = d.scheduler[0];
  const cnt = k => d.counts[k] || {};
  const sy = M.data?.sync || {};
  a.innerHTML = `<div class="grid g2"><div class="card"><h3>Master Sheet link</h3>
   <p>The portal is linked to the <a href="${esc(M.data?.sheet_url || C.templateUrl)}" target="_blank" rel="noopener">Study Center Master</a> sheet. Edits in the sheet arrive here within seconds; edits made here are written into the sheet within 5 minutes.</p>
   <table class="tbl"><tr><td>Last sheet → portal</td><td><b>${sy.last_push_at ? fmtFull(sy.last_push_at) : 'never'}</b></td></tr><tr><td>Last portal → sheet check</td><td><b>${sy.last_pull_at ? fmtFull(sy.last_pull_at) : 'never'}</b></td></tr>
   <tr><td>Rows in last snapshot</td><td>${sy.centers ?? '—'} centers · ${sy.people ?? '—'} people</td></tr><tr><td>Portal edits waiting</td><td>${M.data?.pending ?? 0}</td></tr></table>
   <h3 style="margin-top:14px">Recent portal edits</h3><div class="scroll" style="max-height:220px"><table class="tbl"><tr><th>When</th><th>By</th><th>What</th><th>Sheet</th></tr>
   ${(M.data?.recent_changes || []).map(x => `<tr><td class="nowrap">${fmt(x.at)}</td><td>${esc(x.by || '')}</td><td>${esc(x.entity)} · ${esc(Object.keys(x.fields || {}).filter(k => k !== '_key').join(', '))}</td><td>${x.applied_at ? `<span class="cap done" title="${esc(x.result || '')}">Written</span>` : '<span class="cap ovd">Waiting</span>'}</td></tr>`).join('') || '<tr><td colspan="4" class="mut">No portal edits yet.</td></tr>'}</table></div></div>
   <div class="card"><h3>Records</h3><table class="tbl">
   ${['people', 'centers', 'center_sessions', 'activated', 'sessions'].map(k => `<tr><td>${{ people: 'Stakeholders', centers: 'Study Centers', center_sessions: 'Centers in this session', activated: 'Workflows started', sessions: 'Academic sessions' }[k]}</td><td><b>${cnt('live')[k] ?? 0}</b></td></tr>`).join('')}</table>
   <h3 style="margin-top:14px">Server scheduler</h3><p class="small">${d.cron.map(c => `<span class="cap ${c.active ? 'done' : 'crit'}">${esc(c.job)} · ${esc(c.schedule)}</span>`).join(' ') || '<span class="cap crit">No job</span>'} Last run: <b>${last ? fmtFull(last.started_at) : 'never'}</b> ${last ? (last.ok ? '<span class="cap done">OK</span>' : '<span class="cap crit">Error</span>') : ''}</p>
   <p class="small mut">Runs every 5 minutes on the database server (pg_cron) — independent of any browser. Missed runs catch up on the next tick (reminders and the daily digest are de-duplicated).</p></div></div>`;
}

/* ---------- sessions & activation ---------- */
function admSessions(a) {
  const ss = S.me.sessions || [], cur = ss.find(s => s.id === S.session);
  const pending = rows().filter(r => r.wf === 'not_started');
  const need = r => { const miss = []; if (!r.ops) miss.push('Ops POC'); if (r.ctype !== 'SIP' && !r.csm) miss.push('CSM'); if (!r.roy) miss.push('Royalty owner'); if (!r.kits) miss.push('Admission Form owner'); if (!r.sets) miss.push('Set 2 owner'); return miss; };
  a.innerHTML = `<div class="grid g2"><div class="card"><h3>Academic sessions <small>${esc(S.ds)} data</small></h3><table class="tbl"><tr><th>Session</th><th>Status</th><th></th></tr>
   ${ss.map(s => `<tr><td>${esc(s.name)} ${s.is_default ? '<span class="cap info">default</span>' : ''}</td><td>${s.status === 'closed' ? '<span class="cap wait">Archived (read-only)</span>' : '<span class="cap done">Active</span>'}</td><td>${s.status === 'active' && S.me.sysadmin ? `<button class="btn sm" data-close="${s.id}">Close & archive</button>` : ''}</td></tr>`).join('')}</table>
   <h3 style="margin-top:14px">New session (year-on-year)</h3><div class="form"><label>Session name</label><input class="inp" id="nsn" placeholder="e.g. 2028-29"><label>Clone Study Centers and owner mappings from</label>
   <select class="inp" id="nsc"><option value="">— start empty —</option>${ss.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>
   <p class="small mut">Cloned centers start untouched (tag “Old”, workflow not started). History of earlier sessions — statuses, messages, SLA timestamps, audit — is never changed.</p>
   <button class="btn" id="nsp">Preview</button> <button class="btn pri" id="nsg">Create session</button> <span id="nsr" class="small"></span></div></div>
   <div class="card"><h3>Activate workflows <small>${esc(cur?.name || '')}</small></h3>
   <p class="small mut">Activation creates the stage tasks and opens every step at once (each step is independent; SIP has no Website Push or Program Creation), starting each 4-working-hour SLA and notifying the owners${S.ds === 'live' ? ' (held in Test until Zoho/WhatsApp are live)' : ' (simulated)'}. Import never activates anything on its own.</p>
   ${pending.length ? `<div class="scroll"><table class="tbl"><tr><th><input type="checkbox" id="aall"></th><th>Code</th><th>Study Center</th><th>Type</th><th>Tag</th><th>Missing ownership</th></tr>
   ${pending.map(r => { const mm = need(r); return `<tr><td><input type="checkbox" class="acs" value="${r.cs_id}" ${mm.length ? 'disabled' : ''}></td><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td>${esc(r.ctype)}</td>
     <td><select class="inp tagsel" data-cs="${r.cs_id}" style="padding:2px 6px"><option ${r.tag === 'New' ? 'selected' : ''}>New</option><option ${r.tag === 'Old' ? 'selected' : ''}>Old</option></select></td>
     <td>${mm.length ? `<span class="cap crit">${mm.join(', ')}</span>` : '<span class="cap done">Ready</span>'}</td></tr>`; }).join('')}</table></div>
   <button class="btn pri" id="actgo" style="margin-top:10px">Activate selected</button> <span id="actr" class="small"></span>` : '<p class="mut">Every Study Center in this session is already activated.</p>'}</div></div>`;
  a.querySelectorAll('[data-close]').forEach(b => b.onclick = async () => { if (!confirm('Close and archive this session? It becomes read-only.')) return; try { await rpc('ct_session_close', { p_ds: S.ds, p_session: b.dataset.close }); toast('Session archived'); boot(); } catch (e) { errToast(e); } });
  const ns = async prev => { try { const r = await rpc('ct_session_create', { p_ds: S.ds, p_name: $('#nsn').value.trim(), p_clone_from: $('#nsc').value || null, p_preview: prev, p_set_default: true }); if (prev) $('#nsr').textContent = `${r.centers_to_clone} Study Centers would be cloned.`; else { toast(`Session created · ${r.cloned} centers cloned`); S.session = r.session_id; boot(); } } catch (e) { errToast(e); } };
  $('#nsp').onclick = () => ns(true); $('#nsg').onclick = () => { if ($('#nsn').value.trim()) ns(false); else toast('Enter a session name'); };
  a.querySelectorAll('.tagsel').forEach(s => s.onchange = async () => { try { await rpc('ct_set_tag', { p_ds: S.ds, p_cs: s.dataset.cs, p_tag: s.value }); toast('Tag saved'); } catch (e) { errToast(e); } });
  if ($('#aall')) $('#aall').onchange = e => a.querySelectorAll('.acs:not(:disabled)').forEach(c => c.checked = e.target.checked);
  if ($('#actgo')) $('#actgo').onclick = async () => {
    const ids = [...a.querySelectorAll('.acs:checked')].map(c => c.value); if (!ids.length) return toast('Select Study Centers to activate');
    if (!confirm(`Activate ${ids.length} workflow(s)? First-stage owners will be notified${S.ds === 'live' ? ' (held until channels are live)' : ' (simulated)'}.`)) return;
    try { const r = await rpc('ct_activate', { p_ds: S.ds, p_session: S.session, p_cs: ids }); const ok = r.filter(x => x.ok).length; $('#actr').textContent = `${ok} activated${r.length - ok ? ', ' + (r.length - ok) + ' blocked: ' + r.filter(x => !x.ok).map(x => x.code + ' (' + x.reason + ')').join('; ') : ''}`; loadBoard(); } catch (e) { errToast(e); }
  };
}

/* ---------- import ---------- */
function admImport(a) {
  const I = ADM.imp || (ADM.imp = { target: 'test', session: '', sheets: {}, map: {}, result: null, file: '' });
  a.innerHTML = `<div class="card"><h3>Import Study Center Data <small>Study Center Master + Stakeholder Directory</small></h3>
   <div class="note info">Use the canonical template: <a href="${C.templateUrl}" target="_blank" rel="noopener">Google Sheet template</a> · <button class="btn sm" id="tpl">Download blank template (.xlsx)</button><br>
   Steps: choose file → check column mapping → dry run (validation, duplicates, conflicts) → tick the rows to import → confirm. Import never activates workflows or sends messages. Existing workflow history is never overwritten.</div>
   <div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px">
    <div><label>Import into</label><div class="seg" id="itg"><button data-t="test" aria-pressed="${I.target === 'test'}">Test sandbox</button><button data-t="live" aria-pressed="${I.target === 'live'}">Live dataset</button></div>
     <p class="small mut">Try the file in the Test sandbox first; then import the same file into Live.</p></div>
    <div><label>Default academic session (used when a row has none)</label><input class="inp" id="isess" value="${esc(I.session)}" placeholder="e.g. 2027-28"></div>
    <div><label>Excel (.xlsx) or CSV file</label><input type="file" id="ifile" accept=".xlsx,.xls,.csv" class="inp"></div>
    <div><label>…or an authorised Google Sheet link</label><div style="display:flex;gap:6px"><input class="inp" id="igs" placeholder="https://docs.google.com/spreadsheets/d/…" style="flex:1"><button class="btn sm" id="igsb">Fetch</button></div>
     <p class="small mut">Direct reading works only for a sheet shared “Anyone with the link can view”. For company data, prefer File › Download › .xlsx and upload it here.</p></div>
   </div><div id="imap"></div><div id="ires"></div></div>`;
  $('#tpl').onclick = () => downloadTemplate(false);
  $('#itg').onclick = e => { const b = e.target.closest('button'); if (!b) return; I.target = b.dataset.t; I.result = null; $('#itg').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#ires').innerHTML = ''; };
  $('#isess').oninput = e => I.session = e.target.value.trim();
  $('#ifile').onchange = async e => { const f = e.target.files[0]; if (!f) return; I.file = f.name; const buf = await f.arrayBuffer(); const wb = XLSX.read(buf, { type: 'array', raw: false }); loadWorkbook(wb, f.name.toLowerCase().endsWith('.csv')); };
  $('#igsb').onclick = async () => {
    const m = $('#igs').value.match(/\/d\/([a-zA-Z0-9_-]+)/); if (!m) return toast('Paste a Google Sheets link');
    const id = m[1]; I.file = 'Google Sheet ' + id; const sheets = {};
    try {
      for (const nm of ['Study Center Master', 'Stakeholder Directory']) {
        const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(nm)}`, { credentials: 'omit' });
        const txt = await r.text(); if (!r.ok || /^\s*<!DOCTYPE|<html/i.test(txt)) throw new Error('not shared');
        sheets[nm] = XLSX.utils.sheet_to_json(XLSX.read(txt, { type: 'string' }).Sheets.Sheet1, { defval: '', raw: false });
      }
      loadSheets(sheets);
    } catch (e) { $('#imap').innerHTML = `<div class="note err">This Google Sheet is not readable from the portal (it is private, which is good for company data). Access requirement: either share it as “Anyone with the link — Viewer” temporarily, or download it as .xlsx (File › Download › Microsoft Excel) and upload the file above.</div>`; }
  };
  if (Object.keys(I.sheets).length) drawMapping();
}
function loadWorkbook(wb, isCsv) {
  const I = ADM.imp, sheets = {};
  for (const n of wb.SheetNames) sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: '', raw: false });
  if (isCsv) { const rows = sheets[wb.SheetNames[0]]; const hdr = Object.keys(rows[0] || {}).map(norm); const isDir = hdr.includes('stakeholderid') || hdr.includes('fullname'); loadSheets({ [isDir ? 'Stakeholder Directory' : 'Study Center Master']: rows }); return; }
  const pick = re => wb.SheetNames.find(n => re.test(n));
  loadSheets({ 'Study Center Master': sheets[pick(/study.*cent.*master|master/i)] || [], 'Stakeholder Directory': sheets[pick(/stakeholder|directory/i)] || [] });
}
function loadSheets(sheets) {
  const I = ADM.imp; I.sheets = sheets; I.result = null; I.map = {};
  const auto = (rows, fields) => { const hdrs = Object.keys(rows[0] || {}); const mp = {}; for (const [k, lbl, syn] of fields) { const h = hdrs.find(h => norm(h) === norm(lbl)) || hdrs.find(h => syn.some(s => norm(h) === norm(s))) || hdrs.find(h => norm(h).startsWith(norm(lbl).slice(0, 10))); mp[k] = h || ''; } return mp; };
  I.map.c = auto(sheets['Study Center Master'] || [], CF); I.map.p = auto(sheets['Stakeholder Directory'] || [], PF);
  drawMapping();
}
function drawMapping() {
  const I = ADM.imp, cr = I.sheets['Study Center Master'] || [], pr = I.sheets['Stakeholder Directory'] || [];
  const sel = (grp, rows, fields) => { const hdrs = Object.keys(rows[0] || {}); return fields.map(([k, lbl]) => `<tr><td>${lbl}</td><td><select class="inp" data-g="${grp}" data-k="${k}" style="padding:3px 6px"><option value="">— not in file —</option>${hdrs.map(h => `<option ${I.map[grp][k] === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></td></tr>`).join(''); };
  const nonEmpty = cr.filter(r => Object.values(r).some(x => String(x).trim())).length;
  $('#imap').innerHTML = `<div class="grid g2" style="margin-top:12px"><div><h3 style="font-size:13.5px">Study Center Master <small class="mut">${nonEmpty} rows</small></h3><div class="scroll" style="max-height:300px"><table class="tbl"><tr><th>Field</th><th>File column</th></tr>${sel('c', cr, CF)}</table></div></div>
   <div><h3 style="font-size:13.5px">Stakeholder Directory <small class="mut">${pr.length} rows</small></h3><div class="scroll" style="max-height:300px"><table class="tbl"><tr><th>Field</th><th>File column</th></tr>${sel('p', pr, PF)}</table></div></div></div>
   <button class="btn pri" id="dry" style="margin-top:12px">Run dry run (validate only)</button>`;
  $('#imap').querySelectorAll('select').forEach(s => s.onchange = () => { I.map[s.dataset.g][s.dataset.k] = s.value; I.result = null; $('#ires').innerHTML = ''; });
  $('#dry').onclick = runDry;
  if (I.result) drawResult();
}
function buildPayload() {
  const I = ADM.imp; const cr = I.sheets['Study Center Master'] || [], pr = I.sheets['Stakeholder Directory'] || [];
  const pick = (r, grp, k) => { const h = I.map[grp][k]; return h ? String(r[h] ?? '').trim() : ''; };
  const centers = cr.map((r, i) => ({ row: i + 2, ...Object.fromEntries(CF.map(([k]) => [k, pick(r, 'c', k)])) })).filter(r => r.code || r.name);
  const people = pr.map((r, i) => ({ row: i + 2, ...Object.fromEntries(PF.map(([k]) => [k, pick(r, 'p', k)])) })).filter(r => r.id || r.full_name);
  return { default_session: I.session || null, centers, people };
}
async function runDry() {
  const I = ADM.imp; I.payload = buildPayload();
  if (!I.payload.centers.length && !I.payload.people.length) return toast('No rows found — check the column mapping');
  $('#dry').disabled = true; $('#dry').textContent = 'Validating…';
  try { I.result = await rpc('ct_import_validate', { p_ds: I.target, payload: I.payload }); I.selected = new Set(I.result.centers.filter(c => c.action !== 'error' && c.action !== 'unchanged').map(c => c.row)); drawResult(); }
  catch (e) { errToast(e); } finally { const b = $('#dry'); if (b) { b.disabled = false; b.textContent = 'Run dry run (validate only)'; } }
}
function drawResult() {
  const I = ADM.imp, r = I.result, s = r.summary;
  const act = { insert: ['info', 'New'], insert_session: ['info', 'New session row'], update: ['ovd', 'Update'], unchanged: ['wait', 'Unchanged'], error: ['crit', 'Error'] };
  $('#ires').innerHTML = `<h3 style="margin-top:16px">Dry run result — ${I.target === 'live' ? 'LIVE dataset' : 'Test sandbox'}</h3>
   <div class="kpis"><div class="kpi"><div class="v">${s.centers_total}</div><div class="l">Center rows</div></div><div class="kpi grn"><div class="v">${s.centers_new}</div><div class="l">New</div></div><div class="kpi amb"><div class="v">${s.centers_update}</div><div class="l">Updates</div></div><div class="kpi red"><div class="v">${s.centers_errors}</div><div class="l">Errors (skipped)</div></div><div class="kpi"><div class="v">${s.people_total}</div><div class="l">Stakeholders</div></div><div class="kpi red"><div class="v">${s.people_errors}</div><div class="l">Stakeholder errors</div></div></div>
   <div class="scroll"><table class="tbl"><tr><th><input type="checkbox" id="rall" checked></th><th>Row</th><th>Code</th><th>Name</th><th>Type</th><th>Tag</th><th>Session</th><th>Action</th><th>Errors / warnings</th></tr>
   ${r.centers.map(c => `<tr><td><input type="checkbox" class="rsl" value="${c.row}" ${I.selected.has(c.row) ? 'checked' : ''} ${['error', 'unchanged'].includes(c.action) ? 'disabled' : ''}></td><td>${c.row}</td><td>${esc(c.code)}</td><td>${esc(c.name)}</td><td>${esc(c.ctype || '')}</td><td>${esc(c.tag)}</td><td>${esc(c.session || '')}</td>
    <td><span class="cap ${act[c.action][0]}">${act[c.action][1]}</span>${c.changes?.length ? `<div class="small mut">${esc(c.changes.join(', '))}</div>` : ''}</td><td class="small">${c.errors.map(x => `<div style="color:var(--r)">✕ ${esc(x)}</div>`).join('')}${c.warnings.map(x => `<div style="color:var(--a)">! ${esc(x)}</div>`).join('')}</td></tr>`).join('')}</table></div>
   ${r.people.length ? `<h3 style="margin-top:12px;font-size:13.5px">Stakeholder Directory</h3><div class="scroll" style="max-height:260px"><table class="tbl"><tr><th>Row</th><th>ID</th><th>Name</th><th>Mapped role</th><th>Action</th><th>Errors / warnings</th></tr>${r.people.map(p => `<tr><td>${p.row}</td><td>${esc(p.id)}</td><td>${esc(p.name)}</td><td>${esc(ROLE_NAME[p.role] || p.role)}</td><td><span class="cap ${act[p.action][0]}">${act[p.action][1]}</span></td><td class="small">${p.errors.map(x => `<div style="color:var(--r)">✕ ${esc(x)}</div>`).join('')}${p.warnings.map(x => `<div style="color:var(--a)">! ${esc(x)}</div>`).join('')}</td></tr>`).join('')}</table></div>` : ''}
   <div class="fbar" style="margin-top:12px"><button class="btn pri" id="icommit">Confirm import (${I.selected.size} center rows${r.people.filter(p => ['insert', 'update'].includes(p.action)).length ? ', ' + r.people.filter(p => ['insert', 'update'].includes(p.action)).length + ' stakeholders' : ''}) into ${I.target === 'live' ? 'LIVE' : 'Test sandbox'}</button><span class="small mut">Rows with errors are never imported. Nothing is activated or sent.</span></div>`;
  $('#ires').querySelectorAll('.rsl').forEach(c => c.onchange = () => { c.checked ? I.selected.add(+c.value) : I.selected.delete(+c.value); $('#icommit').textContent = `Confirm import (${I.selected.size} center rows) into ${I.target === 'live' ? 'LIVE' : 'Test sandbox'}`; });
  $('#rall').onchange = e => { $('#ires').querySelectorAll('.rsl:not(:disabled)').forEach(c => { c.checked = e.target.checked; e.target.checked ? I.selected.add(+c.value) : I.selected.delete(+c.value); }); };
  $('#icommit').onclick = async () => {
    if (I.target === 'live' && !confirm('Write these rows into the LIVE dataset?')) return;
    const b = $('#icommit'); b.disabled = true; b.textContent = 'Importing…';
    try { const res = await rpc('ct_import_commit', { p_ds: I.target, payload: { ...I.payload, selected_rows: [...I.selected] }, p_source: I.file.startsWith('Google') ? 'google_sheet' : 'file', p_file: I.file });
      $('#ires').innerHTML = `<div class="note ok"><b>Import batch #${res.batch} saved</b> into ${I.target === 'live' ? 'Live' : 'Test sandbox'}: ${res.centers_written} center rows, ${res.people_written} stakeholders written; ${res.skipped_errors} rows with errors skipped.<br>Next: switch the dataset at the top to “${I.target === 'live' ? 'Live data' : 'Test sandbox'}”, review owners in Administration › People, then activate workflows in Administration › Sessions.</div>`;
      I.result = null; } catch (e) { errToast(e); b.disabled = false; }
  };
}
function downloadTemplate(withSample) {
  const wb = XLSX.utils.book_new();
  const cm = [CF.map(f => f[1])], dir = [PF.map(f => f[1])];
  if (withSample) {
    const P = [['TST-OPS-1', 'Test POC One', 'Operations', 'Operations POC', 'test.poc1@example.invalid', '+910000000101', 'TST-OPM-1', 'Yes'], ['TST-OPM-1', 'Test Ops Manager', 'Operations', 'Operations Manager', 'test.opm@example.invalid', '+910000000102', '', 'Yes'],
      ['TST-FIN-1', 'Test Finance One', 'Finance', 'Finance Executive', 'test.fin1@example.invalid', '+910000000103', '', 'Yes'], ['TST-FIN-2', 'Test Finance Two', 'Finance', 'Finance Executive', 'not-an-email', '98765', '', 'Yes'],
      ['TST-CSM-1', 'Test CSM One', 'Marketing & Sales', 'CSM', 'test.csm1@example.invalid', '+910000000104', '', 'Yes']];
    dir.push(...P);
    for (let i = 1; i <= 12; i++) { const sip = i % 4 === 0; cm.push([`TST-${100 + i}`, `Test Center ${i}${sip ? '(SIP)' : '(FRANCHISEE)'}`, i === 5 ? '' : sip ? 'SIP' : 'Study Center', i % 2 ? 'New' : 'Old', '', 'TST-OPS-1', sip ? '' : (i === 3 ? '' : 'TST-CSM-1'), 'TST-FIN-1', 'TST-FIN-2', i === 7 ? 'TST-UNKNOWN' : 'TST-FIN-1', 'Test City', 'Test State', 'Yes', 'Generated test row']); }
    cm.push(['TST-101', 'Duplicate of row 2', 'Study Center', 'Old', '', 'TST-OPS-1', 'TST-CSM-1', 'TST-FIN-1', 'TST-FIN-1', 'TST-FIN-1', '', '', 'Yes', 'Duplicate test']);
    cm.push(['', 'Center without code', 'Franchise', 'Maybe', '', '', '', '', '', '', '', '', 'Yes', 'Invalid test']);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cm), 'Study Center Master');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dir), 'Stakeholder Directory');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Field / rule', 'How to fill'], ['Study Center Master', 'One row per Study Center per academic session; stable code.'], ['Study Center Type', 'Study Center or SIP (never Franchise). SIP skips Fees Finalization, Website Push and Program Creation.'], ['CSM ID', 'Required for standard Study Centers before activation; blank for SIP.'], ['Finance Owner IDs', 'One named owner per finance stage.'], ['Contacts', 'Do not guess emails or WhatsApp numbers; WhatsApp in +country format.'], ['Status columns', 'Do not fill workflow status — the portal generates tasks and audit history.']]), 'Instructions');
  XLSX.writeFile(wb, withSample ? 'Control_Tower_TEST_import_file.xlsx' : 'Study_Center_Master_Template.xlsx');
}

/* ---------- people ---------- */
async function admPeople(a) {
  const ppl = await rpc('ct_admin_people', { p_ds: S.ds });
  a.innerHTML = `<div class="card"><h3>People & roles <small>${esc(S.ds)} directory · IDs are the keys, never names</small><span style="flex:1"></span><button class="btn sm pri" id="padd">Add person</button></h3>
   ${S.ds === 'live' ? '<div class="note info">To give someone a login role, set “Login email” to the email they sign in with. Escalation rights: Shiv Sir and Ravindra should both have Escalation; NV Sir is configurable. Daily digest recipients are set in Notifications.</div>' : ''}
   <div class="scroll" style="max-height:65vh"><table class="tbl"><tr><th>ID</th><th>Name</th><th>Role</th><th>Department</th><th>Zoho email</th><th>WhatsApp</th><th>Reports to</th><th>Rights</th><th>Login</th><th></th></tr>
   ${ppl.map(p => `<tr><td>${esc(p.id)}</td><td>${esc(p.full_name)}${p.active ? '' : ' <span class="cap wait">inactive</span>'}</td><td>${esc(ROLE_NAME[p.role] || p.role)}</td><td>${esc(p.department || '')}</td><td>${esc(p.email || '—')}</td><td>${esc(p.whatsapp || '—')}</td><td>${esc(p.manager_id || '')}</td>
    <td class="small">${[p.can_escalate && 'Escalate', p.can_view_all && 'View all', p.can_admin_master && 'Master data'].filter(Boolean).join(', ')}</td><td class="small">${esc(p.login_email || '')}</td><td><button class="btn sm" data-e="${esc(p.id)}">Edit</button></td></tr>`).join('')}</table></div></div>`;
  const edit = p => {
    p = p || { active: true, role: 'ops_poc' };
    openModal(`<div class="mh"><h2>${p.id ? 'Edit ' + esc(p.full_name) : 'Add person'}</h2><button class="x" onclick="closeModal()">✕</button></div><div class="mb form" style="display:grid;grid-template-columns:1fr 1fr;gap:0 12px">
     <div><label>Directory ID</label><input class="inp" id="pi" value="${esc(p.id || '')}" ${p.id ? 'readonly' : ''}></div><div><label>Full name</label><input class="inp" id="pn" value="${esc(p.full_name || '')}"></div>
     <div><label>Role</label><select class="inp" id="pr">${Object.entries(ROLE_NAME).filter(([k]) => k !== 'none').map(([k, l]) => `<option value="${k}" ${p.role === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div><div><label>Department</label><input class="inp" id="pd" value="${esc(p.department || '')}"></div>
     <div><label>Title</label><input class="inp" id="pt" value="${esc(p.role_title || '')}"></div><div><label>Reports to (ID)</label><input class="inp" id="pm" value="${esc(p.manager_id || '')}"></div>
     <div><label>Zoho email (verified)</label><input class="inp" id="pe" value="${esc(p.email || '')}"></div><div><label>WhatsApp (+country, verified)</label><input class="inp" id="pw2" value="${esc(p.whatsapp || '')}"></div>
     <div><label>Login email (links the sign-in)</label><input class="inp" id="pl" value="${esc(p.login_email || '')}"></div><div><label>Status</label><select class="inp" id="pa"><option value="true">Active</option><option value="false" ${p.active ? '' : 'selected'}>Inactive</option></select></div>
     <div style="grid-column:1/-1;margin-top:10px"><label class="chip"><input type="checkbox" id="fe" ${p.can_escalate ? 'checked' : ''}> Management escalation (Email + WhatsApp)</label> <label class="chip"><input type="checkbox" id="fv" ${p.can_view_all ? 'checked' : ''}> Organisation-wide view</label> <label class="chip"><input type="checkbox" id="fm" ${p.can_admin_master ? 'checked' : ''}> Master data admin</label></div></div>
     <div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="psave">Save</button></div>`);
    $('#psave').onclick = async () => { try { await rpc('ct_admin_person', { p_ds: S.ds, p: { id: $('#pi').value.trim(), full_name: $('#pn').value.trim(), role: $('#pr').value, department: $('#pd').value.trim(), role_title: $('#pt').value.trim(), manager_id: $('#pm').value.trim(), email: $('#pe').value.trim(), whatsapp: $('#pw2').value.replace(/[\s-]/g, ''), login_email: $('#pl').value.trim(), active: $('#pa').value === 'true', can_escalate: $('#fe').checked, can_view_all: $('#fv').checked, can_admin_master: $('#fm').checked } }); closeModal(); toast('Saved'); admPeople(a); loadBoard(); } catch (e) { errToast(e); } };
  };
  $('#padd').onclick = () => edit(null);
  a.querySelectorAll('[data-e]').forEach(b => b.onclick = () => edit(ppl.find(p => p.id === b.dataset.e)));
}

/* ---------- logins ---------- */
function admUsers(a) {
  const us = ADM.data.users;
  a.innerHTML = `<div class="card"><h3>Logins <small>approve access requests · roles come from the People directory</small></h3><div class="scroll"><table class="tbl"><tr><th>Email</th><th>Name</th><th>Requested</th><th>Status</th><th>System admin</th><th></th></tr>
   ${us.map(u => `<tr><td>${esc(u.email)}</td><td>${esc(u.full_name || '')}</td><td>${fmt(u.requested_at)}</td><td>${u.approved ? '<span class="cap done">Approved</span>' : '<span class="cap ovd">Pending</span>'}</td><td>${u.is_sysadmin ? 'Yes' : 'No'}</td>
    <td>${u.approved ? `<button class="btn sm dang" data-u="${u.auth_uid}" data-a="0" data-s="0">Revoke</button>` : `<button class="btn sm pri" data-u="${u.auth_uid}" data-a="1" data-s="0">Approve</button>`} ${u.approved && !u.is_sysadmin ? `<button class="btn sm" data-u="${u.auth_uid}" data-a="1" data-s="1">Make admin</button>` : ''}</td></tr>`).join('')}</table></div>
   <p class="small mut">Approving a login does not give task rights by itself: the person must also exist in People with their login email.</p></div>`;
  a.querySelectorAll('[data-u]').forEach(b => b.onclick = async () => { try { await rpc('ct_admin_user', { p_uid: b.dataset.u, p_approved: b.dataset.a === '1', p_sysadmin: b.dataset.s === '1' }); toast('Updated'); viewAdmin($('#view')); } catch (e) { errToast(e); } });
}

/* ---------- notifications ---------- */
async function admNotify(a) {
  const st = ADM.data.settings, ch = st.channels, rem = st.reminders, dg = st.digest;
  const livePeople = S.ds === 'live' ? await rpc('ct_admin_people', { p_ds: 'live' }) : [];
  const log = await rpc('ct_admin_outbox', { p_ds: S.ds, p_kind: null, p_status: null });
  const chCard = (k, title, req) => `<div class="stg"><div class="hd"><b>${title}</b>${ch[k].configured ? '<span class="cap done">Configured & verified</span>' : '<span class="cap crit">Not configured</span>'}${ch[k].live ? '<span class="cap done">Live sending ON</span>' : '<span class="cap wait">Live sending OFF (Test hold)</span>'}</div><p class="small mut" style="margin:6px 0">${req}</p>
    <label class="chip"><input type="checkbox" data-live="${k}" ${ch[k].live ? 'checked' : ''} ${ch[k].configured ? '' : 'disabled'}> Send real ${title} messages for Live data</label></div>`;
  a.innerHTML = `<div class="grid g2"><div class="card"><h3>Channels</h3>
   <div class="note">No real message has been sent by this portal. Demo and Test data always simulate. Live data is held in <b>Test hold</b> until a channel is configured, tested with approved recipients and switched on here.</div>
   ${chCard('email', 'Zoho Mail', 'Needs: the organisation’s Zoho Mail API access (Zoho API Console client + refresh token for an authorised sender mailbox, or approved SMTP), the sender address, and a real test to approved recipients. Credentials are stored as server secrets — never in this page or in chat.')}
   ${chCard('whatsapp', 'WhatsApp Business', 'Needs: Meta WhatsApp Business Platform (verified business, phone-number ID, permanent token) or an approved provider, approved utility templates (handover, reminder, digest, escalation), recipient opt-in. Meta charges per message — Ravindra must approve before activation. Sending happens on the server: the browser never opens WhatsApp Web, wa.me links or new tabs.')}
   <h3 style="margin-top:12px">Reminders</h3><div class="form"><label class="chip"><input type="checkbox" id="r1" ${rem.after_breach ? 'checked' : ''}> One reminder after SLA breach</label> <label class="chip"><input type="checkbox" id="r2" ${rem.daily_overdue_list ? 'checked' : ''}> Daily overdue list (working days)</label>
    <label>“Due soon” reminder when this many working minutes remain</label><input class="inp" id="r3" type="number" value="${rem.approaching_minutes}" style="width:120px"><label>Daily overdue list time (IST)</label><input class="inp" id="r4" type="time" value="${rem.daily_overdue_time}" style="width:140px">
    <p class="small mut">Reminders go only to the current owner of an actionable task; never for waiting, N/A or completed tasks; they stop on Done or reassignment. No automatic escalation to managers.</p><button class="btn sm pri" id="rsave">Save reminder policy</button></div></div>
   <div class="card"><h3>Daily 11 AM digest</h3><div class="form"><label>Time (IST)</label><input class="inp" type="time" id="d1" value="${dg.time}" style="width:140px"> <label class="chip" style="margin-top:8px"><input type="checkbox" id="d2" ${dg.include_sunday ? 'checked' : ''}> Include Sunday</label>
    <label>Live recipients (one private copy each — initially Shiv Sir and Ravindra only)</label>
    ${S.ds === 'live' ? `<select class="inp" id="d3" multiple size="6" style="width:100%">${livePeople.filter(p => p.active).map(p => `<option value="${esc(p.id)}" ${(dg.recipients || []).includes(p.id) ? 'selected' : ''}>${esc(p.full_name)} (${esc(p.id)})</option>`).join('')}</select>` : `<p class="small mut">Switch the dataset to Live to choose recipients from the live directory. Current: ${(dg.recipients || []).join(', ') || 'none yet'}. In Demo the digest goes (simulated) to the demo VP and demo Ops Head.</p>`}
    <div style="margin-top:8px"><button class="btn sm pri" id="dsave">Save digest settings</button> <button class="btn sm" id="dnow">Generate digest now</button> <button class="btn sm" id="tnow">Run scheduler now</button></div></div>
    <h3 style="margin-top:14px">Scheduler health</h3><div class="scroll" style="max-height:220px"><table class="tbl"><tr><th>Run (IST)</th><th>Result</th><th>Detail</th></tr>${ADM.data.scheduler.map(r => `<tr><td class="nowrap">${fmt(r.started_at)}</td><td>${r.ok ? '<span class="cap done">OK</span>' : r.ok === false ? '<span class="cap crit">Error</span>' : '<span class="cap wait">Running</span>'}</td><td class="small mut">${esc(JSON.stringify(r.detail || {})).slice(0, 160)}</td></tr>`).join('')}</table></div></div></div>
   <div class="card" style="margin-top:12px"><h3>Delivery log <small>${esc(S.ds)} · latest 300 · email & WhatsApp</small></h3><div class="scroll" style="max-height:420px"><table class="tbl"><tr><th>Created (IST)</th><th>Kind</th><th>Channel</th><th>To</th><th>Address</th><th>Status</th><th>Subject / message</th></tr>
   ${log.map(o => `<tr><td class="nowrap">${fmt(o.created_at)}</td><td>${esc(o.kind)}</td><td>${esc(o.channel)}</td><td>${esc(pname(o.recipient_id))}</td><td class="small">${esc(o.recipient_addr || '—')}</td><td><span class="cap ${o.status === 'simulated' ? 'info' : ['failed', 'no_contact'].includes(o.status) ? 'crit' : o.status === 'test_hold' ? 'ovd' : 'done'}">${esc(o.status)}${o.is_test ? ' · test' : ''}</span></td><td class="small" title="${esc(o.body)}">${esc(o.subject || o.body.slice(0, 90))}</td></tr>`).join('') || '<tr><td colspan="7" class="mut">No messages.</td></tr>'}</table></div></div>`;
  a.querySelectorAll('[data-live]').forEach(c => c.onchange = async () => { try { const v = { email: { live: a.querySelector('[data-live=email]').checked }, whatsapp: { live: a.querySelector('[data-live=whatsapp]').checked } }; await rpc('ct_admin_setting', { p_key: 'channels', p_value: v }); toast('Saved'); } catch (e) { errToast(e); c.checked = false; } });
  $('#rsave').onclick = async () => { try { await rpc('ct_admin_setting', { p_key: 'reminders', p_value: { approaching_minutes: +$('#r3').value, after_breach: $('#r1').checked, daily_overdue_list: $('#r2').checked, daily_overdue_time: $('#r4').value } }); toast('Reminder policy saved'); } catch (e) { errToast(e); } };
  $('#dsave').onclick = async () => { try { const rec = $('#d3') ? [...$('#d3').selectedOptions].map(o => o.value) : (dg.recipients || []); await rpc('ct_admin_setting', { p_key: 'digest', p_value: { time: $('#d1').value, include_sunday: $('#d2').checked, recipients: rec } }); toast('Digest settings saved'); } catch (e) { errToast(e); } };
  $('#dnow').onclick = async () => { try { const r = await rpc('ct_admin_run_now', { p_job: 'digest' }); toast(`Digest: ${r.enqueued} message(s) queued (already-sent today are de-duplicated)`); admNotify(a); } catch (e) { errToast(e); } };
  $('#tnow').onclick = async () => { try { await rpc('ct_admin_run_now', { p_job: 'tick' }); ADM.data = await rpc('ct_admin_overview'); toast('Scheduler ran'); admNotify(a); } catch (e) { errToast(e); } };
}

/* ---------- calendar ---------- */
function admCalendar(a) {
  const cal = ADM.data.settings.work_calendar, hol = ADM.data.holidays, days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  a.innerHTML = `<div class="grid g2"><div class="card"><h3>Working hours <small>Asia/Kolkata</small></h3><div class="form">
   <label>Start</label><input class="inp" type="time" id="c1" value="${cal.start}" style="width:140px"><label>End</label><input class="inp" type="time" id="c2" value="${cal.end}" style="width:140px">
   <label>Weekly off</label>${days.map((d, i) => `<label class="chip" style="margin:2px"><input type="checkbox" class="wo" value="${i}" ${cal.weekly_off.includes(i) ? 'checked' : ''}> ${d}</label>`).join('')}
   <p class="small mut">Confirmed rule: Mon–Sat, 11:00 AM–6:00 PM (7 working hours = 1 day), Sunday off. Changes apply to deadlines calculated from now on and to live aging.</p><button class="btn sm pri" id="csave">Save</button></div></div>
   <div class="card"><h3>Holidays <small>excluded from SLA time</small></h3><div class="form" style="display:flex;gap:6px;flex-wrap:wrap;align-items:end"><div><label>Date</label><input class="inp" type="date" id="h1"></div><div style="flex:1"><label>Name</label><input class="inp" id="h2"></div><button class="btn sm pri" id="hadd">Add</button></div>
   <table class="tbl" style="margin-top:10px"><tr><th>Date</th><th>Holiday</th><th></th></tr>${hol.map(h => `<tr><td>${esc(h.day)}</td><td>${esc(h.name)}</td><td><button class="btn sm dang" data-h="${h.day}">Remove</button></td></tr>`).join('') || '<tr><td colspan="3" class="mut">No holidays configured yet — awaiting the approved holiday calendar.</td></tr>'}</table></div></div>`;
  $('#csave').onclick = async () => { try { await rpc('ct_admin_setting', { p_key: 'work_calendar', p_value: { tz: 'Asia/Kolkata', start: $('#c1').value, end: $('#c2').value, weekly_off: [...a.querySelectorAll('.wo:checked')].map(c => +c.value) } }); toast('Calendar saved'); } catch (e) { errToast(e); } };
  $('#hadd').onclick = async () => { try { await rpc('ct_admin_holiday', { p_day: $('#h1').value, p_name: $('#h2').value.trim() || 'Holiday', p_remove: false }); toast('Holiday added'); viewAdmin($('#view')); } catch (e) { errToast(e); } };
  a.querySelectorAll('[data-h]').forEach(b => b.onclick = async () => { try { await rpc('ct_admin_holiday', { p_day: b.dataset.h, p_name: null, p_remove: true }); viewAdmin($('#view')); } catch (e) { errToast(e); } });
}

/* ---------- demo & test ---------- */
function admDemo(a) {
  a.innerHTML = `<div class="grid g2"><div class="card"><h3>Demo data</h3><p>120 fictional Study Centers (DEMO-SC-001 … 120) with sample stakeholders, generated through the real workflow and SLA engine. Never sends real messages.</p>
   <button class="btn dang" id="dr">Reset & regenerate demo data</button></div>
   <div class="card"><h3>Test sandbox</h3><p>Separate dataset to rehearse an import before touching Live.</p>
   <button class="btn" id="tg">Download generated test import file</button> <button class="btn dang" id="tr">Clear test sandbox</button>
   <p class="small mut">The test file includes deliberate problems (duplicate code, unknown owner ID, missing CSM, blank type, invalid email/number) so you can see validation working.</p></div></div>`;
  $('#dr').onclick = async () => { if (!confirm('Delete all demo records and regenerate them?')) return; try { const r = await rpc('ct_demo_reset'); toast(`Demo regenerated: ${r.centers} centers`); if (S.ds === 'demo') boot(); } catch (e) { errToast(e); } };
  $('#tg').onclick = () => downloadTemplate(true);
  $('#tr').onclick = async () => { if (!confirm('Clear the test sandbox?')) return; try { await rpc('ct_test_reset'); toast('Test sandbox cleared'); } catch (e) { errToast(e); } };
}
