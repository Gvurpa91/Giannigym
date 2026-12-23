// Lifts that stopped moving: for a personal trainer, an exercise whose best session (estimated
// 1RM, Epley, from completed sets) is three weeks old or more, with the client still doing it and
// not beating it since. Pure and dependency-free: api/stalled.js is a copy of this file (the
// server counts these for the client list) and stalled.test.js pins the two to the same answers.
//
// Only the last 12 weeks count, so an old record from before a break does not keep a lift
// "stalled" for ever. A lift needs 4 sessions in that window, one in the last 2 weeks, and 2
// since its best: one flat session is not a plateau.

export const STALL_DAYS = 21
const WINDOW_DAYS = 84
const RECENT_DAYS = 14
const MIN_SESSIONS = 4
const MIN_AFTER = 2
const REP_CAP = 12
const DAY = 86400000

const at = d => Date.parse(d + 'T12:00:00')

// The session's best completed set, as in lib/onerm.js bestSetOf (Epley, a single rep as is).
function bestOf(entry) {
  let best = null
  for (const s of (entry && entry.sets) || []) {
    if (!s || !s.done || s.t === 'w') continue
    const w = Number(s.w), r = Number(s.r)
    if (!isFinite(w) || !isFinite(r) || w <= 0 || r < 1 || r > REP_CAP) continue
    const est = Math.round((r === 1 ? w : w * (1 + Math.round(r) / 30)) * 10) / 10
    if (!best || est > best.est) best = { est, w }
  }
  return best
}

/**
 * The stalled lifts in a list of workouts, longest-stalled first:
 * [{ id, w (the weight of the best session's top set), since (its date), weeks }].
 */
export function stalledLifts(workouts, today) {
  const now = at(today)
  const ago = d => Math.round((now - at(d)) / DAY)
  const by = new Map()
  for (const w of workouts || []) {
    if (!w || !w.d || ago(w.d) > WINDOW_DAYS || ago(w.d) < 0) continue
    for (const e of w.entries || []) {
      const b = bestOf(e)
      if (!b) continue
      if (!by.has(e.id)) by.set(e.id, [])
      by.get(e.id).push({ d: w.d, ...b })
    }
  }
  const out = []
  for (const [id, list] of by) {
    list.sort((a, b) => a.d.localeCompare(b.d))
    if (list.length < MIN_SESSIONS || ago(list[list.length - 1].d) > RECENT_DAYS) continue
    let peak = list[0]
    for (const s of list) if (s.est > peak.est) peak = s
    if (ago(peak.d) < STALL_DAYS || list.filter(s => s.d > peak.d).length < MIN_AFTER) continue
    out.push({ id, w: peak.w, since: peak.d, weeks: Math.floor(ago(peak.d) / 7) })
  }
  return out.sort((a, b) => b.weeks - a.weeks || a.id.localeCompare(b.id))
}
