import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import { fmtDate } from '../lib/format.js'
import { confirmSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'

/* A personal trainer's own screen: the clients that signed up with one of the trainer's codes,
   the codes not used yet, and pausing or resuming a client. The server decides who is whose
   (GET /api/trainer answers with this trainer's clients only); this screen shows only how many
   workouts a client logged and when the last one was — nothing about body weight or measurements. */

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
      {typeof navigator !== 'undefined' && navigator.share && <Button icon="upload" onClick={share}>{t('Share')}</Button>}
    </div>
    <div style={{ height: 8 }} />
    <Button variant="ghost" onClick={close}>{t('Done')}</Button>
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
  const setPaused = (c, paused) => api('/api/trainer/client/pause', { method: 'POST', body: JSON.stringify({ id: c.id, paused }) })
    .then(() => { toast(paused ? t('{0} is paused', c.name) : t('{0} can train again', c.name)); load() })
    .catch(e => toast(limitMessage(e)))
  const tapClient = c => c.paused ? setPaused(c, false) : confirmSheet({
    title: t('Pause {0}?', c.name),
    message: t('{0} cannot use the app until you resume them. Their data stays safe, and they stop counting toward your limit.', c.name),
    confirmText: t('Pause'), danger: true, onConfirm: () => setPaused(c, true)
  })

  if (user?.role !== 'trainer') return null
  const sub = !d ? '' : d.cap != null ? t('{0} of {1} active clients', d.active, d.cap)
    : t(d.active === 1 ? '1 active client' : '{0} active clients', d.active)

  return <div className="narrow">
    <div className="hdr">
      <button className="iconbtn" onClick={() => nav('/settings')} aria-label={t('Back')}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, marginLeft: 10 }}><h1>{t('My clients')}</h1><div className="sub">{sub}</div></div>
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
        <span className="small" style={{ color: c.paused ? 'var(--acc)' : 'var(--label-3)' }}>{c.paused ? t('Resume') : t('Pause')}</span>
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
