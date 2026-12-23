// Exercise alternatives: a routine slot can name up to MAX_ALT other exercises that train the
// same thing ("hack squat — or leg press, or goblet squat if it's taken"). During a workout
// the slot can be switched to any of them, for that session only; the routine is unchanged.
//
// Stored on the routine entry as `alt: [exerciseId, …]`. An alternative is only an id: it
// borrows the slot's sets, reps, rest and superset, but its load comes from its own history,
// because a leg-press weight says nothing about a hack squat.
import { buildSets } from './history.js'
import { nextPrescription, applyPrescription } from './progression.js'

export const MAX_ALT = 3

/** The slot's usable alternatives: unique, not the main exercise itself, at most MAX_ALT. */
export function altsOf(cfg) {
  if (!cfg || !Array.isArray(cfg.alt)) return []
  const out = []
  for (const id of cfg.alt) {
    if (typeof id !== 'string' || !id || id === cfg.id || out.includes(id)) continue
    out.push(id)
    if (out.length === MAX_ALT) break
  }
  return out
}

/** Add an alternative to a routine entry (in place). Returns false when it can't be added. */
export function addAlt(cfg, id) {
  const cur = altsOf(cfg)
  if (!id || id === cfg.id || cur.includes(id) || cur.length >= MAX_ALT) return false
  cfg.alt = [...cur, id]
  return true
}

/** Remove an alternative from a routine entry (in place); drops the field when empty. */
export function removeAlt(cfg, id) {
  const next = altsOf(cfg).filter(x => x !== id)
  if (next.length) cfg.alt = next
  else delete cfg.alt
}

/**
 * The exercises a workout entry can be switched between: the planned main first, then its
 * alternatives. Empty when the entry has nothing to switch to.
 */
export const optionsOf = entry => (entry && Array.isArray(entry.opts) && entry.opts.length > 1 ? entry.opts : [])

/** Stamp the switch options on a workout entry built from a routine entry. */
export function withOptions(entry, cfg) {
  const alts = altsOf(cfg)
  return alts.length ? { ...entry, opts: [cfg.id, ...alts] } : entry
}

/** The exercise the routine planned for this entry, whatever it has been switched to since. */
export const mainOf = entry => optionsOf(entry)[0] || entry?.slot?.id || entry?.target?.id || entry?.id

/**
 * True when the entry can be switched right now: it has a set still to do. Any exercise can be
 * picked — the slot's alternatives are just offered first.
 */
export const canSwitch = entry => !!entry && Array.isArray(entry.sets) && entry.sets.some(s => !s.done)

/**
 * The routine entry a workout entry was built from, as { routine, cfg }, or null (freestyle,
 * an exercise added mid-workout, or a routine edited since so the slot no longer matches).
 */
export function slotOf(S, A, entry) {
  const routine = A?.routineId ? (S.routines || []).find(r => r.id === A.routineId) : null
  if (!routine || !entry) return null
  const main = mainOf(entry)
  const byIdx = Number.isInteger(entry.slotIdx) ? routine.ex[entry.slotIdx] : null
  const cfg = byIdx && byIdx.id === main ? byIdx : routine.ex.find(c => c.id === main)
  return cfg ? { routine, cfg } : null
}

/**
 * Whether to offer saving the exercise an entry was switched to as one of the slot's
 * alternatives: the switch is to something new (not the planned exercise, not already an
 * alternative), at least one set was done on it — so it is a real stand-in, not a mis-tap —,
 * the slot has a free place, and the question was not answered yet.
 */
export function altOffer(S, A, entry) {
  if (!entry || entry.altAsked || !entry.sets.some(s => s.done)) return null
  const main = mainOf(entry)
  if (entry.id === main) return null
  const slot = slotOf(S, A, entry)
  if (!slot) return null
  const alts = altsOf(slot.cfg)
  if (alts.includes(entry.id) || alts.length >= MAX_ALT) return null
  return { ...slot, main, id: entry.id }
}

/**
 * Switch the entry at `idx` of an active workout to exercise `newId` (mutates `A`, call inside
 * store.update). The prescription is rebuilt from `newId`'s own history.
 *
 *  - Nothing logged yet: the entry is replaced where it stands.
 *  - Some sets logged: those stay on the exercise they were done on — history, PRs and the
 *    next prescription for it must keep reading true. The new exercise takes the entry's place
 *    (and its superset, if any) with the sets still to do, and becomes the current one. The
 *    logged part moves just after the entry's superset, outside it and marked `swapped`, so the
 *    workout screen does not offer it as another exercise to alternate with.
 *
 * Returns the index of the entry to show next, or -1 when nothing changed.
 */
export function switchEntry(S, A, idx, newId, routine) {
  const entry = A.entries[idx]
  if (!entry || !newId || newId === entry.id) return -1
  // The planned exercise stays first; one picked outside the alternatives joins the list, so
  // switching back to it (or to the planned one) stays a tap away for the rest of the session.
  const known = optionsOf(entry).length ? optionsOf(entry) : [mainOf(entry)]
  const opts = known.includes(newId) ? known : [...known, newId]
  const doneSets = entry.sets.filter(s => s.done)
  const remaining = entry.sets.length - doneSets.length
  if (remaining < 1) return -1

  // The slot's prescription as planned (kept on `slot` from the first switch on, so switching
  // back finds it intact), retargeted. The planned weight belongs to the main exercise: an
  // alternative never trained before starts from its own history or from 0, not from it.
  const slot = entry.slot || entry.target || {}
  const { alt, ...base } = slot
  const target = { ...base, id: newId }
  if (newId !== opts[0]) delete target.weight
  const cfg = { ...target, sets: remaining }
  const plan = nextPrescription(S, cfg, routine)
  const fresh = { id: newId, ...(entry.sg ? { sg: entry.sg } : {}), ...(Number.isInteger(entry.slotIdx) ? { slotIdx: entry.slotIdx } : {}),
    opts, slot, target, plan, sets: applyPrescription(buildSets(S, cfg), plan) }

  if (!doneSets.length) {
    A.entries[idx] = fresh
    A.cur = idx
    return idx
  }
  const { sg, ...rest } = entry
  const logged = { ...rest, sets: doneSets, swapped: true }
  // End of the superset the entry belongs to: consecutive entries sharing its sg.
  let end = idx
  while (sg && A.entries[end + 1]?.sg === sg) end++
  A.entries[idx] = fresh
  A.entries.splice(end + 1, 0, logged)
  A.cur = idx
  return idx
}

/**
 * For each routine slot that has alternatives, the alternative done there in the last workout of
 * this routine, if it was not the planned exercise: { [slotIdx]: exerciseId }. Saved workouts
 * mark which slot each exercise filled (`si`); older ones without it are matched by exercise.
 * When a slot was switched midway, the exercise with the most sets wins.
 */
export function lastPicks(S, routine) {
  const out = {}
  if (!routine) return out
  const last = [...(S.workouts || [])].filter(w => w.routineId === routine.id)
    .sort((a, b) => (b.end || b.start || 0) - (a.end || a.start || 0))[0]
  if (!last) return out
  const tagged = last.entries.some(e => Number.isInteger(e.si))
  routine.ex.forEach((cfg, k) => {
    const opts = [cfg.id, ...altsOf(cfg)]
    if (opts.length < 2) return
    const done = e => e.sets.filter(s => s.done).length
    const cands = last.entries.filter(e => opts.includes(e.id) && (!tagged || e.si === k || !Number.isInteger(e.si)) && done(e) > 0)
    if (!cands.length) return
    const best = cands.reduce((a, b) => (done(b) > done(a) ? b : a))
    if (best.id !== cfg.id) out[k] = best.id
  })
  return out
}

/** The workout's units without the logged parts of switched exercises (see switchEntry). */
export function liveUnits(entries, units) {
  return units.filter(u => !(u.length === 1 && (entries[u[0]]?.swapped || entries[u[0]]?.removed)))
}
