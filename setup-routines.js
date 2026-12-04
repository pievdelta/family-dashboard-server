// Setup page (5.16): turn chores on or off, edit each kid's routines, and pick
// what each person sees when they're picked on a TV.
//
// A routine step is an ordinary chore: daily, given to one kid, with a time of
// day that puts it in Morning (before noon) or Evening (4 PM on). Steps worth
// nothing need no parent's OK. The app edits the same chores.

import express from 'express';
import { card } from './setup-ui.js';
import { homeOnly } from './pairing.js';
import { routinePart, minutesOf } from './routines.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PART_TIME = { morning: '07:00', evening: '19:00' };
const PART_NAME = { morning: 'Morning', today: 'During the day', evening: 'Evening' };

function timeLabel(t) {
  const m = minutesOf(t);
  if (m === null) return 'any time';
  const h = Math.floor(m / 60), min = m % 60;
  return `${((h + 11) % 12) + 1}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

function daysLabel(days) {
  const d = (Array.isArray(days) ? days : []).map(Number).filter(x => x >= 0 && x <= 6).sort();
  if (!d.length || d.length === 7) return 'every day';
  if (d.join() === '1,2,3,4,5') return 'school days';
  if (d.join() === '0,6') return 'weekends';
  return d.map(x => DAYS[x]).join(', ');
}

export function setupRoutines(app, { db, householdId, liveData, choresOn, displays, people, profiles, log = console.log }) {
  const form = express.urlencoded({ extended: false, limit: '10kb' });
  let note = null;
  const root = () => db().collection('households').doc(householdId());
  const kids = () => liveData.users.filter(u => (u.role || 'CHILD') !== 'PARENT');

  app.post('/setup/chores', homeOnly, form, async (req, res) => {
    if (!db()) return res.redirect('/setup#chores');
    const b = req.body || {};
    try {
      if (b.routinesOnCalendar !== undefined) {
        await root().set({ routinesOnCalendar: b.routinesOnCalendar === '1' }, { merge: true });
        note = b.routinesOnCalendar === '1' ? 'Routine steps show on the calendar again.' : "Routine steps are off the calendar. Each kid's routine checklist still has them.";
      } else if (b.enabled !== undefined) {
        await root().set({ choresEnabled: b.enabled === '1' }, { merge: true });
        note = b.enabled === '1' ? 'Chores are on.' : 'Chores are off. The TVs and the app hide them; nothing was deleted.';
      } else if (b.add) {
        const kid = kids().find(k => k.id === String(b.kid));
        const title = String(b.title || '').trim().slice(0, 60);
        if (!kid || !title) throw new Error('Type what to do and pick who it\'s for.');
        let time = String(b.time || '').trim();
        if (time && minutesOf(time) === null) throw new Error('That time didn\'t look right.');
        if (!time) time = PART_TIME[b.part] || '';
        const days = (Array.isArray(b.days) ? b.days : b.days ? [b.days] : []).map(Number).filter(d => d >= 0 && d <= 6);
        await root().collection('chores').doc().set({
          title, rewardType: 'POINTS', amount: Math.max(0, Math.min(1000, Math.floor(Number(b.amount) || 0))),
          status: 'AVAILABLE', completedBy: null, assignedTo: kid.id, repeat: 'DAILY',
          days: days.length === 7 ? [] : days, timeOfDay: time || null,
          optional: b.optional === '1', streak: 0, createdAt: Date.now(), createdBy: 'setup'
        });
        note = `Added "${title}" for ${kid.name || kid.id}.`;
      } else if (b.remove) {
        await root().collection('chores').doc(String(b.remove)).delete();
        note = 'Removed.';
      } else if (b.people) {
        for (const p of people()) displays.setPerson(p.memberId, String(b[`view:${p.memberId}`] || ''));
        note = 'Saved. TVs show the new views within a few seconds.';
      }
      log('[Setup] Chores and routines updated.');
    } catch (e) {
      note = e.message;
    }
    res.redirect('/setup#chores');
  });

  return async function choresSection() {
    if (!db()) return '';
    const on = choresOn();
    let body = '';
    if (note) { body += `<p><b>${esc(note)}</b></p>`; note = null; }
    body += `<form method="post" action="/setup/chores" class="row"><input type="hidden" name="enabled" value="${on ? '0' : '1'}">
      <span style="flex:1">${on ? 'Chores, bounties and routines are <b>on</b>.' : 'Chores are <b>off</b>: the TVs and the app don\'t show them.'}</span>
      <button class="quiet">${on ? 'Turn chores off' : 'Turn chores on'}</button></form>
      <p class="muted small">A family without kids can turn chores off. Nothing is deleted.</p>`;

    if (on) {
      const list = kids();
      body += '<h3 style="margin:18px 0 4px">Routines</h3><p class="muted small">Daily steps for each kid. Morning steps (before noon) and evening steps (4 PM on) show up as a checklist when that kid is picked on the TV, with a streak for days in a row. Steps worth nothing don\'t need a parent\'s OK. The app edits the same list.</p>';
      const onCal = liveData.household?.routinesOnCalendar !== false;
      body += `<form method="post" action="/setup/chores" class="row" style="margin:8px 0"><input type="hidden" name="routinesOnCalendar" value="${onCal ? '0' : '1'}">
        <span style="flex:1">${onCal ? 'Routine steps also show on the <b>calendar</b>.' : 'Routine steps are <b>off the calendar</b>; they show only in each kid\'s routine checklist.'}</span>
        <button class="quiet">${onCal ? 'Keep them off the calendar' : 'Show them on the calendar'}</button></form>`;
      if (!list.length) body += '<p class="muted">Add your kids in the app first.</p>';
      for (const k of list) {
        const mine = liveData.chores.filter(c => (c.repeat || 'NONE') === 'DAILY' && c.assignedTo === k.id)
          .sort((a, b) => (minutesOf(a.timeOfDay) ?? 1e4) - (minutesOf(b.timeOfDay) ?? 1e4));
        body += `<p style="margin:14px 0 4px"><b>${esc(k.name || k.id)}</b></p>`;
        if (!mine.length) body += '<p class="muted small">No daily steps yet.</p>';
        for (const part of ['morning', 'today', 'evening']) {
          const steps = mine.filter(c => routinePart(c.timeOfDay) === part);
          if (!steps.length) continue;
          body += `<p class="small muted" style="margin:6px 0 2px">${PART_NAME[part]}</p><ul class="devices">${steps.map(c => `<li><span>${esc(c.title || 'Chore')} <small>${esc(timeLabel(c.timeOfDay))}, ${esc(daysLabel(c.days))}${c.optional ? ', optional' : ''}${Number(c.amount) > 0 ? `, earns ${esc(c.amount)}${c.rewardType === 'TIME' ? ' min' : ''}` : ''}${Number(c.streak) > 1 ? `, ${esc(c.streak)} days in a row` : ''}</small></span>
            <form method="post" action="/setup/chores" class="inline"><button class="quiet" name="remove" value="${esc(c.id)}">Remove</button></form></li>`).join('')}</ul>`;
        }
      }
      if (list.length) {
        body += `<details style="margin-top:12px"><summary>Add a step</summary><form method="post" action="/setup/chores">
          <input type="hidden" name="add" value="1">
          <div class="row"><input name="title" maxlength="60" placeholder="What to do, like Brush teeth" style="flex:1;min-width:200px" required>
          <select name="kid">${list.map(k => `<option value="${esc(k.id)}">${esc(k.name || k.id)}</option>`).join('')}</select></div>
          <div class="row" style="margin-top:8px"><select name="part"><option value="morning">Morning</option><option value="evening">Evening</option><option value="today">During the day</option></select>
          <label class="small">at <input type="time" name="time"></label> <span class="muted small">(optional; morning is 7:00 AM, evening 7:00 PM)</span></div>
          <p class="small">${DAYS.map((d, i) => `<label style="display:inline-flex;gap:4px;margin-right:10px"><input type="checkbox" name="days" value="${i}" checked>${d}</label>`).join('')}</p>
          <p class="small"><label><input type="checkbox" name="optional" value="1"> Optional (the routine counts as done without it)</label></p>
          <div class="row"><label class="small">Earns <input type="number" name="amount" min="0" max="1000" value="0" style="width:5em"> points</label> <span class="muted small">0 means no parent's OK needed</span> <button>Add</button></div>
        </form></details>`;
      }
    }

    if (displays) {
      const ps = people();
      const opts = profiles();
      if (ps.length) {
        body += `<h3 style="margin:22px 0 4px">What each person sees</h3><p class="muted small">Picking a person on a TV shows their view. By default kids see their routine and chores, and grown-ups see to-dos and groceries. Layouts are set up under TVs.</p>
          <form method="post" action="/setup/chores"><input type="hidden" name="people" value="1"><ul class="devices">${ps.map(p => `<li><span>${esc(p.name)} <small>${p.kid ? 'kid' : 'grown-up'}</small></span>
            <select name="view:${esc(p.memberId)}"><option value="">Default (${esc(opts[p.kid ? 'kids' : 'parents']?.name || '')})</option>${Object.entries(opts).map(([id, o]) => `<option value="${esc(id)}"${p.chosen && p.profileId === id ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select></li>`).join('')}</ul>
          <div class="row"><button>Save</button></div></form>`;
      }
    }
    return card('chores', on ? true : null, on ? 'Chores and routines' : 'Chores and routines (off)', body);
  };
}
