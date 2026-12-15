import { describe, it, expect } from 'vitest'
import { applyTrainerPlan, buildAssignBundle, PT_PREFIX } from './trainer-plan.js'

const R = (id, exIds, extra = {}) => ({ id, name: 'R ' + id, emoji: 'dumbbell', ex: exIds.map(e => ({ id: e, sets: 3, reps: 10 })), ...extra })
const bundle = (routines, week = {}, customEx = []) => ({ opengym_plan: 1, routines, week, customEx })
const res = (version, b, byName = 'Sara') => ({ client: true, plan: { version, updatedAt: '2026-12-15T10:00:00Z', byName, bundle: b } })
const blank = () => ({ routines: [R('own', ['0001'])], week: { 2: 'own' }, dayPlan: {}, customEx: [] })

describe('trainer plan on the client', () => {
  it('adds the trainer routines next to the client own ones, with its days', () => {
    const s = blank()
    expect(applyTrainerPlan(s, res(1, bundle([R('a', ['0002']), R('b', ['0003'])], { 1: 'a', 2: 'b' })))).toBe('updated')
    expect(s.routines.map(r => r.id)).toEqual(['own', PT_PREFIX + 'a', PT_PREFIX + 'b'])
    expect(s.routines[1].pt).toEqual({ v: 1, by: 'Sara' })
    // the trainer's day 2 replaces the client's own routine there; day 1 is new
    expect(s.week).toEqual({ 1: 'pt_a', 2: 'pt_b' })
    expect(s.routines[0].pt).toBeUndefined()
  })

  it('keeps the client adjustments while the version is the same, and replaces them on an update', () => {
    const s = blank()
    applyTrainerPlan(s, res(1, bundle([R('a', ['0002'])])))
    s.routines[1].ex[0].weight = 40                         // client adjusted the weight
    expect(applyTrainerPlan(s, res(1, bundle([R('a', ['0002'])])))).toBe(null)
    expect(s.routines[1].ex[0].weight).toBe(40)
    expect(applyTrainerPlan(s, res(2, bundle([R('a', ['0002', '0003'])])))).toBe('updated')
    expect(s.routines[1].ex.map(e => e.id)).toEqual(['0002', '0003'])
    expect(s.routines[1].ex[0].weight).toBeUndefined()
  })

  it('puts back a trainer routine that went missing locally without a version change', () => {
    const s = blank()
    applyTrainerPlan(s, res(1, bundle([R('a', ['0002'])])))
    s.routines = s.routines.filter(r => !r.pt)              // e.g. "New plan" replaced everything
    expect(applyTrainerPlan(s, res(1, bundle([R('a', ['0002'])])))).toBe('updated')
    expect(s.routines.some(r => r.id === 'pt_a')).toBe(true)
  })

  it('drops routines the trainer took out, with their days, and clears trainer days no longer planned', () => {
    const s = blank()
    applyTrainerPlan(s, res(1, bundle([R('a', ['0002']), R('b', ['0003'])], { 1: 'a', 4: 'b' })))
    s.dayPlan = { '2026-12-20': 'pt_b' }
    applyTrainerPlan(s, res(2, bundle([R('a', ['0002'])], { 3: 'a' })))
    expect(s.routines.map(r => r.id)).toEqual(['own', 'pt_a'])
    expect(s.week).toEqual({ 2: 'own', 3: 'pt_a' })
    expect(s.dayPlan).toEqual({})
  })

  it('removes them when the trainer clears the plan, keeps them as own when the client leaves', () => {
    const s = blank()
    applyTrainerPlan(s, res(1, bundle([R('a', ['0002'])], { 1: 'a' })))
    expect(applyTrainerPlan(s, res(2, null))).toBe('removed')
    expect(s.routines.map(r => r.id)).toEqual(['own'])
    expect(s.week).toEqual({ 2: 'own' })
    const t = blank()
    applyTrainerPlan(t, res(1, bundle([R('a', ['0002'])], { 1: 'a' })))
    expect(applyTrainerPlan(t, { client: false, plan: null })).toBe('released')
    expect(t.routines.map(r => r.id)).toEqual(['own', 'pt_a'])
    expect(t.routines[1].pt).toBeUndefined()
    expect(t.week[1]).toBe('pt_a')
    expect(t.ptPlan).toBeUndefined()
  })

  it('maps the trainer custom exercises, reusing a matching one the client has', () => {
    const s = { ...blank(), customEx: [{ id: 'mine1', n: 'Cable row', bp: 'back' }] }
    const b = bundle([R('a', ['c1', 'c2'], {})], {}, [{ id: 'c1', n: 'cable row', bp: 'back' }, { id: 'c2', n: 'Sled push', bp: 'upper legs' }])
    applyTrainerPlan(s, res(1, b))
    const ids = s.routines[1].ex.map(e => e.id)
    expect(ids[0]).toBe('mine1')
    expect(s.customEx.find(c => c.id === ids[1]).n).toBe('Sled push')
  })

  it('does nothing for someone who never had a trainer', () => {
    const s = blank()
    expect(applyTrainerPlan(s, { client: false, plan: null })).toBe(null)
    expect(applyTrainerPlan(s, { client: true, plan: null })).toBe(null)
    expect(s.routines.length).toBe(1)
  })
})

describe('trainer side', () => {
  it('bundles only the chosen own routines, with their days if asked', () => {
    const S = { routines: [R('a', ['0002']), R('b', ['0003']), R('pt_x', ['0001'], { pt: { v: 1 } })], week: { 1: 'a', 2: 'b', 3: 'pt_x' }, customEx: [] }
    const b = buildAssignBundle(S, ['a', 'pt_x'])
    expect(b.routines.map(r => r.id)).toEqual(['a'])
    expect(b.week).toEqual({ 1: 'a' })
    expect(buildAssignBundle(S, ['a', 'b'], { week: false }).week).toEqual({})
  })
})
