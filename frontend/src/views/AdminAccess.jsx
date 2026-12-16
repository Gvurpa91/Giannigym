import { useState } from 'react'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { fmtDateY } from '../lib/format.js'
import { confirmSheet } from '../sheets.jsx'
import { Button, Segmented } from '../components/ui.jsx'
import { ta, plural } from '../lib/admin-i18n.js'

// Roles, access time and credits in the admin dashboard. Strings come from lib/admin-i18n.js.
// The rules (prices, steps, renewals) live server-side in api/access.js; this only mirrors them
// for labels, and the server's answer is always what is shown afterwards.

export const STEPS = [1, 3, 6, 12, 24, 'unlimited']
const PER_MONTH = { user: 1, trainer: 10 }
export const creditsFor = (role, m) => (m === 'unlimited' || !m ? 0 : m * PER_MONTH[role === 'trainer' ? 'trainer' : 'user'])
export const stepLabel = m => (m === 'unlimited' ? '∞' : m === 0 ? ta('none') : ta(m === 1 ? '{0} month' : '{0} months', m))
const roleOpts = () => [{ value: 'user', label: ta('User') }, { value: 'trainer', label: ta('Personal trainer') }]

/** Short status for a list row: "∞", "until 12 Mar 2027", "expired 3 Jan". */
export function accessLabel(a) {
  if (a?.client) {   // follows its trainer: see api/access.js effectiveAccess
    if (a.reason === 'paused') return ta('paused by the trainer')
    if (a.expired) return ta('trainer not active')
    if (a.grace) return ta("trainer's grace period until {0}", fmtDateY(a.until))
    return ta('active')
  }
  if (!a || a.unlimited) return a?.legacy ? ta('∞ (before credits)') : '∞'
  if (a.pending) return ta('not activated')
  const d = fmtDateY(a.until)
  return ta(a.expired ? 'expired {0}' : 'until {0}', d)
}

// The server writes invite grants with the note 'invite CODE'; show that prefix translated.
const noteLabel = n => (n.startsWith('invite ') ? ta('invite {0}', n.slice(7)) : n)

export function AccessCard({ user, grants, credits, onChanged }) {
  const toast = useUI(s => s.toast)
  const [role, setRole] = useState(user.role || 'user')
  const a = user.access
  const live = (grants || []).filter(g => !g.undone)
  const latest = live[0]   // newest first

  const changeRole = r => api('/api/admin/user/role', { method: 'POST', body: JSON.stringify({ id: user.id, role: r }) })
    .then(d => { setRole(d.role); toast(ta(d.role === 'trainer' ? 'Now a personal trainer' : 'Now a normal user')); onChanged() })
    .catch(e => toast(e.message))
  const give = m => confirmSheet({
    title: ta('Give {0} {1}?', user.name, m === 'unlimited' ? ta('unlimited access') : stepLabel(m)),
    message: m === 'unlimited'
      ? ta('No end date, recorded as 0 credits. You can still disable the account at any time.')
      : (role === 'trainer' ? ta('{0} credits (personal trainer: 10 per month).', creditsFor(role, m)) : plural(m, '1 credit (1 per month).', '{0} credits (1 per month).')) + ' ' +
        ta(a && !a.unlimited && !a.expired ? 'Added after the time still left.' : 'Starts today.'),
    confirmText: ta('Give'),
    onConfirm: () => api('/api/admin/user/grant', { method: 'POST', body: JSON.stringify({ id: user.id, months: m }) })
      .then(d => { toast(ta('Access: {0}', accessLabel(d.access))); onChanged() })
      .catch(e => toast(e.message))
  })
  const undo = g => confirmSheet({
    title: ta('Undo this grant?'),
    message: ta(g.credits === 1 ? '{0} on {1}, 1 credit. The account goes back to what it had before.' : '{0} on {1}, {2} credits. The account goes back to what it had before.', stepLabel(g.months), fmtDateY(g.at), g.credits),
    confirmText: ta('Undo'), danger: true,
    onConfirm: () => api('/api/admin/grants/undo', { method: 'POST', body: JSON.stringify({ userId: user.id, id: g.id }) })
      .then(d => { toast(ta('Undone — access: {0}', accessLabel(d.access))); onChanged() })
      .catch(e => toast(e.message))
  })

  return <>
    <h4 className="sec">{ta('Access')}</h4>
    <div className="card" style={{ padding: 16 }}>
      <div className="row between" style={{ marginBottom: 12 }}>
        <div><div className="tt" style={{ fontSize: 16, color: a?.expired ? 'var(--red)' : undefined }}>{accessLabel(a)}</div>
          <div className="small dim">{plural(credits, '1 credit given in total', '{0} credits given in total')}</div></div>
      </div>
      <Segmented options={roleOpts()} value={role} onChange={changeRole} />
      <div className="small dim" style={{ margin: '8px 0 12px', lineHeight: 1.4 }}>
        {ta(role === 'trainer' ? 'A trainer month costs 10 credits.' : 'A month costs 1 credit.')} {ta('A role change prices future grants only.')}
      </div>
      <div className="chips" style={{ flexWrap: 'wrap' }}>
        {STEPS.map(m => <button key={m} className="chip" onClick={() => give(m)}>
          {m === 'unlimited' ? ta('∞ unlimited') : stepLabel(m) + ' · ' + ta('{0} cr', creditsFor(role, m))}</button>)}
      </div>
    </div>
    {(grants || []).length > 0 && <>
      <h4 className="sec">{ta('Credit history')}</h4>
      <div className="list" style={{ gap: 0 }}>
        {grants.map(g => <div key={g.id} className="row between" style={{ padding: '8px 2px', borderBottom: '1px solid var(--sep)', opacity: g.undone ? 0.5 : 1 }}>
          <div><div className="small" style={{ fontWeight: 600, textDecoration: g.undone ? 'line-through' : 'none' }}>
            {stepLabel(g.months)} · {ta('{0} cr', g.credits)}{g.role === 'trainer' ? ' ' + ta('(trainer)') : ''}</div>
            <div className="dim" style={{ fontSize: '.72rem' }}>{fmtDateY(g.at)}{g.after?.until ? ' ' + ta('→ until {0}', fmtDateY(g.after.until)) : g.after?.unlimited ? ' ' + ta('→ unlimited') : ''}{g.note ? ' · ' + noteLabel(g.note) : ''}{g.undone ? ' · ' + ta('undone') : ''}</div></div>
          {g === latest && <Button size="sm" onClick={() => undo(g)}>{ta('Undo')}</Button>}
        </div>)}
      </div>
    </>}
  </>
}

/** A client's page: its access comes from its trainer, so there is nothing to grant here. */
export function ClientCard({ user, onChanged }) {
  const toast = useUI(s => s.toast)
  const a = user.access || {}
  const detach = () => confirmSheet({
    title: ta('Detach {0} from {1}?', user.name, user.trainerName || '—'),
    message: ta('It becomes a normal account with no access time: give it some afterwards. Its data stays.'),
    confirmText: ta('Detach'), danger: true,
    onConfirm: () => api('/api/admin/user/detach', { method: 'POST', body: JSON.stringify({ id: user.id }) })
      .then(() => { toast(ta('Detached')); onChanged() }).catch(e => toast(e.message))
  })
  return <>
    <h4 className="sec">{ta('Access')}</h4>
    <div className="card" style={{ padding: 16 }}>
      <div className="tt" style={{ fontSize: 16, color: a.expired ? 'var(--red)' : undefined }}>{ta('client of {0}', user.trainerName || '—')} · {accessLabel(a)}</div>
      <div className="small dim" style={{ margin: '6px 0 12px', lineHeight: 1.4 }}>{ta("A client's access follows its trainer's and uses no credits. The trainer can pause it.")}</div>
      <Button size="sm" variant="danger" onClick={detach}>{ta('Detach from the trainer')}</Button>
    </div>
  </>
}

/** A trainer's clients and the limit on how many may be active at once. */
export function TrainerClientsCard({ user, clients, onChanged }) {
  const toast = useUI(s => s.toast)
  const [cap, setCap] = useState(user.clientCap == null ? '' : String(user.clientCap))
  const save = v => api('/api/admin/user/client-cap', { method: 'POST', body: JSON.stringify({ id: user.id, cap: v }) })
    .then(() => { toast(ta('Limit saved')); onChanged() }).catch(e => toast(e.message))
  const n = parseInt(cap, 10)
  return <>
    <h4 className="sec">{ta('Clients')}</h4>
    <div className="card" style={{ padding: 16 }}>
      <div className="small" style={{ fontWeight: 600, marginBottom: 8 }}>{ta('Client limit')}</div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input className="num" type="number" min="0" max="10000" inputMode="numeric" value={cap} placeholder="∞"
          style={{ width: 80 }} onChange={e => setCap(e.target.value)} />
        <Button size="sm" variant="primary" disabled={!(n >= 0)} onClick={() => save(n)}>{ta('Save')}</Button>
        <Button variant="tinted" size="sm" onClick={() => { setCap(''); save(null) }}>{ta('No limit')}</Button>
      </div>
      <div className="small dim" style={{ margin: '8px 0 10px', lineHeight: 1.4 }}>
        {ta('Active clients count toward the limit; paused ones do not. Existing clients are never removed by a lower limit.')}</div>
      {clients.length ? clients.map(c => <div key={c.id} className="row between" style={{ padding: '6px 0', borderTop: '1px solid var(--sep)' }}>
        <span className="small">{c.name}</span>
        <span className="small dim" style={{ color: c.paused || c.disabled ? 'var(--red)' : undefined }}>{ta(c.disabled ? 'disabled' : c.paused ? 'paused' : 'active')}</span>
      </div>) : <div className="small dim">{ta('No clients yet.')}</div>}
    </div>
  </>
}

/** New invite: who it is for and how much time the account starts with. */
export function NewInviteSheet({ close, onCreated }) {
  const toast = useUI(s => s.toast)
  const [role, setRole] = useState('user')
  const [months, setMonths] = useState(1)
  const create = () => api('/api/admin/invites/new', { method: 'POST', body: JSON.stringify({ role, months }) })
    .then(({ invite }) => {
      navigator.clipboard?.writeText(invite.code).catch(() => {})
      toast(ta('Code {0} created & copied', invite.code)); onCreated(); close()
    }).catch(e => toast(e.message))
  return <>
    <h3>{ta('New invite')}</h3>
    <div className="small muted" style={{ margin: '4px 0 12px' }}>{ta('The account that signs up with this code gets this role and this much time.')}</div>
    <Segmented options={roleOpts()} value={role} onChange={setRole} />
    <h4 className="sec">{ta('Starting access')}</h4>
    <div className="chips" style={{ flexWrap: 'wrap' }}>
      {[0, ...STEPS].map(m => <button key={m} className={'chip' + (months === m ? ' on' : '')} onClick={() => setMonths(m)}>
        {m === 0 ? ta('none (activate later)') : m === 'unlimited' ? '∞' : stepLabel(m)}</button>)}
    </div>
    <div className="small dim" style={{ margin: '10px 0 14px' }}>
      {months === 0 ? ta('The account is created locked; give it time from its detail page.') : plural(creditsFor(role, months), '1 credit is recorded when the code is used.', '{0} credits are recorded when the code is used.')}
    </div>
    <Button variant="primary" icon="plus" onClick={create}>{ta('Create code')}</Button>
  </>
}
