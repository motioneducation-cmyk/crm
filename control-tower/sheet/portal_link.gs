
/* ===================== Portal link (Control Tower) =====================
 * Sheet -> portal: after every edit (installable onEdit trigger), every 10-minute auto-sync, and on "poke" from the portal,
 * the script sends a full snapshot of "Study Center Master" + "Stakeholder Directory" (only when something changed).
 * Portal -> sheet: edits made in the portal are queued in the portal database; the script pulls them, writes the cells,
 * and confirms. Each master row carries a permanent "Portal Row ID" (last column) so rows match even when codes repeat.
 */
var PORTAL = {
  RPC: 'https://namzpdkocxmgoxkqjizf.supabase.co/rest/v1/rpc/',
  KEY: 'sb_publishable_ENk87UA8O5EH31SNhwSK4w_Yexuk7nm',   // public key; the sync key below is the real check
  ID_HDR: 'Portal Row ID',
  SKIP: { 'Last Synced (IST)': 1 }                          // changes every run, not business data
};
function portalKey_() { return PropertiesService.getScriptProperties().getProperty('PORTAL_SYNC_KEY'); }
function portalRpc_(fn, body) {
  var r = UrlFetchApp.fetch(PORTAL.RPC + fn, { method: 'post', contentType: 'application/json', headers: { apikey: PORTAL.KEY },
    payload: JSON.stringify(body), muteHttpExceptions: true });
  var code = r.getResponseCode(), txt = r.getContentText();
  if (code >= 300) throw new Error(fn + ' ' + code + ': ' + txt.slice(0, 300));
  return txt ? JSON.parse(txt) : null;
}
function newRowId_() { return 'R-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(); }

// make sure every master row has a Portal Row ID; returns {sh, hdr, v, idC}
function masterGrid_(ss) {
  var sh = ss.getSheetByName(CFG.MASTER_TAB), lastCol = sh.getLastColumn();
  var hdr = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(t_);
  while (hdr.length && !hdr[hdr.length - 1]) hdr.pop();
  var idC = hdr.indexOf(PORTAL.ID_HDR);
  if (idC < 0) {
    idC = hdr.length; if (sh.getMaxColumns() < idC + 1) sh.insertColumnsAfter(sh.getMaxColumns(), 1);
    sh.getRange(1, idC + 1).setValue(PORTAL.ID_HDR).setFontWeight('bold').setBackground('#E3E3E8');
    sh.getRange(1, idC + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    hdr.push(PORTAL.ID_HDR);
  }
  var n = Math.max(sh.getLastRow(), 1), v = sh.getRange(1, 1, n, hdr.length).getDisplayValues();
  var codeC = hdr.indexOf('Study Center Code'), nameC = hdr.indexOf('Study Center Name'), seen = {}, fixes = [];
  for (var r = 1; r < v.length; r++) {
    var has = t_(v[r][codeC]) || t_(v[r][nameC]); if (!has) continue;
    var id = t_(v[r][idC]);
    if (!id || seen[id]) { id = newRowId_(); v[r][idC] = id; fixes.push(r); }   // copied rows get a fresh ID
    seen[id] = 1;
  }
  fixes.forEach(function (r) { sh.getRange(r + 1, idC + 1).setNumberFormat('@').setValue(v[r][idC]); });
  return { sh: sh, hdr: hdr, v: v, idC: idC };
}
function dirGrid_(ss) {
  var sh = ss.getSheetByName(CFG.DIR_TAB); if (!sh) return null;
  var W = Math.max(sh.getLastColumn(), 8), v = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), W).getDisplayValues();
  return { sh: sh, hdr: v[0].map(t_), v: v };
}
function personKey_(email, name) {
  email = t_(email).toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email) ? email : 'name:' + t_(name).toLowerCase().replace(/\s+/g, ' ');
}

function portalSnapshot_(ss) {
  var m = masterGrid_(ss), centers = [];
  for (var r = 1; r < m.v.length; r++) {
    var id = t_(m.v[r][m.idC]); if (!id) continue;
    var f = {}; m.hdr.forEach(function (h, c) { if (h && !PORTAL.SKIP[h] && h !== PORTAL.ID_HDR) f[h] = t_(m.v[r][c]); });
    centers.push({ row_key: id, sheet_row: r + 1, fields: f });
  }
  var d = dirGrid_(ss), people = [];
  if (d) for (var i = 1; i < d.v.length; i++) {
    var p = {}; d.hdr.forEach(function (h, c) { if (h) p[h] = t_(d.v[i][c]); });
    if (p['Full Name']) people.push({ fields: p });
  }
  return { centers: centers, people: people };
}

// send the sheet to the portal when anything changed (or when forced)
function portalPush_(ss, reason, force) {
  var snap = portalSnapshot_(ss), props = PropertiesService.getScriptProperties();
  var h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(snap), Utilities.Charset.UTF_8));
  if (!force && props.getProperty('portalHash') === h) return { skipped: true };
  var res = portalRpc_('ct_sheet_push', { p_secret: portalKey_(), p: { full: true, reason: reason, centers: snap.centers, people: snap.people } });
  props.setProperty('portalHash', h);
  return res;
}

// write the portal's queued edits into the sheet
function portalPull_(ss) {
  var changes = portalRpc_('ct_sheet_pull', { p_secret: portalKey_() }) || [];
  if (!changes.length) return 0;
  var m = masterGrid_(ss), d = dirGrid_(ss), results = [];
  changes.forEach(function (ch) {
    var out = { id: ch.id, result: 'ok' };
    try {
      if (ch.entity === 'center') {
        var r = -1; for (var i = 1; i < m.v.length; i++) if (t_(m.v[i][m.idC]) === ch.row_key) { r = i; break; }
        if (r < 0) {
          if (ch.op !== 'upsert') throw new Error('row not found');
          r = m.v.length; var blank = m.hdr.map(function () { return ''; }); blank[m.idC] = ch.row_key; m.v.push(blank);
          m.sh.getRange(r + 1, m.idC + 1).setNumberFormat('@').setValue(ch.row_key);
        }
        var bad = [];
        Object.keys(ch.fields || {}).forEach(function (h) {
          var c = m.hdr.indexOf(h); if (c < 0 || h === PORTAL.ID_HDR) return;
          try { m.sh.getRange(r + 1, c + 1).setNumberFormat('@').setValue(ch.fields[h]); m.v[r][c] = ch.fields[h]; } catch (e) { bad.push(h); }
        });
        out.row_key = ch.row_key; out.sheet_row = r + 1;
        if (bad.length) out.result = 'written except ' + bad.join(', ') + ' (sheet dropdown rule)';
      } else if (ch.entity === 'person' && d) {
        var key = ch.fields._key || ch.row_key, H = d.hdr, n = H.indexOf('Full Name'), em = H.indexOf('Zoho Email'), sid = H.indexOf('Stakeholder ID'), r2 = -1;
        for (var j = 1; j < d.v.length; j++) {
          var k1 = personKey_(em >= 0 ? d.v[j][em] : '', d.v[j][n]), k2 = sid >= 0 ? t_(d.v[j][sid]).toLowerCase() : '';
          if (k1 === key || (k2 && k2 === key) || 'name:' + t_(d.v[j][n]).toLowerCase() === key) { r2 = j; break; }
        }
        if (r2 < 0) { r2 = d.v.length; d.v.push(H.map(function () { return ''; })); }
        var f = {}; Object.keys(ch.fields || {}).forEach(function (h) { if (h !== '_key') f[h] = ch.fields[h]; });
        if (f['Zoho Email'] && sid >= 0) f['Stakeholder ID'] = f['Zoho Email'];
        var bad2 = [];
        Object.keys(f).forEach(function (h) {
          var c = H.indexOf(h); if (c < 0) return;
          try { d.sh.getRange(r2 + 1, c + 1).setNumberFormat('@').setValue(f[h]); d.v[r2][c] = f[h]; } catch (e) { bad2.push(h); }
        });
        if (bad2.length) out.result = 'written except ' + bad2.join(', ') + ' (sheet dropdown rule)';
      }
    } catch (e) { out.result = 'error: ' + (e.message || e); }
    results.push(out);
  });
  portalRpc_('ct_sheet_ack', { p_secret: portalKey_(), p_results: results });
  return results.length;
}

// one full round: portal edits into the sheet, then the sheet to the portal
function portalSync_(reason, force) {
  if (!portalKey_()) return 'Portal link not set up.';
  var lock = LockService.getScriptLock(); if (!lock.tryLock(25000)) return 'Busy.';
  var ss = SpreadsheetApp.getActive(), log = tab_(ss, CFG.LOG_TAB), t0 = Date.now();
  try {
    var pulled = portalPull_(ss), res = portalPush_(ss, reason, force || pulled > 0);
    // edits typed while we were sending: one more pass
    if (!res.skipped) { var again = portalPush_(ss, reason, false); if (!again.skipped) res = again; }
    if (pulled || !res.skipped) log.appendRow([stamp_(), 'portal ' + reason, 'OK', pulled ? pulled + ' portal edit(s) written' : '', '',
      '', res.skipped ? '' : 'sent ' + (res.centers_written || 0) + ' centers, ' + (res.people_written || 0) + ' people', Math.round((Date.now() - t0) / 1000), '']);
    return 'Portal: ' + pulled + ' edit(s) from portal written; ' + (res.skipped ? 'no sheet changes to send.' : 'sheet sent.');
  } catch (e) {
    log.appendRow([stamp_(), 'portal ' + reason, 'ERROR', '', '', '', '', Math.round((Date.now() - t0) / 1000), String(e && e.message || e)]);
    return 'Portal error: ' + e;
  } finally { lock.releaseLock(); }
}

// installable trigger: a person edited the master or the directory
function portalOnEdit(e) {
  try { var n = e && e.range && e.range.getSheet().getName(); if (n && n !== CFG.MASTER_TAB && n !== CFG.DIR_TAB) return; } catch (x) {}
  portalSync_('edit', false);
}
// the portal pokes this web app right after an edit, so changes reach the sheet within seconds
function doGet(e) { return ContentService.createTextOutput(portalSync_('poke', false)); }
function doPost(e) { return doGet(e); }
function portalSyncNow() { SpreadsheetApp.getActive().toast(portalSync_('manual', true), 'Portal sync', 8); }
function portalInstallEditTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'portalOnEdit') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('portalOnEdit').forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();
}
