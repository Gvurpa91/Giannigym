import { describe, it, expect } from 'vitest'
import { supersetUnits } from './history.js'
import { MAX_ALT, altsOf, addAlt, removeAlt, optionsOf, withOptions, canSwitch, switchEntry, mainOf, slotOf, altOffer, liveUnits } from './alternatives.js'
import { similarExercises } from './similar.js'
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
  it('offers a switch while a set is still to do, with or without alternatives', () => {
    expect(canSwitch({ opts: [MAIN, A1], sets: [done(100, 10), open(100, 10)] })).toBe(true)
    expect(canSwitch({ opts: [MAIN, A1], sets: [done(100, 10)] })).toBe(false)
    expect(canSwitch({ sets: [open(100, 10)] })).toBe(true)
    expect(canSwitch(null)).toBe(false)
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

  it('keeps logged sets on the exercise they were done on, out of the way, and puts the new one in its place', () => {
    const A = activeWith([done(100, 10), done(100, 9), open(100, 10), open(100, 10)])
    expect(switchEntry(state(), A, 0, A2, null)).toBe(0)
    expect(A.entries).toHaveLength(2)
    expect(A.entries[0].id).toBe(A2)
    expect(A.entries[0].sets).toHaveLength(2)
    expect(A.entries[0].sg).toBe('sg1')
    expect(A.entries[1].id).toBe(MAIN)
    expect(A.entries[1].sets).toEqual([done(100, 10), done(100, 9)])
    expect(A.entries[1].swapped).toBe(true)
    expect(A.entries[1].sg).toBeUndefined()
    expect(A.cur).toBe(0)
    // The two parts of one slot are never offered as a superset to alternate between.
    const units = supersetUnits(A.entries)
    expect(units).toEqual([[0], [1]])
    expect(liveUnits(A.entries, units)).toEqual([[0]])
  })

  it('in a real superset the new exercise keeps the partner and the logged part goes after the pair', () => {
    const A = activeWith([done(100, 10), open(100, 10), open(100, 10)])
    A.entries.push({ id: A3, sg: 'sg1', sets: [done(20, 12), open(20, 12), open(20, 12)] })
    expect(switchEntry(state(), A, 0, A1, null)).toBe(0)
    expect(A.entries.map(e => e.id)).toEqual([A1, A3, MAIN])
    const units = supersetUnits(A.entries)
    expect(units).toEqual([[0, 1], [2]])
    expect(liveUnits(A.entries, units)).toEqual([[0, 1]])
  })

  it('counts a skipped set as still to do', () => {
    const A = activeWith([done(100, 10), { w: 100, r: 10, done: false, skip: true }, open(100, 10)])
    switchEntry(state(), A, 0, A1, null)
    expect(A.entries[1].sets).toHaveLength(1)
    expect(A.entries[0].sets).toHaveLength(2)
  })

  it('refuses the current exercise and a finished entry', () => {
    const A = activeWith([open(100, 10)])
    expect(switchEntry(state(), A, 0, MAIN, null)).toBe(-1)
    const B = activeWith([done(100, 10)])
    expect(switchEntry(state(), B, 0, A1, null)).toBe(-1)
    expect(A.entries[0].id).toBe(MAIN)
  })

  it('switches to an exercise outside the alternatives and keeps it among the options', () => {
    const A = activeWith([open(100, 10), open(100, 10)])
    expect(switchEntry(state(), A, 0, A4, null)).toBe(0)
    expect(A.entries[0].id).toBe(A4)
    expect(A.entries[0].opts).toEqual([MAIN, A1, A2, A4])
    expect(A.entries[0].target.weight).toBeUndefined()
    expect(mainOf(A.entries[0])).toBe(MAIN)
    // and back to the planned one, with its planned weight
    expect(switchEntry(state(), A, 0, MAIN, null)).toBe(0)
    expect(A.entries[0].target.weight).toBe(100)
  })

  it('switches an entry that had no alternatives at all', () => {
    const A = { entries: [{ id: MAIN, slotIdx: 0, target: { id: MAIN, sets: 2, mode: 'reps', reps: 10, weight: 100 }, sets: [open(100, 10), open(100, 10)] }], cur: 0 }
    expect(switchEntry(state(), A, 0, A3, null)).toBe(0)
    expect(A.entries[0]).toMatchObject({ id: A3, opts: [MAIN, A3], slotIdx: 0 })
  })
})

describe('altOffer', () => {
  const setup = alt => {
    const routine = { id: 'r1', name: 'Legs', ex: [{ id: 'X0', sets: 3 }, { id: MAIN, sets: 2, mode: 'reps', reps: 10, weight: 100, ...(alt ? { alt } : {}) }] }
    const S = { ...state(), routines: [routine] }
    const A = { routineId: 'r1', cur: 0, entries: [{ id: MAIN, slotIdx: 1, target: { ...routine.ex[1] }, sets: [open(100, 10), open(100, 10)] }] }
    return { S, A, routine }
  }

  it('asks after the first set on an exercise picked outside the alternatives', () => {
    const { S, A, routine } = setup([A1])
    switchEntry(S, A, 0, A4, routine)
    expect(altOffer(S, A, A.entries[0])).toBeNull()          // nothing done on it yet
    A.entries[0].sets[0].done = true
    const o = altOffer(S, A, A.entries[0])
    expect(o).toMatchObject({ id: A4, main: MAIN })
    expect(o.cfg).toBe(routine.ex[1])
    expect(slotOf(S, A, A.entries[0]).cfg).toBe(routine.ex[1])
  })

  it('does not ask for an exercise already among the alternatives, the planned one, or a full slot', () => {
    let { S, A, routine } = setup([A1])
    switchEntry(S, A, 0, A1, routine); A.entries[0].sets[0].done = true
    expect(altOffer(S, A, A.entries[0])).toBeNull()
    ;({ S, A, routine } = setup([A1, A2, A3]))
    switchEntry(S, A, 0, A4, routine); A.entries[0].sets[0].done = true
    expect(altOffer(S, A, A.entries[0])).toBeNull()
    ;({ S, A } = setup())
    A.entries[0].sets[0].done = true
    expect(altOffer(S, A, A.entries[0])).toBeNull()
  })

  it('asks once: an answered entry is left alone', () => {
    const { S, A, routine } = setup()
    switchEntry(S, A, 0, A4, routine); A.entries[0].sets[0].done = true
    expect(altOffer(S, A, A.entries[0])).not.toBeNull()
    A.entries[0].altAsked = true
    expect(altOffer(S, A, A.entries[0])).toBeNull()
  })

  it('does not ask outside a routine (freestyle)', () => {
    const { S, A, routine } = setup()
    switchEntry(S, A, 0, A4, routine); A.entries[0].sets[0].done = true
    expect(altOffer(S, { ...A, routineId: null }, A.entries[0])).toBeNull()
  })
})

describe('similarExercises', () => {
  const byName = n => EXDB.find(e => e.n === n).id
  it('starts with the same movement pattern for a curated exercise', () => {
    const squat = '0043'                                    // barbell full squat
    const list = similarExercises(state(), squat, { limit: 5 })
    expect(list).toHaveLength(5)
    expect(list.map(e => e.id)).toContain('0042')           // another squat from the same pattern
    expect(list.every(e => e.id !== squat)).toBe(true)
  })
  it('keeps to the same primary muscle and honours exclusions', () => {
    const curl = byName('dumbbell biceps curl')
    const first = similarExercises(state(), curl, { limit: 8 })[0].id
    const list = similarExercises(state(), curl, { exclude: [first], limit: 8 })
    expect(list.length).toBeGreaterThan(3)
    expect(list.map(e => e.id)).not.toContain(first)
    expect(list.map(e => e.id)).not.toContain(curl)
    expect(list.every(e => e.bp !== 'cardio')).toBe(true)
  })
  it('is empty for an unknown exercise', () => {
    expect(similarExercises(state(), 'nope')).toEqual([])
  })
})
