// Credits and access time: the pure rules (access.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, accessOf, grant, undoGrant, applyInvite, creditTotal, creditsFor, roleOf, effectiveAccess, cannotTakeClient, leaveTrainer, TRAINER_GRACE_DAYS, expiryNotice } from '../access.js';

const NOW = Date.parse('2026-03-15T10:00:00Z');

test('months are calendar months, clamped to the end of a short month', () => {
  assert.equal(addMonths('2026-01-31T00:00:00Z', 1).toISOString(), '2026-02-28T00:00:00.000Z');
  assert.equal(addMonths('2028-01-31T00:00:00Z', 1).toISOString(), '2028-02-29T00:00:00.000Z');
  assert.equal(addMonths('2026-03-15T10:00:00Z', 12).toISOString(), '2027-03-15T10:00:00.000Z');
  assert.equal(addMonths('2026-11-30T00:00:00Z', 3).toISOString(), '2027-02-28T00:00:00.000Z');
});

test('an account from before credits existed is unlimited', () => {
  assert.deepEqual(accessOf({ id: 'a' }, NOW), { unlimited: true, legacy: true, until: null, expired: false });
});

test('access ends exactly at its instant', () => {
  const u = { access: { until: new Date(NOW).toISOString() } };
  assert.equal(accessOf(u, NOW - 1).expired, false);
  assert.equal(accessOf(u, NOW).expired, true);
});

test('a normal month costs 1 credit, a trainer month 10, unlimited is recorded as 0', () => {
  assert.equal(creditsFor('user', 12), 12);
  assert.equal(creditsFor('trainer', 3), 30);
  assert.equal(creditsFor('trainer', 'unlimited'), 0);
  assert.equal(roleOf({ role: 'trainer' }), 'trainer');
  assert.equal(roleOf({}), 'user');
});

test('a grant on an expired or new account starts from now', () => {
  const u = { id: 'u1', access: { until: '2026-01-01T00:00:00Z' } };
  const g = grant(u, 1, { by: 'admin', now: NOW });
  assert.equal(u.access.until, '2026-04-15T10:00:00.000Z');
  assert.equal(g.credits, 1);
  assert.deepEqual(g.before, { until: '2026-01-01T00:00:00Z' });
});

test('a renewal extends the time still left instead of losing it', () => {
  const u = { id: 'u1', access: { until: '2026-04-01T00:00:00.000Z' } };
  grant(u, 3, { now: NOW });
  assert.equal(u.access.until, '2026-07-01T00:00:00.000Z');
});

test('a trainer grant is priced at 10 credits a month', () => {
  const u = { id: 't1', role: 'trainer', access: { until: '2020-01-01T00:00:00Z' } };
  const g = grant(u, 6, { now: NOW });
  assert.equal(g.role, 'trainer');
  assert.equal(g.credits, 60);
});

test('limited time on an unlimited account starts from now; unlimited clears the end date', () => {
  const u = { id: 'u1' };
  grant(u, 1, { now: NOW });
  assert.equal(u.access.until, '2026-04-15T10:00:00.000Z');
  grant(u, 'unlimited', { now: NOW });
  assert.deepEqual(u.access, { unlimited: true });
});

test('only the listed steps can be granted', () => {
  for (const m of [0, 2, -1, 25, '12', null]) assert.throws(() => grant({ id: 'x' }, m), /months must be/);
});

test('undo restores the previous access, only for the latest grant, and leaves the credits out of the total', () => {
  const u = { id: 'u1', access: { until: '2026-01-01T00:00:00Z' } };
  const grants = [grant(u, 1, { now: NOW }), grant(u, 12, { now: NOW })];
  assert.equal(creditTotal(grants, 'u1'), 13);
  assert.throws(() => undoGrant(u, grants, grants[0].id), /only the latest/);
  undoGrant(u, grants, grants[1].id, { by: 'admin', now: NOW });
  assert.equal(u.access.until, '2026-04-15T10:00:00.000Z');
  assert.equal(creditTotal(grants, 'u1'), 1);
  undoGrant(u, grants, grants[0].id, { now: NOW });
  assert.deepEqual(u.access, { until: '2026-01-01T00:00:00Z' });
  assert.equal(creditTotal(grants), 0);
});

test('undo of the first grant on a grandfathered account makes it unlimited again', () => {
  const u = { id: 'u1' };
  const grants = [grant(u, 1, { now: NOW })];
  undoGrant(u, grants, grants[0].id, { now: NOW });
  assert.equal(u.access, undefined);
  assert.equal(accessOf(u, NOW).legacy, true);
});

test('undo refuses when the access changed since that grant', () => {
  const u = { id: 'u1' };
  const grants = [grant(u, 1, { now: NOW })];
  u.access = { unlimited: true };
  assert.throws(() => undoGrant(u, grants, grants[0].id), /changed/);
});

test('an invite gives the new account its role and starting time', () => {
  const pt = { id: 'n1' };
  const g = applyInvite(pt, { code: 'C1', createdBy: 'boss', role: 'trainer', months: 3 }, NOW);
  assert.equal(pt.role, 'trainer');
  assert.equal(pt.access.until, '2026-06-15T10:00:00.000Z');
  assert.equal(g.credits, 30);
  assert.equal(g.by, 'boss');
  assert.equal(g.note, 'invite C1');
});

test('an old invite leaves the account unlimited; months 0 opens it locked', () => {
  const a = { id: 'n2' };
  assert.equal(applyInvite(a, { code: 'OLD' }, NOW), null);
  assert.equal(accessOf(a, NOW).unlimited, true);
  assert.equal(a.role, undefined);
  const b = { id: 'n3' };
  assert.equal(applyInvite(b, { code: 'Z', months: 0 }, NOW), null);
  assert.equal(accessOf(b, NOW).expired, true);
  assert.equal(accessOf(b, NOW).pending, true);
  grant(b, 1, { now: NOW });
  assert.equal(accessOf(b, NOW).pending, undefined);
});

/* ---------- personal trainers and clients ---------- */
const DAY = 86400000;
const T0 = Date.parse('2027-03-10T12:00:00Z');
const iso = t => new Date(t).toISOString();
const world = list => id => list.find(u => u.id === id);

test("a trainer's code makes a client: no role, no time, no credits", () => {
  const u = { id: 'c' };
  assert.equal(applyInvite(u, { code: 'X', trainerId: 'pt', createdBy: 'pt', role: 'trainer', months: 12 }, T0), null);
  assert.equal(u.trainerId, 'pt');
  assert.equal(u.role, undefined);
  assert.equal(u.access, undefined);
});

test('a client follows its trainer, plus 7 days of grace', () => {
  const pt = { id: 'pt', role: 'trainer', access: { until: iso(T0 + 10 * DAY) } };
  const c = { id: 'c', trainerId: 'pt' };
  const find = world([pt, c]);
  const a = effectiveAccess(c, find, T0);
  assert.equal(a.client, true);
  assert.equal(a.expired, false);
  assert.equal(a.until, iso(T0 + (10 + TRAINER_GRACE_DAYS) * DAY));
  pt.access = { until: iso(T0 - 3 * DAY) };           // trainer expired 3 days ago: grace
  const g = effectiveAccess(c, find, T0);
  assert.equal(g.expired, false);
  assert.equal(g.grace, true);
  pt.access = { until: iso(T0 - 8 * DAY) };           // past the grace
  const x = effectiveAccess(c, find, T0);
  assert.equal(x.expired, true);
  assert.equal(x.reason, 'trainer_inactive');
  pt.access = { unlimited: true };
  assert.equal(effectiveAccess(c, find, T0).unlimited, true);
});

test('a paused client, or one whose trainer is disabled or demoted, is locked at once', () => {
  const pt = { id: 'pt', role: 'trainer', access: { unlimited: true } };
  const c = { id: 'c', trainerId: 'pt', clientPaused: true };
  const find = world([pt, c]);
  assert.equal(effectiveAccess(c, find, T0).reason, 'paused');
  delete c.clientPaused;
  pt.disabled = true;
  assert.equal(effectiveAccess(c, find, T0).reason, 'trainer_inactive');
  delete pt.disabled; delete pt.role;
  assert.equal(effectiveAccess(c, find, T0).reason, 'trainer_inactive');
  assert.equal(effectiveAccess({ id: 'o', trainerId: 'gone' }, find, T0).expired, true);
});

test("a client's own access field is ignored; a pending trainer gives no grace", () => {
  const pt = { id: 'pt', role: 'trainer', access: { until: iso(T0 - DAY), pending: true } };
  const c = { id: 'c', trainerId: 'pt', access: { unlimited: true } };
  assert.equal(effectiveAccess(c, world([pt, c]), T0).expired, true);
});

test('the client limit counts active clients only, and an expired trainer takes none', () => {
  const pt = { id: 'pt', role: 'trainer', access: { unlimited: true }, clientCap: 2 };
  const users = [pt, { id: 'a', trainerId: 'pt' }, { id: 'b', trainerId: 'pt', clientPaused: true }];
  assert.equal(cannotTakeClient(pt, users, T0), null);
  users.push({ id: 'c', trainerId: 'pt' });
  assert.match(cannotTakeClient(pt, users, T0), /limit/);
  delete pt.clientCap;
  assert.equal(cannotTakeClient(pt, users, T0), null);
  pt.access = { until: iso(T0 - DAY) };
  assert.match(cannotTakeClient(pt, users, T0), /expired/);
  assert.equal(cannotTakeClient({ id: 'u', access: { unlimited: true } }, users, T0), 'not a trainer');
});

test('leaving a trainer makes a normal account that waits for the admin', () => {
  const c = { id: 'c', trainerId: 'pt', clientPaused: true };
  leaveTrainer(c, T0);
  assert.equal(c.trainerId, undefined);
  assert.equal(c.clientPaused, undefined);
  assert.deepEqual(accessOf(c, T0), { unlimited: false, legacy: false, until: iso(T0), expired: true, pending: true });
  assert.throws(() => leaveTrainer(c, T0), /no trainer/);
});

test('access-ending notices: a week before, in the last day, and a trainer in its grace days', () => {
  const N = Date.parse('2026-12-15T10:00:00Z');
  const at = days => ({ until: new Date(N + days * 864e5).toISOString() });
  assert.equal(expiryNotice({ id: 'u', access: at(10) }, N), null);
  const week = expiryNotice({ id: 'u', access: at(6) }, N);
  assert.equal(week.stage, 'soon');
  const day = expiryNotice({ id: 'u', access: at(0.5) }, N);
  assert.equal(day.stage, 'soon');
  assert.notEqual(week.key, day.key, 'the last-day notice is a second one');
  assert.equal(expiryNotice({ id: 'u', access: at(-1) }, N), null, 'an expired user sees the lock screen instead');
  const g = expiryNotice({ id: 't', role: 'trainer', access: at(-2) }, N);
  assert.equal(g.stage, 'grace');
  assert.equal(g.date, new Date(N + 5 * 864e5).toISOString());
  assert.equal(expiryNotice({ id: 't', role: 'trainer', access: at(-8) }, N), null);
  // A renewal moves the end date, so the count starts again.
  assert.notEqual(expiryNotice({ id: 'u', access: at(6) }, N).key, expiryNotice({ id: 'u', access: at(36) }, N + 30 * 864e5).key);
  for (const u of [{ id: 'a' }, { id: 'b', access: { unlimited: true } }, { id: 'c', trainerId: 't' },
    { id: 'd', access: { ...at(3), pending: true } }, { id: 'e', disabled: true, access: at(3) }])
    assert.equal(expiryNotice(u, N), null, u.id);
});
