import { describe, it, expect } from 'vitest'
import { lastPicks, switchEntry } from './alternatives.js'

const routine = { id: 'r1', ex: [{ id: 'A', sets: 3, reps: 10, alt: ['A2', 'A3'] }, { id: 'B', sets: 3, reps: 8 }] }
const set = (n, done = true) => Array.from({ length: n }, () => ({ w: 20, r: 10, done }))
const S = workouts => ({ workouts, routines: [routine], exWeights: {}, unit: 'kg' })

describe('lastPicks', () => {
  it('returns the alternative done in the last workout of the routine', () => {
    const st = S([
      { routineId: 'r1', start: 1, end: 2, entries: [{ id: 'A3', si: 0, sets: set(3) }] },
      { routineId: 'r1', start: 5, end: 6, entries: [{ id: 'A2', si: 0, sets: set(3) }, { id: 'B', si: 1, sets: set(3) }] },
      { routineId: 'other', start: 9, end: 10, entries: [{ id: 'A3', sets: set(3) }] },
    ])
    expect(lastPicks(st, routine)).toEqual({ 0: 'A2' })
  })
  it('is empty when the planned exercise was done, or nothing was', () => {
    expect(lastPicks(S([{ routineId: 'r1', end: 2, entries: [{ id: 'A', si: 0, sets: set(3) }] }]), routine)).toEqual({})
    expect(lastPicks(S([]), routine)).toEqual({})
    expect(lastPicks(S([{ routineId: 'r1', end: 2, entries: [{ id: 'A2', si: 0, sets: set(3, false) }] }]), routine)).toEqual({})
  })
  it('a slot switched midway keeps the exercise with more sets; older workouts match by exercise', () => {
    const st = S([{ routineId: 'r1', end: 2, entries: [{ id: 'A3', sets: set(2) }, { id: 'A', sets: set(1) }] }])
    expect(lastPicks(st, routine)).toEqual({ 0: 'A3' })
  })
  it('ignores an exercise that is no longer among the slot’s alternatives', () => {
    const st = S([{ routineId: 'r1', end: 2, entries: [{ id: 'Z', si: 0, sets: set(3) }] }])
    expect(lastPicks(st, routine)).toEqual({})
  })
  it('switching the fresh session keeps the planned exercise first', () => {
    const st = S([])
    const draft = { entries: [{ id: 'A', slotIdx: 0, opts: ['A', 'A2', 'A3'], target: { ...routine.ex[0] }, sets: set(3, false) }], cur: 0 }
    switchEntry(st, draft, 0, 'A2', routine)
    expect(draft.entries).toHaveLength(1)
    expect(draft.entries[0].id).toBe('A2')
    expect(draft.entries[0].opts[0]).toBe('A')
    expect(draft.entries[0].sets).toHaveLength(3)
  })
})
