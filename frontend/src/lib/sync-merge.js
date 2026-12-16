// Three-way merge of two copies of the app state that both moved on from a common base.
//
// The server keeps one state file per profile and a revision number. A device remembers the
// revision (and a copy of the state) it last agreed with the server on: the BASE. When it saves
// and the server has moved past that revision (another device, or this one offline for a while),
// the server answers 409 with its copy, and this merge folds the two together:
//
//   - lists of records (workouts, routines, custom exercises, weigh-ins, measurements) merge
//     record by record: added on either side → kept; deleted on one side and untouched on the
//     other → deleted; changed on one side only → that side's version;
//   - plain objects (exWeights, exNotes, week, dayPlan, reminder, …) merge key by key the same way;
//   - single values take the side that changed them.
//
// When both sides changed the same record or value, the local copy wins: it is the device the
// person is holding. Records are never merged field by field (a routine is its exercise list).
// Without a base (first sync after updating, or a device whose base could not be stored),
// nothing is deleted: both sides' records are kept and the local copy wins on conflicts.

/** Top-level lists that hold records, and the field that identifies a record. */
export const KEYED = { workouts: 'id', routines: 'id', plans: 'id', customEx: 'id', bodyweight: 'd', measures: 'd' }

/** Never merged: bookkeeping, and the in-progress workout that stays on its device. */
const SKIP = new Set(['_ts', '_rev', 'active'])

const isPlain = v => v != null && typeof v === 'object' && !Array.isArray(v)

/** Deep equality that does not depend on key order. */
export function same(a, b) {
  if (a === b) return true
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => same(x, b[i]))
  const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined)
  return ka.length === kb.length && ka.every(k => same(a[k], b[k]))
}

/** The parts of a state that sync compares: no bookkeeping, no in-progress workout. */
export function syncable(S) {
  const out = {}
  for (const k of Object.keys(S || {})) if (!SKIP.has(k) && S[k] !== undefined) out[k] = S[k]
  return out
}

// One value with a known base: the side that changed it wins; if both did, local.
function pick(B, L, R, hasBase, stats) {
  if (!hasBase) { if (L === undefined) return R; if (R !== undefined && !same(L, R)) stats.conflicts++; return L }
  if (same(L, B)) { if (!same(R, B)) stats.fromServer++; return R }
  if (!same(R, B) && !same(L, R)) stats.conflicts++
  return L
}

function mergeMap(B, L, R, hasBase, stats) {
  const out = {}
  for (const k of new Set([...Object.keys(L || {}), ...Object.keys(R || {})])) {
    const v = pick(hasBase ? (B || {})[k] : undefined, (L || {})[k], (R || {})[k], hasBase, stats)
    if (v !== undefined) out[k] = v
  }
  return out
}

function mergeList(B, L, R, key, hasBase, stats) {
  const byKey = a => { const m = new Map(); for (const x of a || []) if (x && x[key] != null) m.set(x[key], x); return m }
  const b = byKey(B), l = byKey(L), r = byKey(R)
  const out = []
  let appended = false
  // Local order first: it is what this device shows. Records without a key are local-only data.
  for (const x of L || []) {
    if (!x || x[key] == null) { out.push(x); continue }
    const k = x[key]
    if (r.has(k)) { out.push(pick(b.get(k), x, r.get(k), hasBase && b.has(k), stats)); continue }
    // Not on the server: new here, or deleted there.
    if (hasBase && b.has(k) && same(x, b.get(k))) { stats.fromServer++; continue }   // deleted there, untouched here
    out.push(x)
  }
  for (const x of R || []) {
    if (!x || x[key] == null || l.has(x[key])) continue
    const k = x[key]
    // Not here: new on the server, or deleted here.
    if (hasBase && b.has(k) && same(x, b.get(k))) continue                            // deleted here, untouched there
    out.push(x); stats.fromServer++; appended = true
  }
  // Dated records stay in date order; workouts that arrived from the server are slotted in by
  // start time (the app appends them in that order) rather than tacked on at the end.
  if (key === 'd') out.sort((p, q) => (p.d < q.d ? -1 : p.d > q.d ? 1 : 0))
  else if (appended && out.every(w => w && typeof w.start === 'number')) out.sort((p, q) => p.start - q.start)
  return out
}

/**
 * Merge `local` and `server`, both descended from `base` (null when unknown).
 * Returns { state, fromServer, conflicts }: the merged syncable state (no _ts/_rev/active),
 * how many records or values came from the server, and how many were changed on both sides
 * (local kept).
 */
export function mergeStates(base, local, server) {
  const hasBase = !!base
  const stats = { fromServer: 0, conflicts: 0 }
  const B = hasBase ? syncable(base) : {}, L = syncable(local), R = syncable(server)
  const out = {}
  for (const k of new Set([...Object.keys(L), ...Object.keys(R)])) {
    const b = B[k], l = L[k], r = R[k]
    let v
    if (KEYED[k] && (Array.isArray(l) || Array.isArray(r))) v = mergeList(Array.isArray(b) ? b : [], l, r, KEYED[k], hasBase, stats)
    else if ((isPlain(l) || l == null) && (isPlain(r) || r == null) && (l != null || r != null) && (b == null || isPlain(b))) {
      // An object that one side created or cleared (null ↔ {…}) is a single value, not a map.
      v = l == null || r == null ? pick(b, l, r, hasBase, stats) : mergeMap(b, l, r, hasBase && b != null, stats)
    } else v = pick(b, l, r, hasBase, stats)
    if (v !== undefined) out[k] = v
  }
  return { state: out, ...stats }
}
