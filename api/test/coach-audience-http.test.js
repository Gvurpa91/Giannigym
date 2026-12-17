// Who may use the Coach: only the admin by default, everyone when the owner opens it up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-coachaud-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const PORT = 4100 + Math.floor(Math.random() * 800);
const base = `http://127.0.0.1:${PORT}`;
const sign = p => p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
const cookieOf = uid => 'gymsid=' + sign(uid + ':' + (Date.now() + 864e5) + ':0');
let srv;

before(async () => {
  fs.writeFileSync(path.join(DATA, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(DATA, 'db.json'), JSON.stringify({ users: [{ id: 'boss', name: 'Boss' }, { id: 'u', name: 'U' }], creds: [], subs: [], invites: [] }));
  // Switched on and connected (the fixture provider needs no credential); no audience saved yet.
  fs.writeFileSync(path.join(DATA, 'coach.json'), JSON.stringify({ enabled: true, provider: 'fixture' }));
  srv = spawn(process.execPath, ['server.js'], { cwd: API, env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ADMIN_UIDS: 'boss' }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, ko) => { srv.stdout.on('data', d => { if (/on :/.test(d)) ok(); }); setTimeout(() => ko(new Error('server did not start')), 8000); });
});
after(() => { srv?.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });

const call = (uid, method, p, body) => fetch(base + p, {
  method, headers: { 'content-type': 'application/json', ...(uid ? { cookie: cookieOf(uid) } : {}) }, ...(body ? { body: JSON.stringify(body) } : {})
}).then(async r => ({ status: r.status, body: await r.json() }));

test('admin-only by default: the admin sees and reaches the Coach, nobody else does', async () => {
  assert.equal((await call('boss', 'GET', '/api/config')).body.coach?.enabled, true);
  assert.equal((await call('u', 'GET', '/api/config')).body.coach, undefined);
  assert.equal((await call(null, 'GET', '/api/config')).body.coach, undefined);
  assert.equal((await call('u', 'GET', '/api/coach/status')).status, 503);
  assert.equal((await call('u', 'POST', '/api/coach/review', {})).status, 503);
  assert.notEqual((await call('boss', 'GET', '/api/coach/status')).status, 503);
  assert.equal((await call('boss', 'GET', '/api/admin/coach')).body.audience, 'admin');
});

test('the admin can open it to everyone, and close it again; nobody else can change it', async () => {
  assert.equal((await call('u', 'POST', '/api/admin/coach/config', { audience: 'all' })).status, 403);
  assert.equal((await call('boss', 'POST', '/api/admin/coach/config', { audience: 'everyone' })).status, 400);
  assert.equal((await call('boss', 'POST', '/api/admin/coach/config', { audience: 'all' })).status, 200);
  assert.equal((await call('u', 'GET', '/api/config')).body.coach?.enabled, true);
  assert.notEqual((await call('u', 'GET', '/api/coach/status')).status, 503);
  await call('boss', 'POST', '/api/admin/coach/config', { audience: 'admin' });
  assert.equal((await call('u', 'GET', '/api/config')).body.coach, undefined);
});
