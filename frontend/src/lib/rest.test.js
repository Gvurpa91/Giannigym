import { describe, it, expect } from 'vitest'
import { restOf, suggestedRest, validRest, REST_CHOICES } from './rest.js'
import { buildPlanBundle, parsePlan, mergePlan } from './plan-share.js'
import { PROGRAMS, programToPlanFile } from './programs.js'
import { exLine } from './history.js'
import { EXDB } from './exercises.js'

describe('rest per exercise', () => {
  it('uses the exercise rest when it has one, the profile rest otherwise', () => {
    expect(restOf({ restSec: 90 }, { rest: 180 })).toBe(180)
    expect(restOf({ restSec: 90 }, { reps: 10 })).toBe(90)
    expect(restOf({ restSec: 150 }, undefined)).toBe(150)
    expect(restOf({}, {})).toBe(90)
    // nonsense in a hand-edited plan file falls back instead of starting a 0 s or 2 h timer
    expect(restOf({ restSec: 90 }, { rest: 0 })).toBe(90)
    expect(restOf({ restSec: 90 }, { rest: 7200 })).toBe(90)
    expect(restOf({ restSec: 90 }, { rest: '120' })).toBe(90)
  })

  it('suggests longer rest for heavier work', () => {
    expect(suggestedRest({ mode: 'reps', reps: 5 })).toBe(180)
    expect(suggestedRest({ mode: 'reps', reps: 8 })).toBe(120)
    expect(suggestedRest({ mode: 'reps', reps: 15 })).toBe(75)
    expect(suggestedRest({ mode: 'time', sec: 45 })).toBe(60)
    expect(suggestedRest({ mode: 'cardio', min: 20 })).toBeUndefined()
    for (const v of REST_CHOICES) expect(validRest(v)).toBe(true)
  })

  it('survives sharing a plan file', () => {
    const id = EXDB[0].id
    const S = { routines: [{ id: 'r1', name: 'A', emoji: 'dumbbell', ex: [{ id, sets: 3, reps: 5, rest: 180 }] }], week: {}, customEx: [] }
    const s = { routines: [], week: {}, customEx: [] }
    mergePlan(s, parsePlan(JSON.stringify(buildPlanBundle(S, ''))))
    expect(s.routines[0].ex[0].rest).toBe(180)
  })

  it('gives every strength exercise of a ready-made program a rest', () => {
    for (const p of PROGRAMS) {
      for (const r of programToPlanFile(p).routines) for (const e of r.ex) {
        if (e.mode === 'cardio') continue
        expect(validRest(e.rest), `${p.key} ${e.id}`).toBe(true)
      }
    }
  })

  it('shows its own rest in the exercise line, not the profile default', () => {
    expect(exLine({ sets: 3, reps: 8, rest: 120 }, 'kg')).toMatch(/2:00/)
    expect(exLine({ sets: 3, reps: 8 }, 'kg')).not.toMatch(/:/)
  })
})

describe('the program builder', () => {
  it('rests the main lift longer than the accessories', async () => {
    const { buildProgram } = await import('./program-builder.js')
    const b = buildProgram({ goal: 'strength', experience: 'returning', daysPerWeek: 3, sessionMin: 60, equipment: [], avoid: [] })
    for (const r of b.routines) {
      const main = r.ex.find(e => e.role === 'main'), acc = r.ex.find(e => e.role === 'acc' && e.mode !== 'cardio')
      expect(validRest(main.rest)).toBe(true)
      if (acc) expect(main.rest).toBeGreaterThan(acc.rest)
    }
  })
})
