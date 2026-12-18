import { describe, it, expect } from 'vitest'
import { clientStatus, clientCounts, filterClients, expiringSoon, accountCounts, filterAccounts } from './panel-filters.js'

const today = '2026-12-17'
const C = [
  { id: 'a', name: 'Marco Rossi', hasPlan: true, lastWorkout: '2026-12-16' },
  { id: 'b', name: 'Luca Neri', hasPlan: true, lastWorkout: '2026-12-08' },
  { id: 'c', name: 'Anna Galli', hasPlan: false, lastWorkout: null },
  { id: 'd', name: 'Paolo Riva', hasPlan: true, lastWorkout: '2026-11-01', paused: true },
  { id: 'e', name: 'Élisa Conti', hasPlan: true, lastWorkout: null }
]

describe('clientStatus', () => {
  it('paused wins over everything', () => expect(clientStatus(C[3], today).key).toBe('paused'))
  it('no routines means follow up, even with recent workouts', () =>
    expect(clientStatus({ hasPlan: false, lastWorkout: '2026-12-16' }, today).key).toBe('noPlan'))
  it('7 days without a workout is idle, 6 is fine', () => {
    expect(clientStatus({ hasPlan: true, lastWorkout: '2026-12-10' }, today)).toEqual({ key: 'idle', days: 7 })
    expect(clientStatus({ hasPlan: true, lastWorkout: '2026-12-11' }, today)).toEqual({ key: 'ok', days: 6 })
  })
  it('never trained with routines is idle', () => expect(clientStatus(C[4], today)).toEqual({ key: 'idle', days: null }))
  it('training but with a stalled lift is followed up; idle comes first', () => {
    expect(clientStatus({ hasPlan: true, lastWorkout: '2026-12-15', stalled: 2 }, today)).toEqual({ key: 'stalled', days: 2, n: 2 })
    expect(clientStatus({ hasPlan: true, lastWorkout: '2026-12-01', stalled: 2 }, today).key).toBe('idle')
    expect(clientCounts([{ hasPlan: true, lastWorkout: '2026-12-15', stalled: 1 }], today).follow).toBe(1)
  })
})

describe('notes', () => {
  it('an unread note comes first and is followed up; once read the usual status is back', () => {
    const c = { hasPlan: true, lastWorkout: '2026-12-16', noteUnread: true, note: { text: 'knee' } }
    expect(clientStatus(c, today).key).toBe('note')
    expect(clientStatus({ ...c, noteUnread: false }, today).key).toBe('ok')
    expect(clientStatus({ ...c, paused: true }, today).key).toBe('paused')
    expect(filterClients([...C, { ...c, id: 'n', name: 'Zed' }], {}, today)[0].id).toBe('n')
    expect(clientCounts([c], today).follow).toBe(1)
  })
})

describe('client list', () => {
  it('counts each filter', () => expect(clientCounts(C, today)).toEqual({ all: 5, follow: 3, active: 1, paused: 1, direct: 0 }))
  it("an admin's account without a trainer is nobody's to follow up until it has routines", () => {
    const D = [...C, { id: 'f', name: 'Giada', direct: true, hasPlan: false, lastWorkout: '2026-12-01' },
      { id: 'g', name: 'Ugo', direct: true, hasPlan: true, lastWorkout: '2026-12-01' }]
    expect(clientStatus(D[5], today).key).toBe('direct')
    expect(clientStatus(D[6], today).key).toBe('idle')
    expect(clientCounts(D, today)).toEqual({ all: 7, follow: 4, active: 1, paused: 1, direct: 2 })
    expect(filterClients(D, {}, today).map(c => c.id).at(-1)).toBe('f')
    expect(filterClients(D, { filter: 'direct' }, today).map(c => c.id)).toEqual(['g', 'f'])
  })
  it('puts the ones to follow up first and paused last', () =>
    expect(filterClients(C, {}, today).map(c => c.id)).toEqual(['b', 'c', 'e', 'a', 'd']))
  it('filters and searches without accents or case', () => {
    expect(filterClients(C, { filter: 'follow' }, today).map(c => c.id)).toEqual(['b', 'c', 'e'])
    expect(filterClients(C, { q: 'elisa' }, today).map(c => c.id)).toEqual(['e'])
    expect(filterClients(C, { q: '  ROSSI ' }, today)[0].status.key).toBe('ok')
  })
})

describe('account list', () => {
  const now = Date.parse('2026-12-17T12:00:00Z')
  const U = [
    { id: 'boss', name: 'Boss', admin: true, access: { unlimited: true } },
    { id: 'sara', name: 'Sara', role: 'trainer', access: { until: '2027-03-14T00:00:00Z' } },
    { id: 'rob', name: 'Roberta', role: 'trainer', access: { until: '2026-12-26T00:00:00Z' } },
    { id: 'anna', name: 'Anna', role: 'user', access: { until: '2026-12-29T00:00:00Z' } },
    { id: 'chi', name: 'Chiara', role: 'user', access: { until: '2026-12-01T00:00:00Z', expired: true } },
    { id: 'marco', name: 'Marco', role: 'user', trainerId: 'sara', trainerName: 'Sara', access: { client: true } },
    { id: 'off', name: 'Off', role: 'user', disabled: true, access: { unlimited: true } }
  ]
  it('knows who expires within 14 days', () => {
    expect(U.filter(u => expiringSoon(u, now)).map(u => u.id)).toEqual(['rob', 'anna'])
  })
  it('counts each filter', () => expect(accountCounts(U, now)).toEqual({ all: 7, user: 3, trainer: 2, client: 1, soon: 2, expired: 1, disabled: 1 }))
  it('searches names and the trainer of a client', () => {
    expect(filterAccounts(U, { q: 'sara' }, now).map(u => u.id)).toEqual(['sara', 'marco'])
    expect(filterAccounts(U, { filter: 'trainer' }, now).map(u => u.id)).toEqual(['sara', 'rob'])
  })
})
