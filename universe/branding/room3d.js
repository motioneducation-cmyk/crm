/* 3D rooms of the Branding Repository. Each room has named spots; designs hang in them by themselves:
 * first the parts that name a spot (part.s), then the rest by shape (tall, wide, square) or as papers on a table.
 * A new design tagged to a place therefore appears in its room without any change here. Draws only when something moves. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const PI = Math.PI, PAPER = /^(Form|Stationery|Leaflet|Booklet|Logo|Social media post|Certificate)$/;
const mat = (c, r = .9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const M = { wall: mat('#F3EFE6'), wall2: mat('#E8EDF3'), wall3: mat('#F0F2E6'), dado: mat('#DCD3C0'), tile: mat('#DDD9D0', .5), wood: mat('#A9794B', .7), wood2: mat('#7C5533', .7), navy: mat('#1F3566', .6), steel: mat('#9AA4B2', .4), white: mat('#FBFBFA', .5), dark: mat('#2B3140', .6), green: mat('#245C48', .8), red: mat('#D8232A', .6), sofa: mat('#39435A', .9), leaf: mat('#4E8B4A', .9), road: mat('#6C737D', 1), pave: mat('#C9C5BC', 1), brick: mat('#E9DFCB', .95), glass: new THREE.MeshStandardMaterial({ color: '#9CC3DA', roughness: .15, transparent: true, opacity: .55 }), lime: mat('#C9D42A', .6) };

function kit(scene) {
  const box = (w, h, d, x, y, z, m, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  const cyl = (r, h, x, y, z, m, r2 = r) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, 20), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  // floor, back wall, side walls; the front stays open so the whole room is visible
  const shell = (W, Dp, H, m, sides = true) => { box(W + .3, .12, Dp + .3, 0, -.06, 0, M.tile); box(W + .3, H, .15, 0, H / 2, -Dp / 2 - .075, m); box(W, .12, .03, 0, .06, -Dp / 2 + .015, M.wood2); if (sides) for (const s of [-1, 1]) { box(.15, H, Dp, s * (W / 2 + .075), H / 2, 0, m); box(.03, .12, Dp, s * (W / 2 - .015), .06, 0, M.wood2); } };
  const chair = (x, z, ry = 0, m = M.navy) => { const g = new THREE.Group(); const a = (w, h, d, px, py, pz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(px, py, pz); o.castShadow = true; g.add(o); }; a(.46, .07, .46, 0, .46, 0); a(.46, .5, .06, 0, .78, .2); for (const [i, j] of [[-.19, -.19], [.19, -.19], [-.19, .19], [.19, .19]]) a(.04, .46, .04, i, .23, j); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g); };
  const plant = (x, z) => { cyl(.17, .4, x, .2, z, M.white, .22); for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(new THREE.ConeGeometry(.09, .75, 5), M.leaf); l.position.set(x + Math.cos(i) * .12, .72, z + Math.sin(i) * .12); l.rotation.set(Math.sin(i) * .45, 0, -Math.cos(i) * .45); l.castShadow = true; scene.add(l); } };
  return { box, cyl, shell, chair, plant };
}
// spot: n name · p position · r turn · w,h biggest size · t shape it takes when no part asks for it by name
const B = (x, y, w, h, z, n, t) => ({ n, t, p: [x, y, z], r: 0, w, h }), Lw = (z, y, w, h, x, n, t) => ({ n, t, p: [x, y, z], r: PI / 2, w, h }), Rw = (z, y, w, h, x, n, t) => ({ n, t, p: [x, y, z], r: -PI / 2, w, h }), Fl = (x, y, z, w, h, a = 0) => ({ t: 'paper', p: [x, y, z], r: a, w, h, flat: 1 });
const ROOMS = {
  classroom: { cam: [0, 2.7, 9.5], at: [0, 1.5, -1.2], build(k) { const W = 9.4, D = 7.4, H = 3.3, b = -D / 2 + .03, l = -W / 2 + .03, r = W / 2 - .03; k.shell(W, D, H, M.wall);
      k.box(6, .2, 1.3, 0, .1, -D / 2 + .65, M.wood); k.box(3.5, 1.35, .05, 0, 1.75, b, M.green); k.box(3.62, .06, .07, 0, 2.46, b, M.wood2); k.box(3.62, .06, .1, 0, 1.04, b, M.wood2);
      k.box(.62, 1.1, .42, 2.25, .75, -2.55, M.wood2); k.box(.7, .05, .5, 2.25, 1.32, -2.55, M.wood);
      for (const x of [-2.3, .1, 2.5]) for (const z of [-.7, .55, 1.8]) { k.box(1.9, .05, .42, x - .1, .76, z, M.wood); k.box(1.9, .05, .32, x - .1, .45, z + .48, M.wood); for (const i of [-.85, .85]) { k.box(.05, .76, .36, x - .1 + i, .38, z, M.steel); k.box(.05, .45, .28, x - .1 + i, .22, z + .48, M.steel); } }
      k.box(.06, 2.15, 1, r, 1.075, 2.55, M.wood2); k.box(.08, .9, .28, r, 1.45, 2.55, M.glass);
      return [B(-3.2, 1.95, 2.6, 1.3, b, 'front-l'), B(3.2, 1.95, 2.3, 1.3, b, 'front-r'), Rw(1.05, 1.75, 1.75, 1.3, r, 'door'), Rw(-1.5, 2.1, 2.9, 1, r, 'back', 'wide'), ...[-2.9, -2.2, -1.5, -.8, -.1].map(z => Lw(z, 1.75, .58, 1.5, l, '', 'tall')), Lw(1.15, 1.8, 1.5, 1.4, l, '', 'sq'), Lw(2.75, 1.8, 1.4, 1.4, l, '', 'sq'), B(0, 2.92, 4.2, .62, b, 'line', 'wide')]; } },
  reception: { cam: [0, 2.5, 9.3], at: [0, 1.5, -1], build(k) { const W = 9.6, D = 6.6, H = 3.5, b = -D / 2 + .03, l = -W / 2 + .03, r = W / 2 - .03; k.shell(W, D, H, M.wall2);
      k.box(3.4, 1.05, .6, 0, .525, -1.3, M.white); k.box(3.5, .06, .74, 0, 1.08, -1.3, M.wood2); k.box(3.4, .1, .03, 0, .5, -.985, M.red); k.box(.5, .34, .03, .7, 1.35, -1.35, M.dark); k.chair(0, -2.1, PI);
      k.box(.75, .42, 2.5, l + .55, .21, .9, M.sofa); k.box(.2, .85, 2.5, l + .12, .42, .9, M.sofa); k.box(.7, .36, .7, l + 1.75, .18, .9, M.wood); k.plant(l + .5, -2.6); k.plant(r - .5, -2.6);
      return [B(0, 3.05, 7.4, .72, b, 'strip'), B(0, 1.9, 2.5, 1.4, b, 'main'), B(-3, 1.75, 2.5, 1.35, b, '', 'wide'), B(3, 1.75, 2.5, 1.35, b, '', 'wide'), Lw(0, 2.65, 5.6, .8, l, 'strip2'), Lw(-.3, 1.55, 2.6, 1.05, l, '', 'wide'), Rw(-1.9, 1.75, 2.2, 1.4, r, 'welcome'), Rw(.35, 1.6, 1.9, 1.9, r, 'backdrop'), Rw(2.2, 1.7, 1, 1.7, r, '', 'sq'), B(-4.1, 1.5, 0, 0, b, 'x')].filter(s => s.w); } },
  counselling: { cam: [0, 2.4, 7.3], at: [0, 1.35, -.9], build(k) { const W = 6.6, D = 5.4, H = 3, b = -D / 2 + .03, l = -W / 2 + .03, r = W / 2 - .03; k.shell(W, D, H, M.wall3);
      k.box(2.5, .06, 1.15, 0, .76, -.5, M.wood); k.box(.06, .76, 1, -1.15, .38, -.5, M.wood2); k.box(.06, .76, 1, 1.15, .38, -.5, M.wood2); k.box(2.2, .5, .04, 0, .5, -.15, M.wood2); k.chair(0, -1.5, PI, M.dark); k.chair(-.6, .65); k.chair(.6, .65); k.plant(r - .45, -2.2);
      return [B(-1.55, 1.85, 2.6, 1.4, b, 'main'), B(1.35, 1.85, 2.3, 1.4, b, 'second'), Lw(-1.1, 1.75, 1.9, 1.3, l, '', 'sq'), Rw(-.7, 1.75, 1.9, 1.3, r, '', 'sq'), Lw(.75, 1.7, .95, 1.75, l, '', 'any'), Rw(1.1, 1.7, .95, 1.75, r, '', 'any'), ...[-.95, -.57, -.19, .19, .57, .95].map((x, i) => Fl(x, .795, -.5, .33, .47, (i % 3 - 1) * .06))]; } },
  corridor: { cam: [.4, 2.3, 9.6], at: [.4, 1.5, -1], build(k) { const W = 14, D = 4.4, H = 3.5, b = -D / 2 + .03; k.shell(W, D, H, M.wall, false); k.box(.15, H, D, -W / 2 - .075, H / 2, 0, M.wall); k.box(.15, H + 1.2, D, W / 2 + .075, H / 2 + .6, 0, M.wall); k.box(W + .1, .9, .02, 0, .45, b - .005, M.dado);
      const px = [-3.5, 1.6]; for (const x of px) k.box(.7, H, .7, x, H / 2, -.6, M.white);
      const st = []; for (let i = 0; i < 6; i++) { const z = 1.5 - i * .55, h = .32 * (i + 1); k.box(2.6, h, .55, 5.45, h / 2, z - .1, M.tile); k.box(2.6, .035, .58, 5.45, h + .005, z - .1, M.wood2); st.push({ n: 'stair', t: 'stair', p: [5.45, h - .17, z + .18], r: 0, w: 2.3, h: .28 }); }
      k.plant(-6.5, .9);
      return [B(-.95, 1.95, 4.3, 1.25, b, 'hero'), ...px.map(x => ({ n: 'pillar', t: 'tall', p: [x, 1.75, -.235], r: 0, w: .62, h: 2.2 })), { n: 'pillar', t: 'tall', p: [px[0] + .365, 1.75, -.6], r: PI / 2, w: .62, h: 2.2 }, B(-5.75, 1.85, 1.5, 2.2, b, 'tall', 'sq'), B(3, 1.9, 1.3, 1.5, b, '', 'sq'), Lw(-.9, 1.8, 1.5, 1.5, -W / 2 + .03, '', 'sq'), Lw(.9, 1.8, 1.5, 1.5, -W / 2 + .03, '', 'sq'), B(-.95, 2.98, 4.3, .6, b, 'line', 'wide'), B(3.3, 3.02, 1.9, .7, b, 'wide', 'wide'), ...st.slice(1, 5)]; } },
  outside: { cam: [0, 4.2, 17], at: [0, 2.2, -1], sky: '#CFE3F3', build(k) { k.box(30, .1, 9, 0, -.05, -.5, M.pave); k.box(30, .1, 5, 0, -.07, 6.4, M.road); for (let x = -12; x <= 12; x += 4) k.box(1.6, .02, .14, x, 0, 6.6, M.white);
      k.box(8.4, 6.2, 4, 0, 3.1, -4.1, M.brick); k.box(8.7, .25, 4.2, 0, 6.3, -4.1, M.navy); k.box(2.5, 2.5, .08, 0, 1.25, -2.08, M.glass); k.box(.07, 2.5, .1, 0, 1.25, -2.05, M.dark); k.box(2.7, .1, .12, 0, 2.52, -2.05, M.dark); for (const x of [-2.9, 2.9]) k.box(1.6, 1.5, .06, x, 1.7, -2.08, M.glass); for (const x of [-2.9, 0, 2.9]) k.box(1.5, 1, .06, x, 5.35, -2.08, M.glass);
      k.box(3.4, .12, 1, 0, .06, -1.5, M.tile);
      const post = (x, z, w, y) => { for (const s of [-1, 1]) k.box(.14, y, .14, x + s * w * .38, y / 2, z - .1, M.steel); }; post(-9, -2.6, 4, 3.6); post(9.2, -2.6, 2.8, 3.3);
      k.box(4.6, 1.9, .2, -11.3, .95, .6, M.white, .5); k.box(5, 1.9, .2, 11.6, .95, .6, M.white, -.5);
      for (const x of [-4.4, 4.4]) { k.cyl(.07, 4.6, x, 2.3, 3.2, M.steel); }
      // promotion canopy
      const cx = -7.1, cz = 2.6; for (const a of [-.8, .8]) for (const c of [-.55, .55]) k.cyl(.025, 2.1, cx + a, 1.05, cz + c, M.steel); const top = k.cyl(1.35, .5, cx, 2.33, cz, M.lime, .12); top.rotation.y = PI / 4; k.box(1.7, .95, .7, cx, .48, cz + .15, M.white);
      // auto
      const ax = 5, az = 5.7; k.box(2, .9, 1.25, ax, .85, az, M.lime); k.box(1.9, .1, 1.3, ax, 1.95, az, M.dark); for (const a of [-.9, .9]) k.box(.06, .7, 1.2, ax + a, 1.6, az, M.dark); for (const [a, c] of [[-.6, -.6], [-.6, .6], [.85, 0]]) { const w = k.cyl(.26, .14, ax + a, .26, az + c, M.dark); w.rotation.x = PI / 2; }
      const st = [-3.5, -2.2, 2.2, 3.5].map(x => ({ n: 'standee', t: 'tall', p: [x, .98, -.55], r: 0, w: .95, h: 1.85, foot: 1 }));
      return [B(0, 4.05, 7.2, 1.45, -2.02, 'sign'), B(0, 2.95, 4.2, .72, -1.98, 'gate'), ...st, { n: 'hoarding', p: [-9, 4.3, -2.5], r: 0, w: 4.6, h: 2.6 }, { n: 'board', p: [9.2, 4.1, -2.5], r: 0, w: 3, h: 2.9 }, { n: 'wallpaint', p: [-11.25, 1, .72], r: .5, w: 3.3, h: 1.65 }, { n: 'banner', t: 'wide', p: [11.55, 1, .72], r: -.5, w: 3, h: 1.65 }, ...[-4.4, 4.4].map(x => ({ n: 'pole', t: 'tall', p: [x, 3.3, 3.3], r: 0, w: 1.1, h: 1.6 })), { n: 'canopy', p: [cx, .5, cz + .52], r: 0, w: 1.65, h: .92 }, { n: 'auto', p: [ax, 1.25, az + .66], r: 0, w: 1.55, h: 1.45 }]; } },
  desk: { cam: [0, 5.6, 5.2], at: [0, .1, .25], sky: '#E9E4DA', build(k) { k.box(9.4, .22, 5.9, 0, -.11, 0, M.wood); k.cyl(.3, .62, 4.15, .31, -2.1, M.white, .33); for (let i = 0; i < 4; i++) { const p = k.cyl(.028, .9, 4.1 + i * .06, .62, -2.15 + (i % 2) * .1, [M.red, M.navy, M.green, M.dark][i]); p.rotation.z = -.1 * i + .1; }
      const S = []; const xs = [-3.95, -2.62, -1.29, .04, 1.37, 2.7]; xs.forEach((x, i) => S.push(Fl(x, .012, -1.35, 1.2, 1.72, (i % 3 - 1) * .025))); xs.forEach((x, i) => S.push(Fl(x, .012, .95, 1.2, 1.72, ((i + 1) % 3 - 1) * .025))); S.push(Fl(4.02, .012, -.55, 1.05, 1.3, .03), Fl(4.02, .012, 1.25, 1.05, 1.5, -.04)); return S; } },
};

export async function room(el, key, designs, o) {
  const R = ROOMS[key], scene = new THREE.Scene(); scene.background = new THREE.Color(R.sky || '#DCE2EC');
  const ren = new THREE.WebGLRenderer({ antialias: true }); ren.setPixelRatio(Math.min(devicePixelRatio, 2)); ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap; ren.shadowMap.autoUpdate = false;
  const cam = new THREE.PerspectiveCamera(46, 1, .05, 90), ctl = new OrbitControls(cam, ren.domElement);
  scene.add(new THREE.HemisphereLight('#FFFFFF', '#CFC4B0', 2.1)); const sun = new THREE.DirectionalLight('#FFF6E6', 1.7), big = key === 'outside' ? 16 : 8; sun.position.set(big * .45, big * .9, big * .8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -big, right: big, top: big, bottom: -big, far: big * 3 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; scene.add(sun);
  const spots = R.build(kit(scene));

  /* who hangs where */
  const used = new Set(), place = [], put = (d, p, s) => { used.add(s); place.push({ d, p, s }); };
  const parts = d => d.parts.length ? d.parts : [{ n: d.title, c: [0, 0, 1, 1] }], asp = (d, p) => (d.ratio || 1.4) * p.c[2] / p.c[3];
  const shape = a => a < .72 ? 'tall' : a > 1.55 ? 'wide' : 'sq';
  const paper = d => PAPER.test(d.kind);
  for (const d of designs) if (!paper(d)) for (const p of parts(d)) if (p.s) { const s = spots.find(x => x.n === p.s && !used.has(x)); if (s) put(d, p, s); }
  for (const d of designs) if (paper(d)) { const s = spots.find(x => x.t === 'paper' && !used.has(x)); if (s) put(d, parts(d)[0], s); }
  // first one of each design that is not up yet, then more parts of the same designs
  for (const round of [0, 1]) for (const d of designs) { if (paper(d)) continue; let n = place.filter(x => x.d === d).length; const open = k => spots.some(x => !used.has(x) && !x.n && x.t === k); for (const p of [...parts(d)].sort((a, b) => round ? 0 : open(shape(asp(d, b))) - open(shape(asp(d, a))))) { if (round === 0 && n > 0) break; if (n >= 6) break; if (place.some(x => x.p === p)) continue; const k = shape(asp(d, p)); const free = x => !used.has(x); const s = spots.find(x => free(x) && (x.n ? x.n === p.s : 0)) || spots.find(x => free(x) && x.t === k) || spots.find(x => free(x) && x.t === 'any') || (round === 0 && spots.find(x => free(x) && ['sq', 'wide', 'tall'].includes(x.t) && x.t !== 'paper')); if (s) { put(d, p, s); n++; } } }

  /* panels */
  const sheets = {}, sheet = u => sheets[u] ??= new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.referrerPolicy = 'no-referrer'; i.onload = () => ok(i); i.onerror = no; i.src = u; });
  const picks = [], aniso = ren.capabilities.getMaxAnisotropy();
  for (const it of place) { const { d, p, s } = it, a = asp(d, p); let w = s.w, h = w / a; if (h > s.h) { h = s.h; w = h * a; } const t = s.flat ? .006 : .035;
    const face = new THREE.MeshBasicMaterial({ color: '#FFFFFF', toneMapped: false }), edge = M.white, g = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), [edge, edge, edge, edge, face, edge]);
    g.position.set(...s.p); if (s.flat) { g.rotation.set(-PI / 2, 0, s.r || 0); } else g.rotation.y = s.r; if (s.foot) { g.position.y = h / 2 + .1; const f = new THREE.Mesh(new THREE.BoxGeometry(w * .9, .05, .32), M.steel); f.position.set(s.p[0], .03, s.p[2] - .02); scene.add(f); }
    g.castShadow = !s.flat; g.receiveShadow = false; g.userData = it; Object.assign(it, { mesh: g, w, h }); scene.add(g); picks.push(g);
    sheet(o.src(d.img, Math.min(2600, Math.ceil(1000 * Math.max(1, a > 1 ? 1 : a) / p.c[2] / 200) * 200))).then(i => { if (dead) return; const [x, y, cw, ch] = p.c, W = Math.min(1400, Math.round(i.naturalWidth * cw)), H = Math.max(2, Math.round(W / a)), c = document.createElement('canvas'); c.width = W; c.height = H; const g2 = c.getContext('2d'); g2.fillStyle = '#fff'; g2.fillRect(0, 0, W, H); g2.drawImage(i, x * i.naturalWidth, y * i.naturalHeight, cw * i.naturalWidth, ch * i.naturalHeight, 0, 0, W, H); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = aniso; face.map = tx; face.needsUpdate = true; dirty(); }).catch(() => { face.color.set('#E3E8F1'); dirty(); }); }

  /* frame, camera, picking */
  let dead = false, need = 2, raf = 0, cur = null, hov = null, fly = null; const dirty = () => { need = 2; if (!raf && !dead) raf = requestAnimationFrame(tick); };
  const ring = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#E85B29' })); ring.visible = false; scene.add(ring);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tick = t => { raf = 0; if (dead) return; if (fly) { const k = calm ? 1 : Math.min(1, (t - fly.t0) / 750), e = k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2; cam.position.lerpVectors(fly.a, fly.b, e); ctl.target.lerpVectors(fly.c, fly.d, e); if (k >= 1) fly = null; need = 2; } const mv = ctl.update(); if (need-- > 0 || mv) ren.render(scene, cam); if (fly || mv || need > 0) raf = requestAnimationFrame(tick); };
  const goto = (b, d) => { fly = { a: cam.position.clone(), b, c: ctl.target.clone(), d, t0: performance.now() }; dirty(); };
  const home = () => { const f = Math.max(1, 1.22 / cam.aspect), at = new THREE.Vector3(...R.at), p = new THREE.Vector3(...R.cam); return [at.clone().add(p.sub(at).multiplyScalar(f)), at]; };
  const size = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; cam.aspect = w / h; cam.updateProjectionMatrix(); ren.setSize(w, h); dirty(); };
  el.innerHTML = ''; el.append(ren.domElement); ren.domElement.setAttribute('role', 'img'); ren.domElement.setAttribute('aria-label', '3D room with designs on the walls. The same designs are in the list below.');
  const add = (c, h) => { const x = document.createElement('div'); x.className = c; x.innerHTML = h; el.append(x); return x; };
  const hint = add('hint', `Drag to look around. Tap a design to download it.`), tip = add('tip', ''); tip.hidden = true;
  const bar = add('ctl', `<button class="btn s" data-r="-1" aria-label="Previous design">${o.icons.prev}</button><button class="btn s" data-r="1" aria-label="Next design">${o.icons.next}</button><button class="btn s" data-r="0">Whole view</button>`); let card = null;
  size(); { const [p, a] = home(); cam.position.copy(p); ctl.target.copy(a); } Object.assign(ctl, { enableDamping: !calm, dampingFactor: .09, minDistance: .7, maxDistance: cam.position.distanceTo(ctl.target) * 1.25, maxPolarAngle: PI / 2 - .03, minAzimuthAngle: -1.35, maxAzimuthAngle: 1.35, zoomSpeed: .7 }); ctl.listenToKeyEvents?.(ren.domElement); ctl.addEventListener('change', dirty); ctl.addEventListener('start', () => { fly = null; hint.hidden = true; });
  const close = () => { card?.remove(); card = null; cur = null; ring.visible = false; bar.style.visibility = ''; dirty(); };
  const choose = it => { close(); cur = it; hint.hidden = true; const g = it.mesh; ring.geometry.dispose(); ring.geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(it.w + .03, it.h + .03, .07)); ring.position.copy(g.position); ring.rotation.copy(g.rotation); ring.visible = true;
    const n = new THREE.Vector3(0, 0, 1).applyEuler(g.rotation), fov = cam.fov * PI / 360, dist = Math.max(it.h / 2 / Math.tan(fov), it.w / 2 / Math.tan(fov) / cam.aspect) * 1.75 + .25, at = g.position.clone(); const side = new THREE.Vector3(1, 0, 0).applyEuler(g.rotation); if (el.clientWidth > 860) at.addScaledVector(side, dist * Math.tan(fov) * cam.aspect * .22); else at.y -= dist * .12;
    const b = at.clone().addScaledVector(n, dist); if (it.s.flat) b.z += dist * .22; else b.y += dist * .04; goto(b, at);
    card = add('pick', `<button class="x" data-r="x" aria-label="Close">${o.icons.x}</button>${o.card(it.d, it.p)}`); card.querySelector('h3').style.paddingRight = '28px'; if (el.clientWidth <= 860) bar.style.visibility = 'hidden'; };
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), at = e => { const b = ren.domElement.getBoundingClientRect(); v2.set((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1); ray.setFromCamera(v2, cam); const h = ray.intersectObjects(picks, false)[0]; return h ? h.object.userData : null; };
  let dn = null; ren.domElement.addEventListener('pointerdown', e => dn = [e.clientX, e.clientY]); ren.domElement.addEventListener('pointerup', e => { if (!dn || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 7) return; const it = at(e); it ? choose(it) : cur && close(); });
  ren.domElement.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons) { tip.hidden = true; return; } const it = at(e); if (it !== hov) { hov = it; ren.domElement.style.cursor = it ? 'pointer' : 'grab'; } tip.hidden = !it || it === cur; if (!tip.hidden) { const b = el.getBoundingClientRect(); tip.textContent = it.p.n || it.d.title; tip.style.left = Math.min(el.clientWidth - 110, Math.max(110, e.clientX - b.left)) + 'px'; tip.style.top = Math.max(50, e.clientY - b.top) + 'px'; } }); ren.domElement.addEventListener('pointerleave', () => tip.hidden = true);
  const click = e => { const b = e.target.closest('[data-r]'); if (!b) return; const r = b.dataset.r; if (r === 'x') return close(); if (r === '0') { close(); return goto(...home()); } const i = cur ? place.indexOf(cur) + +r : +r > 0 ? 0 : place.length - 1; choose(place[(i + place.length) % place.length]); };
  el.addEventListener('click', click); const ro = new ResizeObserver(size); ro.observe(el); ren.shadowMap.needsUpdate = true; dirty();
  return { place, choose, stop() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); el.removeEventListener('click', click); ctl.dispose(); scene.traverse(x => { x.geometry?.dispose(); for (const m of [].concat(x.material || [])) if (m.map) { m.map.dispose(); m.dispose(); } }); ren.dispose(); ren.forceContextLoss(); } };
}
