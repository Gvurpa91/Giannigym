import { useState } from 'react'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { fmtDateY } from '../lib/format.js'
import { confirmSheet } from '../sheets.jsx'
import { Button, Segmented } from '../components/ui.jsx'

// Roles, access time and credits in the admin dashboard. English-only, like the rest of it.
// The rules (prices, steps, renewals) live server-side in api/access.js; this only mirrors them
// for labels, and the server's answer is always what is shown afterwards.

export const STEPS = [1, 3, 6, 12, 24, 'unlimited']
const PER_MONTH = { user: 1, trainer: 10 }
export const creditsFor = (role, m) => (m === 'unlimited' || !m ? 0 : m * PER_MONTH[role === 'trainer' ? 'trainer' : 'user'])
export const stepLabel = m => (m === 'unlimited' ? '∞' : m === 0 ? 'none' : m + (m === 1 ? ' month' : ' months'))
const ROLE_OPTS = [{ value: 'user', label: 'User' }, { value: 'trainer', label: 'Personal trainer' }]

/** Short status for a list row: "∞", "until 12 Mar 2027", "expired 3 Jan". */
export function accessLabel(a) {
  if (!a || a.unlimited) return a?.legacy ? '∞ (before credits)' : '∞'
  if (a.pending) return 'not activated'
  const d = fmtDateY(a.until)
  return a.expired ? 'expired ' + d : 'until ' + d
}

export function AccessCard({ user, grants, credits, onChanged }) {
  const toast = useUI(s => s.toast)
  const [role, setRole] = useState(user.role || 'user')
  const a = user.access
  const live = (grants || []).filter(g => !g.undone)
  const latest = live[0]   // newest first

  const changeRole = r => api('/api/admin/user/role', { method: 'POST', body: JSON.stringify({ id: user.id, role: r }) })
    .then(d => { setRole(d.role); toast(d.role === 'trainer' ? 'Now a personal trainer' : 'Now a normal user'); onChanged() })
    .catch(e => toast(e.message))
  const give = m => confirmSheet({
    title: `Give ${user.name} ${stepLabel(m)}?`,
    message: m === 'unlimited'
      ? 'No end date, recorded as 0 credits. You can still disable the account at any time.'
      : `${creditsFor(role, m)} credits (${role === 'trainer' ? 'personal trainer: 10 per month' : '1 per month'}). ` +
        (a && !a.unlimited && !a.expired ? 'Added after the time still left.' : 'Starts today.'),
    confirmText: 'Give',
    onConfirm: () => api('/api/admin/user/grant', { method: 'POST', body: JSON.stringify({ id: user.id, months: m }) })
      .then(d => { toast(`Access: ${accessLabel(d.access)}`); onChanged() })
      .catch(e => toast(e.message))
  })
  const undo = g => confirmSheet({
    title: 'Undo this grant?',
    message: `${stepLabel(g.months)} on ${fmtDateY(g.at)}, ${g.credits} credits. The account goes back to what it had before.`,
    confirmText: 'Undo', danger: true,
    onConfirm: () => api('/api/admin/grants/undo', { method: 'POST', body: JSON.stringify({ userId: user.id, id: g.id }) })
      .then(d => { toast(`Undone — access: ${accessLabel(d.access)}`); onChanged() })
      .catch(e => toast(e.message))
  })

  return <>
    <h4 className="sec">Access</h4>
    <div className="card" style={{ padding: 16 }}>
      <div className="row between" style={{ marginBottom: 12 }}>
        <div><div className="tt" style={{ fontSize: 16, color: a?.expired ? 'var(--red)' : undefined }}>{accessLabel(a)}</div>
          <div className="small dim">{credits} credits given in total</div></div>
      </div>
      <Segmented options={ROLE_OPTS} value={role} onChange={changeRole} />
      <div className="small dim" style={{ margin: '8px 0 12px', lineHeight: 1.4 }}>
        {role === 'trainer' ? 'A trainer month costs 10 credits.' : 'A month costs 1 credit.'} A role change prices future grants only.
      </div>
      <div className="chips" style={{ flexWrap: 'wrap' }}>
        {STEPS.map(m => <button key={m} className="chip" onClick={() => give(m)}>
          {m === 'unlimited' ? '∞ unlimited' : m + ' mo · ' + creditsFor(role, m) + ' cr'}</button>)}
      </div>
    </div>
    {(grants || []).length > 0 && <>
      <h4 className="sec">Credit history</h4>
      <div className="list" style={{ gap: 0 }}>
        {grants.map(g => <div key={g.id} className="row between" style={{ padding: '8px 2px', borderBottom: '1px solid var(--sep)', opacity: g.undone ? 0.5 : 1 }}>
          <div><div className="small" style={{ fontWeight: 600, textDecoration: g.undone ? 'line-through' : 'none' }}>
            {stepLabel(g.months)} · {g.credits} cr{g.role === 'trainer' ? ' (trainer)' : ''}</div>
            <div className="dim" style={{ fontSize: '.72rem' }}>{fmtDateY(g.at)}{g.after?.until ? ' → until ' + fmtDateY(g.after.until) : g.after?.unlimited ? ' → unlimited' : ''}{g.note ? ' · ' + g.note : ''}{g.undone ? ' · undone' : ''}</div></div>
          {g === latest && <Button size="sm" onClick={() => undo(g)}>Undo</Button>}
        </div>)}
      </div>
    </>}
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
      toast('Code ' + invite.code + ' created & copied'); onCreated(); close()
    }).catch(e => toast(e.message))
  return <>
    <h3>New invite</h3>
    <div className="small muted" style={{ margin: '4px 0 12px' }}>The account that signs up with this code gets this role and this much time.</div>
    <Segmented options={ROLE_OPTS} value={role} onChange={setRole} />
    <h4 className="sec">Starting access</h4>
    <div className="chips" style={{ flexWrap: 'wrap' }}>
      {[0, ...STEPS].map(m => <button key={m} className={'chip' + (months === m ? ' on' : '')} onClick={() => setMonths(m)}>
        {m === 0 ? 'none (activate later)' : m === 'unlimited' ? '∞' : m + ' mo'}</button>)}
    </div>
    <div className="small dim" style={{ margin: '10px 0 14px' }}>
      {months === 0 ? 'The account is created locked; give it time from its detail page.' : `${creditsFor(role, months)} credits are recorded when the code is used.`}
    </div>
    <Button variant="primary" icon="plus" onClick={create}>Create code</Button>
  </>
}
