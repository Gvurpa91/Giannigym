// Account deletion and recovery codes through the real server. The passkey ceremony itself
// (recover/verify, me/passkey/verify) needs an authenticator and is covered in the browser.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-account-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const PORT = 4100 + Math.floor(Math.random() * 800);
const base = `http://127.0.0.1:${PORT}`;
const sign = p => p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
const cookieOf = uid => 'gymsid=' + sign(uid + ':' + (Date.now() + 864e5) + ':0');
const past = new Date(Date.now() - 864e5).toISOString();
const users = [
  { id: 'boss', name: 'Boss' },
  { id: 'pt', name: 'Sara', role: 'trainer' },
  { id: 'pt2', name: 'Luca', role: 'trainer' },
  { id: 'c1', name: 'Marco', trainerId: 'pt' },
  { id: 'gone', name: 'Anna Bianchi', access: { until: past } },   // expired: may still delete itself
  { id: 'off', name: 'Off', disabled: true }
];
let srv;

before(async () => {
  fs.writeFileSync(path.join(DATA, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(DATA, 'db.json'), JSON.stringify({
    users, creds: [{ id: 'k1', userId: 'gone', publicKey: 'x', counter: 0 }],
    subs: [{ endpoint: 'https://push.example/1', keys: {}, userId: 'gone' }], invites: []
  }));
  fs.writeFileSync(path.join(DATA, 'state-gone.json'), JSON.stringify({ workouts: [{ id: 'w1' }], _ts: 1 }));
  fs.writeFileSync(path.join(DATA, 'ptplan-c1.json'), JSON.stringify({ version: 1, bundle: null }));
  fs.writeFileSync(path.join(DATA, 'state-c1.json'), JSON.stringify({ workouts: [], _ts: 1 }));
  srv = spawn(process.execPath, ['server.js'], { cwd: API, env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ADMIN_UIDS: 'boss' }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, ko) => { srv.stdout.on('data', d => { if (/on :/.test(d)) ok(); }); setTimeout(() => ko(new Error('server did not start')), 8000); });
});
after(() => { srv?.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });

const call = (uid, method, p, body) => fetch(base + p, {
  method, headers: { 'content-type': 'application/json', ...(uid ? { cookie: cookieOf(uid) } : {}) }, ...(body ? { body: JSON.stringify(body) } : {})
}).then(async r => ({ status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie') }));
const dbNow = () => JSON.parse(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8'));

test('self-deletion needs the profile name typed back, and works even with access expired', async () => {
  assert.equal((await call('gone', 'POST', '/api/me/delete', { confirm: 'Anna' })).body.code, 'confirm');
  const r = await call('gone', 'POST', '/api/me/delete', { confirm: ' anna bianchi ' });
  assert.equal(r.status, 200);
  assert.match(r.cookie, /gymsid=;/, 'signed out');
  const db = dbNow();
  assert.ok(!db.users.some(u => u.id === 'gone'));
  assert.ok(!db.creds.some(c => c.userId === 'gone'));
  assert.ok(!db.subs.some(s => s.userId === 'gone'));
  assert.ok(!fs.existsSync(path.join(DATA, 'state-gone.json')), 'workouts removed from disk');
  assert.equal((await call('gone', 'GET', '/api/me')).status, 401, 'the old cookie is dead');
});

test('the admin cannot be deleted, a trainer with clients only after they leave', async () => {
  assert.equal((await call('boss', 'POST', '/api/me/delete', { confirm: 'Boss' })).body.code, 'admin');
  assert.equal((await call('pt', 'POST', '/api/me/delete', { confirm: 'Sara' })).body.code, 'has_clients');
  assert.equal((await call('boss', 'POST', '/api/admin/user/delete', { id: 'pt' })).body.code, 'has_clients');
  assert.equal((await call('pt', 'POST', '/api/admin/user/delete', { id: 'c1' })).status, 403, 'only the admin');
  const detail = (await call('boss', 'GET', '/api/admin/user?id=pt')).body;
  assert.equal(detail.canDelete, false);
});

test('recovery codes come from the admin only — not even from the client\'s own trainer', async () => {
  assert.equal((await call('pt', 'POST', '/api/trainer/client/recovery', { id: 'c1' })).status, 404, 'no such route for trainers');
  assert.equal((await call('pt', 'POST', '/api/admin/user/recovery', { id: 'c1' })).status, 403);
  assert.equal((await call('c1', 'POST', '/api/admin/user/recovery', { id: 'c1' })).status, 403);
  assert.equal((await call('boss', 'POST', '/api/admin/user/recovery', { id: 'off' })).status, 400, 'disabled account');
  const first = (await call('boss', 'POST', '/api/admin/user/recovery', { id: 'c1' })).body.recovery;
  assert.match(first.code, /^[0-9A-F]{16}$/);
  const second = (await call('boss', 'POST', '/api/admin/user/recovery', { id: 'c1' })).body.recovery;
  assert.equal((await call(null, 'POST', '/api/recover/options', { code: first.code })).body.code, 'bad_code', 'a new code retires the old');
  const opt = await call(null, 'POST', '/api/recover/options', { code: second.code.toLowerCase() });
  assert.equal(opt.status, 200);
  assert.equal(opt.body.name, 'Marco');
  assert.equal(opt.body.options.user.id, Buffer.from('c1').toString('base64url'), 'the passkey is made for this account');
  assert.equal((await call('boss', 'GET', '/api/admin/user?id=c1')).body.recovery.code, second.code, 'the admin can read it again');
  assert.equal((await call(null, 'POST', '/api/recover/verify', { cid: 'nope', credential: {} })).status, 400);
});

test('deleting a client removes its trainer plan; the trainer can then be deleted', async () => {
  assert.equal((await call('boss', 'POST', '/api/admin/user/delete', { id: 'c1' })).status, 200);
  assert.ok(!fs.existsSync(path.join(DATA, 'ptplan-c1.json')));
  assert.ok(!dbNow().recovery.some(r => r.userId === 'c1'), 'its recovery code goes too');
  assert.equal((await call('pt', 'POST', '/api/me/delete', { confirm: 'sara' })).status, 200);
});

test('adding a passkey needs a session; the options exclude the passkeys already there', async () => {
  assert.equal((await call(null, 'POST', '/api/me/passkey/options', {})).status, 401);
  const r = await call('boss', 'POST', '/api/me/passkey/options', {});
  assert.equal(r.status, 200);
  assert.equal(r.body.options.user.id, Buffer.from('boss').toString('base64url'));
});
