// Setup page sections for running the server without a terminal:
// updates, the log, and the settings folder.
import { card } from './setup-ui.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import express from 'express';
import { homeOnly } from './pairing.js';
import { updateConfigFile } from './cloud-config.js';
import { aiSettings, askAI, AI_PROVIDERS } from './ai.js';
import { haSettings, testConnection, listEntities, readPicks, savePicks, ALERT_CHOICES } from './home-assistant.js';
import { CARDS, SECTIONS, BUILT_IN_PROFILES } from './displays.js';
import { SOURCES } from './music.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const form = express.urlencoded({ extended: false, limit: '10kb' });

// true when the browser runs on this same computer (so "show in Finder" makes sense)
function onThisComputer(req) {
  let ip = String(req.socket?.remoteAddress || '');
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1' || ip.startsWith('127.')) return true;
  return Object.values(os.networkInterfaces()).flat().some(a => a && a.address === ip);
}

// sections fold away on the setup page (5.16); the optional ones start closed
function section(id, ok, title, body) {
  return card(id, ok, String(title).replace(/ \(optional\)$/, ''), body);
}

// macOS: is the firewall blocking this server's Node? (asked without admin rights)
let fwCache = { at: 0, blocked: false };
function firewallBlocks() {
  if (process.platform !== 'darwin') return false;
  if (Date.now() - fwCache.at < 60000) return fwCache.blocked;
  const FW = '/usr/libexec/ApplicationFirewall/socketfilterfw';
  let blocked = false;
  try {
    const on = spawnSync(FW, ['--getglobalstate'], { encoding: 'utf8', timeout: 3000 }).stdout || '';
    if (/enabled/i.test(on) && !/disabled/i.test(on)) {
      const app = spawnSync(FW, ['--getappblocked', process.execPath], { encoding: 'utf8', timeout: 3000 }).stdout || '';
      const all = spawnSync(FW, ['--getblockall'], { encoding: 'utf8', timeout: 3000 }).stdout || '';
      blocked = /is blocked|not.*permitted|not part of/i.test(app) || /enabled/i.test(all) && !/disabled/i.test(all);
    }
  } catch (e) {}
  fwCache = { at: Date.now(), blocked };
  return blocked;
}

function tail(file, lines) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    return text.split('\n').slice(-lines).join('\n');
  } catch (e) {
    return '';
  }
}

export function setupExtras(app, { choresSection = async () => '', calendarsSection = () => '', stopsSection = () => '', updater, dataDir = process.cwd(), requestRestart, aiState = () => ({}), homeAssistant = null, displays = null, automations = null, music = null, flights = null, parents = () => [], log = console.log }) {
  const logFile = path.join(dataDir, 'logs', 'server.log');
  let installError = null;

  app.post('/setup/update/check', homeOnly, async (req, res) => {
    await updater.check();
    res.redirect('/setup#updates');
  });

  app.post('/setup/update/install', homeOnly, form, async (req, res) => {
    try {
      installError = null;
      const v = await updater.install();
      res.type('html').send(`<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="20;url=/setup#updates">
<body style="font:18px system-ui;padding:40px;max-width:640px">Installed ${esc(v)}. The server is restarting into it now. This page reloads in about 20 seconds.
<p style="color:#666">If the new version doesn't start, the server goes back to the one you had and says so here.</p></body>`);
    } catch (e) {
      installError = e.message;
      log(`[Update] ${e.message}`);
      res.redirect('/setup#updates');
    }
  });

  // settings files from an older copy (a folder run with npm start), chosen in the browser
  const IMPORTABLE = ['config.txt', 'household.json', 'firebase-app.json', 'firebase-app-ios.json', '.cloud-sync.json', 'calendar-filters.json', 'home-assistant.json', 'tvs.json', 'music.json', 'flights.json'];
  let importNote = null;
  app.post('/setup/import', homeOnly, express.json({ limit: '2mb' }), (req, res) => {
    const files = req.body?.files || {};
    const saved = [];
    const skipped = [];
    try {
      for (const [rawName, text] of Object.entries(files)) {
        const name = path.basename(String(rawName));
        const isKey = /firebase-adminsdk.*\.json$/i.test(name);
        if ((!IMPORTABLE.includes(name) && !isKey) || typeof text !== 'string' || text.length > 1_000_000) { skipped.push(name); continue; }
        if (name.endsWith('.json')) { try { JSON.parse(text); } catch (e) { throw new Error(`${name} is damaged`); } } // refuse a broken file rather than save it
        if (name === 'config.txt' && !/^[A-Z0-9_]+=/m.test(text)) throw new Error('config.txt doesn\'t look like a settings file');
        if (saved.some(f => f.name === name)) throw new Error(`${name} was chosen twice`);
        saved.push({ name, text, mode: name === 'config.txt' || isKey ? 0o600 : 0o644 });
      }
      // everything checked out: now save
      for (const f of saved) fs.writeFileSync(path.join(dataDir, f.name), f.text, { mode: f.mode });
      saved.splice(0, saved.length, ...saved.map(f => f.name));
      if (!saved.length) throw new Error(skipped.length ? `none of those are settings files (${skipped.join(', ')})` : 'no files were chosen');
      // the app may have changed settings since: let the newest copy win on restart, as usual
      importNote = `Brought in ${saved.join(', ')}${skipped.length ? `. Skipped ${skipped.join(', ')}` : ''}. Restarting to use them.`;
      log(`[Setup] Imported ${saved.join(', ')} from an older copy.`);
      res.json({ ok: true, message: importNote });
      if (requestRestart) requestRestart();
    } catch (e) {
      res.status(400).json({ error: `Couldn't bring those in: ${e.message}` });
    }
  });

  // ---- AI with the family's own key
  let aiNote = null;
  app.post('/setup/ai', homeOnly, form, (req, res) => {
    const provider = String(req.body?.provider || '').toLowerCase();
    const key = String(req.body?.key || '').replace(/[\r\n]/g, '').trim();
    if (req.body?.remove === '1') {
      updateConfigFile(path.join(dataDir, 'config.txt'), { AI_API_KEY: '', AI_PROVIDER: '', GEMINI_API_KEY: '' });
      aiNote = 'Removed the AI key. Restarting.';
      log('[Setup] AI key removed.');
      res.redirect('/setup#ai');
      if (requestRestart) requestRestart();
      return;
    }
    if (!AI_PROVIDERS[provider] || key.length < 20) {
      aiNote = 'Choose a provider and paste the whole key.';
      return res.redirect('/setup#ai');
    }
    updateConfigFile(path.join(dataDir, 'config.txt'), { AI_PROVIDER: provider, AI_API_KEY: key });
    aiNote = `Saved your ${AI_PROVIDERS[provider].name} key. Restarting to turn on meal ideas and the brain dump.`;
    log(`[Setup] AI key saved for ${AI_PROVIDERS[provider].name}.`);
    res.redirect('/setup#ai');
    if (requestRestart) requestRestart();
  });
  app.post('/setup/ai/test', homeOnly, async (req, res) => {
    const s = aiSettings();
    try {
      const j = await askAI(s, 'Reply with JSON only.', 'Reply with {"ok": true, "say": "a five-word hello to a busy family"}.');
      aiNote = `It works. ${s.providerName} says: "${String(j.say || 'hello').slice(0, 80)}"`;
    } catch (e) {
      aiNote = `The test didn't work: ${e.message}`;
    }
    res.redirect('/setup#ai');
  });

  // ---- Home Assistant (optional, read-only)
  let haNote = null;
  let haList = { at: 0, items: null, error: null };
  const picksFile = path.join(dataDir, 'home-assistant.json');
  const bigForm = express.urlencoded({ extended: false, limit: '300kb', parameterLimit: 5000 });

  app.post('/setup/ha', homeOnly, form, async (req, res) => {
    const configFile = path.join(dataDir, 'config.txt');
    if (req.body?.remove === '1') {
      updateConfigFile(configFile, { HA_URL: '', HA_TOKEN: '' });
      haNote = 'Disconnected from Home Assistant. Restarting.';
      log('[Setup] Home Assistant removed.');
      res.redirect('/setup#ha');
      if (requestRestart) requestRestart();
      return;
    }
    const settings = haSettings({ HA_URL: req.body?.url, HA_TOKEN: String(req.body?.token || '').replace(/\s+/g, '') });
    if (!settings.configured) { haNote = 'Fill in both the address and the token.'; return res.redirect('/setup#ha'); }
    try {
      haNote = `${await testConnection(settings)} Saved. Restarting, then choose what the TV shows below.`;
    } catch (e) {
      haNote = `Not saved: ${e.message}`;
      return res.redirect('/setup#ha');
    }
    updateConfigFile(configFile, { HA_URL: settings.url, HA_TOKEN: settings.token });
    log(`[Setup] Home Assistant connected at ${settings.url}.`);
    res.redirect('/setup#ha');
    if (requestRestart) requestRestart();
  });

  app.post('/setup/ha/test', homeOnly, async (req, res) => {
    try { haNote = await testConnection(haSettings()); } catch (e) { haNote = `The test didn't work: ${e.message}`; }
    res.redirect('/setup#ha');
  });

  app.post('/setup/ha/picks', homeOnly, bigForm, (req, res) => {
    const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(String);
    const show = list(req.body?.show).slice(0, 12);
    const alerts = {};
    for (const [k, v] of Object.entries(req.body || {})) {
      if (k.startsWith('alert:') && v !== '' && Number.isFinite(Number(v))) alerts[k.slice(6)] = Number(v);
    }
    savePicks(picksFile, { show, alerts });
    homeAssistant?.restart();
    const n = Object.keys(alerts).length;
    haNote = `Saved. The TV shows ${show.length} thing${show.length === 1 ? '' : 's'} from the house and alerts for ${n}.`;
    log(`[Setup] Home Assistant picks saved: ${show.length} shown, ${n} with alerts.`);
    res.redirect('/setup#ha');
  });

  async function haSection() {
    const settings = haSettings();
    const st = homeAssistant?.status || {};
    let body = '<p>Optional. If your home runs <a href="https://www.home-assistant.io" target="_blank">Home Assistant</a>, the TV can show a few things from the house, like the locks, the garage and the thermostat, and alert the family when the doorbell rings or a door is left open. It only looks; it never turns anything on or off.</p>';
    if (haNote) body += `<p><b>${esc(haNote)}</b></p>`;
    if (!settings.configured) {
      body += `<form method="post" action="/setup/ha">
        <div class="row"><input name="url" placeholder="Home Assistant address, like http://homeassistant.local:8123" style="flex:1;min-width:260px"></div>
        <div class="row" style="margin-top:8px"><input name="token" type="password" autocomplete="off" placeholder="Long-lived access token" style="flex:1;min-width:260px"><button>Connect</button></div></form>
        <p class="muted small">Make a token in Home Assistant: click your name at the bottom left, open the <b>Security</b> tab, and under <b>Long-lived access tokens</b> choose <b>Create token</b>. It stays in config.txt on this computer.</p>`;
      return section('ha', null, 'Home Assistant (optional)', body);
    }
    const state = st.connected ? `Connected to <code>${esc(settings.url)}</code>.` : st.problem ? `<span class="err">${esc(st.problem)}</span>` : `Set up for <code>${esc(settings.url)}</code>.`;
    body += `<p>${state}</p><div class="row"><form method="post" action="/setup/ha/test" class="inline"><button class="quiet">Test it</button></form>
      <form method="post" action="/setup/ha" class="inline"><input type="hidden" name="remove" value="1"><button class="quiet">Disconnect</button></form></div>`;

    // the device list, fresh every 30 seconds at most
    if (Date.now() - haList.at > 30000) {
      try { haList = { at: Date.now(), items: await listEntities(settings), error: null }; } catch (e) { haList = { at: Date.now(), items: null, error: e.message }; }
    }
    const picks = readPicks(picksFile);
    if (haList.error) {
      body += `<p class="err">Couldn't get the list of devices: ${esc(haList.error)}</p>`;
    } else if (haList.items) {
      const picked = new Set([...picks.show, ...Object.keys(picks.alerts)]);
      const items = [...haList.items].sort((a, b) => (picked.has(b.id) - picked.has(a.id)) || a.name.localeCompare(b.name));
      const opts = (id) => ALERT_CHOICES.map(c => `<option value="${c.value}"${String(picks.alerts[id] ?? '') === c.value ? ' selected' : ''}>${esc(c.label)}</option>`).join('');
      body += `<details${picked.size ? '' : ' open'}><summary>Choose what the TV shows (${picks.show.length} shown, ${Object.keys(picks.alerts).length} with alerts)</summary>
        <p class="muted small">Tick up to 12 for the Home strip on the TV. An alert shows full screen on the TV when a door opens, a lock is left unlocked, the doorbell rings, a leak or smoke sensor goes off, and so on. Smoke, gas, carbon monoxide and water alerts chime even in quiet hours.</p>
        <input id="hafilter" placeholder="Search ${haList.items.length} devices" style="width:100%;margin:6px 0 10px">
        <form method="post" action="/setup/ha/picks"><ul class="devices" id="halist">${items.map(e => `<li data-name="${esc((e.name + ' ' + e.id).toLowerCase())}">
          <label style="flex:1;display:flex;gap:10px;align-items:center"><input type="checkbox" name="show" value="${esc(e.id)}"${picks.show.includes(e.id) ? ' checked' : ''}>
          <span>${esc(e.name)} <small>${esc(e.state)} · ${esc(e.id)}</small></span></label>
          <select name="alert:${esc(e.id)}">${opts(e.id)}</select></li>`).join('')}</ul>
          <p><button>Save</button></p></form>
        <script>
          document.getElementById('hafilter').addEventListener('input', (ev) => {
            const q = ev.target.value.trim().toLowerCase();
            for (const li of document.querySelectorAll('#halist li')) li.style.display = !q || li.dataset.name.includes(q) ? '' : 'none';
          });
          document.querySelector('#halist').closest('form').addEventListener('submit', (ev) => {
            if (document.querySelectorAll('#halist input[name=show]:checked').length > 12) { ev.preventDefault(); alert('Pick up to 12 to show on the TV.'); }
          });
        </script></details>`;
    }
    return section('ha', st.connected ? true : st.problem ? false : null, 'Home Assistant (optional)', body);
  }

  // ---- Music: Spotify and AirPlay to every TV (optional)
  let musicNote = null;
  app.post('/setup/music', homeOnly, form, (req, res) => {
    if (!music) return res.redirect('/setup#music');
    const b = req.body || {};
    const next = b.off === '1' ? { enabled: false } : { enabled: true, name: b.name, spotify: b.spotify === '1', airplay: b.airplay === '1' };
    const saved = music.apply(next);
    musicNote = saved.enabled ? `Saved. Phones on your Wi-Fi can play to "${saved.name}" in a few seconds.` : 'Music is off.';
    log(`[Setup] Music ${saved.enabled ? `on as "${saved.name}" (Spotify ${saved.spotify ? 'on' : 'off'}, AirPlay ${saved.airplay ? 'on' : 'off'})` : 'off'}.`);
    res.redirect('/setup#music');
  });

  // 5.23: internet radio (KEXP by default), which the server can start by itself
  app.post('/setup/radio', homeOnly, form, (req, res) => {
    if (!music) return res.redirect('/setup#music');
    const b = req.body || {};
    try {
      if (b.action === 'save') {
        music.apply({ radioName: b.radioName, radioUrl: b.radioUrl });
        musicNote = `Saved the station: ${music.settings.radioName}.`;
      } else if (b.action === 'play') {
        music.radioOn({ minutes: 180 });
        musicNote = `${music.settings.radioName} is starting. TVs showing Family Dashboard play it in a few seconds.`;
      } else if (b.action === 'stop') {
        music.radioOff();
        musicNote = 'The radio is off.';
      }
    } catch (e) { musicNote = e.message; }
    res.redirect('/setup#music');
  });

  function musicSection() {
    if (!music) return '';
    const st = music.status();
    let body = '<p>Play music from a phone to every TV showing Family Dashboard: this computer shows up as a speaker in the Spotify app and in AirPlay, and the TVs play along while the dashboard stays on screen. Each TV\'s layout decides whether it plays music (see TVs).</p>';
    if (musicNote) body += `<p><b>${esc(musicNote)}</b></p>`;
    if (!st.supported) {
      body += '<p class="muted">Music needs a Mac or Linux computer for the server.</p>';
      return section('music', null, 'Music (optional)', body);
    }
    const line = (id) => {
      const src = SOURCES[id], x = st.sources[id];
      let state;
      if (!x.installed) state = `<b style="color:var(--orange)">Not installed.</b> On a Mac, open Terminal and run <code>${esc(src.brew)}</code> (needs <a href="https://brew.sh" target="_blank">Homebrew</a>), then press Save here.`;
      else if (!x.wanted) state = 'Installed, turned off.';
      else if (x.playing) state = '<b style="color:var(--green)">Playing now.</b>';
      else if (x.refused) state = `<b style="color:var(--orange)">Spotify refused to play the songs.</b> The speaker connects and signs in, but Spotify won't send it the songs (in go-librespot's log: "failed retrieving audio key"). That's Spotify blocking go-librespot for this account, not your setup, and Premium doesn't always get around it. Instead, play from the Spotify app over <b>AirPlay</b> (iPhone or Mac), or try again after a go-librespot update (<code>brew upgrade go-librespot</code>).`;
      else if (x.running) state = id === 'spotify' ? `Ready: in the Spotify app, tap the speaker icon and pick <b>${esc(st.name)}</b>. Needs Spotify Premium.` : `Ready: in Control Center or a music app, tap AirPlay and pick <b>${esc(st.name)}</b>.`;
      else if (x.problem) state = `<b style="color:var(--orange)">${esc(x.problem)}</b>`;
      else state = 'Starting...';
      return `<li><label style="display:flex;gap:10px;align-items:center;flex:1"><input type="checkbox" name="${id}" value="1"${st.enabled && !st.sources[id].wanted ? '' : ' checked'}>
        <span><b>${esc(src.name)}</b> <small>via <a href="${esc(src.site)}" target="_blank">${esc(src.program)}</a></small><br><small>${state}</small></span></label></li>`;
    };
    body += `<form method="post" action="/setup/music">
      <div class="row"><input name="name" value="${esc(st.name)}" maxlength="40" aria-label="Speaker name" style="flex:1;min-width:200px"><button>${st.enabled ? 'Save' : 'Turn music on'}</button></div>
      <p class="muted small">The name phones show for this speaker.</p>
      <ul class="devices">${line('spotify')}${line('airplay')}</ul></form>`;
    if (st.enabled && st.radio) {
      const r = st.radio;
      const now2 = r.playing ? `<b style="color:var(--green)">Playing now</b>${r.title && r.title !== r.name ? `: ${esc([r.artist, r.title].filter(Boolean).join(' - '))}` : ''}.` : r.on ? (r.problem ? `<b style="color:var(--orange)">${esc(r.problem)}</b> Trying again...` : 'Starting...') : 'Off.';
      body += `<h3 style="margin-top:22px">Radio</h3>
        <p class="small">An internet radio station the server plays to the TVs by itself, with no phone needed. The morning wake-up can start it (see TVs). It stops by itself when no TV has listened for 10 minutes, or after 3 hours. A phone playing over AirPlay takes over while it plays.</p>
        <p class="small">${now2}</p>
        <form method="post" action="/setup/radio" class="inline">${r.on ? '<button class="quiet" name="action" value="stop">Stop the radio</button>' : '<button name="action" value="play">Play the radio now</button>'}</form>
        <details style="margin-top:8px"><summary class="small">Change the station</summary>
        <form method="post" action="/setup/radio">
          <div class="row"><input name="radioName" value="${esc(r.name)}" maxlength="40" aria-label="Station name" style="width:12em">
          <input name="radioUrl" value="${esc(r.url)}" maxlength="300" aria-label="Stream address" style="flex:1;min-width:240px">
          <button name="action" value="save">Save station</button></div>
          <p class="muted small">The station's MP3 stream address (most stations list one for VLC or other players). KEXP: <code>https://kexp-mp3-128.streamguys1.com/kexp128.mp3</code></p>
        </form></details>`;
    }
    if (st.enabled) {
      const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };
      const tvs = (st.tvs || []).map(t => `<li><span>${esc(t.agent)} at <code>${esc(t.who)}</code></span><small>${t.until ? `listened ${Math.max(1, Math.round((t.until - t.since) / 1000))} s, ${ago(t.until)}` : `<b style="color:var(--green)">listening</b> since ${ago(t.since)}`}</small></li>`).join('');
      body += `<p class="muted small">${st.listeners ? `${st.listeners} TV${st.listeners === 1 ? '' : 's'} listening now.` : 'No TV is listening right now.'} TVs run a couple of seconds behind the phone. A TV starts listening when something plays and its layout has <b>Plays music</b> on; a TV's web browser may need OK pressed once first.</p>
        ${tvs ? `<p class="small"><b>TVs that connected lately</b></p><ul class="devices">${tvs}</ul>` : ''}
        <form method="post" action="/setup/music" class="inline"><input type="hidden" name="off" value="1"><button class="quiet">Turn music off</button></form>`;
    }
    body += '<p class="muted small">go-librespot and shairport-sync are free, open-source programs made by other people; Spotify and Apple don\'t make or support them. Use them with your own accounts, under your music service\'s terms. Neither is part of Family Dashboard, and no music passes through anyone but your own computer and TVs.</p>';
    const ok = st.enabled ? Object.values(st.sources).some(x => x.running) ? true : Object.values(st.sources).some(x => x.wanted && (x.problem || !x.installed)) ? false : null : null;
    return section('music', ok, 'Music (optional)', body);
  }

  // ---- Flights: calendar flights tracked with the family's own keys (optional)
  let flightsNote = null;
  app.post('/setup/flights', homeOnly, form, (req, res) => {
    if (!flights) return res.redirect('/setup#flights');
    const b = req.body || {};
    const next = b.off === '1' ? { enabled: false } : {
      enabled: true,
      // an empty key box keeps the saved key (the page never shows it); "Remove" clears it
      aeroKey: b.clearAero === '1' ? '' : String(b.aeroKey || '').trim() || '••••••',
      openSkyId: String(b.openSkyId || '').trim(),
      openSkySecret: String(b.openSkyId || '').trim() ? String(b.openSkySecret || '').trim() || '••••••' : '',
      bufferMin: Number(b.bufferMin) || 120,
      workIsClients: b.workIsClients === '1',
      monthlyDollars: Number(b.monthlyDollars)
    };
    const saved = flights.apply(next);
    flightsNote = saved.enabled ? 'Saved. Flights on the calendar show up within a minute or two.' : 'Flight tracking is off.';
    log(`[Setup] Flights ${saved.enabled ? 'on' : 'off'}${saved.enabled ? ` (FlightAware ${saved.aeroKey ? 'key saved' : 'no key'}, OpenSky ${saved.openSkyId ? 'keys saved' : 'anonymous'})` : ''}.`);
    res.redirect('/setup#flights');
  });

  function flightsSection() {
    if (!flights) return '';
    const st = flights.status();
    let body = '<p>Any calendar event with a flight number, like "DL 1234" or "Delta 1234", shows on the TVs: status, delays, gates and where the plane is. Family flights get a time to leave for the airport and alerts; pickups ("Pick up Grandma B6 815") get a time to leave so you\'re there when they land.</p>';
    if (flightsNote) body += `<p><b>${esc(flightsNote)}</b></p>`;
    if (st.problem) body += `<p><b style="color:var(--orange)">${esc(st.problem)}</b></p>`;
    const masked = (has) => (has ? 'placeholder="Saved (type a new one to change it)"' : '');
    body += `<form method="post" action="/setup/flights">
      <p class="small"><b>FlightAware AeroAPI key</b> (status, delays, gates). Get one free at <a href="https://www.flightaware.com/aeroapi/portal" target="_blank">flightaware.com/aeroapi</a>: the Personal tier's first $5 a month is free, about 30 flights.</p>
      <div class="row"><input name="aeroKey" type="password" autocomplete="off" ${masked(st.hasAero)} style="flex:1;min-width:220px" aria-label="FlightAware key">${st.hasAero ? '<label class="small"><input type="checkbox" name="clearAero" value="1"> Remove</label>' : ''}</div>
      <p class="small"><b>OpenSky client ID and secret</b> (optional: where the plane is, live). Free at <a href="https://opensky-network.org" target="_blank">opensky-network.org</a> under Account › API client. Without them the plane is placed along its route.</p>
      <div class="row"><input name="openSkyId" value="${esc(flights.settings.openSkyId)}" placeholder="Client ID" style="flex:1;min-width:160px" aria-label="OpenSky client ID"><input name="openSkySecret" type="password" autocomplete="off" ${masked(st.hasOpenSky)} placeholder="${st.hasOpenSky ? 'Saved' : 'Client secret'}" style="flex:1;min-width:160px" aria-label="OpenSky client secret"></div>
      <div class="row small" style="margin-top:10px"><label>Be at the airport <input name="bufferMin" type="number" min="30" max="240" step="15" value="${st.bufferMin}" style="width:5em"> minutes before departure</label></div>
      <div class="row small"><label>Spend at most $<input name="monthlyDollars" type="number" min="0" max="100" step="1" value="${st.monthlyDollars}" style="width:4em"> a month on FlightAware</label> <span class="muted">(this month: ${st.callsThisMonth} checks, about $${st.spent.toFixed(2)})</span></div>
      <p class="small"><label><input type="checkbox" name="workIsClients" value="1"${st.workIsClients ? ' checked' : ''}> Flights on the work calendar are client flights</label><br><span class="muted">Client flights show their status and landing, without a time to leave or a chime. Putting "client" in any event does the same.</span></p>
      <div class="row"><button>${st.enabled ? 'Save' : 'Turn flights on'}</button></div></form>`;
    if (st.enabled) {
      const list = st.flights;
      body += list.length ? `<ul class="devices">${list.map(f => `<li><span><b>${esc(f.code)}</b> ${esc(f.from.code || '?')} → ${esc(f.to.code || '?')}  ·  ${esc(f.status)}${f.who ? `  ·  ${esc(f.who)}` : ''}${f.kind === 'client' ? ' <small>(client)</small>' : ''}<br><small class="muted">${esc([f.departs.time ? `${f.departs.label} ${f.departs.time}` : '', f.leaveBy ? `leave by ${f.leaveBy.time}` : '', f.note].filter(Boolean).join('  ·  '))}</small></span></li>`).join('')}</ul>`
        : '<p class="muted small">No flights on the calendar in the next day and a half.</p>';
      body += '<form method="post" action="/setup/flights" class="inline"><input type="hidden" name="off" value="1"><button class="quiet">Turn flights off</button></form>';
    }
    body += '<p class="muted small">Only flight numbers go to FlightAware, under your key. FlightAware\'s Personal tier is for personal use.</p>';
    const ok = st.enabled ? (st.problem ? false : st.hasAero ? true : null) : null;
    return section('flights', ok, 'Flights (optional)', body);
  }

  // ---- TVs: name each one and pick its layout
  let tvNote = null;
  const tvForm = express.urlencoded({ extended: false, limit: '50kb', parameterLimit: 2000 });
  const list = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]).map(String);

  app.post('/setup/tvs', homeOnly, tvForm, (req, res) => {
    if (!displays) return res.redirect('/setup#tvs');
    if (req.body?.remove) {
      displays.removeDisplay(String(req.body.remove));
      tvNote = 'Removed. If that TV turns on again, it shows up here as new.';
    } else {
      for (const d of displays.list()) {
        displays.setDisplay(d.id, { name: req.body?.[`name:${d.id}`], profile: req.body?.[`profile:${d.id}`] });
      }
      tvNote = 'Saved. Each TV picks up its layout within a few seconds.';
    }
    log('[Setup] TVs updated.');
    res.redirect('/setup#tvs');
  });

  app.post('/setup/layouts', homeOnly, tvForm, (req, res) => {
    if (!displays) return res.redirect('/setup#tvs');
    const b = req.body || {};
    if (b.add) {
      displays.saveProfile(null, { name: 'New layout', cards: BUILT_IN_PROFILES.house.cards, sections: BUILT_IN_PROFILES.house.sections });
      tvNote = 'Added a layout below. Name it and pick what it shows.';
    } else if (b.removeProfile) {
      tvNote = displays.removeProfile(String(b.removeProfile)) ? 'Layout removed. TVs that used it show the whole house now.' : 'That layout can\'t be removed.';
    } else if (b.profile) {
      displays.saveProfile(String(b.profile), { name: b.name, cards: list(b.cards), sections: list(b.sections), privateTodosOf: list(b.privateTodosOf), music: b.music === '1' });
      tvNote = `Saved the "${String(b.name || '').trim() || 'layout'}" layout.`;
    }
    res.redirect('/setup#tvs');
  });

  // ---- TV automations (5.22): turn Rokus on in the morning and at time to leave
  const morningFrom = (b) => {
    const volumes = {};
    for (const [k, v] of Object.entries(b)) if (k.startsWith('vol:') && String(v).trim() !== '') volumes[k.slice(4)] = v;
    return { enabled: b.enabled === '1', time: b.time, days: list(b.days), tvs: list(b.tvs), radio: b.radio === '1', volumes };
  };
  app.post('/setup/automations', homeOnly, tvForm, async (req, res) => {
    if (!automations) return res.redirect('/setup#tvs');
    const b = req.body || {};
    if (b.test === 'morning' || b.test === 'leave') {
      // try it with what's ticked on the page (and keep it)
      if (b.test === 'morning') automations.set('morning', morningFrom(b));
      else automations.set('leave', { enabled: b.enabled === '1', tvs: list(b.tvs) });
      const st2 = automations.state[b.test];
      const out = await automations.wake(st2.tvs, 'Test from the setup page', b.test === 'morning' ? { volumes: st2.volumes || {}, radio: st2.radio } : {});
      tvNote = out.length ? out.map(r => `${r.name}: ${r.text}`).join(' · ') : 'Tick at least one Roku first.';
      return res.redirect('/setup#tvs');
    }
    if (b.part === 'morning') automations.set('morning', morningFrom(b));
    if (b.part === 'leave') automations.set('leave', { enabled: b.enabled === '1', tvs: list(b.tvs) });
    tvNote = 'Saved.';
    log('[Setup] TV automations updated.');
    res.redirect('/setup#tvs');
  });

  function automationsBlock() {
    if (!automations) return '';
    const rokus = automations.rokus();
    const st = automations.state;
    const res = st.results || {};
    const tvBoxes = (sel) => rokus.map(d => `<label style="display:inline-flex;gap:6px;margin:4px 14px 4px 0"><input type="checkbox" name="tvs" value="${esc(d.id)}"${sel.includes(d.id) ? ' checked' : ''}>${esc(d.name)}</label>`).join('');
    const days = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']];
    const last = rokus.filter(d => res[d.id]).map(d => `<small class="${res[d.id].ok ? 'muted' : 'err'}">${esc(d.name)}: ${esc(res[d.id].text)}</small>`).join('<br>');
    let body = `<h3 style="margin-top:22px">Turn TVs on automatically</h3>
      <p class="muted small">Rokus can turn on and open Family Dashboard by themselves. A Roku TV turns on by itself (turn on <b>Fast TV start</b> in its Settings > System > Power); a Roku stick or box wakes its TV when the TV allows it (HDMI-CEC, often called Anynet+, SimpLink or Bravia Sync). Each Roku needs <b>Control by mobile apps</b> on (Settings > System > Advanced system settings), which it is unless someone turned it off.</p>`;
    if (!rokus.length) return body + '<p class="muted small">No Rokus yet. A Roku shows up here after it opens Family Dashboard.</p>';
    body += `<form method="post" action="/setup/automations" style="border-top:1px solid #8883;padding-top:10px">
      <input type="hidden" name="part" value="morning">
      <p><label style="display:inline-flex;gap:6px"><input type="checkbox" name="enabled" value="1"${st.morning.enabled ? ' checked' : ''}><b>Every morning</b></label>
        at <input type="time" name="time" value="${esc(st.morning.time)}" required></p>
      <p class="small">${days.map(([id, n]) => `<label style="display:inline-flex;gap:6px;margin:4px 12px 4px 0"><input type="checkbox" name="days" value="${id}"${st.morning.days.includes(id) ? ' checked' : ''}>${n}</label>`).join('')}</p>
      <p class="small"><b>These TVs</b> <span class="muted">and the volume to set each one to (0 to 100; blank leaves it as it is)</span></p>
      <ul class="devices">${rokus.map(d => `<li><label style="display:inline-flex;gap:6px;flex:1"><input type="checkbox" name="tvs" value="${esc(d.id)}"${st.morning.tvs.includes(d.id) ? ' checked' : ''}>${esc(d.name)}</label>
        <label class="small">Volume <input type="number" name="vol:${esc(d.id)}" min="0" max="100" step="1" value="${st.morning.volumes && st.morning.volumes[d.id] != null ? esc(st.morning.volumes[d.id]) : ''}" placeholder="keep" style="width:5em"></label></li>`).join('')}</ul>
      <p class="small"><label style="display:inline-flex;gap:6px"><input type="checkbox" name="radio" value="1"${st.morning.radio ? ' checked' : ''}>Play <b>${esc(music ? music.settings.radioName : 'the radio')}</b> on them</label> <span class="muted">(Music has to be on; see Music. It stops when the TVs are turned off.)</span></p>
      <p class="muted small">Volume works on Roku TVs (and Roku streambars). A Roku stick or box can only change the TV's volume if its remote is set up to control the TV.</p>
      <div class="row"><button>Save</button><button class="quiet" name="test" value="morning" formnovalidate>Try it now</button></div></form>
    <form method="post" action="/setup/automations" style="border-top:1px solid #8883;padding-top:10px;margin-top:10px">
      <input type="hidden" name="part" value="leave">
      <p><label style="display:inline-flex;gap:6px"><input type="checkbox" name="enabled" value="1"${st.leave.enabled ? ' checked' : ''}><b>At time to leave</b></label>
        <span class="muted small">When anyone's leave-by time comes (the "Time to leave" alert), these TVs turn on and show it.</span></p>
      <p class="small"><b>These TVs</b><br>${tvBoxes(st.leave.tvs)}</p>
      <div class="row"><button>Save</button><button class="quiet" name="test" value="leave" formnovalidate>Try it now</button></div></form>`;
    if (last) body += `<p class="small" style="margin-top:10px"><b>Last time</b><br>${last}</p>`;
    return body;
  }

  function tvsSection() {
    if (!displays) return '';
    const st = displays.state;
    const tvs = displays.list();
    const ago = (t) => {
      const m = Math.round((Date.now() - (t || 0)) / 60000);
      return m < 15 ? 'on now' : m < 90 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`;
    };
    const profileOpts = (sel) => Object.entries(st.profiles).map(([id, p]) => `<option value="${esc(id)}"${id === sel ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
    let body = '<p>Each TV can show its own Home screen: the kitchen with the bus and chores, the bedroom with your to-dos and no chores. TVs show up here the first time they open Family Dashboard (Roku 4.5 or newer, and the TV page).</p>';
    if (tvNote) body += `<p><b>${esc(tvNote)}</b></p>`;
    if (!tvs.length) {
      body += '<p class="muted">No TVs yet. Until a TV shows up here, every screen uses the whole-house layout.</p>';
    } else {
      body += `<form method="post" action="/setup/tvs"><ul class="devices">${tvs.map(d => `<li>
        <input name="name:${esc(d.id)}" value="${esc(d.name)}" maxlength="40" style="flex:1;min-width:150px" aria-label="TV name">
        <select name="profile:${esc(d.id)}" aria-label="Layout">${profileOpts(d.profile)}</select>
        <small style="min-width:110px">${esc(d.kind === 'roku' ? 'Roku' : d.kind === 'android-tv' ? 'Android TV' : 'TV page')} · ${esc(ago(d.lastSeen))}</small>
        <button class="quiet" name="remove" value="${esc(d.id)}" formnovalidate>Remove</button></li>`).join('')}</ul>
        <p><button>Save TVs</button></p></form>`;
    }
    const people = parents();
    body += `<details><summary>Layouts (${Object.keys(st.profiles).length})</summary>
      <p class="muted small">A layout picks the cards on Home, in this order, and which screens can be opened. Private to-dos only show on a TV whose layout includes that parent.</p>
      ${Object.entries(st.profiles).map(([id, p]) => `<form method="post" action="/setup/layouts" style="border-top:1px solid #8883;padding-top:10px;margin-top:10px">
        <input type="hidden" name="profile" value="${esc(id)}">
        <div class="row"><input name="name" value="${esc(p.name)}" maxlength="40" aria-label="Layout name" style="flex:1"><button>Save</button>
        ${BUILT_IN_PROFILES[id] ? '' : `<button class="quiet" name="removeProfile" value="${esc(id)}" formnovalidate>Remove</button>`}</div>
        <p class="small"><b>Home cards</b><br>${CARDS.map(c => `<label style="display:inline-flex;gap:6px;margin:4px 14px 4px 0"><input type="checkbox" name="cards" value="${c.id}"${(p.cards || []).includes(c.id) ? ' checked' : ''}>${esc(c.name)}</label>`).join('')}</p>
        <p class="small"><b>Screens</b><br>${SECTIONS.map(c => `<label style="display:inline-flex;gap:6px;margin:4px 14px 4px 0"><input type="checkbox" name="sections" value="${c.id}"${(p.sections || []).includes(c.id) ? ' checked' : ''}>${esc(c.name)}</label>`).join('')}</p>
        <p class="small"><label style="display:inline-flex;gap:6px"><input type="checkbox" name="music" value="1"${p.music !== false ? ' checked' : ''}><b>Plays music</b> when something is playing on the server's speaker (see Music)</label></p>
        ${people.length ? `<p class="small"><b>Private to-dos</b><br>${people.map(m => `<label style="display:inline-flex;gap:6px;margin:4px 14px 4px 0"><input type="checkbox" name="privateTodosOf" value="${esc(m.id)}"${(p.privateTodosOf || []).includes(m.id) ? ' checked' : ''}>${esc(m.name)}'s</label>`).join('')}</p>` : ''}
      </form>`).join('')}
      <form method="post" action="/setup/layouts" style="margin-top:12px"><button class="quiet" name="add" value="1">Add a layout</button></form></details>`;
    body += automationsBlock();
    return section('tvs', tvs.length ? true : null, 'TVs', body);
  }

  app.post('/setup/restart', homeOnly, (req, res) => {
    log('[Setup] Restart requested from the setup page.');
    res.type('html').send('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="10;url=/setup"><body style="font:18px system-ui;padding:40px">Restarting... this page reloads in a few seconds.</body>');
    if (requestRestart) requestRestart();
  });

  app.get('/setup/log', homeOnly, (req, res) => {
    const text = tail(logFile, 400) || 'No log yet. When the server is started from a terminal, the log is in that window.';
    res.type('text/plain; charset=utf-8').send(text);
  });

  app.post('/setup/open-folder', homeOnly, (req, res) => {
    if (onThisComputer(req)) {
      const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
      try { spawn(opener, [dataDir], { detached: true, stdio: 'ignore' }).unref(); } catch (e) {}
    }
    res.redirect('/setup#updates');
  });

  // the sections, built per request
  return async (req) => {
    const s = updater.status;
    const parts = [];
    let ok = null;
    let body = '';
    const note = updater.takeMessage();
    if (note) body += `<p><b>${esc(note)}</b></p>`;
    if (!updater.enabled) {
      body += `<p>Version ${esc(s.current)}. Update checks are off in this copy.</p>`;
    } else if (updater.available()) {
      ok = false;
      const L = s.latest;
      body += `<p>Version <b>${esc(L.version)}</b> is out. You have ${esc(s.current)}.</p>`;
      if (L.notes) body += `<div class="notes">${esc(L.notes)}</div>`;
      if (s.installing) {
        body += `<p>${esc(s.step || 'Installing')}...</p>`;
      } else if (process.env.FD_UPDATES === 'store') {
        body += `<p>Updates come from the Microsoft Store. Open the Store, go to <b>Downloads</b> (or <b>Library</b>) and click <b>Get updates</b>. Your settings stay as they are.</p>`;
      } else if (updater.managed) {
        body += `<p class="muted">Your settings, keys and paired devices stay as they are. It takes about a minute.</p>
          <form method="post" action="/setup/update/install"><button>Update to ${esc(L.version)}</button></form>`;
      } else {
        body += `<p>This copy was started from a folder by hand, so update it the same way: <a href="${esc(L.url)}" target="_blank">download ${esc(L.version)}</a>, or run <code>git pull</code> and <code>npm install</code>, then start it again.</p>`;
      }
    } else {
      ok = true;
      const when = s.checkedAt ? new Date(s.checkedAt).toLocaleString() : 'not yet';
      body += `<p>Version ${esc(s.current)} is the newest. <span class="muted">Last checked ${esc(when)}.</span></p>
        <form method="post" action="/setup/update/check"><button class="quiet">Check now</button></form>`;
    }
    if (s.error) body += `<p class="err">${esc(s.error)}</p>`;
    if (installError) body += `<p class="err">The update didn't install: ${esc(installError)}</p>`;
    parts.push(section('updates', ok, 'Updates', body));

    // AI
    const ai = aiSettings();
    const st = aiState() || {};
    let aiBody = `<p>Optional. With your own AI key, the app suggests dinners from what your kids eat and what's on the grocery list, and turns a quick brain dump into to-dos, groceries and events. Requests go from this server straight to the AI company you pick, using your key.</p>`;
    if (aiNote) aiBody += `<p><b>${esc(aiNote)}</b></p>`;
    if (ai.configured) {
      aiBody += `<p>Using <b>${esc(ai.providerName)}</b> (${esc(ai.model)}).${st.lastError ? ` <span class="err">Last problem: ${esc(st.lastError)}</span>` : ''}</p>
        <div class="row"><form method="post" action="/setup/ai/test" class="inline"><button class="quiet">Test it</button></form>
        <form method="post" action="/setup/ai" class="inline"><input type="hidden" name="remove" value="1"><button class="quiet">Remove the key</button></form></div>
        <details><summary>Use a different key</summary>`;
    }
    aiBody += `<form method="post" action="/setup/ai" class="row">
        <select name="provider">${Object.entries(AI_PROVIDERS).map(([id, p]) => `<option value="${id}"${(ai.provider || 'gemini') === id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
        <input name="key" type="password" autocomplete="off" placeholder="Paste your API key" style="flex:1;min-width:220px">
        <button>Save key</button></form>
      <p class="muted small">Getting a key: Gemini at aistudio.google.com (has a free tier), Claude at console.anthropic.com, OpenAI at platform.openai.com. The key stays in config.txt on this computer.</p>`;
    if (ai.configured) aiBody += '</details>';
    parts.push(section('ai', ai.configured ? true : null, 'AI (optional)', aiBody));
    parts.push(calendarsSection());
    parts.push(stopsSection());
    parts.push(await choresSection());
    parts.push(await haSection());
    parts.push(flightsSection());
    parts.push(musicSection());
    parts.push(tvsSection());

    let tools = `<div class="row"><a href="/setup/log" target="_blank">Show the server log</a>`;
    if (onThisComputer(req)) tools += `<form method="post" action="/setup/open-folder" class="inline"><button class="quiet">Show settings folder</button></form>`;
    if (process.env.FD_LAUNCHER === '1') tools += `<form method="post" action="/setup/restart" class="inline"><button class="quiet">Restart server</button></form>`;
    tools += `</div><p class="muted">Settings folder: <code>${esc(dataDir)}</code></p>`;
    if (updater.status.repo) tools += `<p class="muted">Free software under the AGPL-3.0. <a href="https://github.com/${esc(updater.status.repo)}" target="_blank">Source code</a></p>`;
    tools += `<details${importNote ? ' open' : ''}><summary>Moving from an older copy you ran with npm start?</summary>
      <p>Stop the old copy first (close its Terminal window). Then choose these files from its folder: <code>config.txt</code>, <code>household.json</code>, and if they're there <code>firebase-app.json</code>, <code>calendar-filters.json</code> and <code>.cloud-sync.json</code>.
      Your Firebase key isn't needed again. Files starting with a dot are hidden: press <b>Cmd + Shift + .</b> in the file window to show them.</p>
      <input type="file" id="importfiles" multiple><button type="button" id="importbtn">Bring them in</button>
      <p id="importmsg" class="muted">${importNote ? esc(importNote) : ''}</p>
      <script>
        document.getElementById('importbtn').addEventListener('click', async () => {
          const msg = document.getElementById('importmsg');
          const files = {};
          for (const f of document.getElementById('importfiles').files) files[f.name] = await f.text();
          if (!Object.keys(files).length) { msg.textContent = 'Choose the files first.'; return; }
          msg.textContent = 'Saving...';
          const r = await fetch('/setup/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files }) });
          const j = await r.json().catch(() => ({}));
          msg.textContent = j.message || j.error || 'Something went wrong.';
          if (r.ok) setTimeout(() => location.reload(), 9000);
        });
      </script></details>`;
    if (firewallBlocks()) {
      parts.unshift(section('firewall', false, 'The Mac\'s firewall is blocking phones and the TV', `<p>This page works on this Mac, but other devices can't reach the server. In Terminal, run:</p>
<pre>sudo /usr/libexec/ApplicationFirewall/socketfilterfw --add "${esc(process.execPath)}"
sudo /usr/libexec/ApplicationFirewall/socketfilterfw --unblockapp "${esc(process.execPath)}"</pre>
<p class="muted">Or in System Settings &gt; Network &gt; Firewall &gt; Options, add <code>${esc(process.execPath)}</code> and set it to allow incoming connections. Then reload this page.</p>`));
    }
    parts.unshift(`<p class="running">&#9679; The server is running${process.env.FD_LAUNCHER === '1' && process.env.FD_HOME ? ' in the background on this Mac and starts by itself when you log in. There is nothing to keep open.' : '.'}</p>`);
    parts.push(section('tools', null, 'Server', tools));
    return parts;
  };
}
