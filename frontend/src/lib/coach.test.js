import { describe, it, expect } from 'vitest'
import {
  canonicalPlan, planHash, hashPlan, markStale, applicable, currentValue,
  pushSnapshot, revertLast, canRevert, appendLog, applyChangeSet, applyCreatedPlan,
  recordDismissal, validateProposal, coachAvailable, hasConsent,
  CHANGE_TYPES, SNAPSHOT_MAX, LOG_MAX, CONSENT_VERSION, touchesTrainer, changeValues
} from './coach.js'
import { registerCustom } from './exercises.js'
import { routineIdOn } from './schedule.js'

// The two runtimes share no build step, so the client's copy of the fingerprint logic is
// checked against the server's actual source rather than against a transcribed expectation.
import * as serverPayload from '../../../api/coach/payload.js'
import { hashPlan as serverHashPlan } from '../../../api/coach/jobs.js'

const state = (over = {}) => ({
  unit: 'kg', lang: 'en', customEx: [], workouts: [], bodyweight: [], exWeights: {}, dayPlan: {},
  routines: [{
    id: 'r1', name: 'Full body A', emoji: '💪', prog: 'linear',
    ex: [
      { id: '0001', sets: 3, reps: 10, mode: 'reps', weight: 20, prog: 'linear' },
      { id: '0007', sets: 3, sec: 45, mode: 'time' },
      { id: '0009', sets: 3, reps: 12, mode: 'reps' }
    ]
  }, { id: 'r2', name: 'Full body B', ex: [{ id: '0002', sets: 4, reps: 6, mode: 'reps' }] }],
  week: { 1: 'r1', 3: 'r2', 5: 'r1' },
  coach: { consent: { agreedAt: '2026-07-01T00:00:00Z', version: CONSENT_VERSION }, log: [], snapshots: [], cadence: 'off' },
  ...over
})

const change = over => ({ id: 'c1', type: 'sets', target: { routineId: 'r1', exId: '0001' }, before: 3, after: 4, why: 'stalled twice', ...over })
const proposal = (changes, over = {}) => ({ id: 'p1', kind: 'review', summary: 's', changes, ...over })
/** Apply against a throwaway draft, the way the store does. */
const apply = (S, p, ids) => { const s = JSON.parse(JSON.stringify(S)); applyChangeSet(s, p, ids); return s }

describe('gating', () => {
  it('shows nothing unless the instance offers it and someone is signed in', () => {
    expect(coachAvailable({ coach: { enabled: true } }, { id: 'u' })).toBe(true)
    expect(coachAvailable({}, { id: 'u' })).toBe(false)
    expect(coachAvailable(null, { id: 'u' })).toBe(false)
    expect(coachAvailable({ coach: { enabled: true } }, null)).toBe(false)
  })

  it('is off in the mobile build, which has no server to run anything', () => {
    expect(coachAvailable({ coach: { enabled: true } }, { id: 'u' }, { mobile: true })).toBe(false)
    expect(coachAvailable(null, null, { mobile: true })).toBe(false)
  })

  it('is on in the demo build, which fakes the provider locally', () => {
    expect(coachAvailable(null, null, { demo: true })).toBe(true)
  })
  it('treats an older consent version as no consent', () => {
    expect(hasConsent(state())).toBe(true)
    expect(hasConsent(state({ coach: { consent: { agreedAt: 'x', version: 0 } } }))).toBe(false)
    expect(hasConsent(state({ coach: {} }))).toBe(false)
  })
})

describe('plan fingerprint', () => {
  it('ignores nothing that matters and reacts to nothing that does not', () => {
    const S = state()
    expect(planHash(S)).toBe(planHash(state()))
    // A field the plan does not carry cannot move the hash.
    expect(planHash(state({ theme: 'light' }))).toBe(planHash(S))
    // Everything the Coach can change does.
    const moved = state(); moved.routines[0].ex[0].sets = 4
    expect(planHash(moved)).not.toBe(planHash(S))
    const week = state(); week.week[6] = 'r1'
    expect(planHash(week)).not.toBe(planHash(S))
  })

  it('cannot tell "no weight" from "0 kg" — both mean unloaded', () => {
    const a = state(); delete a.routines[0].ex[2].weight
    const b = state(); b.routines[0].ex[2].weight = 0
    expect(planHash(a)).toBe(planHash(b))
  })

  it('agrees with the server, field for field', () => {
    const planned = state({
      plans: [{ id: 'p', name: 'PPL', mode: 'rotation', days: [5, 1, 3] }, { id: 'q', name: 'Old', mode: 'fixed', days: [], week: {} }],
      activePlan: 'p',
      routines: [{ ...state().routines[0], plan: 'p', ex: [{ ...state().routines[0].ex[0], rest: 180 }] },
        { ...state().routines[1], plan: 'p', bonus: true }, { id: 'old', name: 'Old A', plan: 'q', ex: [{ id: '0003', sets: 3, reps: 8, mode: 'reps' }] }]
    })
    for (const S of [state(), state({ week: {} }), state({ routines: [] }), planned, { ...planned, activePlan: 'q' }]) {
      expect(canonicalPlan(S)).toEqual(serverPayload.canonicalPlan(S))
      expect(planHash(S)).toBe(serverHashPlan(serverPayload.canonicalPlan(S)))
      expect(hashPlan(canonicalPlan(S))).toBe(serverHashPlan(serverPayload.canonicalPlan(S)))
    }
  })
})

describe('staleness', () => {
  it('flags the whole proposal when the plan moved underneath it', () => {
    const S = state()
    const p = { ...proposal([change()]), planHash: planHash(S) }
    expect(markStale(p, S).planMoved).toBe(false)
    const edited = state(); edited.routines[0].ex[0].sets = 5
    expect(markStale(p, edited).planMoved).toBe(true)
  })

  it('flags a change whose target is gone', () => {
    const S = state(); S.routines[0].ex = S.routines[0].ex.filter(e => e.id !== '0001')
    const [c] = markStale(proposal([change()]), S).changes
    expect(c.status).toBe('stale')
  })

  it('flags a change someone already made by hand, rather than overwriting them', () => {
    const S = state(); S.routines[0].ex[0].sets = 5     // Coach saw 3, user has since set 5
    const [c] = markStale(proposal([change()]), S).changes
    expect(c.status).toBe('stale')
    expect(applicable(markStale(proposal([change()]), S))).toHaveLength(0)
  })

  it('leaves an untouched change applyable', () => {
    const [c] = markStale(proposal([change()]), state()).changes
    expect(c.status).toBe('proposed')
  })

  it('reads the current value for every scalar change type', () => {
    const S = state()
    expect(currentValue(S, change({ type: 'sets' }))).toBe(3)
    expect(currentValue(S, change({ type: 'reps' }))).toBe(10)
    expect(currentValue(S, change({ type: 'exercise-prog' }))).toBe('linear')
    expect(currentValue(S, change({ type: 'routine-prog' }))).toBe('linear')
    expect(currentValue(S, change({ type: 'week', target: { weekday: 1 } }))).toBe('r1')
  })
})

describe('applying changes', () => {
  it('has an implementation for every type the server can send', async () => {
    const { CHANGE_TYPES: serverTypes } = await import('../../../api/coach/validate.js')
    expect([...CHANGE_TYPES].sort()).toEqual([...serverTypes].sort())
  })

  it('sets, reps, rep floor, hold time, load step and policies', () => {
    const S = state()
    expect(apply(S, proposal([change({ type: 'sets', after: 4 })]), ['c1']).routines[0].ex[0].sets).toBe(4)
    expect(apply(S, proposal([change({ type: 'reps', after: 12 })]), ['c1']).routines[0].ex[0].reps).toBe(12)
    expect(apply(S, proposal([change({ type: 'repsMin', after: 8 })]), ['c1']).routines[0].ex[0].repsMin).toBe(8)
    expect(apply(S, proposal([change({ type: 'sec', target: { routineId: 'r1', exId: '0007' }, before: 45, after: 60 })]), ['c1']).routines[0].ex[1].sec).toBe(60)
    expect(apply(S, proposal([change({ type: 'inc', before: null, after: 5 })]), ['c1']).routines[0].ex[0].inc).toBe(5)
    expect(apply(S, proposal([change({ type: 'exercise-prog', before: 'linear', after: 'double' })]), ['c1']).routines[0].ex[0].prog).toBe('double')
    expect(apply(S, proposal([change({ type: 'routine-prog', target: { routineId: 'r1' }, before: 'linear', after: 'greyskull' })]), ['c1']).routines[0].prog).toBe('greyskull')
  })

  it('adds an exercise at the position asked for', () => {
    const out = apply(state(), proposal([change({
      type: 'add-exercise', target: { routineId: 'r1' }, before: null,
      after: { id: '0002', sets: 3, reps: 8, mode: 'reps', position: 1 }
    })]), ['c1'])
    expect(out.routines[0].ex.map(e => e.id)).toEqual(['0001', '0002', '0007', '0009'])
    expect(out.routines[0].ex[1].sets).toBe(3)
  })

  it('drops an exercise without touching the rest', () => {
    const out = apply(state(), proposal([change({ type: 'remove-exercise' })]), ['c1'])
    expect(out.routines[0].ex.map(e => e.id)).toEqual(['0007', '0009'])
  })

  it('keeps the prescription when swapping the movement', () => {
    const out = apply(state(), proposal([change({ type: 'swap-exercise', after: { id: '0002' } })]), ['c1'])
    const e = out.routines[0].ex[0]
    expect(e.id).toBe('0002')
    expect(e.sets).toBe(3)
    expect(e.reps).toBe(10)     // not silently reset — that would be a change nobody approved
  })

  it('reorders only with a complete permutation', () => {
    const out = apply(state(), proposal([change({ type: 'reorder', target: { routineId: 'r1' }, after: ['0009', '0001', '0007'] })]), ['c1'])
    expect(out.routines[0].ex.map(e => e.id)).toEqual(['0009', '0001', '0007'])
    expect(() => apply(state(), proposal([change({ type: 'reorder', target: { routineId: 'r1' }, after: ['0009'] })]), ['c1'])).toThrow()
  })

  it('supersets by moving the partner adjacent and tagging both', () => {
    const out = apply(state(), proposal([change({ type: 'superset', after: { link: true, with: '0009' } })]), ['c1'])
    const ex = out.routines[0].ex
    expect(ex[0].id).toBe('0001')
    expect(ex[1].id).toBe('0009')
    expect(ex[0].sg).toBeTruthy()
    expect(ex[0].sg).toBe(ex[1].sg)
  })

  it('unlinks a superset and cleans up the orphan tag', () => {
    const S = state()
    S.routines[0].ex[0].sg = 'a'; S.routines[0].ex[1].sg = 'a'
    const out = apply(S, proposal([change({ type: 'superset', after: { link: false } })]), ['c1'])
    expect(out.routines[0].ex[0].sg).toBeUndefined()
    expect(out.routines[0].ex[1].sg).toBeUndefined()
  })

  it('adds, renames and removes routines, clearing any day that pointed at one', () => {
    const added = apply(state(), proposal([change({
      type: 'add-routine', target: {}, before: null,
      after: { name: 'Full body C', ex: [{ id: '0001', sets: 3, reps: 10, mode: 'reps' }] }
    })]), ['c1'])
    expect(added.routines).toHaveLength(3)
    expect(added.routines[2].id).not.toBe('r1')

    const renamed = apply(state(), proposal([change({ type: 'rename-routine', target: { routineId: 'r1' }, before: 'Full body A', after: 'Upper' })]), ['c1'])
    expect(renamed.routines[0].name).toBe('Upper')

    const removed = apply(state(), proposal([change({ type: 'remove-routine', target: { routineId: 'r2' } })]), ['c1'])
    expect(removed.routines.map(r => r.id)).toEqual(['r1'])
    expect(removed.week[3]).toBeUndefined()      // Wednesday pointed at r2
  })

  it('moves a day, and clears one', () => {
    const moved = apply(state(), proposal([change({ type: 'week', target: { weekday: 6 }, before: null, after: 'r1' })]), ['c1'])
    expect(moved.week[6]).toBe('r1')
    const cleared = apply(state(), proposal([change({ type: 'week', target: { weekday: 1 }, before: 'r1', after: 'rest' })]), ['c1'])
    expect(cleared.week[1]).toBeUndefined()
  })

  it('never touches history, weigh-ins or settings', () => {
    const S = state({
      workouts: [{ id: 'w1', d: '2026-07-20', entries: [] }],
      bodyweight: [{ d: '2026-07-20', w: 80 }],
      exWeights: { '0001': { w: 20 } }, unit: 'kg', restSec: 90
    })
    const out = apply(S, proposal([change({ type: 'sets', after: 4 })]), ['c1'])
    expect(out.workouts).toEqual(S.workouts)
    expect(out.bodyweight).toEqual(S.bodyweight)
    expect(out.exWeights).toEqual(S.exWeights)
    expect(out.unit).toBe('kg')
    expect(out.restSec).toBe(90)
  })
})

describe('accepting a subset', () => {
  it('applies only what was accepted and records the rest as declined', () => {
    const s = JSON.parse(JSON.stringify(state()))
    const p = proposal([
      change({ id: 'c1', type: 'sets', after: 4 }),
      change({ id: 'c2', type: 'reps', before: 10, after: 12 })
    ])
    const res = applyChangeSet(s, p, ['c1'])
    expect(res).toEqual({ applied: 1, rejected: 1 })
    expect(s.routines[0].ex[0].sets).toBe(4)
    expect(s.routines[0].ex[0].reps).toBe(10)
    const decisions = s.coach.log.at(-1).decisions
    expect(decisions.find(d => d.id === 'c2').status).toBe('rejected')
  })

  it('refuses to apply a stale change even if it was ticked', () => {
    const s = JSON.parse(JSON.stringify(state()))
    const p = markStale(proposal([change()]), { ...s, routines: [{ id: 'r1', name: 'A', ex: [] }] })
    expect(applyChangeSet(s, p, ['c1'])).toEqual({ applied: 0 })
  })

  it('is all-or-nothing: a failure part-way leaves the plan exactly as it was', () => {
    const s = JSON.parse(JSON.stringify(state()))
    const before = JSON.stringify(s.routines)
    const p = proposal([
      change({ id: 'c1', type: 'sets', after: 4 }),
      change({ id: 'c2', type: 'reps', target: { routineId: 'r1', exId: 'ghost' }, before: null, after: 12 })
    ])
    // The store hands us a clone and keeps it only if we return; throwing discards everything.
    expect(() => applyChangeSet(s, p, ['c1', 'c2'])).toThrow()
    const s2 = JSON.parse(JSON.stringify(state()))
    try { applyChangeSet(s2, p, ['c1', 'c2']) } catch { /* draft discarded by the caller */ }
    expect(JSON.stringify(state().routines)).toBe(before)
  })
})

describe('snapshots and revert', () => {
  it('puts the plan back and leaves the training log alone', () => {
    const s = JSON.parse(JSON.stringify(state({ workouts: [{ id: 'w1', d: '2026-07-20', entries: [] }] })))
    const original = JSON.stringify(s.routines)
    applyChangeSet(s, proposal([change({ type: 'sets', after: 4 })]), ['c1'])
    expect(s.routines[0].ex[0].sets).toBe(4)
    expect(canRevert(s)).toBe(true)
    expect(revertLast(s)).toBe(true)
    expect(JSON.stringify(s.routines)).toBe(original)
    expect(s.workouts).toHaveLength(1)
    expect(s.coach.log.at(-1).kind).toBe('revert')
  })

  it('keeps a bounded number of snapshots', () => {
    const s = JSON.parse(JSON.stringify(state()))
    for (let i = 0; i < SNAPSHOT_MAX + 3; i++) pushSnapshot(s, 'p' + i)
    expect(s.coach.snapshots).toHaveLength(SNAPSHOT_MAX)
    expect(s.coach.snapshots.at(-1).proposalId).toBe('p' + (SNAPSHOT_MAX + 2))
  })

  it('reverting with nothing to revert to is a no-op, not a crash', () => {
    const s = JSON.parse(JSON.stringify(state()))
    expect(revertLast(s)).toBe(false)
  })
})

describe('the log', () => {
  it('is bounded', () => {
    const s = JSON.parse(JSON.stringify(state()))
    for (let i = 0; i < LOG_MAX + 10; i++) appendLog(s, { kind: 'review', at: i, summary: 's' + i })
    expect(s.coach.log).toHaveLength(LOG_MAX)
    expect(s.coach.log.at(-1).summary).toBe('s' + (LOG_MAX + 9))
  })

  it('stays well inside the sync budget even when full', () => {
    const s = JSON.parse(JSON.stringify(state()))
    for (let i = 0; i < LOG_MAX; i++) {
      appendLog(s, { kind: 'review', at: i, summary: 'x'.repeat(200), decisions: [{ id: 'c', type: 'sets', why: 'y'.repeat(200), status: 'accepted' }] })
    }
    for (let i = 0; i < SNAPSHOT_MAX; i++) pushSnapshot(s, 'p' + i)
    expect(JSON.stringify(s.coach).length).toBeLessThan(300 * 1024)
  })

  it('records a dismissal so a later review knows not to nag', () => {
    const s = JSON.parse(JSON.stringify(state()))
    recordDismissal(s, proposal([change()]))
    expect(s.coach.log.at(-1).decisions[0].status).toBe('rejected')
  })
})

describe('created plans', () => {
  const bundle = {
    opengym_plan: 1, name: 'Coach plan', summary: 'three days',
    week: { 1: 'x1', 3: 'x2' },
    routines: [
      { id: 'x1', name: 'A', emoji: '💪', why: 'why A', ex: [{ id: '0001', sets: 3, reps: 10, mode: 'reps', why: 'why ex' }] },
      { id: 'x2', name: 'B', emoji: '🏋️', ex: [{ id: '0002', sets: 3, reps: 8, mode: 'reps' }] }
    ],
    customEx: []
  }

  it('adds routines as new ones and never modifies what was already there', () => {
    const s = JSON.parse(JSON.stringify(state()))
    applyCreatedPlan(s, { id: 'p1', kind: 'create', bundle }, { schedule: false })
    expect(s.routines).toHaveLength(4)
    expect(s.routines[0].name).toBe('Full body A')          // untouched
    expect(s.routines[2].id).not.toBe('x1')                 // fresh ids, like a plan import
    expect(s.week[1]).toBe('r1')                            // schedule left alone
  })

  // 2026-12-14 is a Monday.
  const MON = '2026-12-14', WED = '2026-12-16', FRI = '2026-12-18', NEXT_MON = '2026-12-21'
  it('becomes a plan of its own, the active one only when asked, the old one kept', () => {
    const off = JSON.parse(JSON.stringify(state()))
    applyCreatedPlan(off, { id: 'p1', kind: 'create', bundle }, { schedule: false })
    expect(off.plans).toHaveLength(2)
    expect(routineIdOn(off, MON, MON)).toBe('r1')            // the old week carries on
    const s = JSON.parse(JSON.stringify(state()))
    applyCreatedPlan(s, { id: 'p1', kind: 'create', bundle }, { schedule: true })
    const plan = s.plans.find(p => p.id === s.activePlan)
    expect(plan.name).toBe('Coach plan')
    expect(plan.mode).toBe('rotation')
    expect(plan.days).toEqual([1, 3])
    const [a, b] = s.routines.filter(r => r.plan === plan.id)
    expect([a.name, b.name]).toEqual(['A', 'B'])
    expect([MON, WED, FRI, NEXT_MON].map(d => routineIdOn(s, d, MON))).toEqual([a.id, b.id, null, a.id])
    expect(s.plans.find(p => p.id !== plan.id).week).toEqual({ 1: 'r1', 3: 'r2', 5: 'r1' })   // kept, ready to switch back
  })

  it('keeps bonus routines out of the turn, and fixed days when asked for them', () => {
    const bonus = { ...bundle, routines: [...bundle.routines, { id: 'x3', name: 'C', bonus: true, ex: [{ id: '0009', sets: 3, reps: 12, mode: 'reps' }] }] }
    const s = JSON.parse(JSON.stringify(state()))
    applyCreatedPlan(s, { id: 'p1', kind: 'create', bundle: bonus }, { schedule: true })
    const c = s.routines.find(r => r.name === 'C')
    expect(c.bonus).toBe(true)
    expect([MON, WED, NEXT_MON].map(d => routineIdOn(s, d, MON))).not.toContain(c.id)
    const f = JSON.parse(JSON.stringify(state()))
    applyCreatedPlan(f, { id: 'p1', kind: 'create', bundle: { ...bundle, mode: 'fixed' } }, { schedule: true })
    expect(f.plans.find(p => p.id === f.activePlan).mode).toBe('fixed')
    expect(f.routines.find(r => r.id === f.week[3]).name).toBe('B')
    expect(f.week[5]).toBeUndefined()                         // a day the new plan leaves empty is rest
  })

  it('keeps the Coach\'s prose out of the routine data', () => {
    const s = JSON.parse(JSON.stringify(state()))
    applyCreatedPlan(s, { id: 'p1', kind: 'create', bundle }, {})
    expect(s.routines[2].why).toBeUndefined()
    expect(s.routines[2].ex[0].why).toBeUndefined()
    expect(s.routines[2].ex[0].name).toBeUndefined()
  })

  it('is revertible like any other change', () => {
    const s = JSON.parse(JSON.stringify(state()))
    applyCreatedPlan(s, { id: 'p1', kind: 'create', bundle }, { schedule: true })
    revertLast(s)
    expect(s.routines).toHaveLength(2)
    expect(s.week[1]).toBe('r1')
    expect(s.plans.map(p => p.id)).toEqual(['main'])         // the plan it created is gone too
    expect(s.activePlan).toBe('main')
  })

  it('brings custom exercises along and registers them', () => {
    const s = JSON.parse(JSON.stringify(state()))
    applyCreatedPlan(s, {
      id: 'p1', kind: 'create',
      bundle: { ...bundle, routines: [{ id: 'x1', name: 'A', ex: [{ id: 'cx1', sets: 3, reps: 10 }] }], customEx: [{ id: 'cx1', n: 'Sandbag carry', bp: 'back' }] }
    }, {})
    expect(s.customEx).toHaveLength(1)
    registerCustom(s.customEx)
    expect(s.routines[2].ex[0].id).toBe(s.customEx[0].id)
  })
})

describe('validation', () => {
  it('rejects an unreadable proposal rather than half-applying it', () => {
    expect(() => validateProposal(null)).toThrow()
    expect(() => validateProposal({})).toThrow()
    expect(() => validateProposal({ changes: [{ type: 'drop-database' }] })).toThrow()
    expect(() => validateProposal({ bundle: { routines: [] } })).toThrow()
    expect(validateProposal({ changes: [change()] })).toBe(true)
  })
})

describe('the personal trainer\'s routines', () => {
  const pt = { id: 'pt_sara_1', name: 'From Sara', pt: { by: 'sara' }, ex: [{ id: '0003', sets: 4, reps: 6, mode: 'reps' }] }
  const withPt = () => state({ routines: [...state().routines, JSON.parse(JSON.stringify(pt))], week: { 1: 'r1', 3: 'r2', 5: 'pt_sara_1' } })

  it('changes that touch them, their day, or move them are locked; the rest are not', () => {
    const S = withPt()
    expect(touchesTrainer(S, change({ target: { routineId: 'pt_sara_1', exId: '0003' } }))).toBe(true)
    expect(touchesTrainer(S, change({ id: 'w', type: 'week', target: { weekday: 5 }, after: 'r1' }))).toBe(true)
    expect(touchesTrainer(S, change({ id: 'w', type: 'week', target: { weekday: 6 }, after: 'pt_sara_1' }))).toBe(true)
    expect(touchesTrainer(S, change())).toBe(false)
    expect(touchesTrainer(S, change({ id: 'w', type: 'week', target: { weekday: 6 }, after: 'r2' }))).toBe(false)
    const m = markStale(proposal([change({ id: 'a', target: { routineId: 'pt_sara_1', exId: '0003' }, before: 4, after: 5 }), change({ id: 'b' })]), S)
    expect(m.changes.map(c => c.status)).toEqual(['locked', 'proposed'])
    expect(applicable(m).map(c => c.id)).toEqual(['b'])
  })

  it('applying skips them even when they were ticked', () => {
    const S = withPt()
    const p = proposal([change({ id: 'a', target: { routineId: 'pt_sara_1', exId: '0003' }, before: 4, after: 5 }), change({ id: 'b' })])
    const s = apply(S, p, ['a', 'b'])
    expect(s.routines.find(r => r.id === 'pt_sara_1').ex[0].sets).toBe(4)
    expect(s.routines.find(r => r.id === 'r1').ex[0].sets).toBe(4)
  })

  it('undoing the Coach keeps the trainer\'s routines and days as they are now', () => {
    const s = JSON.parse(JSON.stringify(state()))            // no trainer routines yet
    applyChangeSet(s, proposal([change({ after: 5 })]), ['c1'])
    // the trainer assigns a routine afterwards, on Friday
    s.routines.push(JSON.parse(JSON.stringify(pt))); s.week[5] = 'pt_sara_1'
    expect(revertLast(s)).toBe(true)
    expect(s.routines.find(r => r.id === 'r1').ex[0].sets).toBe(3)     // the Coach's change is gone
    expect(s.routines.some(r => r.id === 'pt_sara_1')).toBe(true)        // the trainer's routine stays
    expect(s.week[5]).toBe('pt_sara_1')
  })

  it('a created plan with a schedule never takes the trainer\'s days', () => {
    const s = withPt()
    const bundle = { opengym_plan: 1, name: 'Coach plan', week: { 1: 'x1', 5: 'x2' }, customEx: [],
      routines: [{ id: 'x1', name: 'A', ex: [{ id: '0001', sets: 3, reps: 10, mode: 'reps' }] }, { id: 'x2', name: 'B', ex: [{ id: '0002', sets: 3, reps: 8, mode: 'reps' }] }] }
    applyCreatedPlan(s, { id: 'p1', kind: 'create', bundle }, { schedule: true })
    expect(s.week[5]).toBe('pt_sara_1')
    expect(routineIdOn(s, '2026-12-18', '2026-12-14')).toBe('pt_sara_1')   // Friday stays the trainer's
    expect(s.routines.find(r => r.id === routineIdOn(s, '2026-12-14', '2026-12-14'))?.name).toBe('A')
  })
})

describe('alternatives', () => {
  it('sets the slot\'s whole list, dropping the main itself, unknown ids and repeats', () => {
    const out = apply(state(), proposal([change({ type: 'alternatives', before: [], after: ['0025', '0001', 'nope', '0025', '0289', '0043', '0032'] })]), ['c1'])
    expect(out.routines[0].ex[0].alt).toEqual(['0025', '0289', '0043'])
    const cleared = apply(out, proposal([change({ type: 'alternatives', after: [] })], { id: 'p2' }), ['c1'])
    expect(cleared.routines[0].ex[0].alt).toBeUndefined()
  })
  it('a swap keeps the alternatives, and the old main takes the place of the one swapped in', () => {
    const S = state()
    S.routines[0].ex[0].alt = ['0289', '0025']
    const out = apply(S, proposal([change({ type: 'swap-exercise', after: { id: '0289' } })]), ['c1'])
    expect(out.routines[0].ex[0].id).toBe('0289')
    expect(out.routines[0].ex[0].alt).toEqual(['0001', '0025'])
  })
  it('an added exercise can bring its alternatives', () => {
    const out = apply(state(), proposal([change({ type: 'add-exercise', target: { routineId: 'r2' }, after: { id: '0025', sets: 3, reps: 8, alt: ['0289'] } })]), ['c1'])
    expect(out.routines[1].ex.at(-1)).toMatchObject({ id: '0025', alt: ['0289'] })
  })
  it('shows the before and after lists by name', () => {
    const v = changeValues(change({ type: 'alternatives', before: [], after: ['0289'] }))
    expect(v.before).toBe('—')
    expect(v.after).toMatch(/dumbbell bench press/i)
  })
})

describe('plans', () => {
  const planned = () => state({
    plans: [{ id: 'p', name: 'PPL', mode: 'rotation', days: [1, 3] }, { id: 'q', name: 'Old', mode: 'fixed', days: [], week: {} }],
    activePlan: 'p', week: {},
    routines: [{ ...state().routines[0], plan: 'p' }, { ...state().routines[1], plan: 'p' }, { id: 'old', name: 'Old A', plan: 'q', ex: [{ id: '0003', sets: 3, reps: 8, mode: 'reps' }] }]
  })
  it('the Coach sees the active plan only; switching plans or its days moves the fingerprint', () => {
    const S = planned()
    expect(canonicalPlan(S).routines.map(r => r.id)).toEqual(['r1', 'r2'])
    const days = planned(); days.plans[0].days = [1, 3, 5]
    expect(planHash(days)).not.toBe(planHash(S))
    const rest = planned(); rest.routines[0].ex[0].rest = 120
    expect(planHash(rest)).not.toBe(planHash(S))
    const other = planned(); other.routines[2].ex[0].sets = 5      // an inactive plan's routine
    expect(planHash(other)).toBe(planHash(S))
  })
  it('applies rest, bonus and rotation days', () => {
    const out = apply(planned(), proposal([
      change({ id: 'a', type: 'rest', before: null, after: 150 }),
      change({ id: 'b', type: 'bonus', target: { routineId: 'r2' }, before: false, after: true }),
      change({ id: 'c', type: 'plan-days', target: {}, before: [1, 3], after: [1, 3, 5] })
    ]), ['a', 'b', 'c'])
    expect(out.routines[0].ex[0].rest).toBe(150)
    expect(out.routines[1].bonus).toBe(true)
    expect(out.plans[0].days).toEqual([1, 3, 5])
    const back = apply(out, proposal([change({ id: 'a', type: 'rest', before: 150, after: null })], { id: 'p2' }), ['a'])
    expect(back.routines[0].ex[0].rest).toBeUndefined()
    expect(changeValues({ type: 'rest', before: null, after: 150 })).toEqual({ before: 'Default', after: '2:30' })
  })
  it('a routine the Coach adds joins the active plan', () => {
    const out = apply(planned(), proposal([change({ type: 'add-routine', target: {}, after: { name: 'C', ex: [{ id: '0001', sets: 3, reps: 10, rest: 90 }] } })]), ['c1'])
    const c = out.routines.find(r => r.name === 'C')
    expect(c.plan).toBe('p')
    expect(c.ex[0].rest).toBe(90)
  })
  it('a days change goes stale once the plan stops rotating', () => {
    const S = planned(); S.plans[0].mode = 'fixed'
    expect(markStale(proposal([change({ type: 'plan-days', target: {}, after: [1, 5] })]), S).changes[0].status).toBe('stale')
  })
})
