/* Motion BluePrint: rules engine. Constants mirror data/planner-rules.json of the knowledge base.
   Results never replace formal HO approval. Provisional rules are reported as "Based on unconfirmed specification". */
window.RULES = (() => {
const PITCH = 29 / 12, PLAT = 3.5, GAP = 2;
const ft = x => { const i = Math.round(x * 12), f = Math.floor(i / 12), r = i % 12; return f + '′' + (r ? ' ' + r + '″' : ''); };

function plan(W, L) {
  const seatLen = L - PLAT - GAP, rows = Math.max(0, Math.floor((seatLen + .05) / PITCH));
  const n28 = Math.ceil(rows / 2), rem = rows - n28, n32 = Math.floor(rem / 2), n30 = rem - n32;
  const pick = sz => { let b = null; for (let c = 2; c <= 4; c++) for (const s of sz) for (const m of (c === 2 ? [0] : sz)) {
    const cols = c === 2 ? [s, s] : c === 3 ? [s, m, s] : [s, m, m, s], tot = cols.reduce((a, x) => a + x, 0) / 12, ai = (W - tot) / (c - 1);
    if (ai < 2 || ai > 3.5) continue; const sc = Math.abs(ai - 2.75) - tot / 100; if (!b || sc < b.sc) b = { cols, ai, sc }; } return b; };
  let b = pick([54, 66, 72, 90]), extra = false;
  if (!b) { b = pick([42, 54, 60, 66, 72, 90]); extra = !!b; }
  if (!b) b = { cols: [], ai: 0 };
  const perRow = b.cols.reduce((a, w) => a + Math.floor(w / 18), 0);
  const doors = W <= 22 ? { n: 1, w: 4, pend: false } : W >= 30 ? { n: 2, w: 3, pend: false } : { n: 1, w: 4, pend: true };
  return { W, L, seatLen, rows, n28, n30, n32, cols: b.cols, ai: b.ai, extra, perRow, cap: rows * perRow, doors, spk: L >= 20 ? 4 : 2, sb: W >= 24 ? 86 : W >= 14 ? 75 : 65 };
}
const hAt = (p, i) => i < p.n28 ? 28 : i < p.n28 + p.n30 ? 30 : 32;

/* classroom orientation: teaching wall on the shorter side facing the room's long axis */
const classDims = r => ({ W: r.w, L: r.d });

const STATUS = {
  compliant: ['Compliant', 'ok'], variation: ['Compliant with permitted variation', 'doc'], below: ['Below minimum requirement', 'fail'],
  above: ['Above maximum requirement', 'warn'], missing: ['Missing mandatory component', 'fail'], manual: ['Requires manual verification', 'warn'],
  special: ['Requires special approval', 'warn'], unconfirmed: ['Based on unconfirmed specification', 'pend'], noncompliant: ['Non-compliant', 'fail'] };

function overlap(a, b) { return a.x < b.x + b.w - .05 && b.x < a.x + a.w - .05 && a.z < b.z + b.d - .05 && b.z < a.z + a.d - .05; }

function evaluate(dz) {
  const rooms = dz.rooms || [], out = [], add = (status, title, detail, ref) => out.push({ status, title, detail, ref: ref || null });
  const of = t => rooms.filter(r => r.t === t), A = r => r.w * r.d;
  const tierMin = dz.tier === 'Tier 1' ? 5600 : 4000;
  const area = +dz.area || Math.round((dz.W || 0) * (dz.D || 0));
  add(area >= tierMin ? 'compliant' : 'special', 'Building area', `${area.toLocaleString('en-IN')} sq ft against ${tierMin.toLocaleString('en-IN')} for ${dz.tier}${area < tierMin ? '. Below standard: special approval route' : ''}`);
  // geometry sanity
  rooms.forEach((r, i) => { if (dz.W && (r.x < -.05 || r.z < -.05 || r.x + r.w > dz.W + .05 || r.z + r.d > dz.D + .05)) add('noncompliant', `${r.name || ROOMNAME(r.t)} outside the building`, 'Move or resize it inside the outline', r.id); });
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) if (overlap(rooms[i], rooms[j])) add('noncompliant', 'Rooms overlap', `${rooms[i].name || ROOMNAME(rooms[i].t)} and ${rooms[j].name || ROOMNAME(rooms[j].t)}`, rooms[i].id);
  // classrooms
  const cl = of('cls'), need = dz.tier === 'Tier 1' ? 7 : 6;
  add(cl.length >= need ? (dz.tier === 'Tier 1' ? 'compliant' : 'unconfirmed') : 'below', 'Classrooms', `${cl.length} planned, minimum ${need}${dz.tier === 'Tier 1' ? '' : ' (6 or 7 for Tier 2/3 still to be confirmed)'}`);
  let cap = 0;
  cl.forEach(r => { const d = classDims(r), p = plan(d.W, d.L); cap += p.cap;
    if (!p.cols.length) add('manual', `${r.name || 'Classroom'} (${ft(r.w)} × ${ft(r.d)})`, 'No standard bench combination fits this width with 2–3.5 ft aisles', r.id);
    else if (p.extra) add('unconfirmed', `${r.name || 'Classroom'}`, 'Needs 42″/60″ benches, seen only in the 2025 drawing', r.id);
    if (p.rows < 3) add('below', `${r.name || 'Classroom'}`, 'Too short for 3 rows after platform and gap', r.id);
    if (p.doors.pend) add('unconfirmed', `${r.name || 'Classroom'} door`, 'Door rule for 20–30 ft rooms is pending', r.id);
  });
  if (cl.length) add('compliant', 'Seating capacity (estimate)', `About ${cap} students across ${cl.length} classrooms (assumes 18″ per student)`);
  // pillars
  (dz.pillars || []).forEach(p => { const hit = cl.find(r => p.x >= r.x && p.x <= r.x + r.w && p.z >= r.z && p.z <= r.z + r.d);
    if (hit) add('manual', `Pillar inside ${hit.name || 'classroom'}`, 'Keep students out of the pillar\'s line of sight to the board', hit.id); });
  // front office
  const cc = of('cc');
  add(cc.length >= 2 ? (cc.every(r => A(r) >= 70) ? 'compliant' : 'variation') : 'missing', 'Counselling cabins', `${cc.length} of 2 required${cc.some(r => A(r) < 70) ? '; one is under 9 × 8 ft' : ''}`);
  const dir = of('dir')[0];
  add(!dir ? 'missing' : A(dir) < 100 ? 'noncompliant' : A(dir) < 126 ? 'variation' : 'compliant', 'Director cabin', !dir ? 'Missing' : `${ft(dir.w)} × ${ft(dir.d)}. Reference ≈ 9 × 14 ft; 6 × 6 is not acceptable`, dir && dir.id);
  [['rec', 'Reception & waiting'], ['cm', 'Centre manager cabin'], ['mkt', 'Marketing room'], ['fac', 'Faculty room'], ['brd', 'Boardroom'], ['lab', 'Solution Lab']].forEach(([t, n]) => { if (!of(t).length) add('missing', n, 'Mandatory, not in the layout'); });
  const rec = of('rec')[0];
  if (rec) { const fo = A(rec) + cc.reduce((a, r) => a + A(r), 0); add(fo >= 450 ? 'compliant' : 'variation', 'Front office area', `Reception + counselling ≈ ${Math.round(fo)} sq ft against about 450 (minimum or ideal still pending)`, rec.id);
    if (dz.entrance) { const e = dz.entrance, dx = Math.max(rec.x - e.x, 0, e.x - (rec.x + rec.w)), dzz = Math.max(rec.z - e.z, 0, e.z - (rec.z + rec.d)), dist = Math.hypot(dx, dzz);
      add(dist <= 8 ? 'compliant' : 'manual', 'Reception faces the entrance', dist <= 8 ? 'Reception is next to the main entrance' : `Reception is ${Math.round(dist)} ft from the entrance: confirm it is directly visible`, rec.id); }
    else add('manual', 'Main entrance', 'Mark the main entrance so the reception rule can be checked'); }
  const lab = of('lab')[0]; if (lab) add((lab.n || 0) >= 25 ? 'compliant' : 'unconfirmed', 'Solution Lab computers', `${lab.n || 0} planned against 25–30`, lab.id);
  if (!of('dbt').length) add('manual', 'Doubt counter', 'Not shown (size rule pending)');
  if (!of('ssr').length) add('manual', 'Self-study room', 'Not shown (size rule pending)');
  const g = of('wcg').reduce((a, r) => a + (+r.n || 0), 0), b = of('wcb').reduce((a, r) => a + (+r.n || 0), 0);
  add(!of('wcg').length ? 'missing' : g >= 5 ? 'compliant' : g === 4 ? 'unconfirmed' : 'noncompliant', 'Girls\' washroom', `${g} toilets against 5–6 ideal${g === 4 ? ' (the standard drawing also shows 4)' : ''}`);
  add(!of('wcb').length ? 'missing' : b >= 3 ? 'compliant' : 'noncompliant', 'Boys\' washroom', `${b} toilets + urinals against 3–4 ideal`);
  const co = of('cor'); if (!co.length) add('manual', 'Corridor', 'No corridor drawn');
  else { const w = Math.min(...co.map(r => Math.min(r.w, r.d))); add(w < 4 ? 'noncompliant' : w < 5 ? 'variation' : 'compliant', 'Corridor width', `${ft(w)}: under 4 ft fails, 5 ft is ideal`); }
  const n = s => out.filter(x => x.status === s).length;
  const overall = n('noncompliant') || n('missing') || n('below') ? 'noncompliant' : n('special') ? 'special' : n('manual') || n('unconfirmed') ? 'manual' : n('variation') ? 'variation' : 'compliant';
  return { items: out, overall, cap, counts: Object.fromEntries(Object.keys(STATUS).map(k => [k, n(k)])) };
}
const ROOMNAME = t => (window.MBP && MBP.ROOM_TYPES[t]) || t;

/* Constraint-based generator: classrooms in one band, mandatory non-academic rooms in the other, 5 ft corridor between, entrance at the corridor's end next to reception. */
function generate(W, D, tier, variant) {
  const notes = [], CW = 5, uid = () => Math.random().toString(36).slice(2, 9), h = v => Math.round(v * 2) / 2;
  if (W < 40 || D < 30) return { rooms: [], notes: ['Building is too small to generate a compliant layout (need at least about 40 × 30 ft). Enter real dimensions or draw rooms manually.'], ok: false };
  const fixed = MBP.GEN_ROOMS.filter(r => r[0] !== 'rec').map(r => ({ t: r[0], w: r[1], d: r[2], n: r[3] })).sort((a, b) => b.d - a.d);
  const pack = dOff => { const cols = []; fixed.forEach(r => { const c = cols.find(c => c.sum + r.d <= dOff + .01 && r.w <= c.w * 1.35 && r.w >= c.w * .6); if (c) { c.items.push(r); c.sum += r.d; c.w = Math.max(c.w, r.w); } else cols.push({ items: [r], sum: r.d, w: r.w }); }); return cols; };
  let best = null;
  for (const ratio of [.55, .5, .45, .4, .35]) { const bandA = h((D - CW) * ratio), dOff = D - CW - bandA; if (bandA < 14 || dOff < 10) continue;
    const cols = pack(dOff), recW = Math.max(12, Math.ceil(450 / dOff)), need = cols.reduce((s, c) => s + c.w, 0) + recW;
    const cand = { bandA, dOff, cols, recW, need }; if (need <= W) { best = cand; break; } if (!best || need < best.need) best = cand; }
  const { bandA, dOff, cols, recW, need } = best;
  const clsTop = variant !== 'B', zC = clsTop ? bandA : dOff, zCls = clsTop ? 0 : dOff + CW, zOff = clsTop ? bandA + CW : 0;
  const rooms = [{ id: uid(), t: 'cor', name: 'Corridor 5′', x: 0, z: zC, w: W, d: CW }];
  if (need > W) notes.push(`Mandatory non-academic rooms need about ${Math.ceil(need)} ft of width on one floor but the building is ${Math.round(W)} ft. Rooms were narrowed: review sizes, or plan them on another floor.`);
  const k = need > W ? W / need : 1; let x = 0;
  cols.forEach(c => { const cw = h(c.w * k); let z = zOff;
    c.items.forEach((r, j) => { const d = j === c.items.length - 1 ? zOff + dOff - z : r.d; rooms.push({ id: uid(), t: r.t, name: MBP.ROOM_TYPES[r.t], x, z: h(z), w: cw, d: h(d), n: r.n }); z += r.d; });
    x += cw; });
  const leftover = h(W - x - recW * k);
  if (leftover >= 9) { rooms.push({ id: uid(), t: 'cls', name: 'Classroom', x, z: zOff, w: leftover, d: dOff }); x += leftover; }
  rooms.push({ id: uid(), t: 'rec', name: 'Reception & waiting', x: h(x), z: zOff, w: h(W - x), d: dOff });
  const need7 = tier === 'Tier 1' ? 7 : 6, have = rooms.filter(r => r.t === 'cls').length;
  let n = Math.max(1, Math.round(W / 20)); if (n + have < need7 && W / (need7 - have) >= 12) n = need7 - have;
  const xs = Array.from({ length: n + 1 }, (_, j) => j === n ? W : h(j * W / n));
  for (let j = 0; j < n; j++) rooms.push({ id: uid(), t: 'cls', name: 'Classroom', x: xs[j], z: zCls, w: h(xs[j + 1] - xs[j]), d: bandA });
  let c = 0; rooms.forEach(r => { if (r.t === 'cls') r.name = 'Classroom ' + (++c); });
  if (c < need7) notes.push(`Only ${c} classrooms fit at a workable width (≥ 12 ft); the standard asks for ${need7}. Consider another floor or special approval.`);
  rooms.filter(r => r.t === 'cc').forEach((r, j) => r.name = 'Counselling ' + (j + 1));
  return { rooms, entrance: { x: W, z: zC + CW / 2 }, notes, ok: true, variant: variant || 'A' };
}
return { plan, hAt, evaluate, generate, STATUS, ft, PLAT, GAP, PITCH };
})();
