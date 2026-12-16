import { describe, it, expect } from 'vitest'
import { routineIdOn, rotationOf, trainingWeekdays } from './schedule.js'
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
