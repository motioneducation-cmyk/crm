/* Motion Infra 360° portal: sign-in, access requests, roles, team management, notifications, private file links, DXF import */
window.PORTAL = (() => {
  const CFG = window.MBP_CONFIG;
  const SB = window.SB = supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ROLE_NAMES = { ho_admin: 'HO admin', ho: 'Motion HO', spoc: 'SPOC', centre: 'Study centre', pending: 'Awaiting approval', disabled: 'Disabled' };
  const P = { profile: null, ROLE_NAMES };

  /* ---------- full-page screens ---------- */
  const gate = html => { let g = document.getElementById('gate'); if (!g) { g = document.createElement('div'); g.id = 'gate'; document.body.append(g); } g.innerHTML = `<div class="gate-card"><div class="brand" style="margin-bottom:18px"><img src="${MBP.LOGO}" alt="Motion"><div><b>Motion Infra 360°</b><span>Study centre infrastructure portal</span></div></div>${html}</div>`; g.hidden = false; return g; };
  const ungate = () => { const g = document.getElementById('gate'); if (g) g.hidden = true; };
  const msg = (g, t, bad) => { const m = g.querySelector('.gmsg'); m.textContent = t; m.className = 'gmsg banner' + (bad ? ' warn' : ''); m.hidden = !t; };

  function loginScreen(tab = 'in') {
    const g = gate(`<div class="seg" id="gt" style="margin-bottom:16px"><button data-t="in" aria-pressed="${tab === 'in'}">Sign in</button><button data-t="up" aria-pressed="${tab === 'up'}">Request access</button></div>
      <form id="gf">${tab === 'up' ? '<label class="f">Full name<input name="name" required autocomplete="name"></label>' : ''}
      <label class="f">Email<input name="email" type="email" required autocomplete="email"></label>
      <label class="f">Password<input name="password" type="password" required minlength="8" autocomplete="${tab === 'up' ? 'new-password' : 'current-password'}"></label>
      ${tab === 'up' ? '<label class="f">Study centre / team <small>so HO can give you the right access</small><input name="org" placeholder="e.g. Jaipur study centre, or Motion HO – Operations"></label>' : ''}
      <div class="gmsg banner" hidden></div>
      <button class="btn p" style="width:100%;justify-content:center;margin-top:14px">${tab === 'up' ? 'Request access' : 'Sign in'}</button></form>
      ${tab === 'in' ? '<button class="btn q sm" id="gfp" style="margin-top:10px">Forgot password?</button>' : '<p class="mut sm">Motion HO reviews every request. You get access only to your own study centre.</p>'}`);
    g.querySelector('#gt').onclick = e => { const b = e.target.closest('button'); if (b) loginScreen(b.dataset.t); };
    g.querySelector('#gf').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target), btn = e.target.querySelector('button'); btn.disabled = true; msg(g, '');
      try {
        if (tab === 'up') {
          const { data, error } = await SB.auth.signUp({ email: f.get('email').trim(), password: f.get('password'), options: { data: { name: f.get('name').trim(), org: (f.get('org') || '').trim() }, emailRedirectTo: location.origin + location.pathname } });
          if (error) throw error;
          if (!data.session) { msg(g, 'Request sent. Check your email to confirm, then sign in. Motion HO will approve your access.'); btn.disabled = false; return; }
        } else {
          const { error } = await SB.auth.signInWithPassword({ email: f.get('email').trim(), password: f.get('password') });
          if (error) throw error;
        }
      } catch (err) { msg(g, /Invalid login/i.test(err.message) ? 'Email or password is incorrect' : err.message, true); btn.disabled = false; } };
    const fp = g.querySelector('#gfp'); if (fp) fp.onclick = async () => { const em = g.querySelector('[name=email]').value.trim(); if (!em) { msg(g, 'Type your email above first', true); return; }
      const { error } = await SB.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname }); msg(g, error ? error.message : 'Password reset link sent to ' + em, !!error); };
  }
  function newPasswordScreen() {
    const g = gate(`<h3>Set a new password</h3><form id="np"><label class="f">New password<input name="p" type="password" minlength="8" required autocomplete="new-password"></label><div class="gmsg banner" hidden></div><button class="btn p" style="margin-top:12px">Save password</button></form>`);
    g.querySelector('#np').onsubmit = async e => { e.preventDefault(); const { error } = await SB.auth.updateUser({ password: new FormData(e.target).get('p') }); if (error) msg(g, error.message, true); else { history.replaceState(null, '', location.pathname); start(); } };
  }
  function pendingScreen(p) {
    const g = gate(`<h3>Access requested</h3><p>Hi ${esc(p.name || p.email)}, your request is with Motion HO. You'll get access to your study centre once it is approved. This page updates by itself.</p>
      <div class="kv"><b>Email</b><span>${esc(p.email)}</span><span></span><b>Status</b><span>${esc(ROLE_NAMES[p.role])}</span><span></span></div>
      <div class="row" style="margin-top:14px"><button class="btn" id="gr">Check again</button><button class="btn q" id="go">Sign out</button></div>`);
    g.querySelector('#gr').onclick = () => location.reload(); g.querySelector('#go').onclick = signOut;
    SB.channel('me').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: 'id=eq.' + p.id }, () => location.reload()).subscribe();
  }
  async function signOut() { await SB.auth.signOut(); location.hash = ''; location.reload(); }

  /* ---------- start ---------- */
  let started = false;
  async function start() {
    if (location.hash.includes('type=recovery')) return newPasswordScreen();
    const { data: { session } } = await SB.auth.getSession();
    if (!session) return loginScreen();
    let { data: prof, error } = await SB.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    if (error || !prof) { gate(`<h3>Could not load your profile</h3><p class="mut">${esc(error ? error.message : 'Profile missing')}</p><button class="btn" onclick="location.reload()">Try again</button>`); return; }
    P.profile = prof;
    if (prof.role === 'pending' || prof.role === 'disabled') return pendingScreen(prof);
    gate('<div class="empty"><b>Loading Motion Infra 360°…</b>Fetching standards and your centres</div>');
    const { data: content, error: ce } = await SB.from('content').select('key,data');
    if (ce) { gate(`<h3>Could not load standards</h3><p class="mut">${esc(ce.message)}</p>`); return; }
    content.forEach(r => { if (r.key === 'STD') window.STD = r.data; else MBP[r.key] = r.data; });
    APP.role = ['ho_admin', 'ho'].includes(prof.role) ? 'ho' : 'centre';
    if (APP.role !== 'ho' && prof.centres.length && !prof.centres.includes(APP.centre)) APP.setCentre(prof.centres[0]);
    if (started) return; started = true;
    ungate(); meBox(); APP.render();
    await STORE.init(); APP.render(); bell();
  }
  SB.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') newPasswordScreen(); if (ev === 'SIGNED_IN' && !started) start(); });

  /* ---------- sidebar identity ---------- */
  function meBox() {
    const p = P.profile, r = document.getElementById('role');
    r.outerHTML = `<div class="who"><div class="av">${esc((p.name || p.email).slice(0, 1).toUpperCase())}</div><div style="min-width:0"><b>${esc(p.name || p.email)}</b><span>${esc(ROLE_NAMES[p.role])}${p.role === 'centre' || p.role === 'spoc' ? ' · ' + p.centres.length + ' centre' + (p.centres.length === 1 ? '' : 's') : ''}</span></div><button class="btn sm q" id="so" title="Sign out">Sign out</button></div>`;
    document.getElementById('so').onclick = signOut;
  }

  /* ---------- notifications ---------- */
  const seenKey = () => 'mbp-seen-' + P.profile.id;
  function bell() {
    let b = document.getElementById('bell');
    if (!b) { b = document.createElement('button'); b.id = 'bell'; b.className = 'bell'; b.setAttribute('aria-label', 'Notifications'); document.querySelector('.top').append(b); b.onclick = openBell; }
    const seen = +(localStorage.getItem(seenKey()) || 0), n = STORE.list('activity', a => a.at > seen && a.by !== P.profile.id).length;
    b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>${n ? `<i>${n > 99 ? '99+' : n}</i>` : ''}`;
    const t = document.title.replace(/^\(\d+\+?\) /, ''); document.title = n ? `(${n}) ${t}` : t;
  }
  function openBell() {
    const seen = +(localStorage.getItem(seenKey()) || 0), l = STORE.list('activity').slice(-40).reverse();
    UI.drawer('Notifications', 'Updates on the centres you can access', `<div class="list">${l.map(a => { const c = a.centreId && STORE.get('centres', a.centreId); return `<div class="li"${a.at > seen && a.by !== P.profile.id ? ' style="box-shadow:inset 3px 0 0 var(--tint)"' : ''}>${UI.cap(a.role === 'centre' ? 'doc' : 'tint', a.role === 'centre' ? 'Centre' : 'HO')}<div><b style="font-weight:500">${esc(a.text)}</b><p>${c ? esc(c.name) + ' · ' : ''}${a.byName ? esc(a.byName) + ' · ' : ''}${UI.dtime(a.at)}</p></div><span></span></div>`; }).join('') || '<p class="mut">Nothing yet</p>'}</div>`);
    localStorage.setItem(seenKey(), Date.now()); bell();
  }
  STORE.on(() => { if (P.profile && document.getElementById('bell')) bell(); });

  /* ---------- private file links: sb:<path> → short-lived signed URL ---------- */
  const cache = {}; let pend = new Set(), timer = null;
  async function flush() {
    const paths = [...pend]; pend = new Set(); timer = null; if (!paths.length) return;
    const { data } = await SB.storage.from('files').createSignedUrls(paths, 3600);
    (data || []).forEach(d => { if (d.signedUrl) cache[d.path] = { url: d.signedUrl, exp: Date.now() + 3300e3 }; });
    resolveAll();
  }
  function resolveAll(root = document) {
    root.querySelectorAll('[src^="sb:"],[href^="sb:"]').forEach(el => { const attr = el.hasAttribute('src') && el.getAttribute('src').startsWith('sb:') ? 'src' : 'href', p = el.getAttribute(attr).slice(3), c = cache[p];
      if (c && c.exp > Date.now()) el.setAttribute(attr, c.url); else { pend.add(p); if (!timer) timer = setTimeout(flush, 30); } });
  }
  new MutationObserver(() => resolveAll()).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'href'] });

  /* ---------- team & access (HO admin) ---------- */
  APP.views.team = async v => {
    if (P.profile.role !== 'ho_admin') { v.innerHTML = '<div class="empty card"><b>HO admins only</b></div>'; return; }
    v.innerHTML = '<div class="empty">Loading team…</div>';
    const { data: ppl, error } = await SB.from('profiles').select('*').order('created_at', { ascending: false });
    if (error) { v.innerHTML = `<div class="banner warn">${esc(error.message)}</div>`; return; }
    const f = APP.teamF || 'All', l = ppl.filter(p => f === 'All' || (f === 'Pending' ? p.role === 'pending' : f === 'HO' ? /ho/.test(p.role) : f === 'Centres' ? /spoc|centre/.test(p.role) : true));
    const cn = id => { const c = STORE.get('centres', id); return c ? c.name : id; };
    v.innerHTML = `<div class="row" style="margin-bottom:14px"><div class="chips" id="tf">${['All', 'Pending', 'HO', 'Centres'].map(x => `<button data-f="${x}" aria-pressed="${f === x}">${x}${x === 'Pending' ? ' · ' + ppl.filter(p => p.role === 'pending').length : ''}</button>`).join('')}</div><span class="sp"></span><button class="btn" id="inv">How to add people</button></div>
      <div class="card scroll"><table class="tbl"><thead><tr><th>Person</th><th>Role</th><th>Centres</th><th>Requested</th></tr></thead><tbody>${l.map(p => `<tr class="click" data-p="${p.id}"><td><b>${esc(p.name || '—')}</b><div class="mut sm">${esc(p.email)}</div></td><td>${UI.cap(p.role === 'pending' ? 'warn' : /ho/.test(p.role) ? 'tint' : p.role === 'disabled' ? 'grey' : 'doc', ROLE_NAMES[p.role])}</td><td class="sm">${/ho/.test(p.role) ? 'All centres' : p.centres.map(cn).map(esc).join(', ') || '<span class="mut">None</span>'}</td><td>${UI.date(new Date(p.created_at).getTime())}</td></tr>`).join('')}</tbody></table></div>`;
    v.querySelector('#tf').onclick = e => { const b = e.target.closest('button'); if (b) { APP.teamF = b.dataset.f; APP.views.team(v); } };
    v.querySelector('#inv').onclick = () => UI.drawer('Adding people', '', `<ol style="padding-left:18px;display:grid;gap:8px"><li>Send them this link: <b>${esc(location.origin + location.pathname)}</b></li><li>They click <b>Request access</b> and create a password.</li><li>Their request appears here under <b>Pending</b>. Open it, choose the role and their study centre(s), and save. They get in straight away.</li></ol><div class="row"><a class="btn p" href="${esc('https://wa.me/?text=' + encodeURIComponent('Motion Infra 360° portal: please open ' + location.origin + location.pathname + ' and click Request access. I will approve it.'))}" target="_blank" rel="noopener">Share on WhatsApp</a></div>`);
    v.querySelectorAll('[data-p]').forEach(r => r.onclick = () => personDrawer(ppl.find(p => p.id === r.dataset.p), v));
  };
  function personDrawer(p, v) {
    const all = STORE.list('centres').sort((a, b) => a.name.localeCompare(b.name)), sel = new Set(p.centres);
    UI.drawer(p.name || p.email, esc(p.email), `<label class="f">Name<input id="pn" value="${esc(p.name || '')}"></label>
      <label class="f" style="margin-top:10px">Role<select id="pr">${Object.entries(ROLE_NAMES).map(([k, n]) => `<option value="${k}"${p.role === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <p class="mut sm">HO admin: everything + team. Motion HO: all centres, approvals, verification. SPOC and Study centre: only the centres ticked below.</p>
      <div class="sec">Centre access · <span id="pc">${sel.size}</span></div><input id="ps" placeholder="Search centres">
      <div class="list" id="pl" style="max-height:340px;overflow:auto;margin-top:8px">${all.map(c => `<label class="li" style="grid-template-columns:auto 1fr;cursor:pointer" data-n="${esc(c.name.toLowerCase())}"><input type="checkbox" value="${esc(c.id)}"${sel.has(c.id) ? ' checked' : ''}><span>${esc(c.name)}${c.spoc ? ` <small class="mut">· ${esc(c.spoc)}</small>` : ''}</span></label>`).join('')}</div>
      <div class="row" style="margin-top:14px"><button class="btn p" id="psv">Save access</button></div>`, b => {
      b.querySelector('#ps').oninput = e => { const t = e.target.value.toLowerCase(); b.querySelectorAll('#pl [data-n]').forEach(x => x.hidden = !x.dataset.n.includes(t)); };
      b.querySelector('#pl').onchange = () => { b.querySelector('#pc').textContent = b.querySelectorAll('#pl input:checked').length; };
      b.querySelector('#psv').onclick = () => UI.guard(async () => {
        const upd = { name: b.querySelector('#pn').value.trim(), role: b.querySelector('#pr').value, centres: [...b.querySelectorAll('#pl input:checked')].map(i => i.value) };
        const { error } = await SB.from('profiles').update(upd).eq('id', p.id); if (error) throw error;
        STORE.log(`Access updated for ${upd.name || p.email}: ${ROLE_NAMES[upd.role]}`, null, 'ho'); UI.close(); APP.views.team(v); }, 'Access saved');
    });
  }

  /* ---------- DXF floor-plan reading (free, in the browser) ---------- */
  const KIND = [[/class|lecture|\bcr\b/i, 'cls'], [/recep|waiting|lobby/i, 'rec'], [/counsel/i, 'cc'], [/director|md\b|owner/i, 'dir'], [/manager|\bcm\b/i, 'cm'], [/market/i, 'mkt'], [/faculty|staff/i, 'fac'], [/board ?room|meeting|conference/i, 'brd'], [/lab|computer/i, 'lab'], [/doubt/i, 'dbt'], [/self|study|library/i, 'ssr'], [/girl|ladies|female/i, 'wcg'], [/boy|gents|male|toilet|wash|wc|urinal/i, 'wcb'], [/pantry|store|kitchen/i, 'pan'], [/corridor|passage|lobby/i, 'cor']];
  P.readDXF = async file => {
    const txt = await file.text(), dxf = new window.DxfParser().parseSync(txt);
    const ins = dxf.header && dxf.header.$INSUNITS, toFt = { 1: 1 / 12, 2: 1, 4: 1 / 304.8, 5: 1 / 30.48, 6: 3.28084 }[ins];
    const polys = [], texts = [];
    (dxf.entities || []).forEach(e => {
      if ((e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') && e.vertices && e.vertices.length >= 4 && (e.shape || e.closed || Math.hypot(e.vertices[0].x - e.vertices.at(-1).x, e.vertices[0].y - e.vertices.at(-1).y) < 1e-6)) {
        const xs = e.vertices.map(p => p.x), ys = e.vertices.map(p => p.y); polys.push({ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), layer: e.layer || '' }); }
      if ((e.type === 'TEXT' || e.type === 'MTEXT') && e.text) { const p = e.startPoint || e.position || {}; texts.push({ t: e.text.replace(/\\P|\\[A-Za-z][^;]*;|[{}]/g, ' ').trim(), x: p.x, y: p.y }); }
    });
    if (!polys.length) throw new Error('No closed room outlines (polylines) found in this DXF');
    const area = p => (p.x1 - p.x0) * (p.y1 - p.y0); polys.sort((a, b) => area(b) - area(a));
    const outer = polys[0], spanW = outer.x1 - outer.x0, spanD = outer.y1 - outer.y0;
    const k = toFt || (spanW > 2000 ? 1 / 304.8 : spanW > 300 ? 1 / 12 : 1);
    const W = Math.round(spanW * k * 2) / 2, D = Math.round(spanD * k * 2) / 2, rooms = [], seen = new Set();
    polys.slice(1).forEach(p => {
      const w = (p.x1 - p.x0) * k, d = (p.y1 - p.y0) * k; if (w < 3 || d < 3 || w * d > W * D * .7) return;
      const key = [p.x0, p.y0, p.x1, p.y1].map(n => Math.round(n)).join(); if (seen.has(key)) return; seen.add(key);
      const label = texts.filter(t => t.x >= p.x0 && t.x <= p.x1 && t.y >= p.y0 && t.y <= p.y1).map(t => t.t).join(' ').trim();
      const kind = (KIND.find(([re]) => re.test(label + ' ' + p.layer)) || [])[1] || (w * d >= 300 ? 'cls' : 'pan');
      rooms.push({ id: STORE.uid('r'), t: kind, name: label.slice(0, 40) || ROOMS()[kind], x: Math.round((p.x0 - outer.x0) * k * 2) / 2, z: Math.round((outer.y1 - p.y1) * k * 2) / 2, w: Math.round(w * 2) / 2, d: Math.round(d * 2) / 2, ...(kind === 'lab' ? { n: 25 } : kind === 'wcg' ? { n: 5 } : kind === 'wcb' ? { n: 4 } : {}) });
    });
    return { W, D, rooms, units: toFt ? 'from file' : 'guessed', count: rooms.length };
  };
  const ROOMS = () => MBP.ROOM_TYPES;

  P.start = start; P.signOut = signOut;
  setTimeout(start, 0);
  return P;
})();
