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

/** True when the entry can be switched right now: it has options and a set still to do. */
export const canSwitch = entry => optionsOf(entry).length > 0 && entry.sets.some(s => !s.done)

/**
 * Switch the entry at `idx` of an active workout to exercise `newId` (mutates `A`, call inside
 * store.update). The prescription is rebuilt from `newId`'s own history.
 *
 *  - Nothing logged yet: the entry is replaced where it stands.
 *  - Some sets logged: those stay on the exercise they were done on — history, PRs and the
 *    next prescription for it must keep reading true — and the sets still to do move to a new
 *    entry right after it. That entry becomes the current one.
 *
 * Returns the index of the entry to show next, or -1 when nothing changed.
 */
export function switchEntry(S, A, idx, newId, routine) {
  const entry = A.entries[idx]
  const opts = optionsOf(entry)
  if (!entry || !opts.includes(newId) || newId === entry.id) return -1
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
  const fresh = { id: newId, ...(entry.sg ? { sg: entry.sg } : {}), opts, slot, target, plan, sets: applyPrescription(buildSets(S, cfg), plan) }

  if (!doneSets.length) {
    A.entries[idx] = fresh
    A.cur = idx
    return idx
  }
  entry.sets = doneSets
  A.entries.splice(idx + 1, 0, fresh)
  A.cur = idx + 1
  return idx + 1
}
