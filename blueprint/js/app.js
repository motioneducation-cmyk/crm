/* Motion Infra 360°: application shell, shared UI helpers, command centre, explorer, knowledge base. Views continue in views.js */
(() => {
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ft = RULES.ft, D = MBP;
const date = t => t ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const dtime = t => t ? new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';
const ST = { ok: 'Confirmed', doc: 'Document', draw: 'Drawing', pend: 'Pending', old: 'Outdated' };
const cap = (cls, txt) => `<span class="cap ${cls}">${esc(txt)}</span>`;
const scap = s => s ? cap(s, ST[s] || s) : '';
const I = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  home: I('<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>'),
  cube: I('<path d="M12 2.5l8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3z"/><path d="M3.5 7.3L12 12l8.5-4.7M12 12v9.5"/>'),
  book: I('<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5V4.5M8 7h8M8 11h6"/>'),
  pin: I('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  pen: I('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/>'),
  check: I('<path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/>'),
  tool: I('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>'),
  award: I('<circle cx="12" cy="9" r="6"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/>'),
  clip: I('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>'),
  users: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.5c2.4.2 4 1.7 4.5 4.5"/>'),
  brush: I('<path d="M18 2l4 4-10 10-4-4z"/><path d="M8 12c-3 0-5 2-5 5 0 1.5-1 3-1 3s5 1 7-1c1.7-1.7 2-4 2-4"/>'),
  folder: I('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  info: I('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'), dl: I('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'), up: I('<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>'),
  phone: I('<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>'),
  mail: I('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'), wa: I('<path d="M21 11.5c0 4.4-4 8-9 8-1.3 0-2.6-.2-3.7-.7L3 20.5l1.4-4.1C3.5 15 3 13.3 3 11.5c0-4.4 4-8 9-8s9 3.6 9 8z"/>'),
};
window.UI = { $, $$, esc, ft, date, dtime, cap, scap, IC, ST };

/* ---------- state ---------- */
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
const APP = window.APP = { role: ls('mbp2-role') || 'ho', centre: ls('mbp2-centre') || null, views: {}, route: 'home' };
const isHO = () => APP.role === 'ho';
APP.isHO = isHO;
APP.setCentre = id => { APP.centre = id; ls('mbp2-centre', id || ''); render(); };
const centres = () => STORE.list('centres');
const curCentre = () => { const c = STORE.get('centres', APP.centre); if (c) return c; const l = centres(); return l.length ? l[l.length - 1] : null; };
APP.curCentre = curCentre;

/* ---------- UI helpers ---------- */
let tt;
UI.toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); };
UI.drawer = (title, sub, body, onOpen) => { $('#dhh').innerHTML = `<h2>${esc(title)}</h2>${sub ? `<div class="mut sm">${sub}</div>` : ''}`; const b = $('#dbody'); b.innerHTML = body; b.scrollTop = 0; $('#drawer').classList.add('on'); $('#shade').classList.add('on'); if (onOpen) onOpen(b); };
UI.close = () => { $('#drawer').classList.remove('on'); $('#shade').classList.remove('on'); };
$('#dx').onclick = UI.close; $('#shade').onclick = UI.close;
addEventListener('keydown', e => { if (e.key === 'Escape') UI.close(); });
UI.guard = async (fn, ok) => { try { await fn(); if (ok) UI.toast(ok); } catch (e) { if (e && e.quiet) return; console.error(e); UI.toast(e && e.code === 'invalid_argument' ? 'You have view-only access: changes were not saved' : e && e.code === 'quota_exceeded' ? 'Storage is full: remove old items first' : 'Could not save. Try again'); } };
UI.download = async (name, content) => { try { await STORE.save(name, content); } catch (e) { if (!e || e.code !== 'declined') UI.toast('Download not available here'); } };
UI.waLink = (num, text) => { const d = String(num || '').replace(/\D/g, ''); return d ? `https://wa.me/${d.length === 10 ? '91' + d : d}?text=${encodeURIComponent(text || '')}` : ''; };

/* component inspector, used by explorer, knowledge base and drawers */
UI.componentHTML = (id, meta) => {
  const c = D.COMPONENTS.find(x => x.id === id);
  const team = c ? D.CAT_TEAM[c.cat] : 'Infrastructure';
  const spocs = STORE.list('spocs', s => s.team === team);
  const vendors = c ? STORE.list('vendors', v => (v.cats || []).includes(c.cat) && v.status !== 'Inactive') : [];
  const kv = rows => rows && rows.length ? `<div class="kv">${rows.map(r => `<b>${esc(r[0])}</b><span>${esc(r[1])}</span>${r[2] ? scap(r[2]) : '<span></span>'}`).join('')}</div>` : '';
  const ul = (a, x) => a && a.length ? `<ul class="ck${x ? ' x' : ''}">${a.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p class="mut sm">Not defined yet</p>';
  if (!c) return `<div class="insp"><h2>${esc(meta ? meta.title : 'Element')}</h2>${meta ? kv(meta.rows) : ''}</div>`;
  return `<div class="insp">
    <div class="row">${cap('tint', c.cat)}${cap('grey', c.sub)}${c.mandatory ? cap('ok', 'Mandatory') : cap('grey', 'Optional')}${c.status === 'pend' ? cap('pend', 'Has pending specs') : ''}</div>
    <h2 style="margin-top:8px">${esc(meta && meta.title && meta.title !== c.name ? meta.title : c.name)}</h2>
    ${meta && meta.title && meta.title !== c.name ? `<div class="mut sm">${esc(c.name)}</div>` : ''}
    <p class="sm" style="margin:8px 0 0">${esc(c.purpose || '')}</p>
    ${(D.PHOTOS[c.id] || []).length ? `<div class="sec">Reference photos · measured on site</div><div class="photos">${D.PHOTOS[c.id].map(([f, t]) => `<button class="ph" data-photo="${D.PHOTO_BASE}${f}.jpg" data-cap="${esc(t)}"><img src="${D.PHOTO_BASE}${f}.jpg" alt="${esc(t)}" loading="lazy" onerror="this.closest('.ph,.phc').hidden=true"><span>${esc(t)}</span></button>`).join('')}</div>` : ''}
    ${meta && meta.rows && meta.rows.length ? `<div class="sec">This instance</div>${kv(meta.rows)}` : ''}
    <div class="sec">Specification</div>${kv(c.dims) || '<p class="mut sm">Dimensions not defined yet</p>'}
    ${c.material || c.colour || c.finish ? `<div class="kv" style="margin-top:6px">${c.material ? `<b>Material</b><span>${esc(c.material)}</span><span></span>` : ''}${c.colour ? `<b>Colour</b><span>${esc(c.colour)}</span><span></span>` : ''}${c.finish ? `<b>Finish</b><span>${esc(c.finish)}</span><span></span>` : ''}</div>` : ''}
    ${c.rules && c.rules.length ? `<div class="sec">Rules</div>${ul(c.rules)}` : ''}
    ${c.variations ? `<div class="sec">Approved variations / open points</div><p class="sm" style="margin:0">${esc(c.variations)}</p>` : ''}
    ${c.mistakes && c.mistakes.length ? `<div class="sec">Common mistakes</div>${ul(c.mistakes, 1)}` : ''}
    <div class="sec">Evidence to submit</div>${ul(c.evidence)}
    <div class="sec">Audit criteria</div>${ul(c.audit)}
    <div class="sec">Who to contact · ${esc(team)}</div>
    ${spocs.length ? spocs.map(s => `<div class="li"><span class="logo" style="width:30px;height:30px;font-size:13px">${esc((s.name || '?')[0])}</span><div><b>${esc(s.name)}</b><p>${esc(s.team)}${s.phone ? ' · ' + esc(s.phone) : ''}</p></div><div class="row">${s.phone ? `<a class="btn sm" href="tel:${esc(s.phone)}">${IC.phone}</a>` : ''}${s.wa || s.phone ? `<a class="btn sm" href="${esc(UI.waLink(s.wa || s.phone, `Motion Infra 360° · ${c.name}: `))}" target="_blank" rel="noopener">${IC.wa}</a>` : ''}</div></div>`).join('') : '<p class="mut sm">No SPOC added for this team yet. HO adds SPOCs in Vendors &amp; SPOCs.</p>'}
    <div class="sec">Approved vendors</div>
    ${vendors.length ? vendors.map(v => `<div class="li"><span class="logo" style="width:30px;height:30px;font-size:13px;background:#5856D6">${esc((v.company || v.name || '?')[0])}</span><div><b>${esc(v.company || v.name)}</b><p>${esc(v.brands || '')}${v.locations ? ' · ' + esc(v.locations) : ''}</p></div><div class="row">${v.phone ? `<a class="btn sm" href="tel:${esc(v.phone)}">${IC.phone}</a>` : ''}${v.phone || v.wa ? `<a class="btn sm" href="${esc(UI.waLink(v.wa || v.phone, `Quotation request · ${c.name} · Motion study centre`))}" target="_blank" rel="noopener">${IC.wa}</a>` : ''}</div></div>`).join('') : '<p class="mut sm">No approved vendor added yet. Vendor details are never invented: HO adds verified vendors.</p>'}
    <div class="sec">Source</div><p class="sm mut" style="margin:0">${esc(c.src || '—')}</p>
    <div class="row" style="margin-top:14px"><button class="btn" data-spec="${c.id}">${IC.dl} Spec sheet</button></div>
  </div>`;
};
UI.specSheet = id => { const c = D.COMPONENTS.find(x => x.id === id); if (!c) return;
  const rows = (c.dims || []).map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(ST[r[2]] || '')}</td></tr>`).join('');
  const list = a => (a || []).map(x => `<li>${esc(x)}</li>`).join('');
  UI.download(`Motion-spec-${c.id}.html`, `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(c.name)} · Motion specification</title><style>body{font:14px/1.5 -apple-system,Segoe UI,Arial;max-width:760px;margin:32px auto;color:#1c1c1e;padding:0 16px}h1{margin:0}.t{color:#1F3A7A;font-weight:700}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left}.n{background:#fff4ef;border-radius:8px;padding:8px 12px}</style></head><body><div class="t">MOTION · STUDY CENTRE STANDARD</div><h1>${esc(c.name)}</h1><p>${esc(c.cat)} · ${esc(c.sub)} · ${c.mandatory ? 'Mandatory' : 'Optional'}</p><p>${esc(c.purpose || '')}</p><h3>Specification</h3><table><tr><th>Item</th><th>Value</th><th>Status</th></tr>${rows}</table>${c.material ? `<p><b>Material:</b> ${esc(c.material)}</p>` : ''}${c.colour ? `<p><b>Colour:</b> ${esc(c.colour)}</p>` : ''}<h3>Rules</h3><ul>${list(c.rules)}</ul><h3>Evidence to submit</h3><ul>${list(c.evidence)}</ul><h3>Audit criteria</h3><ul>${list(c.audit)}</ul><p class="n">Items marked Pending are not final. This sheet is not an execution-ready drawing until validated by Motion HO. Source: ${esc(c.src || '')}. Generated ${date(Date.now())} from Motion Infra 360°.</p></body></html>`); };
document.addEventListener('click', e => { const b = e.target.closest('[data-spec]'); if (b) UI.specSheet(b.dataset.spec); const o = e.target.closest('[data-comp]'); if (o && !o.closest('.explore')) UI.drawer('Component', '', UI.componentHTML(o.dataset.comp)); });

/* one persistent WebGL viewer per key, re-parented into each render */
APP.viewer = (key, container) => { APP._v = APP._v || {}; let e = APP._v[key];
  if (!e) { const el = document.createElement('div'); el.style.cssText = 'position:absolute;inset:0'; container.prepend(el); e = APP._v[key] = { el, V: SCENE.Viewer(el) }; } else container.prepend(e.el);
  return e.V; };
/* lifecycle helpers shared by views */
APP.designsOf = cid => STORE.list('designs', d => d.centreId === cid).sort((a, b) => b.version - a.version);
APP.approvedDesign = cid => STORE.list('designs', d => d.centreId === cid && d.status === 'Approved')[0] || null;
APP.latestDesign = cid => APP.designsOf(cid)[0] || null;
APP.devItems = () => D.DEV_STAGES.flatMap(s => s[3].map((t, i) => ({ key: s[0] + ':' + i, stage: s[0], text: t })));
APP.devProgress = cid => { const dv = STORE.get('dev', cid); const items = APP.devItems(); if (!dv) return { done: 0, total: items.length, sub: 0 };
  let done = 0, sub = 0; items.forEach(it => { const x = dv.items && dv.items[it.key]; if (x && (x.verdict === 'Approved' || x.verdict === 'Not applicable')) done++; else if (x && x.state === 'Submitted') sub++; }); return { done, total: items.length, sub }; };
APP.stageOf = c => {
  if (c.type === 'existing') { if (c.cert || c.compliance === 'Compliant') return 6; const acts = STORE.list('actions', a => a.centreId === c.id && a.status !== 'Approved'); if (c.baseline) return acts.length ? 4 : 5; if ((c.uploads || []).some(u => u.kind === 'video')) return 3; if ((c.uploads || []).some(u => u.kind === 'plan')) return 2; return 1; }
  if (c.cert) return STORE.list('audits', a => a.centreId === c.id).length ? 9 : 8;
  const ap = APP.approvedDesign(c.id); if (ap) { const p = APP.devProgress(c.id); return p.done === p.total ? 7 : p.done + p.sub ? 7 : 6; }
  const ds = APP.designsOf(c.id); if (ds.some(d => /review|Revised|Special/i.test(d.status))) return 4; if (ds.length) return 3;
  if ((c.uploads || []).some(u => u.kind === 'plan') || (c.W && c.D)) return 2; return missingFields(c).length ? 1 : 2; };
APP.stages = c => c.type === 'existing' ? D.STAGES_EXISTING : D.STAGES_NEW;
APP.stageLabel = c => c.cert ? 'Certified' : APP.stages(c)[APP.stageOf(c)];
const REQ = [['name', 'Centre name'], ['city', 'City'], ['state', 'State'], ['tier', 'Tier'], ['area', 'Total area'], ['W', 'Building width'], ['D', 'Building depth'], ['floors', 'Floors'], ['ceiling', 'Ceiling height'], ['director', 'Director'], ['phone', 'Contact number']];
const missingFields = c => REQ.filter(([k]) => !c[k]).map(r => r[1]);
APP.missingFields = missingFields;
APP.stepper = c => { const st = APP.stages(c), s = APP.stageOf(c); return `<div class="steps">${st.map((x, i) => `<div class="step ${i < s ? 'd' : i === s ? 'c' : ''}">${esc(x)}<small>${i < s ? 'Done' : i === s ? 'Current' : ''}</small></div>`).join('')}</div>`; };
APP.miniPlan = (dz, h) => { if (!dz || !dz.W) return '<div class="empty">No plan</div>'; const col = t => ({ cls: '#dcefe2', cor: '#ecebe7', wcg: '#dfe6ee', wcb: '#dfe6ee', pan: '#e6e6e6' }[t] || '#f8ecd9');
  return `<svg viewBox="-2 -2 ${dz.W + 4} ${dz.D + 4}" style="width:100%;height:${h || 220}px;background:var(--card2);border-radius:12px">${dz.rooms.map(r => `<rect x="${r.x}" y="${r.z}" width="${r.w}" height="${r.d}" fill="${col(r.t)}" stroke="#9a978f" stroke-width=".25"/><text x="${r.x + r.w / 2}" y="${r.z + r.d / 2}" font-size="${Math.min(2.2, r.w / 6)}" text-anchor="middle" dominant-baseline="middle" fill="#3a3a3c">${esc(r.name || D.ROOM_TYPES[r.t])}</text>`).join('')}${(dz.pillars || []).map(p => `<rect x="${p.x - .75}" y="${p.z - .75}" width="1.5" height="1.5" fill="#6b6b6b"/>`).join('')}${dz.entrance ? `<circle cx="${dz.entrance.x}" cy="${dz.entrance.z}" r="1.2" fill="#1F3A7A"/>` : ''}</svg>`; };
APP.statusCap = s => { const m = { Draft: 'grey', Submitted: 'doc', 'Design generated': 'doc', 'HO review pending': 'warn', 'Correction required': 'fail', 'Special approval pending': 'vio', 'Revised design submitted': 'warn', Approved: 'ok', Rejected: 'fail', Superseded: 'grey' }; return cap(m[s] || 'grey', s); };
APP.overallCap = o => { const s = RULES.STATUS[o]; return s ? cap(s[1], s[0]) : ''; };

/* ---------- navigation ---------- */
const NAV = [
  ['Overview', [['home', 'Command centre', 'home']]],
  ['Explore', [['explore', '3D reference centre', 'cube'], ['standards', 'Knowledge base', 'book']]],
  ['Centre lifecycle', [['centres', 'Study centres', 'pin'], ['studio', 'Design studio', 'pen'], ['approvals', 'Approvals', 'check'], ['development', 'Development', 'tool'], ['certificates', 'Certification', 'award'], ['audits', 'Audits & actions', 'clip']]],
  ['Resources', [['directory', 'Vendors & SPOCs', 'users'], ['branding', 'Branding repository', 'brush'], ['references', 'Reference materials', 'folder']]],
  ['System', [['team', 'Team & access', 'users'], ['about', 'About this build', 'info']]]];
const TITLES = { home: ['Command centre', 'Network overview across every study centre'], explore: ['3D reference centre', 'Walk through the standard Motion study centre'], standards: ['Knowledge base', 'Single source of truth for every standard'], centres: ['Study centres', 'Onboard upcoming and existing centres'], studio: ['Design studio', 'Floor plan, proposed design and live rule checks'], approvals: ['Approvals', 'Motion HO design review'], development: ['Development', 'Stage-wise execution, evidence and verification'], certificates: ['Certification', 'Infrastructure readiness certificates'], audits: ['Audits & actions', 'Quarterly audits and corrective actions'], directory: ['Vendors & SPOCs', 'Approved vendors and Motion contacts'], branding: ['Branding repository', 'Approved creatives and files'], references: ['Reference materials', 'Photos, videos and drawings that improve the platform'], about: ['About this build', 'What works today and what is next'], team: ['Team & access', 'Approve access requests and assign study centres'] };
function counts() { return { approvals: STORE.list('designs', d => /review pending|Revised|Special/i.test(d.status)).length, audits: STORE.list('actions', a => a.status === 'Open' || a.status === 'Submitted').length + STORE.list('audits', a => a.status === 'Submitted').length }; }
function renderNav() {
  const n = counts();
  $('#nav').innerHTML = NAV.map(([g, items]) => `<h6>${g}</h6>` + items.filter(x => x[0] !== 'team' || (window.PORTAL && PORTAL.profile && PORTAL.profile.role === 'ho_admin')).map(([r, t, i]) => `<a href="#${r}" aria-current="${APP.route === r ? 'page' : 'false'}"><span class="ic">${IC[i]}</span><span>${t}</span>${n[r] ? `<span class="n">${n[r]}</span>` : ''}</a>`).join('')).join('');
  $('#mbar').innerHTML = [['home', 'Home', 'home'], ['explore', '3D', 'cube'], ['studio', 'Studio', 'pen'], ['development', 'Build', 'tool'], ['audits', 'Audits', 'clip']].map(([r, t, i]) => `<a href="#${r}" aria-current="${APP.route === r ? 'page' : 'false'}">${IC[i]}<span>${t}</span></a>`).join('');
  $$('#role button').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === APP.role));
  $('#mode').innerHTML = STORE.ready ? '<span style="color:var(--green)">●</span> Live · secure Motion database' : 'Connecting…';
}
$('#role').onclick = e => { const b = e.target.closest('button'); if (!b) return; APP.role = b.dataset.r; ls('mbp2-role', APP.role); render(); UI.toast(isHO() ? 'Working as Motion HO' : 'Working as a study centre'); };
const NEEDS_CENTRE = ['studio', 'development', 'certificates'];
function renderCtx() {
  const r = APP.route, l = centres(), c = curCentre();
  const showSel = NEEDS_CENTRE.includes(r) || (!isHO() && ['home', 'audits', 'approvals'].includes(r));
  $('#ctx').innerHTML = showSel && l.length ? `<span class="lbl mut sm">Centre</span><select id="csel" aria-label="Study centre">${l.map(x => `<option value="${esc(x.id)}"${c && x.id === c.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : '';
  const s = $('#csel'); if (s) s.onchange = () => APP.setCentre(s.value);
}

/* ---------- global search ---------- */
const q = $('#q'), sres = $('#sres');
q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); if (t.length < 2) { sres.hidden = true; return; }
  const out = [];
  D.COMPONENTS.forEach(c => { if ((c.name + ' ' + c.sub + ' ' + c.cat).toLowerCase().includes(t)) out.push(['comp', c.id, c.name, 'Component']); });
  STD.forEach(s => s.items.forEach((r, i) => { if ((s.name + ' ' + r.join(' ')).toLowerCase().includes(t)) out.push(['std', s.id, r[0] + ': ' + r[1], s.name]); }));
  centres().forEach(c => { if ((c.name + ' ' + (c.city || '') + ' ' + (c.code || '')).toLowerCase().includes(t)) out.push(['centre', c.id, c.name, 'Study centre']); });
  STORE.list('vendors').forEach(v => { if ((v.company + ' ' + v.name + ' ' + (v.brands || '')).toLowerCase().includes(t)) out.push(['vendor', v.id, v.company || v.name, 'Vendor']); });
  D.BRANDING.forEach(([g, items]) => items.forEach(it => { if (it.toLowerCase().includes(t)) out.push(['brand', it, it, 'Branding · ' + g]); }));
  sres.innerHTML = out.slice(0, 14).map(o => `<button data-k="${o[0]}" data-id="${esc(o[1])}"><span>${esc(o[2])}</span><small>${esc(o[3])}</small></button>`).join('') || '<div class="empty" style="padding:14px">No match</div>';
  sres.hidden = false; });
q.addEventListener('keydown', e => { if (e.key === 'Escape') { q.value = ''; sres.hidden = true; } });
document.addEventListener('click', e => { if (!e.target.closest('.search')) sres.hidden = true; });
sres.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; sres.hidden = true; q.value = ''; const k = b.dataset.k, id = b.dataset.id;
  if (k === 'comp') UI.drawer('Component', '', UI.componentHTML(id));
  if (k === 'std') { APP.kbTab = 'std'; APP.kbOpen = id; location.hash = '#standards'; render(); }
  if (k === 'centre') { APP.setCentre(id); APP.views.centreDrawer(id); }
  if (k === 'vendor') { location.hash = '#directory'; }
  if (k === 'brand') { location.hash = '#branding'; } });

/* ---------- router ---------- */
const ROUTES = NAV.flatMap(g => g[1].map(x => x[0]));
let lastRoute = null;
function render() {
  const h = location.hash.slice(1); APP.route = ROUTES.includes(h) ? h : 'home';
  renderNav(); renderCtx();
  const t = TITLES[APP.route]; $('#ttl').textContent = !isHO() && APP.route === 'home' ? 'My centre' : t[0]; $('#tsub').textContent = t[1];
  const v = $('#view'); const fn = APP.views[APP.route];
  v.className = 'content' + (['explore', 'studio'].includes(APP.route) ? ' full' : '');
  if (APP.route !== lastRoute) { scrollTo(0, 0); if (APP.leave) { APP.leave(); APP.leave = null; } lastRoute = APP.route; }
  if (!STORE.ready) { v.innerHTML = '<div class="empty"><b>Loading Motion Infra 360°…</b>Connecting to the shared database</div>'; return; }
  if (fn) fn(v);
}
APP.render = render;
let raf = null; const soft = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = null; if (APP.live && APP.live[APP.route]) { renderNav(); APP.live[APP.route](); } else render(); }); };
STORE.on(soft);
addEventListener('hashchange', render);

/* ---------- command centre ---------- */
const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
APP.views.home = v => {
  const l = centres();
  if (!isHO()) return APP.views.myCentre(v);
  const ds = STORE.list('designs'), au = STORE.list('audits'), ac = STORE.list('actions');
  const pend = ds.filter(d => /review pending|Revised|Special/i.test(d.status));
  const appr = ds.filter(d => d.status === 'Approved' && d.submittedAt && d.approvedAt);
  const tat = appr.length ? Math.round(appr.reduce((s, d) => s + (d.approvedAt - d.submittedAt), 0) / appr.length / 36e5) : null;
  const now = Date.now(), dueSoon = au.filter(a => a.status !== 'Closed' && a.due && a.due - now < 14 * 864e5 && a.due >= now).length, overdue = au.filter(a => a.status !== 'Closed' && a.due && a.due < now).length;
  const evid = l.reduce((s, c) => s + APP.devProgress(c.id).sub, 0);
  const k = [[l.length, 'Study centres', 'centres', 0, 'blue', 'pin'], [l.filter(c => c.type !== 'existing').length, 'Upcoming centres', 'centres', 0, 'blue', 'plus'], [pend.length, 'Designs to approve', 'approvals', 1, 'amber', 'check'], [l.filter(c => APP.approvedDesign(c.id) && !c.cert).length, 'Under development', 'development', 0, 'violet', 'tool'],
    [evid, 'Evidence to verify', 'development', 1, 'amber', 'clip'], [l.filter(c => c.cert).length, 'Certified', 'certificates', 0, 'green', 'award'], [ac.filter(a => a.status !== 'Approved').length, 'Open actions', 'audits', 1, 'red', 'info'], [overdue, 'Audits overdue', 'audits', 1, 'red', 'clip'],
    [dueSoon, 'Audits due in 14 days', 'audits', 0, 'amber', 'clip'], [ac.filter(a => a.status !== 'Approved' && a.priority === 'Critical').length, 'Critical issues', 'audits', 1, 'red', 'info'], [l.filter(c => c.type === 'existing').length, 'Existing centres', 'centres', 0, 'blue', 'home'], [tat === null ? '—' : tat + ' h', 'Avg approval time', 'approvals', 0, 'green', 'check']].filter((x, i) => [0, 2, 4, 3, 5, 6, 7, 9].includes(i));
  const stg = D.STAGES_NEW.map((s, i) => [s, l.filter(c => c.type !== 'existing' && APP.stageOf(c) === i).length]);
  const tot = Math.max(1, stg.reduce((a, b) => a + b[1], 0));
  const act = STORE.list('activity').slice(-12).reverse();
  v.innerHTML = `
  <div class="hero"><div style="flex:1;min-width:240px"><small>${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}</small><h2>${greet()}, ${esc(((window.PORTAL && PORTAL.profile && (PORTAL.profile.name || '')) || '').split(' ')[0] || 'team')}</h2><p>${pend.length} design${pend.length === 1 ? '' : 's'} awaiting approval · ${evid} evidence item${evid === 1 ? '' : 's'} to verify · ${ac.filter(a => a.status !== 'Approved').length} open action${ac.filter(a => a.status !== 'Approved').length === 1 ? '' : 's'}</p>
    <div class="row" style="margin-top:14px"><a class="pill" href="#approvals">Review queue · ${pend.length} ›</a><a class="pill" href="#explore">${IC.cube} 3D reference centre</a><button class="pill" id="newc">${IC.plus} Register centre</button></div></div></div>
  <div class="kpis">${k.map(x => `<a class="kpi2 ${x[4] || ''}${x[3] && x[0] ? ' hot' : ''}" href="#${x[2]}"><i>${IC[x[5]] || IC.info}</i><div><b>${x[0]}</b><span>${x[1]}</span></div></a>`).join('')}</div>
  <div class="sec">Upcoming centres by lifecycle stage</div>
  <div class="stagebar">${stg.map(([s, n]) => `<div class="${n ? 'on' : ''}"><b>${n}</b><span>${esc(s)}</span></div>`).join('')}</div>
  <div class="grid g2" style="margin-top:14px">
    <div class="card"><h3>Needs HO action</h3><p class="mut sm">Items waiting for Motion HO</p><div class="list">${[
      ...pend.map(d => { const c = STORE.get('centres', d.centreId); return `<a class="li click" href="#approvals" style="text-decoration:none;color:inherit">${cap('warn', 'Design')}<div><b>${esc(c ? c.name : 'Centre')} · v${d.version}</b><p>${esc(d.status)} · ${dtime(d.submittedAt)}</p></div><span></span></a>`; }),
      ...l.filter(c => APP.devProgress(c.id).sub).map(c => `<a class="li click" href="#development" data-c="${esc(c.id)}" style="text-decoration:none;color:inherit">${cap('doc', 'Evidence')}<div><b>${esc(c.name)}</b><p>${APP.devProgress(c.id).sub} item(s) submitted for verification</p></div><span></span></a>`),
      ...au.filter(a => a.status === 'Submitted').map(a => { const c = STORE.get('centres', a.centreId); return `<a class="li click" href="#audits" style="text-decoration:none;color:inherit">${cap('vio', 'Audit')}<div><b>${esc(c ? c.name : '')} · ${esc(a.quarter)}</b><p>Walkthrough submitted</p></div><span></span></a>`; }),
      ...ac.filter(a => a.status === 'Submitted').map(a => { const c = STORE.get('centres', a.centreId); return `<a class="li click" href="#audits" style="text-decoration:none;color:inherit">${cap('fail', 'Action')}<div><b>${esc(c ? c.name : '')}: ${esc(a.item)}</b><p>Correction submitted</p></div><span></span></a>`; })].join('') || '<div class="empty"><b>All clear</b>Nothing is waiting for HO right now</div>'}</div></div>
    <div class="card"><h3>Recent activity</h3><p class="mut sm">Latest changes across the network</p><div class="list">${act.map(a => { const c = a.centreId && STORE.get('centres', a.centreId); return `<div class="li">${cap(a.role === 'centre' ? 'doc' : 'tint', a.role === 'centre' ? 'Centre' : 'HO')}<div><b style="font-weight:600">${esc(a.text)}</b><p>${c ? esc(c.name) + ' · ' : ''}${dtime(a.at)}</p></div><span></span></div>`; }).join('') || '<div class="empty"><b>No activity yet</b>Register the first study centre to begin</div>'}</div></div>
  </div>
  <div class="sec">All study centres</div>
  <div class="card scroll">${l.length ? `<table class="tbl"><thead><tr><th>Centre</th><th>City</th><th>Tier</th><th>Type</th><th>Current stage</th><th>Updated</th></tr></thead><tbody>${l.slice().reverse().map(c => `<tr class="click" data-cd="${esc(c.id)}"><td><b>${esc(c.name)}</b>${c.code ? `<div class="mut sm">${esc(c.code)}</div>` : ''}</td><td>${esc(c.city || '—')}</td><td>${esc(c.tier || '—')}</td><td>${c.type === 'existing' ? 'Existing' : 'Upcoming'}</td><td>${esc(APP.stageLabel(c))}</td><td>${date(c.updatedAt)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty"><b>No study centres yet</b>Use Register centre to add the first one</div>'}</div>
  <p class="mut sm" style="margin-top:10px">Progress is shown per centre only. The platform never ranks or scores centres against each other.</p>`;
  $('#newc').onclick = () => APP.views.centreForm();
  v.querySelectorAll('[data-cd]').forEach(r => r.onclick = () => APP.views.centreDrawer(r.dataset.cd));
  v.querySelectorAll('[data-c]').forEach(r => r.onclick = () => APP.setCentre(r.dataset.c));
};
APP.views.myCentre = v => {
  const c = curCentre();
  if (!c) { v.innerHTML = `<div class="hero"><div style="flex:1"><h2>Welcome to Motion Infra 360°</h2><p>Start by exploring the standard Motion study centre in 3D, then register your centre to begin your infrastructure project.</p></div><div class="row"><a class="btn w" href="#explore">${IC.cube} Explore 3D centre</a><button class="btn" id="newc">${IC.plus} Register my centre</button></div></div>`; $('#newc').onclick = () => APP.views.centreForm(); return; }
  const s = APP.stageOf(c), ap = APP.approvedDesign(c.id), lat = APP.latestDesign(c.id), miss = missingFields(c), p = APP.devProgress(c.id);
  const next = c.type === 'existing' ? ['Upload your existing layout and a walkthrough video so Motion HO can run a baseline assessment.', 'centres', 'Open centre'] :
    c.cert ? ['Your centre is certified. Keep up with quarterly audits.', 'audits', 'Open audits'] : ap ? [`Build to the approved design. ${p.done}/${p.total} items verified.`, 'development', 'Open development'] :
    lat && /review|Revised|Special/i.test(lat.status) ? ['Your design is with Motion HO for review.', 'approvals', 'View status'] : lat && lat.status === 'Correction required' ? ['Motion HO asked for corrections. Update the design and resubmit.', 'studio', 'Open design studio'] :
    miss.length ? [`Complete your property details: ${miss.join(', ')}.`, 'centres', 'Complete details'] : ['Generate your proposed design from your floor plan.', 'studio', 'Open design studio'];
  v.innerHTML = `<div class="card"><div class="row"><div><h3 style="font-size:22px">${esc(c.name)}</h3><div class="mut sm">${esc([c.city, c.state].filter(Boolean).join(', '))} · ${esc(c.tier || '')} · ${c.type === 'existing' ? 'Existing centre' : 'Upcoming centre'}</div></div><span class="sp"></span>${c.cert ? cap('ok', 'Certified') : cap('tint', APP.stageLabel(c))}</div><div style="margin-top:14px">${APP.stepper(c)}</div></div>
  <div class="hero" style="margin-top:14px"><div style="flex:1"><h2 style="font-size:22px">Next step</h2><p>${esc(next[0])}</p></div><a class="btn w" href="#${next[1]}">${esc(next[2])}</a></div>
  <div class="grid g3" style="margin-top:14px"><a class="kpi" href="#studio"><b>${lat ? 'v' + lat.version : '—'}</b><span>Latest design · ${esc(lat ? lat.status : 'not started')}</span></a><a class="kpi" href="#development"><b>${p.done}/${p.total}</b><span>Development items verified</span></a><a class="kpi" href="#audits"><b>${STORE.list('actions', a => a.centreId === c.id && a.status !== 'Approved').length}</b><span>Open corrective actions</span></a></div>`;
};

/* ---------- 3D explorer ---------- */
APP.views.explore = v => {
  const lay = APP.layout || 'T23', L = D.LAYOUTS[lay];
  v.innerHTML = `<div class="explore">
    <div class="panel l">
      <div class="seg" id="lay"><button data-l="T1" aria-pressed="${lay === 'T1'}">Tier 1</button><button data-l="T23" aria-pressed="${lay === 'T23'}">Tier 2 &amp; 3</button></div>
      <p class="mut sm" style="margin:10px 2px">${esc(L.note)}</p>
      <div class="sec" style="margin-top:12px">Rooms</div><p class="mut sm" style="margin:0 2px 6px">Tap a Classroom or Reception to go inside it. Tap any other room to find it in the centre.</p><div class="tree" id="rooms">${L.rooms.map((r, i) => `<a data-i="${i}"><span class="dot" style="background:${r.t === 'cls' ? '#34C759' : r.t === 'cor' ? '#C7C7CC' : /wc|pan/.test(r.t) ? '#5AC8FA' : '#1F3A7A'}"></span>${esc(r.name)}<span class="sp"></span><span class="mut sm">${Math.round(r.w * r.d)}</span></a>`).join('')}</div>
      <div class="sec">Components</div><input id="cq" type="search" placeholder="Find a component" aria-label="Find a component"><div class="tree" id="comps" style="margin-top:6px"></div>
    </div>
    <div class="vw" id="v3">
      <div class="tools"><div class="seg" id="vmode"><button data-m="orbit" aria-pressed="true">3D</button><button data-m="plan" aria-pressed="false">2D plan</button><button data-m="walk" aria-pressed="false">Walk</button></div>
        <button class="btn sm" id="t-ext" aria-pressed="false">Exterior</button><button class="btn sm" id="t-dim" aria-pressed="false">Measurements</button><button class="btn sm" id="t-col" aria-pressed="true">Bench heights</button><button class="btn sm" id="t-fit">Reset view</button></div>
      <div id="centre3" style="position:absolute;inset:0;z-index:10;background:#dfe3ea"><iframe id="centre3f" title="Whole centre, realistic" src="rooms/centre.html?embed=1&v=3.8.1" style="border:0;width:100%;height:100%"></iframe></div><div id="real3" style="display:none;position:absolute;inset:0;z-index:20;background:#dfe3ea"><iframe id="real3f" title="Realistic room" style="border:0;width:100%;height:100%"></iframe><button class="btn sm p" id="real3x" style="position:absolute;top:10px;right:10px">‹ Whole centre</button></div><div class="pad" id="pad"><span></span><button data-k="f" aria-label="Forward">▲</button><span></span><button data-k="l" aria-label="Turn left">◀</button><button data-k="b" aria-label="Back">▼</button><button data-k="r" aria-label="Turn right">▶</button></div>
      <div class="hint" id="hint">Drag to rotate · scroll to zoom · click anything to inspect</div>
    </div>
    <div class="panel r" id="insp"><div class="empty"><b>Select anything</b>Click a room, bench, board, logo or fitting in the 3D view to see its standard, evidence rules, SPOC and vendors.</div></div>
  </div>`;
  const host = $('#v3');
  const V = APP.viewer('ex', host), opt = APP.exOpt || (APP.exOpt = { walls: 'cut', col: false, dims: false });
  const build = () => { SCENE.buildCentre(V, L, { walls: opt.walls, col: opt.col, detail: false }); V.dims(opt.dims); };
  build(); V.setMode('orbit');
  const insp = $('#insp');
  const real3 = $('#real3'), closeReal = () => { real3.style.display = 'none'; $('#real3f').removeAttribute('src'); cA('pause', false); }, openReal = k => { const f = $('#real3f'), u = 'rooms/' + k + '.html?embed=1'; if (f.getAttribute('src') !== u) f.src = u; real3.style.display = 'block'; cA('pause', true); };
  $('#real3x').onclick = closeReal;
  const cA = (f, ...a) => { try { const w = $('#centre3f').contentWindow; if (w.centreAPI) w.centreAPI[f](...a); } catch (e) {} };
  const showCentre = on => { $('#centre3').style.display = on ? 'block' : 'none'; const el = APP._v.ex.el; if (on) el.dataset.pause = 1; else delete el.dataset.pause; ['#t-ext', '#t-dim'].forEach(s => $(s).style.display = on ? 'none' : ''); };
  const quick = why => { clearTimeout(APP._c3t); if (APP.route !== 'explore' || !$('#centre3') || $('#centre3').style.display === 'none') return; showCentre(false); UI.toast(why || 'The realistic view is slow on this device, so the quick 3D model is shown.'); };
  showCentre(true); $('#centre3f').addEventListener('load', () => cA('setCol', opt.col));
  clearTimeout(APP._c3t); APP._c3t = setTimeout(() => quick(), 25000);
  APP.centreStatus = ev => { if (ev.origin !== location.origin || !ev.data) return; if (ev.data.type === 'centre-ready') clearTimeout(APP._c3t); if (ev.data.type === 'centre-fail') quick('The realistic view could not load on this device, so the quick 3D model is shown.'); };
  if (!APP._c3l) { APP._c3l = true; addEventListener('message', ev => APP.centreStatus && APP.centreStatus(ev)); }
  if (APP.centreMsg) removeEventListener('message', APP.centreMsg);
  APP.centreMsg = ev => { if (ev.origin !== location.origin || !ev.data || ev.data.type !== 'centre-pick') return; const r = L.rooms[ev.data.index]; if (!r) return; $$('#rooms a').forEach((x, i) => x.classList.toggle('on', i === ev.data.index)); V.onPick(SCENE.roomMeta(r)); };
  addEventListener('message', APP.centreMsg);
  V.onPick = m => { if (!m) return; insp.innerHTML = UI.componentHTML(m.comp, m); insp.classList.add('on'); insp.scrollTop = 0; if (m.room && V.mode === 'orbit') V.fly(m.room.x + m.room.w / 2, m.room.z + m.room.d / 2, Math.max(m.room.w, m.room.d) * 1.6 + 8); };
  $('#lay').onclick = e => { const b = e.target.closest('button'); if (!b) return; APP.layout = b.dataset.l; render(); };
  $('#vmode').onclick = e => { const b = e.target.closest('button'); if (!b) return; closeReal(); const m3 = b.dataset.m; showCentre(m3 !== 'plan'); if (m3 !== 'plan') cA('setMode', m3); $$('#vmode button').forEach(x => x.setAttribute('aria-pressed', x === b)); V.setMode(m3 === 'plan' ? 'plan' : 'orbit');
    $('#hint').textContent = b.dataset.m === 'walk' ? 'Drag to look · W A S D or the arrows to move' : b.dataset.m === 'plan' ? 'Drag to pan · scroll to zoom · click to inspect' : 'Drag to rotate · scroll to zoom · click anything to inspect'; };
  const tog = (id, k, on, off) => { const b = $(id); b.onclick = () => { opt[k] = opt[k] === on ? off : on; b.setAttribute('aria-pressed', opt[k] === on); if (k === 'dims') V.dims(opt.dims); else build(); }; b.setAttribute('aria-pressed', opt[k] === on); };
  tog('#t-ext', 'walls', 'full', 'cut'); tog('#t-dim', 'dims', true, false); tog('#t-col', 'col', true, false); $('#t-col').addEventListener('click', () => cA('setCol', opt.col));
  $('#t-fit').onclick = () => { closeReal(); showCentre(true); cA('setMode', 'orbit'); $$('#vmode button').forEach(x => x.setAttribute('aria-pressed', x.dataset.m === 'orbit')); V.setMode('orbit'); };
  $('#pad').addEventListener('pointerdown', e => { const b = e.target.closest('[data-k]'); if (b) { V.press(b.dataset.k, true); b.setPointerCapture(e.pointerId); } });
  ['pointerup', 'pointercancel'].forEach(t => $('#pad').addEventListener(t, e => { const b = e.target.closest('[data-k]'); if (b) V.press(b.dataset.k, false); }));
  $('#rooms').onclick = e => { const a = e.target.closest('[data-i]'); if (!a) return; const r = L.rooms[+a.dataset.i]; closeReal(); showCentre(true); cA('enterRoom', +a.dataset.i); $$('#rooms a').forEach(x => x.classList.toggle('on', x === a)); V.onPick(SCENE.roomMeta(r)); if (V.mode !== 'orbit') { $$('#vmode button').forEach(x => x.setAttribute('aria-pressed', x.dataset.m === 'orbit')); V.setMode('orbit'); } V.fly(r.x + r.w / 2, r.z + r.d / 2, Math.max(r.w, r.d) * 1.6 + 8); };
  const listC = t => { $('#comps').innerHTML = D.COMPONENTS.filter(c => !t || (c.name + c.cat + c.sub).toLowerCase().includes(t)).map(c => `<a data-c="${c.id}"><span class="dot" style="background:${{ Academic: '#34C759', 'Non-academic': '#1F3A7A', Branding: '#AF52DE', 'IT & hardware': '#007AFF' }[c.cat]}"></span>${esc(c.name)}</a>`).join(''); };
  listC(''); $('#cq').oninput = e => listC(e.target.value.toLowerCase());
  $('#comps').onclick = e => { const a = e.target.closest('[data-c]'); if (!a) return; $$('#comps a').forEach(x => x.classList.toggle('on', x === a)); insp.innerHTML = UI.componentHTML(a.dataset.c); insp.classList.add('on'); };
  APP.leave = () => { insp.classList.remove('on'); };
};

/* ---------- knowledge base ---------- */
APP.views.standards = v => {
  const tab = APP.kbTab || 'comp', ov = STORE.list('overrides');
  const tabs = [['comp', 'Component library'], ['photos', 'Reference photos'], ['std', 'Standards register'], ['recon', 'Reconciliation register'], ['pend', 'Pending clarifications'], ['rules', 'Rule types']];
  let body = '';
  if (tab === 'comp') { const cat = APP.kbCat || 'All';
    body = `<div class="chips" id="kcat">${['All', ...D.CATS].map(c => `<button data-c="${c}" aria-pressed="${cat === c}">${c}</button>`).join('')}</div>
      <div class="grid g4" style="margin-top:12px">${D.COMPONENTS.filter(c => cat === 'All' || c.cat === cat).map(c => `<button class="comp" data-comp="${c.id}">${(D.PHOTOS[c.id] || [])[0] ? `<img class="cth" src="${D.PHOTO_BASE}${D.PHOTOS[c.id][0][0]}.jpg" alt="" loading="lazy" onerror="this.remove()">` : ''}${cap('tint', c.cat)} ${c.status === 'pend' ? cap('pend', 'Pending specs') : ''}<b>${esc(c.name)}</b><span class="mut sm">${esc(c.sub)} · ${(c.dims || []).length} specs</span></button>`).join('')}</div>`; }
  if (tab === 'photos') { const seen = new Set(), all = []; Object.entries(D.PHOTOS).forEach(([cid, l]) => l.forEach(([f, t]) => { if (!seen.has(f)) { seen.add(f); all.push([cid, f, t]); } }));
    body = `<p class="mut" style="margin:0 0 12px">Photos from the expert documents, with measurements marked on site. Tap a photo to enlarge it, or open the component for its full standard.</p><div class="photos big">${all.map(([cid, f, t]) => { const c = D.COMPONENTS.find(x => x.id === cid); return `<div class="phc"><button class="ph" data-photo="${D.PHOTO_BASE}${f}.jpg" data-cap="${esc(t)}"><img src="${D.PHOTO_BASE}${f}.jpg" alt="${esc(t)}" loading="lazy" onerror="this.closest('.ph,.phc').hidden=true"></button><div><b>${esc(t)}</b>${c ? `<button class="btn sm q" data-comp="${cid}">${esc(c.name)} ›</button>` : ''}</div></div>`; }).join('')}</div>`; }
  if (tab === 'std') body = STD.map(s => `<details class="card" style="margin-bottom:10px;padding:0" id="k-${s.id}"${APP.kbOpen === s.id ? ' open' : ''}><summary style="padding:14px 18px;cursor:pointer;display:flex;gap:10px;align-items:center;list-style:none"><b>${esc(s.name)}</b>${cap('grey', s.grp)}<span class="mut sm">${s.items.length} rules</span></summary><div class="scroll" style="padding:0 10px 10px"><table class="tbl"><thead><tr><th>Item</th><th>Standard</th><th>Status</th><th>Notes</th>${isHO() ? '<th></th>' : ''}</tr></thead><tbody>${s.items.map((r, i) => { const o = ov.find(x => x.id === s.id + '--' + i); return `<tr><td><b>${esc(r[0])}</b></td><td>${esc(o ? o.value : r[1])}${o ? `<div class="mut sm">Edited by HO · ${date(o.updatedAt)} · was "${esc(r[1])}"</div>` : ''}</td><td>${scap(o ? o.status : r[2])}</td><td class="mut sm">${esc(o && o.note ? o.note : r[3] || '')}</td>${isHO() ? `<td><button class="btn sm q" data-ed="${s.id}--${i}">Edit</button></td>` : ''}</tr>`; }).join('')}</tbody></table></div></details>`).join('');
  if (tab === 'recon') body = `<div class="card scroll"><table class="tbl"><thead><tr><th>Topic</th><th>Document / drawing</th><th>Expert / latest</th><th>Current position</th></tr></thead><tbody>${D.RECON.map(r => `<tr><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${/Resolved/.test(r[3]) ? cap('ok', r[3]) : /Pending/.test(r[3]) ? cap('pend', r[3]) : cap('warn', r[3])}</td></tr>`).join('')}</tbody></table></div><p class="mut sm">Conflicts are never resolved by assumption. Only confirmed values become enforceable rules.</p>`;
  if (tab === 'pend') body = `<div class="card scroll"><table class="tbl"><thead><tr><th>Ref</th><th>Question</th><th>Impact</th><th>Answer</th>${isHO() ? '<th></th>' : ''}</tr></thead><tbody>${D.PENDING.map(p => { const a = ov.find(x => x.id === 'Q--' + p[0]); return `<tr><td>${cap('pend', p[0])}</td><td><b>${esc(p[1])}</b></td><td class="mut sm">${esc(p[2])}</td><td>${a ? esc(a.value) + `<div class="mut sm">${date(a.updatedAt)}</div>` : '<span class="mut">Awaiting expert</span>'}</td>${isHO() ? `<td><button class="btn sm q" data-qa="${p[0]}">${a ? 'Edit' : 'Record answer'}</button></td>` : ''}</tr>`; }).join('')}</tbody></table></div><p class="mut sm">Recording an answer here documents it. A developer still updates the rule engine so the answer becomes an enforced rule.</p>`;
  if (tab === 'rules') body = `<div class="grid g3">${D.RULE_TYPES.map(r => `<div class="card"><b>${esc(r[0])}</b><div class="mut sm">e.g. ${esc(r[1])}</div></div>`).join('')}</div><div class="card" style="margin-top:14px"><h3>Compliance outcomes</h3><div class="row" style="margin-top:8px">${Object.values(RULES.STATUS).map(s => cap(s[1], s[0])).join('')}</div><p class="mut sm" style="margin:10px 0 0">Automatic validation never replaces formal Motion HO approval.</p></div>`;
  v.innerHTML = `<div class="chips" id="ktab" style="margin-bottom:14px">${tabs.map(t => `<button data-t="${t[0]}" aria-pressed="${tab === t[0]}">${t[1]}</button>`).join('')}</div>
    <div class="grid g4" style="margin-bottom:14px"><div class="kpi"><b>${D.COMPONENTS.length}</b><span>Components</span></div><div class="kpi"><b>${STD.reduce((a, s) => a + s.items.length, 0)}</b><span>Standards</span></div><div class="kpi"><b>${STD.reduce((a, s) => a + s.items.filter(r => r[2] === 'ok').length, 0)}</b><span>Confirmed by expert</span></div><div class="kpi"><b>${D.PENDING.length - ov.filter(o => o.id.startsWith('Q--')).length}</b><span>Open clarifications</span></div></div>${body}`;
  $('#ktab').onclick = e => { const b = e.target.closest('button'); if (b) { APP.kbTab = b.dataset.t; render(); } };
  const kc = $('#kcat'); if (kc) kc.onclick = e => { const b = e.target.closest('button'); if (b) { APP.kbCat = b.dataset.c; render(); } };
  if (APP.kbOpen) { const d = document.getElementById('k-' + APP.kbOpen); if (d) d.scrollIntoView({ block: 'start' }); APP.kbOpen = null; }
  v.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => { const [sid, i] = b.dataset.ed.split('--'), s = STD.find(x => x.id === sid), r = s.items[+i], o = STORE.get('overrides', b.dataset.ed);
    UI.drawer('Edit standard', esc(s.name + ' · ' + r[0]), `<div class="grid"><label class="f">Value<textarea id="ov">${esc(o ? o.value : r[1])}</textarea></label><label class="f">Status<select id="os">${Object.entries(ST).map(([k, t]) => `<option value="${k}"${(o ? o.status : r[2]) === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label class="f">Note / source<textarea id="on">${esc(o ? o.note || '' : r[3] || '')}</textarea></label>
      <div class="row"><button class="btn p" id="osv">Save standard</button>${o ? '<button class="btn r" id="orv">Revert to original</button>' : ''}</div>${o && o.history ? `<div class="sec">History</div><div class="list">${o.history.slice().reverse().map(h => `<div class="li">${scap(h.status)}<div><b>${esc(h.value)}</b><p>${dtime(h.at)}</p></div><span></span></div>`).join('')}</div>` : ''}</div>`, b2 => {
      b2.querySelector('#osv').onclick = () => UI.guard(async () => { const val = { value: $('#ov').value.trim(), status: $('#os').value, note: $('#on').value.trim() }; await STORE.put('overrides', b.dataset.ed, { ...val, history: [...(o && o.history || []), { ...val, at: Date.now() }], createdAt: o ? o.createdAt : Date.now() }); STORE.log(`Standard updated: ${s.name} · ${r[0]}`, null, 'ho'); UI.close(); }, 'Standard saved with history');
      const rv = b2.querySelector('#orv'); if (rv) rv.onclick = () => UI.guard(async () => { await STORE.del('overrides', b.dataset.ed); UI.close(); }, 'Reverted'); }); });
  v.querySelectorAll('[data-qa]').forEach(b => b.onclick = () => { const p = D.PENDING.find(x => x[0] === b.dataset.qa), o = STORE.get('overrides', 'Q--' + p[0]);
    UI.drawer('Record expert answer', esc(p[0] + ' · ' + p[1]), `<label class="f">Answer<textarea id="qa">${esc(o ? o.value : '')}</textarea></label><div class="row" style="margin-top:10px"><button class="btn p" id="qs">Save answer</button></div>`, b2 => {
      b2.querySelector('#qs').onclick = () => UI.guard(async () => { await STORE.put('overrides', 'Q--' + p[0], { value: $('#qa').value.trim(), status: 'ok', createdAt: o ? o.createdAt : Date.now() }); STORE.log(`Clarification answered: ${p[0]}`, null, 'ho'); UI.close(); }, 'Answer recorded'); }); });
};

UI.driveDownload = id => { const f = document.createElement('iframe'); f.style.display = 'none'; f.src = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`; document.body.append(f); setTimeout(() => f.remove(), 120000); UI.toast('Download started'); };
/* ---------- photo viewer ---------- */
document.addEventListener('click', e => { const b = e.target.closest('[data-photo]'); if (!b) return; e.preventDefault();
  let lb = document.getElementById('lb'); if (!lb) { lb = document.createElement('div'); lb.id = 'lb'; lb.onclick = ev => { if (ev.target === lb || ev.target.closest('.lbx')) lb.classList.remove('on'); }; document.body.append(lb); }
  lb.innerHTML = `<figure><img src="${esc(b.dataset.photo)}" alt=""><figcaption>${esc(b.dataset.cap || '')}</figcaption></figure><button class="lbx" aria-label="Close">✕</button>`; lb.classList.add('on'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const lb = document.getElementById('lb'); if (lb) lb.classList.remove('on'); } });
/* ---------- boot ---------- */
APP.boot = () => { render(); STORE.init().then(render); };
})();
