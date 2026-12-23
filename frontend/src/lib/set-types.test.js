import { describe, it, expect } from 'vitest'
import { isWork, workoutVolume, lastEntryFor, bestWeightFor } from './history.js'
import { sessionsFor } from './progression.js'
import { fillFollowing } from './fill-sets.js'

const wu = (w, r) => ({ w, r, t: 'w', done: true })
const work = (w, r, t) => ({ w, r, done: true, ...(t ? { t } : {}) })
const S = {
  unit: 'kg', exWeights: {}, routines: [],
  workouts: [{ d: '2026-12-20', entries: [{ id: 'X', target: { sets: 3, reps: 5 }, sets: [wu(60, 5), wu(80, 3), work(100, 5), work(100, 5), work(100, 5, 'f')] }] }],
}

describe('warm-up sets', () => {
  it('are logged but are not work', () => {
    expect(isWork(wu(60, 5))).toBe(false)
    expect(isWork(work(100, 5, 'd'))).toBe(true)
    expect(isWork({ w: 100, r: 5, done: false })).toBe(false)
  })
  it('stay out of volume, last time and records', () => {
    expect(workoutVolume(S.workouts[0])).toBe(1500)
    expect(lastEntryFor(S, 'X').sets).toHaveLength(3)
    expect(bestWeightFor({ ...S, workouts: [{ d: '1', entries: [{ id: 'Y', sets: [wu(140, 1), work(100, 5)] }] }] }, 'Y')).toBe(100)
  })
  it('do not stop progression from reading the work sets as all hit', () => {
    const [s] = sessionsFor(S, 'X')
    expect(s.reps).toEqual([5, 5, 5])
    expect(s.ok).toBe(true)
  })
  it('neither fill nor are filled by the sets after them', () => {
    const sets = [{ w: 40, r: 8, t: 'w', done: true }, { w: 0, r: 0, done: false }]
    expect(fillFollowing(sets, 0)).toBe(0)
    const sets2 = [{ w: 100, r: 5, done: true }, { w: 0, r: 0, t: 'w', done: false }, { w: 0, r: 0, done: false }]
    fillFollowing(sets2, 0)
    expect(sets2[1].w).toBe(0)
    expect(sets2[2].w).toBe(100)
  })
})
