/** @OnlyCurrentDoc */
/* Live Work Board link for the Master Project Tracker.
 * Every 10 minutes, new rows of the "AI Sync Log" tab become entries on the board. Uses no AI and no paid service.
 * Set up once: run startWorkBoard, then open the link in its log and press Connect. The key is made here; the board gets only its SHA-256.
 * Sends only: date, AI, project, task, work completed, files. Emails and phone numbers are masked.
 */
var WB = { PAUSED: true,   // true: new rows are skipped, not kept for later
  URL: 'https://namzpdkocxmgoxkqjizf.supabase.co/rest/v1/rpc/mw_ingest', KEY: 'sb_publishable_ENk87UA8O5EH31SNhwSK4w_Yexuk7nm', TAB: 'AI Sync Log', PROJECTS: 'Projects',
  NAMES: { P01: 'Action Plan', P02: 'Motion.Store', P03: 'Motion Support CRM', P04: 'Ticketing 360', P05: 'Foundation Day 2026', P10: 'Motion Infra 360', P11: 'Readiness Tower', P13: 'Motion Universe' } };
function startWorkBoard() {
  var P = PropertiesService.getScriptProperties(), key = P.getProperty('WORK_BOARD_KEY');
  if (!key) { key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); P.setProperty('WORK_BOARD_KEY', key); }
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sendWorkLog') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sendWorkLog').timeBased().everyMinutes(10).create();
  console.log('Open this link and press Connect: https://motioneducation-cmyk.github.io/crm/universe/work/#connect=worklog.' + wbHex_(key));
}
function wbMask_(s, n) { return String(s || '').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email hidden]').replace(/\+?(?:\d[\s-]?){9,}\d/g, '[number hidden]').replace(/(password|secret|token|api key)\s*['":=(]+[^'")\s][^'")]*['")]?/gi, '$1 [hidden]').replace(/\s+/g, ' ').trim().slice(0, n); }
function wbDate_(s) {   // styles used in the log: 2026-12-25 16:45, 23-12-2026 20:10 and 17/12/2026, 17:50, in IST
  s = s.replace(/\//g, '-').replace(',', ''); var m = /^(\d{4})-(\d\d)-(\d\d)(?:\s+(\d\d?):(\d\d))?/.exec(s), d = m && [m[1], m[2], m[3], m[4], m[5]];
  if (!d) { m = /^(\d\d?)-(\d\d?)-(\d{4})(?:\s+(\d\d?):(\d\d))?/.exec(s); d = m && [m[3], m[2], m[1], m[4], m[5]]; }
  if (!d) return null; var p = function (x) { return ('0' + (x || '0')).slice(-2); };
  return d[0] + '-' + p(d[1]) + '-' + p(d[2]) + 'T' + (d[3] ? p(d[3]) + ':' + p(d[4]) : '12:00') + ':00+05:30';
}
function wbHex_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function wbId_(s) { var h = wbHex_(s);
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32); }
function wbEntries_(rows, names, first) {
  return rows.map(function (r, i) { var task = wbMask_(r[3], 300), at = wbDate_(String(r[0]).trim()); if (!task || !at) return null;   // no readable date: left out, never shown as today
     var id = String(r[2] || '').trim();
    return { id: wbId_(r.slice(0, 6).join('\u0001')), kind: 'task', title: task, project: WB.NAMES[id] || names[id] || 'General', detail: wbMask_(r[4], 1800), at: at,
      tech: { ai: wbMask_(r[1], 40), project_id: id, files: wbMask_(r[5], 1500), sheet_row: first + i } }; }).filter(Boolean);
}
function sendWorkLog() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return;
  try {
    var P = PropertiesService.getScriptProperties(), key = P.getProperty('WORK_BOARD_KEY'); if (!key) throw new Error('Run startWorkBoard first');
    var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(WB.TAB), last = sh.getLastRow(), from = Number(P.getProperty('WORK_BOARD_ROW') || 1) + 1; if (last < from) from = Math.max(2, last - 20);
    if (WB.PAUSED) { P.setProperty('WORK_BOARD_ROW', String(last)); return; }
    var names = {}; ss.getSheetByName(WB.PROJECTS).getDataRange().getDisplayValues().forEach(function (r) { names[r[0]] = r[1].slice(0, 60); });
    while (from <= last) { var n = Math.min(50, last - from + 1), list = wbEntries_(sh.getRange(from, 1, n, 10).getDisplayValues(), names, from);
      var r = UrlFetchApp.fetch(WB.URL, { method: 'post', contentType: 'application/json', headers: { apikey: WB.KEY }, payload: JSON.stringify({ p_key: key, p_entries: list, p_info: { version: '1.0' } }), muteHttpExceptions: true });
      if (r.getResponseCode() >= 300) throw new Error('Board ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
      from += n; P.setProperty('WORK_BOARD_ROW', String(from - 1)); }
  } finally { lock.releaseLock(); }
}
