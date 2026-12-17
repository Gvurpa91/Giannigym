import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import { fmtDate, fmtDateY, fmtNum, fmtMonthYear } from '../lib/format.js'
import { progressSummary, recentWorkouts } from '../lib/client-progress.js'
import { filterClients, clientCounts, CLIENT_FILTER_KEYS } from '../lib/panel-filters.js'
import { useWide } from '../lib/useWide.js'
import { ClientProgressBody } from './ClientProgress.jsx'
import { buildAssignBundle, fromTrainer } from '../lib/trainer-plan.js'
import { confirmSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Button, Switch, Segmented, SearchField } from '../components/ui.jsx'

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

const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase()

function Avatar({ name, size = 40 }) {
  return <span className="avatar" aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>{initials(name)}</span>
}

/** The status tag of a client in the list and on its page (see lib/panel-filters.js). */
function StatusTag({ status }) {
  const s = status || {}
  if (s.key === 'paused') return <span className="tag st-off">{t('Paused')}</span>
  if (s.key === 'noPlan') return <span className="tag st-warn">{t('No routines')}</span>
  if (s.key === 'idle') return <span className="tag st-warn">{s.days == null ? t('Not started') : t('Idle {0} d', s.days)}</span>
  return <span className="tag st-ok">{t('On track')}</span>
}

// The labels come from sentences ("workouts in 30 days"): a tile title starts with a capital.
const cap = s => s.charAt(0).toLocaleUpperCase() + s.slice(1)

function Stat({ v, label }) {
  return <div className="tile"><div className="l">{cap(label)}</div><div className="v">{v}</div></div>
}

const SECTIONS = ['overview', 'routines', 'progress', 'manage']

/** One client's page: Overview, Routines, Progress and Manage. On a phone it is a screen of its
    own (back goes to the list); on a computer it sits next to the list. */
function ClientPage({ client, wide, onChanged }) {
  const nav = useNavigate()
  const toast = useUI(s => s.toast)
  const openSheet = useUI(s => s.openSheet)
  const [sec, setSec] = useState('overview')
  const [plan, setPlan] = useState(null)
  const [P, setP] = useState(null)
  const id = client.id
  const loadPlan = () => api('/api/trainer/client/plan?id=' + encodeURIComponent(id)).then(setPlan).catch(e => toast(e.message))
  useEffect(() => {
    setPlan(null); setP(null)
    loadPlan()
    api('/api/trainer/client/progress?id=' + encodeURIComponent(id)).then(setP).catch(e => toast(e.message))
  }, [id])

  const assign = () => plan && openSheet(c2 => <AssignSheet client={client} current={plan} close={c2} onDone={() => { loadPlan(); onChanged() }} />)
  const clear = () => confirmSheet({
    title: t('Remove the routines from {0}?', client.name),
    message: t('They disappear from {0}’s plan. Workouts already logged stay.', client.name),
    confirmText: t('Remove'), danger: true,
    onConfirm: () => api('/api/trainer/client/plan/clear', { method: 'POST', body: JSON.stringify({ id }) })
      .then(() => { toast(t('Routines removed')); loadPlan(); onChanged() }).catch(e => toast(e.message))
  })
  const pause = paused => api('/api/trainer/client/pause', { method: 'POST', body: JSON.stringify({ id, paused }) })
    .then(() => { toast(paused ? t('{0} is paused', client.name) : t('{0} can train again', client.name)); onChanged() })
    .catch(e => toast(limitMessage(e)))

  const sum = P && P.workouts.length ? progressSummary(P) : null
  const recent = P ? recentWorkouts(P).slice(0, 3) : []
  const assigned = plan?.plan
  const routinesCard = !plan ? <div className="small dim">…</div> : assigned
    ? <div className="card" style={{ padding: '6px 14px' }}>
      {assigned.routines.map((r, i) => <div key={r.id} className="row between" style={{ padding: '9px 0', borderBottom: '1px solid var(--sep)' }}>
        <span style={{ fontWeight: 600 }}>{i + 1} · {r.name}</span>
        <span className="small dim">{t(r.count === 1 ? '{0} exercise' : '{0} exercises', r.count)}</span>
      </div>)}
      <div className="small dim" style={{ padding: '9px 0' }}>{t('Sent on {0}', fmtDateY(assigned.updatedAt))}{assigned.days ? ' · ' + t(assigned.days === 1 ? '{0} day a week' : '{0} days a week', assigned.days) : ''}</div>
    </div>
    : <div className="card"><div className="small muted">{t('No routines assigned yet.')}</div></div>

  return <div className="client-page">
    <div className="hdr back">
      {!wide && <button className="iconbtn" onClick={() => nav('/trainer')} aria-label={t('Back')}><Icon name="chevronLeft" /></button>}
      <div className="row" style={{ gap: 12, flex: 1, minWidth: 0 }}>
        <Avatar name={client.name} size={52} />
        <div style={{ minWidth: 0 }}>
          <h1 className="client-name">{client.name}</h1>
          <div className="sub row" style={{ gap: 8, flexWrap: 'wrap' }}><StatusTag status={client.status} />
            {client.created && <span>{t('Client since {0}', fmtMonthYear(client.created))}</span>}</div>
        </div>
      </div>
      {wide && <Button variant="primary" icon="list" className="hdr-btn" disabled={!plan} onClick={assign}>{assigned ? t('Change routines') : t('Assign routines')}</Button>}
    </div>

    <Segmented className="client-tabs" value={sec} onChange={setSec}
      options={SECTIONS.map(k => ({ value: k, label: t({ overview: 'Overview', routines: 'Routines', progress: 'Progress', manage: 'Manage' }[k]) }))} />
    <div style={{ height: 14 }} />

    {sec === 'overview' && <>
      {client.status?.key === 'noPlan' && <div className="note warn">{t('{0} has no routines from you yet.', client.name)}</div>}
      {client.status?.key === 'idle' && client.status.days != null && <div className="note warn">{t('No workout for {0} days.', client.status.days)}</div>}
      {!P ? <div className="small dim">…</div> : sum ? <div className="tiles">
        <Stat v={sum.last30} label={t('workouts in 30 days')} />
        <Stat v={fmtNum(sum.perWeek)} label={t('a week, last 8 weeks')} />
        <Stat v={sum.total} label={t('workouts in total')} />
        <Stat v={fmtDate(sum.lastDate)} label={t('Last workout')} />
      </div> : <div className="card"><div className="small muted">{t('{0} has not logged a workout yet.', client.name)}</div></div>}
      <div className="cols">
        <div>
          <h4 className="sec">{t('Assigned routines')}</h4>
          {routinesCard}
        </div>
        <div>
          <h4 className="sec">{t('Recent workouts')}</h4>
          {recent.length ? <div className="card" style={{ padding: '6px 14px' }}>
            {recent.map(w => <div key={w.id || w.start} className="row between" style={{ padding: '9px 0', borderBottom: '1px solid var(--sep)', gap: 10 }}>
              <span style={{ minWidth: 0 }}><b>{w.name || t('Workout')}</b> <span className="small dim">· {fmtDate(w.d)}</span></span>
              <span className="small dim" style={{ flex: 'none' }}>{t('{0} sets', w.sets)}{w.min ? ' · ' + w.min + ' min' : ''}</span>
            </div>)}
          </div> : <div className="card"><div className="small muted">{t('No workouts yet.')}</div></div>}
        </div>
      </div>
    </>}

    {sec === 'routines' && <>
      {routinesCard}
      <div className="small muted" style={{ lineHeight: 1.5, margin: '12px 2px' }}>
        {t('Pick routines from your own plan. {0} gets a copy; when you change a routine, send it again to update theirs.', client.name)}
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Button variant="primary" icon="list" disabled={!plan} onClick={assign}>{assigned ? t('Change routines') : t('Assign routines')}</Button>
        {assigned && <Button variant="danger" onClick={clear}>{t('Remove routines')}</Button>}
      </div>
    </>}

    {sec === 'progress' && <ClientProgressBody P={P} name={client.name} />}

    {sec === 'manage' && <>
      <div className="card">
        <div style={{ fontWeight: 700, marginBottom: 4 }}>{t('Access')}</div>
        <div className="small muted" style={{ lineHeight: 1.5 }}>{t('Your clients use no credits. They can train while your access is valid, and for 7 more days after it ends.')}</div>
      </div>
      {client.paused
        ? <Button variant="primary" onClick={() => pause(false)}>{t('Resume')}</Button>
        : <Button variant="danger" onClick={() => confirmSheet({
          title: t('Pause {0}?', client.name),
          message: t('{0} cannot use the app until you resume them. Their data stays safe, and they stop counting toward your limit.', client.name),
          confirmText: t('Pause'), danger: true, onConfirm: () => pause(true)
        })}>{t('Pause')}</Button>}
    </>}

    {!wide && <div className="client-cta">
      <Button variant="primary" icon="list" disabled={!plan} onClick={assign}>{assigned ? t('Change routines') : t('Assign routines')}</Button>
    </div>}
  </div>
}

const FILTER_LABEL = { all: 'All', follow: 'To follow up', active: 'Active', paused: 'Paused' }

const limitMessage = e => (e.status === 409 && /limit/.test(e.message) ? t('Client limit reached. Ask the administrator to raise it.')
  : e.status === 409 ? t('Too many unused codes — revoke some first.') : e.message)

export default function Trainer() {
  const nav = useNavigate()
  const { id } = useParams()
  const wide = useWide()
  const user = useStore(s => s.user)
  const toast = useUI(s => s.toast)
  const openSheet = useUI(s => s.openSheet)
  const [d, setD] = useState(null)
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')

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

  if (user?.role !== 'trainer') return null
  const all = d?.clients || []
  const shown = filterClients(all, { q, filter })
  const counts = clientCounts(all)
  const withStatus = filterClients(all)
  const current = id ? withStatus.find(c => c.id === id) : wide ? shown[0] : null
  if (!wide && id) return current ? <ClientPage client={current} wide={false} onChanged={load} />
    : <div className="small dim">{d ? t('No such client.') : '…'}</div>

  const sub = !d ? '' : (d.cap != null ? t('{0} of {1} active clients', d.active, d.cap)
    : t(d.active === 1 ? '1 active client' : '{0} active clients', d.active)) + (counts.follow ? ' · ' + t('{0} to follow up', counts.follow) : '')

  const list = <div className="client-list">
    <div className="hdr">
      <div><h1>{t('Clients')}</h1><div className="sub">{sub}</div></div>
      <Button variant="primary" size="sm" icon="plus" disabled={busy || !d} onClick={invite}>{t('Invite')}</Button>
    </div>
    <SearchField value={q} onChange={e => setQ(e.target.value)} onClear={() => setQ('')} placeholder={t('Search by name')} aria-label={t('Search by name')} />
    <div className={'chips' + (wide ? ' wrap' : '')} role="group" aria-label={t('Filter')} style={{ margin: '12px 0' }}>
      {CLIENT_FILTER_KEYS.map(k => <button key={k} className={'chip nocap' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>
        {t(FILTER_LABEL[k])} {counts[k]}</button>)}
    </div>
    <div className="list one">
      {shown.map(c => <button key={c.id} className={'item' + (wide && current?.id === c.id ? ' sel' : '')}
        aria-current={wide && current?.id === c.id ? 'true' : undefined}
        onClick={() => nav('/trainer/' + encodeURIComponent(c.id), { replace: wide })}>
        <Avatar name={c.name} />
        <div className="grow">
          <div className="tt">{c.name}</div>
          <div className="ss">{c.lastWorkout ? t('last workout {0}', fmtDate(c.lastWorkout)) : t('No workouts yet.')}{c.last30 ? ' · ' + t('{0} in 30 days', c.last30) : ''}</div>
        </div>
        <StatusTag status={c.status} />
        {!wide && <Icon name="chevronRight" className="chev" />}
      </button>)}
      {d && !all.length && <div className="empty">{t('No clients yet. Create an invite code and give it to your client.')}</div>}
      {d && all.length > 0 && !shown.length && <div className="empty">{t('No client matches.')}</div>}
    </div>

    {d && d.invites.length > 0 && <>
      <h4 className="sec">{t('Unused codes')}</h4>
      <div className="card" style={{ padding: '4px 14px' }}>
        {d.invites.map(i => <div key={i.code} className="row between" style={{ padding: '6px 0', borderBottom: '1px solid var(--sep)' }}>
          <span style={{ ...mono, fontWeight: 500 }}>{i.code}</span>
          <span className="row" style={{ gap: 4 }}>
            <button className="iconbtn" onClick={() => copy(i.code, toast)} aria-label={t('Copy')}><Icon name="clipboard" /></button>
            <button className="iconbtn" style={{ color: 'var(--red)' }} onClick={() => revoke(i.code)} aria-label={t('Revoke')}><Icon name="trash" /></button>
          </span>
        </div>)}
      </div>
    </>}
  </div>

  if (!wide) return list
  return <div className="split">
    {list}
    <div className="split-detail">
      {current ? <ClientPage key={current.id} client={current} wide onChanged={load} />
        : <div className="empty">{d ? t('Pick a client from the list.') : '…'}</div>}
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
