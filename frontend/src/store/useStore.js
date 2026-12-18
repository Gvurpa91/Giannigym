import { create } from 'zustand'
import { api } from '../lib/api.js'
import { localTZ } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { registerCustom } from '../lib/exercises.js'
import { DEMO, DEMO_SEEDED } from '../lib/demo.js'
import { MOBILE, nativeLoad, nativeSave, syncReminder } from '../lib/mobile.js'
import { applyTrainerPlan, fromTrainer } from '../lib/trainer-plan.js'
import { mergeStates, same, syncable } from '../lib/sync-merge.js'
import { ensurePlans } from '../lib/plans.js'

const KEY = 'gym_state_v1'
let warned413 = false
export const DEF = {
  unit: 'kg', restSec: 90, sound: true, keepAwake: true, lang: 'en',
  theme: 'light', accent: 'signal', body: 'male', targetW: null,
  bodyweight: [], measures: [], routines: [], week: {}, dayPlan: {},
  exWeights: {}, exNotes: {}, workouts: [], active: null, lastBackup: null, backupSnooze: null, customEx: [], gifSize: 'full',
  // effort: which per-set effort scale is logged — 'none' | 'rir' | 'rpe'. null, not 'none', so
  // that a profile which never chose (loaded state is overlaid on DEF, on every path: local,
  // server pull, backup import) still falls back to the `showRir` boolean this replaced and
  // keeps the column it had. See effortOf.
  reminder: { on: false, time: '08:00', tz: null }, effort: null,
  // AI Coach (issue: AI enablement). null until the profile opts in — a null namespace is the
  // same app it was before the feature existed, which is what Epic F asks for. Shape and
  // bounds live in lib/coach.js.
  coach: null,
  // Rule-based program builder: the last answers given, so rebuilding starts from them.
  // Structured only (goal, days, time, equipment, exercise ids to avoid) — no free text.
  builderProfile: null
}
const clone = o => JSON.parse(JSON.stringify(o))

function loadState() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return ensurePlans(Object.assign(clone(DEF), JSON.parse(raw)))
  } catch (e) { /* ignore */ }
  return clone(DEF)
}

// Sync bookkeeping (see lib/sync-merge.js): the server revision this device's copy is based on,
// and that revision's state — the common ancestor a three-way merge needs after a conflict.
// The base is a second copy of the data in localStorage; if it does not fit, merges fall back to
// keeping everything from both sides (nothing deleted on one side is lost on the other).
const SYNC_REV = 'gym_rev', SYNC_BASE = 'gym_base'
const readRev = () => { const v = localStorage.getItem(SYNC_REV); return v == null || v === '' ? null : Number(v) }
const readBase = () => { try { const r = localStorage.getItem(SYNC_BASE); return r ? JSON.parse(r) : null } catch { return null } }
const saveSync = (rev, state) => {
  localStorage.setItem(SYNC_REV, String(rev))
  try { localStorage.setItem(SYNC_BASE, JSON.stringify(syncable(state))) } catch { localStorage.removeItem(SYNC_BASE) }
}
const clearSync = () => { localStorage.removeItem(SYNC_REV); localStorage.removeItem(SYNC_BASE) }

const hasData = st => !!((st.workouts || []).length || (st.routines || []).length || (st.bodyweight || []).length)

export const useStore = create((set, get) => {
  let pushTm = null
  let pushing = null, pushAgain = false
  let saveTm = null

  // Mobile build: mirror the state into a file in the app's data directory (survives WebView
  // storage eviction) and keep the native reminder schedule in step with the weekly plan.
  const nativePersist = () => {
    clearTimeout(saveTm)
    saveTm = setTimeout(() => { saveTm = null; nativeSave(get().S); syncReminder(get().S) }, 800)
  }

  // The whole state is written to localStorage once things settle, not on every tap: with
  // years of history each write serialises a megabyte or more, and doing it inline made every
  // checked set wait for it. The write is flushed when the app is hidden or the page goes away,
  // and a full storage no longer throws out of update() — that used to drop the change itself.
  let writeTm = null
  let storageWarned = false
  const writeLocal = () => {
    clearTimeout(writeTm); writeTm = null
    try { localStorage.setItem(KEY, JSON.stringify(get().S)); storageWarned = false }
    catch (e) {
      if (storageWarned) return
      storageWarned = true
      import('./useUI.js').then(m => m.useUI.getState().toast(get().user
        ? t('This device is out of storage space. Your data is still saved on the server.')
        : t('This device is out of storage space. Export a backup from Settings now.'))).catch(() => {})
    }
  }
  const scheduleWrite = () => { clearTimeout(writeTm); writeTm = setTimeout(writeLocal, 300) }

  const persist = (S, push = true) => {
    ensurePlans(S)   // every path in (local, pull, merge, backup, demo) lands here
    S._ts = Date.now()
    registerCustom(S.customEx)
    set({ S })
    scheduleWrite()
    if (MOBILE) nativePersist()
    if (push && get().user) {
      clearTimeout(pushTm)
      pushTm = setTimeout(() => get().pushState(), 1500)
    }
  }

  // A setting changed right before switching away/closing the tab must not get lost mid-debounce
  // (e.g. setting the reminder time then immediately backgrounding to test it). On mobile the
  // same applies to the file mirror — backgrounding is often the last thing before the OS
  // kills the app.
  window.addEventListener('pagehide', () => { if (writeTm) writeLocal() })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return
    if (writeTm) writeLocal()
    if (MOBILE && saveTm) {
      clearTimeout(saveTm)
      saveTm = null
      nativeSave(get().S)
    }
    if (pushTm) {
      clearTimeout(pushTm)
      pushTm = null
      get().pushState()
    }
  })

  // Take the server's copy as it is (keeping this device's in-progress workout).
  const adopt = (state, rev) => {
    const active = get().S.active
    const next = Object.assign(clone(DEF), state)
    delete next._rev
    if (active) next.active = active
    persist(next, false)
    saveSync(rev, state)
    localStorage.removeItem('gym_dirty')
  }
  // Fold the server's copy into this one (three-way, against the stored base). The server's
  // copy becomes the new base; the caller saves the merged result on top of its revision.
  const mergeIn = server => {
    const S = get().S
    const r = mergeStates(readBase(), S, server)
    const next = Object.assign(clone(DEF), r.state)
    if (S.active) next.active = S.active
    persist(next, false)
    saveSync(Number.isInteger(server._rev) ? server._rev : 0, server)
    localStorage.setItem('gym_dirty', '1')
    if (r.fromServer) import('./useUI.js').then(m => m.useUI.getState().toast(t('Added the changes made on another device.'))).catch(() => {})
  }

  // Everything a sign-out leaves behind on this device, whichever way it was triggered.
  const clearLocalSession = () => {
    get().setUser(null)
    localStorage.removeItem('gym_guest')
    localStorage.removeItem('gym_dirty')
    clearSync()
    localStorage.removeItem(KEY)
    // The app language stays: the sign-in screen that follows should read like the app did.
    persist({ ...clone(DEF), lang: get().S.lang || DEF.lang }, false)
  }

  return {
    S: (() => { const s = loadState(); registerCustom(s.customEx); return s })(),
    user: (() => { try { return JSON.parse(localStorage.getItem('gym_user')) || null } catch { return null } })(),
    ready: false,
    // Instance capabilities from GET /api/config. `config.coach` is present only when the
    // owner has both enabled the Coach and connected a provider — every Coach entry point in
    // the app hangs off it, so an unconfigured instance renders exactly what it always did.
    config: null,

    /** Write the pending state to localStorage now (before a reload, for instance). */
    flushLocal() { if (writeTm) writeLocal() },

    // Mutate a draft of S via producer fn, then persist + schedule sync.
    update(mut, push = true) {
      const S = clone(get().S)
      mut(S)
      persist(S, push)
    },
    replaceState(S, push = false) { persist(clone(S), push) },

    isGuest: () => localStorage.getItem('gym_guest') === '1',
    setGuest(v) { if (v) localStorage.setItem('gym_guest', '1'); else localStorage.removeItem('gym_guest'); set({}) },

    setUser(u) {
      const was = get().user?.id
      if (u) { localStorage.setItem('gym_user', JSON.stringify(u)); localStorage.removeItem('gym_guest') }
      else localStorage.removeItem('gym_user')
      set({ user: u })
      // /api/config depends on who is signed in (an admin-only Coach shows up for the admin
      // alone), so a different account means asking again.
      if ((u?.id || null) !== (was || null) && !MOBILE && !DEMO) api('/api/config').then(config => set({ config })).catch(() => {})
    },

    // Save to the server on top of the revision this copy is based on. If the server has moved
    // on (another device saved meanwhile), it answers 409 with its copy: merge, then save again.
    // One save at a time; a change made while one is in flight is saved right after it.
    async pushState() {
      if (!get().user) return
      clearTimeout(pushTm)
      // Already saving: queue one more, and let the caller wait for that one too.
      if (pushing) { pushAgain = true; return pushing.then(() => pushing || undefined) }
      pushing = (async () => {
        for (let attempt = 0; attempt < 3; attempt++) {
          const sent = clone(get().S); delete sent.active
          try {
            const r = await api('/api/data', { method: 'PUT', body: JSON.stringify({ state: sent, base: readRev() }) })
            saveSync(r.rev ?? 0, sent)
            if (same(syncable(get().S), syncable(sent))) localStorage.removeItem('gym_dirty')
            else { localStorage.setItem('gym_dirty', '1'); pushAgain = true }   // edited during the save
            return
          } catch (e) {
            if (e && e.status === 409 && e.data?.state) { mergeIn(e.data.state); continue }
            localStorage.setItem('gym_dirty', '1')
            // Offline is retried quietly; a refusal for size never fixes itself, so say it once.
            if (e && e.status === 413 && !warned413) {
              warned413 = true
              import('./useUI.js').then(m => m.useUI.getState().toast(t('Sync failed: your data is larger than the server accepts. Export a backup from Settings.'))).catch(() => {})
            }
            return
          }
        }
        localStorage.setItem('gym_dirty', '1')   // still racing another device: next save retries
      })().finally(() => {
        pushing = null
        if (pushAgain) { pushAgain = false; get().pushState() }
      })
      return pushing
    },
    async pullState() {
      try {
        const { state } = await api('/api/data')
        const S = get().S
        if (!state) { if (hasData(S)) await get().pushState(); return }
        const rev = Number.isInteger(state._rev) ? state._rev : 0
        if (!hasData(S)) { adopt(state, rev); return }
        const base = readBase()
        // Unsaved local changes: compared with the base when there is one; otherwise the old rule.
        const dirty = base ? !same(syncable(S), base)
          : localStorage.getItem('gym_dirty') === '1' || (S._ts || 0) > (state._ts || 0)
        const current = base && readRev() === rev
        if (!dirty) { if (!current) adopt(state, rev); return }
        if (!current) mergeIn(state)
        await get().pushState()
      } catch (e) { /* offline — keep local */ }
    },

    // A personal trainer's client: fetch the routines the trainer assigned and merge them
    // (lib/trainer-plan.js). Also runs for an account that still holds a trainer's routines
    // after leaving, so they become its own. Saves only when something changed. Returns
    // { what: 'updated' | 'removed' | 'released', by } or null; never throws.
    async syncTrainerPlan() {
      const { user, S } = get()
      if (!user || user.admin || MOBILE || DEMO) return null
      if (!user.access?.client && !user.access?.coachName && !(S.routines || []).some(fromTrainer)) return null
      try {
        const res = await api('/api/me/plan')
        const next = clone(get().S)
        const what = applyTrainerPlan(next, res)
        if (what) persist(next, true)
        return what ? { what, by: res.plan?.byName || '' } : null
      } catch (e) { return null }   // offline or locked: try again next time
    },

    async signOut() {
      try { await get().pushState(); await api('/api/logout', { method: 'POST', body: '{}' }) } catch (e) { /* */ }
      clearLocalSession()
    },

    // "Sign out everywhere": the server bumps this profile's session version, which kills every
    // session it has on any device — this browser included, so the app has to end up exactly
    // where a normal signOut leaves it. Unlike signOut the request is NOT swallowed: if it fails
    // the sessions elsewhere are all still valid, and wiping this device's copy of the data
    // would sign the user out of the one place the bump didn't reach. Caller reports the error.
    async signOutAll() {
      await get().pushState()   // never throws — stores gym_dirty and moves on when offline
      await api('/api/logout/all', { method: 'POST', body: '{}' })
      clearLocalSession()
    },

    // Deletes the profile on the server, then this device's copy. Nothing is synced first: the
    // data is going away. Throws (and leaves everything as it was) if the server says no.
    async deleteAccount(confirm) {
      await api('/api/me/delete', { method: 'POST', body: JSON.stringify({ confirm }) })
      clearLocalSession()
    },

    // Demo build only: drop the seeded example profile back in (Settings → "Reset demo data").
    // Dynamic import so the generator never ships in a self-hosted bundle.
    async resetDemo() {
      const { buildDemoState } = await import('../lib/demoSeed.js')
      localStorage.removeItem('gym_dirty')
      clearSync()
      persist(Object.assign(clone(DEF), buildDemoState()), false)
    },

    // Boot: ask the server who we are, then pull.
    async boot() {
      // Mobile build: no backend either — restore from the file mirror (the durable copy;
      // localStorage may have been evicted since the last run) and go straight in.
      if (MOBILE) {
        const saved = await nativeLoad()
        const S = get().S
        if (saved && (!hasData(S) || (saved._ts || 0) >= (S._ts || 0))) {
          persist(Object.assign(clone(DEF), saved), false)
        } else if (hasData(S)) {
          nativeSave(S)   // first run after an update from a file-less version: seed the mirror
        }
        get().setGuest(true)
        syncReminder(get().S)
        set({ ready: true })
        return
      }
      // Demo build (GitHub Pages): no backend at all — seed once, stay in guest mode.
      if (DEMO) {
        if (!localStorage.getItem(DEMO_SEEDED)) {
          localStorage.setItem(DEMO_SEEDED, '1')
          await get().resetDemo()
        }
        get().setGuest(true)
        set({ ready: true })
        return
      }
      // Instance capabilities are public and needed whether or not anyone is signed in.
      try { set({ config: await api('/api/config') }) } catch (e) { /* offline — assume nothing extra */ }
      try {
        const me = await api('/api/me')
        get().setUser(me.user)
        await get().pullState()
        // Re-stamp the reminder's timezone on every load — keeps it correct if you're travelling,
        // without needing to revisit Settings.
        const tz = localTZ()
        if (get().S.reminder?.on && get().S.reminder.tz !== tz) {
          get().update(s => { s.reminder = { ...s.reminder, tz } })
        }
      } catch (e) {
        if (e.status === 401) get().setUser(null)
      }
      set({ ready: true })
    }
  }
})

export { hasData }
