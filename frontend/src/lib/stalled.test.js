import { describe, it, expect } from 'vitest'
import { stalledLifts, STALL_DAYS } from './stalled.js'
import * as server from '../../../api/stalled.js'

const TODAY = '2026-12-18'
const back = n => { const d = new Date(TODAY + 'T12:00:00'); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }
const set = (w, r, done = true) => ({ w, r, done })
const W = (daysAgo, id, sets) => ({ d: back(daysAgo), entries: [{ id, sets }] })
// Squat: best 100 × 5 four weeks ago, then three sessions that do not beat it.
const flat = [W(45, 'sq', [set(95, 5)]), W(28, 'sq', [set(100, 5)]), W(21, 'sq', [set(100, 4)]), W(14, 'sq', [set(97.5, 5)]), W(3, 'sq', [set(100, 5)])]

describe('stalled lifts', () => {
  it('finds a lift whose best is three weeks old, with sessions since that did not beat it', () => {
    expect(stalledLifts(flat, TODAY)).toEqual([{ id: 'sq', w: 100, since: back(28), weeks: 4 }])
  })

  it('does not flag a lift that keeps moving, by weight or by reps', () => {
    const up = [...flat.slice(0, 4), W(3, 'sq', [set(100, 6)])]
    expect(stalledLifts(up, TODAY)).toEqual([])
  })

  it('needs enough sessions, a recent one, and two since the best', () => {
    expect(stalledLifts(flat.slice(1), TODAY).length).toBe(1)                    // 4 sessions are enough
    expect(stalledLifts(flat.slice(2), TODAY)).toEqual([])                       // 3 sessions
    expect(stalledLifts(flat.slice(0, 4), TODAY.replace('18', '30'))).toEqual([]) // nothing in the last 2 weeks
    const late = [W(60, 'sq', [set(90, 5)]), W(50, 'sq', [set(92, 5)]), W(40, 'sq', [set(95, 5)]), W(25, 'sq', [set(100, 5)]), W(3, 'sq', [set(100, 5)])]
    expect(stalledLifts(late, TODAY)).toEqual([])                                // one session since the best
  })

  it('counts completed sets only, and forgets records older than 12 weeks', () => {
    const undone = flat.map((w, i) => i === 4 ? W(3, 'sq', [set(120, 5, false), set(100, 5)]) : w)
    expect(stalledLifts(undone, TODAY).map(x => x.id)).toEqual(['sq'])
    const old = [W(100, 'sq', [set(140, 5)]), ...flat]
    expect(stalledLifts(old, TODAY)[0].w).toBe(100)
  })

  it('leaves out exercises without a load', () => {
    const plank = flat.map(w => ({ ...w, entries: [{ id: 'pl', sets: [{ sec: 45, done: true }] }] }))
    expect(stalledLifts(plank, TODAY)).toEqual([])
  })

  it('gives the same answers on the server', () => {
    for (const ws of [flat, flat.slice(2), [...flat.slice(0, 4), W(3, 'sq', [set(100, 6)])]]) {
      expect(server.stalledLifts(ws, TODAY)).toEqual(stalledLifts(ws, TODAY))
    }
    expect(server.STALL_DAYS).toBe(STALL_DAYS)
  })
})
