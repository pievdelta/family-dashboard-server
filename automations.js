// TV automations (5.22): turn the family's Rokus on and open Family Dashboard
//  - every morning at a set time, on the days picked, and
//  - when it's time to leave for an event (the same moment the "Time to leave" alert
//    shows), so the alert is on screen even if the TV was off.
// Each one is switched on and off on the setup page (TVs), with the TVs it controls.
//
// It talks to each Roku with Roku's External Control Protocol (ECP: plain HTTP on port
// 8060 on the home network), at the address the Roku last opened the dashboard from:
//   GET  /query/device-info     is it a Roku TV, and is its screen on?
//   POST /keypress/PowerOn      Roku TVs turn on (needs "Fast TV start" for a TV that's fully off)
//   POST /keypress/Home         a Roku stick or box wakes, and wakes its TV over HDMI (CEC)
//   GET  /query/apps            finds Family Dashboard's id on that Roku (store or sideloaded)
//   POST /launch/<id>           opens it
//   POST /keypress/VolumeDown, VolumeUp   (5.23) sets the volume: all the way down, then up to the level
// The morning wake can also start the radio (music.js) on the TVs.
// Settings live in automations.json next to config.txt.
import fs from 'node:fs';

const DAY_IDS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const clip = (s, n) => String(s ?? '').trim().slice(0, n);

function emptyState() {
  return {
    morning: { enabled: false, time: '06:30', days: ['mon', 'tue', 'wed', 'thu', 'fri'], tvs: [], radio: false, volumes: {} },
    leave: { enabled: false, tvs: [] },
    lastMorning: '',   // the day (YYYY-MM-DD) the morning wake last ran
    firedLeave: [],    // ids of trips already woken for
    results: {}        // tv id -> { at, text, ok }
  };
}

const cleanTime = (t) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(t)) ? String(t) : '06:30');
const cleanDays = (d) => [...new Set((Array.isArray(d) ? d : []).map(String).filter(x => DAY_IDS.includes(x)))];
const cleanVolumes = (v, ids) => {
  const out = {};
  for (const [k, n] of Object.entries(v && typeof v === 'object' ? v : {})) {
    const x = Number(n);
    if (ids.includes(k) && String(n).trim() !== '' && Number.isFinite(x)) out[k] = Math.max(0, Math.min(100, Math.round(x)));
  }
  return out;
};
const cleanIds = (a) => [...new Set((Array.isArray(a) ? a : []).map(x => clip(x, 64)).filter(Boolean))].slice(0, 20);

/** "::ffff:192.168.1.20" -> "192.168.1.20"; nothing for addresses ECP can't reach. */
export function rokuHost(ip) {
  const s = String(ip || '').replace(/^::ffff:/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s !== '127.0.0.1') return s;
  return '';
}

const tag = (xml, name) => { const m = new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml || ''); return m ? m[1].trim() : ''; };

/** Family Dashboard's id in a Roku's /query/apps answer ("dev" when sideloaded). */
export function findDashboardApp(xml) {
  const re = /<app\s+id="([^"]+)"[^>]*>([^<]*)<\/app>/g;
  let m;
  while ((m = re.exec(xml || ''))) if (/family\s*dashboard/i.test(m[2])) return m[1];
  return '';
}

export function createAutomations({ file, displays, trips = () => [], startRadio = null, timeZone = 'America/New_York', log = console.log, now = () => Date.now(), fetchImpl = (...a) => fetch(...a), wait = (ms) => new Promise(r => setTimeout(r, ms)) }) {
  let state = emptyState();
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    state = { ...state, ...s, morning: { ...state.morning, ...(s.morning || {}) }, leave: { ...state.leave, ...(s.leave || {}) }, results: s.results || {} };
  } catch (e) { /* first run */ }

  const save = () => { try { fs.writeFileSync(file, JSON.stringify(state, null, 2) + '\n'); } catch (e) { log(`[Automations] Couldn't save: ${e.message}`); } };
  const hm = new Intl.DateTimeFormat('en-US', { timeZone, hour12: false, hour: '2-digit', minute: '2-digit' });
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const wk = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' });
  const clock = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' });

  async function ecp(host, method, path, timeout = 4000) {
    const res = await fetchImpl(`http://${host}:8060${path}`, { method, signal: AbortSignal.timeout(timeout) });
    if (!res.ok) throw new Error(`the Roku said ${res.status}${res.status === 403 ? ' (turn on Settings > System > Advanced system settings > Control by mobile apps)' : ''}`);
    return method === 'GET' ? res.text() : '';
  }

  const appIds = {}; // host -> Family Dashboard's id there

  /** Turn one Roku on and open Family Dashboard. Resolves to a short result for the setup page. */
  async function setVolume(host, level) {
    // ECP can't set a number, only press the buttons: all the way down (that also unmutes
    // a Roku TV), then up to the level
    for (let i = 0; i < 100; i++) { await ecp(host, 'POST', '/keypress/VolumeDown', 2000); await wait(30); }
    for (let i = 0; i < level; i++) { await ecp(host, 'POST', '/keypress/VolumeUp', 2000); await wait(30); }
  }

  async function wakeOne(tv, { volume = null } = {}) {
    const host = rokuHost(tv.ip);
    if (!host) return { ok: false, text: 'No address yet: open Family Dashboard on this TV once.' };
    try {
      const info = await ecp(host, 'GET', '/query/device-info');
      const isTv = tag(info, 'is-tv') === 'true';
      const power = tag(info, 'power-mode');
      if (isTv && power !== 'PowerOn') { await ecp(host, 'POST', '/keypress/PowerOn'); await wait(4000); }
      else if (!isTv) await ecp(host, 'POST', '/keypress/Home').then(() => wait(2000));
      const active = await ecp(host, 'GET', '/query/active-app').catch(() => '');
      let id = appIds[host];
      if (!id) id = appIds[host] = findDashboardApp(await ecp(host, 'GET', '/query/apps'));
      if (!id) return { ok: false, text: 'Family Dashboard isn\'t installed on this Roku.' };
      if (!new RegExp(`<app id="${id}"`).test(active)) await ecp(host, 'POST', `/launch/${encodeURIComponent(id)}`);
      if (volume != null) await setVolume(host, volume);
      return { ok: true, text: `Turned on at ${clock.format(new Date(now()))}${volume != null ? `, volume ${volume}` : ''}` };
    } catch (e) {
      const why = /abort|timeout|fetch failed|ECONN|EHOST|ENET/i.test(`${e.name} ${e.message} ${e.cause?.code || ''}`) ? 'it didn\'t answer. Is it plugged in, on this network, with Fast TV start on?' : e.message;
      return { ok: false, text: `Couldn't reach it at ${host}: ${why}` };
    }
  }

  async function wake(ids, why, { volumes = {}, radio = false } = {}) {
    const tvs = displays.list().filter(d => ids.includes(d.id) && d.kind === 'roku');
    if (!tvs.length) return [];
    log(`[Automations] ${why}: turning on ${tvs.map(t => t.name).join(', ')}.`);
    if (radio && startRadio) {
      try { startRadio(); } catch (e) { log(`[Automations] The radio didn't start: ${e.message}`); }
    }
    const out = await Promise.all(tvs.map(async (tv) => {
      const r = await wakeOne(tv, { volume: volumes[tv.id] ?? null });
      state.results[tv.id] = { at: now(), ...r };
      if (!r.ok) log(`[Automations] ${tv.name}: ${r.text}`);
      return { id: tv.id, name: tv.name, ...r };
    }));
    save();
    return out;
  }

  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const t = now(), d = new Date(t);
      const m = state.morning;
      if (m.enabled && m.tvs.length) {
        const today = iso.format(d), day = wk.format(d).slice(0, 3).toLowerCase();
        const [hh, mm] = m.time.split(':').map(Number);
        const [ch, cm] = hm.format(d).split(':').map(Number);
        const mins = (ch % 24) * 60 + cm, at = hh * 60 + mm;
        // on time, or up to 10 minutes late (the computer was asleep or restarting)
        if (state.lastMorning !== today && m.days.includes(day) && mins >= at && mins < at + 10) {
          state.lastMorning = today;
          save();
          await wake(m.tvs, 'Good morning', { volumes: m.volumes || {}, radio: m.radio });
        }
      }
      const l = state.leave;
      if (l.enabled && l.tvs.length) {
        for (const trip of trips()) {
          if (!trip || !trip.leaveByMs || !trip.id) continue;
          if (t < trip.leaveByMs - 60000 || t > trip.leaveByMs + 5 * 60000 || state.firedLeave.includes(trip.id)) continue;
          state.firedLeave = [...state.firedLeave, trip.id].slice(-50);
          save();
          await wake(l.tvs, `Time to leave${trip.who ? ` for ${trip.who}` : ''}`);
        }
      }
    } finally { busy = false; }
  }

  return {
    get state() { return state; },
    DAY_IDS,
    tick,
    wake,
    start() { const id = setInterval(() => tick().catch(e => log(`[Automations] ${e.message}`)), 20000); id.unref?.(); return id; },
    set(part, v = {}) {
      if (part === 'morning') { const tvs = cleanIds(v.tvs); state.morning = { enabled: Boolean(v.enabled), time: cleanTime(v.time), days: cleanDays(v.days), tvs, radio: Boolean(v.radio), volumes: cleanVolumes(v.volumes, tvs) }; }
      if (part === 'leave') state.leave = { enabled: Boolean(v.enabled), tvs: cleanIds(v.tvs) };
      save();
    },
    /** The Rokus it can control: every Roku that has opened the dashboard. */
    rokus() { return displays.list().filter(d => d.kind === 'roku'); }
  };
}
