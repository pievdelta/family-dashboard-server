import { randomInt } from 'node:crypto';

const route = '/setup/allergycompass';
const escape = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const page = content => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Export to AllergyCompass</title>
<style>body{font:17px/1.55 system-ui;color:#143d49;background:#fffbf7;margin:5vh auto;padding:1rem;max-width:34rem}
label{display:block;padding:.55rem 0}button,input{font:inherit;padding:.5rem;max-width:90%}
button{background:#104657;color:white;border:0;border-radius:1rem;padding:.7rem 1rem;margin:.5rem 0}
strong{letter-spacing:.08em;font-size:1.6rem}a{color:#983352}</style>
<a href="/">← Family Dashboard</a><h1>Export to AllergyCompass</h1>
${content}<p>Review allergies after importing. Delete the downloaded file when finished.</p></html>`;

export function buildParty(users, ids) {
  const list = value => {
    if (value == null || value === '') return [];
    if (typeof value !== 'string') throw Error('Unexpected food list');
    return value.split(',').map(v => v.trim()).filter(Boolean);
  };
  if (!ids.length || ids.length > 60 || new Set(ids).size !== ids.length) throw Error('Invalid selection');
  const people = ids.map(id => {
    const matches = users.filter(u => u.id === id);
    if (matches.length !== 1 || !id || !matches[0].name) throw Error('Changed selection');
    const u = matches[0];
    return { id, name: u.name, role: String(u.role).toUpperCase() === 'PARENT' ? 'parent' : 'kid',
      allergies: list(u.allergies), favoriteFoods: list(u.safeFoods) };
  });
  const data = JSON.stringify({ source: 'io.loux.familydashboard', format: 1, exportedAt: Date.now(), people });
  if (Buffer.byteLength(data) > 262144) throw Error('Too large');
  return data;
}

// Only the server computer can select diners. The optional LAN handoff is
// single-use and carries only that selection. Never include a code in a URL.
export function setupAllergyExport(app, { homeOnly, form, users, port }) {
  let grant;
  const reset = () => {
    if (grant) clearTimeout(grant.timer);
    grant = undefined;
  };
  const local = req => ['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress)
    && ['127.0.0.1','localhost'].includes(req.hostname);
  const download = (res, data) => res.attachment('AllergyCompass-party.json').type('application/json').send(data);
  app.get(route, homeOnly, (req,res) => {
    if (!local(req)) return res.send(page(`
      <p>On the server computer, open <b>http://127.0.0.1:${port}${route}</b>, select diners and create a transfer code.</p>
      <p>Use only on trusted home Wi-Fi. HTTP transfers are unencrypted. For a private alternative, download on the server computer.</p>
      <form method="post"><label>One-time code <input name="code" inputmode="numeric" autocomplete="off" required pattern="[0-9]{12}"></label>
      <button>Download party file</button></form>`));
    const rows = users().filter(u => u.id && u.name);
    if (!rows.length) return res.send(page('<p>No profiles available. Check the Dashboard connection and try again.</p>'));
    res.send(page(`<p>Parents, select whose names, member IDs, roles, allergies and favorite foods to share.</p>
      <form method="post">${rows.map(u => `<label><input type="checkbox" name="id" value="${escape(u.id)}"> ${escape(u.name)}</label>`).join('')}
      <button name="action" value="download">Download on this computer</button>
      <p>On another device? Anyone with this code on your home network can download the selected party once within two minutes. HTTP transfers are unencrypted.</p>
      <button name="action" value="share">Create transfer code</button></form>`));
  });
  app.post(route, homeOnly, form, (req,res) => {
    if (req.get('origin') !== req.protocol + '://' + req.get('host') || !req.is('application/x-www-form-urlencoded'))
      return res.sendStatus(403);
    const { action, id, code } = req.body;
    if (typeof code === 'string') {
      if (!grant || grant.until <= Date.now() || code !== grant.code) {
        if (grant && --grant.attempts <= 0) reset();
        return res.status(403).send(page('<p>Invalid or expired code. Return to the export page and try again.</p>'));
      }
      const data = grant.data;
      reset();
      return download(res, data);
    }
    if (!local(req) || !['download','share'].includes(action)) return res.sendStatus(403);
    let data;
    try { data = buildParty(users(), [id].flat()); }
    catch { return res.status(400).send(page('<p>Check your selection and food lists. Select at least one diner.</p>')); }
    reset();
    if (action === 'download') return download(res, data);
    grant = { code: String(randomInt(1e12)).padStart(12,'0'), data, attempts: 5,
      until: Date.now() + 120000, timer: setTimeout(reset, 120000).unref() };
    res.send(page(`<p>Enter this code in Family Dashboard on the receiving device within two minutes.</p><strong>${grant.code}</strong><p>Close this page after use.</p>`));
  });
}
