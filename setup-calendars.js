// Setup page (5.17): the calendar links. One shared family calendar, and for
// each person in household.json their own calendar and a work calendar.
// Events on a person's own or work calendar are always theirs; events on the
// family calendar are sorted out by keywords, as before. A kid can use their
// own calendar, the family one, or both.
//
// Links are kept in config.txt and never shown again, only whether one is set.

import path from 'path';
import express from 'express';
import { card } from './setup-ui.js';
import { homeOnly } from './pairing.js';
import { updateConfigFile, personCalendarKeys } from './cloud-config.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isSet = (k) => Boolean(String(process.env[k] || '').trim());

/** A person's two config keys. A person whose work feed predates 5.17 keeps WORK_ICAL_URL. */
export function calendarKeysFor(m) {
  const keys = personCalendarKeys(m.id);
  if (m.sourceType === 'work') keys.work = 'WORK_ICAL_URL';
  return keys;
}

export function setupCalendars(app, { members, dataDir, requestRestart, log = console.log }) {
  const form = express.urlencoded({ extended: false, limit: '20kb' });
  let note = null;
  const allowed = () => {
    const keys = new Set(['CALENDAR_ICAL_URL']);
    for (const m of members) for (const k of Object.values(calendarKeysFor(m))) keys.add(k);
    return keys;
  };

  app.post('/setup/calendars', homeOnly, form, (req, res) => {
    const b = req.body || {};
    const ok = allowed();
    const changes = {};
    if (b.remove && ok.has(String(b.remove))) changes[String(b.remove)] = '';
    for (const [k, v] of Object.entries(b)) {
      if (!ok.has(k)) continue;
      const url = String(v || '').replace(/[\r\n\s]/g, '');
      if (!url) continue;
      if (!/^(https?|webcal):\/\//i.test(url)) { note = 'A calendar link starts with https:// or webcal://.'; return res.redirect('/setup#calendars'); }
      changes[k] = url.replace(/^webcal:/i, 'https:');
    }
    if (!Object.keys(changes).length) { note = 'Nothing to save: paste a link first.'; return res.redirect('/setup#calendars'); }
    updateConfigFile(path.join(dataDir, 'config.txt'), changes);
    for (const [k, v] of Object.entries(changes)) process.env[k] = v;
    note = 'Saved. Restarting to load the calendars.';
    log(`[Setup] Calendar links updated: ${Object.keys(changes).join(', ')}.`);
    res.redirect('/setup#calendars');
    if (requestRestart) requestRestart();
  });

  const row = (key, label, hint) => `<div class="cal-row">
      <label><b>${esc(label)}</b> ${isSet(key) ? '<span class="pill ok">Set</span>' : '<span class="muted small">not set</span>'}
      <input name="${esc(key)}" type="url" inputmode="url" autocomplete="off" placeholder="${isSet(key) ? 'Paste a new link to replace it' : esc(hint)}"></label>
      ${isSet(key) ? `<button class="quiet" name="remove" value="${esc(key)}" formnovalidate>Remove</button>` : ''}
    </div>`;

  return function calendarsSection() {
    let body = `<style>${CALENDAR_CSS}</style>`;
    if (note) { body += `<p><b>${esc(note)}</b></p>`; note = null; }
    body += `<p class="muted small">Paste the private iCal link (it ends in .ics). In Google Calendar: the calendar's Settings and sharing, then "Secret address in iCal format". In iCloud: share the calendar as a public calendar and copy the link. Links are kept on this computer and never shown again.</p>
      <form method="post" action="/setup/calendars">
      ${row('CALENDAR_ICAL_URL', 'Family calendar', 'Shared events; names in the title say whose they are')}`;
    for (const m of members) {
      const keys = calendarKeysFor(m);
      body += `<p style="margin:14px 0 2px"><b>${esc(m.name || m.id)}</b> <span class="muted small">${m.role === 'kid' ? 'kid' : 'grown-up'}</span></p>
        ${row(keys.personal, 'Own calendar', 'Everything on it is theirs')}
        ${m.role === 'kid' ? '' : row(keys.work, 'Work calendar', 'Shows as theirs, as busy times or with titles')}`;
    }
    body += `<div class="row" style="margin-top:12px"><button>Save links</button></div></form>
      <p class="muted small">A kid can use their own calendar, the family calendar, or both: family events with their name (or a keyword from household.json) in the title are theirs too.</p>`;
    const any = isSet('CALENDAR_ICAL_URL') || members.some(m => Object.values(calendarKeysFor(m)).some(isSet));
    return card('calendars', any ? true : null, 'Calendars', body, { note: any ? '' : 'Not set yet' });
  };
}

export const CALENDAR_CSS = `
  .cal-row { display:flex; gap:10px; align-items:flex-end; margin:6px 0; }
  .cal-row label { flex:1; display:block; }
  .cal-row input { width:100%; margin-top:4px; }
  .pill.ok { background:#16a34a22; color:#16a34a; border-radius:999px; padding:1px 8px; font-size:12px; }`;
