import { describe, it, expect } from 'vitest'
import { routineIdOn, rotationOf, trainingWeekdays, missedSession } from './schedule.js'
import { answerMissed } from './plans.js'
// The server's copy (the "workout today" reminder) must give the same answers.
import * as server from '../../../api/schedule.js'

// 2026-12-14 is a Monday.
const MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17', FRI = '2026-12-18'
const NEXT_MON = '2026-12-21', NEXT_WED = '2026-12-23'

const state = (over = {}) => ({
  routines: [
    { id: 'A', plan: 'p', ex: [] }, { id: 'B', plan: 'p', ex: [] },
    { id: 'X', plan: 'p', bonus: true, ex: [] },
    { id: 'T', pt: { by: 'Sara' }, ex: [] },
    { id: 'O', plan: 'other', ex: [] }
  ],
  plans: [{ id: 'p', mode: 'rotation', days: [1, 3, 5] }, { id: 'other', mode: 'fixed', days: [], week: {} }],
  activePlan: 'p', week: {}, dayPlan: {}, workouts: [],
  ...over
})
const both = (S, iso, today) => {
  const a = routineIdOn(S, iso, today), b = server.routineIdOn(S, iso, today)
  expect(b).toBe(a)
  return a
}

describe('rotation', () => {
  it('takes turns on the chosen days, starting from the first routine', () => {
    const S = state()
    expect([MON, TUE, WED, THU, FRI, NEXT_MON].map(d => both(S, d, MON))).toEqual(['A', null, 'B', null, 'A', 'B'])
  })
  it('carries on from the last routine actually done — a missed day is not skipped', () => {
    // A done on Monday, Wednesday missed: Friday is still B.
    const S = state({ workouts: [{ d: MON, routineId: 'A' }] })
    expect(both(S, WED, WED)).toBe('B')
    expect(both(S, FRI, THU)).toBe('B')
    expect(both(S, NEXT_MON, THU)).toBe('A')
  })
  it('a day already trained shows what was done, and the next days follow on from it', () => {
    const S = state({ workouts: [{ d: MON, routineId: 'B' }] })
    expect(both(S, MON, MON)).toBe('B')
    expect(both(S, WED, MON)).toBe('A')
    expect(both(S, FRI, MON)).toBe('B')
  })
  it('an extra session on a day off still moves the turn on', () => {
    const S = state({ workouts: [{ d: MON, routineId: 'A' }, { d: TUE, routineId: 'B' }] })
    expect(both(S, WED, WED)).toBe('A')
  })
  it('bonus routines, the trainer\'s and other plans\' routines are not in the turn', () => {
    expect(rotationOf(state()).seq).toEqual(['A', 'B'])
    const S = state({ workouts: [{ d: MON, routineId: 'X' }, { d: MON, routineId: 'T' }, { d: MON, routineId: 'O' }] })
    expect(both(S, WED, WED)).toBe('A')
  })
  it('a one-off change and the trainer\'s fixed day come first, and do not use up a turn', () => {
    const S = state({ week: { 3: 'T' }, dayPlan: { [MON]: 'rest' } })
    expect(both(S, MON, MON)).toBe(null)
    expect(both(S, WED, MON)).toBe('T')
    expect(both(S, FRI, MON)).toBe('A')        // Monday skipped and Wednesday the trainer's: still A
    expect(both(S, NEXT_MON, MON)).toBe('B')
  })
  it('nothing rotates without days, without routines, or when the plan is in fixed mode', () => {
    expect(both(state({ plans: [{ id: 'p', mode: 'rotation', days: [] }] }), MON, MON)).toBe(null)
    expect(both(state({ plans: [{ id: 'p', mode: 'fixed', days: [1] }], week: { 1: 'A' } }), MON, MON)).toBe('A')
    expect(both(state({ activePlan: null }), MON, MON)).toBe(null)
  })
  it('profiles from before plans read exactly as before', () => {
    const S = { routines: [{ id: 'A', ex: [] }], week: { 1: 'A' }, dayPlan: { [WED]: 'A' }, workouts: [] }
    expect([MON, TUE, WED].map(d => both(S, d, MON))).toEqual(['A', null, 'A'])
  })
  it('lists the weekdays with something planned', () => {
    expect(trainingWeekdays(state({ week: { 2: 'T' } }))).toEqual([1, 2, 3, 5])
    expect(server.trainingWeekdays(state({ week: { 2: 'T' } }))).toEqual([1, 2, 3, 5])
  })
  it('looks weeks ahead consistently', () => {
    const S = state()
    expect(both(S, NEXT_WED, MON)).toBe('A')     // A B A | B A
  })
})

describe('missed session', () => {
  const missed = (S, today) => {
    const a = missedSession(S, today), b = server.missedSession(S, today)
    expect(b).toEqual(a)
    return a
  }
  it('rotation: the session due on a training day that passed without a workout', () => {
    // A on Monday, nothing on Wednesday: on Thursday B is the missed one, and still today's turn.
    const S = state({ workouts: [{ d: MON, routineId: 'A' }] })
    expect(missed(S, THU)).toEqual({ d: WED, id: 'B' })
    expect(missed(S, WED)).toBe(null)                 // the day itself is not over yet
    expect(both(S, FRI, FRI)).toBe('B')               // the turn waits for it
  })
  it('asks nothing before the first workout, after training today, or once answered', () => {
    expect(missed(state(), THU)).toBe(null)
    expect(missed(state({ workouts: [{ d: MON, routineId: 'A' }, { d: THU, routineId: 'B' }] }), THU)).toBe(null)
    expect(missed(state({ workouts: [{ d: MON, routineId: 'A' }], missAck: WED }), THU)).toBe(null)
    // moved onto today by hand ("Change" on Home) without answering the prompt
    expect(missed(state({ workouts: [{ d: MON, routineId: 'A' }], dayPlan: { [THU]: 'B' } }), THU)).toBe(null)
  })
  it('skip moves the rotation on; doing it today puts it on today', () => {
    const S = state({ workouts: [{ d: MON, routineId: 'A' }] })
    const m = missed(S, THU)
    const skip = structuredClone(S)
    answerMissed(skip, m, THU, false)
    expect(missed(skip, THU)).toBe(null)
    expect(both(skip, FRI, THU)).toBe('A')            // B counted as done on Wednesday
    const doIt = structuredClone(S)
    answerMissed(doIt, m, THU, true)
    expect(doIt.dayPlan[THU]).toBe('B')               // Thursday is a rest day: B moves onto it
    expect(missed(doIt, THU)).toBe(null)
  })
  it('fixed days: the weekday\'s routine; skipping it changes nothing else', () => {
    const S = state({ plans: [{ id: 'p', mode: 'fixed', days: [] }], week: { 1: 'A', 3: 'B' }, workouts: [{ d: MON, routineId: 'A' }] })
    expect(missed(S, THU)).toEqual({ d: WED, id: 'B' })
    const skip = structuredClone(S)
    answerMissed(skip, missed(S, THU), THU, false)
    expect(skip.missAck).toBe(WED)
    expect(skip.plans[0].skips).toBe(undefined)
    expect(both(skip, NEXT_MON, THU)).toBe('A')
  })
})
