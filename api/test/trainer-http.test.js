// Personal trainers and their clients, through the real server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-trainer-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const PORT = 4100 + Math.floor(Math.random() * 800);
const base = `http://127.0.0.1:${PORT}`;
const sign = p => p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
const cookieOf = uid => 'gymsid=' + sign(uid + ':' + (Date.now() + 864e5) + ':0');
const ago = days => new Date(Date.now() - days * 864e5).toISOString();
const users = [
  { id: 'boss', name: 'Boss' },
  { id: 'pt', name: 'Sara', role: 'trainer', access: { unlimited: true }, clientCap: 2 },
  { id: 'pt2', name: 'Other', role: 'trainer', access: { unlimited: true } },
  { id: 'ptold', name: 'Late PT', role: 'trainer', access: { until: ago(10) } },
  { id: 'ptgrace', name: 'Grace PT', role: 'trainer', access: { until: ago(2) } },
  { id: 'c1', name: 'Marco', trainerId: 'pt' },
  { id: 'c2', name: 'Luca', trainerId: 'pt2' },
  { id: 'c3', name: 'Anna', trainerId: 'ptold' },
  { id: 'c4', name: 'Paolo', trainerId: 'ptgrace' },
  { id: 'solo', name: 'Solo' },
  { id: 'solo2', name: 'Giada', access: { unlimited: true } },
  { id: 'pt3', name: 'Third', role: 'trainer', access: { unlimited: true } },
  { id: 'c5', name: 'Bea', trainerId: 'pt3' }
];
let srv;

before(async () => {
  fs.writeFileSync(path.join(DATA, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(DATA, 'db.json'), JSON.stringify({ users, creds: [], subs: [], invites: [] }));
  fs.writeFileSync(path.join(DATA, 'state-c1.json'), JSON.stringify({ workouts: [{ id: 'w1', d: '2026-12-01' }, { id: 'w2', d: '2026-12-08' }], bodyweight: [{ d: '2026-12-01', w: 80 }], _ts: 1 }));
  srv = spawn(process.execPath, ['server.js'], { cwd: API, env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ADMIN_UIDS: 'boss', INVITE_ONLY: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, ko) => { srv.stdout.on('data', d => { if (/on :/.test(d)) ok(); }); setTimeout(() => ko(new Error('server did not start')), 8000); });
});
after(() => { srv?.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });

const call = (uid, method, p, body) => fetch(base + p, {
  method, headers: { 'content-type': 'application/json', ...(uid ? { cookie: cookieOf(uid) } : {}) }, ...(body ? { body: JSON.stringify(body) } : {})
}).then(async r => ({ status: r.status, body: await r.json() }));

test('a client is told it belongs to its trainer', async () => {
  const me = await call('c1', 'GET', '/api/me');
  assert.equal(me.body.user.role, 'user');
  assert.equal(me.body.user.access.client, true);
  assert.equal(me.body.user.access.trainerName, 'Sara');
  assert.equal(me.body.user.access.unlimited, true);
});

test('a trainer sees only its own clients, and only workout counts', async () => {
  const r = await call('pt', 'GET', '/api/trainer');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.clients.map(c => c.id), ['c1']);
  assert.equal(r.body.clients[0].workouts, 2);
  assert.equal(r.body.clients[0].lastWorkout, '2026-12-08');
  assert.equal(r.body.clients[0].bodyweight, undefined);
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  assert.equal(r.body.clients[0].last30, ['2026-12-01', '2026-12-08'].filter(d => d >= since).length);
  assert.equal(r.body.clients[0].hasPlan, false);
  assert.equal(r.body.cap, 2);
  assert.equal(r.body.active, 1);
  assert.equal((await call('solo', 'GET', '/api/trainer')).status, 403);
  // another trainer's client looks like no client at all
  assert.equal((await call('pt2', 'POST', '/api/trainer/client/pause', { id: 'c1', paused: true })).status, 404);
  assert.equal((await call('pt', 'POST', '/api/trainer/client/pause', { id: 'solo', paused: true })).status, 404);
});

test("a trainer's code opens a sign-up, up to the client limit set by the admin", async () => {
  const inv = await call('pt', 'POST', '/api/trainer/invites/new', {});
  assert.equal(inv.status, 200);
  const code = inv.body.invite.code;
  assert.equal((await call(null, 'POST', '/api/register/options', { name: 'New', code })).status, 200);
  assert.equal((await call('pt', 'GET', '/api/trainer')).body.invites[0].code, code);
  // the admin lowers the limit to the clients the trainer already has
  const cap = await call('boss', 'POST', '/api/admin/user/client-cap', { id: 'pt', cap: 1 });
  assert.equal(cap.status, 200);
  assert.equal(cap.body.clientCap, 1);
  const full = await call('pt', 'POST', '/api/trainer/invites/new', {});
  assert.equal(full.status, 409);
  assert.equal(full.body.code, 'client_limit');
  const reg = await call(null, 'POST', '/api/register/options', { name: 'New', code });
  assert.equal(reg.status, 403);
  assert.match(reg.body.error, /limit/);
  assert.equal((await call('boss', 'POST', '/api/admin/user/client-cap', { id: 'pt', cap: 'lots' })).status, 400);
  assert.equal((await call('boss', 'POST', '/api/admin/user/client-cap', { id: 'pt', cap: null })).body.clientCap, null);
  // the admin sees whose code it is
  const all = await call('boss', 'GET', '/api/admin/invites');
  assert.equal(all.body.invites.find(i => i.code === code).trainerName, 'Sara');
  // only its own trainer can revoke it
  assert.equal((await call('pt2', 'POST', '/api/trainer/invites/revoke', { code })).status, 404);
  assert.equal((await call('pt', 'POST', '/api/trainer/invites/revoke', { code })).status, 200);
});

test('an expired trainer cannot hand out codes', async () => {
  assert.equal((await call('ptold', 'POST', '/api/trainer/invites/new', {})).status, 402);
  assert.equal((await call('ptgrace', 'GET', '/api/trainer')).status, 402);
});

test('a paused client is locked but keeps its data, and comes back when resumed', async () => {
  assert.equal((await call('pt', 'POST', '/api/trainer/client/pause', { id: 'c1', paused: true })).body.paused, true);
  const act = await call('c1', 'POST', '/api/activity', {});
  assert.equal(act.status, 402);
  assert.equal(act.body.reason, 'paused');
  assert.equal((await call('c1', 'GET', '/api/data')).status, 200);
  assert.equal((await call('c1', 'GET', '/api/me')).body.user.access.reason, 'paused');
  // a paused client frees its place under the limit, and resuming checks the limit again
  await call('boss', 'POST', '/api/admin/user/client-cap', { id: 'pt', cap: 0 });
  assert.equal((await call('pt', 'POST', '/api/trainer/client/pause', { id: 'c1', paused: false })).status, 409);
  await call('boss', 'POST', '/api/admin/user/client-cap', { id: 'pt', cap: null });
  assert.equal((await call('pt', 'POST', '/api/trainer/client/pause', { id: 'c1', paused: false })).body.paused, false);
  assert.notEqual((await call('c1', 'POST', '/api/activity', {})).status, 402);
});

test("clients keep training for 7 days after their trainer's time ends", async () => {
  const grace = await call('c4', 'GET', '/api/me');
  assert.equal(grace.body.user.access.grace, true);
  assert.notEqual((await call('c4', 'POST', '/api/activity', {})).status, 402);
  const late = await call('c3', 'POST', '/api/activity', {});
  assert.equal(late.status, 402);
  assert.equal(late.body.reason, 'trainer_inactive');
});

test('disabling a trainer suspends its clients; enabling it brings them back', async () => {
  await call('boss', 'POST', '/api/admin/user/disable', { id: 'pt2', disabled: true });
  assert.equal((await call('c2', 'POST', '/api/activity', {})).body.reason, 'trainer_inactive');
  await call('boss', 'POST', '/api/admin/user/disable', { id: 'pt2', disabled: false });
  assert.notEqual((await call('c2', 'POST', '/api/activity', {})).status, 402);
});

test('a client can leave its trainer even while locked, and then waits for the admin', async () => {
  const r = await call('c3', 'POST', '/api/me/leave-trainer', {});
  assert.equal(r.status, 200);
  assert.equal(r.body.user.access.client, undefined);
  assert.equal(r.body.user.access.pending, true);
  assert.equal(r.body.user.access.expired, true);
  assert.equal((await call('c3', 'POST', '/api/me/leave-trainer', {})).status, 400);
  // now the admin can give it time like any account
  const g = await call('boss', 'POST', '/api/admin/user/grant', { id: 'c3', months: 1 });
  assert.equal(g.status, 200);
  assert.notEqual((await call('c3', 'POST', '/api/activity', {})).status, 402);
});

test("the admin sees trainers and clients, and cannot price a client's access", async () => {
  const list = (await call('boss', 'GET', '/api/admin/users')).body.users;
  const c1 = list.find(u => u.id === 'c1');
  assert.equal(c1.trainerName, 'Sara');
  assert.equal(c1.access.client, true);
  const pt = list.find(u => u.id === 'pt');
  assert.equal(pt.clients, 1);
  assert.equal(pt.clientCap, null);
  const detail = (await call('boss', 'GET', '/api/admin/user?id=pt')).body;
  assert.deepEqual(detail.clients.map(c => c.name), ['Marco']);
  assert.equal((await call('boss', 'POST', '/api/admin/user/grant', { id: 'c1', months: 1 })).status, 400);
  assert.equal((await call('boss', 'POST', '/api/admin/user/role', { id: 'c1', role: 'trainer' })).status, 400);
  assert.equal((await call('boss', 'POST', '/api/admin/user/role', { id: 'pt', role: 'user' })).status, 409);
  assert.equal((await call('boss', 'POST', '/api/admin/user/client-cap', { id: 'solo', cap: 3 })).status, 400);
  const d = await call('boss', 'POST', '/api/admin/user/detach', { id: 'c2' });
  assert.equal(d.status, 200);
  assert.equal(d.body.access.pending, true);
  assert.deepEqual((await call('pt2', 'GET', '/api/trainer')).body.clients, []);
});

const bundle = { opengym_plan: 1, routines: [
  { id: 'rA', name: 'Full body A', emoji: 'dumbbell', ex: [{ id: '0025', sets: 3, reps: 8 }] },
  { id: 'rB', name: 'Full body B', emoji: 'dumbbell', ex: [{ id: '0032', sets: 3, reps: 10 }] }
], customEx: [], week: { 1: 'rA', 4: 'rB' } };

test("a trainer reads its client's workouts, and body data only with the client's consent", async () => {
  const state = JSON.parse(fs.readFileSync(path.join(DATA, 'state-c1.json'), 'utf8'));
  fs.writeFileSync(path.join(DATA, 'state-c1.json'), JSON.stringify({
    ...state, unit: 'kg', notes: { '0025': 'private' }, measures: [{ d: '2026-12-01', waist: 84 }],
    customEx: [{ id: 'cx1', name: 'Band pull', bp: 'back' }, { id: 'cx2', name: 'Unused', bp: 'back' }],
    workouts: [{ id: 'w1', d: '2026-12-01', start: 1, end: 2, name: 'A', bw: 80, note: 'tired',
      entries: [{ id: '0025', note: 'private', sets: [{ w: 60, r: 8, done: true, rir: 2, junk: 'x' }] }, { id: 'cx1', sets: [{ w: 5, r: 15, done: true }] }] }]
  }));
  assert.equal((await call('pt2', 'GET', '/api/trainer/client/progress?id=c1')).status, 404);
  assert.equal((await call('c1', 'GET', '/api/trainer/client/progress?id=c1')).status, 403);

  let r = await call('pt', 'GET', '/api/trainer/client/progress?id=c1');
  assert.equal(r.status, 200);
  assert.equal(r.body.shareBody, false);
  assert.equal(r.body.body, null);
  const w = r.body.workouts[0];
  assert.equal(w.bw, undefined, 'the weight logged with a workout is body data');
  assert.equal(w.note, undefined);
  assert.equal(w.entries[0].note, undefined);
  assert.deepEqual(w.entries[0].sets[0], { w: 60, r: 8, done: true, rir: 2 });
  assert.deepEqual(r.body.customEx, [{ id: 'cx1', name: 'Band pull', bp: 'back' }]);
  assert.equal(JSON.stringify(r.body).includes('private'), false);

  assert.equal((await call('solo', 'POST', '/api/me/share-body', { on: true })).status, 400);
  const on = await call('c1', 'POST', '/api/me/share-body', { on: true });
  assert.equal(on.body.user.access.shareBody, true);
  r = await call('pt', 'GET', '/api/trainer/client/progress?id=c1');
  assert.equal(r.body.shareBody, true);
  assert.equal(r.body.workouts[0].bw, 80);
  assert.deepEqual(r.body.body.measures, [{ d: '2026-12-01', waist: 84 }]);

  const off = await call('c1', 'POST', '/api/me/share-body', { on: false });
  assert.equal(off.body.user.access.shareBody, false);
  assert.equal((await call('pt', 'GET', '/api/trainer/client/progress?id=c1')).body.body, null);
  // Consent is given to one trainer: leaving drops it, so it does not carry over to the next.
  await call('c1', 'POST', '/api/me/share-body', { on: true });
  const db = JSON.parse(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8'));
  assert.equal(db.users.find(u => u.id === 'c1').shareBody, true);
});

test('a trainer assigns routines to its own client only, and the client fetches them', async () => {
  assert.equal((await call('pt2', 'PUT', '/api/trainer/client/plan', { id: 'c1', bundle })).status, 404);
  assert.equal((await call('pt', 'PUT', '/api/trainer/client/plan', { id: 'c1', bundle: { routines: [] } })).status, 400);
  const put = await call('pt', 'PUT', '/api/trainer/client/plan', { id: 'c1', bundle });
  assert.equal(put.status, 200);
  assert.equal(put.body.plan.version, 1);
  assert.deepEqual(put.body.plan.routines.map(r => r.name), ['Full body A', 'Full body B']);
  assert.equal(put.body.plan.days, 2);
  const view = await call('pt', 'GET', '/api/trainer/client/plan?id=c1');
  assert.deepEqual(view.body.routineIds, ['rA', 'rB']);
  assert.equal(view.body.hasWeek, true);
  assert.equal((await call('pt', 'GET', '/api/trainer')).body.clients[0].hasPlan, true);
  const me = await call('c1', 'GET', '/api/me/plan');
  assert.equal(me.body.client, true);
  assert.equal(me.body.plan.version, 1);
  assert.equal(me.body.plan.byName, 'Sara');
  assert.equal(me.body.plan.bundle.routines[1].ex[0].id, '0032');
  // the plan lives apart from the client's state: a client save cannot overwrite it
  await call('c1', 'PUT', '/api/data', { state: { _ts: Date.now(), routines: [] } });
  assert.equal((await call('c1', 'GET', '/api/me/plan')).body.plan.version, 1);
  assert.equal((await call('solo', 'GET', '/api/me/plan')).body.client, false);
});

test("a trainer's draft stays its own until sent, and sending clears it", async () => {
  const draft = { name: 'Marco 2+1', plan: { mode: 'rotation', days: [1, 4] }, week: { 2: 'rA' },
    routines: [bundle.routines[0], { ...bundle.routines[1], bonus: true }] };
  assert.equal((await call('pt2', 'PUT', '/api/trainer/client/draft', { id: 'c1', bundle: draft })).status, 404);
  // a draft may be unfinished: no routines yet, no days yet
  assert.equal((await call('pt', 'PUT', '/api/trainer/client/draft', { id: 'c1', bundle: { routines: [], plan: { mode: 'rotation' } } })).status, 200);
  assert.equal((await call('pt', 'PUT', '/api/trainer/client/draft', { id: 'c1', bundle: { routines: [{ id: '../x', ex: [] }] } })).status, 400);
  assert.equal((await call('pt', 'PUT', '/api/trainer/client/draft', { id: 'c1', bundle: draft })).status, 200);
  const got = await call('pt', 'GET', '/api/trainer/client/draft?id=c1');
  assert.deepEqual(got.body.draft.bundle.plan, { mode: 'rotation', days: [1, 4] });
  assert.deepEqual(got.body.draft.bundle.week, {}, 'a rotation has no fixed weekdays');
  assert.equal(got.body.draft.bundle.routines[1].bonus, true);
  assert.equal(got.body.sent.version, 1);
  // the client sees only what was sent
  assert.equal((await call('c1', 'GET', '/api/me/plan')).body.plan.bundle.plan, undefined);
  // sending needs a finished plan: days for the rotation, one routine that is not a bonus
  assert.equal((await call('pt', 'PUT', '/api/trainer/client/plan', { id: 'c1', bundle: { ...draft, plan: { mode: 'rotation', days: [] } } })).status, 400);
  assert.equal((await call('pt', 'PUT', '/api/trainer/client/plan', { id: 'c1', bundle: { ...draft, routines: [draft.routines[1]] } })).status, 400);
  const sent = await call('pt', 'PUT', '/api/trainer/client/plan', { id: 'c1', bundle: draft });
  assert.equal(sent.status, 200);
  assert.equal((await call('pt', 'GET', '/api/trainer/client/draft?id=c1')).body.draft, null);
  const me = await call('c1', 'GET', '/api/me/plan');
  assert.deepEqual(me.body.plan.bundle.plan, { mode: 'rotation', days: [1, 4] });
  // a draft can also be thrown away
  await call('pt', 'PUT', '/api/trainer/client/draft', { id: 'c1', bundle: draft });
  await call('pt', 'POST', '/api/trainer/client/draft/clear', { id: 'c1' });
  assert.equal(fs.existsSync(path.join(DATA, 'ptdraft-c1.json')), false);
  // back to the plan the next test expects
  await call('pt', 'PUT', '/api/trainer/client/plan', { id: 'c1', bundle });
});

test("a trainer's templates are its own", async () => {
  assert.equal((await call('solo', 'GET', '/api/trainer/templates')).status, 403);
  assert.equal((await call('pt', 'PUT', '/api/trainer/templates', { name: '', bundle })).status, 400);
  assert.equal((await call('pt', 'PUT', '/api/trainer/templates', { name: 'Empty', bundle: { routines: [] } })).status, 400);
  const made = await call('pt', 'PUT', '/api/trainer/templates', { name: 'Full body 2x', bundle });
  assert.equal(made.status, 200);
  const id = made.body.template.id;
  const again = await call('pt', 'PUT', '/api/trainer/templates', { id, name: 'Full body 2x (v2)', bundle });
  assert.equal(again.body.template.id, id);
  const list = await call('pt', 'GET', '/api/trainer/templates');
  assert.deepEqual(list.body.templates.map(x => x.name), ['Full body 2x (v2)']);
  assert.equal(list.body.templates[0].bundle.routines.length, 2);
  assert.deepEqual((await call('pt2', 'GET', '/api/trainer/templates')).body.templates, []);
  assert.equal((await call('pt2', 'POST', '/api/trainer/templates/delete', { id })).status, 404);
  assert.equal((await call('pt', 'POST', '/api/trainer/templates/delete', { id })).status, 200);
  assert.deepEqual((await call('pt', 'GET', '/api/trainer/templates')).body.templates, []);
});

test('an update and a removal each bump the version; leaving the trainer drops the plan', async () => {
  const two = await call('pt', 'PUT', '/api/trainer/client/plan', { id: 'c1', bundle: { ...bundle, routines: [bundle.routines[0]], week: {} } });
  assert.equal(two.body.plan.version, 4);
  assert.equal((await call('pt', 'POST', '/api/trainer/client/plan/clear', { id: 'c1' })).status, 200);
  const cleared = await call('c1', 'GET', '/api/me/plan');
  assert.equal(cleared.body.plan.version, 5);
  assert.equal(cleared.body.plan.bundle, null);
  await call('pt', 'PUT', '/api/trainer/client/plan', { id: 'c1', bundle });
  assert.equal((await call('c1', 'POST', '/api/me/leave-trainer', {})).status, 200);
  assert.equal(JSON.parse(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8')).users.find(u => u.id === 'c1').shareBody, undefined, 'consent goes with the trainer');
  // locked now (no time of its own) — once the admin activates it, it learns it is on its own
  assert.equal((await call('c1', 'GET', '/api/me/plan')).status, 402);
  await call('boss', 'POST', '/api/admin/user/grant', { id: 'c1', months: 1 });
  assert.deepEqual((await call('c1', 'GET', '/api/me/plan')).body, { client: false, plan: null });
  assert.equal(fs.existsSync(path.join(DATA, 'ptplan-c1.json')), false);
});

test('the admin builds routines for accounts without a trainer, never for a trainer\'s client', async () => {
  // the admin's list: accounts with no trainer (not trainers, not the admin), marked direct
  const list = await call('boss', 'GET', '/api/trainer');
  assert.equal(list.status, 200);
  const ids = list.body.clients.map(c => c.id);
  assert.ok(ids.includes('solo2'));
  for (const no of ['boss', 'pt', 'pt2', 'ptold', 'c4']) assert.ok(!ids.includes(no), no);
  assert.equal(list.body.clients.find(c => c.id === 'solo2').direct, true);
  assert.equal(list.body.trainer, false);
  assert.deepEqual(list.body.invites, []);
  // a trainer's client is the trainer's: 404 for the admin; and a trainer cannot reach solo2
  assert.equal((await call('boss', 'PUT', '/api/trainer/client/plan', { id: 'c4', bundle })).status, 404);
  assert.equal((await call('pt', 'GET', '/api/trainer/client/draft?id=solo2')).status, 404);
  assert.equal((await call('boss', 'GET', '/api/trainer/client/draft?id=pt')).status, 404);
  // draft, then send
  assert.equal((await call('boss', 'PUT', '/api/trainer/client/draft', { id: 'solo2', bundle })).status, 200);
  const put = await call('boss', 'PUT', '/api/trainer/client/plan', { id: 'solo2', bundle });
  assert.equal(put.status, 200);
  assert.equal((await call('boss', 'GET', '/api/trainer/client/draft?id=solo2')).body.draft, null);
  const me = await call('solo2', 'GET', '/api/me/plan');
  assert.equal(me.body.client, true);
  assert.equal(me.body.plan.byName, 'Boss');
  const acc = (await call('solo2', 'GET', '/api/me')).body.user.access;
  assert.equal(acc.coachName, 'Boss');
  assert.equal(acc.client, undefined, 'its access is still its own');
  // body data: only with consent, as with a trainer
  assert.equal((await call('boss', 'GET', '/api/trainer/client/progress?id=solo2')).body.body, null);
  assert.equal((await call('solo2', 'POST', '/api/me/share-body', { on: true })).status, 200);
  assert.equal((await call('boss', 'GET', '/api/trainer/client/progress?id=solo2')).body.shareBody, true);
  // templates work for the admin too
  assert.equal((await call('boss', 'PUT', '/api/trainer/templates', { name: 'Base', bundle })).status, 200);
  // removal reaches the app as "removed", then nothing more
  assert.equal((await call('boss', 'POST', '/api/trainer/client/plan/clear', { id: 'solo2' })).status, 200);
  const gone = await call('solo2', 'GET', '/api/me/plan');
  assert.equal(gone.body.client, true);
  assert.equal(gone.body.plan, null);
  assert.equal((await call('solo2', 'GET', '/api/me')).body.user.access.coachName, undefined);
  // made a trainer: the admin's routines end
  await call('boss', 'PUT', '/api/trainer/client/plan', { id: 'solo2', bundle });
  assert.equal((await call('boss', 'POST', '/api/admin/user/role', { id: 'solo2', role: 'trainer' })).status, 200);
  assert.equal(fs.existsSync(path.join(DATA, 'ptplan-solo2.json')), false);
  assert.deepEqual((await call('solo2', 'GET', '/api/me/plan')).body, { client: false, plan: null });
  assert.ok(!(await call('boss', 'GET', '/api/trainer')).body.clients.some(c => c.id === 'solo2'));
});

test("a client's note reaches only the trainer it was written to, and is unread until opened", async () => {
  const now = Date.now();
  const workouts = [
    { id: 'n1', d: '2026-11-01', entries: [], note: 'private', ptNote: { to: 'pt', text: 'for my old trainer', at: now - 9e6 } },
    { id: 'n2', d: '2026-12-01', entries: [], note: 'still private', ptNote: { to: 'pt3', text: 'knee hurts on squats', at: now - 1000 } }
  ];
  assert.equal((await call('c5', 'PUT', '/api/data', { state: { _ts: now, workouts } })).status, 200);
  const row = (await call('pt3', 'GET', '/api/trainer')).body.clients.find(c => c.id === 'c5');
  assert.equal(row.note.text, 'knee hurts on squats');
  assert.equal(row.noteUnread, true);
  const P = (await call('pt3', 'GET', '/api/trainer/client/progress?id=c5')).body;
  assert.equal(P.workouts.find(w => w.id === 'n2').ptNote.text, 'knee hurts on squats');
  assert.equal(P.workouts.find(w => w.id === 'n1').ptNote, undefined, 'a note to another trainer stays out');
  assert.ok(!JSON.stringify(P).includes('private'), 'personal notes never leave the account');
  // only its own trainer can mark it read
  assert.equal((await call('pt', 'POST', '/api/trainer/client/notes-seen', { id: 'c5' })).status, 404);
  assert.equal((await call('pt3', 'POST', '/api/trainer/client/notes-seen', { id: 'c5' })).status, 200);
  assert.equal((await call('pt3', 'GET', '/api/trainer')).body.clients.find(c => c.id === 'c5').noteUnread, false);
  // a newer note is unread again
  workouts.push({ id: 'n3', d: '2026-12-10', entries: [], ptNote: { to: 'pt3', text: 'better today', at: Date.now() + 1000 } });
  await call('c5', 'PUT', '/api/data', { state: { _ts: Date.now(), workouts } });
  const again = (await call('pt3', 'GET', '/api/trainer')).body.clients.find(c => c.id === 'c5');
  assert.equal(again.note.text, 'better today');
  assert.equal(again.noteUnread, true);
});
