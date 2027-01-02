
/* =====================================================================
 * Centre requests from the Branding Repository (2 Jan 2027).
 * Study centres ask for a design there; the request waits here for the centre's Ops POC, who closes it, asks for a
 * detail, or sends it to Millin Sir as a normal branding request. Nothing is copied into the sheet before that.
 * The script proves itself to the repository's database with a key kept only in Script Properties (BR_KEY);
 * the database stores its SHA-256. Copy of this code: universe/branding/ticketing in the crm repo.
 * ===================================================================== */
const BR = { url: 'https://namzpdkocxmgoxkqjizf.supabase.co/rest/v1/rpc/bl_bridge', pub: 'sb_publishable_ENk87UA8O5EH31SNhwSK4w_Yexuk7nm', folder: '', app: 'https://motioneducation-cmyk.github.io/crm/universe/branding/' };
/** Run once from the editor: makes the key and shows only its fingerprint. */
function brSetup() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('BR_KEY')) p.setProperty('BR_KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  const h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, p.getProperty('BR_KEY'), Utilities.Charset.UTF_8).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
  Logger.log('BR fingerprint: ' + h);
  return h;
}
function brCall_(op, p) {
  const key = PropertiesService.getScriptProperties().getProperty('BR_KEY');
  if (!key) throw new Error('The Branding Repository is not connected yet.');
  const res = UrlFetchApp.fetch(BR.url, { method: 'post', contentType: 'application/json', headers: { apikey: BR.pub }, payload: JSON.stringify({ p_key: key, p_op: op, p: p || {} }), muteHttpExceptions: true });
  let j = null; try { j = JSON.parse(res.getContentText()); } catch (e) {}
  if (res.getResponseCode() >= 300) throw new Error((j && j.message) || 'The Branding Repository did not answer. Please try again.');
  return j;
}
function brMe_(u) {
  if (u.role !== 'ops' && u.role !== 'admin') throw new Error('Only the Ops team can handle centre requests.');
  const d = directory_()[u.name] || {};
  return { by: u.name, name: u.name, email: String(d.email || u.email).toLowerCase(), all: u.role === 'admin' || /lead/i.test(u.roleText) };
}
/** Requests of this POC's centres; the Ops leads see every centre. */
function brList() { const u = currentUser_(); if (u.role !== 'ops' && u.role !== 'admin') return []; return brCall_('list', brMe_(u)); }
/** act: 'close' or 'ask', with a note for the centre. */
function brAct(id, act, note) {
  if (['close', 'ask'].indexOf(act) === -1) throw new Error('Unknown step');
  brCall_('act', Object.assign(brMe_(currentUser_()), { id: id, act: act, note: String(note || '').slice(0, 1400) }));
  return 'ok';
}
/** Send to Millin Sir: first marked in the repository (so it cannot be sent twice), then raised like any other request. */
function brForward(id, no, f) {
  const u = currentUser_(), me = brMe_(u), tag = 'CR-' + ('000' + Number(no)).slice(-4);
  ['centre', 'type', 'brief', 'priority', 'eta'].forEach(k => { if (!String(f[k] || '').trim()) throw new Error('Please fill centre, type, priority, details and needed-by date.'); });
  brCall_('act', Object.assign(me, { id: id, act: 'forward', note: '' }));
  try {
    return raiseRequest({ requestedBy: u.role === 'admin' && listsCached_().ops.indexOf(f.poc) > -1 ? f.poc : u.name, centre: f.centre, type: f.type, priority: f.priority, size: f.size, eta: f.eta, brief: String(f.brief).trim() + '\n\n' + tag + ' · centre request from the Branding Repository' + (f.by ? ' · ' + f.by : ''), attachments: f.attachments });
  } catch (e) {
    brCall_('act', Object.assign(me, { id: id, act: 'unsend' }));
    throw e;
  }
}
/** Every 5 minutes, after syncTracker: tell POCs about new requests, tell centres where their ticket is, and read the branding folder once an hour. */
function brSync() {
  const P = PropertiesService.getScriptProperties();
  if (!P.getProperty('BR_KEY')) return;
  const dir = directory_(), no_ = n => 'CR-' + ('000' + n).slice(-4);
  brCall_('mail').forEach(r => {
    const who = dir[r.poc] && dir[r.poc].email ? [r.poc] : admins_(), last = r.log[r.log.length - 1] || {};
    notify_(who, (last.what === 'Details added' ? 'Centre answered: ' : 'Centre request: ') + no_(r.no) + ' (' + r.centre + ')', [r.centre + ' needs a design from the Branding team.', '', 'Type: ' + r.kind, 'Needed by: ' + r.need_by, 'Details: ' + r.brief, last.what === 'Details added' ? 'Answer: ' + last.note : '', '', 'Open Centre requests in the CRM to close it, ask for a detail, or send it to Millin Sir.']);
  });
  const open = brCall_('open');
  if (open.length) {
    const sh = ss_().getSheetByName(CFG.tracker), hd = headerMap_(sh), n = sh.getLastRow() - CFG.firstDataRow + 1, rows = n > 0 ? sh.getRange(CFG.firstDataRow, 1, n, hd.length).getDisplayValues() : [];
    const col = k => findCol_(hd, FIELDS[k]) - 1, c = {}; ['brief', 'status', 'assignedTo', 'approval', 'final', 'link', 'reqBy'].forEach(k => c[k] = col(k));
    const out = [];
    open.forEach(o => {
      const row = rows.find(r => r[c.reqBy] && r[c.brief].indexOf('\n' + no_(o.no) + ' · centre request') > -1); if (!row) return;
      const st = row[c.status], stage = st === 'Cancelled' ? 'Cancelled' : st === 'Closed' || row[c.final] === 'Accepted' ? 'Completed' : !row[c.assignedTo] ? 'Waiting for a designer' : st === 'On Hold' ? 'On hold' : st === 'Delivered' && row[c.approval] === 'Approved' && row[c.final] !== 'Changes Requested' ? 'Final check by Operations' : st === 'Delivered' && row[c.approval] !== 'Rework Needed' && row[c.final] !== 'Changes Requested' ? 'Lead review' : 'In design';
      if (o.ticket && o.stage === stage) return;
      const r = { no: o.no, ticket: row[0], stage: stage };
      if (stage === 'Completed') { const b = row[c.link].split(/^## .*$/m).filter(x => /https?:/.test(x)).pop() || ''; r.output = (b.match(/https:\/\/\S+/g) || []).slice(0, 8); }
      out.push(r);
    });
    if (out.length) brCall_('status', { rows: out });
  }
  if (Date.now() - Number(P.getProperty('BR_SCAN') || 0) > 55 * 60000) { brScan(); P.setProperty('BR_SCAN', String(Date.now())); }
}
/** Reads the names of all files in the branding Drive folder (BR_FOLDER) and its subfolders; changes nothing in Drive. */
function brScan() {
  const root = PropertiesService.getScriptProperties().getProperty('BR_FOLDER') || BR.folder; if (!root) return 0;
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, rows = []; let q = [[root, '']], guard = 0;
  while (q.length && guard++ < 200) {
    const [id, path] = q.shift(); let page = '';
    do {
      const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files?pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=nextPageToken,files(id,name,mimeType,size,modifiedTime)&q=' + encodeURIComponent("'" + id + "' in parents and trashed = false") + (page ? '&pageToken=' + encodeURIComponent(page) : ''), { headers: auth, muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) throw new Error('Drive folder could not be read (' + res.getResponseCode() + ')');
      const j = JSON.parse(res.getContentText()); page = j.nextPageToken || '';
      j.files.forEach(f => { if (f.mimeType === 'application/vnd.google-apps.folder') q.push([f.id, (path ? path + '/' : '') + f.name]); else if (f.mimeType.indexOf('application/vnd.google-apps') !== 0) rows.push({ id: f.id, name: f.name, folder: path, bytes: Number(f.size) || 0, modified: f.modifiedTime }); });
    } while (page);
  }
  if (!rows.length) return 0;
  return brCall_('files', { rows: rows }).n;
}
