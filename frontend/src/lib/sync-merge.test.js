import { describe, it, expect } from 'vitest'
import { mergeStates, same, syncable } from './sync-merge.js'

const w = (id, start, extra = {}) => ({ id, start, name: 'W' + id, ...extra })

describe('mergeStates', () => {
  it('keeps workouts logged on both devices, in start order', () => {
    const base = { workouts: [w('a', 1)] }
    const phone = { workouts: [w('a', 1), w('p', 30)] }     // logged offline at the gym
    const server = { workouts: [w('a', 1), w('c', 20)] }    // logged on the computer meanwhile
    const r = mergeStates(base, phone, server)
    expect(r.state.workouts.map(x => x.id)).toEqual(['a', 'c', 'p'])
    expect(r.fromServer).toBe(1)
    expect(r.conflicts).toBe(0)
  })

  it('honours a deletion on either side when the other side did not touch the record', () => {
    const base = { workouts: [w('a', 1), w('b', 2), w('c', 3)] }
    const local = { workouts: [w('a', 1), w('c', 3)] }        // b deleted here
    const server = { workouts: [w('a', 1), w('b', 2)] }       // c deleted there
    expect(mergeStates(base, local, server).state.workouts.map(x => x.id)).toEqual(['a'])
  })

  it('keeps a record that one side deleted and the other side edited', () => {
    const base = { workouts: [w('a', 1)] }
    const local = { workouts: [] }
    const server = { workouts: [w('a', 1, { name: 'renamed' })] }
    expect(mergeStates(base, local, server).state.workouts).toEqual([w('a', 1, { name: 'renamed' })])
  })

  it('takes the side that changed a record, and local when both did', () => {
    const base = { routines: [{ id: 'r1', name: 'A' }, { id: 'r2', name: 'B' }] }
    const local = { routines: [{ id: 'r1', name: 'A' }, { id: 'r2', name: 'B local' }] }
    const server = { routines: [{ id: 'r1', name: 'A server' }, { id: 'r2', name: 'B server' }] }
    const r = mergeStates(base, local, server)
    expect(r.state.routines).toEqual([{ id: 'r1', name: 'A server' }, { id: 'r2', name: 'B local' }])
    expect(r.conflicts).toBe(1)
  })

  it('merges maps key by key and dated lists by date', () => {
    const base = { exWeights: { bench: 60, squat: 80 }, bodyweight: [{ d: '2026-12-01', w: 80 }] }
    const local = { exWeights: { bench: 62.5, squat: 80 }, bodyweight: [{ d: '2026-12-01', w: 80 }, { d: '2026-12-10', w: 79 }] }
    const server = { exWeights: { bench: 60, squat: 85, row: 50 }, bodyweight: [{ d: '2026-12-01', w: 80 }, { d: '2026-12-05', w: 79.5 }] }
    const r = mergeStates(base, local, server).state
    expect(r.exWeights).toEqual({ bench: 62.5, squat: 85, row: 50 })
    expect(r.bodyweight.map(b => b.d)).toEqual(['2026-12-01', '2026-12-05', '2026-12-10'])
  })

  it('single values: the changed side wins', () => {
    const r = mergeStates({ unit: 'kg', restSec: 90 }, { unit: 'kg', restSec: 120 }, { unit: 'lb', restSec: 90 }).state
    expect(r).toEqual({ unit: 'lb', restSec: 120 })
  })

  it('without a base, deletes nothing and prefers local', () => {
    const r = mergeStates(null, { workouts: [w('a', 1, { name: 'L' })], unit: 'kg' }, { workouts: [w('a', 1, { name: 'R' }), w('b', 2)], unit: 'lb' })
    expect(r.state.workouts.map(x => x.name)).toEqual(['L', 'Wb'])
    expect(r.state.unit).toBe('kg')
  })

  it('never carries the in-progress workout or bookkeeping', () => {
    const r = mergeStates({ _rev: 1 }, { active: { x: 1 }, _ts: 5, _rev: 1 }, { _ts: 9, _rev: 3 }).state
    expect(r).toEqual({})
  })

  it('treats an object created on one side as a single value', () => {
    const r = mergeStates({ coach: null }, { coach: null }, { coach: { on: true } }).state
    expect(r.coach).toEqual({ on: true })
  })
})

describe('same / syncable', () => {
  it('ignores key order and undefined', () => {
    expect(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1, z: undefined })).toBe(true)
    expect(same({ a: 1 }, { a: 2 })).toBe(false)
  })
  it('drops bookkeeping and the active workout', () => {
    expect(syncable({ a: 1, _ts: 2, _rev: 3, active: {} })).toEqual({ a: 1 })
  })
})
