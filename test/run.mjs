// npm test: quick checks that need no Firebase, calendar or internet.
//   1. the updater's version and checksum helpers
//   2. the server starts (with a stand-in for Firebase) and its main pages answer
import './allergy-export.mjs';
import assert from 'assert/strict';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { newer, parseSums } from '../updater.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
}

await test('security boundaries: setup origin, version selection, AI deadline', async () => {
  await (await import('./security-boundaries.mjs')).checkSecurity();
});

await test('version compare', () => {
  assert.equal(newer('5.10.0', '5.9.9'), true);
  assert.equal(newer('5.2.0', '5.2.0'), false);
  assert.equal(newer('5.1.9', '5.2.0'), false);
  assert.equal(newer('6.0.0', '5.99.99'), true);
});

await test('checksum file', () => {
  const sums = parseSums(`${'a'.repeat(64)}  family-dashboard-server-5.2.0.tar.gz\n${'B'.repeat(64)} *Family-Dashboard-Server-5.2.0.pkg\n`);
  assert.equal(sums['family-dashboard-server-5.2.0.tar.gz'], 'a'.repeat(64));
  assert.equal(sums['Family-Dashboard-Server-5.2.0.pkg'], 'b'.repeat(64));
});

await test('AI replies are read and cleaned', async () => {
  const { parseJsonReply, cleanBrainDump, cleanMeals, aiSettings } = await import('../ai.js');
  assert.deepEqual(parseJsonReply('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJsonReply('Sure! {"a":2} hope that helps'), { a: 2 });
  const bd = cleanBrainDump({ todos: [{ title: 'Call plumber', due: 'next week' }, { title: '' }], groceries: ['milk', ''], events: [{ title: 'Party', date: '2026-12-01' }, { title: 'No date' }] });
  assert.equal(bd.todos.length, 1); assert.equal(bd.todos[0].due, null); assert.equal(bd.todos[0].owner, 'me');
  assert.deepEqual(bd.groceries, ['milk']); assert.equal(bd.events.length, 1);
  assert.throws(() => cleanBrainDump({}));
  assert.equal(cleanMeals({ ideas: [{ name: 'Tacos', minutes: '20' }] }).ideas[0].minutes, 20);
  assert.equal(aiSettings({ GEMINI_API_KEY: 'k'.repeat(30) }).provider, 'gemini');
  assert.equal(aiSettings({ AI_PROVIDER: 'claude', AI_API_KEY: 'k'.repeat(30) }).providerName, 'Claude');
  assert.equal(aiSettings({}).configured, false);
});

await test('planned meals join the calendar; pantry goes to the meal AI', async () => {
  const { buildTaskEvents } = await import('../tasks.js');
  const { mealPrompt } = await import('../ai.js');
  const tz = 'America/New_York';
  const f = (o) => new Intl.DateTimeFormat('en-US', { timeZone: tz, ...o });
  const fmt = {
    toNyIsoDate: (d) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d),
    getNyHourMinute: (d) => { const p = f({ hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(d); return { h: Number(p.find(x => x.type === 'hour').value), m: Number(p.find(x => x.type === 'minute').value) }; },
    wkFmt: f({ weekday: 'short' }), monShortFmt: f({ month: 'short' }), monFullFmt: f({ month: 'long' }),
    dateLblFmt: f({ weekday: 'long', month: 'short', day: 'numeric' }), timeLblFmt: f({ hour: 'numeric', minute: '2-digit' })
  };
  const now = new Date('2026-11-19T15:00:00Z');
  const ev = buildTaskEvents({ meals: [
    { id: 'a', date: '2026-11-19', name: 'Tacos' },
    { id: 'b', date: '2026-11-20', name: 'Soup', meal: 'lunch', time: '12:30' },
    { id: 'c', date: '2026-11-01', name: 'Old' }
  ], memberForUser: () => null, fmt, now });
  assert.deepEqual(ev.map(e => e.title), ['Dinner: Tacos', 'Lunch: Soup']);
  assert.equal(ev[0].isAllDay, true); assert.equal(ev[1].timeLabel, '12:30 PM'); assert.equal(ev[0].kind, 'meal');
  // a kid's routine step can stay off the calendar; other timed chores stay on
  const choreList = [{ id: 'r', title: 'Brush teeth', repeat: 'DAILY', assignedTo: 'k1', timeOfDay: '07:00' }, { id: 'w', title: 'Trash', repeat: 'WEEKLY', days: [4], assignedTo: 'k1', timeOfDay: '18:00' }];
  const withSteps = buildTaskEvents({ chores: choreList, memberForUser: () => null, fmt, now, routineDays: 7 });
  const without = buildTaskEvents({ chores: choreList, memberForUser: () => null, fmt, now, routineDays: 7, routinesOnCalendar: false });
  assert.ok(withSteps.some(e => e.title.includes('Brush teeth')));
  assert.ok(!without.some(e => e.title.includes('Brush teeth')), 'routine steps off the calendar');
  assert.ok(without.some(e => e.title.includes('Trash')), 'a weekly chore with a time stays');
  const p = mealPrompt({ kids: [], groceries: { toBuy: [], recent: ['chicken'], pantry: ['rice', 'pasta'] }, planned: ['2026-11-19: Tacos'], today: '2026-11-19' });
  assert.match(p.prompt, /Pantry staples they always have: rice, pasta/);
  assert.match(p.prompt, /don't repeat these\): 2026-11-19: Tacos/);
});

await test('meal choices reach the prompt; old meals and groceries are tidied', async () => {
  const { mealPrompt } = await import('../ai.js');
  const { tidyOldData } = await import('../tasks.js');
  const base = { kids: [{ name: 'A', safeFoods: 'pasta' }], groceries: { toBuy: [], recent: [] }, today: '2026-11-19' };
  const fav = mealPrompt({ ...base, minutes: 30, vibe: 'favorites', note: 'chicken in the freezer' });
  assert.match(fav.prompt, /30 minutes at most/); assert.match(fav.prompt, /build every dinner around/); assert.match(fav.prompt, /chicken in the freezer/);
  assert.match(fav.system, /Respect what each kid will eat/);
  const adv = mealPrompt({ ...base, vibe: 'adventurous' });
  assert.match(adv.system, /something new/); assert.doesNotMatch(adv.system, /Respect/);
  assert.match(mealPrompt({ ...base, vibe: 'nonsense' }).prompt, /build every dinner around/);

  const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fd-tidy-')), 'db.json');
  const now = new Date('2026-11-19T15:00:00Z').getTime();
  const DAY = 86400000;
  fs.writeFileSync(dbFile, JSON.stringify({
    'households/h/meals/old': { date: '2026-11-10', name: 'Old' },
    'households/h/meals/recent': { date: '2026-11-17', name: 'Recent' },
    'households/h/groceries/g1': { name: 'milk', done: true, doneAt: now - 5 * DAY },
    'households/h/groceries/g2': { name: 'eggs', done: true, doneAt: now - DAY },
    'households/h/groceries/g3': { name: 'bread', done: false }
  }));
  process.env.FAKE_FIREBASE_DB = dbFile;
  const { firestore } = await import('./fake-firebase.mjs');
  const db = firestore();
  const root = db.collection('households').doc('h');
  assert.equal(await tidyOldData(root, now), 2);
  const left = (await root.collection('groceries').get()).docs.map(d => d.id).sort();
  assert.deepEqual(left, ['g2', 'g3']);
  assert.deepEqual((await root.collection('meals').get()).docs.map(d => d.id), ['recent']);
});

await test('Home Assistant devices read and alert like a family would expect', async () => {
  const { describe, homeAlerts, applyEntityMessage, haSettings } = await import('../home-assistant.js');
  const d = (entity_id, state, attributes = {}) => describe({ entity_id, state, attributes });
  assert.deepEqual([d('lock.front', 'unlocked').state, d('lock.front', 'unlocked').attention], ['Unlocked', true]);
  assert.equal(d('cover.garage', 'open', { device_class: 'garage' }).icon, 'garage');
  assert.equal(d('binary_sensor.back', 'off', { device_class: 'door' }).state, 'Closed');
  assert.equal(d('binary_sensor.leak', 'on', { device_class: 'moisture' }).state, 'Wet');
  assert.equal(d('climate.hall', 'heat', { current_temperature: 69.6, hvac_action: 'heating' }).state, '70° · Heating');
  assert.equal(d('sensor.out', '41.26', { unit_of_measurement: '°F' }).state, '41.3°F');
  assert.equal(d('lock.x', 'unavailable').state, 'Not available');
  assert.equal(haSettings({ HA_URL: 'homeassistant.local:8123/', HA_TOKEN: 't' }).url, 'http://homeassistant.local:8123');

  const now = Date.parse('2026-11-19T20:00:00Z');
  const ents = {
    'cover.garage': { state: 'open', attributes: { friendly_name: 'Garage door', device_class: 'garage' }, last_changed: now - 31 * 60000 },
    'lock.front': { state: 'unlocked', attributes: { friendly_name: 'Front door' }, last_changed: now - 60000 },
    'binary_sensor.leak': { state: 'on', attributes: { friendly_name: 'Basement', device_class: 'moisture' }, last_changed: now - 5000 },
    'event.doorbell': { state: new Date(now - 10000).toISOString(), attributes: { friendly_name: 'Front doorbell', device_class: 'doorbell' }, last_changed: now - 10000 },
    'lock.back': { state: 'locked', attributes: { friendly_name: 'Back door' }, last_changed: now - 5000 }
  };
  const alerts = homeAlerts(ents, { alerts: { 'cover.garage': 30, 'lock.front': 10, 'binary_sensor.leak': 0, 'event.doorbell': 0, 'lock.back': 0 } }, now);
  const byId = Object.fromEntries(alerts.map(a => [a.id.split('-').slice(0, 2).join('-'), a]));
  assert.equal(byId['ha-cover.garage'].title, 'Garage door has been open 30 minutes');
  assert.ok(byId['ha-cover.garage'].at * 1000 <= now, 'garage alert is due');
  assert.ok(byId['ha-lock.front'].at * 1000 > now, 'front door alert waits for 10 minutes');
  assert.equal(byId['ha-binary_sensor.leak'].title, 'Basement detects water');
  assert.equal(byId['ha-event.doorbell'].title, 'Someone is at the door');
  assert.ok(!byId['ha-lock.back'], 'a locked door has no alert');
  assert.ok(alerts.every(a => a.kind === 'home'));
  assert.equal(homeAlerts(ents, { alerts: { 'event.doorbell': 0 } }, now + 5 * 60000).length, 0, 'doorbell alert ends after 2 minutes');

  const map = {};
  applyEntityMessage(map, { a: { 'lock.front': { s: 'locked', a: { friendly_name: 'Front door' }, lc: 1700000000.5 } } });
  assert.equal(map['lock.front'].last_changed, 1700000000500);
  applyEntityMessage(map, { c: { 'lock.front': { '+': { s: 'unlocked', lc: 1700000100 } } } });
  assert.deepEqual([map['lock.front'].state, map['lock.front'].last_changed], ['unlocked', 1700000100000]);
  applyEntityMessage(map, { c: { 'lock.front': { '+': { a: { battery: 80 } }, '-': { a: ['friendly_name'] } } } });
  assert.deepEqual(map['lock.front'].attributes, { battery: 80 });
  applyEntityMessage(map, { r: ['lock.front'] });
  assert.equal(map['lock.front'], undefined);
});

await test('allergies are strict in the prompt and flagged in ideas', async () => {
  const { mealPrompt, cleanMeals, allergyWarning } = await import('../ai.js');
  const al = [{ name: 'Leo', items: ['Peanuts'] }, { name: 'Sam', items: ['Shellfish'] }, { name: 'Maya', items: ['Milk'] }, { name: 'Dana', items: ['Eggs'] }];
  const p = mealPrompt({ kids: [], groceries: { toBuy: [], recent: [] }, today: '2026-11-19', allergies: al });
  assert.match(p.system, /allergies are strict/);
  assert.match(p.prompt, /FOOD ALLERGIES.*Leo: Peanuts; Sam: Shellfish/);
  assert.equal(mealPrompt({ kids: [], groceries: { toBuy: [], recent: [] }, today: 'x' }).prompt.includes('ALLERG'), false);
  const out = cleanMeals({ ideas: [{ name: 'Shrimp tacos', ingredients: ['shrimp', 'corn tortillas'] }, { name: 'Chicken and rice', ingredients: ['chicken', 'rice', 'coconut milk'] }] }, al);
  assert.equal(out.ideas[0].name, 'Chicken and rice', 'safe ideas first');
  assert.equal(out.ideas[0].warning, null);
  assert.match(out.ideas[1].warning, /shellfish \(Sam\)/);
  assert.equal(allergyWarning({ name: 'Eggplant', ingredients: ['butternut squash', 'peanut-free sauce'] }, [{ name: 'D', items: ['Eggs', 'Milk'] }]), null);
});

await test('each TV gets its own layout, and edits from the app come back', async () => {
  const { createDisplays, buildLists, cleanProfile } = await import('../displays.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-tvs-'));
  process.env.FAKE_FIREBASE_DB = path.join(dir, 'db.json');
  const { firestore } = await import('./fake-firebase.mjs');
  const root = firestore().collection('households').doc('h');
  let t = 1000;
  const tv = createDisplays({ file: path.join(dir, 'tvs.json'), log: () => {}, now: () => t });
  assert.equal(tv.seen({}), null, 'a browser that is not a TV is not listed');
  assert.equal(tv.seen({ tv: 'x' }), null, 'ids are checked');
  const first = tv.seen({ tv: 'roku-1', tvKind: 'roku', tvModel: 'Roku Ultra' });
  assert.equal(first.name, 'Roku Ultra'); assert.equal(first.profileId, 'house');
  assert.equal(tv.seen({ tv: 'roku-2', tvKind: 'roku', tvModel: 'Roku Ultra' }).name, 'Roku Ultra 2');
  tv.attachCloud(root);
  await new Promise(r => setTimeout(r, 700));
  assert.equal((await root.collection('config').doc('tvs').get()).data().displays['roku-1'].name, 'Roku Ultra', 'shared with the app');
  // the app renames one and switches it to the parents layout
  const remote = (await root.collection('config').doc('tvs').get()).data();
  remote.displays['roku-1'].name = 'Bedroom'; remote.displays['roku-1'].profile = 'parents';
  await root.collection('config').doc('tvs').set({ ...remote, by: 'app', updatedAt: t + 5000 });
  await new Promise(r => setTimeout(r, 50));
  const after = tv.seen({ tv: 'roku-1' });
  assert.equal(after.name, 'Bedroom'); assert.equal(after.profileId, 'parents');
  assert.ok(!after.profile.cards.includes('chores'), 'parents layout has no chores');
  assert.deepEqual(cleanProfile({ cards: ['weather', 'bogus', 'weather'], sections: ['lists'] }).cards, ['weather']);

  const now = new Date(2026, 10, 21, 12, 0, 0);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const lists = buildLists({
    todos: [
      { id: 'a', title: 'Overdue', ownerId: 'p1', dueAt: now.getTime() - 3 * 86400000 },
      { id: 'b', title: 'Anytime', ownerId: null },
      { id: 'c', title: 'Secret', ownerId: 'p1', private: true },
      { id: 'd', title: 'Next week', ownerId: 'p1', dueAt: now.getTime() + 7 * 86400000 },
      { id: 'e', title: 'Finished', done: true }
    ],
    groceries: [{ id: 'g', name: 'milk' }, { id: 'h', name: 'eggs', done: true }],
    meals: [{ date: iso(now), name: 'Tacos' }],
    users: [{ id: 'p1', name: 'Sam' }],
    profile: { privateTodosOf: [] }, now, isoOf: iso, dayName: () => 'Day'
  });
  assert.deepEqual(lists.todos.today.map(x => x.title), ['Overdue'], 'overdue shows as today');
  assert.deepEqual(lists.todos.anytime.map(x => [x.title, x.who]), [['Anytime', 'Both']]);
  assert.deepEqual(lists.groceries.toBuy.map(x => x.name), ['milk']);
  assert.equal(lists.meals.tonight[0].name, 'Tacos'); assert.equal(lists.meals.week.length, 7);
  const parents = buildLists({ todos: [{ id: 'c', title: 'Secret', ownerId: 'p1', private: true }], profile: { privateTodosOf: ['p1'] }, now, isoOf: iso, dayName: () => '' });
  assert.equal(parents.todos.anytime[0].title, 'Secret', 'private to-dos only where allowed');
});

await test('server starts and answers', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-test-'));
  fs.copyFileSync(path.join(root, 'household.example.json'), path.join(data, 'household.json'));
  fs.writeFileSync(path.join(data, 'firebase-app.json'), JSON.stringify({
    apiKey: 'fake-key', applicationId: '1:123:android:fake', projectId: 'fake-project', packageName: 'io.loux.familydashboard'
  }));
  const port = 39000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [path.join(root, 'server.js')], {
    cwd: data,
    env: { ...process.env, PORT: String(port), FAKE_FIREBASE: path.join(root, 'test', 'fake-firebase.mjs'), FAKE_FIREBASE_DB: path.join(data, 'db.json'), FD_UPDATE_REPO: 'off' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  try {
    const base = `http://127.0.0.1:${port}`;
    let up = false;
    for (let i = 0; i < 60 && !up; i++) {
      await new Promise(r => setTimeout(r, 500));
      up = await fetch(`${base}/api/dashboard`).then(r => r.ok).catch(() => false);
    }
    assert.ok(up, `the server didn't answer. Its output:\n${out}`);
    const dash = await (await fetch(`${base}/api/dashboard`)).json();
    assert.ok(Array.isArray(dash.chores), 'dashboard has chores');
    assert.ok(dash.weather !== undefined, 'dashboard has weather');
    const exportPage = await fetch(base + '/setup/allergycompass');
    assert.equal(exportPage.status, 200);
    assert.equal(exportPage.headers.get('cache-control'), 'no-store');
    assert.equal(exportPage.headers.get('x-frame-options'), 'DENY');
    assert.match(await exportPage.text(), /Export to AllergyCompass/);
    const blockedExport = await fetch(base + '/setup/allergycompass', {
      method: 'POST', headers: { Origin: 'https://foreign.example' }, body: new URLSearchParams({ action: 'download', id: 'a' })
    });
    assert.equal(blockedExport.status, 403);
    const setup = await (await fetch(`${base}/setup`)).text();
    assert.match(setup, /Family Dashboard setup/);
    // 5.24: other websites can't read or change family data; the TV apps (Origin null / file://) still can
    const acao = async (origin, init = {}) => { const r = await fetch(`${base}/api/dashboard`, { ...init, headers: { ...(init.headers || {}), Origin: origin } }); return [r.status, r.headers.get('access-control-allow-origin')]; };
    assert.equal((await acao('https://foreign.example'))[1], null, 'a foreign site gets no CORS access');
    assert.equal((await acao('null'))[1], null, 'a page with no real origin can\'t read family data');
    for (const o of ['null', 'file://']) {
      const h = await fetch(`${base}/api/hello`, { headers: { Origin: o } });
      assert.ok(h.headers.get('access-control-allow-origin'), `the TV apps (${o}) can still find the server`);
    }
    assert.ok((await acao(base))[1], 'the server\'s own pages keep access');
    const foreignPost = await fetch(`${base}/api/pair/refresh`, { method: 'POST', headers: { Origin: 'https://foreign.example', 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(foreignPost.status, 403, 'a foreign site can\'t send changes');
    const tunneled = await fetch(`${base}/api/pair/refresh`, { method: 'POST', headers: { 'X-Forwarded-For': '203.0.113.5', 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(tunneled.status, 403, 'a request passed through a tunnel isn\'t treated as home');
    const tvPage = await fetch(`${base}/tv`);
    assert.equal(tvPage.headers.get('x-frame-options'), null, '/tv stays frameable for the TV apps');
    assert.equal(tvPage.headers.get('strict-transport-security'), null, 'no HTTPS-only header on a LAN HTTP server');
    assert.equal(tvPage.headers.get('x-content-type-options'), 'nosniff');
    // no-referrer would make browsers send "Origin: null" on the setup page's own form saves (5.24.1)
    assert.equal(tvPage.headers.get('referrer-policy'), 'same-origin');
    const setupSave = await fetch(`${base}/setup/radio`, { method: 'POST', redirect: 'manual', headers: { Origin: base, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'action=save&radioName=KEXP&radioUrl=https%3A%2F%2Fkexp-mp3-128.streamguys1.com%2Fkexp128.mp3' });
    assert.notEqual(setupSave.status, 403, 'a setup form save from the setup page works');
    const forbiddenSetup = await fetch(`${base}/setup/code.json`, { method: 'POST', headers: { Origin: 'https://foreign.example' } });
    assert.equal(forbiddenSetup.status, 403);
    const codeRes = await fetch(`${base}/setup/code.json`, { method: 'POST', headers: { Origin: base } });
    assert.equal(codeRes.status, 200);
    assert.equal(codeRes.headers.get('cache-control'), 'no-store');
    const { code } = await codeRes.json();
    const pair = () => fetch(`${base}/api/pair`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, deviceName: 'Synthetic test phone' }) });
    const attempts = await Promise.all([pair(), pair()]);
    assert.equal(attempts.filter(r => r.ok).length, 1, 'a pairing code is consumed exactly once');
    const paired = await attempts.find(r => r.ok).json();
    assert.ok(paired.token);
    const refresh = await fetch(`${base}/api/pair/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceId: paired.deviceId }) });
    assert.equal(refresh.status, 200, 'a paired device can get its sign-in back at home (apps up to 2.12 depend on it)');
    const unknown = await fetch(`${base}/api/pair/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceId: 'dev_0123456789abcdef' }) });
    assert.equal(unknown.status, 404, 'a device not on the list gets nothing');
    assert.equal((await unknown.json()).token, undefined);
    const tries = [];
    for (let i = 0; i < 10; i++) tries.push((await fetch(`${base}/api/pair/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceId: 'dev_0123456789abcdef' }) })).status);
    assert.equal(tries.at(-1), 429, 'asking is limited per address');

    assert.match(setup, /Updates/);
    assert.match(setup, /Address reservation/, 'setup page explains keeping the address');
    const hello = await (await fetch(`${base}/api/hello`)).json();
    assert.equal(hello.app, 'family-dashboard');
    assert.match(hello.family || '', /^[0-9a-f]{16}$/, 'hello answers with a family tag, not the id');
    const page = await (await fetch(`${base}/`)).text();
    assert.match(page, /web\/app\.js/, 'the web page is served at /');
    assert.equal((await fetch(`${base}/web/app.js`)).status, 200);
    const touchPage = await (await fetch(`${base}/touch`)).text();
    assert.match(touchPage, /FD_TOUCH/, 'the touch page is at /touch');
    assert.equal((await fetch(`${base}/web/tv.js`)).status, 200);
    assert.match(setup, /href="[^"]*\/touch"/, 'the apps card links the touch page');
    const ics = await fetch(`${base}/api/event.ics?title=Soccer&who=Maya&date=2026-12-05&start=16:30&end=17:30&where=Lakeside%20Park`);
    assert.equal(ics.status, 200);
    const icsBody = await ics.text();
    assert.match(icsBody, /SUMMARY:Maya: Soccer/);
    assert.match(icsBody, /DTSTART:20261205T163000/);
    assert.equal((await fetch(`${base}/api/event.ics?date=2026-12-05`)).status, 400);
    const peek = await (await fetch(`${base}/api/dashboard?who=nobody&wx=grandma`)).json();
    assert.equal(peek.selectedWxLoc, 'grandma', 'web can look at another city');
    const after = await (await fetch(`${base}/api/dashboard`)).json();
    assert.notEqual(after.selectedWxLoc, 'grandma', 'looking from the web does not change the TV');
    // routines and person views (5.16)
    const dbFile = path.join(data, 'db.json');
    const put = (docs) => { const j = JSON.parse(fs.readFileSync(dbFile, 'utf8')); Object.assign(j, docs); fs.writeFileSync(dbFile, JSON.stringify(j)); };
    const seed = {
      'households/test-family': { name: 'Test', requireApproval: true },
      'households/test-family/users/kid1': { name: 'Maya', role: 'CHILD' },
      'households/test-family/users/mom': { name: 'Dana', role: 'PARENT' },
      'households/test-family/chores/brush': { title: 'Brush teeth', repeat: 'DAILY', assignedTo: 'kid1', timeOfDay: '07:00', amount: 0, status: 'AVAILABLE' },
      'households/test-family/chores/dishes': { title: 'Dishes', repeat: 'DAILY', assignedTo: 'kid1', timeOfDay: '19:00', amount: 5, rewardType: 'POINTS', status: 'AVAILABLE' }
    };
    put(seed);
    let kidDash;
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 300));
      kidDash = await (await fetch(`${base}/api/dashboard?who=maya&tv=testtv01&tvKind=roku`)).json();
      if (kidDash.routines?.length) break;
      // the server may have saved over our edit just then: put it back
      if (i % 5 === 4) put(seed);
    }
    assert.equal(kidDash.routines.length, 1, 'Maya has a routine');
    assert.ok(kidDash.layout.cards.includes('routine'), 'a kid gets the Kids view');
    assert.equal(kidDash.layout.person.memberId, 'maya');
    const momDash = await (await fetch(`${base}/api/dashboard?who=dana&tv=testtv01&tvKind=roku`)).json();
    assert.ok(!momDash.layout.cards.includes('chores') && momDash.layout.cards.includes('todos'), 'a grown-up gets to-dos, not chores');
    assert.equal(momDash.routines.length, 0);
    // 5.17: everyone in household.json can be picked, a parent with a work calendar too
    const sam = momDash.people.find(p => p.memberId === 'sam');
    assert.ok(sam && sam.kid === false, 'Sam (work calendar) is pickable as a grown-up');
    assert.ok(!momDash.layout.tv.cards.includes('meals'), 'meals stay in the schedule, not a card');
    const post = (u, body) => fetch(`${base}${u}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
    const done = await post('/api/chores/brush/done', { memberId: 'maya' });
    assert.equal(done.state, 'done', 'a step worth nothing is done right away');
    assert.equal(done.streak, 1);
    assert.equal((await post('/api/chores/dishes/done', { memberId: 'maya' })).state, 'waiting', 'a paid chore waits for a parent');
    let saved = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    assert.ok(!Object.entries(saved).some(([k, v]) => k.includes('/ledger/') && v.choreId === 'brush'), 'nothing earned, nothing in the ledger');
    assert.ok((await post('/api/chores/brush/undo', { memberId: 'maya' })).ok, 'a mistaken tap can be undone');
    saved = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    assert.equal(saved['households/test-family/chores/brush'].lastCompletedAt, null);
    let off;
    for (let i = 0; i < 30; i++) {
      if (i % 5 === 0) put({ 'households/test-family': { name: 'Test', requireApproval: true, choresEnabled: false } });
      await new Promise(r => setTimeout(r, 300));
      off = await (await fetch(`${base}/api/dashboard?tv=testtv01&tvKind=roku`)).json();
      if (off.choresEnabled === false) break;
    }
    assert.equal(off.choresEnabled, false, 'chores can be turned off');
    assert.ok(!off.layout.cards.includes('chores') && off.chores.length === 0);
    assert.match(await (await fetch(`${base}/setup`)).text(), /Turn chores on/);
    const map = await fetch(`${base}/api/map/full`);
    assert.equal(map.status, 200);
    const mapJson = await map.json();
    assert.ok(mapJson.tiles.length > 0 && mapJson.pins.some(p => p.kind === 'home'), 'map has tiles and a home pin');
  } finally {
    child.kill();
    fs.rmSync(data, { recursive: true, force: true });
  }
});

await test('routines: daily chores grouped by time, with streaks', async () => {
  const { routinePart, nextStreak, liveStreak, buildRoutines, needsApproval } = await import('../routines.js');
  assert.equal(routinePart('07:15'), 'morning');
  assert.equal(routinePart('12:30'), 'today');
  assert.equal(routinePart('19:00'), 'evening');
  assert.equal(routinePart(null), 'today');
  const isoOf = (d) => d.toISOString().slice(0, 10);
  const at = (iso) => Date.parse(`${iso}T15:00:00Z`);
  // Tue Dec 1 2026; done Monday -> the run goes on
  assert.equal(nextStreak({ repeat: 'DAILY', streak: 4, lastCompletedAt: at('2026-11-30') }, '2026-12-01', isoOf), 5);
  assert.equal(nextStreak({ repeat: 'DAILY', streak: 4, lastCompletedAt: at('2026-11-28') }, '2026-12-01', isoOf), 1);
  // school days only: Friday to Monday keeps the run
  assert.equal(nextStreak({ repeat: 'DAILY', days: [1, 2, 3, 4, 5], streak: 3, lastCompletedAt: at('2026-11-27') }, '2026-11-30', isoOf), 4);
  assert.equal(liveStreak({ repeat: 'DAILY', streak: 3, lastCompletedAt: at('2026-11-25') }, '2026-12-01', isoOf), 0);
  assert.equal(needsApproval({ amount: 0 }, true), false, 'a step worth nothing needs no OK');
  assert.equal(needsApproval({ amount: 5 }, true), true);
  const chores = [
    { id: 'a', title: 'Brush teeth', repeat: 'DAILY', assignedTo: 'u1', timeOfDay: '07:00', streak: 2, lastCompletedAt: at('2026-12-01') },
    { id: 'b', title: 'Make bed', repeat: 'DAILY', assignedTo: 'u1', timeOfDay: '07:10', streak: 5, lastCompletedAt: at('2026-11-30') },
    { id: 'c', title: 'Read', repeat: 'DAILY', assignedTo: 'u1', timeOfDay: '07:20', optional: true },
    { id: 'd', title: 'Pajamas', repeat: 'DAILY', assignedTo: 'u1', timeOfDay: '19:30' },
    { id: 'e', title: 'Trash', repeat: 'WEEKLY', assignedTo: 'u1', timeOfDay: '18:00' },
    { id: 'f', title: 'Weekend only', repeat: 'DAILY', assignedTo: 'u1', days: [0, 6], timeOfDay: '08:00' }
  ];
  const r = buildRoutines({ chores, kids: [{ userId: 'u1', memberId: 'maya', name: 'Maya' }], now: new Date(at('2026-12-01')), isoOf, nowMinutes: 8 * 60 });
  assert.equal(r.length, 1);
  const morning = r[0].parts.find(p => p.id === 'morning');
  assert.deepEqual(morning.items.map(i => i.id), ['a', 'b', 'c'], 'weekly and off-day chores stay out');
  assert.equal(morning.total, 2, 'optional steps do not count');
  assert.equal(morning.done, 1);
  assert.equal(morning.streak, 2);
  assert.equal(r[0].current, 'morning');
});

await test('flights: found on the calendar, tracked within budget, with leave-by times and alerts', async () => {
  const { createFlights, findFlight, pickAeroFlight, readAero, phaseOf, isClientEvent } = await import('../flights.js');
  assert.equal(findFlight('Flight to Orlando (DL 1234)').code, 'DL 1234');
  assert.equal(findFlight('Southwest flight 88').code, 'WN 88');
  assert.equal(findFlight('Room 12 PTA meeting'), null);
  assert.equal(findFlight('OH 5 staff meeting'), null);
  assert.equal(findFlight('Pick up Grandma B6 815').code, 'B6 815');
  assert.ok(isClientEvent({ title: 'X', sourceType: 'work' }, { workIsClients: true }));
  assert.ok(!isClientEvent({ title: 'X', sourceType: 'work' }, { workIsClients: false }));
  assert.ok(isClientEvent({ title: 'Client: Rivera AA 1450', sourceType: 'family' }, { workIsClients: false }));

  const H = 3600e3;
  let t = Date.parse('2026-12-04T12:00:00Z');
  const iso = (msv) => new Date(msv).toISOString().replace('.000', '');
  // FlightAware lists yesterday's and today's DAL1234: the one near the calendar time wins
  const list = [{ scheduled_out: iso(t - 22 * H) }, { scheduled_out: iso(t + 3 * H) }];
  assert.equal(pickAeroFlight(list, t + 3 * H + 5 * 60e3), list[1]);
  assert.equal(pickAeroFlight([{ scheduled_out: iso(t + 60 * H) }], t), null);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-flights-'));
  fs.writeFileSync(path.join(dir, 'flights.json'), JSON.stringify({ enabled: true, aeroKey: 'k', bufferMin: 120, monthlyDollars: 0.05 }));
  const dep = t + 3 * H;
  const events = [
    { title: 'Flight to Orlando (DL 1234)', startMs: dep, endMs: dep + 2 * H, sourceType: 'family', location: 'ATL' },
    { title: 'Pick up Grandma B6 815', startMs: t + 5 * H, endMs: t + 5 * H, sourceType: 'family' },
    { title: 'Rivera family AA 1450', startMs: t + 4 * H, endMs: t + 6 * H, sourceType: 'work' },
    { title: 'Dentist', startMs: t + H, sourceType: 'family' }
  ];
  let aero = {
    DAL1234: { ident_icao: 'DAL1234', status: 'Scheduled', origin: { code_iata: 'ATL', timezone: 'America/New_York', city: 'Atlanta' }, destination: { code_iata: 'MCO', timezone: 'America/New_York', city: 'Orlando' },
      scheduled_out: iso(dep), estimated_out: iso(dep), scheduled_in: iso(dep + 1.5 * H), gate_origin: 'A12', terminal_origin: 'S', departure_delay: 0 },
    JBU815: { ident_icao: 'JBU815', status: 'En Route', origin: { code_iata: 'BOS' }, destination: { code_iata: 'MCO' }, scheduled_out: iso(t + 2 * H), actual_out: iso(t + 2 * H), actual_off: iso(t + 2.2 * H),
      scheduled_in: iso(t + 5 * H), estimated_in: iso(t + 5 * H), progress_percent: 40, gate_destination: '11' },
    AAL1450: { ident_icao: 'AAL1450', status: 'Scheduled', origin: { code_iata: 'PHL' }, destination: { code_iata: 'MCO' }, scheduled_out: iso(t + 4 * H), scheduled_in: iso(t + 6 * H) }
  };
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push(url);
    const m = /flights\/([A-Z0-9]+)/.exec(url);
    if (m) {
      assert.equal(opts.headers['x-apikey'], 'k');
      return { ok: true, status: 200, json: async () => ({ flights: aero[m[1]] ? [aero[m[1]]] : [] }) };
    }
    if (url.includes('/states/all')) return { ok: true, status: 200, json: async () => ({ states: [['abc123', 'JBU815  ', 'US', 0, 0, -78.5, 34.1, 10000, false, 230, 200]] }) };
    throw new Error('unexpected ' + url);
  };
  const fl = createFlights({
    file: path.join(dir, 'flights.json'), usageFile: path.join(dir, 'usage.json'), airportsFile: path.join(root, 'data', 'airports.json'),
    log: () => {}, now: () => t, fetchImpl, events: () => events,
    memberOf: (ev) => (/Orlando/.test(ev.title) ? ['leo'] : []), memberName: (id) => ({ leo: 'Leo' }[id] || id),
    home: () => ({ lat: 33.75, lon: -84.39 }), // near Atlanta
    driveTo: async () => ({ mins: 30, miles: '18.0', label: '30 mins (18.0 mi)' }),
    timeIn: (msv) => new Date(msv).toISOString().slice(11, 16)
  });
  try {
    await fl._tick();
    const all = fl.summary();
    assert.equal(all.length, 3, 'three flights, the dentist is not one');
    const leo = all.find(f => f.code === 'DL 1234'), gma = all.find(f => f.code === 'B6 815'), cli = all.find(f => f.code === 'AA 1450');
    assert.equal(gma.phase, 'air'); assert.equal(all[0].code, 'B6 815', 'the plane in the air comes first');
    assert.ok(gma.position && gma.position.lat > 34 && !gma.position.estimate, 'OpenSky placed it');
    assert.equal(cli.kind, 'client'); assert.equal(cli.leaveBy, null);
    assert.equal(leo.kind, 'family'); assert.equal(leo.who, 'Leo');
    // leave for ATL: departure - 2 h buffer - 30 min drive
    assert.equal(leo.leaveBy.ms, dep - 2 * H - 30 * 60e3);
    const trip = fl.tripFor('leo');
    assert.equal(trip.leaveByMs, dep - 2.5 * H); assert.ok(trip.eventTitle.includes('DL 1234'));
    // Grandma lands at MCO, far from home: no pickup drive planned
    assert.equal(gma.leaveBy, null);
    // the map: two airports, the plane, a route
    const mp = fl.mapFor(gma.id);
    assert.equal(mp.points.filter(p => p.kind === 'airport').length, 2);
    assert.ok(mp.points.find(p => p.kind === 'plane')); assert.equal(mp.path.length, 41);
    // delays and gate changes become alerts
    aero.DAL1234 = { ...aero.DAL1234, estimated_out: iso(dep + 40 * 60e3), departure_delay: 2400, gate_origin: 'B3' };
    t += 31 * 60e3;
    await fl._tick();
    const al = fl.alerts();
    assert.ok(al.some(a => /delayed 40 min/.test(a.title)), JSON.stringify(al));
    assert.ok(al.some(a => /Gate change/.test(a.title) && /B3/.test(a.detail)));
    assert.equal(fl.get(leo.id).status, 'Delayed 40 min');
    // the budget: $0.05 is 10 checks, then it stops asking
    for (let i = 0; i < 12; i++) { t += 31 * 60e3; await fl._tick(); }
    const checks = calls.filter(u => u.includes('/flights/')).length;
    assert.ok(checks <= 10, `stayed within budget (${checks} checks)`);
    assert.ok(/limit/.test(fl.status().problem || ''), 'says the limit is used up');
  } finally { fl.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

await test('pairing: iPhones and iPads get the iOS app\'s Firebase details', async () => {
  const { parseGoogleServiceInfo } = await import('../pairing.js');
  const plist = `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
    <key>API_KEY</key>
    <string>AIzaIOS</string>
    <key>GCM_SENDER_ID</key><string>123</string>
    <key>BUNDLE_ID</key><string>io.loux.familydashboard</string>
    <key>PROJECT_ID</key><string>fam-test</string>
    <key>STORAGE_BUCKET</key><string>fam-test.appspot.com</string>
    <key>GOOGLE_APP_ID</key><string>1:123:ios:abc</string></dict></plist>`;
  const cfg = parseGoogleServiceInfo(plist);
  assert.equal(cfg.apiKey, 'AIzaIOS');
  assert.equal(cfg.applicationId, '1:123:ios:abc');
  assert.equal(cfg.projectId, 'fam-test');
  assert.throws(() => parseGoogleServiceInfo(plist.replace(':ios:', ':android:')), /iOS/, 'an Android id is refused, since it crashes the iOS app');
});

await test('music: Spotify and AirPlay reach the TVs as one MP3 stream', async () => {
  const { createMusic, airplayMetaParser, spotifyStatus, cleanName, PcmSource } = await import('../music.js');
  // the pieces first
  const items = [];
  const feed = airplayMetaParser((i) => items.push(i));
  const hex = (w) => Buffer.from(w, 'latin1').toString('hex');
  feed(`<item><type>${hex('core')}</type><code>${hex('minm')}</code><length>5</length>\n<data encoding="base64">\nSGVs`);
  feed(`bG8=</data></item>\n<item><type>${hex('ssnc')}</type><code>${hex('pbeg')}</code><length>0</length></item>`);
  assert.equal(items.length, 2);
  assert.equal(items[0].code, 'minm'); assert.equal(items[0].data.toString(), 'Hello');
  assert.equal(items[1].type, 'ssnc'); assert.equal(items[1].data, null);
  assert.deepEqual(spotifyStatus({ paused: false, track: { name: 'X', artist_names: ['A', 'B'], album_cover_url: 'http://insecure' } }), { playing: true, title: 'X', artist: 'A, B', album: '', art: '' });
  assert.equal(spotifyStatus({}).playing, false);
  assert.equal(cleanName('  Kitchen <script> "TV"  '), 'Kitchen script TV');
  // a source holds only whole samples, and asks its program to wait when full
  const s = new PcmSource('x');
  let paused = 0;
  s.stream = { pause: () => paused++, resume: () => {} };
  s.push(Buffer.alloc(7)); assert.equal(s.bytes, 4);
  s.push(Buffer.alloc(44100 * 4 * 2)); assert.equal(paused, 1);
  // ...and a full, waiting source still counts as playing, so it keeps being drained and resumes
  let t = 1000, resumed = 0;
  const w = new PcmSource('w', () => t);
  w.stream = { pause: () => {}, resume: () => resumed++ };
  w.push(Buffer.alloc(44100 * 4 * 2));
  t += 10000;
  assert.equal(w.playing(), true, 'a source waiting on a full buffer is still playing');
  while (w.bytes > 44100 * 4 * 0.5) w.take(4410 * 4);
  assert.equal(resumed, 1, 'it resumes once drained');
  assert.equal(w.playing(), false, 'and only counts as stopped once it really goes quiet');

  // the real thing, with stand-ins for the two programs
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-music-'));
  const fakes = path.join(root, 'test', 'fakes');
  const logs = [];
  const music = createMusic({
    file: path.join(data, 'music.json'), dataDir: data, log: (m) => logs.push(m),
    find: (program) => path.join(fakes, program), apiPort: 3680 + Math.floor(Math.random() * 200)
  });
  const express = (await import('express')).default;
  const app = express();
  app.get('/stream', (req, res) => music.stream(req, res));
  app.get('/art', (req, res) => music.art(req, res));
  const srv = app.listen(0);
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.equal(music.summary(), null, 'off until turned on');
    music.apply({ enabled: true, name: 'Test Speaker' });
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'music.json'), 'utf8')).name, 'Test Speaker');
    await new Promise(r => setTimeout(r, 4000));
    const st = music.status();
    assert.ok(st.sources.spotify.running && st.sources.airplay.running, `both running: ${JSON.stringify(st)} ${logs.join(' | ')}`);
    const sum = music.summary();
    assert.equal(sum.playing, true);
    assert.ok(['spotify', 'airplay'].includes(sum.source));
    // a TV listens for two seconds: real MP3 frames, about the right amount
    const ctl = new AbortController();
    const r = await fetch(`${base}/stream`, { signal: ctl.signal });
    assert.equal(r.headers.get('content-type'), 'audio/mpeg');
    const reader = r.body.getReader();
    let got = 0, first = null;
    const until = Date.now() + 2000;
    while (Date.now() < until) { const { value } = await reader.read(); if (!value) break; if (!first) first = value; got += value.length; }
    ctl.abort();
    assert.ok(first[0] === 0xff && (first[1] & 0xe0) === 0xe0, 'starts on an MP3 frame');
    assert.ok(got > 160000 / 8 * 1.5 && got < 160000 / 8 * 5, `about 2 s of 160 kbps MP3 (got ${got} bytes)`);
    // AirPlay's song details and cover came through its pipe
    assert.equal(music._meta.airplay.title, 'AirPlay Song');
    assert.equal(music._meta.airplay.artist, 'AirPlay Artist');
    assert.equal((await fetch(`${base}/art`)).status, 200);
    // Spotify's details and the remote's buttons
    await new Promise(r => setTimeout(r, 2200));
    assert.equal(music._meta.spotify.title, 'Song 1');
    assert.equal(music._meta.spotify.artist, 'Band A, Band B');
    music._sources.airplay.lastDataAt = 0; // pretend the iPhone stopped, so Spotify is the one playing
    const killAir = music.status();
    assert.ok(killAir);
    // turning AirPlay off leaves Spotify playing
    const spotifyBefore = music._procs.spotify.child.pid;
    music.apply({ airplay: false });
    await new Promise(r => setTimeout(r, 5000));
    assert.equal(music.status().sources.airplay.running, false);
    // the restarted Spotify is the only one, and the server tracks it
    const live = (await import('child_process')).execSync('ps -eo pid,args').toString().split('\n').filter(l => l.includes('fakes/go-librespot') && l.includes(data));
    assert.equal(live.length, 1, live.join('\n'));
    assert.notEqual(music._procs.spotify.child.pid, spotifyBefore);
    assert.equal(music.summary().source, 'spotify');
    await music.control('next');
    const calls = fs.readFileSync(path.join(data, 'music', 'spotify', 'calls.log'), 'utf8');
    assert.ok(calls.includes('POST /player/next'), 'skip reached Spotify');
    music.apply({ enabled: false });
    assert.equal(music.summary(), null);
  } finally {
    music.stop();
    srv.close();
    fs.rmSync(data, { recursive: true, force: true });
  }
});

await test('calendar: one changed meeting in a repeating series shows as changed', async () => {
  // a daily 3 PM Zoom meeting; in 2 days it moves to 5 PM in person, in 3 days it's canceled
  // in the example household's time zone (Central)
  const ny = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
  const day = (n) => ny.format(new Date(Date.now() + n * 86400000)).replace(/-/g, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0',
    'BEGIN:VEVENT', 'UID:series@test', `DTSTART;TZID=America/Chicago:${day(-3)}T150000`, `DTEND;TZID=America/Chicago:${day(-3)}T153000`, 'RRULE:FREQ=DAILY;COUNT=20', 'SUMMARY:Board meeting', 'LOCATION:https://zoom.us/j/1', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:series@test', `RECURRENCE-ID;TZID=America/Chicago:${day(2)}T150000`, `DTSTART;TZID=America/Chicago:${day(2)}T170000`, `DTEND;TZID=America/Chicago:${day(2)}T173000`, 'SUMMARY:Board meeting', 'LOCATION:City Hall', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:series@test', `RECURRENCE-ID;TZID=America/Chicago:${day(3)}T150000`, `DTSTART;TZID=America/Chicago:${day(3)}T150000`, `DTEND;TZID=America/Chicago:${day(3)}T153000`, 'STATUS:CANCELLED', 'SUMMARY:Board meeting', 'END:VEVENT',
    // a late-evening series: moving one meeting mustn't hide the one the evening before
    'BEGIN:VEVENT', 'UID:late@test', `DTSTART;TZID=America/Chicago:${day(-3)}T223000`, `DTEND;TZID=America/Chicago:${day(-3)}T230000`, 'RRULE:FREQ=DAILY;COUNT=20', 'SUMMARY:Late call', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:late@test', `RECURRENCE-ID;TZID=America/Chicago:${day(2)}T223000`, `DTSTART;TZID=America/Chicago:${day(2)}T233000`, `DTEND;TZID=America/Chicago:${day(2)}T235900`, 'SUMMARY:Late call', 'END:VEVENT',
    'END:VCALENDAR'].join('\r\n');
  const http = await import('http');
  const icsServer = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/calendar' }); r.end(ics); });
  await new Promise(r => icsServer.listen(0, '127.0.0.1', r));
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-cal-'));
  fs.copyFileSync(path.join(root, 'household.example.json'), path.join(data, 'household.json'));
  fs.writeFileSync(path.join(data, 'config.txt'), `CALENDAR_ICAL_URL=http://127.0.0.1:${icsServer.address().port}/cal.ics\n`);
  const port = 39000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [path.join(root, 'server.js')], {
    cwd: data,
    env: { ...process.env, PORT: String(port), FAKE_FIREBASE: path.join(root, 'test', 'fake-firebase.mjs'), FAKE_FIREBASE_DB: path.join(data, 'db.json'), FD_UPDATE_REPO: 'off' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    let evs = [];
    for (let i = 0; i < 60 && !evs.length; i++) {
      await new Promise(r => setTimeout(r, 500));
      const dash = await fetch(`http://127.0.0.1:${port}/api/dashboard`).then(r => r.json()).catch(() => null);
      evs = (dash?.calendar || []).filter(e => e.title === 'Board meeting');
    }
    const on = (n) => evs.filter(e => e.isoDate.replace(/-/g, '') === day(n));
    assert.equal(on(1).length, 1); assert.match(on(1)[0].location, /zoom/, 'other days keep the series');
    assert.equal(on(2).length, 1, 'the changed day shows once');
    assert.equal(on(2)[0].location, 'City Hall', 'with its new place');
    assert.equal(on(2)[0].timeLabel, '5:00 PM', 'at its new time');
    assert.equal(on(3).length, 0, 'a canceled day is gone');
    const late = (dash) => (dash?.calendar || []).filter(e => e.title === 'Late call' && e.isoDate.replace(/-/g, '') === day(1));
    assert.equal(late(await fetch(`http://127.0.0.1:${port}/api/dashboard`).then(r => r.json())).length, 1, 'the evening before a moved late meeting keeps its meeting');
  } finally {
    child.kill();
    icsServer.close();
    fs.rmSync(data, { recursive: true, force: true });
  }
});

await test('trips: from the stop before, a place name before the street, no made-up drive', async () => {
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (x) => x.getUTCFullYear() + pad(x.getUTCMonth() + 1) + pad(x.getUTCDate()) + 'T' + pad(x.getUTCHours()) + pad(x.getUTCMinutes()) + '00Z';
  const at = (m) => new Date(Date.now() + m * 60000);
  const ev = (id, a, b, t, l) => ['BEGIN:VEVENT', 'UID:' + id, 'DTSTART:' + fmt(at(a)), 'DTEND:' + fmt(at(b)), 'SUMMARY:' + t, 'LOCATION:' + l, 'END:VEVENT'].join('\r\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0',
    ev('s', -60, -20, 'Maya soccer game', 'Field One, 10 First St, Springfield, IL'),
    ev('p', 10, 90, 'Maya birthday party', 'Jump Place, 20 Second St, Springfield, IL'),
    ev('x', 30, 90, 'Leo playdate', 'Somewhere the map cannot find'),
    'END:VCALENDAR'].join('\r\n');
  const http = await import('http');
  const icsServer = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/calendar' }); r.end(ics); });
  await new Promise(r => icsServer.listen(0, '127.0.0.1', r));
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-trip-'));
  fs.copyFileSync(path.join(root, 'household.example.json'), path.join(data, 'household.json'));
  fs.writeFileSync(path.join(data, 'config.txt'), `CALENDAR_ICAL_URL=http://127.0.0.1:${icsServer.address().port}/cal.ics\n`);
  fs.writeFileSync(path.join(data, 'geo.json'), JSON.stringify({
    'Field One, 10 First St, Springfield, IL': { lat: 39.80, lon: -89.64 },
    '20 Second St, Springfield, IL': { lat: 39.81, lon: -89.62 }
  }));
  const port = 39000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [path.join(root, 'server.js')], {
    cwd: data,
    env: { ...process.env, PORT: String(port), FD_FAKE_GEOCODE: path.join(data, 'geo.json'), FAKE_FIREBASE: path.join(root, 'test', 'fake-firebase.mjs'), FAKE_FIREBASE_DB: path.join(data, 'db.json'), FD_UPDATE_REPO: 'off' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    let ms = [];
    for (let i = 0; i < 80; i++) {
      await new Promise(r => setTimeout(r, 500));
      const dash = await fetch(`http://127.0.0.1:${port}/api/dashboard`).then(r => r.json()).catch(() => null);
      ms = dash?.transport?.members || [];
      if (ms.some(m => m.nextEventTrip) && ms.filter(m => m.nextEventTrip).length >= 2) break;
    }
    const maya = ms.find(m => m.id === 'maya')?.nextEventTrip;
    const leo = ms.find(m => m.id === 'leo')?.nextEventTrip;
    assert.equal(maya?.eventTitle, 'Maya birthday party');
    assert.equal(maya.from, 'Maya soccer game', 'the drive starts at the stop before it');
    assert.ok(maya.leaveByMs, 'a leave-by time');
    assert.equal(leo?.leaveBy, '', 'no leave-by time for a place the map cannot find');
    assert.ok(leo.noRoute);
  } finally {
    child.kill();
    icsServer.close();
    fs.rmSync(data, { recursive: true, force: true });
  }
});

await test("app schedule: no two events share a day, start time and title (apps before 2.12 crash)", async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-agenda-'));
  fs.copyFileSync(path.join(root, 'household.example.json'), path.join(data, 'household.json'));
  fs.writeFileSync(path.join(data, 'db.json'), JSON.stringify({
    'households/test-family': { name: 'Test', requireApproval: true },
    'households/test-family/users/kid1': { name: 'Maya', role: 'CHILD' },
    'households/test-family/users/kid2': { name: 'Leo', role: 'CHILD' },
    'households/test-family/chores/b1': { title: 'Brush teeth', repeat: 'DAILY', assignedTo: 'kid1', timeOfDay: '07:00', amount: 0, status: 'AVAILABLE' },
    'households/test-family/chores/b2': { title: 'Brush teeth', repeat: 'DAILY', assignedTo: 'kid2', timeOfDay: '07:00', amount: 0, status: 'AVAILABLE' }
  }));
  const port = 39000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [path.join(root, 'server.js')], {
    cwd: data,
    env: { ...process.env, PORT: String(port), HOUSEHOLD_ID: 'test-family', FD_AGENDA_DELAY_MS: '4000', FAKE_FIREBASE: path.join(root, 'test', 'fake-firebase.mjs'), FAKE_FIREBASE_DB: path.join(data, 'db.json'), FD_UPDATE_REPO: 'off' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    let agenda = null;
    for (let i = 0; i < 40 && !agenda; i++) {
      await new Promise(r => setTimeout(r, 500));
      try { agenda = JSON.parse(fs.readFileSync(path.join(data, 'db.json'), 'utf8'))['households/test-family/config/agenda'] || null; } catch (e) { /* being written */ }
    }
    assert.ok(agenda, 'the server shared the schedule');
    const brush = agenda.days.flatMap(d => d.events.filter(e => e.title.startsWith('Brush teeth')).map(e => ({ ...e, iso: d.iso })));
    assert.ok(brush.length >= 2, 'both kids\' steps are there');
    for (const d of agenda.days) {
      const keys = d.events.map(e => `${d.iso}|${e.startMs}|${e.title}`);
      assert.equal(new Set(keys).size, keys.length, `no repeated key on ${d.iso}: ${keys.join(', ')}`);
    }
  } finally {
    child.kill();
    fs.rmSync(data, { recursive: true, force: true });
  }
});

await test('automations: the morning wake and time to leave turn Rokus on and open the dashboard', async () => {
  const { createAutomations, findDashboardApp, rokuHost } = await import('../automations.js');
  const os = await import('node:os'); const fsx = await import('node:fs'); const px = await import('node:path');
  assert.equal(rokuHost('::ffff:192.168.1.20'), '192.168.1.20');
  assert.equal(rokuHost('::1'), '');
  assert.equal(findDashboardApp('<apps><app id="12" type="appl">Netflix</app><app id="dev" type="appl" version="4.6.4">Family Dashboard for TV</app></apps>'), 'dev');
  const tvs = [
    { id: 'tv-kitchen', name: 'Kitchen', kind: 'roku', ip: '::ffff:192.168.1.20' },
    { id: 'tv-den', name: 'Den', kind: 'roku', ip: '::ffff:192.168.1.21' },
    { id: 'tv-page', name: 'Browser', kind: 'tv-page', ip: '192.168.1.22' }
  ];
  const calls = [];
  const fetchImpl = async (url, opt) => {
    calls.push(`${opt.method} ${url}`);
    const body = url.endsWith('/query/device-info') ? (url.includes('.20:') ? '<device-info><is-tv>true</is-tv><power-mode>DisplayOff</power-mode></device-info>' : '<device-info><is-tv>false</is-tv></device-info>')
      : url.endsWith('/query/apps') ? '<apps><app id="893513">Family Dashboard for TV</app></apps>'
      : url.endsWith('/query/active-app') ? '<active-app><app>Roku</app></active-app>' : '';
    return { ok: true, status: 200, text: async () => body };
  };
  let clock = Date.parse('2026-12-21T11:29:00Z'); // Monday 6:29 AM in New York
  let trips = [];
  const file = px.join(fsx.mkdtempSync(px.join(os.tmpdir(), 'fd-auto-')), 'automations.json');
  const a = createAutomations({ file, displays: { list: () => tvs }, trips: () => trips, now: () => clock, fetchImpl, wait: async () => {}, log: () => {} });
  a.set('morning', { enabled: true, time: '06:30', days: ['mon', 'tue'], tvs: ['tv-kitchen', 'tv-page'] });
  await a.tick();
  assert.equal(calls.length, 0, 'nothing before 6:30');
  clock += 60000; await a.tick();
  assert.deepEqual(calls, [
    'GET http://192.168.1.20:8060/query/device-info',
    'POST http://192.168.1.20:8060/keypress/PowerOn',
    'GET http://192.168.1.20:8060/query/active-app',
    'GET http://192.168.1.20:8060/query/apps',
    'POST http://192.168.1.20:8060/launch/893513'
  ], 'the Roku TV turns on and opens the dashboard; the browser TV is left alone');
  assert.equal(a.state.results['tv-kitchen'].ok, true);
  calls.length = 0; clock += 60000; await a.tick();
  assert.equal(calls.length, 0, 'once a day');
  // Saturday isn't picked
  clock = Date.parse('2026-12-26T11:30:00Z'); await a.tick();
  assert.equal(calls.length, 0, 'not on a day that is not picked');
  // off: nothing
  a.set('morning', { enabled: false, time: '06:30', days: ['mon'], tvs: ['tv-kitchen'] });
  clock = Date.parse('2026-12-28T11:30:00Z'); await a.tick();
  assert.equal(calls.length, 0, 'turned off');
  // time to leave: a Roku stick gets Home instead of PowerOn
  a.set('leave', { enabled: true, tvs: ['tv-den'] });
  trips = [{ id: 'leave-maya-1', leaveByMs: clock + 10 * 60000, who: 'Maya' }];
  await a.tick();
  assert.equal(calls.length, 0, 'not before the leave-by time');
  clock += 10 * 60000; await a.tick();
  assert.deepEqual(calls.slice(0, 2), ['GET http://192.168.1.21:8060/query/device-info', 'POST http://192.168.1.21:8060/keypress/Home']);
  assert.ok(calls.includes('POST http://192.168.1.21:8060/launch/893513'));
  calls.length = 0; clock += 60000; await a.tick();
  assert.equal(calls.length, 0, 'once per trip');
  // the morning volume and the radio
  let radioStarts = 0;
  const v = createAutomations({ file: file + '.v', displays: { list: () => tvs }, now: () => clock, fetchImpl, wait: async () => {}, log: () => {}, startRadio: () => { radioStarts++; } });
  v.set('morning', { enabled: true, time: '06:30', days: ['mon'], tvs: ['tv-kitchen'], radio: true, volumes: { 'tv-kitchen': '12', 'tv-den': '50' } });
  assert.deepEqual(v.state.morning.volumes, { 'tv-kitchen': 12 }, 'only the picked TVs keep a volume');
  calls.length = 0;
  const out = await v.wake(['tv-kitchen'], 'test', { volumes: v.state.morning.volumes, radio: true });
  assert.equal(radioStarts, 1);
  assert.equal(calls.filter(c => c.endsWith('/keypress/VolumeDown')).length, 100);
  assert.equal(calls.filter(c => c.endsWith('/keypress/VolumeUp')).length, 12);
  assert.match(out[0].text, /volume 12/);
  // settings survive a restart
  const b = createAutomations({ file, displays: { list: () => tvs }, now: () => clock, fetchImpl, log: () => {} });
  assert.deepEqual(b.state.leave.tvs, ['tv-den']);
  assert.equal(b.state.morning.enabled, false);
});

await test('radio: an MP3 station with song titles plays to the TVs, and stops when asked', async () => {
  const http = await import('node:http'); const os = await import('node:os'); const fsx = await import('node:fs'); const px = await import('node:path');
  const { createMusic, icySplitter, splitStreamTitle, toPcm } = await import('../music.js');
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  // the splitter takes title blocks out of the audio
  const audio = [], titles = [];
  const split = icySplitter(4, (b) => audio.push(...b), (t) => titles.push(t));
  const meta = Buffer.from("StreamTitle='Khruangbin - Maria También';"); const blk = Buffer.alloc(Math.ceil(meta.length / 16) * 16); meta.copy(blk);
  split(Buffer.concat([Buffer.from([1, 2, 3, 4]), Buffer.from([blk.length / 16]), blk, Buffer.from([5, 6]), Buffer.from([7, 8, 0]), Buffer.from([9])]));
  assert.deepEqual(audio, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(splitStreamTitle(titles[0]), { artist: 'Khruangbin', title: 'Maria También' });
  const rs = toPcm([new Float32Array(480), new Float32Array(480)], 480, 48000).length / 4;
  assert.ok(rs >= 438 && rs <= 442, `48 kHz becomes 44.1 kHz (${rs} samples from 480)`);
  // a pretend station: 3 seconds of MP3, sent with a title every 8000 bytes
  const enc = new Mp3Encoder(2, 44100, 128), L = new Int16Array(1152).fill(3000), parts = [];
  for (let i = 0; i < 115; i++) parts.push(Buffer.from(enc.encodeBuffer(L, L)));
  const mp3 = Buffer.concat(parts);
  const withMeta = []; for (let i = 0; i < mp3.length; i += 8000) { withMeta.push(mp3.subarray(i, i + 8000)); if (i + 8000 <= mp3.length) withMeta.push(Buffer.from([blk.length / 16]), blk); }
  const station = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'audio/mpeg', 'icy-metaint': '8000' }); res.write(Buffer.concat(withMeta)); });
  await new Promise(r => station.listen(0, '127.0.0.1', r));
  const dir = fsx.mkdtempSync(px.join(os.tmpdir(), 'fd-radio-'));
  fsx.writeFileSync(px.join(dir, 'music.json'), JSON.stringify({ enabled: true, airplay: false, spotify: false, radioName: 'KEXP', radioUrl: `http://127.0.0.1:${station.address().port}/kexp128.mp3` }));
  const m = createMusic({ file: px.join(dir, 'music.json'), dataDir: dir, log: () => {}, platform: 'linux', find: () => null });
  assert.throws(() => createMusic({ file: px.join(dir, 'none.json'), dataDir: dir, log: () => {}, platform: 'linux' }).radioOn(), /Turn music on/);
  m.radioOn({ minutes: 5 });
  for (let i = 0; i < 50 && m._sources.radio.bytes < 44100 * 4; i++) await new Promise(r => setTimeout(r, 50));
  assert.ok(m._sources.radio.bytes > 44100 * 4, `decoded audio arrived (${m._sources.radio.bytes} bytes)`);
  const now = m.summary();
  assert.equal(now.source, 'radio'); assert.equal(now.sourceName, 'KEXP'); assert.equal(now.playing, true);
  assert.equal(now.artist, 'Khruangbin');
  assert.equal(m.status().radio.on, true);
  m.radioOff();
  assert.equal(m.status().radio.on, false);
  assert.equal(m._sources.radio.bytes, 0);
  station.close();
});

await test('moon: phases and the next full and new moon match the almanac', async () => {
  const { moonInfo } = await import('../moon.js');
  const iso = (d) => d.toISOString();
  // full moon 2025-01-13 22:27 UTC, new moon 2025-01-29 12:36 UTC, full moon 2025-02-12 13:53 UTC
  const a = moonInfo(Date.parse('2025-01-10T00:00:00Z'), iso);
  assert.ok(Math.abs(a.nextFull.ms - Date.parse('2025-01-13T22:27:00Z')) < 3 * 3600000, a.nextFull.label);
  assert.equal(a.waxing, true);
  const b = moonInfo(Date.parse('2025-01-20T00:00:00Z'), iso);
  assert.ok(Math.abs(b.nextNew.ms - Date.parse('2025-01-29T12:36:00Z')) < 3 * 3600000, b.nextNew.label);
  assert.ok(Math.abs(b.nextFull.ms - Date.parse('2025-02-12T13:53:00Z')) < 3 * 3600000, b.nextFull.label);
  assert.equal(b.waxing, false);
  const full = moonInfo(Date.parse('2025-01-13T22:27:00Z'), iso);
  assert.equal(full.name, 'Full moon'); assert.ok(full.illumination >= 99);
  const nu = moonInfo(Date.parse('2025-01-29T12:36:00Z'), iso);
  assert.equal(nu.name, 'New moon'); assert.ok(nu.illumination <= 1);
});

if (failed) {
  console.log(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall passed');
process.exit(0);
