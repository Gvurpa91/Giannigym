// Plate math for bar exercises: which plates go on each side for a given total, and the
// warm-up ramp before the first work set. Settings live in S.plates[unit] (bar weight per kind of
// bar, plates you have); anything missing falls back to the defaults below.

/** Kind of bar for an exercise's equipment, or null when plates do not apply. */
export function barKind(eq) {
  if (eq === 'barbell' || eq === 'olympic barbell') return 'bar'
  if (eq === 'ez barbell') return 'ez'
  if (eq === 'trap bar') return 'trap'
  if (eq === 'smith machine') return 'smith'
  return null
}
export const BAR_KINDS = ['bar', 'ez', 'trap', 'smith']

const DEF = {
  kg: { bars: { bar: 20, ez: 10, trap: 25, smith: 15 }, plates: [25, 20, 15, 10, 5, 2.5, 1.25], all: [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5] },
  lb: { bars: { bar: 45, ez: 25, trap: 55, smith: 35 }, plates: [45, 35, 25, 10, 5, 2.5], all: [55, 45, 35, 25, 15, 10, 5, 2.5, 1.25] },
}

/** The plate settings in force for a unit: { bars, plates, all }. */
export function plateSettings(S, unit = S?.unit || 'kg') {
  const d = DEF[unit] || DEF.kg
  const mine = (S && S.plates && S.plates[unit]) || {}
  const plates = Array.isArray(mine.plates) && mine.plates.length ? [...mine.plates].sort((a, b) => b - a) : d.plates
  return { bars: { ...d.bars, ...(mine.bars || {}) }, plates, all: d.all }
}

const r2 = x => Math.round(x * 1000) / 1000

/**
 * Plates per side for `total` on a bar of `bar`, heaviest first, with the plates available.
 * `rest` is what could not be loaded (both sides together); `under` when total is below the bar.
 */
export function platesFor(total, bar, plates) {
  const tot = Number(total) || 0
  if (tot < bar) return { side: [], rest: 0, under: true }
  let left = r2((tot - bar) / 2)
  const side = []
  for (const p of [...plates].sort((a, b) => b - a)) {
    while (left + 1e-9 >= p && side.length < 30) { side.push(p); left = r2(left - p) }
  }
  return { side, rest: r2(left * 2), under: false }
}

/**
 * Warm-up sets before a work set of `work`: about 50% × 8, 70% × 5, 85% × 3, rounded down to
 * what can be loaded. On a bar the first set is never below the empty bar, and repeats and sets
 * at or above the work weight are dropped, so a light work set gets fewer warm-ups.
 */
export function warmupSets(work, { bar = 0, step = 2.5 } = {}) {
  const w = Number(work) || 0
  if (w <= 0) return []
  const out = []
  for (const [pct, r] of [[0.5, 8], [0.7, 5], [0.85, 3]]) {
    let x = Math.floor((w * pct) / step + 1e-9) * step
    if (bar) x = Math.max(bar, x)
    x = r2(x)
    if (x <= 0 || x >= w || out.some(s => s.w === x)) continue
    out.push({ w: x, r, t: 'w', done: false })
  }
  return out
}
