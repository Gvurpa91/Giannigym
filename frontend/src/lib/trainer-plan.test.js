import { describe, it, expect } from 'vitest'
import { applyTrainerPlan, buildAssignBundle, PT_PREFIX, PT_PLAN, emptyDraft, draftFromBundle, bundleFromDraft, bundleOfPlan, withFreshIds, draftChanges } from './trainer-plan.js'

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

describe("the trainer's rotating plan on the client", () => {
  const rot = (routines, days = [1, 4]) => ({ ...bundle(routines), plan: { mode: 'rotation', days } })
  const withPlans = () => ({ ...blank(), routines: [R('own', ['0001'], { plan: 'main' })], plans: [{ id: 'main', name: '', mode: 'fixed', days: [], week: {} }], activePlan: 'main' })

  it('becomes a plan of its own, active when it first arrives, bonus routines outside the turn', async () => {
    const { rotationOf } = await import('./schedule.js')
    const s = withPlans()
    expect(applyTrainerPlan(s, res(1, rot([R('a', ['0002']), R('b', ['0003']), R('x', ['0004'], { bonus: true })])))).toBe('updated')
    const p = s.plans.find(x => x.id === PT_PLAN)
    expect(p).toMatchObject({ pt: true, mode: 'rotation', days: [1, 4] })
    expect(s.activePlan).toBe(PT_PLAN)
    expect(s.routines.find(r => r.id === 'pt_x').bonus).toBe(true)
    expect(rotationOf(s).seq).toEqual(['pt_a', 'pt_b'])
    // the client's own fixed day went into its plan, for when it switches back
    expect(s.week).toEqual({})
    expect(s.plans.find(x => x.id === 'main').week).toEqual({ 2: 'own' })
  })

  it('does not take over again on an update once the client chose its own plan', async () => {
    const { setActivePlan } = await import('./plans.js')
    const s = withPlans()
    applyTrainerPlan(s, res(1, rot([R('a', ['0002'])])))
    setActivePlan(s, 'main')
    applyTrainerPlan(s, res(2, rot([R('a', ['0002'])], [2, 5])))
    expect(s.activePlan).toBe('main')
    expect(s.plans.find(x => x.id === PT_PLAN).days).toEqual([2, 5])
  })

  it('goes away when the trainer switches to fixed days or clears the plan, and stays when the client leaves', () => {
    const s = withPlans()
    applyTrainerPlan(s, res(1, rot([R('a', ['0002'])])))
    applyTrainerPlan(s, res(2, bundle([R('a', ['0002'])], { 3: 'a' })))
    expect(s.plans.some(x => x.id === PT_PLAN)).toBe(false)
    expect(s.activePlan).toBe('main')
    expect(s.week[3]).toBe('pt_a')
    expect(s.routines.find(r => r.id === 'pt_a').plan).toBeUndefined()
    applyTrainerPlan(s, res(3, rot([R('a', ['0002'])])))
    expect(s.week[3]).toBeUndefined()
    applyTrainerPlan(s, res(4, null))
    expect(s.plans.some(x => x.id === PT_PLAN)).toBe(false)
    expect(s.activePlan).toBe('main')
    applyTrainerPlan(s, res(5, rot([R('a', ['0002'])])))
    expect(applyTrainerPlan(s, { client: false, plan: null })).toBe('released')
    expect(s.plans.find(x => x.id === PT_PLAN).pt).toBeUndefined()
    expect(s.routines.find(r => r.id === 'pt_a').plan).toBe(PT_PLAN)
  })

  it("keeps the client's new routines out of the trainer's plan", async () => {
    const { planForNewRoutine, moveRoutine } = await import('./plans.js')
    const s = withPlans()
    applyTrainerPlan(s, res(1, rot([R('a', ['0002'])])))
    expect(planForNewRoutine(s).id).toBe('main')
    moveRoutine(s, 'own', PT_PLAN)
    expect(s.routines.find(r => r.id === 'own').plan).toBe('main')
  })
})

describe('the editor draft', () => {
  it('round-trips a rotation with a bonus routine, and a fixed week', () => {
    const d = { ...emptyDraft('Marco'), days: [4, 1], routines: [R('a', ['0002']), R('x', ['0003'], { bonus: true })] }
    const b = bundleFromDraft(d)
    expect(b.plan).toEqual({ mode: 'rotation', days: [1, 4] })
    expect(b.week).toEqual({})
    expect(b.routines[1].bonus).toBe(true)
    expect(draftFromBundle(b)).toMatchObject({ name: 'Marco', mode: 'rotation', days: [1, 4] })
    const f = bundleFromDraft({ ...d, mode: 'fixed', week: { 1: 'a', 3: 'x' } })
    expect(f.plan).toEqual({ mode: 'fixed' })
    expect(f.week).toEqual({ 1: 'a' })               // a bonus routine has no weekday
  })

  it('reads an old bundle with days as fixed, and one without as a rotation to set up', () => {
    expect(draftFromBundle(bundle([R('a', ['0002'])], { 2: 'a' })).mode).toBe('fixed')
    expect(draftFromBundle(bundle([R('a', ['0002'])])).mode).toBe('rotation')
  })

  it("carries the trainer's custom exercises it uses, and only those", () => {
    const d = { ...emptyDraft(), routines: [R('a', ['c1'])] }
    const b = bundleFromDraft(d, [{ id: 'c1', n: 'Row', bp: 'back' }, { id: 'c2', n: 'Other', bp: 'legs' }])
    expect(b.customEx.map(c => c.id)).toEqual(['c1'])
  })

  it('counts what is not sent yet, whatever order the server keeps the keys in', () => {
    const d = { ...emptyDraft(), days: [1], routines: [R('a', ['0002']), R('b', ['0003'])] }
    const sent = JSON.parse(JSON.stringify(bundleFromDraft(d)))
    sent.routines = sent.routines.map(({ ex, ...r }) => ({ ex, ...r }))        // keys reordered
    expect(draftChanges(bundleFromDraft(d), sent).count).toBe(0)
    d.routines[0].ex[0].sets = 5
    d.routines.pop()
    d.days = [1, 3]
    const c = draftChanges(bundleFromDraft(d), sent)
    expect([...c.changed]).toEqual(['a'])
    expect([...c.exChanged.a]).toEqual([0])
    expect(c.removed).toBe(1)
    expect(c.schedule).toBe(true)
    expect(c.count).toBe(3)
    expect(draftChanges(bundleFromDraft(d), null).count).toBe(1)
  })

  it("turns one of the trainer's own plans into a bundle, with fresh ids when reused", () => {
    const S = { routines: [R('a', ['0002'], { plan: 'p' }), R('x', ['0003'], { plan: 'p', bonus: true }), R('o', ['0004'], { plan: 'q' })],
      plans: [{ id: 'p', name: 'Mine', mode: 'rotation', days: [1, 3] }, { id: 'q', mode: 'fixed' }], activePlan: 'q', week: {} }
    const b = bundleOfPlan(S, 'p')
    expect(b.routines.map(r => r.id)).toEqual(['a', 'x'])
    expect(b.plan).toEqual({ mode: 'rotation', days: [1, 3] })
    const f = withFreshIds(b)
    expect(f.routines.map(r => r.id)).not.toContain('a')
    expect(f.routines[1].bonus).toBe(true)
  })
})
