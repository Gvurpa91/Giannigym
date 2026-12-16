import { describe, it, expect } from 'vitest'
import {
  ensurePlans, setActivePlan, setPlanMode, setPlanDays, moveRoutine, removePlan, createPlan,
  planForNewRoutine, planDays, routinesOf, looseRoutines, bonusRoutines, MAIN_PLAN
} from './plans.js'
import { mergePlan } from './plan-share.js'
import { routineIdOn } from './schedule.js'

const MON = '2026-12-14'
const legacy = () => ({
  routines: [{ id: 'A', ex: [] }, { id: 'B', ex: [] }, { id: 'T', pt: { by: 'Sara' }, ex: [] }],
  week: { 1: 'A', 4: 'B', 6: 'T' }, dayPlan: {}, workouts: []
})

describe('the first plan', () => {
  it('a profile from before plans gets one, on the days it already had, and nothing changes', () => {
    const S = ensurePlans(legacy())
    expect(S.plans).toEqual([{ id: MAIN_PLAN, name: '', mode: 'fixed', days: [], week: {} }])
    expect(S.activePlan).toBe(MAIN_PLAN)
    expect(S.routines.map(r => r.plan)).toEqual([MAIN_PLAN, MAIN_PLAN, undefined])   // not the trainer's
    expect(S.week).toEqual({ 1: 'A', 4: 'B', 6: 'T' })
    expect(ensurePlans(S)).toBe(S)                                                   // idempotent
  })
  it('a new profile starts with no plan, and the first routine creates the same one on any device', () => {
    const S = ensurePlans({ routines: [], week: {} })
    expect(S.plans).toEqual([])
    const p = planForNewRoutine(S)
    expect(p.id).toBe(MAIN_PLAN)
    expect(p.mode).toBe('rotation')
    expect(S.activePlan).toBe(MAIN_PLAN)
  })
})

describe('switching plans', () => {
  it('keeps the old plan\'s days for later, leaves the trainer\'s day, and brings them back', () => {
    const S = ensurePlans(legacy())
    const p2 = createPlan(S, { name: 'PPL', mode: 'rotation', days: [2, 5] })
    S.routines.push({ id: 'P', plan: p2.id, ex: [] })
    setActivePlan(S, p2.id)
    expect(S.week).toEqual({ 6: 'T' })
    expect(S.plans[0].week).toEqual({ 1: 'A', 4: 'B' })
    expect(routineIdOn(S, '2026-12-15', MON)).toBe('P')
    setActivePlan(S, MAIN_PLAN)
    expect(S.week).toEqual({ 1: 'A', 4: 'B', 6: 'T' })
    expect(S.plans[0].week).toEqual({})
  })
})

describe('modes', () => {
  it('fixed → rotation keeps the same training days, rotation → fixed hands them out in turn', () => {
    const S = ensurePlans(legacy())
    setPlanMode(S, MAIN_PLAN, 'rotation')
    expect(S.plans[0].days).toEqual([1, 4])
    expect(S.week).toEqual({ 6: 'T' })
    setPlanDays(S, MAIN_PLAN, [5, 1, 3, 3])
    expect(planDays(S, S.plans[0])).toEqual([1, 3, 5])
    setPlanMode(S, MAIN_PLAN, 'fixed')
    expect(S.week).toEqual({ 1: 'A', 3: 'B', 5: 'A', 6: 'T' })
  })
})

describe('routines and plans', () => {
  it('moving a routine out of the active plan clears its days; no plan makes it a loose routine', () => {
    const S = ensurePlans(legacy())
    moveRoutine(S, 'B', null)
    expect(S.week[4]).toBeUndefined()
    expect(looseRoutines(S).map(r => r.id)).toEqual(['B'])
    expect(routinesOf(S, MAIN_PLAN).map(r => r.id)).toEqual(['A'])
  })
  it('deleting a plan removes its routines and days, and another plan becomes active', () => {
    const S = ensurePlans(legacy())
    const p2 = createPlan(S, { name: 'Other' })
    removePlan(S, MAIN_PLAN)
    expect(S.routines.map(r => r.id)).toEqual(['T'])
    expect(S.week).toEqual({ 6: 'T' })
    expect(S.activePlan).toBe(p2.id)
  })
  it('bonus routines are the active plan\'s ones only', () => {
    const S = ensurePlans(legacy())
    S.routines[1].bonus = true
    expect(bonusRoutines(S).map(r => r.id)).toEqual(['B'])
  })
})

describe('plan files arrive as a plan', () => {
  const file = {
    name: 'Upper/Lower', customEx: [],
    routines: [{ id: 'u', name: 'Upper', ex: [{ id: '0025', sets: 3, reps: 8 }] }, { id: 'l', name: 'Lower', ex: [{ id: '0043', sets: 3, reps: 8 }] }],
    week: { 4: 'l', 1: 'u', 2: 'l', 5: 'u' }
  }
  it('in rotation on the file\'s days, active only when asked', () => {
    const S = ensurePlans(legacy())
    const res = mergePlan(S, file, { plan: { name: 'Upper/Lower' } })
    const p = S.plans.find(x => x.id === res.plan)
    expect(p).toMatchObject({ name: 'Upper/Lower', mode: 'rotation', days: [1, 2, 4, 5] })
    expect(routinesOf(S, p.id).map(r => r.name)).toEqual(['Upper', 'Lower'])
    expect(S.activePlan).toBe(MAIN_PLAN)
    const S2 = ensurePlans(legacy())
    mergePlan(S2, file, { plan: { name: 'Upper/Lower' }, schedule: true })
    expect(S2.activePlan).not.toBe(MAIN_PLAN)
    expect(S2.week).toEqual({ 6: 'T' })
  })
})
