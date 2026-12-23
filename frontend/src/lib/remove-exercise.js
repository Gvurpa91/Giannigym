// Taking an exercise out: of the workout in progress (only this session, unless asked to drop it
// from the routine too) and of a routine being edited. Both are undoable from a toast, so the
// helpers return what the undo needs.
import { cleanupSg } from './history.js'
import { slotOf } from './alternatives.js'

const clone = x => JSON.parse(JSON.stringify(x))

/** How many sets of an entry are logged. */
export const doneCount = entry => (entry?.sets || []).filter(s => s.done).length

/**
 * The routine slot an entry can also be dropped from, as { routine, cfg, k }, or null: none for
 * a freestyle session, an exercise added mid-workout, or a routine assigned by a trainer (its
 * exercises are the trainer's).
 */
export function removableSlot(S, A, entry) {
  const slot = slotOf(S, A, entry)
  if (!slot || slot.routine.pt) return null
  const k = slot.routine.ex.indexOf(slot.cfg)
  return k < 0 ? null : { ...slot, k }
}

/**
 * Take the entry at `idx` out of the active workout `A` (mutates `S`/`A`; call inside
 * store.update). Returns the entry index to show next, or -1 when nothing was removed.
 *
 *  - `keepSets` with sets logged: the logged sets stay in the session, as a finished part out
 *    of any superset and marked `removed` (counted in the workout, never offered again).
 *    Otherwise the entry goes entirely.
 *  - `fromRoutine`: the exercise also leaves the routine it came from, when it has one that is
 *    the user's own (see removableSlot); the other entries' slot positions follow.
 */
export function removeFromSession(S, A, idx, { keepSets = true, fromRoutine = false } = {}) {
  const entry = A?.entries?.[idx]
  if (!entry) return -1
  if (fromRoutine) {
    const slot = removableSlot(S, A, entry)
    if (slot) {
      slot.routine.ex.splice(slot.k, 1)
      cleanupSg(slot.routine.ex)
      A.entries.forEach(e => {
        if (!Number.isInteger(e.slotIdx)) return
        if (e.slotIdx === slot.k) delete e.slotIdx
        else if (e.slotIdx > slot.k) e.slotIdx--
      })
    }
  }
  const done = entry.sets.filter(s => s.done)
  const sg = entry.sg
  A.entries.splice(idx, 1)
  if (keepSets && done.length) {
    const { sg: _sg, ...rest } = entry
    let at = idx
    while (sg && at < A.entries.length && A.entries[at].sg === sg) at++
    A.entries.splice(at, 0, { ...rest, sets: done, removed: true })
  }
  cleanupSg(A.entries)
  // Next up: the first exercise still in play from where the removed one stood, else the last
  // one before it.
  const live = i => A.entries[i] && !A.entries[i].removed && !A.entries[i].swapped
  let next = -1
  for (let i = idx; i < A.entries.length; i++) if (live(i)) { next = i; break }
  if (next < 0) for (let i = Math.min(idx, A.entries.length) - 1; i >= 0; i--) if (live(i)) { next = i; break }
  A.cur = Math.max(0, next)
  A.lastAt = Date.now()
  return next
}

/** What an undo of removeFromSession needs: the session's entries and position, and the routine. */
export function sessionSnapshot(S, A) {
  const r = A?.routineId ? (S.routines || []).find(x => x.id === A.routineId) : null
  return { id: A.id, entries: clone(A.entries), cur: A.cur, routineId: r ? r.id : null, routineEx: r ? clone(r.ex) : null }
}

/** Put back what sessionSnapshot saved, if the same workout is still open (mutates `S`). */
export function restoreSession(S, snap) {
  if (S.active && S.active.id === snap.id) {
    S.active.entries = snap.entries
    S.active.cur = snap.cur
  }
  const r = snap.routineId && (S.routines || []).find(x => x.id === snap.routineId)
  if (r && snap.routineEx) r.ex = snap.routineEx
}

/** Remove exercise `i` of a routine's list (mutates `ex`), returning what undoRoutineRemove needs. */
export function removeFromRoutine(ex, i) {
  const snap = clone(ex)
  ex.splice(i, 1)
  cleanupSg(ex)
  return snap
}
