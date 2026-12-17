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
//  - A bundle in rotation mode (bundle.plan.mode) becomes a plan of its own on the client, id
//    'pt', marked pt: its routines take turns on the trainer's days (lib/schedule.js), bonus
//    ones outside the turn. It becomes the active plan when it first arrives; the client may
//    switch back to one of its own plans afterwards. In fixed mode there is no such plan: the
//    routines sit on their weekdays whatever plan is active, as before.
import { buildPlanBundle, parsePlan } from './plan-share.js'
import { uid } from './format.js'
import { ensurePlans, setActivePlan } from './plans.js'

export const PT_PREFIX = 'pt_'
export const PT_PLAN = 'pt'
export const fromTrainer = r => !!(r && r.pt)

// The trainer's rotating plan goes; whatever was active falls back to one of the client's own.
function dropPtPlanEntry(s) {
  if (!Array.isArray(s.plans) || !s.plans.some(p => p.id === PT_PLAN)) return
  s.plans = s.plans.filter(p => p.id !== PT_PLAN)
  if (s.activePlan === PT_PLAN) {
    s.activePlan = null
    if (s.plans.length) setActivePlan(s, s.plans[0].id)
  }
}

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
    // The trainer's rotating plan stays too, now one of the client's own.
    ;(s.plans || []).forEach(p => { if (p.id === PT_PLAN) delete p.pt })
    delete s.ptPlan
    return 'released'
  }
  if (!bundle) {                                   // trainer removed them (or never assigned)
    const had = mine.length > 0
    dropRoutines(s, new Set(mine.map(r => r.id)))
    dropPtPlanEntry(s)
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
  const rotation = bundle.plan && bundle.plan.mode === 'rotation'
  const fresh = b.routines.map(r => ({
    id: PT_PREFIX + r.id,
    name: r.name || '—',
    emoji: r.emoji,
    ...(r.prog ? { prog: r.prog } : {}),
    ...(r.bonus ? { bonus: true } : {}),
    ...(rotation ? { plan: PT_PLAN } : {}),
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
  if (rotation) {
    // The trainer's rotating plan: no fixed weekdays for its routines.
    Object.keys(s.week).forEach(d => { if (s.week[d]?.startsWith(PT_PREFIX)) delete s.week[d] })
    ensurePlans(s)
    const days = (bundle.plan.days || []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6)
    let p = s.plans.find(x => x.id === PT_PLAN)
    const isNew = !p
    if (isNew) { p = { id: PT_PLAN, week: {} }; s.plans.push(p) }
    Object.assign(p, { pt: true, name: b.name || '', emoji: '', mode: 'rotation', days })
    if (isNew) setActivePlan(s, PT_PLAN)
  } else {
    dropPtPlanEntry(s)
    // The trainer's days win; the client's other days stay.
    const week = b.week || {}
    if (Object.keys(week).length) {
      Object.keys(s.week).forEach(d => { if (!week[d] && s.week[d]?.startsWith(PT_PREFIX)) delete s.week[d] })
      Object.entries(week).forEach(([d, rid]) => { s.week[d] = PT_PREFIX + rid })
    }
  }
  s.ptPlan = mark
  return 'updated'
}

/* ---------- the trainer's editor of one client's routines (views/ClientEditor.jsx) ---------- */
// The editor works on a draft: { name, mode, days, week, routines, customEx }, a client's whole
// program. It goes to the server as a bundle (same shape the client receives), saved as a draft
// until the trainer sends it.

const WEEK_DAYS = [0, 1, 2, 3, 4, 5, 6]

/** An empty program: rotation, no days yet. */
export const emptyDraft = (name = '') => ({ name, mode: 'rotation', days: [], week: {}, routines: [], customEx: [] })

/** A bundle (sent, saved draft, template, ready-made program) as an editor draft. */
export function draftFromBundle(b) {
  if (!b || !Array.isArray(b.routines)) return emptyDraft()
  const ids = new Set(b.routines.map(r => r.id))
  const week = {}
  Object.entries(b.week || {}).forEach(([d, id]) => { if (ids.has(id)) week[d] = id })
  // A bundle from before plans (or a fixed one) keeps its weekdays; a rotation its days.
  const mode = b.plan && b.plan.mode === 'rotation' ? 'rotation' : b.plan ? 'fixed' : (Object.keys(week).length ? 'fixed' : 'rotation')
  const days = mode === 'rotation' ? (b.plan?.days || []).filter(d => WEEK_DAYS.includes(d)) : []
  return {
    name: b.name || '', mode, days, week: mode === 'fixed' ? week : {},
    routines: b.routines.map(r => ({ id: r.id, name: r.name || '', emoji: r.emoji, ...(r.prog ? { prog: r.prog } : {}), ...(r.bonus ? { bonus: true } : {}), ex: (r.ex || []).map(e => ({ ...e })) })),
    customEx: (b.customEx || []).map(c => ({ ...c }))
  }
}

/**
 * The bundle for a draft. `myCustomEx` is the trainer's own custom exercises: one picked in the
 * editor lives there, and travels with the bundle so the client can resolve it.
 */
export function bundleFromDraft(d, myCustomEx = []) {
  const known = [...(d.customEx || []), ...myCustomEx.filter(c => !(d.customEx || []).some(x => x.id === c.id))]
  const b = buildPlanBundle({ routines: d.routines, customEx: known, week: d.mode === 'fixed' ? d.week : {} }, d.name)
  delete b.exported
  b.routines.forEach((r, i) => { if (d.routines[i].bonus) r.bonus = true })
  b.week = Object.fromEntries(Object.entries(b.week).filter(([, id]) => !d.routines.find(r => r.id === id)?.bonus))
  b.plan = d.mode === 'rotation' ? { mode: 'rotation', days: [...(d.days || [])].sort() } : { mode: 'fixed' }
  return b
}

/** One of the trainer's own plans as a bundle: its routines, mode, days and bonus marks. */
export function bundleOfPlan(S, planId) {
  const p = (S.plans || []).find(x => x.id === planId)
  const list = (S.routines || []).filter(r => r && !fromTrainer(r) && r.plan === planId)
  if (!p || !list.length) return null
  const active = S.activePlan === p.id
  const fixedWeek = p.mode === 'fixed' ? (active ? S.week || {} : p.week || {}) : {}
  const d = {
    name: p.name || '', mode: p.mode === 'fixed' ? 'fixed' : 'rotation', days: p.mode === 'fixed' ? [] : (p.days || []),
    week: Object.fromEntries(Object.entries(fixedWeek).filter(([, id]) => list.some(r => r.id === id))),
    routines: list.map(r => ({ id: r.id, name: r.name, emoji: r.emoji, ...(r.prog ? { prog: r.prog } : {}), ...(r.bonus ? { bonus: true } : {}), ex: r.ex || [] })),
    customEx: []
  }
  return bundleFromDraft(d, S.customEx || [])
}

/** Fresh routine ids: a template or a program dropped into a draft must not collide with it. */
export function withFreshIds(b) {
  const map = {}
  ;(b.routines || []).forEach(r => { map[r.id] = uid() })
  return {
    ...b,
    routines: (b.routines || []).map(r => ({ ...r, id: map[r.id] })),
    week: Object.fromEntries(Object.entries(b.week || {}).filter(([, id]) => map[id]).map(([d, id]) => [d, map[id]]))
  }
}

// Compared by value, whatever order the keys come in (the server rebuilds the objects).
const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']'
  : v && typeof v === 'object' ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
  : JSON.stringify(v ?? null)
const same = (a, b) => stable(a) === stable(b)

/**
 * What a draft changes compared with what the client has: the routines that are new or edited
 * (by id), how many were removed, whether the days or mode changed, and a total for the
 * "N changes not sent" line. With nothing sent yet, everything counts as new.
 */
export function draftChanges(draftBundle, sentBundle) {
  const sent = new Map((sentBundle?.routines || []).map(r => [r.id, r]))
  const changed = new Set()
  const exChanged = {}
  for (const r of draftBundle.routines || []) {
    const was = sent.get(r.id)
    if (!was) { changed.add(r.id); continue }
    const { ex, ...rest } = r
    const { ex: wasEx, ...wasRest } = was
    const diff = new Set()
    ;(ex || []).forEach((e, i) => { if (!same(e, (wasEx || [])[i])) diff.add(i) })
    if (diff.size || (ex || []).length !== (wasEx || []).length || !same(rest, wasRest)) { changed.add(r.id); exChanged[r.id] = diff }
  }
  const removed = [...sent.keys()].filter(id => !(draftBundle.routines || []).some(r => r.id === id)).length
  const sched = !same(draftBundle.plan || { mode: 'fixed' }, sentBundle?.plan || { mode: 'fixed' }) || !same(draftBundle.week, sentBundle?.week || {}) || (draftBundle.name || '') !== (sentBundle?.name || '')
  return { changed, exChanged, removed, schedule: !!sentBundle && sched, count: changed.size + removed + (sentBundle && sched ? 1 : 0) }
}
