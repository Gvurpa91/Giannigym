import { describe, it, expect } from 'vitest'
import { MAX_ALT, altsOf, addAlt, removeAlt, optionsOf, withOptions, canSwitch, switchEntry } from './alternatives.js'
import { EXDB } from './exercises.js'

const legs = EXDB.filter(e => e.bp === 'upper legs').slice(0, 5).map(e => e.id)
const [MAIN, A1, A2, A3, A4] = legs

const state = (workouts = []) => ({ unit: 'kg', exWeights: {}, workouts, routines: [] })
const done = (w, r) => ({ w, r, done: true })
const open = (w, r) => ({ w, r, done: false })
const activeWith = sets => ({
  entries: [{ id: MAIN, sg: 'sg1', opts: [MAIN, A1, A2], target: { id: MAIN, sets: sets.length, mode: 'reps', reps: 10, weight: 100, alt: [A1, A2] }, sets }],
  cur: 0
})

describe('altsOf', () => {
  it('drops duplicates, the main exercise itself and anything past the cap', () => {
    expect(altsOf({ id: MAIN, alt: [A1, A1, MAIN, A2, A3, A4] })).toEqual([A1, A2, A3])
    expect(MAX_ALT).toBe(3)
  })
  it('is empty for entries without alternatives or with damaged data', () => {
    expect(altsOf({ id: MAIN })).toEqual([])
    expect(altsOf({ id: MAIN, alt: 'x' })).toEqual([])
    expect(altsOf({ id: MAIN, alt: [null, 3, ''] })).toEqual([])
    expect(altsOf(null)).toEqual([])
  })
})

describe('addAlt / removeAlt', () => {
  it('adds up to three and refuses the fourth', () => {
    const cfg = { id: MAIN }
    expect(addAlt(cfg, A1)).toBe(true)
    expect(addAlt(cfg, A2)).toBe(true)
    expect(addAlt(cfg, A3)).toBe(true)
    expect(addAlt(cfg, A4)).toBe(false)
    expect(cfg.alt).toEqual([A1, A2, A3])
  })
  it('refuses the main exercise and duplicates', () => {
    const cfg = { id: MAIN, alt: [A1] }
    expect(addAlt(cfg, MAIN)).toBe(false)
    expect(addAlt(cfg, A1)).toBe(false)
    expect(cfg.alt).toEqual([A1])
  })
  it('removes one, and drops the field with the last', () => {
    const cfg = { id: MAIN, alt: [A1, A2] }
    removeAlt(cfg, A1)
    expect(cfg.alt).toEqual([A2])
    removeAlt(cfg, A2)
    expect('alt' in cfg).toBe(false)
  })
})

describe('withOptions / optionsOf / canSwitch', () => {
  it('stamps main + alternatives on a workout entry, and nothing when there are none', () => {
    const e = withOptions({ id: MAIN, sets: [] }, { id: MAIN, alt: [A1] })
    expect(e.opts).toEqual([MAIN, A1])
    expect(withOptions({ id: MAIN, sets: [] }, { id: MAIN }).opts).toBeUndefined()
    expect(optionsOf({ id: MAIN, opts: [MAIN] })).toEqual([])
  })
  it('only offers a switch while a set is still to do', () => {
    expect(canSwitch({ opts: [MAIN, A1], sets: [done(100, 10), open(100, 10)] })).toBe(true)
    expect(canSwitch({ opts: [MAIN, A1], sets: [done(100, 10)] })).toBe(false)
    expect(canSwitch({ sets: [open(100, 10)] })).toBe(false)
  })
})

describe('switchEntry', () => {
  it('replaces an untouched entry in place, keeping the slot (sets, reps, superset, options)', () => {
    const A = activeWith([open(100, 10), open(100, 10), open(100, 10)])
    expect(switchEntry(state(), A, 0, A1, null)).toBe(0)
    expect(A.entries).toHaveLength(1)
    const e = A.entries[0]
    expect(e.id).toBe(A1)
    expect(e.sg).toBe('sg1')
    expect(e.opts).toEqual([MAIN, A1, A2])
    expect(e.sets).toHaveLength(3)
    expect(e.sets.every(s => s.r === 10 && !s.done)).toBe(true)
    expect(e.target.id).toBe(A1)
    expect('alt' in e.target).toBe(false)
  })

  it('does not carry the main exercise’s planned weight onto a never-trained alternative', () => {
    const A = activeWith([open(100, 10), open(100, 10)])
    switchEntry(state(), A, 0, A1, null)
    expect(A.entries[0].sets.every(s => s.w === 0)).toBe(true)
  })

  it('starts the alternative from its own history', () => {
    const hist = state([{ d: '2026-01-01', entries: [{ id: A1, target: { sets: 2, reps: 10 }, sets: [done(140, 10), done(140, 10)] }] }])
    const A = activeWith([open(100, 10), open(100, 10)])
    switchEntry(hist, A, 0, A1, null)
    expect(A.entries[0].sets[0].w).toBeGreaterThanOrEqual(140)
  })

  it('switching back to the main restores its planned weight', () => {
    const A = activeWith([open(100, 10), open(100, 10)])
    switchEntry(state(), A, 0, A1, null)
    switchEntry(state(), A, 0, MAIN, null)
    expect(A.entries[0].id).toBe(MAIN)
    expect(A.entries[0].sets.every(s => s.w === 100)).toBe(true)
  })

  it('keeps logged sets on the exercise they were done on and moves the rest to a new entry', () => {
    const A = activeWith([done(100, 10), done(100, 9), open(100, 10), open(100, 10)])
    expect(switchEntry(state(), A, 0, A2, null)).toBe(1)
    expect(A.entries).toHaveLength(2)
    expect(A.entries[0].id).toBe(MAIN)
    expect(A.entries[0].sets).toEqual([done(100, 10), done(100, 9)])
    expect(A.entries[1].id).toBe(A2)
    expect(A.entries[1].sets).toHaveLength(2)
    expect(A.entries[1].sg).toBe('sg1')
    expect(A.cur).toBe(1)
  })

  it('counts a skipped set as still to do', () => {
    const A = activeWith([done(100, 10), { w: 100, r: 10, done: false, skip: true }, open(100, 10)])
    switchEntry(state(), A, 0, A1, null)
    expect(A.entries[0].sets).toHaveLength(1)
    expect(A.entries[1].sets).toHaveLength(2)
  })

  it('refuses an exercise that is not one of the slot’s options, the current one, or a finished entry', () => {
    const A = activeWith([open(100, 10)])
    expect(switchEntry(state(), A, 0, A4, null)).toBe(-1)
    expect(switchEntry(state(), A, 0, MAIN, null)).toBe(-1)
    const B = activeWith([done(100, 10)])
    expect(switchEntry(state(), B, 0, A1, null)).toBe(-1)
    expect(A.entries[0].id).toBe(MAIN)
  })
})
