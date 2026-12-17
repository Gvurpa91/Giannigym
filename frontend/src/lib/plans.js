// Plans: routines grouped under a name ("Full body 2+1", "Push / Pull / Legs", "Running"), one
// of them active. The active plan decides what each day holds, in one of two modes:
//
//   - rotation: you pick the days you train and its routines take turns in order (A, B, A, B…),
//     carrying on from the last one done. A bonus routine sits outside the turn: Home offers it
//     on a day off. What a date holds is computed in lib/schedule.js.
//   - fixed:    each routine on its own weekdays, in S.week — how the app worked before plans.
//
// Data: S.plans = [{ id, name, emoji, mode, days, week }], S.activePlan = id, routine.plan = id,
// routine.bonus = true. A plan that is not active keeps its fixed days in `week` until it is
// active again. The personal trainer's routines (routine.pt) keep their own days in S.week
// whatever plan is active — unless the trainer sent them as a rotation: then they form a plan of
// their own (id 'pt', plan.pt = true, lib/trainer-plan.js) that only the trainer changes. The
// client can make it active or not, nothing else.
import { t } from './i18n.js'
import { uid } from './format.js'
import { rotationOf, routineIdOn } from './schedule.js'

export const MAIN_PLAN = 'main'
export const MODES = ['rotation', 'fixed']
const ORDER = [1, 2, 3, 4, 5, 6, 0]
const own = r => !!r && !r.pt

export const planName = p => (p && p.name) || (p && p.pt ? t('Your trainer’s plan') : t('My plan'))
export const activePlanOf = S => (S.plans || []).find(p => p.id === S.activePlan) || null
export const planById = (S, id) => (S.plans || []).find(p => p.id === id) || null
/** The plan's routines in their rotation order (bonus ones included). */
export const routinesOf = (S, planId) => (S.routines || []).filter(r => !!r && r.plan === planId)
/** The personal trainer's rotating plan: read-only for the client. */
export const isTrainerPlan = p => !!(p && p.pt)
/** The client's own plans: the ones it can add routines to, move routines into, edit. */
export const ownPlans = S => (S.plans || []).filter(p => p && !p.pt)
/** Routines of no (existing) plan: made by the Coach, imported before plans, … */
export const looseRoutines = S => (S.routines || []).filter(r => own(r) && !planById(S, r.plan))
export const trainerRoutines = S => (S.routines || []).filter(r => !!r && !!r.pt)
/** The trainer's routines on fixed weekdays (the ones that are in no plan). */
export const trainerFixedRoutines = S => trainerRoutines(S).filter(r => !planById(S, r.plan))

const cleanDays = days => ORDER.filter(d => (days || []).includes(d))

/**
 * Give a profile from before plans its first one, holding every routine it has, on the days it
 * already had: nothing changes until the person decides. Idempotent; runs on every save. The
 * plan id is fixed, so two devices migrating the same profile create the same plan.
 */
export function ensurePlans(S) {
  if (!S || Array.isArray(S.plans)) return S
  S.plans = []
  S.activePlan = null
  const mine = (S.routines || []).filter(own)
  if (mine.length) {
    S.plans.push({ id: MAIN_PLAN, name: '', mode: 'fixed', days: [], week: {} })
    mine.forEach(r => { if (!r.plan) r.plan = MAIN_PLAN })
    S.activePlan = MAIN_PLAN
  }
  return S
}

/** A new plan (not active). Rotation by default: pick the days, the routines take turns. */
export function createPlan(s, { name = '', emoji = '', mode = 'rotation', days = [] } = {}) {
  ensurePlans(s)
  const p = { id: uid(), name: String(name).slice(0, 40), emoji, mode: MODES.includes(mode) ? mode : 'rotation', days: cleanDays(days), week: {} }
  s.plans.push(p)
  return p
}

/** The plan new routines go into: the active one, created on the spot if there is none. */
export function planForNewRoutine(s) {
  ensurePlans(s)
  let p = activePlanOf(s)
  // The trainer's plan is not the client's to add to: a routine of its own goes in its own plan.
  if (isTrainerPlan(p)) {
    p = ownPlans(s)[0] || null
    if (!p) { p = { id: MAIN_PLAN, name: '', emoji: '', mode: 'rotation', days: [], week: {} }; s.plans.push(p) }
    return p
  }
  if (!p) {
    p = ownPlans(s)[0] || null
    if (!p) {
      // The very first plan gets the fixed id, like a migrated one, so two devices agree on it.
      p = { id: MAIN_PLAN, name: '', emoji: '', mode: 'rotation', days: [], week: {} }
      s.plans.push(p)
    }
    setActivePlan(s, p.id)
  }
  return p
}

const routineAt = (s, d) => (s.routines || []).find(r => r.id === s.week?.[d]) || null

/**
 * Make `id` the active plan. The plan that was active keeps its fixed days for later; your other
 * routines' days are cleared, so only one plan fills the week. The trainer's days stay.
 */
export function setActivePlan(s, id) {
  ensurePlans(s)
  const next = planById(s, id)
  if (!next) return
  s.week = s.week || {}
  const prev = activePlanOf(s)
  ORDER.forEach(d => {
    const r = routineAt(s, d)
    if (!own(r) || r.plan === next.id) return
    if (prev && r.plan === prev.id) prev.week = { ...(prev.week || {}), [d]: r.id }
    delete s.week[d]
  })
  if (next.mode === 'fixed') {
    Object.entries(next.week || {}).forEach(([d, rid]) => {
      const r = (s.routines || []).find(x => x.id === rid)
      if (r && r.plan === next.id && !s.week[d]) s.week[d] = rid
    })
  }
  next.week = {}
  s.activePlan = next.id
}

/** The weekdays a plan trains on, in either mode. */
export function planDays(s, p) {
  if (!p) return []
  if (p.mode === 'rotation') return cleanDays(p.days)
  const ids = new Set(routinesOf(s, p.id).map(r => r.id))
  const week = s.activePlan === p.id ? s.week || {} : p.week || {}
  return ORDER.filter(d => ids.has(week[d]))
}

/** Switch a plan between rotation and fixed days, keeping the same training days. */
export function setPlanMode(s, id, mode) {
  const p = planById(s, id)
  if (!p || !MODES.includes(mode) || p.mode === mode) return
  const days = planDays(s, p)
  const active = s.activePlan === p.id
  const mine = new Set(routinesOf(s, p.id).map(r => r.id))
  if (mode === 'rotation') {
    if (days.length) p.days = days
    if (active) ORDER.forEach(d => { if (mine.has(s.week?.[d])) delete s.week[d] })
    p.week = {}
  } else {
    // Hand the rotation's days out in order, as the rotation would in its first week.
    const seq = routinesOf(s, p.id).filter(r => !r.bonus)
    const week = {}
    if (seq.length) cleanDays(p.days).forEach((d, i) => { week[d] = seq[i % seq.length].id })
    if (active) Object.entries(week).forEach(([d, rid]) => { if (!routineAt(s, d)?.pt) s.week[d] = rid })
    else p.week = week
  }
  p.mode = mode
}

/** The days a rotation trains on. */
export function setPlanDays(s, id, days) {
  const p = planById(s, id)
  if (p) p.days = cleanDays(days)
}

export function renamePlan(s, id, name, emoji) {
  const p = planById(s, id)
  if (!p) return
  p.name = String(name || '').slice(0, 40)
  if (emoji !== undefined) p.emoji = emoji
}

/** Put a routine in another plan (or none). Its fixed days go with it only within one plan. */
export function moveRoutine(s, rid, planId) {
  const r = (s.routines || []).find(x => x.id === rid)
  if (!own(r) || r.plan === planId || isTrainerPlan(planById(s, planId))) return
  ORDER.forEach(d => { if (s.week?.[d] === rid) delete s.week[d] })
  ;(s.plans || []).forEach(p => { Object.keys(p.week || {}).forEach(d => { if (p.week[d] === rid) delete p.week[d] }) })
  if (planId) r.plan = planId
  else delete r.plan
}

/** Delete a plan and its routines (the workouts done with them stay in the history). */
export function removePlan(s, id) {
  const p = planById(s, id)
  if (!p) return
  const ids = new Set(routinesOf(s, id).map(r => r.id))
  s.routines = s.routines.filter(r => !ids.has(r.id))
  ORDER.forEach(d => { if (ids.has(s.week?.[d])) delete s.week[d] })
  Object.keys(s.dayPlan || {}).forEach(k => { if (ids.has(s.dayPlan[k])) delete s.dayPlan[k] })
  s.plans = s.plans.filter(x => x.id !== id)
  if (s.activePlan === id) {
    s.activePlan = null
    if (s.plans.length) setActivePlan(s, s.plans[0].id)
  }
}

/** Bonus routines of the active plan: offered on days off, never in the rotation. */
export const bonusRoutines = S => {
  const p = activePlanOf(S)
  return p ? routinesOf(S, p.id).filter(r => r.bonus) : []
}

/**
 * Answer "you skipped X — do it today?" (lib/schedule.js missedSession). Either way the date is
 * dealt with (S.missAck) and not asked again.
 *   - doIt: today holds the missed routine (a one-off on today, unless today already holds it).
 *   - skip: in a rotation the routine counts as done on its date, so the turn moves on; on
 *     fixed days there is nothing to move — the next session stays the next one.
 */
export function answerMissed(s, missed, today, doIt) {
  s.missAck = missed.d
  if (doIt) {
    if (routineIdOn(s, today, today) !== missed.id) { s.dayPlan = s.dayPlan || {}; s.dayPlan[today] = missed.id }
    return
  }
  const rot = rotationOf(s)
  if (rot && rot.seq.includes(missed.id)) rot.plan.skips = [...(rot.plan.skips || []), { r: missed.id, d: missed.d }].slice(-12)
}
