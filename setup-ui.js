// Building blocks for the setup page (5.16): sections that fold away, and where to
// get the apps. The page shows what you need first (pairing, the apps) and keeps
// the optional parts closed until you open them.
import QRCode from 'qrcode';

export const APP_LINKS = {
  phones: [
    { id: 'android', name: 'Google Play', note: 'Android phones and tablets', url: 'https://play.google.com/store/apps/details?id=io.loux.familydashboard' },
    { id: 'apple', name: 'App Store', note: 'iPhone and iPad', url: 'https://apps.apple.com/app/id6841762737' },
    { id: 'amazon', name: 'Amazon Appstore', note: 'Fire tablets and Fire TV', url: 'https://www.amazon.com/dp/B0HS8H61TD' }
  ],
  tvs: [
    { id: 'roku', name: 'Roku', note: 'Roku players and Roku TVs', url: 'https://channelstore.roku.com/details/741101af637130824709cb67f360a103:5e0d4491925134d1f98af6c93758b80e/family-dashboard' },
    { id: 'firetv', name: 'Fire TV', note: 'The Family Dashboard app from the Amazon Appstore', url: 'https://www.amazon.com/dp/B0HS8H61TD' }
  ]
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * One section. ok: true = done, false = needs you, null = optional or info.
 * Sections that need you open by themselves; the rest start closed unless `open`.
 */
export function card(id, ok, title, body, { open = false, note = '' } = {}) {
  const mark = ok === true ? '<span class="ok">&#10003;</span>' : ok === false ? '<span class="todo">!</span>' : '<span class="wait">&#8226;</span>';
  const status = note || (ok === true ? 'Ready' : ok === false ? 'Needs you' : '');
  const isOpen = open || ok === false;
  return `<details id="${id}" class="card${ok === true ? ' done' : ''}${ok === false ? ' attention' : ''}"${isOpen ? ' open' : ''} data-keep="${isOpen && ok === false ? 1 : 0}">
<summary><h2>${mark} ${title}</h2>${status ? `<span class="status">${esc(status)}</span>` : ''}</summary><div class="body">${body}</div></details>`;
}

const qrCache = new Map();
async function qr(url) {
  if (!qrCache.has(url)) qrCache.set(url, await QRCode.toDataURL(url, { margin: 1, width: 180 }));
  return qrCache.get(url);
}

// 5.17: one button per app; a click shows only that app's code (scanning the wrong one
// from a row of codes was easy), then "Next" shows the pairing code for the phone.
function appButton(a, kind) {
  return `<button type="button" class="app" data-app="${esc(a.id)}" data-kind="${kind}"><b>${esc(a.name)}</b><small>${esc(a.note)}</small></button>`;
}

async function appPanel(a, kind, canPair) {
  const next = kind === 'phone'
    ? (canPair
      ? '<button type="button" class="next" data-next="pair">Next: pair this device</button>'
      : '<p class="muted small">Pairing opens once Firebase is set up (see First-time setup).</p>')
    : '<p class="muted small">Next: open it on the TV. On the same Wi-Fi it finds this server by itself.</p>';
  return `<div class="panel" data-for="${esc(a.id)}" hidden>
    <h3>${esc(a.name)} <small class="muted">${esc(a.note)}</small></h3>
    <img class="big" src="${await qr(a.url)}" alt="QR code for ${esc(a.name)}">
    <p>Scan with ${kind === 'phone' ? 'the phone or tablet' : 'your phone'} to open the store page, or <a href="${esc(a.url)}" target="_blank" rel="noopener">open it here</a>.</p>
    ${next}</div>`;
}

/** "Get the apps": a button per app; the store's QR code and then the pairing code in a box. */
export async function appsCard(serverUrl, { canPair = true } = {}) {
  const phones = APP_LINKS.phones.map(a => appButton(a, 'phone')).join('');
  const tvs = APP_LINKS.tvs.map(a => appButton(a, 'tv')).join('');
  const panels = (await Promise.all([
    ...APP_LINKS.phones.map(a => appPanel(a, 'phone', canPair)),
    ...APP_LINKS.tvs.map(a => appPanel(a, 'tv', canPair))
  ])).join('');
  const tvPage = `${serverUrl}/tv`;
  return card('apps', null, 'Get the apps', `
    <p class="muted">Pick the device to set up. You'll see just that app's code, then the pairing code.</p>
    <h3>Phones and tablets</h3><div class="apps">${phones}</div>
    <h3>TVs</h3><div class="apps">${tvs}</div>
    <h3>No app needed</h3>
    <ul class="weblinks">
      <li><a href="${esc(tvPage)}" target="_blank" rel="noopener">${esc(tvPage)}</a> <span class="muted small">for a smart TV's web browser (LG, Samsung and others)</span></li>
      <li><a href="${esc(serverUrl)}/touch" target="_blank" rel="noopener">${esc(serverUrl)}/touch</a> <span class="muted small">for a tablet on the wall; add it to the Home Screen</span></li>
      <li><a href="${esc(serverUrl)}/" target="_blank" rel="noopener">${esc(serverUrl)}/</a> <span class="muted small">for a computer or phone browser</span></li>
    </ul>
    <dialog id="app-box"><button type="button" class="close" aria-label="Close">&times;</button>${panels}
      <div class="panel" data-for="pair" hidden><h3>Pair this device</h3>
        <img class="big" alt="Pairing QR code"><p>In the app choose <b>Connect to your family dashboard</b> and scan this code, or type <b class="code"></b>.</p>
        <p class="muted small">Works once, for the next <span class="mins"></span> minutes. The phone must be on this Wi-Fi.</p>
        <button type="button" class="next quiet" data-next="pair">Show a new code</button></div>
    </dialog>`, { open: true, note: 'Start here' });
}

/** The CSS and the little script that remembers which sections you opened. */
export const SETUP_CSS = `
  details.card { background:var(--card); border:1px solid var(--line); border-radius:14px; margin:10px 0; }
  details.card > summary { list-style:none; cursor:pointer; display:flex; align-items:center; justify-content:space-between; gap:12px; padding:14px 18px; margin:0; }
  details.card > summary::-webkit-details-marker { display:none; }
  details.card > summary::after { content:'\\203A'; font-size:22px; color:var(--muted); transform:rotate(90deg); transition:transform .15s; }
  details.card[open] > summary::after { transform:rotate(-90deg); }
  details.card > summary h2 { margin:0; font-size:17px; flex:1; }
  details.card .status { color:var(--muted); font-size:14px; white-space:nowrap; }
  details.card.attention { border-color:var(--orange); } details.card.attention .status { color:var(--orange); font-weight:600; }
  details.card.done > summary h2 { color:var(--ink); }
  details.card > .body { padding:0 18px 16px; }
  details.card h3 { font-size:15px; margin:14px 0 8px; }
  #pair { border-width:2px; border-color:var(--green); }
  .apps { display:grid; grid-template-columns:repeat(auto-fill, minmax(170px, 1fr)); gap:10px; }
  .app { display:flex; flex-direction:column; align-items:center; text-align:center; gap:4px; padding:12px; border:1px solid var(--line); border-radius:12px; text-decoration:none; color:var(--ink); background:var(--bg); }
  .app img { width:110px; height:110px; border-radius:8px; background:#fff; padding:4px; }
  .app b { font-size:15px; } .app small { font-size:12px; line-height:1.35; }
  .weblinks { margin:4px 0 0; padding-left:18px; line-height:1.9; }
  .weblinks a { font-family:ui-monospace, Menlo, monospace; word-break:break-all; }
  button.app { font:inherit; cursor:pointer; min-height:72px; justify-content:center; }
  .app:hover, button.app:focus-visible { border-color:var(--green); }
  #app-box { border:1px solid var(--line); border-radius:16px; background:var(--card); color:var(--ink); max-width:420px; width:calc(100% - 32px); padding:22px; text-align:center; }
  #app-box::backdrop { background:#0008; }
  #app-box .close { position:absolute; right:10px; top:8px; background:none; border:0; color:var(--muted); font-size:26px; cursor:pointer; }
  #app-box img.big { width:240px; height:240px; background:#fff; padding:8px; border-radius:12px; }
  #app-box .code { font-size:22px; letter-spacing:.08em; }
  #app-box h3 small { display:block; font-weight:400; font-size:13px; margin-top:2px; }
  .group-title { margin:28px 4px 4px; font-size:13px; letter-spacing:.06em; text-transform:uppercase; color:var(--muted); font-weight:700; scroll-margin-top:84px; }
  details.card { scroll-margin-top:84px; }
  [hidden] { display:none !important; }
  .group-jump { display:flex; flex-wrap:wrap; gap:6px 14px; margin:0 4px 6px; font-size:14px; }
  .group-jump a { text-decoration:none; } .group-jump a:hover { text-decoration:underline; }
  .setup-nav { position:sticky; top:0; z-index:5; background:color-mix(in srgb, var(--bg) 88%, transparent); backdrop-filter:blur(10px); -webkit-backdrop-filter:blur(10px); border-bottom:1px solid var(--line); }
  .setup-nav .in { max-width:760px; margin:0 auto; padding:10px 16px; display:flex; gap:14px; align-items:center; }
  .setup-nav .back { white-space:nowrap; font-weight:700; font-size:14px; text-decoration:none; padding:6px 12px; border-radius:999px; background:var(--green); color:#fff; }
  .setup-nav .back:hover { filter:brightness(1.1); }
  .setup-nav .links { display:flex; gap:4px; overflow-x:auto; flex:1; scrollbar-width:none; }
  .setup-nav .links a { white-space:nowrap; padding:6px 10px; border-radius:999px; color:var(--ink); text-decoration:none; font-size:14px; font-weight:600; position:relative; }
  .setup-nav .links a:hover, .setup-nav .links a.here { background:var(--line); }
  .setup-nav .dot { display:inline-block; width:7px; height:7px; border-radius:50%; background:var(--orange); margin-left:5px; vertical-align:2px; }
  .setup-nav input { width:170px; font:inherit; font-size:14px; padding:7px 12px; border-radius:999px; border:1px solid var(--line); background:var(--card); color:var(--ink); }
  .setup-nav .jump { max-width:760px; margin:0 auto; padding:0 16px 10px; display:flex; flex-wrap:wrap; gap:6px; }
  .setup-nav .jump a { font-size:14px; padding:4px 10px; border-radius:999px; background:var(--card); border:1px solid var(--line); text-decoration:none; }
  @media (max-width:620px) { .setup-nav .in { flex-wrap:wrap; } .setup-nav input { width:100%; order:3; } .setup-nav .links { order:2; } }`;

export const SETUP_JS = `<script>
(function () {
  var KEY = 'fd-setup-open';
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  var open = location.hash ? location.hash.slice(1) : '';
  // the app box: one app's code, then the pairing code
  var box = document.getElementById('app-box');
  function show(id) {
    box.querySelectorAll('.panel').forEach(function (p) { p.hidden = p.dataset.for !== id; });
    if (!box.open) box.showModal();
  }
  function pair() {
    fetch('/setup/code.json', { method: 'POST' }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.qr) { alert(j.error || 'Pairing is not ready yet.'); return; }
      var p = box.querySelector('[data-for="pair"]');
      p.querySelector('img').src = j.qr;
      p.querySelector('.code').textContent = j.code.slice(0, 3) + ' ' + j.code.slice(3);
      p.querySelector('.mins').textContent = j.minutes;
      show('pair');
    });
  }
  if (box) {
    document.querySelectorAll('button.app').forEach(function (b) { b.addEventListener('click', function () { show(b.dataset.app); }); });
    box.querySelectorAll('[data-next="pair"]').forEach(function (b) { b.addEventListener('click', pair); });
    box.querySelector('.close').addEventListener('click', function () { box.close(); });
    box.addEventListener('click', function (e) { if (e.target === box) box.close(); });
    box.addEventListener('close', function () { if (box.querySelector('[data-for="pair"]').hidden === false) location.reload(); });
  }
  // 5.19: jump links open the section they point at
  function openSection(id) { var d = document.getElementById(id); if (d && d.tagName === 'DETAILS') { d.open = true; d.scrollIntoView({ block: 'start' }); } }
  document.querySelectorAll('[data-open]').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); openSection(a.dataset.open); history.replaceState(null, '', '#' + a.dataset.open); }); });
  // 5.19: the bar shows which group you're in
  var titles = Array.prototype.slice.call(document.querySelectorAll('.group-title'));
  var links = document.querySelectorAll('.setup-nav .links a');
  function here() {
    var cur = titles[0];
    titles.forEach(function (t) { if (!t.hidden && t.getBoundingClientRect().top < 120) cur = t; });
    links.forEach(function (a) { a.classList.toggle('here', cur && a.getAttribute('href') === '#' + cur.id); });
  }
  window.addEventListener('scroll', here, { passive: true }); here();
  // 5.19: find a setting: shows only the sections with that word, and a link to each
  var find = document.getElementById('setup-find'), jump = document.getElementById('setup-jump');
  if (find) find.addEventListener('input', function () {
    var q = find.value.trim().toLowerCase(), shown = [];
    window.scrollTo(0, 0);
    document.querySelectorAll('details.card:not([data-inner])').forEach(function (d) {
      var hit = !q || d.textContent.toLowerCase().indexOf(q) >= 0;
      d.hidden = !hit;
      if (hit && q) shown.push(d);
    });
    titles.forEach(function (t) {
      var any = false, n = t.nextElementSibling;
      while (n && !n.classList.contains('group-title')) { if (n.tagName === 'DETAILS' && !n.hidden) any = true; n = n.nextElementSibling; }
      t.hidden = Boolean(q) && !any;
      if (t.nextElementSibling && t.nextElementSibling.classList.contains('group-jump')) t.nextElementSibling.hidden = Boolean(q);
    });
    document.getElementById('setup-none').hidden = !q || shown.length > 0;
    jump.hidden = !q || !shown.length;
    jump.innerHTML = '';
    shown.forEach(function (d) {
      var a = document.createElement('a'); a.href = '#' + d.id;
      a.textContent = (d.querySelector('summary h2') || d).textContent.replace(/^[\u2713!\u2022]\s*/, '').trim();
      a.addEventListener('click', function (e) { e.preventDefault(); openSection(d.id); });
      jump.appendChild(a);
    });
    here();
  });
  document.querySelectorAll('details.card').forEach(function (d) {
    if (d.dataset.keep === '1') return;
    if (d.id === open) d.open = true;
    else if (saved[d.id] !== undefined) d.open = saved[d.id];
    d.addEventListener('toggle', function () {
      saved[d.id] = d.open;
      try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) {}
    });
  });
})();
</script>`;
