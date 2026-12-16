// Every literal string the app passes to t() must exist in the locale packs. scripts/check-locales
// only compares the packs with each other, so a new t('…') with no translation anywhere passed it
// and showed up in English for everyone ("Exercise" on the Progress page did).
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import it_ from '../locales/it.js'

const SRC = path.resolve(__dirname, '..')
// The public demo's canned Coach answers and its login note: shown only in demo builds.
const DEMO_ONLY = new Set(['lib/coach-demo.js'])
const DEMO_KEYS = new Set([
  'Start the demo',
  'This demo runs entirely in your browser on example data — nothing is sent anywhere. Passkey sign-in and sync across your devices come with the openGym server, which you get by self-hosting it.',
  'Self-host it in a minute →',
])

function sourceFiles() {
  return fs.readdirSync(SRC, { recursive: true })
    .filter(f => /\.(jsx?)$/.test(f) && !/\.test\.|^locales\/|^exnames\/|^instr\//.test(f) && !DEMO_ONLY.has(f))
}

describe('translations', () => {
  it('has every literal t() key in the locale packs', () => {
    const re = /\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1\s*[,)]/g
    const missing = []
    for (const f of sourceFiles()) {
      const s = fs.readFileSync(path.join(SRC, f), 'utf8')
      for (const m of s.matchAll(re)) {
        const k = m[2].replace(/\\'/g, "'").replace(/\\"/g, '"')
        if (!(k in it_) && !DEMO_KEYS.has(k)) missing.push(`${f}: ${k}`)
      }
    }
    expect(missing).toEqual([])
  })
})
