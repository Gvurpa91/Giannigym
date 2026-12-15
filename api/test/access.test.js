// Credits and access time: the pure rules (access.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, accessOf, grant, undoGrant, applyInvite, creditTotal, creditsFor, roleOf } from '../access.js';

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
