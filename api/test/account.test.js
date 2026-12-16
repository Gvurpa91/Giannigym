// Account deletion and passkey recovery rules (account.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deleteBlocker, purgeAccount, nameMatches, createRecovery, findRecovery, completeRecovery, RECOVERY_HOURS } from '../account.js';

const isAdmin = u => u.id === 'boss';
const mkDb = () => ({
  users: [{ id: 'boss', name: 'Boss' }, { id: 'pt', name: 'Sara', role: 'trainer' }, { id: 'c1', name: 'Marco', trainerId: 'pt' }, { id: 'u', name: 'Anna' }],
  creds: [{ id: 'k1', userId: 'u' }, { id: 'k2', userId: 'u' }, { id: 'k3', userId: 'c1' }],
  subs: [{ endpoint: 'e1', userId: 'u' }, { endpoint: 'e2', userId: 'c1' }],
  invites: [
    { code: 'A', createdBy: 'pt', trainerId: 'pt' },                 // unused, the trainer's
    { code: 'B', createdBy: 'pt', trainerId: 'pt', usedBy: 'c1' },   // spent: must stay
    { code: 'C', createdBy: 'boss', usedBy: 'u' }                    // spent by the deleted user: stays
  ],
  grants: [{ id: 'g1', userId: 'u', months: 3 }],
  recovery: []
});

test('admins and trainers with clients cannot be deleted; everyone else can', () => {
  const db = mkDb();
  assert.equal(deleteBlocker(db.users[0], db.users, isAdmin).code, 'admin');
  assert.equal(deleteBlocker(db.users[1], db.users, isAdmin).code, 'has_clients');
  assert.equal(deleteBlocker(db.users[2], db.users, isAdmin), null);
  assert.equal(deleteBlocker(db.users[3], db.users, isAdmin), null);
  db.users = db.users.filter(u => u.id !== 'c1');
  assert.equal(deleteBlocker(db.users[1], db.users, isAdmin), null, 'a trainer with no clients left can go');
});

test('purge removes the profile, passkeys, push, recovery and unused codes — and keeps the ledger and spent codes', () => {
  const db = mkDb();
  createRecovery(db, 'u', 'boss');
  assert.equal(purgeAccount(db, 'u'), 2);
  assert.ok(!db.users.some(u => u.id === 'u'));
  assert.deepEqual(db.creds.map(c => c.id), ['k3']);
  assert.deepEqual(db.subs.map(s => s.userId), ['c1']);
  assert.equal(db.recovery.length, 0);
  assert.deepEqual(db.invites.map(i => i.code), ['A', 'B', 'C']);
  assert.equal(db.grants.length, 1);
  db.users = db.users.filter(u => u.id !== 'c1');
  purgeAccount(db, 'pt');
  assert.deepEqual(db.invites.map(i => i.code), ['B', 'C'], "the trainer's unused code goes, the spent one stays");
});

test('the typed name confirms deletion, ignoring case and spaces', () => {
  assert.ok(nameMatches({ name: 'Marco Rossi' }, '  marco rossi '));
  assert.ok(!nameMatches({ name: 'Marco Rossi' }, 'Marco'));
  assert.ok(!nameMatches({ name: 'Marco' }, ''));
});

test('a recovery code works once, for 48 hours, and a new one replaces the old', () => {
  const db = mkDb(), now = Date.parse('2026-12-01T10:00:00Z');
  const a = createRecovery(db, 'u', 'boss', now);
  assert.match(a.code, /^[0-9A-F]{16}$/);
  assert.equal(findRecovery(db, a.code.toLowerCase().replace(/(.{4})/g, '$1-'), now)?.userId, 'u', 'typed with dashes and lowercase');
  assert.equal(findRecovery(db, a.code, now + RECOVERY_HOURS * 3600000 + 1), null, 'expired');
  const b = createRecovery(db, 'u', 'boss', now + 1000);
  assert.equal(findRecovery(db, a.code, now + 2000), null, 'the older code stops working');
  assert.equal(findRecovery(db, 'nope', now), null);
  const user = db.users.find(u => u.id === 'u');
  completeRecovery(db, findRecovery(db, b.code, now + 2000), user, { id: 'new', userId: 'u' });
  assert.equal(findRecovery(db, b.code, now + 3000), null, 'spent');
  assert.deepEqual(db.creds.filter(c => c.userId === 'u').map(c => c.id), ['new'], 'old passkeys replaced');
  assert.equal(user.sv, 1, 'every old session ends');
});
