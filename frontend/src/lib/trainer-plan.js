// Routines a personal trainer assigns to a client.
//
// The server keeps them apart from the client's state (api/trainer-plan.js) and hands the app a
// versioned bundle in the shared-plan format. This file does the two ends of that:
//  - buildAssignBundle: on the trainer's device, a bundle of some of its own routines;
//  - applyTrainerPlan: on the client's device, merge the bundle into the local state.
//
// Rules on the client (the defaults agreed for phase 3):
//  - The trainer owns the structure. Each assigned routine has a stable id (pt_<trainer's id>)
//    and a `pt` mark; when the version changes, the trainer's routines replace the local copies.
//    The client may adjust them in between (weights, sets, alternatives) — the next update
//    from the trainer wins.
//  - With a schedule, the trainer's days replace whatever was on those days; the other days keep
//    the client's own routines.
//  - The client's own routines are never touched.
//  - Trainer removed the routines → they go. Client left the trainer → they stay, as its own.
import { buildPlanBundle, parsePlan } from './plan-share.js'
import { uid } from './format.js'

export const PT_PREFIX = 'pt_'
export const fromTrainer = r => !!(r && r.pt)

/** Trainer side: a bundle of the chosen routines (and their days, if asked) for one client. */
export function buildAssignBundle(S, routineIds, { week = true } = {}) {
  const pick = new Set(routineIds)
  const own = { ...S, routines: (S.routines || []).filter(r => pick.has(r.id) && !fromTrainer(r)) }
  const b = buildPlanBundle(own, '')
  const sent = new Set(own.routines.map(r => r.id))
  b.week = week ? Object.fromEntries(Object.entries(b.week).filter(([, id]) => sent.has(id))) : {}
  return b
}

function dropRoutines(s, ids) {
  if (!ids.size) return
  s.routines = s.routines.filter(r => !ids.has(r.id))
  Object.keys(s.week || {}).forEach(d => { if (ids.has(s.week[d])) delete s.week[d] })
  Object.keys(s.dayPlan || {}).forEach(d => { if (ids.has(s.dayPlan[d])) delete s.dayPlan[d] })
}

/**
 * Merge the server's answer into a draft state (call inside store.update).
 * `res` is GET /api/me/plan: { client, plan: { version, updatedAt, byName, bundle|null } | null }.
 * Returns what happened: 'updated' | 'removed' | 'released' | null (nothing to do).
 */
export function applyTrainerPlan(s, res) {
  s.routines = s.routines || []
  s.week = s.week || {}
  s.dayPlan = s.dayPlan || {}
  const mine = s.routines.filter(fromTrainer)
  const plan = res && res.plan
  const bundle = plan && plan.bundle

  if (!res || !res.client) {                       // not (or no longer) a trainer's client
    if (!mine.length) { delete s.ptPlan; return null }
    mine.forEach(r => { delete r.pt })
    delete s.ptPlan
    return 'released'
  }
  if (!bundle) {                                   // trainer removed them (or never assigned)
    const had = mine.length > 0
    dropRoutines(s, new Set(mine.map(r => r.id)))
    s.ptPlan = plan ? { v: plan.version, by: plan.byName || '' } : undefined
    if (!s.ptPlan) delete s.ptPlan
    return had ? 'removed' : null
  }

  const b = parsePlan(bundle)
  const wantIds = b.routines.map(r => PT_PREFIX + r.id)
  // Same version and every routine still there: keep the client's adjustments. (A routine can
  // go missing without a version change, e.g. "New plan" replacing everything — put it back.)
  if (s.ptPlan && s.ptPlan.v === plan.version && wantIds.every(id => s.routines.some(r => r.id === id && fromTrainer(r)))) return null

  // Custom exercises: reuse the client's own with the same name and body part, else add.
  s.customEx = s.customEx || []
  const exIdMap = {}
  b.customEx.forEach(c => {
    const same = s.customEx.find(x => (x.n || '').toLowerCase() === (c.n || '').toLowerCase() && x.bp === c.bp)
    if (same) { exIdMap[c.id] = same.id; return }
    const nid = uid()
    exIdMap[c.id] = nid
    s.customEx.push({ id: nid, n: c.n, bp: c.bp, ...(c.desc ? { desc: c.desc } : {}) })
  })
  const mark = { v: plan.version, by: plan.byName || '' }
  const fresh = b.routines.map(r => ({
    id: PT_PREFIX + r.id,
    name: r.name || '—',
    emoji: r.emoji,
    ...(r.prog ? { prog: r.prog } : {}),
    ex: (r.ex || []).map(e => ({ ...e, id: exIdMap[e.id] || e.id, ...(e.alt ? { alt: e.alt.map(id => exIdMap[id] || id) } : {}) })),
    pt: mark
  }))

  // Replace in place so the routine order the client sees stays stable; new ones go at the end.
  const keep = new Set(wantIds)
  dropRoutines(s, new Set(mine.map(r => r.id).filter(id => !keep.has(id))))
  fresh.forEach(r => {
    const i = s.routines.findIndex(x => x.id === r.id)
    if (i >= 0) s.routines[i] = r; else s.routines.push(r)
  })
  // The trainer's days win; the client's other days stay.
  const week = b.week || {}
  if (Object.keys(week).length) {
    Object.keys(s.week).forEach(d => { if (!week[d] && s.week[d]?.startsWith(PT_PREFIX)) delete s.week[d] })
    Object.entries(week).forEach(([d, rid]) => { s.week[d] = PT_PREFIX + rid })
  }
  s.ptPlan = mark
  return 'updated'
}
