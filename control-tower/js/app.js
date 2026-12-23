/* Motion Academic Year Readiness Tower — core (auth, state, helpers, shell) */
'use strict';
const C = window.CT_CONFIG;
const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } });
const S = { me: null, ds: null, session: null, board: null, view: 'dashboard', filters: {}, sel: new Set(), page: 0, optCols: null, loading: false, lastLoad: 0 };
const STAGES = ['WEB', 'PROG', 'ROY', 'KITS', 'SET1', 'SETS', 'ORDER'];
const SN = { FEES: 'Fees Finalization', WEB: 'Website Push', PROG: 'Program Creation', ROY: 'Royalty Updation', KITS: 'Admission Form Settlement', SET1: 'Set 1 Settlement', SETS: 'Set 2 Settlement', ORDER: 'Study Material Order Status' };
const SHORT = { FEES: 'Fees', WEB: 'Website', PROG: 'Program', ROY: 'Royalty', KITS: 'Adm. Form', SET1: 'Set 1', SETS: 'Set 2', ORDER: 'Order' };
const DEPT = { FEES: 'Marketing & Sales', WEB: 'Operations', PROG: 'Operations', ROY: 'Finance', KITS: 'Finance', SET1: 'Operations', SETS: 'Finance', ORDER: 'Finance' };
const ROLE_NAME = { management: 'Management', ops_manager: 'Ops Manager', ops_poc: 'Operations POC', finance: 'Finance', csm: 'CSM', csm_manager: 'CSM Manager', sysadmin: 'System Admin', other: 'Other', none: 'No role' };

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IST = { timeZone: 'Asia/Kolkata' };
function fmt(ts, withDate = true) {
  if (!ts) return '—';
  const d = new Date(ts);
  const t = d.toLocaleTimeString('en-IN', { ...IST, hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  if (!withDate) return t;
  return d.toLocaleDateString('en-IN', { ...IST, day: '2-digit', month: 'short' }) + ', ' + t;
}
function fmtFull(ts) { return ts ? new Date(ts).toLocaleString('en-IN', { ...IST, day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }) + ' IST' : '—'; }
function dur(min) { if (min == null) return '—'; min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`; }
function agingLabel(el, sla) {
  if (el <= sla) return 'Within SLA';
  const h = Math.floor(el / 60);
  if (h < 5) return 'Overdue';
  const d = Math.floor(h / 7), hh = h % 7;
  if (!d) return h + ' Hours Pending';
  return d + (d === 1 ? ' Day' : ' Days') + (hh ? ' ' + hh + (hh === 1 ? ' Hour' : ' Hours') : '') + ' Pending';
}
const CRIT = sla => Math.max(sla + 1, 420); // >= 1 working day (7 working hours) = red
function tstate(t) {
  if (!t) return 'na';
  if (t.status === 'na') return 'na';
  if (t.status === 'waiting') return 'wait';
  if (t.status === 'completed') return 'done';
  if (t.elapsed > t.sla) return t.elapsed >= CRIT(t.sla) ? 'crit' : 'ovd';
  return 'ok';
}
function capHtml(t, compact) {
  const st = tstate(t);
  if (st === 'na') return t.na_marked ? `<span class="cap na" title="Not required · marked by ${esc(pname(t.completed_by))} ${esc(fmtFull(t.completed_at))}${t.na_reason ? ' · ' + esc(t.na_reason) : ''}">N/A · not required</span>` : '<span class="cap na">N/A</span>';
  if (st === 'wait') return '<span class="cap wait">Waiting</span>';
  if (st === 'done') return `<span class="cap done" title="Completed ${esc(fmtFull(t.completed_at))} by ${esc(pname(t.completed_by))}">✓ Done${compact ? '' : ' · ' + fmt(t.completed_at)}</span>`;
  const lbl = st === 'ok' ? 'Action required' : agingLabel(t.elapsed, t.sla);
  const tip = `${dur(t.elapsed)} working time elapsed of ${dur(t.sla)} SLA` + (t.elapsed > t.sla ? ` · ${dur(t.elapsed - t.sla)} beyond SLA` : '') + ` · due ${fmtFull(t.due_at)}`;
  return `<span class="cap ${st}" title="${esc(tip)}">${st === 'ok' ? '● ' : '▲ '}${esc(lbl)}</span>` + (t.blocked ? ' <span class="cap blk" title="' + esc(t.block_reason || '') + '">Blocked</span>' : '') + (t.needs_review ? ' <span class="cap rev">Review</span>' : '');
}
function pname(id) { return id ? (S.board?.people?.[id]?.name || id) : '—'; }
function toast(m, ms = 2600) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), ms); }
async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args || {});
  if (error) { const m = (error.message || 'Error').replace(/^(DENIED|ACCESS|CONFLICT): /, ''); throw new Error(m); }
  return data;
}
function errToast(e) { console.error(e); toast('⚠ ' + (e.message || e), 4500); }
const icon = n => ({
  dash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  table: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 9v11"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="m8 12 3 3 5-6"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 21V4m0 0h11l-2 4 2 4H5"/></svg>',
  report: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3h9l4 4v14H6z"/><path d="M9 13h6M9 17h6M9 9h3"/></svg>',
  act: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 12h4l3 7 4-14 3 7h4"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  building: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a5.5 5.5 0 0 1 3.5 6"/></svg>',
  bell: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>'
}[n] || '');

/* ---------- derived data ---------- */
function rows() { return (S.board?.rows || []).filter(r => r.active !== false); }  // inactive centers are listed on the Study Centers page only
function rowInfo(r) {
  const ts = STAGES.map(s => r.tasks[s]).filter(Boolean);
  const appl = ts.filter(t => t.status !== 'na' || t.na_marked);
  const done = appl.filter(t => t.status === 'completed' || t.na_marked).length;
  const active = STAGES.filter(s => r.tasks[s]?.status === 'active');
  const worst = active.reduce((w, s) => { const t = r.tasks[s]; const st = tstate(t); const rank = { ok: 1, ovd: 2, crit: 3 }[st] || 0; return rank > w.rank ? { rank, st, t, s } : w; }, { rank: 0 });
  const maxEl = active.reduce((m, s) => Math.max(m, r.tasks[s].elapsed || 0), 0);
  return { applicable: appl.length, done, pct: appl.length ? Math.round(done * 100 / appl.length) : 0, active, worst, maxEl,
    owners: [...new Set(active.map(s => r.tasks[s].owner))], blocked: active.some(s => r.tasks[s].blocked) };
}
function allTasks() {
  const out = [];
  for (const r of rows()) for (const s of STAGES) { const t = r.tasks[s]; if (t) out.push({ ...t, stage: s, row: r }); }
  return out;
}

/* ---------- auth / boot ---------- */
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return renderLogin();
  try {
    let me = await rpc('ct_me', {});
    if (!me.registered) { await rpc('ct_register', { p_full_name: session.user.user_metadata?.full_name || null }); me = await rpc('ct_me', {}); }
    if (!me.approved) return renderPending(me);
    S.ds = 'live';
    if (me.dataset !== 'live') me = await rpc('ct_me', { p_ds: 'live' });
    S.me = me;
    const sess = me.sessions || [];
    if (!S.session || !sess.find(x => x.id === S.session)) S.session = (sess.find(x => x.is_default) || sess.find(x => x.status === 'active') || sess[0] || {}).id || null;
    renderShell();
    await Promise.all([loadBoard(), loadMaster().catch(e => console.warn(e))]);
    routeFromHash();
    passwordPrompt();
  } catch (e) { renderFatal(e); }
}
sb.auth.onAuthStateChange((ev) => {
  if (ev === 'SIGNED_OUT') { S.me = null; renderLogin(); }
  if (ev === 'PASSWORD_RECOVERY') S.pwRecovery = true;   // opened from a "reset password" email: ask for the new password once the app is up
});
/* set or change your password (first sign-in by email link, reset email, or from the menu) */
function setPassword(forced) {
  openModal(`<div class="mh"><h2>${forced === 'first' || forced === 'temp' ? 'Set your password' : 'Change password'}</h2>${forced === 'reset' || forced === 'temp' ? '' : '<button class="x" onclick="closeModal()">✕</button>'}</div>
   <div class="mb form">${forced === 'temp' ? '<p>You signed in with a temporary password. Please choose your own password now.</p>' : forced === 'first' ? '<p>Set a password once, then next time sign in with your Motion email + password — no email link needed.</p>' : forced === 'reset' ? '<p>Choose a new password for your Motion email.</p>' : ''}
    <label>New password (at least 8 characters)</label><input class="inp" id="np1" type="password" minlength="8" autocomplete="new-password">
    <label>Type it again</label><input class="inp" id="np2" type="password" minlength="8" autocomplete="new-password"></div>
   <div class="mf">${forced === 'first' ? '<button class="btn" id="nplater">Later</button>' : forced === 'reset' || forced === 'temp' ? '' : '<button class="btn" onclick="closeModal()">Cancel</button>'}<button class="btn pri" id="npok">Save password</button></div>`);
  if ($('#nplater')) $('#nplater').onclick = () => { try { sessionStorage.setItem('ct_pw_later', '1'); } catch (e) {} closeModal(); };
  $('#npok').onclick = async () => {
    const a = $('#np1').value, b2 = $('#np2').value;
    if (a.length < 8) return toast('Use at least 8 characters'); if (a !== b2) return toast('The two passwords do not match');
    $('#npok').disabled = true;
    const { error } = await sb.auth.updateUser({ password: a, data: { pw_set: true, pw_temp: false } });
    if (error) { $('#npok').disabled = false; return toast('⚠ ' + error.message, 5000); }
    S.pwRecovery = false; closeModal(); toast('Password saved — next time sign in with email + password');
  };
}
async function passwordPrompt() {
  if (S.pwRecovery) return setPassword('reset');
  const { data } = await sb.auth.getUser(); const u = data?.user; if (!u) return;
  if (u.user_metadata?.pw_temp) return setPassword('temp');
  let later = false; try { later = sessionStorage.getItem('ct_pw_later') === '1'; } catch (e) {}
  if (!u.user_metadata?.pw_set && !later) setPassword('first');
}

// an expired / already-used email link lands here with #error=…: explain it instead of a silent sign-in page
function linkError() {
  const h = new URLSearchParams((location.hash || '').replace(/^#/, ''));
  if (!h.get('error') && !h.get('error_code')) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return { type: 'err', text: 'That email link has expired or was already used (only the newest email works). Enter your email again to get a fresh code — typing the 6-digit code always works.' };
}
const LOGIN_HEAD = msg => `<img src="${C.logo}" alt="Motion" style="width:52px;height:52px;border-radius:12px;border:1px solid var(--line)">
   <h1>Academic Year Readiness Tower</h1><div class="mut small">Motion Education · sign in with your Motion (Zoho) email ID</div>
   ${msg ? `<div class="note ${msg.type || 'info'}" style="margin-top:12px">${esc(msg.text)}</div>` : ''}`;

function renderLogin(msg) {
  msg = msg || linkError();
  const back = location.origin + location.pathname;
  let mode = 'link'; try { mode = localStorage.getItem('ct_lmode') || 'link'; } catch (e) {}
  let last = ''; try { last = localStorage.getItem('ct_lemail') || ''; } catch (e) {}
  $('#root').innerHTML = `<div class="login"><div class="card">${LOGIN_HEAD(msg)}
   <div class="seg" style="margin-top:14px;width:100%;display:flex" id="lm"><button style="flex:1" type="button" data-m="in">Email + password</button><button style="flex:1" type="button" data-m="link">Email code</button></div>
   <form id="lf"><label>Your Motion email</label><input class="inp" id="em" type="email" required autocomplete="email" placeholder="name@motion.ac.in" value="${esc(last)}">
   <div id="pwb"><label>Password</label><input class="inp" id="pw" type="password" autocomplete="current-password"></div>
   <button class="btn pri" style="width:100%;margin-top:14px;padding:10px;justify-content:center" id="go">Sign in</button></form>
   <p class="mut small" id="lhelp" style="margin-top:12px"></p>
   <button class="btn sm" id="fp" type="button">Forgot / no password yet?</button></div></div>`;
  const help = { link: 'We email you a 6-digit code. Type it here and you are in. First time? Use this, then set a password for next time.',
    in: 'Sign in with your Motion email and the password you set. First time? Use “Email code”.' };
  const setMode = m => { mode = m; try { localStorage.setItem('ct_lmode', m); } catch (e) {}
    $('#lm').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.m === m));
    $('#pwb').hidden = m === 'link'; $('#pw').required = m === 'in'; $('#go').textContent = m === 'link' ? 'Email me a sign-in code' : 'Sign in';
    $('#lhelp').textContent = help[m]; $('#fp').hidden = m !== 'in'; };
  setMode(mode);
  $('#lm').onclick = e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); };
  const allowed = async em => { const chk = await rpc('ct_login_check', { p_email: em }).catch(() => ({ allowed: true }));
    if (!chk.allowed) renderLogin({ type: 'err', text: `${em} is not in Motion's Stakeholder Directory. Ask Ravindra to add you, then try again.` }); return chk.allowed; };
  $('#lf').onsubmit = async e => {
    e.preventDefault(); const em = $('#em').value.trim().toLowerCase(), pw = $('#pw').value; $('#go').disabled = true;
    try { localStorage.setItem('ct_lemail', em); } catch (x) {}
    try {
      if (mode === 'link') {
        if (!(await allowed(em))) return;
        const { error } = await sb.auth.signInWithOtp({ email: em, options: { shouldCreateUser: true, emailRedirectTo: back } }); if (error) throw error;
        return renderCode(em, 'email');
      }
      const { error } = await sb.auth.signInWithPassword({ email: em, password: pw });
      if (error) { if (/invalid login/i.test(error.message)) throw new Error('Email or password is not correct. No password yet? Use “Email code”, or “Forgot / no password yet?”.'); throw error; }
      boot();
    } catch (err) { loginErr(err); $('#go').disabled = false; }
  };
  $('#fp').onclick = async () => { const em = $('#em').value.trim().toLowerCase(); if (!em) return toast('Enter your email first');
    try { localStorage.setItem('ct_lemail', em); } catch (x) {}
    if (!(await allowed(em))) return;
    const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: back });
    if (error) return loginErr(error);
    renderCode(em, 'recovery'); };
}
function loginErr(err) {
  const m = /rate limit|too many|security purposes/i.test(err.message) ? 'Please wait a minute before asking for another email, then try again.' : err.message;
  toast('⚠ ' + m, 7000);
}
/* step 2: "email sent" — type the 6-digit code (works on any device, even if the link expired) */
function renderCode(em, type) {
  const back = location.origin + location.pathname;
  $('#root').innerHTML = `<div class="login"><div class="card">${LOGIN_HEAD()}
   <div class="sentbox"><div class="sbi">✉</div><div><b>Check your email</b><span>We sent a 6-digit ${type === 'recovery' ? 'password reset ' : ''}code to <b>${esc(em)}</b>. It can take a minute — check Spam too.</span></div></div>
   <form id="cf"><label>6-digit code from the email</label>
    <input class="inp codein" id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="••••••" required>
    <button class="btn pri" style="width:100%;margin-top:14px;padding:10px;justify-content:center" id="cgo">${type === 'recovery' ? 'Continue' : 'Sign in'}</button></form>
   <p class="mut small" style="margin-top:12px">Type the code from the <b>newest</b> email (a new code cancels older ones). Problem signing in? Ask Ravindra for a temporary password.</p>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><button class="btn sm" id="rs" type="button" disabled>Resend code</button><button class="btn sm" id="chg" type="button">Use a different email</button></div></div></div>`;
  const c = $('#code'); c.focus();
  c.oninput = () => { c.value = c.value.replace(/\D/g, '').slice(0, 6); if (c.value.length === 6) $('#cf').requestSubmit(); };
  let n = 60; const rs = $('#rs'); const tick = () => { if (!document.body.contains(rs)) return clearInterval(t); rs.disabled = n > 0; rs.textContent = n > 0 ? `Resend code (${n}s)` : 'Resend code'; n--; };
  const t = setInterval(tick, 1000); tick();
  rs.onclick = async () => { rs.disabled = true;
    const { error } = type === 'recovery' ? await sb.auth.resetPasswordForEmail(em, { redirectTo: back }) : await sb.auth.signInWithOtp({ email: em, options: { shouldCreateUser: true, emailRedirectTo: back } });
    if (error) { loginErr(error); rs.disabled = false; return; } toast('New code sent — use the newest email'); n = 60; };
  $('#chg').onclick = () => renderLogin();
  $('#cf').onsubmit = async e => { e.preventDefault(); const b = $('#cgo'); if (b.disabled) return; b.disabled = true;
    const { error } = await sb.auth.verifyOtp({ email: em, token: c.value.trim(), type });
    if (error) { b.disabled = false; c.select(); return toast(/expired|invalid/i.test(error.message) ? '⚠ That code is not right or has expired. Use the code from the newest email, or press Resend code. Still stuck? Ask Ravindra for a temporary password.' : '⚠ ' + error.message, 7000); }
    if (type === 'recovery') S.pwRecovery = true;
    boot(); };
}
function renderPending(me) {
  $('#root').innerHTML = `<div class="login"><div class="card"><img src="${C.logo}" alt="" style="width:44px;height:44px;border-radius:10px">
  <h1>Not in the team list yet</h1><p><b>${esc(me.email || '')}</b> is not in Motion's Stakeholder Directory, so the Readiness Tower cannot open for it. Ask Ravindra to add this email in the Master Sheet (Stakeholder Directory) — access opens automatically within a few minutes, then press “Check again”.</p>
  <button class="btn" onclick="boot()">Check again</button> <button class="btn" onclick="sb.auth.signOut()">Sign out</button></div></div>`;
}
function renderFatal(e) { $('#root').innerHTML = `<div class="login"><div class="card"><h1>Something went wrong</h1><div class="note err">${esc(e.message || e)}</div><button class="btn" onclick="location.reload()">Reload</button> <button class="btn" onclick="sb.auth.signOut()">Sign out</button></div></div>`; }

/* ---------- shell ---------- */
const NAV = [
  ['dashboard', 'Dashboard', 'dash'], ['tracker', 'Task Tracker', 'table'], ['mytasks', 'My Tasks', 'check'],
  ['centers', 'Study Centers', 'building'], ['people', 'People', 'people'],
  ['escalations', 'Follow-ups', 'flag', m => m.escalate || m.admin_login], ['reports', 'Reports', 'report'],
  ['activity', 'Activity & Audit', 'act', m => m.admin_login || m.view_all], ['admin', 'Administration', 'gear', m => m.admin_login || m.admin_master]
];
function navItems() { return NAV.filter(n => !n[3] || n[3](S.me)); }
function renderShell() {
  const m = S.me;
  $('#root').innerHTML = `<div class="app">
   <aside class="side"><div class="brand"><img src="${C.logo}" alt="Motion"><div class="bt"><b>Readiness Tower</b><span>Motion · Academic Year</span></div><button class="iconbtn colbtn" id="colside" title="Collapse menu" aria-label="Collapse menu"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg></button></div><div class="sres" id="sres" title="Drag to resize the menu · double-click to collapse"></div>
    <nav class="nav" id="nav"></nav>
    <div class="sidefoot">${avatar(m.name, 'lg')}<div class="who"><b>${esc(m.name)}</b><span>${m.sysadmin ? '<b class="sa">Super Admin</b> · ' : ''}${esc(ROLE_NAME[m.role] || m.role)}</span></div>
     <button class="iconbtn" id="cpw" title="Change password" aria-label="Change password"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="8" cy="15" r="4"/><path d="M10.8 12.2 20 3M16 7l3 3M14 9l2 2"/></svg></button>
     <button class="iconbtn" id="so" title="Sign out" aria-label="Sign out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/></svg></button></div></aside>
   <div class="main"><header class="top"><h1 id="ttl"></h1><div class="hslot" id="hslot"></div>
     <span class="sync" id="syncpill" title="Linked to the Study Center Master sheet"><i></i><span>Master Sheet</span></span>
     <span class="sp"></span>
     <select class="inp pill" id="sesssel" title="Academic session">${(m.sessions || []).map(s => `<option value="${s.id}" ${s.id === S.session ? 'selected' : ''}>${esc(s.name)}${s.status === 'closed' ? ' (archived)' : ''}</option>`).join('') || '<option>No session</option>'}</select>
     <button class="iconbtn bell" id="bell" title="Notifications">${icon('bell')}${m.unread ? `<i>${m.unread > 99 ? '99+' : m.unread}</i>` : ''}</button>
     <button class="iconbtn" id="rf" title="Refresh"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg></button></header>
    <main class="content" id="view"></main></div></div>
   <nav class="mbar" id="mbar"></nav>`;
  $('#sesssel').onchange = e => { S.session = e.target.value; S.sel.clear(); loadBoard(); };
  $('#so').onclick = () => sb.auth.signOut();
  $('#cpw').onclick = () => setPassword();
  $('#rf').onclick = async () => { await Promise.all([loadBoard(true), loadMaster().catch(errToast)]); if (['centers', 'people'].includes(S.view)) render(); };
  $('#bell').onclick = openInbox;
  sideSize(); drawNav(); paintSync();
}
/* menu width: drag the edge, double-click or the arrow to collapse to icons */
function sideSize(w) {
  const app = $('.app'); if (!app) return;
  if (w === undefined) w = +localStorage.getItem('ct_sw') || 248;
  w = Math.max(64, Math.min(380, w)); const narrow = w < 150; if (narrow) w = 68;
  app.style.setProperty('--sw', w + 'px'); app.classList.toggle('narrow', narrow); localStorage.setItem('ct_sw', w);
  const cb = $('#colside'); if (cb) { cb.title = narrow ? 'Expand menu' : 'Collapse menu'; }
  if (S.view === 'tracker' && typeof fitTable === 'function') fitTable();
  if (sideSize._wired) return; sideSize._wired = true;
  $('#colside').onclick = () => sideSize($('.app').classList.contains('narrow') ? (+localStorage.getItem('ct_sw_open') || 248) : (localStorage.setItem('ct_sw_open', parseInt(getComputedStyle($('.app')).getPropertyValue('--sw')) || 248), 64));
  const h = $('#sres');
  h.ondblclick = () => $('#colside').click();
  h.onmousedown = e => { e.preventDefault(); document.body.classList.add('resizing');
    const mv = ev => sideSize(ev.clientX); const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); document.body.classList.remove('resizing'); };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); };
}
function drawNav() {
  const overdueMine = S.board ? allTasks().filter(t => t.status === 'active' && t.owner === S.me.pid && t.elapsed > t.sla).length : 0;
  const html = navItems().map(([k, l, i]) => `<button data-v="${k}" title="${l}" ${S.view === k ? 'aria-current="page"' : ''}>${icon(i)}<span>${l}</span>${k === 'mytasks' && overdueMine ? `<span class="cnt">${overdueMine}</span>` : ''}</button>`).join('');
  $('#nav').innerHTML = html;
  const MAIN = ['centers', 'tracker', 'mytasks', 'dashboard'];
  $('#mbar').innerHTML = navItems().filter(n => MAIN.includes(n[0])).map(([k, l, i]) => `<button data-v="${k}" ${S.view === k ? 'aria-current="page"' : ''}>${icon(i)}<span>${l.split(' ').pop()}</span></button>`).join('');
  $('#mbar').insertAdjacentHTML('beforeend', `<button data-v="__more" ${!MAIN.includes(S.view) ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg><span>More</span></button>`);
  [$('#nav'), $('#mbar')].forEach(n => n.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.v === '__more') return openMore(); go(b.dataset.v); });
}
function openMore() {
  const m = S.me;
  openModal(`<div class="mh"><h2>Menu</h2><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb"><div class="morehead">${avatar(m.name, 'lg')}<div><b>${esc(m.name)}</b><span>${m.sysadmin ? 'Super Admin · ' : ''}${esc(ROLE_NAME[m.role] || m.role)}</span></div></div>
   <div class="moregrid">${navItems().map(([k, l, i]) => `<button class="tile" data-v="${k}">${icon(i)}<span>${l}</span></button>`).join('')}</div></div>
   <div class="mf"><button class="btn" id="mpw">Change password</button><button class="btn dang" id="mso">Sign out</button></div>`);
  $('#modal').querySelectorAll('.moregrid [data-v]').forEach(b => b.onclick = () => { closeModal(); go(b.dataset.v); });
  $('#mso').onclick = () => sb.auth.signOut();
  $('#mpw').onclick = () => { closeModal(); setTimeout(() => setPassword(), 50); };
}
function go(v, filters) {
  S.view = v; if (filters) { S.filters = filters; S.page = 0; }
  if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
  drawNav(); render();
}
function routeFromHash() {
  const h = location.hash.slice(1);
  if (h.startsWith('cs=')) { go('tracker'); openCenter(h.slice(3)); return; }
  if (navItems().find(n => n[0] === h)) return go(h);
  const started = rows().some(r => r.wf && r.wf !== 'not_started');
  go(!started ? 'centers' : S.me.role === 'ops_poc' || S.me.role === 'csm' || S.me.role === 'finance' ? 'mytasks' : 'dashboard');
}
window.addEventListener('hashchange', () => { if (S.me) routeFromHash(); });

async function loadBoard(manual) {
  if (!S.session) { S.board = { rows: [], people: {}, ctx: S.me }; render(); return; }
  S.loading = true;
  try {
    const y = window.scrollY, tw = $('.twrap'), ts = tw ? [tw.scrollTop, tw.scrollLeft] : null;
    S.board = await rpc('ct_board', { p_ds: S.ds, p_session: S.session });
    S.lastLoad = Date.now(); drawNav(); render();
    window.scrollTo(0, y); const tw2 = $('.twrap'); if (tw2 && ts) { tw2.scrollTop = ts[0]; tw2.scrollLeft = ts[1]; }
    if (manual) toast('Updated ' + fmt(new Date(), false));
    if (S.openCs) refreshDrawer();
  } catch (e) { errToast(e); } finally { S.loading = false; }
}
setInterval(() => { if (S.me && !document.hidden && !$('#modal').classList.contains('on') && Date.now() - S.lastLoad > 60000) loadBoard(); }, 15000);

function render() {
  const v = $('#view'); if (!v) return;
  const titles = { centers: 'Study Centers', people: 'People', dashboard: 'Dashboard', tracker: 'Task Tracker', mytasks: 'My Tasks', escalations: 'Follow-ups', reports: 'Reports & Export', activity: 'Activity & Audit', admin: 'Administration' };
  $('#ttl').textContent = titles[S.view] || ''; const hs = $('#hslot'); if (hs) hs.innerHTML = ''; $('.top').classList.toggle('tkm', S.view === 'tracker'); v.classList.toggle('wide', S.view === 'tracker'); if (S.view !== 'tracker' && typeof closeColPop === 'function') closeColPop();
  if (!S.board) { v.innerHTML = '<p class="mut">Loading…</p>'; return; }
  const fn = { centers: viewCenters, people: viewPeople, dashboard: viewDashboard, tracker: viewTracker, mytasks: viewMyTasks, escalations: viewEscalations, reports: viewReports, activity: viewActivity, admin: viewAdmin }[S.view];
  try { fn ? fn(v) : (v.innerHTML = ''); } catch (e) { console.error(e); v.innerHTML = `<div class="note err">${esc(e.message)}</div>`; }
}

/* ---------- modal / drawer ---------- */
function openModal(html, onclose) { $('#mbox').innerHTML = html; $('#modal').classList.add('on'); S._mclose = onclose; }
function closeModal() { $('#modal').classList.remove('on'); $('#mbox').innerHTML = ''; if (S._mclose) S._mclose(); S._mclose = null; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('#modal').classList.contains('on')) closeModal(); else closeDrawer(); } });
function closeDrawer() { $('#drawer').classList.remove('on'); $('#shade').classList.remove('on'); S.openCs = null; if (location.hash.startsWith('#cs=')) history.replaceState(null, '', '#' + S.view); }
$('#shade').onclick = closeDrawer;

async function openInbox() {
  try {
    const items = await rpc('ct_inbox', { p_ds: S.ds });
    openModal(`<div class="mh"><h2>Notifications</h2><span class="mut small">In-app inbox</span><button class="x" onclick="closeModal()">✕</button></div>
     <div class="mb">${S.me.pid ? '' : '<div class="note">Your login email is not in the Stakeholder Directory yet, so you have no personal inbox.</div>'}
     ${items.length ? items.map(i => `<div class="stg"><div class="hd"><span class="cap ${i.kind === 'escalation' ? 'info' : i.kind === 'reminder' ? 'ovd' : 'info'}">${esc(i.kind)}</span><b>${esc(i.subject || '')}</b>${i.read ? '' : '<span class="cap done">New</span>'}<span class="mut small" style="margin-left:auto">${fmt(i.at)}</span></div><div class="msgbody" style="margin-top:6px">${linkify(i.body)}</div></div>`).join('') : '<p class="mut">No notifications yet.</p>'}</div>`);
    if (S.me.unread) { await rpc('ct_inbox_read', { p_ds: S.ds }); S.me.unread = 0; const b = $('#bell i'); if (b) b.remove(); }
  } catch (e) { errToast(e); }
}
function linkify(s) { return esc(s).replace(/(https:\/\/[^\s]+)/g, u => `<a href="${u}" onclick="closeModal()">${u.includes('#') ? 'Open in Readiness Tower' : u}</a>`); }

/* ---------- task actions ---------- */
async function undoDone(taskId) {
  try { const r = await rpc('ct_undo_done', { p_ds: S.ds, p_task: taskId }); toast('Tick removed' + (r.next_steps_back_to_waiting ? ' · next step back to waiting' : ''), 3500); await loadBoard(); if (S.openCs) openCenter(S.openCs); }
  catch (e) { errToast(e); }
}
async function markDone(taskId, version, btn) {
  const t = allTasks().find(x => x.id === taskId); if (!t) return;
  openModal(`<div class="mh"><h2>Mark Done — ${esc(SN[t.stage])}</h2><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb form"><p><b>${esc(t.row.name)}</b> · ${esc(t.row.ctype)} · ${esc(t.row.session)}</p>
   ${t.status === 'waiting' ? `<div class="note info">This step is not open yet. You can still tick it — every step is independent.</div>` : ''}
   <p class="mut small">If you tick by mistake you can undo it for 10 minutes. Your name and the exact server time are recorded. The next stage owner is notified automatically${S.ds !== 'live' ? ' (simulated in ' + (S.ds === 'demo' ? 'demo' : 'test') + ' data — nothing is sent)' : ''}.</p>
   <label>Remarks (optional)</label><textarea class="inp" id="rmk" style="min-height:60px"></textarea>
   <label>Evidence link (optional)</label><input class="inp" id="evd" placeholder="https://…"></div>
   <div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="cdone">✓ Confirm Done</button></div>`, () => { if (btn) btn.checked = false; });
  $('#cdone').onclick = async () => {
    const b = $('#cdone'); b.disabled = true; b.textContent = 'Saving…';
    try {
      const r = await rpc('ct_complete', { p_ds: S.ds, p_task: taskId, p_version: version, p_remarks: $('#rmk').value.trim() || null, p_evidence: $('#evd').value.trim() || null });
      S._mclose = null; closeModal();
      toast(r.already ? r.message : `✓ ${SN[t.stage]} done` + (r.activated?.length ? ` · ${r.activated.length} next stage(s) activated and notified` : ''), 3500);
      await loadBoard();
    } catch (e) { errToast(e); b.disabled = false; b.textContent = '✓ Confirm Done'; if (/changed/i.test(e.message)) loadBoard(); }
  };
}
async function blockTask(taskId, blocked) {
  if (!blocked) { try { await rpc('ct_set_block', { p_ds: S.ds, p_task: taskId, p_blocked: false, p_reason: null }); toast('Blocker cleared'); loadBoard(); } catch (e) { errToast(e); } return; }
  openModal(`<div class="mh"><h2>Mark blocked</h2><button class="x" onclick="closeModal()">✕</button></div><div class="mb form">
   <div class="note">Blocked is information for management. It does <b>not</b> pause the SLA clock.</div><label>Reason</label><textarea class="inp" id="br"></textarea></div>
   <div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="bok">Save</button></div>`);
  $('#bok').onclick = async () => { try { await rpc('ct_set_block', { p_ds: S.ds, p_task: taskId, p_blocked: true, p_reason: $('#br').value.trim() }); closeModal(); toast('Marked blocked'); loadBoard(); } catch (e) { errToast(e); } };
}
async function reassignTask(taskId, stage) {
  const dept = DEPT[stage]; const roles = stage === 'FEES' ? ['csm', 'csm_manager'] : DEPT[stage] === 'Finance' ? ['finance'] : ['ops_poc', 'ops_manager'];
  const opts = Object.entries(S.board.people).filter(([id, p]) => roles.includes(p.role) && p.active).map(([id, p]) => `<option value="${id}">${esc(p.name)} (${id})</option>`).join('');
  openModal(`<div class="mh"><h2>Reassign ${esc(SN[stage])}</h2><button class="x" onclick="closeModal()">✕</button></div><div class="mb form">
   <p class="mut small">History is kept. The SLA clock continues from the original activation. If the task is actionable, the new owner is notified.</p>
   <label>New owner (${dept})</label><select class="inp" id="no">${opts}</select><label>Reason</label><textarea class="inp" id="nr" style="min-height:60px"></textarea></div>
   <div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="nok">Reassign</button></div>`);
  $('#nok').onclick = async () => { try { await rpc('ct_reassign', { p_ds: S.ds, p_task: taskId, p_new_owner: $('#no').value, p_reason: $('#nr').value.trim() }); closeModal(); toast('Reassigned'); loadBoard(); } catch (e) { errToast(e); } };
}
async function reopenTask(taskId, stage) {
  openModal(`<div class="mh"><h2>Reopen ${esc(SN[stage])}</h2><button class="x" onclick="closeModal()">✕</button></div><div class="mb form">
   <div class="note">Reopening makes this task actionable again with a fresh 4-working-hour SLA. Later stages that are open go back to “Waiting” and their owners get a correction message. Later stages already completed are flagged for review. Everything is recorded in the audit trail.</div>
   <label>Reason</label><textarea class="inp" id="rr"></textarea></div>
   <div class="mf"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="rok">Reopen</button></div>`);
  $('#rok').onclick = async () => { try { const r = await rpc('ct_reopen', { p_ds: S.ds, p_task: taskId, p_reason: $('#rr').value.trim() }); closeModal(); toast('Reopened · ' + r.downstream_affected + ' later stage(s) affected'); loadBoard(); } catch (e) { errToast(e); } };
}

/* ---------- center drawer ---------- */
async function openCenter(csId) {
  S.openCs = csId; history.replaceState(null, '', '#cs=' + csId);
  $('#drawer').classList.add('on'); $('#shade').classList.add('on');
  await refreshDrawer();
}
async function refreshDrawer() {
  const r = rows().find(x => x.cs_id === S.openCs);
  if (!r) { $('#dh').innerHTML = `<h2>Not available</h2><button class="x" onclick="closeDrawer()">✕</button>`; $('#db').innerHTML = '<p class="mut">This Study Center is not in your assigned list for the selected session.</p>'; return; }
  const ri = rowInfo(r), m = S.me;
  $('#dh').innerHTML = `<div style="min-width:0"><h2>${esc(r.name)}</h2><div class="mut small">${esc(r.code)} · ${esc(r.ctype)} · ${esc(r.tag)} · ${esc(r.session)}${r.session_status === 'closed' ? ' (archived, read-only)' : ''}</div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:6px"><div class="prog" style="width:140px"><i style="width:${ri.pct}%"></i></div><span class="small">${ri.done}/${ri.applicable} steps done</span>
    ${(m.escalate) && ri.active.length ? `<button class="btn sm" id="escthis">Send a follow-up</button>` : ''}</div></div><button class="x" onclick="closeDrawer()" aria-label="Close">✕</button>`;
  const ownersLine = `<div class="small mut" style="margin-bottom:10px">Ops POC: <b>${esc(pname(r.ops))}</b> · CSM: <b>${r.ctype === 'SIP' ? 'N/A (SIP)' : esc(pname(r.csm))}</b> · Finance: Royalty <b>${esc(pname(r.roy))}</b>, Admission Form <b>${esc(pname(r.kits))}</b>, Set 2 <b>${esc(pname(r.sets))}</b> · Set 1: Ops POC</div>`;
  const stg = STAGES.map(s => {
    const t = r.tasks[s]; if (!t) return `<div class="stg"><div class="hd"><b>${SN[s]}</b><span class="cap wait">Workflow not activated</span></div></div>`;
    const st = tstate(t);
    const preds = (S._detail?.preds || {})[s];
    let dl = '';
    if (t.na_marked) dl += `<dt>Not required</dt><dd>marked by <b>${esc(pname(t.completed_by))}</b> · ${fmtFull(t.completed_at)}${t.na_reason ? ' · “' + esc(t.na_reason) + '”' : ''}</dd>`;
    if (t.status !== 'na') {
      dl += `<dt>Owner</dt><dd>${esc(pname(t.owner))} <span class="mut">(${DEPT[s]})</span></dd>`;
      if (t.activated_at) dl += `<dt>Actionable since</dt><dd>${fmtFull(t.activated_at)}</dd><dt>Deadline</dt><dd>${fmtFull(t.due_at)}</dd>`;
      if (t.status === 'active') dl += `<dt>Working time</dt><dd>${dur(t.elapsed)} elapsed of ${dur(t.sla)} SLA${t.elapsed > t.sla ? ` · <b style="color:var(--r)">${dur(t.elapsed - t.sla)} beyond SLA</b>` : ` · ${dur(t.sla - t.elapsed)} left`}</dd>`;
      if (t.status === 'completed') dl += `<dt>Completed</dt><dd>${fmtFull(t.completed_at)} by <b>${esc(pname(t.completed_by))}</b>${t.completed_by !== t.owner ? ' <span class="cap info">backup</span>' : ''}</dd><dt>Working time taken</dt><dd>${dur(t.elapsed)} · ${t.elapsed <= t.sla ? '<span class="cap done">Within SLA</span>' : '<span class="cap ovd">SLA missed by ' + dur(t.elapsed - t.sla) + '</span>'}</dd>`;
      if (t.blocked) dl += `<dt>Blocker</dt><dd>${esc(t.block_reason)} <span class="mut">(SLA not paused)</span></dd>`;
      if (t.status === 'waiting') dl += `<dt>Waiting for</dt><dd>${esc(waitingFor(r, s))}</dd>`;
    }
    const can = t.can_done, isMgr = m.role === 'ops_manager' || m.sysadmin;
    const canReassign = t.status === 'active' || t.status === 'waiting' ? (m.sysadmin || (DEPT[s] === 'Operations' && m.role === 'ops_manager') || (DEPT[s] === 'Finance' && m.role === 'finance')) : false;
    const canBlock = t.status === 'active' && (t.owner === m.pid || ['ops_manager', 'management', 'finance'].includes(m.role) || m.sysadmin);
    const acts = [
      can ? `<button class="btn sm pri" onclick="markDone('${t.id}',${t.version})">✓ Mark Done</button>` : '',
      canBlock ? `<button class="btn sm" onclick="blockTask('${t.id}',${!t.blocked})">${t.blocked ? 'Clear blocker' : 'Mark blocked'}</button>` : '',
      canReassign ? `<button class="btn sm" onclick="reassignTask('${t.id}','${s}')">Reassign</button>` : '',
      t.can_undo ? `<button class="btn sm" onclick="undoDone('${t.id}')">↶ Undo tick</button>` : '',
      s === 'WEB' && t.can_na ? `<button class="btn sm" onclick="setNA('${t.id}',${!t.na_marked},'${esc(r.name).replace(/'/g, '')}')">${t.na_marked ? 'Undo N/A' : 'Mark N/A (not required)'}</button>` : '',
      t.status === 'completed' && isMgr ? `<button class="btn sm" onclick="reopenTask('${t.id}','${s}')">Reopen</button>` : '',
      t.status === 'active' && m.escalate ? `<button class="btn sm" onclick="escalate(['${t.id}'])">Follow up</button>` : ''
    ].join('');
    return `<div class="stg"><div class="hd"><b>${SN[s]}</b>${capHtml(t)}</div>${dl ? `<dl>${dl}</dl>` : ''}${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;
  }).join('');
  $('#db').innerHTML = ownersLine + stg + `<h3 style="margin:16px 0 8px;font-size:14px">Timeline</h3><div id="tl" class="mut small">Loading…</div><h3 style="margin:16px 0 8px;font-size:14px">Messages</h3><div id="msgs" class="mut small">Loading…</div>`;
  if ($('#escthis')) $('#escthis').onclick = () => escalate(ri.active.map(s => r.tasks[s].id));
  try {
    const d = await rpc('ct_task_detail', { p_ds: S.ds, p_cs: r.cs_id });
    const evName = { workflow_activated: 'Workflow activated', activated: 'became actionable', completed: 'completed', reopened: 'reopened', reassigned: 'reassigned', blocked: 'marked blocked', unblocked: 'blocker cleared', deactivated: 'returned to waiting', review_flagged: 'flagged for review', escalated: 'escalated' };
    $('#tl').innerHTML = d.events.length ? '<div class="tl">' + d.events.slice().reverse().map(e => {
      const who = e.actor ? pname(e.actor) : (e.login === 'demo-seed' ? 'Demo history' : 'System');
      let extra = '';
      if (e.event === 'completed') extra = ` · ${dur(e.detail?.working_minutes)} working time${e.detail?.within_sla ? ' (within SLA)' : ' (SLA missed)'}${e.detail?.remarks ? ' · “' + esc(e.detail.remarks) + '”' : ''}${e.detail?.evidence ? ` · <a href="${esc(e.detail.evidence)}" target="_blank" rel="noopener">evidence</a>` : ''}`;
      if (e.event === 'activated') extra = ` · owner ${esc(pname(e.to))} · due ${fmt(e.detail?.due_at)}`;
      if (e.event === 'reassigned') extra = ` · ${esc(pname(e.from))} → ${esc(pname(e.to))} · ${esc(e.detail?.reason || '')}`;
      if (['reopened', 'blocked', 'deactivated', 'review_flagged'].includes(e.event)) extra = ' · ' + esc(e.detail?.reason || '');
      if (e.event === 'escalated') extra = ` · ${esc(e.detail?.channel || '')}${e.detail?.follow_up ? ' (follow-up)' : ''}`;
      return `<div class="e"><b>${e.stage ? esc(SN[e.stage]) + ' ' : ''}${evName[e.event] || e.event}</b>${['completed', 'reopened', 'reassigned', 'blocked', 'unblocked', 'escalated'].includes(e.event) ? ' by ' + esc(who) : ''}${extra}<br><span>${fmtFull(e.at)}</span></div>`;
    }).join('') + '</div>' : 'No events yet.';
    const stl = { simulated: ['info', 'Simulated (demo/test)'], test_hold: ['ovd', 'Held — channel not live'], queued: ['ok', 'Queued'], sending: ['ok', 'Sending'], sent: ['done', 'Sent'], delivered: ['done', 'Delivered'], failed: ['crit', 'Failed'], no_contact: ['crit', 'No contact on file'], cancelled: ['wait', 'Cancelled'] };
    $('#msgs').innerHTML = d.messages.length ? d.messages.slice(0, 30).map(o => `<div class="li"><div class="t"><b>${esc(o.subject || o.kind)}</b><span>${esc(o.channel)} → ${esc(pname(o.to))} · ${fmt(o.at)}</span></div><span class="cap ${stl[o.status]?.[0] || 'ok'}">${stl[o.status]?.[1] || o.status}</span></div>`).join('') : 'No messages yet.';
  } catch (e) { $('#tl').textContent = e.message; }
}
function waitingFor(r, s) {
  const sip = r.ctype === 'SIP', deps = { PROG: ['WEB'], ROY: sip ? [] : ['PROG'], KITS: sip ? [] : ['PROG'], SETS: sip ? [] : ['PROG'], ORDER: ['KITS', 'SETS'] }[s] || [];
  const open = deps.flatMap(d => r.tasks[d]?.na_marked ? [] : [d]).filter(d => r.tasks[d] && !['completed', 'na'].includes(r.tasks[d].status));
  return open.length ? open.map(d => SN[d]).join(' and ') : 'Previous stage';
}

/* ---------- escalation (one-click, sends through the server — never opens WhatsApp/email apps) ---------- */
async function escalate(taskIds) {
  if (!taskIds.length) return toast('Select tasks that are actionable');
  let pv;
  try { pv = await rpc('ct_escalation_preview', { p_ds: S.ds, p_tasks: taskIds }); } catch (e) { return errToast(e); }
  if (!pv.messages.length) return toast('None of the selected tasks is still actionable — nothing to escalate.');
  const ch = pv.channels || {}, isLive = S.ds === 'live';
  const emailOk = !isLive || (ch.email?.live && ch.email?.configured), waOk = !isLive || (ch.whatsapp?.live && ch.whatsapp?.configured);
  let chan = emailOk && waOk ? 'both' : emailOk ? 'email' : waOk ? 'whatsapp' : null;
  const edits = {};
  const body = () => pv.messages.map((m, i) => `<div class="stg" data-r="${esc(m.recipient_id)}"><div class="hd"><b>To: ${esc(m.recipient_name)}</b><span class="cap info">${m.count} task${m.count > 1 ? 's' : ''}</span>
     ${m.recent_escalations ? '<span class="cap ok">Followed up in last 24h</span>' : ''}<span class="mut small" style="margin-left:auto">${esc(m.email || 'no email on file')} · ${esc(m.whatsapp || 'no WhatsApp on file')}</span></div>
     <div class="form"><label>Email subject (no CC)</label><input class="inp" data-f="subject" value="${esc(m.subject)}">
     <label>Email body</label><textarea class="inp" data-f="email_body" style="min-height:150px">${esc(m.email_body)}</textarea>
     <label>WhatsApp message</label><textarea class="inp" data-f="wa_body" style="min-height:90px">${esc(m.wa_body)}</textarea></div></div>`).join('');
  openModal(`<div class="mh"><h2>Follow-up preview</h2><span class="mut small">${pv.actionable} actionable task(s) · ${pv.messages.length} private message(s), one per owner${pv.omitted ? ` · ${pv.omitted} completed task(s) omitted` : ''}</span><button class="x" onclick="closeModal()">✕</button></div>
   <div class="mb">${!isLive ? `<div class="note info"><b>${S.ds === 'demo' ? 'Demo data' : 'Test sandbox'} — Test mode.</b> Clicking Send records the escalation and shows simulated delivery. No real email or WhatsApp message is sent from sample records.</div>` : ''}
   ${isLive && (!emailOk || !waOk) ? `<div class="note err">${!emailOk ? 'Zoho Mail sending is not set up yet. ' : ''}${!waOk ? 'WhatsApp Business API sending is not set up yet. ' : ''}Unavailable channels are disabled. Setup: Administration › Notifications.</div>` : ''}
   ${body()}</div>
   <div class="mf"><span class="mut small" id="escst" style="margin-right:auto"></span><div class="seg" id="chs"><button data-c="email" ${emailOk ? '' : 'disabled'}>Email</button><button data-c="whatsapp" ${waOk ? '' : 'disabled'}>WhatsApp</button><button data-c="both" ${emailOk && waOk ? '' : 'disabled'}>Both</button></div>
   <button class="btn" onclick="closeModal()">Cancel</button><button class="btn pri" id="escgo" ${chan ? '' : 'disabled'}>Send</button></div>`);
  const setCh = c => { chan = c; $('#chs').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === c)); $('#escgo').textContent = c === 'both' ? 'Send Email + WhatsApp' : c === 'email' ? 'Send Email' : 'Send WhatsApp'; };
  if (chan) setCh(chan);
  $('#chs').onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) setCh(b.dataset.c); };
  const send = async (followUp) => {
    $('#mbox').querySelectorAll('[data-r]').forEach(box => { const r = box.dataset.r; edits[r] = {}; box.querySelectorAll('[data-f]').forEach(f => edits[r][f.dataset.f] = f.value); });
    const b = $('#escgo'); b.disabled = true; b.textContent = 'Sending…'; $('#escst').textContent = 'Sending through the server…';
    try {
      const r = await rpc('ct_escalation_send', { p_ds: S.ds, p_tasks: taskIds, p_channel: chan, p_edits: edits, p_expected: pv.actionable, p_follow_up: !!followUp });
      if (!r.ok) {
        if (r.status === 'duplicate') { $('#escst').innerHTML = `<span style="color:var(--a)">⚠ ${esc(r.message)}</span> <button class="btn sm" id="fu">Send as follow-up</button>`; $('#fu').onclick = () => send(true); b.disabled = false; setCh(chan); return; }
        $('#escst').innerHTML = `<span style="color:var(--r)">${esc(r.message)}</span>`; b.disabled = false; setCh(chan); return;
      }
      const lbl = { simulated: 'Simulated ✓', test_hold: 'Held (channel not live)', queued: 'Queued for sending', sent: 'Sent', delivered: 'Delivered', failed: 'Failed', no_contact: 'No contact on file' };
      $('#mbox .mb').innerHTML = `<div class="note ${r.deliveries.some(d => ['failed', 'no_contact', 'test_hold'].includes(d.status)) ? '' : 'ok'}"><b>Follow-up #${r.escalation_id} recorded.</b> ${r.omitted ? r.omitted + ' task(s) were already completed and left out.' : ''}</div>
        <table class="tbl"><tr><th>Recipient</th><th>Channel</th><th>Status</th></tr>${r.deliveries.map(d => `<tr><td>${esc(pname(d.recipient))}</td><td>${esc(d.channel)}</td><td><span class="cap ${d.status === 'simulated' ? 'info' : ['failed', 'no_contact'].includes(d.status) ? 'crit' : d.status === 'test_hold' ? 'ovd' : 'done'}">${lbl[d.status] || d.status}</span></td></tr>`).join('')}</table>`;
      $('#mbox .mf').innerHTML = `<button class="btn pri" onclick="closeModal()">Done</button>`;
      S.sel.clear(); loadBoard();
    } catch (e) { errToast(e); b.disabled = false; setCh(chan); $('#escst').textContent = ''; }
  };
  $('#escgo').onclick = () => send(false);
}

/* ---------- export ---------- */
function exportRows(list, kind) {
  const data = list.map(r => {
    const ri = rowInfo(r), o = { 'Study Center Type': r.ctype, 'Study Center Tag (New/Old)': r.tag, 'Study Center Code': r.code, 'Study Center Name': r.name, 'State': r.state || '', 'Session': r.session };
    const st = typeof stepsOf === 'function' ? stepsOf(r) : { done: ri.done, total: ri.applicable }; o['Steps done'] = st.done + '/' + st.total;
    for (const s of STAGES) { const t = r.tasks[s]; o[SN[s]] = !t ? 'Not activated' : t.na_marked ? 'N/A (not required)' : t.status === 'na' ? 'N/A' : t.status === 'waiting' ? 'Waiting' : t.status === 'completed' ? 'Done' : agingLabel(t.elapsed, t.sla) === 'Within SLA' ? 'Action required' : agingLabel(t.elapsed, t.sla); o[SN[s] + ' — owner'] = t?.owner ? pname(t.owner) : ''; o[SN[s] + ' — completed (IST)'] = t?.completed_at ? fmtFull(t.completed_at) : ''; o[SN[s] + ' — completed by'] = t?.completed_by ? pname(t.completed_by) : ''; }
    Object.assign(o, { 'Ops POC': pname(r.ops), 'CSM': r.ctype === 'SIP' ? 'N/A' : pname(r.csm), 'Royalty — days after Program Creation': (typeof royDays === 'function' && royDays(r) && !royDays(r).sip) ? royDays(r).days : '', 'Active stage(s)': ri.active.map(s => SN[s]).join(', '), 'Current owner(s)': ri.owners.map(pname).join(', '), 'Pending (working)': ri.active.length ? agingLabel(ri.maxEl, 240) : '', 'Last update': r.last_update ? fmtFull(r.last_update) : '', 'Open escalations': r.open_escalations });
    return o;
  });
  const ws = XLSX.utils.json_to_sheet(data), wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Tracker');
  const name = `Readiness_Tower_${S.ds}_${new Date().toISOString().slice(0, 10)}.${kind}`;
  XLSX.writeFile(wb, name, { bookType: kind });
}

// boot() is called at the end of master.js (last script)
