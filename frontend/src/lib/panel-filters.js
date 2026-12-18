import { todayISO } from './format.js'

/* Filters for the trainer's client list and the admin's account list. Pure functions, so the
   screens stay thin and the rules are tested on their own (panel-filters.test.js). */

export const IDLE_DAYS = 7          // a client with no workout for this long needs following up
export const SOON_DAYS = 14         // an account whose access ends within this many days is "expiring"

const DAY = 86400000
const daysSince = (iso, today) => Math.round((Date.parse(today) - Date.parse(iso)) / DAY)
const norm = s => String(s || '').toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const matches = (name, q) => !q || norm(name).includes(norm(q.trim()))

/**
 * Where a trainer's client stands: paused, without routines, idle for a week or more, training
 * but with a lift that stopped moving (c.stalled, lib/stalled.js counted on the server), or fine.
 */
export function clientStatus(c, today = todayISO()) {
  if (c.paused) return { key: 'paused' }
  // An account the admin may coach (no trainer) is nobody's to follow up until it has routines.
  if (c.direct && !c.hasPlan) return { key: 'direct' }
  // A note the coach has not read yet comes before everything else about the client.
  if (c.noteUnread) return { key: 'note' }
  if (!c.hasPlan) return { key: 'noPlan' }
  if (!c.lastWorkout) return { key: 'idle', days: null }
  const days = daysSince(c.lastWorkout, today)
  if (days >= IDLE_DAYS) return { key: 'idle', days }
  return c.stalled > 0 ? { key: 'stalled', days, n: c.stalled } : { key: 'ok', days }
}

const CLIENT_FILTERS = {
  all: () => true,
  follow: s => s.key === 'note' || s.key === 'noPlan' || s.key === 'idle' || s.key === 'stalled',
  active: s => s.key === 'ok',
  paused: s => s.key === 'paused',
  direct: (s, c) => !!c.direct
}
export const CLIENT_FILTER_KEYS = Object.keys(CLIENT_FILTERS)

/** Counts per filter, for the chips. */
export function clientCounts(list, today = todayISO()) {
  const st = list.map(c => clientStatus(c, today))
  return Object.fromEntries(CLIENT_FILTER_KEYS.map(k => [k, st.filter((s, i) => CLIENT_FILTERS[k](s, list[i])).length]))
}

/** The clients a filter and a search show: ones to follow up first, then by last workout. */
export function filterClients(list, { q = '', filter = 'all' } = {}, today = todayISO()) {
  const rank = { note: -1, noPlan: 0, idle: 0, stalled: 0, ok: 1, paused: 2, direct: 3 }
  return list
    .map(c => ({ c, s: clientStatus(c, today) }))
    .filter(({ c, s }) => (CLIENT_FILTERS[filter] || CLIENT_FILTERS.all)(s, c) && matches(c.name, q))
    .sort((a, b) => rank[a.s.key] - rank[b.s.key] || String(b.c.lastWorkout || '').localeCompare(String(a.c.lastWorkout || '')) || norm(a.c.name).localeCompare(norm(b.c.name)))
    .map(({ c, s }) => ({ ...c, status: s }))
}

/** True when a paid account's access ends within SOON_DAYS (not unlimited, not already over). */
export function expiringSoon(u, now = Date.now()) {
  const a = u.access
  if (u.admin || !a || a.client || a.unlimited || a.expired || a.pending || !a.until) return false
  return Date.parse(a.until) - now <= SOON_DAYS * DAY
}

const ACCOUNT_FILTERS = {
  all: () => true,
  user: u => !u.admin && u.role !== 'trainer' && !u.trainerId,
  trainer: u => !u.admin && u.role === 'trainer',
  client: u => !!u.trainerId,
  soon: (u, now) => expiringSoon(u, now),
  expired: u => !u.admin && !!u.access?.expired,
  disabled: u => !!u.disabled
}
export const ACCOUNT_FILTER_KEYS = Object.keys(ACCOUNT_FILTERS)

export function accountCounts(list, now = Date.now()) {
  return Object.fromEntries(ACCOUNT_FILTER_KEYS.map(k => [k, list.filter(u => ACCOUNT_FILTERS[k](u, now)).length]))
}

/** The accounts a filter and a search show, in the server's order (live first, then recent). */
export function filterAccounts(list, { q = '', filter = 'all' } = {}, now = Date.now()) {
  const f = ACCOUNT_FILTERS[filter] || ACCOUNT_FILTERS.all
  return list.filter(u => f(u, now) && (matches(u.name, q) || matches(u.trainerName, q)))
}
