import { describe, it, expect } from 'vitest'
import { IDLE_MS, lastActivity, isIdle, resumeIdle, hasLogged } from './idle.js'

const H = 3600000, T0 = Date.parse('2026-12-18T18:00:00Z')

describe('idle workout', () => {
  it('counts from the last activity, or from the start', () => {
    expect(lastActivity({ start: T0 })).toBe(T0)
    expect(lastActivity({ start: T0, lastAt: T0 + H })).toBe(T0 + H)
    expect(isIdle({ start: T0 }, T0 + IDLE_MS)).toBe(false)
    expect(isIdle({ start: T0 }, T0 + IDLE_MS + 1)).toBe(true)
    expect(isIdle({ start: T0, lastAt: T0 + 2 * H }, T0 + 4 * H)).toBe(false)
    expect(isIdle(null)).toBe(false)
  })
  it('resuming takes the time away out of the clock', () => {
    const A = { start: T0, lastAt: T0 + 40 * 60000 }
    const now = T0 + 71 * H
    resumeIdle(A, now)
    expect(now - A.start).toBe(40 * 60000)        // 40 minutes trained, not 71 hours
    expect(A.lastAt).toBe(now)
    expect(isIdle(A, now + H)).toBe(false)
  })
  it('knows whether anything was logged', () => {
    expect(hasLogged({ entries: [{ sets: [{ done: false }] }] })).toBe(false)
    expect(hasLogged({ entries: [{ sets: [{ done: false }, { done: true }] }] })).toBe(true)
  })
})
