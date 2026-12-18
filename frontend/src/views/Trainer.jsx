import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, localName } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import { fmtDate, fmtDateY, fmtNum, fmtMonthYear, todayISO } from '../lib/format.js'
import { stalledLifts } from '../lib/stalled.js'
import { exOr } from '../lib/exercises.js'
import { progressSummary, recentWorkouts } from '../lib/client-progress.js'
import { filterClients, clientCounts, CLIENT_FILTER_KEYS } from '../lib/panel-filters.js'
import { useWide } from '../lib/useWide.js'
import { ClientProgressBody } from './ClientProgress.jsx'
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

// An exercise's name in a client's data: its own custom ones come with the data, the rest from
// the library (in the app's language when there is a name for it).
const exNameOf = (P, id) => (P.customEx || []).find(x => x.id === id)?.name || localName(id) || exOr(id).n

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
  if (s.key === 'stalled') return <span className="tag st-warn">{t('Load stalled')}</span>
  if (s.key === 'direct') return <span className="tag st-off">{t('No trainer')}</span>
  if (s.key === 'note') return <span className="tag st-warn">{t('New note')}</span>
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
function ClientPage({ client, wide, onChanged, picked = true }) {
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
  // Opening the client reads its notes: the list stops flagging them. Not when the wide layout
  // just shows the first client of the list, or the flag would vanish before anyone saw it.
  useEffect(() => {
    if (client.noteUnread && picked) api('/api/trainer/client/notes-seen', { method: 'POST', body: JSON.stringify({ id }) }).then(onChanged).catch(() => {})
  }, [id, picked, client.noteUnread])

  // The program is built in the editor (views/ClientEditor.jsx): routines, days, rotation, drafts.
  const assign = () => nav('/trainer/' + id + '/edit')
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
  const stalled = P ? stalledLifts(P.workouts, todayISO()) : []
  const recent = P ? recentWorkouts(P).slice(0, 3) : []
  const notes = P ? P.workouts.filter(w => w.ptNote).slice(-5).reverse() : []
  const assigned = plan?.plan
  const routinesCard = !plan ? <div className="small dim">…</div> : assigned
    ? <div className="card" style={{ padding: '6px 14px' }}>
      {assigned.routines.map((r, i) => <div key={r.id} className="row between" style={{ padding: '9px 0', borderBottom: '1px solid var(--sep)' }}>
        <span style={{ fontWeight: 600 }}>{i + 1} · {r.name}</span>
        <span className="small dim">{t(r.count === 1 ? '{0} exercise' : '{0} exercises', r.count)}</span>
      </div>)}
      <div className="small dim" style={{ padding: '9px 0' }}>{t('Sent on {0}', fmtDateY(assigned.updatedAt))}{assigned.mode === 'rotation' ? ' · ' + t('Rotation') : ''}{assigned.days ? ' · ' + t(assigned.days === 1 ? '{0} day a week' : '{0} days a week', assigned.days) : ''}</div>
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
            {client.created && <span>{t(client.direct ? 'Member since {0}' : 'Client since {0}', fmtMonthYear(client.created))}</span>}</div>
        </div>
      </div>
      {wide && <Button variant="primary" icon="list" className="hdr-btn" disabled={!plan} onClick={assign}>{assigned ? t('Change routines') : t('Assign routines')}</Button>}
    </div>

    <Segmented className="client-tabs" value={sec} onChange={setSec}
      options={SECTIONS.filter(k => k !== 'manage' || !client.direct).map(k => ({ value: k, label: t({ overview: 'Overview', routines: 'Routines', progress: 'Progress', manage: 'Manage' }[k]) }))} />
    <div style={{ height: 14 }} />

    {sec === 'overview' && <>
      {client.status?.key === 'noPlan' && <div className="note warn">{t('{0} has no routines from you yet.', client.name)}</div>}
      {client.direct && <div className="note">{t('{0} has no trainer. You can send routines yourself: {0} sees them as coming from you and can still go back to their own plan. Access and credits stay in the admin panel.', client.name)}</div>}
      {client.status?.key === 'idle' && client.status.days != null && <div className="note warn">{t('No workout for {0} days.', client.status.days)}</div>}
      {notes.length > 0 && <>
        <h4 className="sec">{t('Notes from {0}', client.name)}</h4>
        <div className="card" style={{ padding: '6px 14px', marginBottom: 14 }}>
          {notes.map(w => <div key={w.id} style={{ padding: '9px 0', borderBottom: '1px solid var(--sep)' }}>
            <div className="small dim">{fmtDate(w.d)} · {w.name || t('Workout')}</div>
            <div style={{ whiteSpace: 'pre-wrap', marginTop: 2 }}>{w.ptNote.text}</div>
          </div>)}
        </div>
      </>}
      {stalled.slice(0, 3).map(x => <div key={x.id} className="note warn">
        <b className="capitalize">{exNameOf(P, x.id)}</b> {t(x.weeks === 1 ? 'stalled at {0} for {1} week.' : 'stalled at {0} for {1} weeks.', fmtNum(x.w) + ' ' + (P.unit || 'kg'), x.weeks)}
      </div>)}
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
        {t('Build {0}’s program in the editor: it stays a draft until you send it.', client.name)}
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

const FILTER_LABEL = { all: 'All', follow: 'To follow up', active: 'Active', paused: 'Paused', direct: 'No trainer' }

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

  if (user?.role !== 'trainer' && !user?.admin) return null
  const all = d?.clients || []
  const shown = filterClients(all, { q, filter })
  const counts = clientCounts(all)
  const withStatus = filterClients(all)
  const current = id ? withStatus.find(c => c.id === id) : wide ? shown[0] : null
  if (!wide && id) return current ? <ClientPage client={current} wide={false} onChanged={load} />
    : <div className="small dim">{d ? t('No such client.') : '…'}</div>

  const sub = !d ? '' : (!d.trainer ? t(counts.direct === 1 ? '1 account without a trainer' : '{0} accounts without a trainer', counts.direct)
    : d.cap != null ? t('{0} of {1} active clients', d.active, d.cap)
    : t(d.active === 1 ? '1 active client' : '{0} active clients', d.active)) + (counts.follow ? ' · ' + t('{0} to follow up', counts.follow) : '')
  // "No trainer" is a chip only when the list mixes the admin's own clients with such accounts.
  const filterKeys = CLIENT_FILTER_KEYS.filter(k => (k !== 'direct' || (counts.direct > 0 && counts.direct < all.length)) && (k !== 'paused' || d?.trainer))

  const list = <div className="client-list">
    <div className="hdr">
      <div><h1>{t('Clients')}</h1><div className="sub">{sub}</div></div>
      {d?.trainer && <Button variant="primary" size="sm" icon="plus" disabled={busy} onClick={invite}>{t('Invite')}</Button>}
    </div>
    <SearchField value={q} onChange={e => setQ(e.target.value)} onClear={() => setQ('')} placeholder={t('Search by name')} aria-label={t('Search by name')} />
    <div className={'chips' + (wide ? ' wrap' : '')} role="group" aria-label={t('Filter')} style={{ margin: '12px 0' }}>
      {filterKeys.map(k => <button key={k} className={'chip nocap' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>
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
          {c.noteUnread && c.note && <div className="ss note-preview">“{c.note.text.length > 80 ? c.note.text.slice(0, 80) + '…' : c.note.text}”</div>}
        </div>
        <StatusTag status={c.status} />
        {!wide && <Icon name="chevronRight" className="chev" />}
      </button>)}
      {d && !all.length && <div className="empty">{d.trainer ? t('No clients yet. Create an invite code and give it to your client.') : t('No accounts without a trainer.')}</div>}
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
      {current ? <ClientPage key={current.id} client={current} wide onChanged={load} picked={!!id} />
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
