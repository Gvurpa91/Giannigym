// Exercises that can stand in for another one mid-workout ("the hack squat is taken — what
// else trains the same thing?").
//
// Ranking: candidates share the exercise's primary muscle or its movement pattern in the
// program builder's curated lists (SLOTS). They are scored by
//  - how alike the movement's name is ("lying leg curl" ~ "seated leg curl", not ~ "deadlift"),
//  - how much of the same muscles they train,
//  - the same pattern in SLOTS,
// with a nudge for exercises you have logged before and curated ones, so the list opens on
// things you know and your gym is likely to have rather than on obscure variants.
import { allExercises } from './exercises.js'
import { musclesOf } from './muscles.js'
import { SLOTS } from './program-builder.js'

const primaryOf = m => Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0] || null

// Sum of the smaller weight per shared muscle: 1 for an identical profile, 0 for nothing shared.
function overlap(a, b) {
  let n = 0
  for (const k in a) if (b[k]) n += Math.min(a[k], b[k])
  return n
}

const CURATED = new Set(Object.values(SLOTS).flatMap(s => s.c.map(c => c.id)))
const patternsOf = id => new Set(Object.entries(SLOTS).filter(([, s]) => s.c.some(c => c.id === id)).map(([k]) => k))

// Words that name the equipment or a variant, not the movement.
const NOISE = new Set(['barbell', 'dumbbell', 'dumbbells', 'cable', 'lever', 'smith', 'band', 'kettlebell', 'sled', 'machine',
  'ez', 'trap', 'bar', 'weighted', 'assisted', 'v', '2', '3', 'one', 'arm', 'single', 'alternate', 'with', 'on', 'the', 'a', 'and', 'of', 'over'])
const tokens = n => new Set(String(n || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(w => w && !NOISE.has(w)))
function nameSim(a, b) {
  let n = 0
  for (const w of a) if (b.has(w)) n++
  return n ? n / (a.size + b.size - n) : 0
}
// "dumbbell front raise v. 2" or "leg press (side pov)" is the same exercise for anyone
// choosing a stand-in: only the first one is listed.
const variantKey = n => String(n || '').toLowerCase().replace(/в°/g, '°')
  .replace(/\s*\((?:[^)]*\b(?:pov|male|female|version)\b[^)]*)\)/g, '').replace(/\s*v\.\s*\d+\s*$/, '').trim()
// Bands are a stand-in at home, rarely the answer to "this machine is taken" in a gym.
const isBand = x => /band/.test(x.eq || '')

/**
 * Up to `limit` exercises that train what `id` trains, excluding `exclude` (ids).
 * `S` supplies custom exercises and history.
 */
export function similarExercises(S, id, { exclude = [], limit = 8 } = {}) {
  const pool = allExercises(S || {})
  const ex = pool.find(e => e.id === id)
  if (!ex) return []
  const skip = new Set([id, ...exclude])
  const cardio = ex.bp === 'cardio'
  const mine = musclesOf(ex), prim = primaryOf(mine)
  const pats = patternsOf(id), words = tokens(ex.n)
  const done = new Set((S?.workouts || []).flatMap(w => (w.entries || []).map(e => e.id)))
  const ranked = []
  for (const x of pool) {
    if (skip.has(x.id) || (x.bp === 'cardio') !== cardio) continue
    const m = musclesOf(x)
    const samePattern = [...patternsOf(x.id)].some(k => pats.has(k))
    if (!samePattern && !(prim && (m[prim] === 1 || primaryOf(m) === prim))) continue
    const score = nameSim(words, tokens(x.n)) * 1.5 + overlap(mine, m) + (samePattern ? 0.5 : 0)
      + (done.has(x.id) ? 0.5 : 0) + (CURATED.has(x.id) ? 0.35 : 0) + (x.eq === ex.eq ? 0.05 : 0)
      - (isBand(x) && !isBand(ex) ? 0.5 : 0)
    ranked.push([score, x])
  }
  ranked.sort((a, b) => b[0] - a[0] || a[1].n.localeCompare(b[1].n))
  const out = [], seen = new Set([variantKey(ex.n)])
  for (const [, x] of ranked) {
    const k = variantKey(x.n)
    if (seen.has(k)) continue
    seen.add(k); out.push(x)
    if (out.length === limit) break
  }
  return out
}
