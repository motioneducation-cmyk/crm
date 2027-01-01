/*
 * Orange "new version" strip for the single-page Motion apps (same look as Ticketing, Readiness Tower and Infra 360).
 * Add to a page, before </body>: a script tag with src=/crm/universe/update.js (or a relative path), defer, and data-name="<app name>".
 * NO RELEASE STEP: it compares the page's own published HTML with the copy this tab opened, every minute and whenever
 * the tab comes back into view. Any change to the page shows the strip; there is no version number to bump.
 * It watches only its own page, so an update to one app does not show a strip in the others.
 * The Readiness Tower and Infra 360 have their own strip (version.json): do not add this file there.
 */
(() => {
  'use strict';
  if (window.top !== window.self) return;
  const NAME = document.currentScript.dataset.name || document.title, PAGE = location.origin + location.pathname;
  let opened = null, tag = null, busy = false, shown = false;
  const text = (url, cache) => fetch(url, { cache }).then(r => r.ok ? r.text() : null).catch(() => null);
  const fresh = () => PAGE + '?t=' + Date.now();

  async function check() {
    if (busy || shown) return;
    busy = true;
    try {
      // the copy in the browser cache is the one this tab opened, even when it is already out of date
      if (opened === null) { opened = await text(location.href.split('#')[0], 'force-cache'); if (opened === null) return; }
      // ask for the headers first; download the page only when they have changed
      const h = await fetch(fresh(), { method: 'HEAD', cache: 'no-store' });
      if (!h.ok) return;
      const t = h.headers.get('etag');
      if (t && t === tag) return;
      const now = await text(fresh(), 'no-store');
      if (now === null) return;
      if (now === opened) tag = t; else show();
    } catch (e) { /* offline: try again next time */ } finally { busy = false; }
  }

  function show() {
    shown = true;
    const s = document.createElement('div'), m = document.createElement('span'), a = document.createElement('a');
    s.id = 'upd'; s.setAttribute('role', 'status');
    s.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483000;display:flex;justify-content:center;align-items:center;gap:8px;flex-wrap:wrap;background:#E8562A;color:#fff;padding:12px 16px;font:700 15px/1.3 Inter,-apple-system,system-ui,sans-serif;box-shadow:0 4px 14px rgba(232,86,42,.35);text-align:center';
    m.textContent = 'A new version of ' + NAME + ' is available.';
    a.href = '#'; a.textContent = 'Click here to reload'; a.style.cssText = 'color:#fff;text-decoration:underline;text-underline-offset:3px';
    a.onclick = async e => {
      e.preventDefault(); a.textContent = 'Reloading…';
      // put the new page and this site's own scripts in the browser cache, so the reload cannot bring back the old ones
      const own = [...document.querySelectorAll('script[src],link[rel=stylesheet][href]')].map(n => n.src || n.href).filter(u => u.startsWith(location.origin + '/'));
      await Promise.all([location.href.split('#')[0], ...own].map(u => fetch(u, { cache: 'reload' }).catch(() => {})));
      location.reload();
    };
    s.append(m, a); document.body.append(s);
  }

  check();
  setInterval(check, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
})();
