import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import { fmtDate, fmtDateY } from '../lib/format.js'
import { buildAssignBundle, fromTrainer } from '../lib/trainer-plan.js'
import { confirmSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Button, Switch } from '../components/ui.jsx'

/* A personal trainer's own screen: the clients that signed up with one of the trainer's codes,
   the codes not used yet, pausing or resuming a client, and the routines assigned to each
   (built in the trainer's own plan, sent as a copy). The server decides who is whose
   (GET /api/trainer answers with this trainer's clients only); this screen shows only how many
   workouts a client logged and when the last one was; ClientProgress.jsx shows the workouts
   themselves, and body weight and measurements only when the client chose to share them. */

const mono = { fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', letterSpacing: '.06em' }

const copy = (code, toast) => {
  navigator.clipboard?.writeText(code).then(() => toast(t('Code copied')), () => {})
}

function InviteCodeSheet({ code, close }) {
  const toast = useUI(s => s.toast)
  const share = () => navigator.share?.({ text: code }).catch(() => {})
  return <>
    <h3>{t('Invite code')}</h3>
    <div style={{ ...mono, fontSize: 22, fontWeight: 600, textAlign: 'center', padding: '18px 8px', margin: '8px 0 12px',
      border: '1px solid var(--sep)', borderRadius: 12, overflowWrap: 'anywhere' }}>{code}</div>
    <div className="small muted" style={{ lineHeight: 1.5, marginBottom: 14 }}>
      {t('Give this code to your client: they enter it when they create their account in the app.')}
    </div>
    <div className="row" style={{ gap: 8 }}>
      <Button variant="primary" icon="clipboard" onClick={() => copy(code, toast)}>{t('Copy')}</Button>
      {typeof navigator !== 'undefined' && navigator.share && <Button variant="tinted" icon="upload" onClick={share}>{t('Share')}</Button>}
    </div>
    <div style={{ height: 8 }} />
    <Button variant="ghost" onClick={close}>{t('Done')}</Button>
  </>
}

/** The client's toast after lib/trainer-plan.js merged something (null: nothing to say). */
export function toastPlanSync(r, toast) {
  if (!r) return
  if (r.what === 'updated') toast(t('{0} updated your routines', r.by || t('your trainer')))
  if (r.what === 'removed') toast(t('Your trainer removed the routines they had assigned you.'))
}

/** Pick which of the trainer's own routines a client gets, and whether with their days. */
function AssignSheet({ client, current, close, onDone }) {
  const S = useStore(s => s.S)
  const toast = useUI(s => s.toast)
  const own = (S.routines || []).filter(r => !fromTrainer(r))
  const [pick, setPick] = useState(() => new Set(current.routineIds.length ? current.routineIds.filter(id => own.some(r => r.id === id)) : []))
  const [week, setWeek] = useState(current.routineIds.length ? current.hasWeek : true)
  const [busy, setBusy] = useState(false)
  const toggle = id => setPick(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const send = async () => {
    setBusy(true)
    try {
      await api('/api/trainer/client/plan', { method: 'PUT', body: JSON.stringify({ id: client.id, bundle: buildAssignBundle(S, [...pick], { week }) }) })
      toast(t('Routines sent to {0}', client.name)); close(); onDone()
    } catch (e) { toast(e.message); setBusy(false) }
  }
  const dayCount = own.filter(r => pick.has(r.id)).reduce((n, r) => n + Object.values(S.week || {}).filter(id => id === r.id).length, 0)
  return <>
    <h3>{t('Routines for {0}', client.name)}</h3>
    <div className="small muted" style={{ lineHeight: 1.5, marginBottom: 12 }}>
      {t('Pick routines from your own plan. {0} gets a copy; when you change a routine, send it again to update theirs.', client.name)}
    </div>
    {own.length ? <div className="list" style={{ gap: 0, marginBottom: 12 }}>
      {own.map(r => <label key={r.id} className="row between" style={{ padding: '10px 2px', borderBottom: '1px solid var(--sep)', cursor: 'pointer' }}>
        <span><span style={{ fontWeight: 600 }}>{r.name}</span>
          <span className="small dim" style={{ display: 'block' }}>{t(r.ex.length === 1 ? '{0} exercise' : '{0} exercises', r.ex.length)}</span></span>
        <input type="checkbox" checked={pick.has(r.id)} onChange={() => toggle(r.id)} style={{ width: 22, height: 22 }} />
      </label>)}
    </div> : <div className="empty small">{t('You have no routines yet. Build them in Workouts first, then assign them here.')}</div>}
    {own.length > 0 && <div className="row between" style={{ marginBottom: 14 }}>
      <span className="small">{t('Include the week days')}{dayCount ? ' (' + dayCount + ')' : ''}</span>
      <Switch label={t('Include the week days')} checked={week} onChange={setWeek} />
    </div>}
    <Button variant="primary" icon="upload" disabled={busy || !pick.size} onClick={send}>{t('Send routines')}</Button>
    <div style={{ height: 8 }} />
  </>
}

/** One client: its routines from the trainer, and pause / resume. */
function ClientSheet({ client, close, onChanged }) {
  const nav = useNavigate()
  const toast = useUI(s => s.toast)
  const openSheet = useUI(s => s.openSheet)
  const [p, setP] = useState(null)
  const load = () => api('/api/trainer/client/plan?id=' + encodeURIComponent(client.id)).then(setP).catch(e => toast(e.message))
  useEffect(() => { load() }, [client.id])
  const clear = () => confirmSheet({
    title: t('Remove the routines from {0}?', client.name),
    message: t('They disappear from {0}’s plan. Workouts already logged stay.', client.name),
    confirmText: t('Remove'), danger: true,
    onConfirm: () => api('/api/trainer/client/plan/clear', { method: 'POST', body: JSON.stringify({ id: client.id }) })
      .then(() => { toast(t('Routines removed')); load() }).catch(e => toast(e.message))
  })
  const pause = paused => api('/api/trainer/client/pause', { method: 'POST', body: JSON.stringify({ id: client.id, paused }) })
    .then(() => { toast(paused ? t('{0} is paused', client.name) : t('{0} can train again', client.name)); close(); onChanged() })
    .catch(e => toast(limitMessage(e)))
  return <>
    <h3>{client.name}</h3>
    <div className="small muted" style={{ marginBottom: 12 }}>
      {t(client.workouts === 1 ? '1 workout' : '{0} workouts', client.workouts)}{client.lastWorkout ? ' · ' + t('last workout {0}', fmtDate(client.lastWorkout)) : ''}
    </div>
    <Button variant="tinted" icon="chartLine" onClick={() => { close(); nav('/trainer/' + encodeURIComponent(client.id)) }}>{t('Progress')}</Button>
    <div style={{ height: 14 }} />
    <h4 className="sec">{t('Assigned routines')}</h4>
    {!p ? <div className="small dim">…</div> : p.plan ? <div className="card" style={{ padding: '6px 14px', marginBottom: 10 }}>
      {p.plan.routines.map(r => <div key={r.id} className="row between" style={{ padding: '7px 0', borderBottom: '1px solid var(--sep)' }}>
        <span className="small" style={{ fontWeight: 600 }}>{r.name}</span>
        <span className="small dim">{t(r.count === 1 ? '{0} exercise' : '{0} exercises', r.count)}</span>
      </div>)}
      <div className="small dim" style={{ padding: '7px 0' }}>{t('Sent on {0}', fmtDateY(p.plan.updatedAt))}{p.plan.days ? ' · ' + t(p.plan.days === 1 ? '{0} day a week' : '{0} days a week', p.plan.days) : ''}</div>
    </div> : <div className="small dim" style={{ marginBottom: 10 }}>{t('No routines assigned yet.')}</div>}
    {p && <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
      <Button size="sm" variant="primary" icon="list" onClick={() => openSheet(c2 => <AssignSheet client={client} current={p} close={c2} onDone={load} />)}>
        {p.plan ? t('Change routines') : t('Assign routines')}</Button>
      {p.plan && <Button size="sm" variant="danger" onClick={clear}>{t('Remove routines')}</Button>}
    </div>}
    {client.paused
      ? <Button variant="primary" onClick={() => pause(false)}>{t('Resume')}</Button>
      : <Button variant="danger" onClick={() => confirmSheet({
        title: t('Pause {0}?', client.name),
        message: t('{0} cannot use the app until you resume them. Their data stays safe, and they stop counting toward your limit.', client.name),
        confirmText: t('Pause'), danger: true, onConfirm: () => pause(true)
      })}>{t('Pause')}</Button>}
    <div style={{ height: 8 }} />
  </>
}

const limitMessage = e => (e.status === 409 && /limit/.test(e.message) ? t('Client limit reached. Ask the administrator to raise it.')
  : e.status === 409 ? t('Too many unused codes — revoke some first.') : e.message)

export default function Trainer() {
  const nav = useNavigate()
  const user = useStore(s => s.user)
  const toast = useUI(s => s.toast)
  const openSheet = useUI(s => s.openSheet)
  const [d, setD] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = () => api('/api/trainer').then(setD).catch(e => toast(e.message))
  useEffect(() => { load() }, [])

  const invite = async () => {
    setBusy(true)
    try {
      const { invite } = await api('/api/trainer/invites/new', { method: 'POST', body: '{}' })
      openSheet(close => <InviteCodeSheet code={invite.code} close={close} />)
      load()
    } catch (e) { toast(limitMessage(e)) }
    setBusy(false)
  }
  const revoke = code => api('/api/trainer/invites/revoke', { method: 'POST', body: JSON.stringify({ code }) })
    .then(() => { toast(t('Code revoked')); load() }).catch(e => toast(e.message))
  const tapClient = c => openSheet(close => <ClientSheet client={c} close={close} onChanged={load} />)

  if (user?.role !== 'trainer') return null
  const sub = !d ? '' : d.cap != null ? t('{0} of {1} active clients', d.active, d.cap)
    : t(d.active === 1 ? '1 active client' : '{0} active clients', d.active)

  return <div className="narrow">
    <div className="hdr back">
      <button className="iconbtn" onClick={() => nav('/settings')} aria-label={t('Back')}><Icon name="chevronLeft" /></button>
      <div><h1>{t('My clients')}</h1><div className="sub">{sub}</div></div>
    </div>

    <div className="card">
      <div className="small muted" style={{ lineHeight: 1.5, marginBottom: 12 }}>
        {t('Your clients use no credits. They can train while your access is valid, and for 7 more days after it ends.')}
      </div>
      <Button variant="primary" icon="plus" disabled={busy || !d} onClick={invite}>{t('Invite a client')}</Button>
    </div>

    {d && d.invites.length > 0 && <>
      <h4 className="sec">{t('Unused codes')}</h4>
      <div className="card" style={{ padding: '4px 14px' }}>
        {d.invites.map(i => <div key={i.code} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--sep)' }}>
          <span style={{ ...mono, fontWeight: 500 }} onClick={() => copy(i.code, toast)}>{i.code}</span>
          <span className="row" style={{ gap: 6 }}>
            <button className="iconbtn" style={{ width: 32, height: 30, borderRadius: 8, fontSize: 15 }} onClick={() => copy(i.code, toast)} aria-label={t('Copy')}><Icon name="clipboard" /></button>
            <button className="iconbtn" style={{ width: 32, height: 30, borderRadius: 8, fontSize: 15, color: 'var(--red)' }} onClick={() => revoke(i.code)} aria-label={t('Revoke')}><Icon name="trash" /></button>
          </span>
        </div>)}
      </div>
    </>}

    <h4 className="sec">{t('Clients')}</h4>
    <div className="list">
      {(d?.clients || []).map(c => <div key={c.id} className="item" onClick={() => tapClient(c)} style={c.paused ? { opacity: .6 } : null}>
        <div className="grow">
          <div className="tt">{c.name}{c.paused && <span className="tag" style={{ marginLeft: 6, color: 'var(--red)' }}>{t('Paused')}</span>}</div>
          <div className="ss">{t(c.workouts === 1 ? '1 workout' : '{0} workouts', c.workouts)}{c.lastWorkout ? ' · ' + t('last workout {0}', fmtDate(c.lastWorkout)) : ''}</div>
        </div>
        <Icon name="chevronRight" className="chev" />
      </div>)}
      {d && !d.clients.length && <div className="empty">{t('No clients yet. Create an invite code and give it to your client.')}</div>}
    </div>
  </div>
}

/** "Leave Sara?" — shared by Settings and the locked screen. */
export function confirmLeaveTrainer({ user, setUser, toast, onDone }) {
  const name = user.access?.trainerName || t('your trainer')
  confirmSheet({
    title: t('Leave {0}?', name),
    message: t('Your account becomes a normal one with no access time of its own: the administrator has to activate it. Your workouts and routines stay.'),
    confirmText: t('Leave'), danger: true,
    onConfirm: () => api('/api/me/leave-trainer', { method: 'POST', body: '{}' })
      .then(r => { setUser(r.user); toast(t('You left your trainer.')); onDone && onDone() })
      .catch(e => toast(e.message))
  })
}
