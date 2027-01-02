/* Motion BluePrint: lifecycle views (centres, studio, approvals, development, certification, audits) and resources */
(() => {
const { $, $$, esc, ft, date, dtime, cap, scap, IC } = UI, D = MBP, S = STORE;
const role = () => APP.isHO() ? 'ho' : 'centre';
const uid = S.uid;

/* ================= Study centres ================= */
const F = (k, l, v, o = {}) => `<label class="f">${l}${o.hint ? ` <small>${o.hint}</small>` : ''}${o.opts ? `<select data-k="${k}">${o.opts.map(x => `<option${String(v ?? '') === x ? ' selected' : ''}>${x}</option>`).join('')}</select>` : o.area ? `<textarea data-k="${k}">${esc(v ?? '')}</textarea>` : `<input data-k="${k}" type="${o.type || 'text'}" value="${esc(v ?? '')}"${o.step ? ` step="${o.step}"` : ''}>`}</label>`;
APP.views.centres = v => {
  const f = APP.cFilter || 'All', l = S.list('centres').filter(c => f === 'All' || (f === 'Existing' ? c.type === 'existing' : c.type !== 'existing')).reverse();
  v.innerHTML = `<div class="row" style="margin-bottom:14px"><div class="chips" id="cf">${['All', 'Upcoming', 'Existing'].map(x => `<button data-f="${x}" aria-pressed="${f === x}">${x}</button>`).join('')}</div><span class="sp"></span><button class="btn p" id="newc">${IC.plus} Register study centre</button></div>
  <div class="card scroll">${l.length ? `<table class="tbl"><thead><tr><th>Centre</th><th>Location</th><th>Tier</th><th>Journey</th><th>Stage</th><th>Missing info</th><th>Updated</th></tr></thead><tbody>${l.map(c => { const m = APP.missingFields(c); return `<tr class="click" data-cd="${esc(c.id)}"><td><b>${esc(c.name)}</b>${c.code ? `<div class="mut sm">${esc(c.code)}</div>` : ''}</td><td>${esc([c.city, c.state].filter(Boolean).join(', ') || '—')}</td><td>${esc(c.tier || '—')}</td><td>${c.type === 'existing' ? cap('vio', 'Existing') : cap('doc', 'Upcoming')}</td><td>${c.cert ? cap('ok', 'Certified') : esc(APP.stageLabel(c))}</td><td>${m.length ? cap('warn', m.length + ' missing') : cap('ok', 'Complete')}</td><td>${date(c.updatedAt)}</td></tr>`; }).join('')}</tbody></table>` : '<div class="empty"><b>No study centres yet</b>Register an upcoming centre to start its design, or an existing centre for a baseline assessment.</div>'}</div>`;
  $('#cf').onclick = e => { const b = e.target.closest('button'); if (b) { APP.cFilter = b.dataset.f; APP.render(); } };
  $('#newc').onclick = () => APP.views.centreForm();
  v.querySelectorAll('[data-cd]').forEach(r => r.onclick = () => APP.views.centreDrawer(r.dataset.cd));
};
APP.views.centreForm = (id, type) => {
  const c = id ? { ...S.get('centres', id) } : { type: type || 'upcoming', country: 'India', tier: 'Tier 2', build: 'New construction', uploads: [] };
  const up = c.uploads ? [...c.uploads] : []; const nid0 = id || uid('c');
  UI.drawer(id ? 'Edit study centre' : 'Register study centre', 'Fields marked by the system as missing block design generation', `
    <div class="seg" id="jt" style="margin-bottom:14px"><button data-t="upcoming" aria-pressed="${c.type !== 'existing'}">Upcoming centre</button><button data-t="existing" aria-pressed="${c.type === 'existing'}">Existing centre</button></div>
    <div class="sec" style="margin-top:0">Centre information</div>
    <div class="grid g2">${F('name', 'Centre name', c.name)}${F('code', 'Centre code', c.code, { hint: 'optional' })}${F('city', 'City', c.city)}${F('state', 'State', c.state)}${F('country', 'Country', c.country)}${F('tier', 'Tier', c.tier, { opts: ['Tier 1', 'Tier 2', 'Tier 3'] })}${F('director', 'Director / owner', c.director)}${F('phone', 'Contact number', c.phone, { type: 'tel' })}${F('email', 'Email', c.email, { type: 'email' })}${F('students', 'Expected students', c.students, { type: 'number' })}${F('programmes', 'Programmes', c.programmes, { hint: 'e.g. JEE, NEET, Foundation' })}${F('target', 'Target operational date', c.target, { type: 'date' })}</div>
    <div class="sec">Property</div>
    <div class="grid g2">${F('build', 'Building', c.build, { opts: ['New construction', 'Existing building'] })}${F('area', 'Total area (sq ft)', c.area, { type: 'number', hint: 'carpet / built-up basis pending' })}${F('W', 'Building width (ft)', c.W, { type: 'number', step: '0.5', hint: 'along the front' })}${F('D', 'Building depth (ft)', c.D, { type: 'number', step: '0.5' })}${F('floors', 'Number of floors', c.floors, { type: 'number' })}${F('ceiling', 'Ceiling height (ft)', c.ceiling, { type: 'number', step: '0.5' })}</div>
    <div class="grid" style="margin-top:10px">${F('constraints', 'Pillars, entry points, staircases, windows, utilities and other constraints', c.constraints, { area: 1 })}</div>
    <div class="sec">Uploads</div>
    <div class="grid g3"><label class="f">Floor plan / AutoCAD <small>PDF, image, DWG</small><input type="file" data-up="plan" accept=".pdf,.dwg,.dxf,image/*" multiple></label><label class="f">Building walkthrough video<input type="file" data-up="video" accept="video/*"></label><label class="f">Site photos<input type="file" data-up="photo" accept="image/*" multiple></label></div>
    <div class="thumbs" id="ups" style="margin-top:10px"></div>
    <p class="mut sm">Phase note: drawings are stored for HO review. Automatic DWG/PDF reading is not built yet, so the design studio starts from the building outline you enter above.</p>
    <div class="row" style="margin-top:16px"><button class="btn p" id="csave">${id ? 'Save changes' : 'Register centre'}</button>${id && APP.isHO() ? '<button class="btn r" id="cdel">Delete centre</button>' : ''}</div>`, b => {
    const thumbs = () => { b.querySelector('#ups').innerHTML = up.map((u, i) => `<a href="${u.url && (u.url.startsWith('sb:') || u.url.startsWith('https://') || u.url.startsWith('blob:')) ? esc(u.url) : '#'}" target="_blank" rel="noopener" title="${esc(u.name)}">${/^image/.test(u.type) ? `<img src="${esc(u.url)}" alt="">` : esc(u.kind + ' · ' + u.name)}</a>`).join(''); };
    thumbs();
    b.querySelector('#jt').onclick = e => { const x = e.target.closest('button'); if (!x) return; c.type = x.dataset.t; b.querySelectorAll('#jt button').forEach(y => y.setAttribute('aria-pressed', y === x)); };
    b.querySelectorAll('[data-up]').forEach(inp => inp.onchange = async () => { for (const f of inp.files) { try { const r = await S.upload(f, nid0); up.push({ ...r, kind: inp.dataset.up }); thumbs(); } catch (e) { UI.toast(e && e.message ? e.message : 'Upload failed'); } } inp.value = ''; });
    b.querySelector('#csave').onclick = () => UI.guard(async () => {
      b.querySelectorAll('[data-k]').forEach(i => { const k = i.dataset.k; c[k] = i.type === 'number' ? (i.value === '' ? null : +i.value) : i.value.trim(); });
      if (!c.name) { UI.toast('Centre name is required'); throw { quiet: 1 }; }
      const nid = nid0; c.uploads = up.filter(u => !u.temp || S.mode === 'local'); c.createdAt = c.createdAt || Date.now();
      await S.put('centres', nid, c); S.log(id ? `Centre details updated` : `Centre registered (${c.type === 'existing' ? 'existing' : 'upcoming'})`, nid, role());
      APP.setCentre(nid); UI.close(); }, id ? 'Saved' : 'Study centre registered');
    const del = b.querySelector('#cdel'); if (del) del.onclick = () => { if (del.dataset.c) UI.guard(async () => { await S.del('centres', id); UI.close(); }, 'Deleted'); else { del.dataset.c = 1; del.textContent = 'Tap again to delete'; } };
  });
};
APP.views.centreDrawer = id => {
  const c = S.get('centres', id); if (!c) return; const m = APP.missingFields(c), acts = S.list('activity', a => a.centreId === id).slice(-8).reverse();
  UI.drawer(c.name, esc([c.city, c.state, c.country].filter(Boolean).join(', ')) + ' · ' + esc(c.tier || ''), `
    ${APP.stepper(c)}
    ${m.length ? `<div class="banner warn" style="margin-top:12px">Missing: ${m.map(esc).join(', ')}</div>` : ''}
    <div class="sec">Details</div>
    <div class="kv">${[['Journey', c.type === 'existing' ? 'Existing centre' : 'Upcoming centre'], ['Code', c.code], ['Building', c.build], ['Area', c.area ? (+c.area).toLocaleString('en-IN') + ' sq ft' : ''], ['Outline', c.W && c.D ? ft(c.W) + ' × ' + ft(c.D) : ''], ['Floors / ceiling', [c.floors, c.ceiling ? c.ceiling + ' ft' : ''].filter(Boolean).join(' · ')], ['Director', c.director], ['Contact', [c.phone, c.email].filter(Boolean).join(' · ')], ['Students', c.students], ['Programmes', c.programmes], ['Target date', c.target], ['Compliance', c.compliance]].filter(r => r[1]).map(r => `<b>${r[0]}</b><span>${esc(r[1])}</span><span></span>`).join('')}</div>
    ${c.constraints ? `<div class="sec">Constraints</div><p class="sm" style="margin:0">${esc(c.constraints)}</p>` : ''}
    <div class="sec">Uploads</div><div class="thumbs">${(c.uploads || []).map(u => `<a href="${esc(u.url)}" target="_blank" rel="noopener" title="${esc(u.name)}">${/^image/.test(u.type) ? `<img src="${esc(u.url)}" alt="">` : esc(u.kind + ' · ' + u.name)}</a>`).join('') || '<span class="mut sm" style="width:auto;height:auto;background:none">None yet</span>'}</div>
    <div class="row" style="margin-top:16px"><button class="btn" id="ced">Edit details</button>${c.type === 'existing' ? (APP.isHO() ? '<button class="btn p" id="cbl">Baseline assessment</button>' : '') : '<a class="btn p" href="#studio" id="cst">Open design studio</a>'}</div>
    ${c.baseline ? `<div class="sec">Baseline assessment · ${date(c.baselineAt)}</div><div class="kv">${Object.entries(c.baseline).map(([k, val]) => `<b>${esc((D.COMPONENTS.find(x => x.id === k) || {}).name || k)}</b><span>${esc(val.s)}${val.note ? ' · ' + esc(val.note) : ''}</span><span></span>`).join('')}</div>` : ''}
    <div class="sec">Activity</div><div class="list">${acts.map(a => `<div class="li">${cap(a.role === 'centre' ? 'doc' : 'tint', a.role === 'centre' ? 'Centre' : 'HO')}<div><b style="font-weight:500">${esc(a.text)}</b><p>${dtime(a.at)}</p></div><span></span></div>`).join('') || '<p class="mut sm">No activity yet</p>'}</div>`, b => {
    b.querySelector('#ced').onclick = () => APP.views.centreForm(id);
    const st = b.querySelector('#cst'); if (st) st.onclick = () => { APP.setCentre(id); UI.close(); };
    const bl = b.querySelector('#cbl'); if (bl) bl.onclick = () => baseline(id);
  });
};
function baseline(id) {
  const c = S.get('centres', id), cur = c.baseline || {}, comps = D.COMPONENTS.filter(x => x.mandatory);
  UI.drawer('Baseline assessment', esc(c.name) + ' · existing centre', `<p class="mut sm" style="margin-top:0">Mark each mandatory component from the centre's layout and walkthrough. Items needing work become corrective actions. Existing centres are never rejected just because a newer standard exists: HO decides what applies.</p>
    <div class="list">${comps.map(x => `<div class="li" style="grid-template-columns:minmax(0,1fr)"><div class="row"><b>${esc(x.name)}</b><span class="sp"></span><select data-b="${x.id}" style="width:auto">${D.BASELINE.map(s => `<option${(cur[x.id] || {}).s === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div><input data-n="${x.id}" placeholder="Note (optional)" value="${esc((cur[x.id] || {}).note || '')}"></div>`).join('')}</div>
    <div class="row" style="margin-top:14px"><button class="btn p" id="bsv">Save assessment &amp; create actions</button></div>`, b => {
    b.querySelector('#bsv').onclick = () => UI.guard(async () => {
      const bl = {}; b.querySelectorAll('[data-b]').forEach(s => { bl[s.dataset.b] = { s: s.value, note: b.querySelector(`[data-n="${s.dataset.b}"]`).value.trim() }; });
      const need = Object.entries(bl).filter(([, x]) => /missing|improvement|Immediate/i.test(x.s));
      for (const [k, x] of need) { const comp = D.COMPONENTS.find(y => y.id === k), aid = 'bl-' + id + '-' + k; if (!S.get('actions', aid)) await S.put('actions', aid, { centreId: id, source: 'Baseline', item: comp.name, comp: k, desc: x.note || x.s, expected: (comp.dims || []).map(d => d[0] + ': ' + d[1]).join('; ') || comp.purpose, priority: /Immediate/.test(x.s) ? 'Critical' : /missing/i.test(x.s) ? 'High' : 'Medium', due: Date.now() + 30 * 864e5, status: 'Open', history: [{ at: Date.now(), text: 'Created from baseline assessment', role: 'ho' }] }); }
      await S.put('centres', id, { ...c, baseline: bl, baselineAt: Date.now(), compliance: need.length ? 'Improvement required' : 'Compliant' });
      S.log(`Baseline assessment saved: ${need.length} corrective action(s)`, id, 'ho'); UI.close(); }, 'Baseline saved');
  });
}

/* ================= Design studio ================= */
const TC = { cls: '#cfe9d8', cor: '#e7e5df', wcg: '#d6e2ee', wcb: '#d6e2ee', pan: '#e2e2e2', rec: '#fbe3cf', cc: '#fbe8d6', dir: '#f5e6d3', cm: '#f5e6d3', mkt: '#f5e6d3', fac: '#e3f0e6', brd: '#efe1f5', lab: '#dcebfa', dbt: '#e3f0e6', ssr: '#e3f0e6' };
const DEF = { cls: [20, 25], rec: [18, 12], cc: [9, 8], dir: [9, 14], cm: [7, 10], mkt: [10, 10], fac: [14, 12], brd: [12, 10], lab: [20, 16], dbt: [10, 8], ssr: [16, 14], wcg: [7, 14], wcb: [6, 14], pan: [7, 8], cor: [30, 5] };
const snap = v => Math.round(v * 2) / 2;
function stLoad() {
  const c = APP.curCentre(); if (!c) return null;
  if (APP.st && APP.st.cid === c.id && !APP.st.stale) return APP.st;
  const lat = APP.latestDesign(c.id);
  const dz = lat ? JSON.parse(JSON.stringify({ W: lat.W, D: lat.D, tier: lat.tier, area: lat.area, rooms: lat.rooms || [], pillars: lat.pillars || [], entrance: lat.entrance || null })) : { W: c.W || 80, D: c.D || 50, tier: c.tier || 'Tier 2', area: c.area || null, rooms: [], pillars: [], entrance: null };
  APP.st = { cid: c.id, dz, sel: null, hist: [], fut: [], baseId: lat ? lat.id : null, baseStatus: lat ? lat.status : null, dirty: false, source: lat ? lat.source : 'manual' };
  return APP.st;
}
APP.views.studio = v => {
  const c = APP.curCentre();
  if (!c) { v.className = 'content'; v.innerHTML = '<div class="empty card"><b>No study centre selected</b>Register a centre first. The design studio works on one centre at a time.<div style="margin-top:12px"><a class="btn p" href="#centres">Go to study centres</a></div></div>'; return; }
  const st = stLoad(), dz = st.dz, lat = APP.latestDesign(c.id);
  const locked = lat && lat.status === 'Approved' && st.baseId === lat.id && !st.cr;
  const inReview = lat && /review pending|Revised|Special/i.test(lat.status) && st.baseId === lat.id;
  st.ro = locked || (inReview && !APP.isHO());
  v.innerHTML = `<div class="studio">
    <div class="canvas" id="cv"><div class="stamp${locked ? ' ok' : ''}" id="stamp">${locked ? `APPROVED DESIGN v${lat.version} · LOCKED` : 'SYSTEM-GENERATED PROPOSED DESIGN · PENDING MOTION HO APPROVAL'}</div>
      <div class="tools"><button class="btn sm" id="un" title="Undo">↶ Undo</button><button class="btn sm" id="re" title="Redo">↷ Redo</button><button class="btn sm" id="pil">+ Pillar</button><button class="btn sm" id="ent">Set entrance</button><button class="btn sm r" id="del">Delete</button><label class="btn sm" id="dxfl" title="Read room outlines from an AutoCAD DXF file">⤓ Import DXF plan<input type="file" id="dxf" accept=".dxf" hidden></label></div>
      <svg id="svg" aria-label="Floor plan editor"></svg><div class="hint">Drag rooms to move · drag corners to resize · snaps to 6″ · arrows nudge · Delete removes</div></div>
    <div class="panel r" id="sp"></div></div>`;
  const svg = $('#svg'); let drag = null, rafp = null;
  const pt = e => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const m = svg.getScreenCTM(); return m ? p.matrixTransform(m.inverse()) : { x: 0, y: 0 }; };
  const push = () => { st.hist.push(JSON.stringify(dz)); if (st.hist.length > 60) st.hist.shift(); st.fut = []; st.dirty = true; };
  const ev = () => RULES.evaluate({ ...dz, tier: dz.tier, area: dz.area });
  function draw() {
    const W = dz.W, Dd = dz.D, k = Math.max(W, Dd) / 60, sel = st.sel, res = ev(), bad = new Set(res.items.filter(i => /noncompliant|missing|below/.test(i.status)).map(i => i.ref).filter(Boolean)), warn = new Set(res.items.filter(i => /manual|unconfirmed|special/.test(i.status)).map(i => i.ref).filter(Boolean));
    svg.setAttribute('viewBox', `${-6 * k} ${-8 * k} ${W + 12 * k} ${Dd + 14 * k}`);
    svg.innerHTML = `<defs><pattern id="g1" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="rgba(120,120,128,.12)" stroke-width=".04"/></pattern><pattern id="g5" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="url(#g1)"/><path d="M5 0H0V5" fill="none" stroke="rgba(120,120,128,.28)" stroke-width=".06"/></pattern></defs>
      <rect x="0" y="0" width="${W}" height="${Dd}" fill="var(--card)" stroke="#1C1C1E" stroke-width="${.35 * k}"/><rect x="0" y="0" width="${W}" height="${Dd}" fill="url(#g5)"/>
      <text x="${W / 2}" y="${-2.2 * k}" font-size="${1.5 * k}" text-anchor="middle" fill="var(--muted)">${ft(W)}</text><text x="${-2.4 * k}" y="${Dd / 2}" font-size="${1.5 * k}" text-anchor="middle" fill="var(--muted)" transform="rotate(-90 ${-2.4 * k} ${Dd / 2})">${ft(Dd)}</text>
      ${dz.rooms.map(r => { const s = sel && sel.id === r.id, fs = Math.min(1.4 * k, r.w / 7, r.d / 3.2); return `<g data-rid="${esc(r.id)}" style="cursor:${st.ro ? 'pointer' : 'move'}"><rect x="${r.x}" y="${r.z}" width="${r.w}" height="${r.d}" fill="${TC[r.t] || '#eee'}" stroke="${bad.has(r.id) ? '#FF3B30' : warn.has(r.id) ? '#FF9500' : s ? '#1F3A7A' : '#8e8a80'}" stroke-width="${(s || bad.has(r.id) ? .3 : .12) * k}"/>
        <text x="${r.x + r.w / 2}" y="${r.z + r.d / 2 - fs * .35}" font-size="${fs}" font-weight="600" text-anchor="middle" fill="#1C1C1E" pointer-events="none">${esc(r.name || D.ROOM_TYPES[r.t])}</text>
        <text x="${r.x + r.w / 2}" y="${r.z + r.d / 2 + fs * .95}" font-size="${fs * .8}" text-anchor="middle" fill="#636366" pointer-events="none">${ft(r.w)} × ${ft(r.d)}${r.t === 'cls' ? ' · ≈' + RULES.plan(r.w, r.d).cap : ''}</text>
        ${s && !st.ro ? [[r.x, r.z, 'nw'], [r.x + r.w, r.z, 'ne'], [r.x, r.z + r.d, 'sw'], [r.x + r.w, r.z + r.d, 'se']].map(([x, y, h]) => `<rect data-h="${h}" x="${x - .7 * k}" y="${y - .7 * k}" width="${1.4 * k}" height="${1.4 * k}" rx="${.3 * k}" fill="#fff" stroke="#1F3A7A" stroke-width="${.2 * k}" style="cursor:${h === 'nw' || h === 'se' ? 'nwse' : 'nesw'}-resize"/>`).join('') : ''}</g>`; }).join('')}
      ${dz.pillars.map((p, i) => `<rect data-pil="${i}" x="${p.x - .75}" y="${p.z - .75}" width="1.5" height="1.5" fill="${sel && sel.pil === i ? '#1F3A7A' : '#48484A'}" style="cursor:move"/>`).join('')}
      ${dz.entrance ? `<g data-ent="1" style="cursor:move"><circle cx="${dz.entrance.x}" cy="${dz.entrance.z}" r="${1.3 * k}" fill="#1F3A7A"/><text x="${dz.entrance.x}" y="${dz.entrance.z - 1.8 * k}" font-size="${1.2 * k}" text-anchor="middle" fill="#1F3A7A" font-weight="700">Entrance</text></g>` : ''}`;
  }
  function panel() {
    const res = ev(), r = st.sel && st.sel.id && dz.rooms.find(x => x.id === st.sel.id), ds = APP.designsOf(c.id);
    const order = ['noncompliant', 'missing', 'below', 'special', 'manual', 'unconfirmed', 'variation', 'above', 'compliant'];
    $('#sp').innerHTML = `
      <div class="row"><div><b style="font-size:17px">${esc(c.name)}</b><div class="mut sm">${lat ? `v${lat.version} · ` : ''}${lat ? APP.statusCap(lat.status) : cap('grey', 'No design yet')}${st.dirty ? ' ' + cap('warn', 'Unsaved') : ''}</div></div></div>
      ${locked ? `<div class="banner" style="margin-top:10px">Approved and locked. Any change needs a formal change request.</div>` : inReview && !APP.isHO() ? '<div class="banner" style="margin-top:10px">With Motion HO for review. You can edit again if HO asks for corrections.</div>' : ''}
      <div class="sec">Building</div>
      <div class="grid g2"><label class="f">Width (ft)<input id="bw" type="number" step="0.5" value="${dz.W}" ${st.ro ? 'disabled' : ''}></label><label class="f">Depth (ft)<input id="bd" type="number" step="0.5" value="${dz.D}" ${st.ro ? 'disabled' : ''}></label><label class="f">Tier<select id="bt" ${st.ro ? 'disabled' : ''}>${['Tier 1', 'Tier 2', 'Tier 3'].map(t => `<option${dz.tier === t ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label class="f">Area (sq ft)<input id="ba" type="number" value="${dz.area || ''}" placeholder="${Math.round(dz.W * dz.D)}" ${st.ro ? 'disabled' : ''}></label></div>
      ${!st.ro ? `<div class="row" style="margin-top:10px"><button class="btn p" id="gen">${IC.cube} Generate proposed design</button></div>
      <div class="sec">Add room</div><div class="palette" id="pal">${Object.entries(D.ROOM_TYPES).map(([t, n]) => `<button data-t="${t}"><i style="background:${TC[t]}"></i>${esc(n)}</button>`).join('')}</div>` : ''}
      ${r ? `<div class="sec">Selected · ${esc(D.ROOM_TYPES[r.t])}</div><div class="grid g2"><label class="f">Name<input data-rk="name" value="${esc(r.name || '')}" ${st.ro ? 'disabled' : ''}></label><label class="f">Type<select data-rk="t" ${st.ro ? 'disabled' : ''}>${Object.entries(D.ROOM_TYPES).map(([t, n]) => `<option value="${t}"${r.t === t ? ' selected' : ''}>${n}</option>`).join('')}</select></label>${['x', 'z', 'w', 'd'].map(k => `<label class="f">${{ x: 'Left (ft)', z: 'Top (ft)', w: 'Width (ft)', d: 'Depth (ft)' }[k]}<input data-rk="${k}" type="number" step="0.5" value="${r[k]}" ${st.ro ? 'disabled' : ''}></label>`).join('')}${['wcg', 'wcb', 'lab'].includes(r.t) ? `<label class="f">${r.t === 'lab' ? 'Computers' : 'Toilets / urinals'}<input data-rk="n" type="number" value="${r.n || 0}" ${st.ro ? 'disabled' : ''}></label>` : ''}</div>
        <div class="row" style="margin-top:8px"><button class="btn sm" data-comp="${D.ROOM_COMP[r.t]}">View standard</button></div>
        ${r.t === 'cls' ? (() => { const p = RULES.plan(r.w, r.d); return `<div class="kv" style="margin-top:8px"><b>Rows</b><span>${p.rows} · ${p.n28}×28″ ${p.n30}×30″ ${p.n32}×32″</span><span></span><b>Benches</b><span>${p.cols.join(' + ') || '—'}″</span>${p.extra ? scap('pend') : '<span></span>'}<b>Aisle</b><span>${p.cols.length ? ft(p.ai) : '—'}</span><span></span><b>Students</b><span>≈ ${p.cap}</span>${scap('pend')}<b>Doors</b><span>${p.doors.n} × ${p.doors.w} ft</span>${p.doors.pend ? scap('pend') : '<span></span>'}</div>`; })() : ''}` : '<p class="mut sm" style="margin-top:14px">Select a room on the plan to edit it.</p>'}
      <div class="sec">Compliance · ${APP.overallCap(res.overall)}</div>
      <div class="list" id="cmp">${res.items.slice().sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)).map(i => `<div class="li${i.ref ? ' click' : ''}" data-ref="${esc(i.ref || '')}">${cap(RULES.STATUS[i.status][1], RULES.STATUS[i.status][0])}<div><b style="font-weight:600">${esc(i.title)}</b><p>${esc(i.detail)}</p></div><span></span></div>`).join('')}</div>
      <p class="mut sm">Automatic checks never replace formal Motion HO approval.</p>
      <div class="sec">3D preview</div><div class="r3d vw" id="r3"><div class="tools"><button class="btn sm" id="r3b">Refresh 3D</button></div></div>
      <div class="sec">Versions</div><div class="list">${ds.map(d => `<div class="li">${APP.statusCap(d.status)}<div><b>v${d.version} · ${esc(d.source || '')}</b><p>${dtime(d.updatedAt)}</p></div><span></span></div>`).join('') || '<p class="mut sm">Not saved yet</p>'}</div>
      ${lat && lat.comments && lat.comments.length ? `<div class="sec">HO comments</div><div class="list">${lat.comments.map(m => `<div class="li">${cap(m.role === 'centre' ? 'doc' : 'tint', m.role === 'centre' ? 'Centre' : 'HO')}<div><b style="font-weight:500">${esc(m.text)}</b><p>${dtime(m.at)}</p></div><span></span></div>`).join('')}</div>` : ''}
      <div class="row" style="margin:16px 0 30px">${locked ? '<button class="btn" id="cr">Raise change request</button>' : st.ro ? '' : `<button class="btn" id="sv">Save version</button>${APP.isHO() && inReview ? '<button class="btn p" id="hos">Save HO edits</button>' : '<button class="btn p" id="sub">Submit to Motion HO</button>'}`}<button class="btn q" id="pk">${IC.dl} Room schedule</button></div>`;
    bindPanel(res);
  }
  let t3 = null; const r3d = () => { const h = $('#r3'); if (!h || !dz.rooms.length) return; const V = APP.viewer('st', h); SCENE.buildCentre(V, dz, { walls: 'cut', col: true, logo: false }); V.setMode('orbit'); };
  const later3d = () => { clearTimeout(t3); t3 = setTimeout(r3d, 700); };
  function bindPanel(res) {
    const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
    ['#bw', '#bd', '#ba'].forEach(s => { const e = $(s); if (e) e.onchange = () => { push(); dz.W = Math.max(10, +$('#bw').value || dz.W); dz.D = Math.max(10, +$('#bd').value || dz.D); dz.area = +$('#ba').value || null; all(); }; });
    const bt = $('#bt'); if (bt) bt.onchange = () => { push(); dz.tier = bt.value; all(); };
    on('#gen', () => genCompare());
    const pal = $('#pal'); if (pal) pal.onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; push(); const [w, d] = DEF[b.dataset.t]; const n = dz.rooms.filter(r => r.t === b.dataset.t).length + 1;
      const r = { id: uid('r'), t: b.dataset.t, name: D.ROOM_TYPES[b.dataset.t] + (n > 1 ? ' ' + n : ''), x: snap(Math.max(0, dz.W / 2 - w / 2)), z: snap(Math.max(0, dz.D / 2 - d / 2)), w: Math.min(w, dz.W), d: Math.min(d, dz.D), n: { wcg: 5, wcb: 4, lab: 25 }[b.dataset.t] }; dz.rooms.push(r); st.sel = { id: r.id }; all(); };
    $$('[data-rk]').forEach(i => i.onchange = () => { const r = dz.rooms.find(x => x.id === st.sel.id); if (!r) return; push(); const k = i.dataset.rk; r[k] = ['x', 'z', 'w', 'd', 'n'].includes(k) ? Math.max(k === 'w' || k === 'd' ? 1 : 0, snap(+i.value || 0)) : i.value; all(); });
    $('#cmp').onclick = e => { const l = e.target.closest('[data-ref]'); if (l && l.dataset.ref) { st.sel = { id: l.dataset.ref }; all(); } };
    on('#r3b', r3d);
    on('#sv', () => saveDesign(false)); on('#sub', () => saveDesign(true)); on('#hos', () => saveDesign(false, true));
    on('#cr', () => { st.cr = true; st.baseId = null; st.dirty = true; UI.toast('Change request started: edit and submit a new version'); APP.render(); });
    on('#pk', () => { const rows = [['Room', 'Type', 'Width ft', 'Depth ft', 'Area sq ft', 'Benches per row', 'Rows', 'Students (est.)']].concat(dz.rooms.map(r => { const p = r.t === 'cls' ? RULES.plan(r.w, r.d) : null; return [r.name || '', D.ROOM_TYPES[r.t], r.w, r.d, Math.round(r.w * r.d), p ? p.cols.join('+') : '', p ? p.rows : '', p ? p.cap : '']; }));
      UI.download(`${c.name.replace(/[^\w ]+/g, '')} room schedule.csv`, rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n')); });
    later3d();
  }
  function all() { draw(); panel(); }
  function genCompare() {
    const A = RULES.generate(dz.W, dz.D, dz.tier, 'A'), B = RULES.generate(dz.W, dz.D, dz.tier, 'B');
    const m = g => { if (!g.ok) return null; const e = RULES.evaluate({ ...dz, rooms: g.rooms, entrance: g.entrance }); return { e, cls: g.rooms.filter(r => r.t === 'cls').length }; };
    const ma = m(A), mb = m(B);
    if (!ma) { UI.drawer('Cannot generate', '', `<div class="banner warn">${esc(A.notes[0])}</div>`); return; }
    UI.drawer('Proposed layouts', 'Constraint-based: classrooms in one band, mandatory rooms in the other, 5 ft corridor, reception at the entrance', [[A, ma, 'A', 'Classrooms at the front'], [B, mb, 'B', 'Offices at the front']].map(([g, x, k, t]) => `<div class="card" style="margin-bottom:12px"><div class="row"><b>Option ${k} · ${t}</b><span class="sp"></span>${APP.overallCap(x.e.overall)}</div>${APP.miniPlan({ W: dz.W, D: dz.D, rooms: g.rooms, entrance: g.entrance }, 200)}<div class="kv" style="margin-top:8px"><b>Classrooms</b><span>${x.cls}</span><span></span><b>Seats (est.)</b><span>≈ ${x.e.cap}</span><span></span><b>Issues</b><span>${x.e.counts.noncompliant + x.e.counts.missing + x.e.counts.below} blocking · ${x.e.counts.manual + x.e.counts.unconfirmed} to verify</span><span></span></div>${g.notes.map(n => `<div class="banner warn" style="margin-top:8px">${esc(n)}</div>`).join('')}<div class="row" style="margin-top:10px"><button class="btn p" data-use="${k}">Use option ${k}</button></div></div>`).join(''), b => {
      b.querySelectorAll('[data-use]').forEach(x => x.onclick = () => { const g = x.dataset.use === 'A' ? A : B; push(); dz.rooms = g.rooms; dz.entrance = g.entrance; st.source = 'System-generated'; st.sel = null; UI.close(); all(); UI.toast('Proposed design applied. Review, edit, then save'); }); });
  }
  async function saveDesign(submit, hoEdit) {
    const res = ev(), ds = APP.designsOf(c.id), lat2 = ds[0];
    const reuse = lat2 && ['Draft', 'Design generated'].includes(lat2.status) && !hoEdit && !st.cr;
    const keepSame = hoEdit && lat2;
    const ver = reuse || keepSame ? lat2.version : (lat2 ? lat2.version + 1 : 1), id = reuse || keepSame ? lat2.id : c.id + '-v' + ver;
    const status = hoEdit ? lat2.status : submit ? (lat2 && lat2.status === 'Correction required' || st.cr ? 'Revised design submitted' : 'HO review pending') : (st.source === 'System-generated' ? 'Design generated' : 'Draft');
    const comments = [...((reuse || keepSame) && lat2.comments || []), ...(hoEdit ? [{ at: Date.now(), role: 'ho', text: 'HO adjusted the layout in the design studio' }] : [])];
    await UI.guard(async () => {
      await S.put('designs', id, { centreId: c.id, version: ver, status, source: hoEdit ? 'HO edit' : st.source || 'Manual', W: dz.W, D: dz.D, tier: dz.tier, area: dz.area, rooms: dz.rooms, pillars: dz.pillars, entrance: dz.entrance, overall: res.overall, cap: res.cap, comments, submittedAt: submit ? Date.now() : (reuse || keepSame ? lat2.submittedAt || null : null), createdAt: (reuse || keepSame) ? lat2.createdAt : Date.now() });
      S.log(submit ? `Design v${ver} submitted to Motion HO` : hoEdit ? `HO edited design v${ver}` : `Design v${ver} saved`, c.id, role());
      st.baseId = id; st.dirty = false; st.cr = false; st.stale = true; }, submit ? 'Submitted to Motion HO for review' : 'Version saved');
    APP.render();
  }
  // pointer editing
  svg.addEventListener('pointerdown', e => { const p = pt(e), h = e.target.closest('[data-h]'), g = e.target.closest('[data-rid]'), pl = e.target.closest('[data-pil]'), en = e.target.closest('[data-ent]');
    if (st.tool === 'pillar' && !st.ro) { push(); dz.pillars.push({ x: snap(p.x), z: snap(p.y) }); st.tool = null; $('#pil').setAttribute('aria-pressed', false); all(); return; }
    if (st.tool === 'ent' && !st.ro) { push(); dz.entrance = { x: snap(p.x), z: snap(p.y) }; st.tool = null; $('#ent').setAttribute('aria-pressed', false); all(); return; }
    if (h && st.sel && !st.ro) { const r = dz.rooms.find(x => x.id === st.sel.id); drag = { k: 'resize', h: h.dataset.h, r, o: { ...r }, p }; }
    else if (g) { st.sel = { id: g.dataset.rid }; const r = dz.rooms.find(x => x.id === st.sel.id); drag = st.ro ? null : { k: 'move', r, o: { ...r }, p }; all(); }
    else if (pl) { st.sel = { pil: +pl.dataset.pil }; drag = st.ro ? null : { k: 'pil', i: +pl.dataset.pil, o: { ...dz.pillars[+pl.dataset.pil] }, p }; draw(); }
    else if (en) { drag = st.ro ? null : { k: 'ent', o: { ...dz.entrance }, p }; }
    else { st.sel = null; all(); }
    if (drag) { drag.snapshot = JSON.stringify(dz); svg.setPointerCapture(e.pointerId); } });
  svg.addEventListener('pointermove', e => { if (!drag) return; const p = pt(e), dx = p.x - drag.p.x, dy = p.y - drag.p.y; drag.moved = drag.moved || Math.hypot(dx, dy) > .3; const o = drag.o, r = drag.r;
    if (drag.k === 'move') { r.x = snap(Math.max(0, Math.min(dz.W - r.w, o.x + dx))); r.z = snap(Math.max(0, Math.min(dz.D - r.d, o.z + dy))); }
    if (drag.k === 'resize') { const h = drag.h; if (h.includes('e')) r.w = Math.max(2, snap(o.w + dx)); if (h.includes('s')) r.d = Math.max(2, snap(o.d + dy)); if (h.includes('w')) { const nx = snap(Math.min(o.x + o.w - 2, o.x + dx)); r.w = o.w + (o.x - nx); r.x = nx; } if (h.includes('n')) { const nz = snap(Math.min(o.z + o.d - 2, o.z + dy)); r.d = o.d + (o.z - nz); r.z = nz; } }
    if (drag.k === 'pil') { dz.pillars[drag.i] = { x: snap(o.x + dx), z: snap(o.z + dy) }; }
    if (drag.k === 'ent') { dz.entrance = { x: snap(o.x + dx), z: snap(o.z + dy) }; }
    if (!rafp) rafp = requestAnimationFrame(() => { rafp = null; draw(); }); });
  const end = () => { if (drag && drag.moved) { st.hist.push(drag.snapshot); st.fut = []; st.dirty = true; panel(); } drag = null; };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  const undo = () => { if (!st.hist.length) return; st.fut.push(JSON.stringify(dz)); const p = JSON.parse(st.hist.pop()); Object.assign(dz, p); all(); };
  const redo = () => { if (!st.fut.length) return; st.hist.push(JSON.stringify(dz)); Object.assign(dz, JSON.parse(st.fut.pop())); all(); };
  const delSel = () => { if (st.ro || !st.sel) return; push(); if (st.sel.id) dz.rooms = dz.rooms.filter(r => r.id !== st.sel.id); else if (st.sel.pil !== undefined) dz.pillars.splice(st.sel.pil, 1); st.sel = null; all(); };
  $('#un').onclick = undo; $('#re').onclick = redo; $('#del').onclick = delSel;
  $('#dxf').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f || st.ro) return;
    try { const r = await PORTAL.readDXF(f); push(); dz.W = r.W; dz.D = r.D; dz.rooms = r.rooms; dz.entrance = null; st.source = 'DXF import'; st.sel = null; all();
      UI.drawer('Floor plan imported', esc(f.name), `<div class="kv"><b>Building</b><span>${ft(r.W)} × ${ft(r.D)}</span><span></span><b>Rooms found</b><span>${r.count}</span><span></span><b>Units</b><span>${r.units === 'from file' ? 'Read from the file' : 'Guessed from the drawing size: check the building size'}</span><span></span></div><div class="banner warn" style="margin-top:12px">Automatic reading is a starting point. Check every room's type and size, mark the entrance and pillars, then save. Room names are taken from text inside each outline.</div>`);
      S.upload(f, c.id).then(u => S.put('centres', c.id, { ...S.get('centres', c.id), uploads: [...(S.get('centres', c.id).uploads || []), { ...u, kind: 'plan' }] })).catch(() => {});
    } catch (err) { UI.toast(err.message || 'Could not read this DXF'); } };
  if (st.ro) $('#dxfl').hidden = true;
  $('#pil').onclick = e => { st.tool = st.tool === 'pillar' ? null : 'pillar'; e.currentTarget.setAttribute('aria-pressed', st.tool === 'pillar'); UI.toast('Click on the plan to place a pillar'); };
  $('#ent').onclick = e => { st.tool = st.tool === 'ent' ? null : 'ent'; e.currentTarget.setAttribute('aria-pressed', st.tool === 'ent'); UI.toast('Click on the plan where the main entrance is'); };
  if (st.ro) ['#un', '#re', '#pil', '#ent', '#del'].forEach(s => $(s).disabled = true);
  const key = e => { if (APP.route !== 'studio' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); delSel(); return; }
    const r = st.sel && st.sel.id && dz.rooms.find(x => x.id === st.sel.id); if (!r || st.ro) return;
    const m = { ArrowLeft: [-.5, 0], ArrowRight: [.5, 0], ArrowUp: [0, -.5], ArrowDown: [0, .5] }[e.key]; if (m) { e.preventDefault(); push(); r.x = Math.max(0, r.x + m[0]); r.z = Math.max(0, r.z + m[1]); all(); } };
  if (APP._stKey) removeEventListener('keydown', APP._stKey); APP._stKey = key; addEventListener('keydown', key);
  st.stale = false; all();
  APP.leave = () => { if (APP.st && !APP.st.dirty) APP.st.stale = true; };
};

/* ================= Approvals ================= */
APP.views.approvals = v => {
  const ho = APP.isHO(), c = APP.curCentre();
  const all = S.list('designs').filter(d => ho || (c && d.centreId === c.id)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const pend = all.filter(d => /review pending|Revised|Special/i.test(d.status));
  const row = d => { const cc = S.get('centres', d.centreId); return `<tr class="click" data-d="${esc(d.id)}"><td><b>${esc(cc ? cc.name : '—')}</b><div class="mut sm">v${d.version} · ${esc(d.source || '')}</div></td><td>${APP.statusCap(d.status)}</td><td>${APP.overallCap(d.overall)}</td><td>${(d.rooms || []).filter(r => r.t === 'cls').length} · ≈${d.cap || 0}</td><td>${dtime(d.submittedAt || d.updatedAt)}</td></tr>`; };
  const head = '<thead><tr><th>Centre / version</th><th>Status</th><th>Auto-check</th><th>Classrooms · seats</th><th>Submitted</th></tr></thead>';
  v.innerHTML = `${ho ? `<div class="sec" style="margin-top:0">Review queue · ${pend.length}</div><div class="card scroll">${pend.length ? `<table class="tbl">${head}<tbody>${pend.map(row).join('')}</tbody></table>` : '<div class="empty"><b>Queue is empty</b>Designs submitted by study centres appear here</div>'}</div>` : ''}
    <div class="sec"${ho ? '' : ' style="margin-top:0"'}>${ho ? 'All designs' : 'Your designs'}</div><div class="card scroll">${all.length ? `<table class="tbl">${head}<tbody>${all.map(row).join('')}</tbody></table>` : '<div class="empty"><b>No designs yet</b>Designs are created in the design studio</div>'}</div>`;
  v.querySelectorAll('[data-d]').forEach(r => r.onclick = () => review(r.dataset.d));
};
function review(id) {
  const d = S.get('designs', id), c = S.get('centres', d.centreId), res = RULES.evaluate(d), ho = APP.isHO(), canAct = ho && /review pending|Revised|Special/i.test(d.status);
  UI.drawer(`${c ? c.name : ''} · design v${d.version}`, APP.statusCap(d.status) + ' ' + APP.overallCap(res.overall), `
    ${APP.miniPlan(d, 260)}
    <div class="row" style="margin-top:10px"><button class="btn" id="ostu">Open in design studio</button></div>
    <div class="sec">Automatic checks</div><div class="list">${res.items.filter(i => i.status !== 'compliant').map(i => `<div class="li">${cap(RULES.STATUS[i.status][1], RULES.STATUS[i.status][0])}<div><b style="font-weight:600">${esc(i.title)}</b><p>${esc(i.detail)}</p></div><span></span></div>`).join('') || '<p class="mut sm">All automatic checks pass</p>'}</div>
    <div class="sec">Comments</div><div class="list">${(d.comments || []).map(m => `<div class="li">${cap(m.role === 'centre' ? 'doc' : 'tint', m.role === 'centre' ? 'Centre' : 'HO')}<div><b style="font-weight:500">${esc(m.text)}</b><p>${dtime(m.at)}</p></div><span></span></div>`).join('') || '<p class="mut sm">No comments</p>'}</div>
    <label class="f" style="margin-top:10px">Add comment<textarea id="cm" placeholder="${canAct ? 'Required for corrections, special approval or rejection' : 'Write a comment'}"></textarea></label>
    <div class="row" style="margin-top:10px">${canAct ? `<button class="btn g" id="ap">Approve design</button>${d.status === 'Special approval pending' ? '<button class="btn" id="gsp">Grant special approval</button>' : '<button class="btn" id="sp">Needs special approval</button>'}<button class="btn" id="cr">Request correction</button><button class="btn r" id="rj">Reject</button>` : ''}<button class="btn q" id="cmo">Post comment</button></div>
    ${canAct ? '<p class="mut sm">Approval locks this version and opens the development workspace. Later changes need a change request.</p>' : ''}`, b => {
    const cm = () => b.querySelector('#cm').value.trim();
    const set = async (status, msg, need) => { if (need && !cm()) { UI.toast('Add a comment first'); return; }
      await UI.guard(async () => {
        const com = [...(d.comments || []), ...(cm() ? [{ at: Date.now(), role: role(), text: cm() }] : [])];
        if (status === 'Approved') { for (const o of S.list('designs', x => x.centreId === d.centreId && x.status === 'Approved' && x.id !== d.id)) await S.put('designs', o.id, { ...o, status: 'Superseded' });
          if (!S.get('dev', d.centreId)) await S.put('dev', d.centreId, { centreId: d.centreId, designId: d.id, items: {} }); }
        await S.put('designs', d.id, { ...d, status, comments: com, locked: status === 'Approved', approvedAt: status === 'Approved' ? Date.now() : d.approvedAt || null, special: d.status === 'Special approval pending' && status === 'Approved' ? true : d.special || false });
        S.log(msg, d.centreId, role()); if (APP.st) APP.st.stale = true; UI.close(); },
        status === 'Approved' ? 'Approved. The study centre may now start development per the approved design and specifications.' : 'Saved'); };
    const on = (s, f) => { const e = b.querySelector(s); if (e) e.onclick = f; };
    on('#ap', () => set('Approved', `Design v${d.version} approved: development authorised`));
    on('#gsp', () => set('Approved', `Special approval granted; design v${d.version} approved`));
    on('#sp', () => set('Special approval pending', `Design v${d.version} sent for special approval`, 1));
    on('#cr', () => set('Correction required', `Correction requested on design v${d.version}`, 1));
    on('#rj', () => set('Rejected', `Design v${d.version} rejected`, 1));
    on('#cmo', () => { if (!cm()) return; UI.guard(async () => { await S.put('designs', d.id, { ...d, comments: [...(d.comments || []), { at: Date.now(), role: role(), text: cm() }] }); UI.close(); }, 'Comment posted'); });
    on('#ostu', () => { APP.setCentre(d.centreId); APP.st = null; UI.close(); location.hash = '#studio'; });
  });
}

/* ================= Development ================= */
APP.views.development = v => {
  const c = APP.curCentre(); if (!c) { v.innerHTML = '<div class="empty card"><b>No study centre selected</b></div>'; return; }
  const ap = APP.approvedDesign(c.id);
  if (!ap) { v.innerHTML = `<div class="empty card"><b>Development opens after approval</b>${esc(c.name)} has no approved design yet. Development must not start before Motion HO approves the design.<div style="margin-top:12px"><a class="btn p" href="#studio">Open design studio</a></div></div>`; return; }
  const dv = S.get('dev', c.id) || { centreId: c.id, items: {} }, sel = APP.devStage || D.DEV_STAGES[0][0], stg = D.DEV_STAGES.find(s => s[0] === sel), p = APP.devProgress(c.id), ho = APP.isHO();
  const stProg = s => { const n = s[3].length; let d = 0; s[3].forEach((_, i) => { const x = dv.items[s[0] + ':' + i]; if (x && /Approved|Not applicable/.test(x.verdict || '')) d++; }); return [d, n]; };
  const vcls = vd => /Approved|Not applicable/.test(vd) ? 'ok' : /Rejected|Correction|Insufficient/.test(vd) ? 'fail' : vd ? 'warn' : 'grey';
  v.innerHTML = `<div class="card"><div class="row"><div><h3 style="font-size:20px">${esc(c.name)} · development</h3><div class="mut sm">Approved design v${ap.version} · ${date(ap.approvedAt)}</div></div><span class="sp"></span><b style="font-size:22px">${Math.round(p.done / p.total * 100)}%</b></div><div class="bar" style="margin-top:10px"><i style="width:${p.done / p.total * 100}%"></i></div><div class="mut sm" style="margin-top:6px">${p.done} of ${p.total} items verified by HO · ${p.sub} awaiting verification</div></div>
  <div class="grid" style="grid-template-columns:minmax(0,300px) minmax(0,1fr);margin-top:14px" id="dvg">
    <div class="list">${D.DEV_STAGES.map(s => { const [d, n] = stProg(s); return `<button class="li click" data-st="${s[0]}" style="border:none;text-align:left;${s[0] === sel ? 'box-shadow:0 0 0 2px var(--tint)' : ''}">${cap(d === n ? 'ok' : d ? 'warn' : 'grey', d + '/' + n)}<div><b>${esc(s[1])}</b><div class="bar" style="margin-top:6px"><i style="width:${d / n * 100}%"></i></div></div><span></span></button>`; }).join('')}</div>
    <div><div class="card"><h3>${esc(stg[1])}</h3><p class="mut sm">Applicable components: ${stg[2].map(k => { const cc = D.COMPONENTS.find(x => x.id === k); return cc ? `<button class="btn sm q" data-comp="${k}">${esc(cc.name)}</button>` : ''; }).join(' ') || 'general works'}</p>
      <div class="list">${stg[3].map((t, i) => { const key = stg[0] + ':' + i, x = dv.items[key] || {}; return `<div class="li" style="grid-template-columns:minmax(0,1fr)"><div class="row"><b>${esc(t)}</b><span class="sp"></span>${x.verdict ? cap(vcls(x.verdict), x.verdict) : x.state === 'Submitted' ? cap('doc', 'Awaiting verification') : cap('grey', (x.evidence || []).length ? 'In progress' : 'Not started')}</div>
        <div class="thumbs">${(x.evidence || []).map(e => `<a href="${esc(e.url)}" target="_blank" rel="noopener" title="${esc(e.name)}">${/^image/.test(e.type) ? `<img src="${esc(e.url)}" alt="">` : esc(e.name)}</a>`).join('')}</div>
        ${x.verdict && x.verdict !== 'Approved' && (x.reason || x.action) ? `<div class="banner warn">${esc([x.reason && 'Reason: ' + x.reason, x.expected && 'Expected: ' + x.expected, x.action && 'Action: ' + x.action, x.target && 'By: ' + x.target].filter(Boolean).join(' · '))}</div>` : ''}
        <div class="row"><label class="btn sm">${IC.up} Add evidence<input type="file" data-ev="${key}" accept="image/*,video/*,.pdf" multiple hidden></label>${!ho && (x.evidence || []).length && x.state !== 'Submitted' && x.verdict !== 'Approved' ? `<button class="btn sm p" data-sub="${key}">Submit for verification</button>` : ''}
        ${ho ? `<span class="sp"></span><select data-vd="${key}" style="width:auto"><option value="">HO verdict…</option>${D.VERDICTS.map(o => `<option${x.verdict === o ? ' selected' : ''}>${o}</option>`).join('')}</select>` : ''}</div>
        ${ho ? `<div class="grid g2 vdx" data-vx="${key}" ${/Rejected|Correction|Insufficient|Special|physical/.test(x.verdict || '') ? '' : 'hidden'}><input data-f="reason" placeholder="Reason" value="${esc(x.reason || '')}"><input data-f="expected" placeholder="Expected standard" value="${esc(x.expected || '')}"><input data-f="action" placeholder="Required corrective action" value="${esc(x.action || '')}"><input data-f="target" type="date" value="${esc(x.target || '')}"></div>` : ''}
      </div>`; }).join('')}</div>
      ${ho ? '<div class="row" style="margin-top:10px"><button class="btn p" id="vsave">Save verdicts</button></div>' : ''}</div>
      <div class="card" style="margin-top:14px"><h3>Contractor packages</h3><p class="mut sm">Share exactly what each contractor needs from the approved design. Not execution-ready until validated by Motion HO.</p>
        <div class="row">${D.CONTRACTORS.map(k => `<button class="btn sm" data-pkg="${k[0]}">${IC.dl} ${esc(k[1])}</button>`).join('')}<button class="btn sm" id="bom">${IC.dl} Bench schedule (CSV)</button></div></div></div>
  </div>`;
  if (innerWidth < 900) $('#dvg').style.gridTemplateColumns = 'minmax(0,1fr)';
  v.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { APP.devStage = b.dataset.st; APP.render(); });
  const save = async (mut, ok) => UI.guard(async () => { const cur = JSON.parse(JSON.stringify(S.get('dev', c.id) || { centreId: c.id, designId: ap.id, items: {} })); mut(cur); await S.put('dev', c.id, cur); }, ok);
  v.querySelectorAll('[data-ev]').forEach(inp => inp.onchange = async () => { const key = inp.dataset.ev, files = [...inp.files]; const ups = [];
    for (const f of files) { try { ups.push(await S.upload(f, c.id)); } catch (e) { UI.toast(e && e.message ? e.message : 'Upload failed'); } }
    if (ups.length) { await save(cur => { const x = cur.items[key] = cur.items[key] || {}; x.evidence = [...(x.evidence || []), ...ups]; if (x.verdict && x.verdict !== 'Approved') { x.verdict = ''; x.state = 'In progress'; } }, `${ups.length} file(s) added`); S.log(`Evidence added: ${key}`, c.id, role()); } });
  v.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => save(cur => { cur.items[b.dataset.sub].state = 'Submitted'; cur.items[b.dataset.sub].submittedAt = Date.now(); }, 'Submitted for HO verification').then(() => S.log(`Submitted for verification: ${b.dataset.sub}`, c.id, 'centre')));
  v.querySelectorAll('[data-vd]').forEach(s => s.onchange = () => { const x = v.querySelector(`[data-vx="${s.dataset.vd}"]`); if (x) x.hidden = !/Rejected|Correction|Insufficient|Special|physical/.test(s.value); });
  const vs = $('#vsave'); if (vs) vs.onclick = () => save(cur => { v.querySelectorAll('[data-vd]').forEach(s => { if (!s.value) return; const k = s.dataset.vd, x = cur.items[k] = cur.items[k] || {}; const box = v.querySelector(`[data-vx="${k}"]`); x.verdict = s.value; x.state = 'Reviewed'; x.reviewedAt = Date.now();
    if (box) box.querySelectorAll('[data-f]').forEach(i => { x[i.dataset.f] = i.value.trim(); }); }); }, 'Verdicts saved').then(() => S.log('HO verdicts saved', c.id, 'ho'));
  v.querySelectorAll('[data-pkg]').forEach(b => b.onclick = () => contractorPkg(c, ap, b.dataset.pkg));
  $('#bom').onclick = () => { const agg = {}; (ap.rooms || []).filter(r => r.t === 'cls').forEach(r => { const p = RULES.plan(r.w, r.d); for (let i = 0; i < p.rows; i++) { const h = RULES.hAt(p, i); p.cols.forEach(w => { const k = w + '|' + h + '|' + (i === 0 ? 'full cover' : 'standard'); agg[k] = (agg[k] || 0) + 1; }); } });
    const rows = [['Bench width (in)', 'Desk height (in)', 'Seat height (in)', 'Front', 'Quantity']].concat(Object.entries(agg).map(([k, n]) => { const [w, h, f] = k.split('|'); return [w, h, h - 11, f, n]; }));
    UI.download(`${c.name.replace(/[^\w ]+/g, '')} bench schedule.csv`, rows.map(r => r.join(',')).join('\n')); };
};
function contractorPkg(c, ap, key) {
  const k = D.CONTRACTORS.find(x => x[0] === key), comps = k[2].map(id => D.COMPONENTS.find(x => x.id === id)).filter(Boolean);
  const rooms = (ap.rooms || []).map(r => `<tr><td>${esc(r.name || D.ROOM_TYPES[r.t])}</td><td>${esc(D.ROOM_TYPES[r.t])}</td><td>${ft(r.w)} × ${ft(r.d)}</td><td>${Math.round(r.w * r.d)}</td></tr>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(k[1])} package · ${esc(c.name)}</title><style>body{font:14px/1.5 -apple-system,Segoe UI,Arial;max-width:860px;margin:30px auto;padding:0 16px;color:#1c1c1e}h1{margin:0}h2{margin-top:28px;border-bottom:2px solid #1F3A7A;padding-bottom:4px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left}.t{color:#1F3A7A;font-weight:700}.w{background:#fff4ef;border-radius:8px;padding:10px 14px}</style></head><body>
  <div class="t">MOTION · CONTRACTOR TECHNICAL PACKAGE</div><h1>${esc(k[1])}</h1><p><b>${esc(c.name)}</b>, ${esc([c.city, c.state].filter(Boolean).join(', '))} · ${esc(ap.tier)} · Approved design v${ap.version} (${date(ap.approvedAt)})</p>
  <p class="w">Not execution-ready until validated by Motion HO. Items marked Pending are not final. Structural and safety-critical work must be reviewed by qualified professionals.</p>
  <h2>Room schedule</h2><table><tr><th>Room</th><th>Type</th><th>Size</th><th>Area (sq ft)</th></tr>${rooms}</table>
  ${comps.map(x => `<h2>${esc(x.name)}</h2><p>${esc(x.purpose || '')}</p><table>${(x.dims || []).map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(UI.ST[r[2]] || '')}</td></tr>`).join('')}</table>${x.material ? `<p><b>Material:</b> ${esc(x.material)}</p>` : ''}${x.colour ? `<p><b>Colour:</b> ${esc(x.colour)}</p>` : ''}${(x.rules || []).length ? `<p><b>Rules:</b> ${x.rules.map(esc).join('; ')}</p>` : ''}`).join('')}
  <p style="margin-top:30px;color:#888">Generated ${date(Date.now())} from Motion BluePrint.</p></body></html>`;
  UI.download(`${c.name.replace(/[^\w ]+/g, '')} - ${k[1].replace(/[^\w ]+/g, '')} package.html`, html);
}

/* ================= Certification ================= */
const qrSvg = text => { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { return ''; } };
const certCard = c => { const ct = c.cert, verify = `MOTION-BLUEPRINT|${ct.no}|${c.name}|${c.tier}|v${ct.designVersion}|${new Date(ct.issuedAt).toISOString().slice(0, 10)}`;
  return `<div class="cert"><div style="color:var(--tint);font-weight:800;letter-spacing:.06em">MOTION · 2X LEARNING EXPERIENCE</div><div class="mut sm">Infrastructure readiness certificate</div><h2>${esc(c.name)}</h2><div>${esc([c.city, c.state, c.country].filter(Boolean).join(', '))}${c.code ? ' · ' + esc(c.code) : ''} · ${esc(c.tier || '')}</div>
    <p style="max-width:520px;margin:14px auto">has completed infrastructure development according to Motion's approved design and standards, as verified by Motion HO.</p>
    <div class="kv" style="max-width:460px;margin:0 auto;text-align:left"><b>Certificate no.</b><span>${esc(ct.no)}</span><span></span><b>Approved design</b><span>v${ct.designVersion}</span><span></span><b>Issued</b><span>${date(ct.issuedAt)}</span><span></span><b>Status</b><span>${esc(ct.status)}</span><span></span><b>Next audit due</b><span>${date(ct.nextAudit)}</span><span></span>${ct.conditions ? `<b>Conditions</b><span>${esc(ct.conditions)}</span><span></span>` : ''}</div>
    <div class="qr">${qrSvg(verify)}</div><p class="mut sm" style="max-width:520px;margin:12px auto 0">Motion's internal infrastructure approval. It is not a substitute for statutory building, fire-safety or other legally required approvals.</p></div>`; };
APP.views.certificates = v => {
  const ho = APP.isHO(), l = S.list('centres').filter(c => c.type !== 'existing' && (ho || (APP.curCentre() && c.id === APP.curCentre().id)));
  const elig = c => { const ap = APP.approvedDesign(c.id), p = APP.devProgress(c.id), crit = S.list('actions', a => a.centreId === c.id && a.status !== 'Approved' && a.priority === 'Critical').length;
    return { ap, p, crit, ok: !!ap && p.done === p.total && !crit }; };
  const me = !ho && APP.curCentre();
  v.innerHTML = `${me && me.cert ? certCard(me) + `<div class="row" style="justify-content:center;margin-top:12px"><button class="btn p" data-dl="${esc(me.id)}">${IC.dl} Download certificate</button></div>` : ''}
  <div class="sec"${me && me.cert ? '' : ' style="margin-top:0"'}>Readiness</div><div class="card scroll">${l.length ? `<table class="tbl"><thead><tr><th>Centre</th><th>Approved design</th><th>Development verified</th><th>Critical actions</th><th>Status</th><th></th></tr></thead><tbody>${l.map(c => { const e = elig(c); return `<tr><td><b>${esc(c.name)}</b></td><td>${e.ap ? cap('ok', 'v' + e.ap.version) : cap('grey', 'Not yet')}</td><td>${e.p.done}/${e.p.total}</td><td>${e.crit ? cap('fail', e.crit + ' open') : cap('ok', 'None')}</td><td>${c.cert ? cap('ok', 'Certified · ' + c.cert.no) : e.ok ? cap('warn', 'Eligible') : cap('grey', 'Not eligible')}</td><td class="row">${c.cert ? `<button class="btn sm" data-view="${esc(c.id)}">View</button><button class="btn sm q" data-dl="${esc(c.id)}">${IC.dl}</button>` : ho && e.ok ? `<button class="btn sm p" data-iss="${esc(c.id)}">Issue certificate</button>` : ''}</td></tr>`; }).join('')}</tbody></table>` : '<div class="empty"><b>No upcoming centres yet</b></div>'}</div>
  <p class="mut sm">Eligibility: approved design, every development item verified (or not applicable) by HO, and no open critical corrective actions.</p>`;
  v.querySelectorAll('[data-iss]').forEach(b => b.onclick = () => { const c = S.get('centres', b.dataset.iss), ap = APP.approvedDesign(c.id);
    UI.drawer('Issue certificate', esc(c.name), `<label class="f">Conditions <small>optional</small><textarea id="cnd"></textarea></label><div class="row" style="margin-top:12px"><button class="btn g" id="iss">Issue certificate</button></div><p class="mut sm">The certificate records Motion's internal approval and schedules the first quarterly audit 90 days later.</p>`, b2 => {
      b2.querySelector('#iss').onclick = () => UI.guard(async () => { const n = S.list('centres', x => x.cert).length + 1, y = new Date().getFullYear();
        const cert = { no: `MBP-${y}-${String(n).padStart(4, '0')}`, issuedAt: Date.now(), designVersion: ap.version, tier: c.tier, status: 'Valid', conditions: b2.querySelector('#cnd').value.trim(), nextAudit: Date.now() + 90 * 864e5 };
        await S.put('centres', c.id, { ...c, cert }); S.log(`Certificate ${cert.no} issued`, c.id, 'ho'); UI.close(); }, 'Certificate issued'); }); });
  v.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { const c = S.get('centres', b.dataset.view); UI.drawer('Certificate', esc(c.name), certCard(c)); });
  v.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => { const c = S.get('centres', b.dataset.dl); const css = getComputedStyle(document.documentElement);
    UI.download(`${c.name.replace(/[^\w ]+/g, '')} certificate.html`, `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Certificate ${esc(c.cert.no)}</title><style>:root{--tint:#1F3A7A;--muted:#8A8A8E;--card2:#F7F7FA;--line:#ddd}body{font:15px/1.5 -apple-system,Segoe UI,Arial;margin:30px;color:#1c1c1e}.cert{max-width:760px;margin:auto;text-align:center;border:2px solid #1F3A7A;border-radius:18px;padding:34px}.kv{display:grid;grid-template-columns:auto 1fr auto;gap:6px 12px;background:#F7F7FA;border-radius:12px;padding:10px 12px}.kv b{font-weight:500;color:#8A8A8E}.qr{width:120px;height:120px;margin:12px auto}.qr svg{width:100%;height:100%}.mut{color:#8A8A8E}.sm{font-size:13px}h2{font-size:32px;margin:8px 0}</style></head><body>${certCard(c)}</body></html>`); });
};

/* ================= Audits & corrective actions ================= */
const quarter = t => { const d = new Date(t), q = Math.floor(d.getMonth() / 3) + 1; return { key: d.getFullYear() + '-Q' + q, end: new Date(d.getFullYear(), q * 3, 0, 23, 59).getTime() }; };
const seqFor = c => { const ap = APP.approvedDesign(c.id), types = new Set((ap ? ap.rooms : []).map(r => r.t)); const skip = { 'Solution Lab': 'lab', 'Boardroom': 'brd', 'Doubt counters': 'dbt', 'Self-study rooms': 'ssr', 'Faculty rooms': 'fac', 'Marketing room': 'mkt' };
  return D.AUDIT_SEQ.filter(s => !ap || !skip[s] || types.has(skip[s])); };
APP.views.audits = v => {
  const ho = APP.isHO(), c = APP.curCentre(), mine = x => ho || (c && x.centreId === c.id);
  const au = S.list('audits').filter(mine).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), ac = S.list('actions').filter(mine).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const q = quarter(Date.now()), eligible = S.list('centres', x => x.cert || x.compliance), dueNew = eligible.filter(x => !S.list('audits', a => a.centreId === x.id && a.quarter === q.key).length);
  const pc = { Critical: 'fail', High: 'fail', Medium: 'warn', Low: 'grey' };
  v.innerHTML = `${ho ? `<div class="card row"><div><h3>Quarter ${q.key}</h3><div class="mut sm">${eligible.length} operational centre(s) · ${dueNew.length} without an audit this quarter</div></div><span class="sp"></span><button class="btn p" id="gen" ${dueNew.length ? '' : 'disabled'}>Create ${dueNew.length || ''} due audit${dueNew.length === 1 ? '' : 's'}</button></div>` : ''}
  <div class="sec">Quarterly audits</div><div class="card scroll">${au.length ? `<table class="tbl"><thead><tr><th>Centre</th><th>Quarter</th><th>Due</th><th>Status</th><th>Result</th></tr></thead><tbody>${au.map(a => { const cc = S.get('centres', a.centreId), od = a.status !== 'Closed' && a.due < Date.now(); return `<tr class="click" data-a="${esc(a.id)}"><td><b>${esc(cc ? cc.name : '')}</b></td><td>${esc(a.quarter)}</td><td>${date(a.due)} ${od ? cap('fail', 'Overdue') : ''}</td><td>${cap({ Open: 'grey', Submitted: 'doc', 'Under review': 'warn', Closed: 'ok' }[a.status] || 'grey', a.status)}</td><td>${a.summary ? esc(a.summary) : '—'}</td></tr>`; }).join('')}</tbody></table>` : `<div class="empty"><b>No audits yet</b>${ho ? 'Audits are created for certified or baselined centres each quarter' : 'Your first audit is created after certification'}</div>`}</div>
  <div class="sec">Corrective actions</div><div class="card scroll">${ac.length ? `<table class="tbl"><thead><tr><th>Centre</th><th>Item</th><th>Source</th><th>Priority</th><th>Due</th><th>Status</th></tr></thead><tbody>${ac.map(a => { const cc = S.get('centres', a.centreId); return `<tr class="click" data-x="${esc(a.id)}"><td>${esc(cc ? cc.name : '')}</td><td><b>${esc(a.item)}</b><div class="mut sm">${esc(a.desc || '')}</div></td><td>${esc(a.source)}</td><td>${cap(pc[a.priority] || 'grey', a.priority)}</td><td>${date(a.due)}</td><td>${cap({ Open: 'warn', Submitted: 'doc', Approved: 'ok', 'Needs more': 'fail' }[a.status] || 'grey', a.status)}</td></tr>`; }).join('')}</tbody></table>` : '<div class="empty"><b>No corrective actions</b>Failed audit items and baseline gaps appear here</div>'}</div>`;
  const g = $('#gen'); if (g) g.onclick = () => UI.guard(async () => { for (const x of dueNew) { const id = 'au-' + x.id + '-' + q.key; await S.put('audits', id, { centreId: x.id, quarter: q.key, due: q.end, status: 'Open', seq: seqFor(x), results: {} }); S.log(`Audit ${q.key} created`, x.id, 'ho'); } }, 'Audits created');
  v.querySelectorAll('[data-a]').forEach(r => r.onclick = () => auditDrawer(r.dataset.a));
  v.querySelectorAll('[data-x]').forEach(r => r.onclick = () => actionDrawer(r.dataset.x));
};
function auditDrawer(id) {
  const a = S.get('audits', id), c = S.get('centres', a.centreId), ho = APP.isHO(), seq = a.seq || D.AUDIT_SEQ;
  if (!ho || a.status === 'Open') {
    UI.drawer(`Audit ${a.quarter}`, esc(c.name) + ' · due ' + date(a.due), `
      <div class="banner">Record one continuous walkthrough video in the order below. Hold the phone steady at chest height, walk slowly, pause 3 seconds on each item, and keep lights on. Avoid filming students' faces where possible.</div>
      <div class="sec">Walkthrough sequence</div><ol style="margin:0;padding-left:20px;display:grid;gap:3px">${seq.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      <div class="sec">What must be visible</div><ul class="ck"><li>Wide shot of each room from the door</li><li>Bench rows from the back of each classroom</li><li>Teaching wall: smart board, prayer &amp; oath, podium</li><li>Reception from the entrance, golden logo, LED playing</li><li>Every washroom fixture</li><li>NVR screen showing all cameras</li><li>Exterior logo, ideally at dusk</li></ul>
      ${a.video ? `<div class="sec">Submitted video</div><video class="vid" controls src="${esc(a.video.url)}"></video>` : ''}
      ${!ho && a.status === 'Open' ? `<div class="sec">Upload</div><label class="f">Walkthrough video<input type="file" id="avid" accept="video/*"></label><div class="row" style="margin-top:12px"><button class="btn p" id="asub" disabled>Submit audit</button></div>` : ho ? '<p class="mut sm" style="margin-top:14px">Waiting for the study centre to submit its walkthrough.</p>' : ''}`, b => {
      let vid = null; const inp = b.querySelector('#avid');
      if (inp) inp.onchange = async () => { const f = inp.files[0]; if (!f) return; try { UI.toast('Uploading video…'); vid = await S.upload(f, a.centreId); b.querySelector('#asub').disabled = false; UI.toast('Video ready'); } catch (e) { UI.toast(e && e.message ? e.message : 'Upload failed'); } };
      const sb = b.querySelector('#asub'); if (sb) sb.onclick = () => UI.guard(async () => { await S.put('audits', id, { ...a, video: vid, status: 'Submitted', submittedAt: Date.now() }); S.log(`Audit ${a.quarter} walkthrough submitted`, a.centreId, 'centre'); UI.close(); }, 'Audit submitted to Motion HO'); });
    return; }
  const res = a.results || {};
  UI.drawer(`Audit review · ${a.quarter}`, esc(c.name), `
    ${a.video ? `<video class="vid" id="av" controls src="${esc(a.video.url)}"></video>` : '<div class="banner warn">No video attached</div>'}
    <div class="sec">Checklist</div><div class="list">${seq.map((s, i) => { const r = res[i] || {}; return `<div class="li" style="grid-template-columns:minmax(0,1fr)"><div class="row"><b>${i + 1}. ${esc(s)}</b><span class="sp"></span><button class="btn sm q" data-ts="${i}">⏱ ${r.ts != null ? Math.floor(r.ts / 60) + ':' + String(Math.floor(r.ts % 60)).padStart(2, '0') : 'Mark time'}</button></div>
      <div class="grid g3"><select data-r="${i}"><option value="">Result…</option>${D.AUDIT_RESULTS.map(o => `<option${r.r === o ? ' selected' : ''}>${o}</option>`).join('')}</select><select data-sev="${i}">${['Low', 'Medium', 'High', 'Critical'].map(o => `<option${(r.sev || 'Medium') === o ? ' selected' : ''}>${o}</option>`).join('')}</select><input data-n="${i}" placeholder="Observation" value="${esc(r.note || '')}"></div></div>`; }).join('')}</div>
    <div class="row" style="margin-top:12px">${a.status !== 'Closed' ? '<button class="btn p" id="asv">Save review &amp; create actions</button><button class="btn g" id="acl">Close audit</button>' : `<div class="banner">Closed ${date(a.closedAt)} · ${esc(a.summary || '')} · next audit due ${date(a.nextDue)}</div>`}</div>
    <p class="mut sm">Fail and Partial items become corrective actions automatically. A centre is never suspended on an automatic or AI observation alone.</p>`, b => {
    const vEl = b.querySelector('#av'), ts = {};
    b.querySelectorAll('[data-ts]').forEach(x => x.onclick = () => { if (!vEl) return; ts[x.dataset.ts] = vEl.currentTime; x.textContent = '⏱ ' + Math.floor(vEl.currentTime / 60) + ':' + String(Math.floor(vEl.currentTime % 60)).padStart(2, '0'); });
    const collect = () => { const out = { ...res }; seq.forEach((s, i) => { const r = b.querySelector(`[data-r="${i}"]`).value; if (!r && !out[i]) return; out[i] = { ...(out[i] || {}), r, sev: b.querySelector(`[data-sev="${i}"]`).value, note: b.querySelector(`[data-n="${i}"]`).value.trim(), ts: ts[i] != null ? ts[i] : (out[i] || {}).ts }; }); return out; };
    const sv = b.querySelector('#asv'); if (sv) sv.onclick = () => UI.guard(async () => { const out = collect(); let n = 0;
      for (const [i, r] of Object.entries(out)) if (/Fail|Partial/.test(r.r || '')) { const aid = 'ac-' + id + '-' + i; if (!S.get('actions', aid)) { await S.put('actions', aid, { centreId: a.centreId, auditId: id, source: 'Audit ' + a.quarter, item: seq[i], desc: r.note || r.r, expected: 'As per approved design and standards', priority: r.sev === 'Critical' ? 'Critical' : r.sev, due: Date.now() + (r.sev === 'Critical' ? 7 : 21) * 864e5, ts: r.ts ?? null, status: 'Open', history: [{ at: Date.now(), role: 'ho', text: 'Created from audit review' }] }); n++; } }
      await S.put('audits', id, { ...a, results: out, status: 'Under review' }); S.log(`Audit ${a.quarter} reviewed: ${n} new action(s)`, a.centreId, 'ho'); UI.close(); }, 'Review saved');
    const cl = b.querySelector('#acl'); if (cl) cl.onclick = () => { const crit = S.list('actions', x => x.auditId === id && x.status !== 'Approved' && x.priority === 'Critical').length; if (crit) { UI.toast(`${crit} critical action(s) still open`); return; }
      UI.guard(async () => { const out = collect(), vals = Object.values(out).map(r => r.r).filter(Boolean), cnt = k => vals.filter(x => x === k).length;
        await S.put('audits', id, { ...a, results: out, status: 'Closed', closedAt: Date.now(), nextDue: quarter(Date.now() + 95 * 864e5).end, summary: `${cnt('Pass')} pass · ${cnt('Fail')} fail · ${cnt('Partial compliance')} partial` });
        S.log(`Audit ${a.quarter} closed`, a.centreId, 'ho'); UI.close(); }, 'Audit closed and clearance recorded'); };
  });
}
function actionDrawer(id) {
  const a = S.get('actions', id), c = S.get('centres', a.centreId), ho = APP.isHO();
  UI.drawer(a.item, esc(c ? c.name : '') + ' · ' + esc(a.source), `
    <div class="kv"><b>Issue</b><span>${esc(a.desc || '')}</span><span></span><b>Expected</b><span>${esc(a.expected || '')}</span><span></span><b>Priority</b><span>${esc(a.priority)}</span><span></span><b>Due</b><span>${date(a.due)}</span><span></span><b>Status</b><span>${esc(a.status)}</span><span></span>${a.ts != null ? `<b>Video time</b><span>${Math.floor(a.ts / 60)}:${String(Math.floor(a.ts % 60)).padStart(2, '0')}</span><span></span>` : ''}</div>
    ${a.comp ? `<div class="row" style="margin-top:8px"><button class="btn sm" data-comp="${esc(a.comp)}">View standard</button></div>` : ''}
    <div class="sec">Correction evidence</div><div class="thumbs">${(a.evidence || []).map(e => `<a href="${esc(e.url)}" target="_blank" rel="noopener">${/^image/.test(e.type) ? `<img src="${esc(e.url)}" alt="">` : esc(e.name)}</a>`).join('') || '<span class="mut sm" style="width:auto;height:auto;background:none">None yet</span>'}</div>
    ${!ho && a.status !== 'Approved' ? `<div class="row" style="margin-top:10px"><label class="btn">${IC.up} Add evidence<input type="file" id="xe" accept="image/*,video/*" multiple hidden></label><button class="btn p" id="xs" ${(a.evidence || []).length ? '' : 'disabled'}>Submit correction</button></div>` : ''}
    ${ho && a.status === 'Submitted' ? `<label class="f" style="margin-top:12px">HO note<textarea id="xn"></textarea></label><div class="row" style="margin-top:10px"><button class="btn g" id="xa">Approve correction</button><button class="btn r" id="xm">Needs more work</button></div>` : ''}
    <div class="sec">History</div><div class="list">${(a.history || []).slice().reverse().map(h => `<div class="li">${cap(h.role === 'centre' ? 'doc' : 'tint', h.role === 'centre' ? 'Centre' : 'HO')}<div><b style="font-weight:500">${esc(h.text)}</b><p>${dtime(h.at)}</p></div><span></span></div>`).join('')}</div>`, b => {
    const upd = (patch, text, r) => UI.guard(async () => { const cur = S.get('actions', id); await S.put('actions', id, { ...cur, ...patch, history: [...(cur.history || []), { at: Date.now(), role: r, text }] }); S.log(`Corrective action: ${text}`, a.centreId, r); UI.close(); }, 'Saved');
    const xe = b.querySelector('#xe'); if (xe) xe.onchange = async () => { const ups = []; for (const f of xe.files) { try { ups.push(await S.upload(f, a.centreId)); } catch (e) { UI.toast(e && e.message ? e.message : 'Upload failed'); } } if (ups.length) { const cur = S.get('actions', id); await UI.guard(() => S.put('actions', id, { ...cur, evidence: [...(cur.evidence || []), ...ups] }), 'Evidence added'); actionDrawer(id); } };
    const xs = b.querySelector('#xs'); if (xs) xs.onclick = () => upd({ status: 'Submitted' }, 'Correction submitted', 'centre');
    const xa = b.querySelector('#xa'); if (xa) xa.onclick = () => upd({ status: 'Approved', closedAt: Date.now() }, 'Correction approved' + (b.querySelector('#xn').value.trim() ? ': ' + b.querySelector('#xn').value.trim() : ''), 'ho');
    const xm = b.querySelector('#xm'); if (xm) xm.onclick = () => upd({ status: 'Needs more' }, 'More work needed' + (b.querySelector('#xn').value.trim() ? ': ' + b.querySelector('#xn').value.trim() : ''), 'ho');
  });
}

/* ================= Vendors & SPOCs ================= */
APP.views.directory = v => {
  const ho = APP.isHO(), vs = S.list('vendors'), sp = S.list('spocs');
  v.innerHTML = `<div class="row" style="margin-bottom:6px"><div class="sec" style="margin:0">Motion SPOCs</div><span class="sp"></span>${ho ? `<button class="btn" id="asp">${IC.plus} Add SPOC</button>` : ''}</div>
  <div class="card scroll">${sp.length ? `<table class="tbl"><thead><tr><th>Name</th><th>Team</th><th>Contact</th><th></th></tr></thead><tbody>${sp.map(s => `<tr${ho ? ` class="click" data-sp="${esc(s.id)}"` : ''}><td><b>${esc(s.name)}</b></td><td>${esc(s.team)}</td><td>${esc([s.phone, s.email].filter(Boolean).join(' · '))}</td><td class="row">${s.phone ? `<a class="btn sm" href="tel:${esc(s.phone)}">${IC.phone}</a>` : ''}${s.email ? `<a class="btn sm" href="mailto:${esc(s.email)}">${IC.mail}</a>` : ''}${s.wa || s.phone ? `<a class="btn sm" href="${esc(UI.waLink(s.wa || s.phone, 'Motion BluePrint: '))}" target="_blank" rel="noopener">${IC.wa}</a>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty"><b>No SPOCs added yet</b>HO adds the contact for each team (Infrastructure, Operations, Branding, IT Operations…). They then appear on every component.</div>'}</div>
  <div class="row" style="margin:22px 0 6px"><div class="sec" style="margin:0">Approved vendors</div><span class="sp"></span>${ho ? `<button class="btn" id="avn">${IC.plus} Add vendor</button>` : ''}</div>
  <div class="card scroll">${vs.length ? `<table class="tbl"><thead><tr><th>Vendor</th><th>Categories</th><th>Brands</th><th>Locations</th><th>Status</th><th></th></tr></thead><tbody>${vs.map(x => `<tr${ho ? ` class="click" data-vn="${esc(x.id)}"` : ''}><td><b>${esc(x.company || x.name)}</b><div class="mut sm">${esc(x.name || '')}</div></td><td>${(x.cats || []).map(c => `<span class="tag">${esc(c)}</span>`).join('')}</td><td>${esc(x.brands || '')}</td><td>${esc(x.locations || '')}</td><td>${cap(x.status === 'Approved' ? 'ok' : 'grey', x.status || '—')}${x.verified ? `<div class="mut sm">Verified ${esc(x.verified)}</div>` : ''}</td><td class="row">${x.phone ? `<a class="btn sm" href="tel:${esc(x.phone)}">${IC.phone}</a>` : ''}${x.phone || x.wa ? `<a class="btn sm" href="${esc(UI.waLink(x.wa || x.phone, 'Quotation request from a Motion study centre: '))}" target="_blank" rel="noopener">${IC.wa}</a>` : ''}${x.web && /^https:\/\//.test(x.web) ? `<a class="btn sm" href="${esc(x.web)}" target="_blank" rel="noopener">Web</a>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty"><b>No vendors yet</b>Vendor names, numbers and prices are never invented. HO adds verified vendors here and they show on matching components.</div>'}</div>`;
  const form = (col, id) => { const x = id ? S.get(col, id) : {}; const isV = col === 'vendors';
    UI.drawer(isV ? (id ? 'Edit vendor' : 'Add vendor') : (id ? 'Edit SPOC' : 'Add SPOC'), '', `<div class="grid g2">${isV ? `${F('company', 'Company', x.company)}${F('name', 'Contact person', x.name)}${F('phone', 'Mobile', x.phone, { type: 'tel' })}${F('wa', 'WhatsApp', x.wa, { type: 'tel' })}${F('email', 'Email', x.email, { type: 'email' })}${F('web', 'Website', x.web, { hint: 'https://' })}${F('brands', 'Approved brands / products', x.brands)}${F('locations', 'Service locations', x.locations)}${F('status', 'Approval status', x.status || 'Approved', { opts: ['Approved', 'Under review', 'Inactive'] })}${F('verified', 'Last verified', x.verified, { type: 'date' })}` : `${F('name', 'Name', x.name)}${F('team', 'Team', x.team || D.SPOC_TEAMS[0], { opts: D.SPOC_TEAMS })}${F('phone', 'Mobile', x.phone, { type: 'tel' })}${F('wa', 'WhatsApp', x.wa, { type: 'tel' })}${F('email', 'Email', x.email, { type: 'email' })}`}</div>
      ${isV ? `<div class="sec">Categories</div><div class="row">${D.CATS.map(c => `<label class="row sm"><input type="checkbox" data-cat="${c}" ${(x.cats || []).includes(c) ? 'checked' : ''}> ${c}</label>`).join('')}</div>` : ''}
      <div class="row" style="margin-top:14px"><button class="btn p" id="fs">Save</button>${id ? '<button class="btn r" id="fd">Delete</button>' : ''}</div>`, b => {
      b.querySelector('#fs').onclick = () => UI.guard(async () => { const o = { ...x }; b.querySelectorAll('[data-k]').forEach(i => o[i.dataset.k] = i.value.trim()); if (isV) o.cats = [...b.querySelectorAll('[data-cat]:checked')].map(i => i.dataset.cat); if (!(o.company || o.name)) { UI.toast('Name is required'); throw { quiet: 1 }; } await S.put(col, id || uid(isV ? 'v' : 's'), o); UI.close(); }, 'Saved');
      const fd = b.querySelector('#fd'); if (fd) fd.onclick = () => UI.guard(async () => { await S.del(col, id); UI.close(); }, 'Deleted'); }); };
  const on = (s, f) => { const e = $(s); if (e) e.onclick = f; };
  on('#asp', () => form('spocs')); on('#avn', () => form('vendors'));
  v.querySelectorAll('[data-sp]').forEach(r => r.onclick = e => { if (!e.target.closest('a')) form('spocs', r.dataset.sp); });
  v.querySelectorAll('[data-vn]').forEach(r => r.onclick = e => { if (!e.target.closest('a')) form('vendors', r.dataset.vn); });
};

/* ================= Branding ================= */
APP.views.branding = v => {
  const L = MBP.BRANDLIB || [], f = APP.brandF || 'All', q = (APP.brandQ || '').toLowerCase();
  const th = id => `https://drive.google.com/thumbnail?id=${id}&sz=w640`, dl = id => `https://drive.google.com/uc?export=download&id=${id}`, vw = id => `https://drive.google.com/file/d/${id}/view`;
  const top = x => x.section.split(' › ')[0], groups = ['All', ...new Set(L.map(top))];
  const list = L.filter(x => (f === 'All' || top(x) === f) && (!q || (x.name + ' ' + x.section).toLowerCase().includes(q)));
  const secs = [...new Set(list.map(x => x.section))];
  v.innerHTML = `<div class="hero" style="margin-bottom:14px"><div style="flex:1;min-width:240px"><small>Motion branding library</small><h2>${L.length} approved designs</h2><p>Preview any design, then download the print-ready PDF or the editable CDR. The same designs appear on the walls of the 3D reference centre.</p>
    <div class="row" style="margin-top:12px"><a class="pill" href="https://drive.google.com/drive/folders/188AmfwcbiVkYtg9EfALgD9yC66TDt1tO" target="_blank" rel="noopener">Open Drive folder ›</a><a class="pill" href="https://motioneducation-cmyk.github.io/crm/" target="_blank" rel="noopener">Custom request: Branding CRM ›</a></div></div></div>
    <div class="row" style="margin-bottom:12px"><div class="chips" id="bf">${groups.map(g => `<button data-f="${esc(g)}" aria-pressed="${f === g}">${esc(g)}${g === 'All' ? '' : ' · ' + L.filter(x => top(x) === g).length}</button>`).join('')}</div><span class="sp"></span><input id="bq" placeholder="Search designs" value="${esc(APP.brandQ || '')}" style="max-width:260px"></div>
    ${secs.map(sc => `<div class="sec">${esc(sc)}</div><div class="photos big">${list.filter(x => x.section === sc).map(x => `<div class="phc">${x.img ? `<button class="ph" data-photo="${th(x.img).replace('w640', 'w1600')}" data-cap="${esc(x.name)}"><img src="${th(x.img)}" alt="${esc(x.name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'nopv',textContent:'Preview needs Drive access'}))"></button>` : '<div class="nopv">No preview image</div>'}
      <div><b>${esc(x.name)}</b>${x.size ? `<span class="cap grey">${esc(x.size)}</span>` : ''}<div class="row" style="gap:6px">${x.img ? `<button class="btn sm p" data-photo="${th(x.img).replace('w640', 'w2000')}" data-cap="${esc(x.name)}">Preview</button><button class="btn sm" data-dl="${x.img}">Image</button>` : ''}${x.pdf ? `<button class="btn sm" data-dl="${x.pdf}">PDF</button>` : ''}${x.cdr ? `<button class="btn sm" data-dl="${x.cdr}" title="${x.cdrMB || ''} MB">CDR${x.cdrMB ? ' · ' + x.cdrMB + ' MB' : ''}</button>` : ''}</div></div></div>`).join('')}</div>`).join('') || '<div class="empty card"><b>No designs match</b></div>'}
    <p class="mut sm" style="margin-top:14px">Files live in the Motion branding Drive folder. Previews and downloads open for people who can access that folder.</p>`;
  v.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => UI.driveDownload(b.dataset.dl));
  $('#bf').onclick = e => { const b = e.target.closest('button'); if (b) { APP.brandF = b.dataset.f; APP.render(); } };
  $('#bq').oninput = e => { APP.brandQ = e.target.value; clearTimeout(APP._bqt); APP._bqt = setTimeout(() => { APP.render(); const i = $('#bq'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 300); };
};

/* ================= Reference materials ================= */
APP.views.references = v => {
  const ho = APP.isHO(), refs = S.list('refs').reverse();
  v.innerHTML = `${ho ? `<div class="card"><h3>Upload reference material</h3><p class="mut sm">Photos, videos and drawings of ideal Motion centres. Each one improves the 3D models, evidence samples and audits.</p>
    <div class="grid g4"><label class="f">Title<input id="rt" placeholder="e.g. Drona 2 reception, front"></label><label class="f">Kind<select id="rk">${['Room photo', 'Component close-up', 'Walkthrough video', 'AutoCAD / drawing', 'Measurement sheet', 'Logo / creative', 'Checklist', 'Other'].map(x => `<option>${x}</option>`).join('')}</select></label><label class="f">Module<select id="rm">${['3D reference centre', 'Knowledge base', 'Evidence samples', 'Audits', 'Branding', 'Design studio'].map(x => `<option>${x}</option>`).join('')}</select></label><label class="f">File<input type="file" id="rf"></label></div>
    <div class="row" style="margin-top:10px"><button class="btn p" id="rs">Upload</button></div></div>` : ''}
  <div class="sec">Library · ${refs.length}</div><div class="grid g4">${refs.map(r => `<div class="card" style="padding:12px">${r.file && /^image/.test(r.file.type) ? `<img src="${esc(r.file.url)}" alt="" style="width:100%;height:120px;object-fit:cover;border-radius:10px">` : r.file && /^video/.test(r.file.type) ? `<video src="${esc(r.file.url)}" style="width:100%;height:120px;border-radius:10px;background:#000"></video>` : `<div class="empty" style="height:120px;padding:40px 8px">${esc(r.file ? r.file.name : '')}</div>`}<b style="display:block;margin-top:8px">${esc(r.title)}</b><div class="row" style="margin-top:4px">${cap('grey', r.kind)}${cap('tint', r.module)}</div>${r.file ? `<a class="btn sm q" href="${esc(r.file.url)}" target="_blank" rel="noopener" style="margin-top:6px">Open</a>` : ''}</div>`).join('') || '<div class="empty card" style="grid-column:1/-1"><b>No reference material yet</b>Upload real photos and videos to replace provisional 3D assets.</div>'}</div>
  <div class="sec">Inputs still needed from Motion</div><div class="card scroll"><table class="tbl"><thead><tr><th>Input</th><th>Why</th><th>Module</th><th>Format</th><th>Required</th><th>Can build without it?</th>${ho ? '<th>Received</th>' : ''}</tr></thead><tbody>${D.INPUTS.map((x, i) => { const r = S.get('overrides', 'in--' + i); return `<tr><td><b>${esc(x[0])}</b></td><td class="mut sm">${esc(x[1])}</td><td>${esc(x[2])}</td><td>${esc(x[3])}</td><td>${/Mandatory/.test(x[4]) ? cap('warn', x[4]) : cap('grey', x[4])}</td><td>${esc(x[5])}</td>${ho ? `<td><input type="checkbox" data-in="${i}" ${r && r.value === 'received' ? 'checked' : ''} aria-label="Received"></td>` : ''}</tr>`; }).join('')}</tbody></table></div>`;
  const rs = $('#rs'); if (rs) rs.onclick = async () => { const f = $('#rf').files[0], t = $('#rt').value.trim(); if (!f || !t) { UI.toast('Add a title and a file'); return; }
    try { UI.toast('Uploading…'); const up = await S.upload(f, 'g'); await UI.guard(() => S.put('refs', uid('ref'), { title: t, kind: $('#rk').value, module: $('#rm').value, file: up }), 'Reference uploaded'); S.log(`Reference material added: ${t}`, null, 'ho'); } catch (e) { UI.toast(e && e.message ? e.message : 'Upload failed'); } };
  v.querySelectorAll('[data-in]').forEach(i => i.onchange = () => UI.guard(() => i.checked ? S.put('overrides', 'in--' + i.dataset.in, { value: 'received' }) : S.del('overrides', 'in--' + i.dataset.in)));
};

/* ================= About ================= */
APP.views.about = v => {
  const done = ['Own web address with email + password sign-in; access requests approved by HO admin in Team & access', 'Roles enforced on the server: HO admin, Motion HO, SPOC, Study centre. A study centre sees and changes only its own centres', 'HO-only decisions (approve design, verdicts, certificates, audit closure, closing actions) are blocked for centres even through the API', 'Secure Postgres database with realtime updates; private file storage with short-lived links (files up to 500 MB)', 'Standards content loads only after sign-in, so Motion know-how is not public', '76 study centres pre-loaded from the Foundation Day 2026 list with their SPOC', 'AutoCAD DXF floor plans read automatically in the design studio (room outlines + names)', 'In-app notifications with unread count; WhatsApp / call / email links', '3D reference centres, knowledge base, design studio + generator, approvals, development evidence, certification with QR, quarterly audits, baseline, vendors/SPOCs, branding, references'];
  const pend = ['Automatic email alerts on status changes (needs an email-sending account, e.g. Resend free tier)', 'Reading DWG and PDF plans (needs a paid AI service; DXF works today: AutoCAD → Save As → DXF)', 'AI checking of evidence photos and audit videos (needs a paid AI key)', 'Automatic WhatsApp messages (needs WhatsApp Business API; one-tap WhatsApp links work today)', 'Multi-floor buildings in the design studio', 'Photorealistic Motion-specific 3D assets'];
  v.innerHTML = `<div class="grid g2"><div class="card"><h3>Working now</h3><ul class="ck" style="margin-top:10px">${done.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div><div class="card"><h3>Pending (not simulated)</h3><ul class="ck x" style="margin-top:10px">${pend.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></div>
  <div class="grid g2" style="margin-top:14px"><div class="card"><h3>How it runs today</h3><p class="sm">A web app on GitHub Pages backed by Supabase (Postgres with row-level security, realtime, private storage, email sign-in). Three.js draws the 3D views. Free tiers only.</p><p class="sm mut">Every record carries its study centre; the database itself refuses anything outside a user's centres.</p></div>
  <div class="card"><h3>Recommended production path</h3><p class="sm">Next.js + TypeScript front end, React Three Fiber for 3D (glTF assets from Blender), Postgres (PostGIS optional) with row-level security per centre, object storage for media with resumable uploads, company SSO or Unidesk login, DXF processing service, and a vision model for evidence pre-checks with human review. Source control on GitHub (motioneducation-cmyk). Paid items: hosting, storage, CAD conversion and AI calls.</p></div></div>
  <div class="card" style="margin-top:14px"><h3>Rules this build follows</h3><ul class="ck" style="margin-top:10px">${['"Study centre", never "franchisee", in the product', 'Pending and conflicting specifications are shown as provisional, never enforced as final', 'Automatic checks never replace formal Motion HO approval', 'No centre ranking or scoring; progress is shown per centre', 'No invented vendors, prices or contacts', 'Certificates are internal approvals, not statutory approvals', 'Assumptions flagged in the UI: 18″ of bench per student, speaker count for small rooms, smart-board size by width, door rule for 20–30 ft rooms'].map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
  <div class="card" style="margin-top:14px"><h3>Version</h3><p class="sm" style="margin:0">v3.0 portal · 17 Dec 2026 · real sign-in, roles and database.</p></div>`;
};

/* live re-render hooks: avoid rebuilding editors on remote updates */
APP.live = { studio: () => {}, explore: () => {} };
})();
