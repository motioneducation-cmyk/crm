/* New-version strip (same as the Branding CRM). The page remembers blueprint/version.json as it was when it opened,
   checks it every minute and whenever the tab comes back into view, and shows an orange strip when it has changed.
   RELEASE RULE: bump "version" in blueprint/version.json with every update, or nobody sees the strip. */
(() => {
  let loaded = null, shown = false;
  const read = () => fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => j && j.version).catch(() => null);
  async function check() {
    const v = await read(); if (!v) return;
    if (loaded === null) { loaded = v; return; }
    if (v === loaded || shown) return;
    shown = true;
    const s = document.createElement('div');
    s.id = 'upd';
    s.setAttribute('role', 'status');
    s.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:300;display:flex;justify-content:center;align-items:center;gap:8px;flex-wrap:wrap;background:#E8562A;color:#fff;padding:10px 16px;font:600 14px/1.3 Inter,-apple-system,system-ui,sans-serif;box-shadow:0 4px 14px rgba(232,86,42,.35);text-align:center';
    s.innerHTML = '<span>A new version of Motion Infra 360° is available.</span><a href="#" style="color:#fff;font-weight:700;text-decoration:underline">Click here to reload</a>';
    s.querySelector('a').onclick = async e => {
      e.preventDefault(); e.target.textContent = 'Reloading…';
      /* refresh this site's own scripts and styles in the browser cache, so the reload gets the new files */
      const own = [...document.querySelectorAll('script[src],link[rel=stylesheet][href]')].map(n => n.src || n.href).filter(u => u.startsWith(location.origin));
      await Promise.all(own.map(u => fetch(u, { cache: 'reload' }).catch(() => {})));
      location.reload();
    };
    document.body.append(s);
  }
  check();
  setInterval(check, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
})();
