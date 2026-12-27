import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { protectLocalSetup } from '../request-security.js';
import { askAI } from '../ai.js';

function request(headers = {}, method = 'POST') {
  let status = 200, allowed = false;
  const responseHeaders = {};
  const req = { method, protocol: 'http', get: key => ({ host: '127.0.0.1:3000', ...headers })[key] };
  const res = { set: (key, value) => { responseHeaders[key] = value; }, status: n => { status = n; return res; }, json: () => res };
  protectLocalSetup(req, res, () => { allowed = true; });
  return { status, allowed, responseHeaders };
}

export async function checkSecurity() {
  assert.equal(request().allowed, true, 'native app without Origin still works');
  assert.equal(request({ origin: 'http://127.0.0.1:3000' }).allowed, true);
  assert.equal(request({ origin: 'https://foreign.example' }).status, 403);
  assert.equal(request({ origin: 'null' }).status, 403);
  assert.equal(request({ referer: 'https://foreign.example/page' }).status, 403);
  assert.equal(request({ 'sec-fetch-site': 'cross-site' }).status, 403);
  assert.equal(request({ 'sec-fetch-site': 'same-site' }).status, 403);
  assert.equal(request({ 'sec-fetch-site': 'cross-site' }, 'GET').status, 403);
  assert.equal(request({ 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }, 'GET').allowed, true);
  assert.equal(request().responseHeaders['Cache-Control'], 'no-store');
  assert.equal(request().responseHeaders['X-Frame-Options'], 'DENY');

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-launcher-security-'));
  const home = path.join(temp, 'home');
  const versions = path.join(home, 'versions');
  const valid = path.join(versions, '5.21.0');
  fs.mkdirSync(valid, { recursive: true });
  fs.mkdirSync(path.join(home, 'outside'));
  fs.writeFileSync(path.join(home, 'outside', 'server.js'), "console.log('UNSAFE_VERSION');");
  fs.writeFileSync(path.join(valid, 'server.js'), "console.log('SAFE_VERSION'); setInterval(() => {}, 1000);");
  fs.writeFileSync(path.join(home, 'current.json'), JSON.stringify({ version: '../outside' }));
  const child = spawn(process.execPath, [fileURLToPath(new URL('../launcher.js', import.meta.url))], {
    cwd: temp, env: { ...process.env, FD_HOME: home, FD_DATA: temp }, stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const output = await new Promise((resolve, reject) => {
      let s = '';
      const timer = setTimeout(() => reject(new Error('launcher did not pick a safe version')), 5000);
      child.stdout.on('data', d => {
        s += d;
        if (s.includes('SAFE_VERSION') || s.includes('UNSAFE_VERSION')) { clearTimeout(timer); resolve(s); }
      });
      child.on('error', e => { clearTimeout(timer); reject(e); });
      child.on('exit', () => { clearTimeout(timer); reject(new Error('launcher exited early')); });
    });
    assert.match(output, /\bSAFE_VERSION\b/);
    assert.doesNotMatch(output, /UNSAFE_VERSION/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'current.json'))).version, '5.21.0');
  } finally {
    child.kill();
    await new Promise(resolve => child.exitCode !== null ? resolve() : child.once('exit', resolve));
    fs.rmSync(temp, { recursive: true, force: true });
  }

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    assert.ok(options.signal instanceof AbortSignal, 'outbound AI request has a deadline');
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }));
  };
  try {
    assert.deepEqual(await askAI({ provider: 'gemini', model: 'fake-model', key: 'fake-key' }, 'system', 'prompt'), { ok: true });
  } finally { globalThis.fetch = originalFetch; }
}
