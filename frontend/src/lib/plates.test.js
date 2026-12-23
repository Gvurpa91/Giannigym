import { describe, it, expect } from 'vitest'
import { barKind, platesFor, warmupSets, plateSettings } from './plates.js'

describe('plates', () => {
  it('knows which equipment takes plates', () => {
    expect(barKind('barbell')).toBe('bar')
    expect(barKind('ez barbell')).toBe('ez')
    expect(barKind('dumbbell')).toBe(null)
  })
  it('loads each side heaviest first', () => {
    expect(platesFor(100, 20, [25, 20, 15, 10, 5, 2.5, 1.25])).toEqual({ side: [25, 15], rest: 0, under: false })
    expect(platesFor(102.5, 20, [25, 20, 15, 10, 5, 2.5, 1.25]).side).toEqual([25, 15, 1.25])
    expect(platesFor(20, 20, [25]).side).toEqual([])
  })
  it('says what cannot be loaded, and when the total is under the bar', () => {
    expect(platesFor(101, 20, [25, 20, 15, 10, 5, 2.5, 1.25])).toEqual({ side: [25, 15], rest: 1, under: false })
    expect(platesFor(15, 20, [25]).under).toBe(true)
  })
  it('uses the saved bar and plates, falling back to defaults', () => {
    const s = plateSettings({ unit: 'kg', plates: { kg: { bars: { bar: 15 }, plates: [10, 5] } } })
    expect(s.bars.bar).toBe(15)
    expect(s.bars.ez).toBe(10)
    expect(s.plates).toEqual([10, 5])
    expect(plateSettings({ unit: 'lb' }).bars.bar).toBe(45)
  })
})

describe('warmupSets', () => {
  it('ramps up to the work set', () => {
    expect(warmupSets(100, { bar: 20 }).map(s => [s.w, s.r])).toEqual([[50, 8], [70, 5], [85, 3]])
    expect(warmupSets(100, { bar: 20 }).every(s => s.t === 'w' && !s.done)).toBe(true)
  })
  it('never goes below the bar and drops repeats', () => {
    expect(warmupSets(30, { bar: 20 }).map(s => s.w)).toEqual([20, 25])
    expect(warmupSets(20, { bar: 20 })).toEqual([])
  })
  it('works without a bar, and with nothing to warm up to', () => {
    expect(warmupSets(24, { step: 2 }).map(s => s.w)).toEqual([12, 16, 20])
    expect(warmupSets(0)).toEqual([])
  })
})
