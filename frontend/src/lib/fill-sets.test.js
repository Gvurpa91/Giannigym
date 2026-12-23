import { describe, it, expect } from 'vitest'
import { fillFollowing } from './fill-sets.js'

describe('fillFollowing', () => {
  it('fills the later open sets left at 0 with the logged set', () => {
    const sets = [{ w: 40, r: 10, done: true }, { w: 0, r: 0, done: false }, { w: 0, r: 10, done: false }]
    expect(fillFollowing(sets, 0)).toBe(3)
    expect(sets.slice(1)).toEqual([{ w: 40, r: 10, done: false }, { w: 40, r: 10, done: false }])
  })
  it('keeps values already set, and sets logged or skipped', () => {
    const sets = [{ w: 40, r: 10, done: true }, { w: 35, r: 12, done: false }, { w: 0, r: 0, done: true }, { w: 0, r: 0, skip: true }]
    expect(fillFollowing(sets, 0)).toBe(0)
    expect(sets[1]).toEqual({ w: 35, r: 12, done: false })
    expect(sets[2].w).toBe(0)
    expect(sets[3].w).toBe(0)
  })
  it('only fills after the logged set, and copies nothing that is 0 itself', () => {
    const sets = [{ w: 0, r: 0, done: false }, { w: 0, r: 8, done: true }, { w: 0, r: 0, done: false }]
    fillFollowing(sets, 1)
    expect(sets[0]).toEqual({ w: 0, r: 0, done: false })
    expect(sets[2]).toEqual({ w: 0, r: 8, done: false })
  })
  it('uses the fields of timed and cardio sets', () => {
    const t = [{ sec: 45, w: 10, done: true }, { sec: 0, w: 0, done: false }]
    fillFollowing(t, 0, 'time')
    expect(t[1]).toEqual({ sec: 45, w: 10, done: false })
    const c = [{ min: 20, speed: 9, done: true }, { min: 0, speed: 0, done: false }]
    fillFollowing(c, 0, 'cardio')
    expect(c[1]).toEqual({ min: 20, speed: 9, done: false })
  })
})
