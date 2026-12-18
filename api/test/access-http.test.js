// Roles, credits and the expired-access lock, through the real server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-access-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const PORT = 4100 + Math.floor(Math.random() * 800);
const base = `http://127.0.0.1:${PORT}`;
const sign = p => p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
const cookieOf = uid => 'gymsid=' + sign(uid + ':' + (Date.now() + 864e5) + ':0');
const past = new Date(Date.now() - 864e5).toISOString();
const users = [
  { id: 'boss', name: 'Boss' },
  { id: 'old', name: 'Old' },                                        // before credits: unlimited
  { id: 'late', name: 'Late', access: { until: past } },             // expired
  { id: 'pt', name: 'Trainer', role: 'trainer', access: { until: past } }
];
let srv;

before(async () => {
  fs.writeFileSync(path.join(DATA, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(DATA, 'db.json'), JSON.stringify({ users, creds: [], subs: [], invites: [] }));
  fs.writeFileSync(path.join(DATA, 'state-late.json'), JSON.stringify({ workouts: [{ id: 'w1' }], _ts: 1 }));
  srv = spawn(process.execPath, ['server.js'], { cwd: API, env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ADMIN_UIDS: 'boss' }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, ko) => { srv.stdout.on('data', d => { if (/on :/.test(d)) ok(); }); setTimeout(() => ko(new Error('server did not start')), 8000); });
});
after(() => { srv?.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });

const call = (uid, method, p, body) => fetch(base + p, {
  method, headers: { 'content-type': 'application/json', cookie: cookieOf(uid) }, ...(body ? { body: JSON.stringify(body) } : {})
}).then(async r => ({ status: r.status, body: await r.json() }));

test('/api/me tells an account its role and access', async () => {
  const old = await call('old', 'GET', '/api/me');
  assert.equal(old.body.user.role, 'user');
  assert.equal(old.body.user.access.unlimited, true);
  assert.equal(old.body.user.access.legacy, true);
  const late = await call('late', 'GET', '/api/me');
  assert.equal(late.status, 200);
  assert.equal(late.body.user.access.expired, true);
  const boss = await call('boss', 'GET', '/api/me');
  assert.equal(boss.body.user.admin, true);
  assert.equal(boss.body.user.access, undefined);
});

test('an expired account can still sync and export its data, and nothing else', async () => {
  const get = await call('late', 'GET', '/api/data');
  assert.equal(get.status, 200);
  assert.equal(get.body.state.workouts.length, 1);
  // offline workouts from before the end date must not be lost
  assert.equal((await call('late', 'PUT', '/api/data', { state: { _ts: 2, workouts: [{ id: 'w1' }, { id: 'w2' }] } })).status, 200);
  const act = await call('late', 'POST', '/api/activity', {});
  assert.equal(act.status, 402);
  assert.equal(act.body.code, 'access_expired');
  assert.equal((await call('late', 'POST', '/api/push/test', {})).status, 402);
  assert.equal((await call('old', 'POST', '/api/push/test', {})).status !== 402, true);
});

test('only an admin can grant, change roles or undo', async () => {
  assert.equal((await call('old', 'POST', '/api/admin/user/grant', { id: 'late', months: 1 })).status, 403);
  assert.equal((await call('old', 'POST', '/api/admin/user/role', { id: 'old', role: 'trainer' })).status, 403);
  assert.equal((await call('old', 'POST', '/api/admin/grants/undo', { userId: 'late', id: 'x' })).status, 403);
});

test('a grant unlocks the account and is priced by role', async () => {
  const g = await call('boss', 'POST', '/api/admin/user/grant', { id: 'late', months: 3, note: 'cash' });
  assert.equal(g.status, 200);
  assert.equal(g.body.grant.credits, 3);
  assert.equal(g.body.access.expired, false);
  assert.notEqual((await call('late', 'POST', '/api/activity', {})).status, 402);
  const t = await call('boss', 'POST', '/api/admin/user/grant', { id: 'pt', months: 12 });
  assert.equal(t.body.grant.credits, 120);
  assert.equal((await call('boss', 'POST', '/api/admin/user/grant', { id: 'pt', months: 2 })).status, 400);
  assert.equal((await call('boss', 'POST', '/api/admin/user/grant', { id: 'boss', months: 1 })).status, 400);
});

test('the admin list and detail carry role, access and credits; the ledger survives a restart of the request', async () => {
  const list = await call('boss', 'GET', '/api/admin/users');
  assert.equal(list.body.credits, 123);
  const pt = list.body.users.find(u => u.id === 'pt');
  assert.equal(pt.role, 'trainer');
  assert.equal(pt.credits, 120);
  const d = await call('boss', 'GET', '/api/admin/user?id=late');
  assert.equal(d.body.grants.length, 1);
  assert.equal(d.body.grants[0].note, 'cash');
  const db = JSON.parse(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8'));
  assert.equal(db.grants.length, 2);
});

test('undoing the grant locks the account again and drops its credits', async () => {
  const d = await call('boss', 'GET', '/api/admin/user?id=late');
  const u = await call('boss', 'POST', '/api/admin/grants/undo', { userId: 'late', id: d.body.grants[0].id });
  assert.equal(u.status, 200);
  assert.equal(u.body.access.expired, true);
  assert.equal(u.body.credits, 0);
  assert.equal((await call('late', 'POST', '/api/activity', {})).status, 402);
});

test('role changes are validated', async () => {
  assert.equal((await call('boss', 'POST', '/api/admin/user/role', { id: 'old', role: 'client' })).status, 400);
  const r = await call('boss', 'POST', '/api/admin/user/role', { id: 'old', role: 'trainer' });
  assert.equal(r.body.role, 'trainer');
  const back = await call('boss', 'POST', '/api/admin/user/role', { id: 'old', role: 'user' });
  assert.equal(back.body.role, 'user');
});

test('invites carry a role and starting months, and reject anything else', async () => {
  const ok = await call('boss', 'POST', '/api/admin/invites/new', { role: 'trainer', months: 6 });
  assert.equal(ok.body.invite.role, 'trainer');
  assert.equal(ok.body.invite.months, 6);
  const locked = await call('boss', 'POST', '/api/admin/invites/new', { months: 0 });
  assert.equal(locked.body.invite.months, 0);
  assert.equal((await call('boss', 'POST', '/api/admin/invites/new', { months: 5 })).status, 400);
  assert.equal((await call('boss', 'POST', '/api/admin/invites/new', { role: 'owner' })).status, 400);
});

test('the admin list carries the last backup result written by scripts/backup.sh', async () => {
  const file = path.join(DATA, 'backup-status.json');
  assert.equal((await call('boss', 'GET', '/api/admin/users')).body.backup, null);
  fs.writeFileSync(file, '{"localAt":1797584771,"localSize":226,"keep":14,"offsite":"fail","offsiteAt":1797584771,"offsiteOkAt":1797584709,"offsiteError":"curl: (22) 404"}\n');
  const b = (await call('boss', 'GET', '/api/admin/users')).body.backup;
  assert.deepEqual(b, { localAt: 1797584771000, localSize: 226, offsite: 'fail', offsiteAt: 1797584771000, offsiteOkAt: 1797584709000, offsiteError: 'curl: (22) 404' });
  fs.writeFileSync(file, '{"localAt":1797584771,"offsite":"<script>","offsiteOkAt":0}');
  const odd = (await call('boss', 'GET', '/api/admin/users')).body.backup;
  assert.equal(odd.offsite, 'off');
  assert.equal(odd.offsiteOkAt, null);
  fs.writeFileSync(file, 'not json');
  assert.equal((await call('boss', 'GET', '/api/admin/users')).body.backup, null);
  fs.rmSync(file);
  assert.equal((await call('old', 'GET', '/api/admin/users')).status, 403);
});
