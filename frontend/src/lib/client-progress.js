// A personal trainer's read of one client's training, from GET /api/trainer/client/progress.
// That answer is a trimmed copy of the client's state (workouts, the custom exercises they use,
// and body data only with the client's consent), so these helpers work on it the same way the
// client's own Stats screen works on S.
import { bestSetOf } from './onerm.js'
import { setsDone, workoutVolume } from './history.js'
import { fmtNum } from './format.js'

const DAY = 86400000
// By the workout's date, as the server counts them for the client list.
const ts = w => (w.d ? Date.parse(w.d + 'T12:00:00') : w.start) || 0

/** Workouts in the last 30 days, the weekly average over the last 8 weeks, the last date. */
export function progressSummary(P, now = Date.now()) {
  const ws = P.workouts || []
  const last30 = ws.filter(w => ts(w) > now - 30 * DAY).length
  const last56 = ws.filter(w => ts(w) > now - 56 * DAY).length
  return { last30, perWeek: Math.round((last56 / 8) * 10) / 10, lastDate: ws.length ? ws[ws.length - 1].d : null, total: P.total ?? ws.length }
}

/**
 * The exercises the client trains most, with their strength trend: one point per session (best
 * estimated 1RM of that session) and the all-time best. Only exercises with a weight and reps
 * have an estimate; cardio and timed holds are left out.
 */
export function topExercises(P, n = 6) {
  const by = new Map()
  for (const w of P.workouts || []) {
    for (const e of w.entries || []) {
      const best = bestSetOf(e)
      if (!best) continue
      if (!by.has(e.id)) by.set(e.id, { id: e.id, points: [], best: null })
      const x = by.get(e.id)
      x.points.push({ t: ts(w), d: w.d, y: best.est, note: fmtNum(best.w) + ' × ' + best.r })
      if (!x.best || best.est > x.best.est) x.best = { ...best, d: w.d }
    }
  }
  return [...by.values()]
    .map(x => ({ ...x, sessions: x.points.length, last: x.points[x.points.length - 1] }))
    .sort((a, b) => b.sessions - a.sessions || b.last.t - a.last.t)
    .slice(0, n)
}

/** The most recent workouts, newest first, with their finished sets and volume. */
export function recentWorkouts(P, n = 8) {
  return (P.workouts || []).slice(-n).reverse().map(w => ({
    ...w, sets: setsDone(w), volume: workoutVolume(w),
    min: w.end && w.start ? Math.round((w.end - w.start) / 60000) : null
  }))
}

/** Body weight readings as chart points (only present when the client shares them). */
export const bodyweightPoints = P =>
  (P.body?.bodyweight || []).map(b => ({ t: b.t || Date.parse(b.d), y: b.w, d: b.d })).filter(p => p.y > 0)
