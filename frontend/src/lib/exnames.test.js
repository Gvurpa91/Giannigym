import { describe, it, expect, afterAll } from 'vitest'
import { EXDB } from './exercises-data.js'
import { exMatches } from './exercises.js'
import { setLang, localName, NAME_LANGS } from './i18n.js'
import IT from '../exnames/it.js'

describe('Italian exercise names', () => {
  it('covers every exercise in the dataset, and nothing else', () => {
    const ids = new Set(EXDB.map(e => e.id))
    expect(Object.keys(IT).filter(id => !ids.has(id))).toEqual([])
    expect(EXDB.filter(e => !IT[e.id]).map(e => e.id)).toEqual([])
  })

  it('is tidy: trimmed, single-spaced, sentence case', () => {
    const bad = Object.entries(IT).filter(([, v]) => v !== v.trim() || /\s{2}/.test(v) || v[0] !== v[0].toUpperCase())
    expect(bad).toEqual([])
  })

  it('gives the same name to exercises the dataset names the same way', () => {
    const byEn = {}
    for (const e of EXDB) (byEn[e.n] ||= new Set()).add(IT[e.id])
    expect(Object.entries(byEn).filter(([, s]) => s.size > 1).map(([n]) => n)).toEqual([])
  })

  it('keeps the names approved in the sample', () => {
    expect(IT['0025']).toBe('Panca piana con bilanciere')
    expect(IT['0861']).toBe('Pulley basso')
    expect(IT['0739']).toBe('Leg press 45°')            // the dataset's own name is garbled here
    expect(IT['0410']).toBe('Bulgarian split squat con manubri')
  })
})

describe('shown only in Italian', () => {
  afterAll(() => setLang('en'))

  it('loads with the Italian app language and nowhere else', async () => {
    expect(NAME_LANGS).toEqual(['it'])
    await setLang('it')
    expect(localName('0032')).toBe('Stacco da terra con bilanciere')
    expect(localName('custom_123')).toBe(null)
    await setLang('de')
    expect(localName('0032')).toBe(null)
    await setLang('en')
    expect(localName('0032')).toBe(null)
  })

  it('search finds an exercise by its Italian name only in Italian', async () => {
    const bench = EXDB.find(e => e.id === '0025')
    await setLang('it')
    expect(exMatches(bench, 'panca piana')).toBe(true)
    expect(exMatches(bench, 'bench')).toBe(true)
    await setLang('en')
    expect(exMatches(bench, 'panca piana')).toBe(false)
  })
})
