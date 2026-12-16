// Saving the app state: revisions, and refusing a save based on an outdated copy.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-sync-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const PORT = 4100 + Math.floor(Math.random() * 800);
const base = `http://127.0.0.1:${PORT}`;
const sign = p => p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
const cookieOf = uid => 'gymsid=' + sign(uid + ':' + (Date.now() + 864e5) + ':0');
let srv;

before(async () => {
  fs.writeFileSync(path.join(DATA, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(DATA, 'db.json'), JSON.stringify({ users: [{ id: 'u', name: 'U' }, { id: 'legacy', name: 'L' }, { id: 'fresh', name: 'F' }], creds: [], subs: [], invites: [] }));
  // A state saved by the app before revisions existed: no _rev.
  fs.writeFileSync(path.join(DATA, 'state-legacy.json'), JSON.stringify({ workouts: [{ id: 'w1' }], _ts: 1 }));
  srv = spawn(process.execPath, ['server.js'], { cwd: API, env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, ko) => { srv.stdout.on('data', d => { if (/on :/.test(d)) ok(); }); setTimeout(() => ko(new Error('server did not start')), 8000); });
});
after(() => { srv?.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });

const call = (uid, method, p, body) => fetch(base + p, {
  method, headers: { 'content-type': 'application/json', cookie: cookieOf(uid) }, ...(body ? { body: JSON.stringify(body) } : {})
}).then(async r => ({ status: r.status, body: await r.json() }));

test('each save bumps the revision; a save from an outdated copy is refused with the current one', async () => {
  // first save ever: nothing on the server yet, the base is unknown
  let r = await call('u', 'PUT', '/api/data', { state: { workouts: [{ id: 'a' }] }, base: null });
  assert.equal(r.status, 200); assert.equal(r.body.rev, 1);
  // phone saves on top of rev 1
  r = await call('u', 'PUT', '/api/data', { state: { workouts: [{ id: 'a' }, { id: 'phone' }] }, base: 1 });
  assert.equal(r.body.rev, 2);
  // computer still thinks it is at rev 1: refused, and told what the server has
  r = await call('u', 'PUT', '/api/data', { state: { workouts: [{ id: 'a' }, { id: 'pc' }] }, base: 1 });
  assert.equal(r.status, 409); assert.equal(r.body.code, 'conflict'); assert.equal(r.body.rev, 2);
  assert.deepEqual(r.body.state.workouts.map(w => w.id), ['a', 'phone']);
  // nothing was overwritten
  const g = await call('u', 'GET', '/api/data');
  assert.deepEqual(g.body.state.workouts.map(w => w.id), ['a', 'phone']);
  assert.equal(g.body.state._rev, 2);
  // after merging, the computer saves on top of rev 2
  r = await call('u', 'PUT', '/api/data', { state: { workouts: [{ id: 'a' }, { id: 'phone' }, { id: 'pc' }] }, base: 2 });
  assert.equal(r.status, 200); assert.equal(r.body.rev, 3);
});

test('a state from before revisions counts as revision 0; an unknown base gets the current copy', async () => {
  let r = await call('legacy', 'PUT', '/api/data', { state: { workouts: [] }, base: null });
  assert.equal(r.status, 409); assert.deepEqual(r.body.state.workouts, [{ id: 'w1' }]); assert.equal(r.body.rev, 0);
  r = await call('legacy', 'PUT', '/api/data', { state: { workouts: [{ id: 'w1' }, { id: 'w2' }] }, base: 0 });
  assert.equal(r.status, 200); assert.equal(r.body.rev, 1);
});

test('an app version that sends no base is still accepted, and the revision still moves', async () => {
  let r = await call('fresh', 'PUT', '/api/data', { state: { workouts: [{ id: 'x' }] } });
  assert.equal(r.status, 200); assert.equal(r.body.rev, 1);
  r = await call('fresh', 'PUT', '/api/data', { state: { workouts: [] } });
  assert.equal(r.body.rev, 2);
  // the in-progress workout never reaches the server
  await call('fresh', 'PUT', '/api/data', { state: { active: { id: 'live' } }, base: 2 });
  assert.equal((await call('fresh', 'GET', '/api/data')).body.state.active, undefined);
});
