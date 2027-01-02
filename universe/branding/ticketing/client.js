/* ---------- Centre requests from the Branding Repository: the POC closes, asks, or sends to Millin Sir ---------- */
let CRQ = {list: [], loaded: false, err: '', seg: 'wait'};
const CRQ_IC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10.5V20h16v-9.500M3 10l2-5.500h14L21 10M9.500 20v-5.500h5V20"/></svg>';
function crqOn(){ return D && D.user && (D.user.role === 'ops' || D.user.role === 'admin'); }
function crqWait(){ return CRQ.list.filter(r => r.state === 'With POC'); }
function crqNo(r){ return 'CR-' + ('000' + r.no).slice(-4); }
function crqLoad(show){
  if (!crqOn()) return;
  google.script.run.withSuccessHandler(l => { CRQ.list = l || []; CRQ.loaded = true; CRQ.err = ''; renderNav(); if (VIEW === 'creq') renderCreq(); else if (VIEW === 'dash') crqBanner(); if (show) toast('Up to date'); })
    .withFailureHandler(e => { CRQ.err = e.message; if (VIEW === 'creq') renderCreq(); }).brList();
}
function crqBanner(){ const n = crqWait().length, v = $('view'), o = $('crqb'); if (o) o.remove(); if (!n || VIEW !== 'dash') return; const b = document.createElement('div'); b.id = 'crqb'; b.className = 'banner'; b.style.cursor = 'pointer'; b.innerHTML = 'Centre requests: <b>' + n + ' waiting for you</b> · tap to open ›'; b.onclick = () => go('creq'); const h = v.querySelector('.hero'); if (h) h.after(b); else v.prepend(b); }
function crqState(r){ return r.state === 'With POC' ? ['b-orange','To decide'] : r.state === 'Needs details' ? ['b-amber','Waiting for centre'] : r.state === 'With branding' ? ['b-blue', r.ticket ? r.ticket + ' · ' + r.stage : 'Sent to branding'] : r.state === 'Completed' ? ['b-green','Completed'] : ['b-grey', r.stage || 'Closed']; }
function renderCreq(){
  const S = {wait: ['To decide', r => r.state === 'With POC'], ask: ['Waiting for centre', r => r.state === 'Needs details'], sent: ['With branding', r => r.state === 'With branding'], done: ['Finished', r => r.state === 'Completed' || r.state === 'Closed']};
  const L = CRQ.list.filter(S[CRQ.seg][1]);
  let h = '<div class="chips">' + Object.keys(S).map(k => '<span class="chip ' + (CRQ.seg === k ? 'on' : '') + '" onclick="CRQ.seg=\'' + k + '\';renderCreq()">' + S[k][0] + ' <em>' + CRQ.list.filter(S[k][1]).length + '</em></span>').join('') + '</div>';
  if (CRQ.err) h += '<div class="banner">' + esc(CRQ.err) + '</div>';
  h += '<div class="list">' + (L.length ? L.map(r => { const s = crqState(r); return '<div class="li" onclick="openCreq(\'' + r.id + '\')"><div class="lm"><b>' + crqNo(r) + ' · ' + esc(r.centre) + '</b><span>' + esc(r.kind) + ' · ' + esc(String(r.brief).replace(/\s+/g, ' ').slice(0, 90)) + (D.user.role === 'admin' && r.poc ? ' · POC ' + esc(r.poc) : '') + '</span></div><span class="badge ' + s[0] + '">' + esc(s[1]) + '</span><span class="eta">' + fmtIso(r.need_by) + '</span><i class="chev">›</i></div>'; }).join('') : '<div class="li empty2">' + (CRQ.loaded ? (CRQ.seg === 'wait' ? 'No centre request is waiting for you' : 'Nothing here') : 'Loading…') + '</div>') + '</div>';
  $('view').innerHTML = h;
}
function crqKey(s){ return String(s || '').toLowerCase().replace(/ludhiyana/, 'ludhiana').replace(/[^a-z0-9]/g, ''); }
function crqCentre(n){ const k = crqKey(n), L = D.lists.centres; return L.find(c => crqKey(c) === k) || L.find(c => crqKey(c).length > 4 && (k.indexOf(crqKey(c)) === 0 || crqKey(c).indexOf(k) === 0)) || ''; }
function openCreq(id){
  const r = CRQ.list.find(x => x.id === id); if (!r) return;
  const kv = (k, v) => v ? '<div class="k">' + k + '</div><div>' + v + '</div>' : '', s = crqState(r), L = D.lists, c = crqCentre(r.centre), eta = r.need_by < D.today ? D.today : r.need_by;
  const ph = String(r.phone || '').replace(/[^\d+]/g, ''), can = r.state === 'With POC' || r.state === 'Needs details';
  const link = u => '<a href="' + esc(u) + '" target="_blank" rel="noopener">Open</a>';
  let h = '<div class="dh"><div style="min-width:0"><h2>' + crqNo(r) + ' · ' + esc(r.centre) + '</h2><div style="margin-top:6px"><span class="badge ' + s[0] + '">' + esc(s[1]) + '</span></div></div><button class="x" onclick="closeDrawer()">×</button></div><div class="db"><div class="sec">What the centre needs</div><div class="kv">' +
    kv('Type', esc(r.kind)) + kv('Details', '<span style="white-space:pre-wrap">' + esc(r.brief) + '</span>') + kv('Size / qty', esc(r.size)) + kv('Needed by', fmtIso(r.need_by)) + kv('Priority', esc(r.priority)) + kv('Asked by', esc(r.by) + '<br><span class="note">' + esc(r.email) + (ph ? ' · <a href="tel:' + esc(ph) + '">' + esc(ph) + '</a>' : '') + '</span>') + kv('POC', esc(r.poc)) +
    kv('Based on', r.design ? '<a href="https://motioneducation-cmyk.github.io/crm/universe/branding/#/d/' + encodeURIComponent(r.design) + '" target="_blank" rel="noopener">' + esc(r.design_title) + '</a>' : '') + kv('Reference', (r.links || []).map(link).join(' · ')) + kv('Ticket', r.ticket ? '<a href="#" onclick="openTask(\'' + esc(r.ticket) + '\');return false">' + esc(r.ticket) + '</a>' : '') + '</div>';
  if (can) h += '<div class="sec">Next step</div><div class="act" style="border-color:#ffd4c2"><h4>Send to Millin Sir</h4><div class="f"><label>Centre</label><select id="q_c">' + opts(L.centres, c, 'Choose centre') + '</select></div><div class="row2"><div class="f"><label>Type</label><select id="q_t">' + opts(L.types, r.kind, 'Choose type') + '</select></div><div class="f"><label>Priority</label><select id="q_p">' + opts(L.priorities, r.priority, 'Choose') + '</select></div></div><div class="f"><label>Details</label><textarea id="q_b" rows="5">' + esc(r.brief) + '</textarea></div><div class="row2"><div class="f"><label>Size / qty</label><input id="q_s" value="' + esc(r.size) + '"></div><div class="f"><label>Needed by</label><input type="date" id="q_e" min="' + D.today + '" value="' + eta + '"></div></div><button class="btn primary big" onclick="crqSend(\'' + r.id + '\',this)">Send to Millin Sir</button></div>' +
    '<details class="act"><summary class="sumh">Ask the centre for a detail</summary><div style="height:12px"></div><div class="f"><textarea id="q_ask" rows="3" placeholder="What is missing?"></textarea></div><button class="btn" onclick="crqAct(\'' + r.id + '\',\'ask\',this)">Send question</button></details>' +
    '<details class="act"><summary class="sumh">Close this request</summary><div style="height:12px"></div><div class="f"><textarea id="q_close" rows="3" placeholder="Reason for the centre. Example: this design is already in the repository."></textarea></div><button class="btn red" onclick="crqAct(\'' + r.id + '\',\'close\',this)">Close request</button></details>';
  h += '<div class="sec">History</div><div class="hist">' + r.log.slice().reverse().map(l => '<div><b>' + esc(l.what) + '</b><span class="note">' + esc(l.who) + ' · ' + new Date(l.at).toLocaleString('en-IN', {timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'}) + '</span>' + (l.note ? '<div style="white-space:pre-wrap;margin-top:3px">' + esc(l.note) + '</div>' : '') + '</div>').join('') + '</div></div>';
  $('drawer').innerHTML = h; $('drawer').classList.add('open'); $('shade').style.display = 'block'; const db = $('drawer').querySelector('.db'); if (db) db.scrollTop = 0;
}
function crqRun(b, t, ok, fn, args){ b.disabled = true; const o = b.textContent; b.textContent = t; const g = google.script.run.withSuccessHandler(() => { toast(ok); closeDrawer(); crqLoad(); setTimeout(load, 1500); }).withFailureHandler(e => { toast(e.message, true); b.disabled = false; b.textContent = o; }); g[fn].apply(g, args); }
function crqAct(id, act, b){ const n = $('q_' + act).value.trim(); if (n.length < 2) return toast('Write a note for the centre', true); crqRun(b, 'Saving…', act === 'ask' ? 'Question sent to the centre' : 'Request closed', 'brAct', [id, act, n]); }
function crqSend(id, b){
  const r = CRQ.list.find(x => x.id === id), f = {centre: $('q_c').value, type: $('q_t').value, priority: $('q_p').value, brief: $('q_b').value.trim(), size: $('q_s').value.trim(), eta: $('q_e').value, poc: r.poc, by: r.by};
  if (!f.centre || !f.type || !f.priority || !f.brief || !f.eta) return toast('Please fill centre, type, priority, details and needed-by date', true);
  f.attachments = (r.links || []).map((u, i) => 'Reference ' + (i + 1) + ': ' + u).concat(r.design ? ['Design in the repository: https://motioneducation-cmyk.github.io/crm/universe/branding/#/d/' + r.design] : []).join('\n');
  crqRun(b, 'Sending…', 'Sent to Millin Sir', 'brForward', [id, r.no, f]);
}

