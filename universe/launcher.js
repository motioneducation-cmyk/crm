/*
 * Motion apps button (nine dots) for every Motion app.
 * Add to a page: a script tag with src=/crm/universe/launcher.js, defer, and these two attributes.
 * (Keep closing script tags out of this file: the Claude pages carry it inline.)
 *   data-app   id of the app the page belongs to (marked "You are here")
 *   data-slot  CSS selector of the header that holds the button. It is put back if the page redraws its header.
 * To add or change an app, edit APPS below. The two Claude pages (Connect 360, Quarterly Audit) carry a copy of this file: update them too.
 * It only shows links. It reads no page data and stores nothing.
 */
(function () {
  'use strict';
  const me = document.currentScript, HERE = me.dataset.app, SLOT = me.dataset.slot;
  // id, name, link, icon, two colours
  const APPS = [
    ['universe', 'Motion Universe', 'https://motioneducation-cmyk.github.io/crm/universe/', 'flag', '#2B3F78', '#070D1F'],
    ['ticketing', 'Ticketing 360°', 'https://motioneducation-cmyk.github.io/crm/', 'ticket2', '#FF9A5A', '#E2471C'],
    ['readiness', 'Readiness Tower', 'https://motioneducation-cmyk.github.io/crm/control-tower/', 'tower', '#5B9BFF', '#1F4FD0'],
    ['infra', 'Infra 360°', 'https://motioneducation-cmyk.github.io/crm/blueprint/', 'blueprint', '#8E7BFF', '#5233C9'],
    ['projects', 'Projects', 'https://motioneducation-cmyk.github.io/crm/universe/projects/', 'projects', '#4FC3FF', '#0A5BD0'],
    ['connect', 'Connect 360°', 'https://motioneducation-cmyk.github.io/crm/connect/', 'connect', '#3CCB7F', '#0F7A45'],
    ['store', 'Motion.Store', 'https://motioneducation-cmyk.github.io/crm/universe/store/', 'store', '#FF8A73', '#D9402A'],
    ['branding', 'Branding Repository', 'https://motioneducation-cmyk.github.io/crm/universe/branding/', 'brand', '#9CCB3B', '#3F8F2E'],
    ['helpdesk', 'NV Sir Helpdesk', 'https://motioneducation-cmyk.github.io/crm/universe/helpdesk/', 'helpdesk', '#FF6B70', '#C4121A'],
    ['excellence', 'Motion Excellence', 'https://motioneducation-cmyk.github.io/crm/universe/excellence/', 'trophy', '#5F86D9', '#14254F'],
    ['unidesk', 'Unidesk', 'https://mis.mescray001.com/Tracker', 'unidesk', '#33D1B0', '#0B8C86'],
    ['website', 'Motion Website', 'https://motion.ac.in/', 'flag', '#FF4A50', '#D30812'],
    ['zohomail', 'Zoho Mail', 'https://mail.zoho.in/', 'mail', '#4FC3FF', '#0A7BE0'],
  ];
  const FLAG = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjE4MDEgMCAyNTAgNDIwIiBmaWxsPSIjZmZmIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPjxwYXRoIHRyYW5zZm9ybT0idHJhbnNsYXRlKDE4MDEgMCkgc2NhbGUoMC45OTYwIDAuOTk3NikiIGQ9Ik0xNDIgMjAwYzAgNSAwIDEwLTEgMTQgMTYgMiAzNSA3IDUzIDIxIDkgOCAxNiAxNyAyMCAyN2wtMjYgMTVjLTQtOC05LTE0LTE1LTE5LTExLTktMjUtMTMtMzYtMTMtMTEgNDktNDMgODktMTAzIDExNXYtMzVjNTQtMjUgNzYtNzEgNzYtMTE2LTI1IDYtNDMgMjctNDYgNTNoLTMyYzAtNDIgNDEtODAgNzMtODQgNC0xIDI5LTcgMzItOSAzNS0xMyA0OC00NCA0Ni04MWwzMS0xNmMxIDggMSAxNyAxIDI3IDAgNTQtMjcgODYtNzMgOTl6TTE0MiAyMDB6TTEzMSA5NWMxNiAwIDI5IDE0IDI5IDMwIDAgMTUtMTMgMjgtMjkgMjgtMTUgMC0yOC0xMy0yOC0yOCAwLTE2IDEzLTMwIDI4LTMwek0xMzEgOTV6TTAgMTM1djI4NGwyNDktMTM1di0yODR6Ii8+PC9zdmc+';
  const ICONS = {
    blueprint: '<path d="M4 20.5V8.5l8-5 8 5v12Z"/><path d="M4 13h6.5M13.5 20.5V13H20M10.5 20.5V17"/>',
    connect: '<path d="M6.5 4h3l1.5 4-2 1.3a9 9 0 0 0 5.7 5.7L16 13l4 1.5v3A2.5 2.5 0 0 1 17.5 20 14 14 0 0 1 4 6.5 2.5 2.5 0 0 1 6.5 4Z"/><path d="M15 4.5a5 5 0 0 1 4.5 4.5"/>',
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="m9 13.5 2 2 4-4"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>',
    ticket2: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M5.2 5.5h13.6A2.2 2.2 0 0 1 21 7.7v1.9a2.5 2.5 0 0 0 0 4.8v1.9a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 16.3v-1.9a2.5 2.5 0 0 0 0-4.8V7.7a2.2 2.2 0 0 1 2.2-2.2Zm11.1 4.2a.95.95 0 0 0-1.36-1.32l-4.1 4.2-1.75-1.75a.95.95 0 1 0-1.34 1.34l2.43 2.43c.37.37.98.37 1.35-.01Z"/>',
    projects: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 8v8M12 8v5M16 8v6.5"/>',
    brand: '<path d="M5 4h10l4 4v12H5Z"/><path d="M15 4v4h4"/><circle cx="10" cy="11" r="1.700"/><path d="m5.500 18.500 4-4 2.500 2.500 3-3 4 4"/>',
    store: '<path d="M4.500 10v9.500h15V10"/><path d="M3 9.500 5 4.500h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0Z"/><path d="M9.500 19.500v-5h5v5"/>',
    trophy: '<path d="M7.500 4h9v5.500a4.500 4.500 0 0 1-9 0Z"/><path d="M7.500 5.500H4.500v1.500a3 3 0 0 0 3 3M16.500 5.500h3v1.500a3 3 0 0 1-3 3M12 14v3.500M8.500 20h7M9.500 20l.5-2.500h4l.5 2.500"/>',
    helpdesk: '<path d="M5 13v-1.500a7 7 0 0 1 14 0V13"/><rect x="3.500" y="12.500" width="4" height="6" rx="1.800"/><rect x="16.500" y="12.500" width="4" height="6" rx="1.800"/><path d="M18.500 18.500c0 1.700-1.800 2.500-5 2.500"/>',
    tower: '<path d="M12 3v3M8.5 21 11 9h2l2.5 12M9.6 16h4.8M10.3 12.5h3.4"/><path d="M7 6.5a7 7 0 0 1 10 0M5 4.2a10 10 0 0 1 14 0"/>',
    unidesk: '<path d="m12 3.5 8.5 4.5L12 12.5 3.5 8Z"/><path d="m3.5 12 8.5 4.5 8.5-4.5M3.5 16 12 20.5l8.5-4.5"/>',
  };
  const glyph = n => n === 'flag' ? `<img src="${FLAG}" alt="">` : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
  const FONT = '-apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,"Segoe UI",Roboto,Arial,sans-serif';

  // the button lives in the page's header, the panel on <body>; both in shadow roots so no styles leak either way
  const host = document.createElement('motion-apps-button'), box = document.createElement('motion-apps-panel');
  host.style.cssText = 'display:inline-flex;flex:none;align-items:center';
  box.style.cssText = 'position:static;display:contents';
  const hr = host.attachShadow({ mode: 'open' }), br = box.attachShadow({ mode: 'open' });
  hr.innerHTML = `<style>button{width:40px;height:40px;border:0;border-radius:50%;padding:0;display:grid;place-items:center;cursor:pointer;color:inherit;background:transparent;transition:background .18s,transform .18s}
    button:hover,button[aria-expanded=true]{background:rgba(125,140,170,.22)}button:active{transform:scale(.94)}button:focus-visible{outline:3px solid #5E9BFF;outline-offset:1px}svg{width:22px;height:22px}
    @media print{button{display:none}}@media (prefers-reduced-motion:reduce){button{transition:none}}</style>
    <button type="button" aria-label="Motion apps" title="Motion apps" aria-haspopup="dialog" aria-expanded="false"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${[5.5, 12, 18.5].map(y => [5.5, 12, 18.5].map(x => `<circle cx="${x}" cy="${y}" r="1.8"/>`).join('')).join('')}</svg></button>`;
  const btn = hr.querySelector('button');
  let panel = null;

  function close(focus) {
    if (!panel) return;
    panel.remove(); panel = null; btn.setAttribute('aria-expanded', 'false');
    if (focus) btn.focus();
  }
  function open() {
    if (!box.isConnected) document.body.appendChild(box);
    const r = btn.getBoundingClientRect(), small = innerWidth <= 520;
    br.innerHTML = `<style>*{box-sizing:border-box}
      .p{position:fixed;z-index:2147483000;width:332px;max-height:min(560px,calc(100vh - ${Math.round(r.bottom) + 20}px));overflow:auto;padding:10px;border-radius:30px;color:#111827;font:500 12.5px/1.25 ${FONT};letter-spacing:normal;text-align:center;background:rgba(246,248,253,.86);-webkit-backdrop-filter:blur(30px) saturate(180%);backdrop-filter:blur(30px) saturate(180%);box-shadow:inset 0 1px 0 #fff,inset 0 0 0 1px rgba(255,255,255,.6),0 0 0 .5px rgba(20,37,79,.18),0 24px 60px -12px rgba(10,20,50,.45);transform-origin:calc(100% - 24px) 0;animation:o .24s cubic-bezier(.2,.8,.2,1)}
      .p.s{left:8px;right:8px;bottom:8px;top:auto;width:auto;max-height:80vh;transform-origin:50% 100%}
      @keyframes o{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}
      .g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px;padding:8px 6px;border-radius:22px;background:rgba(255,255,255,.78)}
      a{display:flex;flex-direction:column;align-items:center;gap:8px;padding:11px 3px 10px;border-radius:18px;color:inherit;text-decoration:none;transition:background .15s}
      a:hover{background:rgba(33,63,127,.08)}a:active i{transform:scale(.93)}a:focus-visible{outline:3px solid #5E9BFF;outline-offset:-2px}
      i{width:52px;height:52px;border-radius:25%;display:grid;place-items:center;position:relative;color:#fff;transition:transform .15s;box-shadow:0 9px 14px -9px rgba(20,37,79,.6)}
      i svg{width:54%;height:54%}i img{position:absolute;inset:18% 0;width:100%;height:64%;object-fit:contain}
      a[aria-current]{background:rgba(33,63,127,.09)}small{font-size:11px;font-weight:600;color:#1F4FD0;margin-top:-5px}
      @media (prefers-reduced-motion:reduce){.p,i,a{animation:none;transition:none}}@media print{.p{display:none}}</style>
      <div class="p${small ? ' s' : ''}" role="dialog" aria-label="Motion apps"><div class="g">${APPS.map(a => `<a href="${a[2]}" target="_blank" rel="noopener"${a[0] === HERE ? ' aria-current="page"' : ''}><i style="background:linear-gradient(165deg,${a[4]},${a[5]})">${glyph(a[3])}</i><span>${a[1]}</span>${a[0] === HERE ? '<small>You are here</small>' : ''}</a>`).join('')}</div></div>`;
    panel = br.querySelector('.p');
    if (!small) { panel.style.top = Math.round(r.bottom + 8) + 'px'; panel.style.left = Math.round(Math.max(8, Math.min(innerWidth - 340, r.right - 326))) + 'px'; }
    btn.setAttribute('aria-expanded', 'true');
    const xs = [...panel.querySelectorAll('a')];
    xs.forEach(x => x.addEventListener('click', e => { if (x.hasAttribute('aria-current')) e.preventDefault(); setTimeout(() => close(false)); }));
    panel.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[e.key]; if (!d) return;
      e.preventDefault(); const n = xs.indexOf(br.activeElement) + d; if (xs[n]) xs[n].focus();
    });
    xs[0].focus({ preventScroll: true });
  }
  btn.addEventListener('click', () => panel ? close(true) : open());
  document.addEventListener('pointerdown', e => { const p = e.composedPath(); if (panel && !p.includes(box) && !p.includes(host)) close(false); }, true);
  document.addEventListener('keydown', e => { if (panel && e.key === 'Escape') { e.stopPropagation(); close(true); } }, true);
  addEventListener('blur', () => setTimeout(() => { if (document.activeElement && document.activeElement.tagName === 'IFRAME') close(false); }));
  addEventListener('resize', () => close(false));

  function mount() { const s = document.querySelector(SLOT); if (s && host.parentNode !== s) { close(false); s.appendChild(host); } }
  function start() { mount(); new MutationObserver(mount).observe(document.body, { childList: true, subtree: true }); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
