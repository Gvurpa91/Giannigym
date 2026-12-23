import { describe, it, expect } from 'vitest'
import { removeFromSession, removableSlot, sessionSnapshot, restoreSession, removeFromRoutine, doneCount } from './remove-exercise.js'
import { liveUnits } from './alternatives.js'
import { supersetUnits } from './history.js'

const sets = (done, total = 3) => Array.from({ length: total }, (_, i) => ({ w: 20, r: 10, done: i < done }))
const state = () => {
  const routine = { id: 'r1', name: 'Gambe', ex: [{ id: 'A' }, { id: 'B', sg: 'g' }, { id: 'C', sg: 'g' }, { id: 'D' }] }
  const A = {
    id: 'w1', routineId: 'r1', cur: 0,
    entries: [
      { id: 'A', slotIdx: 0, sets: sets(2) },
      { id: 'B', slotIdx: 1, sg: 'g', sets: sets(0) },
      { id: 'C', slotIdx: 2, sg: 'g', sets: sets(0) },
      { id: 'D', slotIdx: 3, sets: sets(0) },
    ],
  }
  return { S: { routines: [routine], active: A }, A, routine }
}

describe('removeFromSession', () => {
  it('keeps the logged sets as a finished part, out of play, and moves to the next exercise', () => {
    const { S, A, routine } = state()
    const next = removeFromSession(S, A, 0, { keepSets: true })
    expect(A.entries.map(e => e.id)).toEqual(['A', 'B', 'C', 'D'])
    expect(A.entries[0]).toMatchObject({ id: 'A', removed: true })
    expect(doneCount(A.entries[0])).toBe(2)
    expect(A.entries[0].sets).toHaveLength(2)
    expect(next).toBe(1)
    expect(A.cur).toBe(1)
    expect(liveUnits(A.entries, supersetUnits(A.entries)).map(u => u.map(i => A.entries[i].id))).toEqual([['B', 'C'], ['D']])
    expect(routine.ex).toHaveLength(4)          // the routine is untouched
  })

  it('drops the entry entirely when its sets go too, or when nothing was logged', () => {
    const { S, A } = state()
    removeFromSession(S, A, 0, { keepSets: false })
    expect(A.entries.map(e => e.id)).toEqual(['B', 'C', 'D'])
    removeFromSession(S, A, 2, { keepSets: true })
    expect(A.entries.map(e => e.id)).toEqual(['B', 'C'])
    expect(A.cur).toBe(1)                          // nothing after it: the one before
  })

  it('takes a superset member out of the superset, keeping its logged part after the group', () => {
    const { S, A } = state()
    A.entries[1].sets = sets(1)
    removeFromSession(S, A, 1, { keepSets: true })
    expect(A.entries.map(e => e.id)).toEqual(['A', 'C', 'B', 'D'])
    expect(A.entries[1].sg).toBeUndefined()        // C is alone now
    expect(A.entries[2]).toMatchObject({ id: 'B', removed: true })
    expect(A.entries[2].sg).toBeUndefined()
    expect(A.cur).toBe(1)
  })

  it('also removes the slot from the routine when asked, and the other slots follow', () => {
    const { S, A, routine } = state()
    removeFromSession(S, A, 1, { keepSets: false, fromRoutine: true })
    expect(routine.ex.map(c => c.id)).toEqual(['A', 'C', 'D'])
    expect(routine.ex[1].sg).toBeUndefined()
    expect(A.entries.map(e => [e.id, e.slotIdx])).toEqual([['A', 0], ['C', 1], ['D', 2]])
  })

  it('never edits a routine assigned by a trainer', () => {
    const { S, A, routine } = state()
    routine.pt = { by: 'Sara' }
    expect(removableSlot(S, A, A.entries[0])).toBeNull()
    removeFromSession(S, A, 0, { keepSets: false, fromRoutine: true })
    expect(routine.ex).toHaveLength(4)
  })

  it('has no routine slot for an exercise added during the workout', () => {
    const { S, A } = state()
    A.entries.push({ id: 'Z', sets: sets(0) })
    expect(removableSlot(S, A, A.entries[4])).toBeNull()
  })

  it('undo puts the session and the routine back', () => {
    const { S, A, routine } = state()
    const snap = sessionSnapshot(S, A)
    removeFromSession(S, A, 3, { keepSets: false, fromRoutine: true })
    restoreSession(S, snap)
    expect(S.active.entries.map(e => e.id)).toEqual(['A', 'B', 'C', 'D'])
    expect(S.active.cur).toBe(0)
    expect(S.routines[0].ex.map(c => c.id)).toEqual(['A', 'B', 'C', 'D'])
    expect(routine).toBe(S.routines[0])
  })
})

describe('removeFromRoutine', () => {
  it('removes one exercise, tidies the superset and returns the list as it was', () => {
    const ex = [{ id: 'A' }, { id: 'B', sg: 'g' }, { id: 'C', sg: 'g' }]
    const snap = removeFromRoutine(ex, 2)
    expect(ex).toEqual([{ id: 'A' }, { id: 'B' }])
    expect(snap.map(c => c.id)).toEqual(['A', 'B', 'C'])
    expect(snap[1].sg).toBe('g')
  })
})
