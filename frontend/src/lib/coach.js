// The AI Coach, on the client side: everything that decides what a proposal *does* to a plan.
//
// The server produces proposals; it never writes into your state. Applying one is ordinary
// local editing — snapshot, mutate the draft, log — which is what makes it work offline, sync
// like every other change, and stay reversible without the server knowing anything about it.
//
// Every function here is pure over a draft state `s` (call them inside store.update), so the
// interesting parts are testable without a browser, a server or an AI account. That matters
// more here than elsewhere in the app: this is the code that edits a plan on the strength of
// something a language model said, and "it looked right on my phone" is not a standard.

import { EXIDX } from './exercises.js'
import { modeOf, cleanupSg, fmtSec } from './history.js'
import { uid, DAYS } from './format.js'
import { validRest } from './rest.js'
import { mergePlan } from './plan-share.js'
import { ensurePlans, activePlanOf, setPlanDays } from './plans.js'
import { fromTrainer, PT_PREFIX } from './trainer-plan.js'
import { POLICIES } from './progression.js'
import { MAX_ALT } from './alternatives.js'
import { t } from './i18n.js'

// Bumping this re-prompts everyone: it means what we share, or who we share it with, changed.
export const CONSENT_VERSION = 1

// Bounds. The whole state has to stay inside the server's 5 MB body limit, and a Coach log
// that grows forever is exactly the kind of thing that eats it invisibly. Worst case here is
// ~75 KB; the namespace guard is the backstop for the case nobody predicted.
export const SNAPSHOT_MAX = 3
export const LOG_MAX = 50
const NAMESPACE_MAX = 256 * 1024

export const emptyCoach = () => ({
  consent: null, profile: null, cadence: 'off', lastReview: null, log: [], snapshots: []
})
const coachOf = s => (s.coach = s.coach || emptyCoach())

/* ============================ gating ============================ */

// One predicate, one place. Every Coach entry point in the UI is behind it, which is what
// makes "an instance with no provider is byte-identical to before" a claim worth testing.
//
// The demo build is the one exception, and it is deliberate: it has no backend and no
// account, but it does have a canned provider (lib/coach-demo.js), and hiding the app's most
// interesting feature from the page people are sent to look at it on would be a strange
// choice. The mobile build stays out — there is no server there to fake anything with.
export const coachAvailable = (config, user, { demo, mobile } = {}) =>
  mobile ? false : demo ? true : !!(config?.coach?.enabled && user)
export const hasConsent = S => !!S?.coach?.consent?.agreedAt && S.coach.consent.version === CONSENT_VERSION

/* ============================ plan fingerprint ============================ */

/**
 * Mirror of `canonicalPlan` in api/coach/payload.js — field for field, including the rule
 * that every absent value is written out as a zero so "no weight" and "0 kg" cannot hash
 * apart. If you change one, change both; coach.test.js checks them against shared fixtures.
 */
/**
 * The part of the profile the Coach works on: the active plan's routines, routines that belong
 * to no plan, and the personal trainer's (read-only). Plans that are not active stay out of it.
 * Mirror of coachRoutines in api/coach/payload.js — coach.test.js pins the two together.
 */
export function coachRoutines(S) {
  const plans = Array.isArray(S.plans) ? S.plans : null
  return (S.routines || []).filter(r => r && (r.pt || !plans || r.plan === S.activePlan || !plans.some(p => p && p.id === r.plan)))
}
export function canonicalPlan(S) {
  const p = (Array.isArray(S.plans) ? S.plans : []).find(x => x && x.id === S.activePlan)
  const mode = p ? (p.mode === 'fixed' ? 'fixed' : 'rotation') : ''
  return {
    plan: p ? mode + ':' + (mode === 'fixed' ? [] : [1, 2, 3, 4, 5, 6, 0].filter(d => (p.days || []).includes(d))).join(',') : '',
    routines: coachRoutines(S).map(r => ({
      id: r.id, name: r.name || '', prog: r.prog || '', bonus: r.bonus ? 1 : 0,
      ex: (r.ex || []).map(e => {
        const mode = modeOf(e)
        return {
          id: e.id, mode, sets: e.sets || 0,
          reps: mode === 'reps' ? (e.reps || 0) : 0,
          sec: mode === 'time' ? (e.sec || 0) : 0,
          min: mode === 'cardio' ? (e.min || 0) : 0,
          speed: mode === 'cardio' ? (e.speed || 0) : 0,
          weight: mode === 'cardio' ? 0 : (e.weight || 0),
          prog: e.prog || '', inc: e.inc || 0, repsMin: e.repsMin || 0, sg: e.sg || '', rest: e.rest || 0
        }
      })
    })),
    week: Object.fromEntries([1, 2, 3, 4, 5, 6, 0].filter(d => S.week?.[d]).map(d => [d, S.week[d]]))
  }
}

/** FNV-1a-ish 64-bit fingerprint. Mirror of hashPlan in api/coach/jobs.js. */
export function hashPlan(plan) {
  const canon = JSON.stringify({
    plan: plan?.plan || '',
    routines: (plan?.routines || []).map(r => [r.id, r.name, r.prog, r.bonus || 0, (r.ex || []).map(e =>
      [e.id, e.mode, e.sets, e.reps, e.sec, e.min, e.speed, e.weight, e.prog, e.inc, e.repsMin, e.sg, e.rest || 0].join(':')
    )]),
    week: Object.keys(plan?.week || {}).sort().map(k => k + '=' + plan.week[k])
  })
  let h1 = 0x811c9dc5, h2 = 0x01000193
  for (let i = 0; i < canon.length; i++) {
    const c = canon.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ ((c << 3) | i & 7), 0x85ebca6b) >>> 0
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
}
export const planHash = S => hashPlan(canonicalPlan(S))

/* ============================ staleness ============================ */

const findRoutine = (S, id) => (S.routines || []).find(r => r.id === id) || null
const findEx = (routine, id) => (routine?.ex || []).find(e => e.id === id) || null

/**
 * True when a change would touch what the personal trainer assigned: one of the trainer's
 * routines, a day that holds one, or moving one onto another day. The trainer owns those; the
 * server refuses such changes and the model is told to leave them alone, and this is the
 * check at apply time (an older proposal, or the trainer assigned routines since).
 */
export function touchesTrainer(S, c) {
  const r = c?.target?.routineId ? findRoutine(S, c.target.routineId) : null
  if (fromTrainer(r)) return true
  // The trainer's rotating plan: its days and its routines are the trainer's too.
  if ((c?.type === 'plan-days' || c?.type === 'add-routine') && activePlanOf(S)?.pt) return true
  if (c?.type === 'week') {
    if (fromTrainer(findRoutine(S, S.week?.[c.target?.weekday]))) return true
    if (c.after && fromTrainer(findRoutine(S, c.after))) return true
  }
  return false
}

/** The plan's current value for whatever a change is about — what `before` is checked against. */
export function currentValue(S, change) {
  const r = findRoutine(S, change.target?.routineId)
  const e = change.target?.exId ? findEx(r, change.target.exId) : null
  switch (change.type) {
    case 'sets': return e?.sets ?? null
    case 'reps': return e?.reps ?? null
    case 'repsMin': return e?.repsMin ?? null
    case 'sec': return e?.sec ?? null
    case 'inc': return e?.inc ?? null
    case 'exercise-prog': return e?.prog ?? null
    case 'routine-prog': return r?.prog ?? null
    case 'rename-routine': return r?.name ?? null
    case 'week': return S.week?.[change.target?.weekday] ?? null
    case 'rest': return e?.rest ?? null
    case 'bonus': return !!r?.bonus
    default: return undefined            // structural changes have no single scalar to compare
  }
}

/**
 * Mark what can no longer be applied. Two independent checks, because they fail differently:
 * the whole proposal is stale when the plan has moved since it was computed, and an individual
 * change is stale when the thing it names is gone or has already been changed by hand.
 *
 * A stale change is disabled, never silently skipped — someone who edited their plan on
 * another device should be told why the suggestion is greyed out.
 */
export function markStale(proposal, S) {
  if (!proposal) return proposal
  const planMoved = !!proposal.planHash && proposal.planHash !== planHash(S)
  const changes = (proposal.changes || []).map(c => {
    const r = c.target?.routineId ? findRoutine(S, c.target.routineId) : null
    if (touchesTrainer(S, c)) return { ...c, status: 'locked' }
    let stale = false
    if (!['add-routine', 'week', 'plan-days'].includes(c.type) && !r) stale = true
    else if (c.type === 'plan-days' && activePlanOf(S)?.mode !== 'rotation') stale = true
    else if (c.target?.exId && !findEx(r, c.target.exId)) stale = true
    else {
      const cur = currentValue(S, c)
      // `before` is what the Coach saw. If the live plan disagrees, someone has already
      // changed it — applying would silently overwrite their edit with a stale premise.
      if (cur !== undefined && c.before != null && cur !== c.before && cur !== null) stale = true
    }
    return { ...c, status: stale ? 'stale' : (c.status === 'stale' ? 'proposed' : c.status || 'proposed') }
  })
  return { ...proposal, planMoved, changes }
}
export const applicable = proposal => (proposal?.changes || []).filter(c => c.status !== 'stale' && c.status !== 'locked')

/* ============================ validation ============================ */

/** Client-side mirror of the server's gate — the plan must survive a bad day at either end. */
export function validateProposal(p) {
  if (!p || typeof p !== 'object') throw new Error(t('That proposal can’t be read.'))
  if (p.bundle) {
    if (!Array.isArray(p.bundle.routines) || !p.bundle.routines.length) throw new Error(t('That proposal can’t be read.'))
    return true
  }
  if (!Array.isArray(p.changes)) throw new Error(t('That proposal can’t be read.'))
  for (const c of p.changes) {
    if (!CHANGE_APPLY[c.type]) throw new Error(t('That proposal can’t be read.'))
  }
  return true
}

/* ============================ snapshots & revert ============================ */

const clone = o => JSON.parse(JSON.stringify(o))

/** Snapshot `{routines, week}` before touching either. The unit of revert (FR-30/31). */
export function pushSnapshot(s, proposalId, label) {
  const c = coachOf(s)
  c.snapshots = [...(c.snapshots || []), {
    at: Date.now(), proposalId: proposalId || null, label: label || '',
    routines: clone(s.routines || []), week: clone(s.week || {}),
    // Plans moved with routines: a created plan adds one, and may make it the active one.
    ...(Array.isArray(s.plans) ? { plans: clone(s.plans), activePlan: s.activePlan ?? null } : {})
  }].slice(-SNAPSHOT_MAX)
  trim(s)
}

/**
 * Put the plan back the way it was before the last applied change-set.
 *
 * Workouts are untouched, and that is not an oversight: the log is what happened. Reverting a
 * plan re-derives every future target from that same history, which is exactly what the
 * progression engine does anyway.
 */
export function revertLast(s) {
  const c = coachOf(s)
  const snap = (c.snapshots || []).pop()
  if (!snap) return false
  // The trainer's routines are not the Coach's to roll back: keep them (and their days) as they
  // are now, even if the trainer changed or assigned them after the snapshot was taken.
  const ptNow = (s.routines || []).filter(fromTrainer)
  const ptIds = new Set(ptNow.map(r => r.id))
  const isPt = id => ptIds.has(id) || String(id || '').startsWith(PT_PREFIX)
  s.routines = [...clone(snap.routines).filter(r => !fromTrainer(r)), ...clone(ptNow)]
  const week = clone(snap.week || {})
  Object.keys(week).forEach(d => { if (isPt(week[d])) delete week[d] })
  Object.keys(s.week || {}).forEach(d => { if (ptIds.has(s.week[d])) week[d] = s.week[d] })
  s.week = week
  if (Array.isArray(snap.plans)) {
    // Same for the trainer's rotating plan: as it is now, or gone if the trainer removed it.
    const ptPlanNow = (s.plans || []).find(p => p && p.pt)
    s.plans = [...clone(snap.plans).filter(p => !p.pt), ...(ptPlanNow ? [clone(ptPlanNow)] : [])]
    s.activePlan = snap.activePlan ?? null
    if (s.activePlan && !s.plans.some(p => p.id === s.activePlan)) s.activePlan = s.plans[0]?.id ?? null
  }
  appendLog(s, { kind: 'revert', at: Date.now(), proposalId: snap.proposalId, summary: t('Reverted the last Coach changes.') })
  return true
}
export const canRevert = S => !!(S?.coach?.snapshots || []).length

/* ============================ the log ============================ */

export function appendLog(s, entry) {
  const c = coachOf(s)
  c.log = [...(c.log || []), { id: entry.id || uid(), ...entry }].slice(-LOG_MAX)
  trim(s)
}

/**
 * Last line of defence for the 5 MB sync body: if the Coach namespace ever outgrows its
 * budget, drop the oldest history rather than let a PUT start failing for reasons nobody
 * would connect to this feature.
 */
function trim(s) {
  const c = coachOf(s)
  let guard = 0
  while (JSON.stringify(c).length > NAMESPACE_MAX && guard++ < 60) {
    if ((c.snapshots || []).length > 1) c.snapshots.shift()
    else if ((c.log || []).length > 1) c.log.shift()
    else break
  }
}

/* ============================ applying a created plan ============================ */

/**
 * Accepting a created plan is importing a plan file (FR-18) as a plan of its own: routines
 * arrive as new ones with fresh ids in a new plan (rotation by default, bonus routines kept
 * apart), existing routines, plans and history are never touched, and it only becomes the
 * active plan if you asked for that — the previous one stays under "Your plans".
 */
export function applyCreatedPlan(s, proposal, { schedule } = {}) {
  validateProposal(proposal)
  ensurePlans(s)            // so the snapshot holds the plans as they were, and revert restores them
  pushSnapshot(s, proposal.id, t('Before the Coach’s plan'))
  const bundle = proposal.bundle
  // The Coach's `why` texts are for the review screen; they have no place in the routine data.
  const stripped = {
    ...bundle,
    routines: bundle.routines.map(r => ({ ...r, why: undefined, ex: r.ex.map(e => ({ ...e, why: undefined, name: undefined })) }))
  }
  // A new schedule never takes the days that hold the trainer's routines.
  const ptDays = Object.entries(s.week || {}).filter(([, id]) => fromTrainer(findRoutine(s, id)))
  const res = mergePlan(s, stripped, { schedule, plan: { name: bundle.name || '', mode: bundle.mode } })
  ptDays.forEach(([d, id]) => { s.week[d] = id })
  appendLog(s, {
    kind: 'create', at: Date.now(), proposalId: proposal.id,
    summary: proposal.summary || '', routines: res.routines, iteration: proposal.iteration || 1
  })
  return res
}

/* ============================ applying a change-set ============================ */

// One implementation per allowed type. The object is the closed list on this side of the
// wire: a type with no entry here cannot be applied, whatever the server let through.
const CHANGE_APPLY = {
  'add-exercise': (s, c) => {
    const r = need(findRoutine(s, c.target.routineId))
    const a = c.after || {}
    const e = { id: a.id, sets: a.sets || 3, mode: a.mode || 'reps' }
    if (e.mode === 'cardio') { e.min = a.min || 20; e.speed = a.speed || 8 }
    else if (e.mode === 'time') e.sec = a.sec || 45
    else e.reps = a.reps || 10
    if (a.weight > 0) e.weight = a.weight
    if (POLICIES.includes(a.prog)) e.prog = a.prog
    const alt = cleanAlts(a.alt, a.id)
    if (alt.length) e.alt = alt
    const at = Number.isInteger(a.position) ? Math.min(a.position, r.ex.length) : r.ex.length
    r.ex.splice(at, 0, e)
    cleanupSg(r.ex)
  },
  'remove-exercise': (s, c) => {
    const r = need(findRoutine(s, c.target.routineId))
    r.ex = r.ex.filter(e => e.id !== c.target.exId)
    cleanupSg(r.ex)
  },
  'swap-exercise': (s, c) => {
    const r = need(findRoutine(s, c.target.routineId))
    const i = r.ex.findIndex(e => e.id === c.target.exId)
    if (i < 0) throw new Error('missing exercise')
    const old = r.ex[i], a = c.after || {}
    // Keep the old prescription unless the Coach deliberately changed it: a swap is about the
    // movement, and silently resetting sets and reps would be a second change nobody approved.
    r.ex[i] = { ...old, id: a.id, ...(a.sets ? { sets: a.sets } : {}), ...(a.reps ? { reps: a.reps } : {}), ...(a.weight > 0 ? { weight: a.weight } : {}) }
    // The slot keeps its alternatives. When the new main was one of them, the old main takes
    // its place in the list, so nothing the person could switch to is lost.
    if (Array.isArray(old.alt)) {
      const alt = cleanAlts(old.alt.map(x => (x === a.id ? old.id : x)), a.id)
      if (alt.length) r.ex[i].alt = alt
      else delete r.ex[i].alt
    }
  },
  sets: (s, c) => { need(findExIn(s, c)).sets = c.after },
  reps: (s, c) => { need(findExIn(s, c)).reps = c.after },
  repsMin: (s, c) => { need(findExIn(s, c)).repsMin = c.after },
  sec: (s, c) => { need(findExIn(s, c)).sec = c.after },
  cardio: (s, c) => {
    const e = need(findExIn(s, c))
    if (c.after?.min != null) e.min = c.after.min
    if (c.after?.speed != null) e.speed = c.after.speed
  },
  inc: (s, c) => { need(findExIn(s, c)).inc = c.after },
  'exercise-prog': (s, c) => { need(findExIn(s, c)).prog = c.after },
  'routine-prog': (s, c) => { need(findRoutine(s, c.target.routineId)).prog = c.after },
  reorder: (s, c) => {
    const r = need(findRoutine(s, c.target.routineId))
    const by = new Map(r.ex.map(e => [e.id, e]))
    const next = c.after.map(id => by.get(id)).filter(Boolean)
    if (next.length !== r.ex.length) throw new Error('incomplete reorder')
    r.ex = next
    cleanupSg(r.ex)
  },
  superset: (s, c) => {
    const r = need(findRoutine(s, c.target.routineId))
    const i = r.ex.findIndex(e => e.id === c.target.exId)
    if (i < 0) throw new Error('missing exercise')
    if (!c.after?.link) { delete r.ex[i].sg; cleanupSg(r.ex); return }
    const j = r.ex.findIndex(e => e.id === c.after.with)
    if (j < 0) throw new Error('missing partner')
    // Supersets are a property of adjacency in this app; move the partner next to it first.
    const [partner] = r.ex.splice(j, 1)
    const at = r.ex.findIndex(e => e.id === c.target.exId)
    r.ex.splice(at + 1, 0, partner)
    const tag = uid().slice(0, 6)
    r.ex[at].sg = tag
    r.ex[at + 1].sg = tag
  },
  rest: (s, c) => {
    const e = need(findExIn(s, c))
    if (c.after == null) delete e.rest
    else e.rest = c.after
  },
  bonus: (s, c) => {
    const r = need(findRoutine(s, c.target.routineId))
    if (c.after) r.bonus = true
    else delete r.bonus
  },
  'plan-days': (s, c) => {
    const p = need(activePlanOf(s))
    if (p.mode !== 'rotation') throw new Error('not a rotation')
    setPlanDays(s, p.id, c.after)
  },
  'add-routine': (s, c) => {
    const a = c.after
    s.routines.push({
      id: uid(), name: a.name, emoji: a.emoji || '🏋️',
      // Into the plan being followed, so it shows up in its turn or on its days.
      ...(activePlanOf(s) ? { plan: s.activePlan } : {}),
      ...(POLICIES.includes(a.prog) ? { prog: a.prog } : {}),
      ex: a.ex.map(e => ({
        id: e.id, sets: e.sets || 3, mode: e.mode || 'reps',
        ...(e.mode === 'time' ? { sec: e.sec || 45 } : { reps: e.reps || 10 }),
        ...(validRest(e.rest) ? { rest: e.rest } : {}),
        ...(cleanAlts(e.alt, e.id).length ? { alt: cleanAlts(e.alt, e.id) } : {})
      }))
    })
  },
  'remove-routine': (s, c) => {
    const id = c.target.routineId
    s.routines = s.routines.filter(r => r.id !== id)
    // A week pointing at a routine that no longer exists reads as a rest day anyway; clearing
    // it keeps the plan honest rather than merely harmless.
    Object.keys(s.week || {}).forEach(d => { if (s.week[d] === id) delete s.week[d] })
  },
  'rename-routine': (s, c) => { need(findRoutine(s, c.target.routineId)).name = c.after },
  alternatives: (s, c) => {
    const e = need(findExIn(s, c))
    const alt = cleanAlts(c.after, e.id)
    if (alt.length) e.alt = alt
    else delete e.alt
  },
  week: (s, c) => {
    const d = c.target.weekday
    if (c.after == null || c.after === 'rest') delete s.week[d]
    else s.week[d] = c.after
  }
}
export const CHANGE_TYPES = Object.keys(CHANGE_APPLY)

/** Alternatives as the app stores them: known ids, not the main, unique, at most MAX_ALT. */
function cleanAlts(list, mainId) {
  if (!Array.isArray(list)) return []
  return [...new Set(list.map(x => (x && typeof x === 'object' ? x.id : x)))]
    .filter(id => typeof id === 'string' && id !== mainId && EXIDX[id]).slice(0, MAX_ALT)
}

function findExIn(s, c) { return findEx(findRoutine(s, c.target.routineId), c.target.exId) }
function need(x) { if (!x) throw new Error('missing target'); return x }

/**
 * Apply the accepted subset, atomically (FR-30).
 *
 * Atomic comes free from how the store works: `update()` hands us a throwaway clone and only
 * keeps it if we return normally. Throwing part-way through therefore discards every change
 * this function already made, which is precisely the transaction we want — no half-applied
 * change-set, ever.
 */
export function applyChangeSet(s, proposal, acceptedIds) {
  validateProposal(proposal)
  const accepted = new Set(acceptedIds || [])
  const changes = (proposal.changes || []).filter(c => accepted.has(c.id) && c.status !== 'stale' && c.status !== 'locked' && !touchesTrainer(s, c))
  if (!changes.length) return { applied: 0 }

  pushSnapshot(s, proposal.id, t('Before the Coach’s changes'))
  const applied = []
  for (const c of changes) {
    CHANGE_APPLY[c.type](s, c)
    applied.push({ id: c.id, type: c.type, target: c.target, before: c.before, after: c.after, why: c.why, status: 'accepted' })
  }
  const rejected = (proposal.changes || [])
    .filter(c => !accepted.has(c.id))
    .map(c => ({ id: c.id, type: c.type, why: c.why, status: 'rejected' }))

  appendLog(s, {
    kind: 'review', at: Date.now(), proposalId: proposal.id,
    summary: proposal.summary || '', evidence: proposal.evidence || null,
    notes: proposal.notes || [], decisions: [...applied, ...rejected]
  })
  coachOf(s).lastReview = { at: Date.now() }
  return { applied: applied.length, rejected: rejected.length }
}

/** Turned down whole, or expired: recorded so a later review knows not to re-propose it. */
export function recordDismissal(s, proposal) {
  appendLog(s, {
    kind: proposal.kind === 'create' ? 'create' : 'review', at: Date.now(), proposalId: proposal.id,
    summary: proposal.summary || '', dismissed: true,
    decisions: (proposal.changes || []).map(c => ({ id: c.id, type: c.type, why: c.why, status: 'rejected' }))
  })
  if (proposal.kind !== 'create') coachOf(s).lastReview = { at: Date.now() }
}

/* ============================ display helpers ============================ */

// Library names are lower case; titles show them as names ("Barbell Full Squat"), the rest of
// the sentence stays as the language writes it.
const titled = s => String(s).replace(/(^|[\s(/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
export const exName = id => (EXIDX[id]?.n ? titled(EXIDX[id].n) : t('Unknown exercise'))

/** Human label for a change, used on the review screen and in the log. */
export function changeTitle(c) {
  const ex = c.target?.exId ? exName(c.target.exId) : null
  switch (c.type) {
    case 'add-exercise': return t('Add {0}', exName(c.after?.id))
    case 'remove-exercise': return t('Drop {0}', ex)
    case 'swap-exercise': return t('Swap {0} for {1}', ex, exName(c.after?.id))
    case 'sets': return t('{0}: sets', ex)
    case 'reps': return t('{0}: reps', ex)
    case 'repsMin': return t('{0}: rep-range floor', ex)
    case 'sec': return t('{0}: hold time', ex)
    case 'cardio': return t('{0}: duration & pace', ex)
    case 'inc': return t('{0}: load step', ex)
    case 'exercise-prog': return t('{0}: progression', ex)
    case 'routine-prog': return t('Routine progression')
    case 'reorder': return t('Reorder exercises')
    case 'superset': return c.after?.link ? t('Superset {0} with {1}', ex, exName(c.after.with)) : t('Unlink superset on {0}', ex)
    case 'add-routine': return t('Add routine “{0}”', c.after?.name)
    case 'remove-routine': return t('Remove a routine')
    case 'rename-routine': return t('Rename routine to “{0}”', c.after)
    case 'week': return t('Change what’s planned on one day')
    case 'rest': return t('{0}: rest between sets', ex)
    case 'bonus': return c.after ? t('Make “{0}” a bonus routine', c.routineName || '') : t('Put “{0}” back in the rotation', c.routineName || '')
    case 'plan-days': return t('Change your training days')
    case 'alternatives': return t('{0}: alternatives', ex)
    default: return c.type
  }
}

/** Short before/after strings for the diff column. */
export function changeValues(c) {
  const fmt = v => {
    if (v == null) return '—'
    if (Array.isArray(v)) return v.length ? v.map(x => exName(typeof x === 'object' ? x.id : x)).join(', ') : '—'
    if (typeof v === 'object') return v.id ? exName(v.id) : v.name || JSON.stringify(v)
    return String(v)
  }
  if (['add-exercise', 'add-routine', 'reorder'].includes(c.type)) return null
  if (['remove-exercise', 'remove-routine'].includes(c.type)) return null
  if (c.type === 'rest') return { before: c.before == null ? t('Default') : fmtSec(c.before), after: c.after == null ? t('Default') : fmtSec(c.after) }
  if (c.type === 'plan-days') return { before: (c.before || []).map(d => t(DAYS[d])).join(' ') || '—', after: (c.after || []).map(d => t(DAYS[d])).join(' ') }
  if (c.type === 'bonus') return null
  return { before: fmt(c.before), after: fmt(c.after) }
}
