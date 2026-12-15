// Routines a trainer assigns: bundle validation (trainer-plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePlanBundle, LIMITS } from '../trainer-plan.js';

const r = (id, n = 2) => ({ id, name: 'R ' + id, emoji: 'dumbbell', ex: Array.from({ length: n }, (_, i) => ({ id: 'x' + i, sets: 3, reps: 10 })) });

test('a normal bundle passes, keeps its week and drops unknown top-level fields', () => {
  const b = validatePlanBundle({ opengym_plan: 1, routines: [r('a'), r('b')], customEx: [{ id: 'c1', n: 'My row', bp: 'back' }], week: { 1: 'a', 4: 'b', 6: '' }, secret: 1 });
  assert.deepEqual(b.week, { 1: 'a', 4: 'b' });
  assert.equal(b.routines.length, 2);
  assert.equal(b.secret, undefined);
  assert.equal(b.customEx.length, 1);
});

test('refuses empty, malformed or oversized plans', () => {
  assert.throws(() => validatePlanBundle(null), /routines/);
  assert.throws(() => validatePlanBundle({ routines: [] }), /at least one/);
  assert.throws(() => validatePlanBundle({ routines: [{ id: '../x', ex: [] }] }), /valid id/);
  assert.throws(() => validatePlanBundle({ routines: [r('a'), r('a')] }), /share an id/);
  assert.throws(() => validatePlanBundle({ routines: [{ id: 'a', ex: [{ sets: 3 }] }] }), /exercise/);
  assert.throws(() => validatePlanBundle({ routines: [r('a')], week: { 7: 'a' } }), /0 to 6/);
  assert.throws(() => validatePlanBundle({ routines: [r('a')], week: { 1: 'zzz' } }), /not in the plan/);
  assert.throws(() => validatePlanBundle({ routines: Array.from({ length: LIMITS.routines + 1 }, (_, i) => r('r' + i)) }), /at most/);
  assert.throws(() => validatePlanBundle({ routines: [r('a', LIMITS.exercises + 1)] }), /at most/);
  const big = { id: 'a', ex: Array.from({ length: 50 }, () => ({ id: 'x', note: 'y'.repeat(5000) })) };
  assert.throws(() => validatePlanBundle({ routines: [big] }), /too large/);
});
