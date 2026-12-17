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

test('a rotation plan keeps its days and bonus routines, and drops fixed weekdays', () => {
  const b = validatePlanBundle({ routines: [r('a'), r('b'), { ...r('x'), bonus: true }], plan: { mode: 'rotation', days: [5, 1, 1, 3] }, week: { 1: 'a' } });
  assert.deepEqual(b.plan, { mode: 'rotation', days: [1, 3, 5] });
  assert.deepEqual(b.week, {});
  assert.equal(b.routines[2].bonus, true);
  assert.equal(b.routines[0].bonus, undefined);
  assert.deepEqual(validatePlanBundle({ routines: [r('a')], plan: { mode: 'fixed', days: [1] }, week: { 1: 'a' } }).plan, { mode: 'fixed' });
});

test('a plan to send must be finished; a draft may not be', () => {
  assert.throws(() => validatePlanBundle({ routines: [r('a')], plan: { mode: 'rotation', days: [] } }), /days/);
  assert.throws(() => validatePlanBundle({ routines: [{ ...r('a'), bonus: true }] }), /not be a bonus/);
  assert.throws(() => validatePlanBundle({ routines: [r('a'), { ...r('x'), bonus: true }], week: { 1: 'x' } }), /bonus routine has no weekday/);
  assert.throws(() => validatePlanBundle({ routines: [r('a')], plan: { mode: 'weekly' } }), /rotation or fixed/);
  assert.throws(() => validatePlanBundle({ routines: [r('a')], plan: { mode: 'rotation', days: [7] } }), /0 to 6/);
  const d = validatePlanBundle({ routines: [], plan: { mode: 'rotation' } }, { draft: true });
  assert.deepEqual(d.plan, { mode: 'rotation', days: [] });
  assert.equal(validatePlanBundle({ routines: [{ ...r('x'), bonus: true }] }, { draft: true }).routines.length, 1);
});
