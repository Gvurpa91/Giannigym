import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { ADMIN_STRINGS, ADMIN_LANGS, ta, plural, relTime } from './admin-i18n.js'
import { setLang } from './i18n.js'

const views = ['Admin.jsx', 'AdminAccess.jsx', 'AdminCoach.jsx']
  .map(f => readFileSync(new URL('../views/' + f, import.meta.url), 'utf8'))

// Every string literal passed straight to ta()/taNode(), including both arms of `ta(c ? 'a' : 'b')`
// and the values of the label maps that are passed through ta().
const usedKeys = () => {
  const keys = new Set()
  const lit = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g
  for (const src of views) {
    for (const m of src.matchAll(/\bplural\([^,]+,\s*('[^']*'),\s*('[^']*')/g)) { keys.add(m[1].slice(1, -1)); keys.add(m[2].slice(1, -1)) }
    for (const m of src.matchAll(/\bta(?:Node)?\(([^\n]*)/g)) {
      // only the literals before the first comma that is outside a string (the key expression)
      let head = m[1], depth = 0, inS = null, end = head.length
      for (let i = 0; i < head.length; i++) {
        const c = head[i]
        if (inS) { if (c === '\\') i++; else if (c === inS) inS = null; continue }
        if (c === "'" || c === '"') inS = c
        else if (c === '(' || c === '{') depth++
        else if (c === ')' || c === '}') { if (depth === 0) { end = i; break } depth-- }
        else if (c === ',' && depth === 0) { end = i; break }
      }
      for (const l of head.slice(0, end).matchAll(lit)) keys.add(l[1] ?? l[2])
    }
  }
  return keys
}

describe('admin i18n', () => {
  afterEach(() => setLang('en'))

  it('has every translation for every key', () => {
    for (const [k, tr] of Object.entries(ADMIN_STRINGS))
      for (const l of ADMIN_LANGS) expect(tr[l], `${l}: ${k}`).toBeTruthy()
  })

  it('keeps the same {n} placeholders in each translation', () => {
    const ph = s => (s.match(/\{\d\}/g) || []).sort().join()
    for (const [k, tr] of Object.entries(ADMIN_STRINGS))
      for (const l of ADMIN_LANGS) expect(ph(tr[l]), `${l}: ${k}`).toBe(ph(k))
  })

  it('has an entry for every key the admin views translate', () => {
    const keys = usedKeys()
    expect(keys.size).toBeGreaterThan(100)
    const missing = [...keys].filter(k => !(k in ADMIN_STRINGS))
    expect(missing).toEqual([])
  })

  it('translates in it/de/fr/es and falls back to English elsewhere', async () => {
    expect(ta('{0} months', 3)).toBe('3 months')
    expect(plural(1, '{0} workout', '{0} workouts')).toBe('1 workout')
    await setLang('it')
    expect(ta('{0} months', 3)).toBe('3 mesi')
    expect(ta('Give {0} {1}?', 'Marco', '3 mesi')).toBe('Dare 3 mesi a Marco?')
    expect(plural(1, '{0} workout', '{0} workouts')).toBe('1 allenamento')
    expect(plural(4, '{0} workout', '{0} workouts')).toBe('4 allenamenti')
    await setLang('de')
    expect(ta('Invite codes')).toBe('Einladungscodes')
    await setLang('pl')
    expect(ta('Invite codes')).toBe('Invite codes')
    expect(ta('not in the dictionary')).toBe('not in the dictionary')
  })

  it('formats relative times in the current language', async () => {
    await setLang('it')
    expect(relTime(null)).toBe('mai')
    expect(relTime(Date.now() - 5 * 60000)).toBe('5 min fa')
    expect(relTime(new Date(Date.now() - 3 * 86400000).toISOString())).toBe('3 g fa')
  })
})
