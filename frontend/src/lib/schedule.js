// Which routine a date holds. Pure and dependency-free: api/schedule.js is a copy of this file
// (the server needs it for the "workout today" reminder) and schedule.test.js pins the two to
// the same answers.
//
// Order of precedence for a date:
//   1. a one-off override on that date (S.dayPlan: a routine id, or 'rest');
//   2. a fixed weekday slot (S.week: weekday → routine id) — a plan in "fixed days" mode, and
//      the personal trainer's routines, which always sit on their own days;
//   3. the active plan in "rotation" mode: on its training days the routines take turns in
//      order, carrying on from the last one actually done. A missed day does not skip a
//      routine — it moves to the next session, unless the person chose to skip it (plan.skips:
//      [{ r: routine id, d: date }], counted as if that routine had been done on that date).
//
// missedSession() finds the last planned session that came and went without a workout, so Home
// (and the morning reminder) can ask whether to do it today.

const pad = n => String(n).padStart(2, '0')
const wdOf = iso => new Date(iso + 'T12:00:00').getDay()
function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** The active plan's rotation — { plan, days, seq } — or null when it is not rotating. */
export function rotationOf(S) {
  const plan = (S.plans || []).find(p => p && p.id === S.activePlan)
  if (!plan || plan.mode !== 'rotation') return null
  const days = [...new Set((plan.days || []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))]
  // Bonus routines sit outside the rotation. A trainer's routines take part only in the trainer's
  // own rotating plan (plan.id 'pt'); on fixed days they have no plan and keep their weekdays.
  const seq = (S.routines || []).filter(r => r && r.plan === plan.id && !r.bonus).map(r => r.id)
  if (!days.length || !seq.length) return null
  return { plan, days, seq }
}

function fixedOn(S, wd) {
  const id = S.week && S.week[wd]
  return id && (S.routines || []).some(r => r.id === id) ? id : null
}

/** A day the rotation hands a routine to: one of its days, with no override and no fixed slot. */
function isSlot(S, rot, iso) {
  const wd = wdOf(iso)
  return rot.days.includes(wd) && (S.dayPlan || {})[iso] === undefined && !fixedOn(S, wd)
}

function rotationPick(S, rot, iso, today) {
  const { seq } = rot
  const skipped = (rot.plan.skips || []).filter(x => x && x.d && seq.includes(x.r)).map(x => ({ d: x.d, routineId: x.r }))
  const done = [...(S.workouts || []).filter(w => w && w.d && seq.includes(w.routineId)), ...skipped]
  const doneOn = d => { let id = null; for (const w of done) if (w.d === d) id = w.routineId; return id }
  // The routine after the most recent one done strictly before `d` (the first, if none).
  const nextFrom = d => {
    let last = null
    for (const w of done) if (w.d < d && (!last || w.d >= last.d)) last = w
    return last ? (seq.indexOf(last.routineId) + 1) % seq.length : 0
  }
  const already = doneOn(iso)
  if (already) return already
  if (!today || iso <= today) return seq[nextFrom(iso)]
  // A future date: count the rotation's sessions between today and then.
  const trainedToday = !!doneOn(today)
  let k = 0
  for (let d = today; d < iso; d = addDays(d, 1)) {
    if (d === today && trainedToday) continue
    if (isSlot(S, rot, d)) k++
  }
  return seq[(nextFrom(addDays(today, 1)) + k) % seq.length]
}

/** The routine id planned on `iso` (YYYY-MM-DD), or null for a rest day. `today` likewise. */
export function routineIdOn(S, iso, today) {
  const has = id => (S.routines || []).some(r => r.id === id)
  const ov = (S.dayPlan || {})[iso]
  if (ov === 'rest') return null
  if (ov && has(ov)) return ov
  const wd = wdOf(iso)
  const fixed = fixedOn(S, wd)
  if (fixed) return fixed
  const rot = rotationOf(S)
  if (!rot || !rot.days.includes(wd)) return null
  return rotationPick(S, rot, iso, today)
}

/** Weekdays (0 = Sunday) with something planned every week: fixed slots and rotation days. */
export function trainingWeekdays(S) {
  const out = new Set()
  for (let d = 0; d < 7; d++) if (fixedOn(S, d)) out.add(d)
  const rot = rotationOf(S)
  if (rot) rot.days.forEach(d => out.add(d))
  return [1, 2, 3, 4, 5, 6, 0].filter(d => out.has(d))
}

/**
 * The most recent planned session in the last week that passed without any workout that day,
 * after the last workout logged — { d, id } — or null. Nothing is asked once you trained today,
 * for a date already answered (S.missAck: the latest date dealt with) or skipped in a rotation,
 * or before the first workout ever (a new plan does not start with a reproach).
 */
export function missedSession(S, today) {
  const trained = new Set((S.workouts || []).map(w => w && w.d).filter(Boolean))
  if (trained.has(today)) return null
  let last = ''
  for (const d of trained) if (d < today && d > last) last = d
  if (!last) return null
  const rot = rotationOf(S)
  const skipped = new Set(rot ? (rot.plan.skips || []).map(x => x && x.d) : [])
  const ack = typeof S.missAck === 'string' ? S.missAck : ''
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, -i)
    if (d <= last || d <= ack || skipped.has(d)) break
    const id = routineIdOn(S, d, today)
    // Already on today's plan (moved here by hand): nothing left to ask.
    if (id) return S.dayPlan && S.dayPlan[today] === id ? null : { d, id }
  }
  return null
}
