import { describe, it, expect } from 'vitest'
import { PROGRAMS, programByKey, daysOf, programToPlanFile } from './programs.js'
import { EXIDX } from './exercises.js'
import { GOALS, EXPERIENCE } from './program-builder.js'
import { parsePlan, mergePlan } from './plan-share.js'
import { MAX_ALT } from './alternatives.js'
import it_ from '../locales/it.js'

const all = PROGRAMS.flatMap(p => p.routines.flatMap(r => r.ex.map(e => ({ p, r, e }))))

describe('ready-made programs', () => {
  it('have unique keys, a known goal and level, and sources', () => {
    expect(new Set(PROGRAMS.map(p => p.key)).size).toBe(PROGRAMS.length)
    PROGRAMS.forEach(p => {
      expect(GOALS).toContain(p.goal)
      expect(EXPERIENCE).toContain(p.level)
      expect(p.refs.length).toBeGreaterThan(0)
      expect(programByKey(p.key)).toBe(p)
    })
  })

  it('cover every goal the builder knows', () => {
    GOALS.forEach(g => expect(PROGRAMS.some(p => p.goal === g)).toBe(true))
  })

  it('schedule every routine on a real weekday, and only routines that exist', () => {
    PROGRAMS.forEach(p => {
      const keys = p.routines.map(r => r.key)
      Object.entries(p.week).forEach(([d, k]) => {
        expect(+d).toBeGreaterThanOrEqual(0); expect(+d).toBeLessThanOrEqual(6)
        expect(keys).toContain(k)
      })
      keys.forEach(k => expect(Object.values(p.week)).toContain(k))
      expect(daysOf(p)).toBe(Object.keys(p.week).length)
    })
  })

  it('use only exercises and alternatives that exist in the library', () => {
    all.forEach(({ p, r, e }) => {
      expect(EXIDX[e.id], `${p.key}/${r.key} ${e.id}`).toBeTruthy()
      ;(e.alt || []).forEach(a => expect(EXIDX[a], `${p.key}/${r.key} alt ${a}`).toBeTruthy())
    })
  })

  it('give at most 3 distinct alternatives, never the exercise itself', () => {
    all.forEach(({ e }) => {
      const alt = e.alt || []
      expect(alt.length).toBeLessThanOrEqual(MAX_ALT)
      expect(new Set(alt).size).toBe(alt.length)
      expect(alt).not.toContain(e.id)
    })
  })

  it('never repeat an exercise inside one session', () => {
    PROGRAMS.forEach(p => p.routines.forEach(r => {
      const ids = r.ex.map(e => e.id)
      expect(new Set(ids).size, `${p.key}/${r.key}`).toBe(ids.length)
    }))
  })

  it('have valid rep schemes', () => {
    all.forEach(({ e }) => {
      expect(e.sets).toBeGreaterThan(0)
      if (e.mode === 'cardio') { expect(e.min).toBeGreaterThan(0); return }
      if (e.mode === 'time') { expect(e.sec).toBeGreaterThan(0); return }
      expect(e.reps).toBeGreaterThan(0)
      if (e.prog === 'double') expect(e.repsMin).toBeLessThan(e.reps)
    })
  })

  it('pair superset partners next to each other, two at a time', () => {
    PROGRAMS.forEach(p => p.routines.forEach(r => {
      const groups = {}
      r.ex.forEach((e, i) => { if (e.sg) (groups[e.sg] = groups[e.sg] || []).push(i) })
      Object.values(groups).forEach(ix => { expect(ix.length).toBe(2); expect(ix[1] - ix[0]).toBe(1) })
    }))
  })

  it('have every text translated (Italian checked; check-locales keeps the rest in sync)', () => {
    PROGRAMS.forEach(p => {
      ;[p.name, p.summary, p.evidence, ...p.routines.map(r => r.name)].forEach(s => expect(it_[s], s).toBeTruthy())
    })
    ;['Beginner', 'Intermediate', 'Advanced'].forEach(s => expect(it_[s], s).toBeTruthy())
  })

  it('import as a plan with nothing dropped, alternatives and schedule kept', () => {
    PROGRAMS.forEach(p => {
      const parsed = parsePlan(programToPlanFile(p))
      expect(parsed.dropped).toBe(0)
      expect(parsed.routineCount).toBe(p.routines.length)
      const s = { routines: [], week: {}, customEx: [] }
      mergePlan(s, parsed, { schedule: true })
      expect(Object.keys(s.week).length).toBe(daysOf(p))
      const altCount = p.routines.reduce((n, r) => n + r.ex.filter(e => e.alt).length, 0)
      expect(s.routines.reduce((n, r) => n + r.ex.filter(e => e.alt?.length).length, 0)).toBe(altCount)
      Object.values(s.week).forEach(id => expect(s.routines.some(r => r.id === id)).toBe(true))
    })
  })

  it('does not share arrays with the program definition', () => {
    const p = PROGRAMS[0]
    const file = programToPlanFile(p)
    file.routines[0].ex[0].alt.push('9999')
    expect(p.routines[0].ex[0].alt).not.toContain('9999')
  })
})
