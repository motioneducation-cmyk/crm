/* Motion BluePrint: 3D engine (Three.js r128). Units: feet. y up. */
window.SCENE = (() => {
const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
let floorTex = null;
function tileTexture() {
  if (floorTex) return floorTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#f1efe9'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#d9d5cc'; g.lineWidth = 2; g.strokeRect(1, 1, 126, 126);
  g.fillStyle = 'rgba(0,0,0,.025)'; for (let i = 0; i < 40; i++) g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  floorTex = new THREE.CanvasTexture(c); floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; return floorTex;
}

function Viewer(host) {
  const R = new THREE.WebGLRenderer({ antialias: true });
  R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
  host.prepend(R.domElement);
  const S = new THREE.Scene();
  const P = new THREE.PerspectiveCamera(40, 1, .3, 3000), O = new THREE.OrthographicCamera(-50, 50, 50, -50, .1, 2000);
  let cam = P;
  const ctl = new THREE.OrbitControls(P, R.domElement);
  ctl.enableDamping = true; ctl.dampingFactor = .1; ctl.maxPolarAngle = 1.5; ctl.minDistance = 3; ctl.maxDistance = 500;
  const hemi = new THREE.HemisphereLight(0xffffff, 0xb8b4ac, .75); S.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, .85); sun.position.set(-60, 120, 80); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 10, far: 400 }); sun.shadow.bias = -.0005; sun.shadow.radius = 3;
  S.add(sun); S.add(sun.target);
  const G = new THREE.Group(); S.add(G);
  const L = document.createElement('div'); L.className = 'lbls'; host.append(L);
  const geo = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(.5, .5, 1, 20), M = {}, ray = new THREE.Raycaster(), v = new THREE.Vector3();
  const mat = (c, o = {}) => { const k = c + '|' + (o.op || 1) + '|' + (o.rough || .8) + '|' + (o.metal || 0); return M[k] || (M[k] = new THREE.MeshStandardMaterial({ color: c, roughness: o.rough ?? .8, metalness: o.metal || 0, transparent: !!o.op, opacity: o.op || 1 })); };
  let labels = [], picks = [], tw = null, sel = null, down = null, mode = 'orbit', walk = { yaw: 0, pitch: 0, keys: {} }, center = new THREE.Vector3(), span = 80;
  const api = {
    box(x, y, z, w, h, d, c, meta, o = {}) {
      const m = new THREE.Mesh(o.cyl ? cyl : geo, o.tex ? o.tex : mat(c, o)); m.scale.set(w, h, d); m.position.set(x + w / 2, y + h / 2, z + d / 2);
      m.castShadow = o.cast !== false && !o.op; m.receiveShadow = true; m.userData = { meta, c, o }; if (meta) picks.push(m); G.add(m); return m; },
    floor(x, z, w, d, meta, tint) { const t = tileTexture().clone(); t.needsUpdate = true; t.repeat.set(w / 2, d / 2);
      const m = new THREE.MeshStandardMaterial({ map: t, color: tint || 0xffffff, roughness: .55 }); return api.box(x, -.12, z, w, .12, d, 0, meta, { tex: m, cast: false }); },
    label(t, x, y, z, cls) { const e = document.createElement('span'); e.className = 'lb ' + (cls || ''); e.textContent = t; L.append(e); labels.push({ e, p: new THREE.Vector3(x, y, z) }); return e; },
    clear() { G.traverse(o => { if (o.material && o.material.map && o.material.map !== floorTex) { o.material.map.dispose(); o.material.dispose(); } }); G.clear(); L.innerHTML = ''; labels = []; picks = []; sel = null; S.background = new THREE.Color(isDark() ? 0x0d0f0e : 0xeceae4); },
    frame(cx, cz, s) { center.set(cx, 0, cz); span = s; sun.position.set(cx - 60, 120, cz + 80); sun.target.position.set(cx, 0, cz); },
    fly(tx, tz, dist, top) { const t = new THREE.Vector3(tx, 0, tz), dir = top ? new THREE.Vector3(0, 1, .02) : new THREE.Vector3(-.35, .8, 1); dir.normalize(); tw = { t0: performance.now(), fp: P.position.clone(), ft: ctl.target.clone(), tp: t.clone().add(dir.multiplyScalar(dist)), tt: t }; },
    view(px, py, pz, tx, ty, tz) { tw = { t0: performance.now(), fp: P.position.clone(), ft: ctl.target.clone(), tp: new THREE.Vector3(px, py, pz), tt: new THREE.Vector3(tx, ty, tz) }; },
    select(m) { if (sel) sel.material = sel.userData.o.tex || mat(sel.userData.c, sel.userData.o); sel = m; if (m && !m.userData.o.tex) { const k = m.material.clone(); k.emissive = new THREE.Color(0xE8562A); k.emissiveIntensity = .35; m.material = k; } },
    setMode(m) { mode = m; ctl.enabled = m === 'orbit'; cam = m === 'plan' ? O : P; (host.closest('.vw') || host).classList.toggle('walking', m === 'walk');
      if (m === 'plan') { O.position.set(center.x, 300, center.z); O.up.set(0, 0, -1); O.lookAt(center.x, 0, center.z); resize(); }
      if (m === 'walk') { const e = api.walkStart || { x: center.x, z: center.z }; P.position.set(e.x, 5.2, e.z); walk.yaw = e.yaw ?? Math.PI / 2; walk.pitch = 0; tw = null; }
      if (m === 'orbit') { P.up.set(0, 1, 0); api.fly(center.x, center.z, span * 1.05); } },
    get mode() { return mode; }, walkStart: null, onPick: null,
    press(k, on) { walk.keys[k] = on; },
    dims(on) { host.classList.toggle('show-dims', on); }
  };
  P.position.set(0, 90, 120);
  function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; R.setSize(w, h); P.aspect = w / h; P.updateProjectionMatrix();
    const s = span * .62, a = w / h; O.left = -s * a; O.right = s * a; O.top = s; O.bottom = -s; O.updateProjectionMatrix(); }
  new ResizeObserver(resize).observe(host);
  const el = R.domElement;
  el.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, walk.yaw, walk.pitch]; if (mode === 'walk') el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => { if (mode === 'walk' && down) { walk.yaw = down[2] - (e.clientX - down[0]) * .005; walk.pitch = Math.max(-1, Math.min(1, down[3] - (e.clientY - down[1]) * .004)); }
    if (mode === 'plan' && down && e.buttons) { const k = span * 1.24 / host.clientHeight; center.x -= (e.movementX || 0) * k; center.z -= (e.movementY || 0) * k; O.position.set(center.x, 300, center.z); } });
  el.addEventListener('pointerup', e => { const moved = !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6; down = null; if (moved) return;
    const r = el.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), cam);
    const h = ray.intersectObjects(picks)[0]; api.select(h ? h.object : null); if (api.onPick) api.onPick(h ? h.object.userData.meta : null); });
  el.addEventListener('wheel', e => { if (mode === 'plan') { e.preventDefault(); span = Math.max(15, Math.min(250, span * (1 + Math.sign(e.deltaY) * .1))); resize(); } }, { passive: false });
  addEventListener('keydown', e => { if (mode !== 'walk' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; const k = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' }[e.code]; if (k) { walk.keys[k] = true; e.preventDefault(); } });
  addEventListener('keyup', e => { const k = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' }[e.code]; if (k) walk.keys[k] = false; });
  let last = 0;
  const loop = now => { requestAnimationFrame(loop); const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; if (!host.offsetParent || host.dataset.pause) return;
    if (mode === 'walk') { const sp = 9 * dt, K = walk.keys, fx = Math.cos(walk.yaw), fz = -Math.sin(walk.yaw);
      if (K.f) { P.position.x += fx * sp; P.position.z += fz * sp; } if (K.b) { P.position.x -= fx * sp; P.position.z -= fz * sp; }
      if (K.l) walk.yaw += 1.6 * dt; if (K.r) walk.yaw -= 1.6 * dt;
      P.lookAt(P.position.x + Math.cos(walk.yaw) * Math.cos(walk.pitch), 5.2 + Math.sin(walk.pitch), P.position.z - Math.sin(walk.yaw) * Math.cos(walk.pitch)); }
    else if (tw) { const k = Math.min(1, (now - tw.t0) / 800), e = k < .5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2; P.position.lerpVectors(tw.fp, tw.tp, e); ctl.target.lerpVectors(tw.ft, tw.tt, e); if (k >= 1) tw = null; }
    if (mode === 'orbit') ctl.update();
    R.render(S, cam);
    const w = host.clientWidth, h = host.clientHeight;
    for (const l of labels) { v.copy(l.p).project(cam); if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) { l.e.style.display = 'none'; continue; } l.e.style.display = ''; l.e.style.transform = `translate(-50%,-50%) translate(${(v.x + 1) / 2 * w}px,${(1 - v.y) / 2 * h}px)`; } };
  requestAnimationFrame(loop);
  return api;
}

/* ---------- builders ---------- */
const ft = RULES.ft, mk = (comp, title, rows, extra) => Object.assign({ comp, title, rows }, extra || {});
const DC = { 28: 0x2f8f5b, 30: 0xa5b01e, 32: 0xd2423a };
function walls(V, x, z, w, d, h, opt = {}) {
  const t = .35, seg = (sx, sz, sw, sd) => {
    if (opt.cc) { V.box(sx, 0, sz, sw, Math.min(h, 3), sd, 0xa47c52); if (h > 3) V.box(sx, 3, sz, sw, 1, sd, 0xbfe3ef, null, { op: .4 }); return; }
    V.box(sx, 0, sz, sw, Math.min(h, 4), sd, 0xebe6d8, null, { rough: .6 }); if (h > 4) V.box(sx, 4, sz, sw, h - 4, sd, 0xfbfbf8); };
  seg(x - t, z + d, w + 2 * t, t); seg(x - t, z, t, d); seg(x + w, z, t, d); if (!opt.noFront) seg(x - t, z - t, w + 2 * t, t);
}
function classroom(V, ox, oz, W, L, o = {}) {
  const p = RULES.plan(W, L), pf = 10 / 12;
  V.box(ox - .35, 0, oz - .35, W + .7, 4, .35, 0xebe6d8); V.box(ox - .35, 4, oz - .35, W + .7, 5, .35, 0xfbfbf8);
  V.box(ox, 0, oz, W, pf, RULES.PLAT, 0xd6d0c2, mk('platform', 'Teaching platform', [['Depth shown', '3.5 ft (expert)', 'pend'], ['Height shown', '10″ (doc)', 'pend']]));
  V.box(ox, 0, oz + RULES.PLAT - .14, W, pf + .02, .14, 0x26282d, null, { rough: .3 });
  const sw = p.sb * .872 / 12, sh = p.sb * .49 / 12, y0 = pf + 32 / 12, sx = ox + W / 2 - sw / 2;
  V.box(sx, y0, oz, sw, sh, .18, 0x0f1114, mk('smartboard', `Smart board (${p.sb}″ suggested)`, [['Bottom edge', '32″ above platform', 'doc']]), { rough: .2, metal: .2 });
  V.box(sx + sw + .5, pf + 2, oz, .5, .35, .1, 0xffffff, mk('smartboard', 'Smart-board power point', [['Position', 'Right side, 24″ above platform', 'doc']]));
  const gw = Math.min(8, W / 2 - sw / 2 - 2); if (W >= 18 && gw >= 4) V.box(ox + 1, y0, oz, gw, Math.min(4, sh + .4), .12, 0x2f5d46, mk('greenboard', 'Green board (optional)', [['Rule', 'Only if space permits', 'ok']]));
  let px = sx + sw + 1.2; if (px + 2 > ox + W - .6) px = ox + W - 2.6;
  V.box(px, pf, oz + 1, 2, 47 / 12, 1.25, 0xe8a33d, mk('podium', 'Podium', [['Top', '16″ × 25″', 'ok']]), { rough: .5 });
  V.box(ox + W - 1.2, pf + 4, oz, .9, .7, .3, 0x4a4f57, mk('mic', 'Mic machine', [['Power', '60″ above platform', 'doc']]));
  const cw = Math.min(3.2, (W - 2) / 2.4);
  V.box(ox + W / 2 - cw - .3, 7.1, oz, cw, 1.5, .08, 0xeb2628, mk('prayer', 'Prayer creative', [['Rule', 'Mandatory, behind teacher', 'ok']]));
  V.box(ox + W / 2 + .3, 7.1, oz, cw, 1.5, .08, 0x67c18b, mk('prayer', 'Oath (शपथ) creative', [['Rule', 'Mandatory, behind teacher', 'ok']]));
  const spm = mk('speaker', 'Speaker', [['Height', '6 ft from floor', 'ok'], ['Count here', p.spk + (p.spk === 2 ? ' (assumed small room)' : ''), p.spk === 2 ? 'pend' : 'doc']]);
  for (const z of (p.spk === 4 ? [oz + 4, oz + L - 4] : [oz + L - 4])) { V.box(ox + .02, 5.35, z - .4, .6, 1.3, .8, 0x222428, spm); V.box(ox + W - .62, 5.35, z - .4, .6, 1.3, .8, 0x222428, spm); }
  const dm = mk('door', `Door · ${p.doors.w} ft`, [['Rule here', p.doors.n === 2 ? '2 doors, 3 ft each' : '1 door, 4 ft', p.doors.pend ? 'pend' : 'ok'], ['Position', 'Near platform, opens towards stage', 'ok']]);
  V.box(ox + W - .05, 0, oz + .4, .3, 6.5, p.doors.w, 0x9b7653, dm, { rough: .5 }); V.box(ox + W - .05, 6.5, oz + .4, .3, 1, p.doors.w, 0x9fd0e4, dm, { op: .6 });
  if (p.doors.n === 2) { V.box(ox - .25, 0, oz + .4, .3, 6.5, p.doors.w, 0x9b7653, dm, { rough: .5 }); V.box(ox - .25, 6.5, oz + .4, .3, 1, p.doors.w, 0x9fd0e4, dm, { op: .6 }); }
  for (let i = 0; i < p.rows; i++) {
    const h = RULES.hAt(p, i), s = h - 11, zr = oz + RULES.PLAT + RULES.GAP + i * RULES.PITCH; let x = ox;
    p.cols.forEach((w, j) => { const cwf = w / 12, dc = o.col ? DC[h] : 0x2b2b2b;
      const meta = mk('bench', `Row ${i + 1} · ${w}″ bench`, [['Desk height', h + '″', 'doc'], ['Seat height', s + '″', 'doc'], ['Front', i === 0 ? `Full cover ${h - 3}″` : '8″ cover', 'ok']]);
      if (i === 0) V.box(x, (h - 25) / 12, zr, cwf, 25 / 12, 1, dc, meta, { rough: .5 }); else V.box(x, (h - 8) / 12, zr, cwf, 8 / 12, 1, dc, meta, { rough: .5 });
      V.box(x, (s - 2) / 12, zr + 17 / 12, cwf, 2 / 12, 1, 0x3d3d3d, meta);
      if (o.detail) { V.box(x + .05, 0, zr + .1, .12, (h - 8) / 12, 2.2, 0x2a2a2a, null, { metal: .5, rough: .4 }); V.box(x + cwf - .17, 0, zr + .1, .12, (h - 8) / 12, 2.2, 0x2a2a2a, null, { metal: .5, rough: .4 }); }
      x += cwf + (j < p.cols.length - 1 ? p.ai : 0); });
  }
  return p;
}
const FURN = {
  cls: (V, r, o) => classroom(V, r.x, r.z, r.w, r.d, o),
  rec: (V, r) => {
    V.box(r.x + 2.5, 0, r.z + r.d / 2 - 4, 3, 3.4, 8, 0xd9b77a, mk('reception', 'Reception counter', [['Placement', 'Facing the entrance', 'ok']]), { rough: .4 });
    V.box(r.x + .05, 4.2, r.z + r.d / 2 - 3, .2, 2.2, 6, 0xc9a227, mk('goldlogo', 'Golden acrylic logo', [['Colour', 'Golden', 'ok']]), { rough: .25, metal: .8 });
    V.box(r.x + r.w - 3, 0, r.z + 1, 2.6, 1.5, Math.min(7.5, r.d - 2), 0x7a4a2b, mk('sofa', 'L-shaped sofa', [['Seats', '5–7', 'ok']]));
    V.box(r.x + r.w - 8.6, 0, r.z + 1, 5.6, 1.5, 2.6, 0x7a4a2b, mk('sofa', 'L-shaped sofa', [['Seats', '5–7', 'ok']]));
    V.box(r.x + r.w - 7.5, 0, r.z + 4.2, 3, 1.4, 1.5, 0x2d2d2d, mk('ctable', 'Centre table', [['Size', '3 × 1.5 ft', 'ok']]), { rough: .3 });
    V.box(r.x + r.w - 10, 4.4, r.z + r.d - .25, 4.2, 2.4, .2, 0x111111, mk('led', 'LED screen', [['Rule', 'Mandatory', 'ok']]), { rough: .2 });
    V.box(r.x + 7.5, 0, r.z + r.d - 2.2, 1.6, 4.6, 1.4, 0xe03a2f, mk('acps', 'ACPS machine', [['Rule', 'Mandatory', 'ok']]), { rough: .4 }); },
  cc: (V, r) => { V.box(r.x + r.w - 5.2, 0, r.z + r.d - 3.4, 4.5, 2.5, 2, 0x8a5a3a, mk('counselling', 'Counselling table', [['Size', '4′6″ × 2′ + 16″ return', 'draw']])); [[-4.6, -5], [-2.8, -5], [-3.8, -1.3]].forEach(([a, b]) => V.box(r.x + r.w + a, 0, r.z + r.d + b, 1.5, 1.6, 1.4, 0x2b2b2b)); },
  dir: (V, r) => { V.box(r.x + r.w / 2 - 1, 0, r.z + 1, 2, 2.5, Math.min(5.5, r.d - 2), 0x6b4a33, mk('director', 'Director desk', [['Cabin', '≈ 9 × 14 ft', 'ok']])); for (let i = 0; i < 3; i++) V.box(r.x + r.w / 2 + 1.6, 0, r.z + 1.2 + i * 1.7, 1.4, 1.6, 1.4, 0x2b2b2b); V.box(r.x + r.w - .25, 4, r.z + 1.5, .2, 1.6, Math.min(4, r.d - 2), 0xc9a227, mk('director', 'Acrylic logo + tagline', [['Decor', 'Minimal', 'ok']]), { metal: .8, rough: .25 }); },
  cm: (V, r) => { V.box(r.x + r.w - 3, 0, r.z + 2, 2, 2.5, Math.min(4.3, r.d - 3), 0x6b4a33, mk('cm', 'Centre manager desk', [])); V.box(r.x + 1, 0, r.z + 3, 1.4, 1.6, 1.4, 0x2b2b2b); },
  mkt: (V, r) => { for (let i = 0; i < 4; i++) { const x = r.x + 1 + (i % 2) * 4.2, z = r.z + 1.5 + Math.floor(i / 2) * 4; if (x + 3.5 < r.x + r.w && z + 2 < r.z + r.d) V.box(x, 0, z, 3.5, 2.5, 2, 0x8a5a3a, mk('marketing', 'Marketing workstation', [['Team', '4–5', 'ok']])); } },
  fac: (V, r) => { for (let i = 0; i < 8; i++) { const z = r.z + 1.5 + Math.floor(i / 2) * 4.2; if (z + 3 < r.z + r.d) V.box(r.x + (i % 2 ? r.w - 3.5 : 1.5), 0, z, 1.7, 2.5, 3, 0xb5532a, mk('faculty', 'Faculty desk', [['Seats', '≈ 8', 'ok']])); } },
  brd: (V, r) => { V.box(r.x + r.w / 2 - Math.min(4, r.w / 2 - 1.5), 0, r.z + r.d / 2 - 1.75, Math.min(8, r.w - 3), 2.5, 3.5, 0xf4f6f7, mk('boardroom', 'White glass table', [['Seats', '6–8', 'ok']]), { rough: .1 }); V.box(r.x + r.w / 2 - 3, 4, r.z + .05, 6, 2, .2, 0xc9a227, mk('boardroom', 'Golden acrylic logo', []), { metal: .8, rough: .25 }); },
  lab: (V, r) => { const n = Math.max(4, r.n || 25), per = Math.max(1, Math.floor((r.w - 2) / 2.5)); for (let i = 0; i < n; i++) { const cx = r.x + 1 + (i % per) * 2.5, cz = r.z + 1 + Math.floor(i / per) * 4; if (cz + 2 > r.z + r.d) break; V.box(cx, 0, cz, 2.2, 2.5, 1.8, 0xeaeaea, mk('lab', 'Computer seat', [['Capacity', '25–30 PCs', 'ok']])); V.box(cx + .6, 2.5, cz + .2, 1, .8, .1, 0x15171a); } },
  dbt: (V, r) => { V.box(r.x + 1.5, 0, r.z + 1.5, Math.max(3, r.w - 3), 2.5, 2.5, 0xb5832a, mk('doubt', 'Doubt counter table', [])); },
  ssr: (V, r) => { for (let z = r.z + 1; z < r.z + r.d - 2; z += 3) V.box(r.x + 1, 0, z, Math.max(3, r.w - 2), 2.5, 1.5, 0x2b2b2b, mk('selfstudy', 'Self-study bench', [])); },
  wcg: (V, r) => { const n = r.n || 4, st = Math.min(3.6, r.d / Math.max(n, 1)); for (let i = 0; i < n; i++) { const z = r.z + r.d - st * (i + 1); V.box(r.x + r.w - 3.6, 0, z, 3.6, 6, .1, 0x4a74b8); V.box(r.x + r.w - 2.2, 0, z + st / 2 - .8, 1.4, 1.4, 1.6, 0xffffff, mk('washroom', 'Girls toilet', [['Ideal', '5–6', 'ok']]), { rough: .2 }); } },
  wcb: (V, r) => { const n = r.n || 5, st = Math.min(2.2, r.d / Math.max(n, 1)); for (let i = 0; i < n; i++) V.box(r.x + r.w - .8, 2, r.z + r.d - st * (i + 1) + .6, .6, 1.6, 1, 0xffffff, mk('washroom', 'Urinal / WC', [['Ideal', '3–4 + urinals', 'ok']]), { rough: .2 }); },
  pan: (V, r) => { V.box(r.x + .3, 0, r.z + .5, 2, 3, Math.min(6, r.d - 1), 0x9b9b9b, mk('washroom', 'Pantry & water', [])); },
  cor: () => {}
};
const TINT = { cls: 0xffffff, fac: 0xfdfcf9, lab: 0xffffff, cor: 0xe8e6e0, wcg: 0xdfe6ee, wcb: 0xdfe6ee, pan: 0xe5e5e5, rec: 0xfbf3e4, cc: 0xfbf3e4, dir: 0xf6efe4, cm: 0xf6efe4, mkt: 0xf6efe4, brd: 0xf6efe4 };

function roomMeta(r) {
  const rows = [['Size', ft(r.w) + ' × ' + ft(r.d)], ['Area', Math.round(r.w * r.d) + ' sq ft']];
  if (r.t === 'cls') { const p = RULES.plan(r.w, r.d); rows.push(['Rows', `${p.rows} (${p.n28} × 28″, ${p.n30} × 30″, ${p.n32} × 32″)`], ['Benches per row', p.cols.map(c => c + '″').join(' + ') || '—', p.extra ? 'pend' : null], ['Students (est.)', '≈ ' + p.cap, 'pend']); }
  if (r.n) rows.push([r.t === 'lab' ? 'Computers' : 'Fixtures', String(r.n)]);
  return { comp: MBP.ROOM_COMP[r.t], title: r.name || MBP.ROOM_TYPES[r.t], rows, room: r };
}
/* layout: {W,D,rooms,entrance,pillars}; opts: {walls:'cut'|'full', col, detail, exterior} */
function buildCentre(V, lay, opts = {}) {
  V.clear(); const W = lay.W, D = lay.D, full = opts.walls === 'full', wh = full ? 10 : 3.6;
  V.box(-60, -.6, -60, W + 120, .3, D + 120, isDark() ? 0x1b1f1c : 0xdedbd3, null, { cast: false });
  V.box(-1.5, -.45, -1.5, W + 3, .35, D + 3, 0xc9c6bd, null, { cast: false });
  lay.rooms.forEach(r => {
    V.floor(r.x, r.z, r.w, r.d, roomMeta(r), TINT[r.t]);
    if (r.t !== 'cor') walls(V, r.x, r.z, r.w, r.d, wh, { noFront: r.t === 'cls', cc: r.t === 'cc' });
    (FURN[r.t] || FURN.cor)(V, r, { col: opts.col !== false, detail: !!opts.detail, wallH: wh });
    V.label(r.name || MBP.ROOM_TYPES[r.t], r.x + r.w / 2, r.t === 'cls' ? 10 : wh + 1.6, r.z + r.d / 2, 'room');
    V.label(ft(r.w) + ' × ' + ft(r.d), r.x + r.w / 2, .3, r.z + r.d - 1, 'dim');
  });
  (lay.pillars || []).forEach(p => V.box(p.x - .75, 0, p.z - .75, 1.5, 10, 1.5, 0xbdb7aa, { comp: 'bench', title: 'Structural pillar', rows: [['Rule', 'No student seated in its line of sight', 'ok']] }));
  if (full) { // exterior shell: parapet + outer walls
    const t = .6, H = 11; [[-t, -t, W + 2 * t, t], [-t, D, W + 2 * t, t], [-t, 0, t, D], [W, 0, t, D]].forEach(([x, z, w, d]) => V.box(x, 0, z, w, H, d, 0xf4f2ee, null, { rough: .9 }));
    for (let x = 4; x < W - 6; x += 9) V.box(x, 4, -t - .05, 5, 3.5, .1, 0x8fb6c9, null, { op: .55, rough: .1 }); }
  if (lay.entrance) { const e = lay.entrance; V.box(e.x - .2, 0, e.z - (e.w || 5) / 2, .5, 7.5, e.w || 5, 0x9fd0e4, mk('reception', 'Main entrance', [['Rule', 'Reception visible straight ahead', 'ok']]), { op: .55 }); V.label('Entrance', e.x + 2, 8.5, e.z, 'x'); V.walkStart = { x: e.x - 2, z: e.z, yaw: Math.PI }; }
  if (opts.logo !== false) { V.box(W + .3, 11.2, Math.max(2, D * .1), .5, 3, Math.min(16, D * .35), 0xeb2628, mk('extlogo', 'Illuminated exterior logo', [['Colour', 'Red, lit at night', 'ok']]), { rough: .3 }); V.label('Red illuminated logo', W + 1, 16, Math.max(2, D * .1) + 6, 'x'); }
  V.frame(W / 2, D / 2, Math.max(W, D));
}
return { Viewer, buildCentre, classroom, FURN, roomMeta, isDark };
})();
