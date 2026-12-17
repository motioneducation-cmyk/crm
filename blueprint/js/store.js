/* Motion BluePrint: data layer on Supabase (Postgres + row-level security + realtime + private file storage).
   Same API as before: list / get / put / del / upload / save / log. The server decides what each user can see and change. */
window.STORE = (() => {
  const COLS = ['centres', 'designs', 'dev', 'audits', 'actions', 'vendors', 'spocs', 'brand', 'refs', 'overrides', 'activity'];
  const data = Object.fromEntries(COLS.map(c => [c, {}]));
  let mode = 'starting', ready = false, slow = false, readonly = false, subs = [], chan = null;
  const emit = () => subs.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  const sb = () => window.SB;
  const centreOf = (col, id, doc) => col === 'centres' ? id : (doc && doc.centreId) || null;
  const apply = row => { if (!row || !COLS.includes(row.col)) return; data[row.col] = { ...data[row.col], [row.id]: { ...row.data, id: row.id } }; };
  async function init() {
    mode = 'shared';
    const timer = setTimeout(() => { if (!ready) { slow = true; ready = true; emit(); } }, 15000);
    try {
      for (let from = 0; ; from += 1000) {
        const { data: rows, error } = await sb().from('docs').select('col,id,data').order('created_at').range(from, from + 999);
        if (error) throw error;
        rows.forEach(apply);
        if (rows.length < 1000) break;
      }
    } catch (e) { console.error(e); UI.toast('Could not load data: ' + (e.message || e)); }
    ready = true; slow = false; clearTimeout(timer); emit();
    chan = sb().channel('docs-live').on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, p => {
      if (p.eventType === 'DELETE') { const o = p.old || {}; if (o.col && data[o.col]) { const m = { ...data[o.col] }; delete m[o.id]; data[o.col] = m; } }
      else apply(p.new);
      emit();
    }).subscribe();
    readonly = PORTAL.profile && PORTAL.profile.role === 'disabled';
  }
  const inflight = {};
  async function put(col, id, obj) {
    const doc = JSON.parse(JSON.stringify({ ...obj, id, updatedAt: Date.now(), createdAt: obj.createdAt || Date.now() }));
    const prev = data[col][id];
    data[col] = { ...data[col], [id]: doc }; emit();
    const k = col + '/' + id; while (inflight[k]) await inflight[k];
    inflight[k] = (async () => {
      const row = { col, id, centre_id: centreOf(col, id, doc), data: doc };
      const { error } = await sb().from('docs').upsert(row, { onConflict: 'col,id' });
      if (error) { data[col] = { ...data[col] }; if (prev) data[col][id] = prev; else delete data[col][id]; emit(); throw new Error(friendly(error)); }
    })().finally(() => { delete inflight[k]; });
    await inflight[k];
    return doc;
  }
  const friendly = e => { const m = (e && (e.message || e.details)) || 'Save failed'; return /row-level security|permission/i.test(m) ? 'You do not have permission for this action' : m; };
  async function del(col, id) {
    const prev = data[col][id]; const m = { ...data[col] }; delete m[id]; data[col] = m; emit();
    const { error } = await sb().from('docs').delete().eq('col', col).eq('id', id);
    if (error) { data[col] = { ...data[col], [id]: prev }; emit(); throw new Error(friendly(error)); }
  }
  const list = (col, f) => Object.values(data[col]).filter(f || (() => true)).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const get = (col, id) => data[col][id] || null;
  async function upload(file, centreId) {
    const cid = centreId === 'g' ? null : (centreId || APP.centre);
    const safe = (file.name || 'file').replace(/[^\w.\-]+/g, '_').slice(-80);
    const path = (cid ? 'c/' + cid : 'g') + '/' + uid() + '-' + safe;
    if (file.size > 500 * 1024 * 1024) throw new Error('File is larger than 500 MB');
    UI.toast('Uploading ' + file.name + '…');
    const { error } = await sb().storage.from('files').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
    if (error) throw new Error(friendly(error));
    return { path, url: 'sb:' + path, name: file.name, type: file.type, size: file.size, at: Date.now() };
  }
  async function save(filename, content) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content])); a.download = filename; document.body.append(a); a.click(); a.remove(); return { status: 'saved' };
  }
  const uid = p => (p || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  async function log(text, centreId, role) {
    const id = uid('a'), p = PORTAL.profile || {};
    try { await put('activity', id, { at: Date.now(), text, centreId: centreId || null, role: role || null, by: p.id || null, byName: p.name || p.email || null }); } catch (e) {}
  }
  return { init, put, del, list, get, upload, save, log, uid, on: f => subs.push(f),
    get mode() { return mode; }, get ready() { return ready; }, get slow() { return slow; }, get readonly() { return readonly; },
    get hasAssets() { return true; }, get hasDownloads() { return true; }, get user() { return PORTAL.profile; } };
})();
