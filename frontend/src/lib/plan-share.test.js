import { describe, it, expect } from 'vitest'
import { buildPlanBundle, parsePlan, mergePlan } from './plan-share.js'
import { EXDB } from './exercises.js'

const [MAIN, A1, A2] = EXDB.filter(e => e.bp === 'upper legs').slice(0, 3).map(e => e.id)

const state = ex => ({ routines: [{ id: 'r1', name: 'Day A', emoji: 'dumbbell', ex }], week: { 1: 'r1' }, customEx: [] })

describe('plan sharing keeps exercise alternatives', () => {
  it('exports them, and they survive an import into another profile', () => {
    const bundle = buildPlanBundle(state([{ id: MAIN, sets: 3, reps: 10, alt: [A1, A2] }]), 'test')
    expect(bundle.routines[0].ex[0].alt).toEqual([A1, A2])
    const parsed = parsePlan(JSON.stringify(bundle))
    const s = { routines: [], week: {}, customEx: [] }
    mergePlan(s, parsed)
    expect(s.routines[0].ex[0].alt).toEqual([A1, A2])
  })

  it('maps a custom exercise used as an alternative to its new id', () => {
    const S = state([{ id: MAIN, sets: 3, reps: 10, alt: ['c1'] }])
    S.customEx = [{ id: 'c1', n: 'Belt squat', bp: 'upper legs' }]
    const bundle = buildPlanBundle(S, '')
    expect(bundle.customEx.map(c => c.id)).toEqual(['c1'])
    const s = { routines: [], week: {}, customEx: [] }
    mergePlan(s, parsePlan(bundle))
    const newId = s.customEx[0].id
    expect(s.routines[0].ex[0].alt).toEqual([newId])
  })

  it('drops alternatives that resolve to nothing, and the field when none are left', () => {
    const raw = { opengym_plan: 1, routines: [{ id: 'r1', name: 'A', ex: [{ id: MAIN, sets: 3, alt: ['nope', A1] }, { id: A2, sets: 3, alt: ['nope'] }] }] }
    const p = parsePlan(raw)
    expect(p.routines[0].ex[0].alt).toEqual([A1])
    expect('alt' in p.routines[0].ex[1]).toBe(false)
  })

  it('writes no alt field for an exercise without alternatives', () => {
    const bundle = buildPlanBundle(state([{ id: MAIN, sets: 3, reps: 10 }]), '')
    expect('alt' in bundle.routines[0].ex[0]).toBe(false)
  })
})
