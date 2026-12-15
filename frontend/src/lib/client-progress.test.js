import { describe, it, expect } from 'vitest'
import { progressSummary, topExercises, recentWorkouts, bodyweightPoints } from './client-progress.js'

const DAY = 86400000
const NOW = Date.parse('2026-12-15T12:00:00Z')
const iso = ms => new Date(ms).toISOString().slice(0, 10)
const wk = (daysAgo, entries, extra = {}) => ({ id: 'w' + daysAgo, d: iso(NOW - daysAgo * DAY), start: NOW - daysAgo * DAY, end: NOW - daysAgo * DAY + 3600000, name: 'A', entries, ...extra })
const set = (w, r, done = true) => ({ w, r, done })

const P = {
  total: 5,
  workouts: [
    wk(70, [{ id: 'sq', sets: [set(80, 5)] }]),
    wk(40, [{ id: 'sq', sets: [set(85, 5)] }, { id: 'bp', sets: [set(60, 8)] }]),
    wk(20, [{ id: 'sq', sets: [set(90, 5), set(100, 1, false)] }, { id: 'run', sets: [{ min: 20, speed: 9, done: true }] }]),
    wk(10, [{ id: 'sq', sets: [set(90, 6)] }, { id: 'bp', sets: [set(62.5, 8)] }]),
    wk(2, [{ id: 'bp', sets: [set(65, 6)] }, { id: 'plank', sets: [{ sec: 60, done: true }] }])
  ]
}

describe('client progress', () => {
  it('counts workouts in the last 30 days and the weekly average over 8 weeks', () => {
    const s = progressSummary(P, NOW)
    expect(s.last30).toBe(3)
    expect(s.perWeek).toBe(0.5)        // 4 workouts in 56 days
    expect(s.lastDate).toBe(iso(NOW - 2 * DAY))
    expect(s.total).toBe(5)
  })

  it('ranks exercises by sessions and leaves out cardio and timed holds', () => {
    const top = topExercises(P)
    expect(top.map(x => x.id)).toEqual(['sq', 'bp'])
    const sq = top[0]
    expect(sq.sessions).toBe(4)
    expect(sq.points.map(p => p.d)).toEqual([70, 40, 20, 10].map(d => iso(NOW - d * DAY)))
    // An unfinished heavy single does not count; the best is the finished 90 × 6.
    expect(sq.best.w).toBe(90)
    expect(sq.best.r).toBe(6)
    expect(sq.last.note).toBe('90 × 6')
  })

  it('lists recent workouts newest first with sets, volume and minutes', () => {
    const r = recentWorkouts(P, 2)
    expect(r.map(w => w.id)).toEqual(['w2', 'w10'])
    expect(r[1].sets).toBe(2)
    expect(r[1].volume).toBe(90 * 6 + 62.5 * 8)
    expect(r[0].min).toBe(60)
  })

  it('has no body weight points unless the client shares them', () => {
    expect(bodyweightPoints(P)).toEqual([])
    expect(bodyweightPoints({ body: { bodyweight: [{ d: '2026-12-01', w: 80 }, { d: '2026-12-08', w: 0 }] } }))
      .toEqual([{ t: Date.parse('2026-12-01'), y: 80, d: '2026-12-01' }])
  })
})
