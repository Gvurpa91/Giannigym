import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { fmtDate, fmtNum, fmtVol, fmtDur } from '../lib/format.js'
import { workoutVolume, setsDone } from '../lib/history.js'
import { confirmSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Button, SearchField } from '../components/ui.jsx'
import { useWide } from '../lib/useWide.js'
import { filterAccounts, accountCounts, ACCOUNT_FILTER_KEYS } from '../lib/panel-filters.js'
import AdminCoach from './AdminCoach.jsx'
import { backupHealth } from '../lib/backup-health.js'
import { AccessCard, ClientCard, TrainerClientsCard, NewInviteSheet, accessLabel, stepLabel } from './AdminAccess.jsx'
import { ta, taNode, plural, relTime as rel } from '../lib/admin-i18n.js'
import { useLang, dateLocale } from '../lib/i18n.js'

// Admin-only operator dashboard (owner passkey + admin flag; guarded again server-side).
// Not part of the translated end-user surface: its strings live in lib/admin-i18n.js
// (English, Italian, German, French, Spanish) instead of the per-language string packs.
const dur = ms => { const m = Math.max(0, Math.floor(ms / 60000)); return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + (m % 60) + 'm' }

function RecoveryCodeSheet({ name, recovery, close }) {
  const toast = useUI(s => s.toast)
  return <>
    <h3>{ta('Recovery code')}</h3>
    <div style={{ fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', letterSpacing: '.06em', fontSize: 22, fontWeight: 600, textAlign: 'center',
      padding: '18px 8px', margin: '8px 0 8px', border: '1px solid var(--sep)', borderRadius: 12, overflowWrap: 'anywhere' }}>{recovery.code}</div>
    <div className="small dim" style={{ textAlign: 'center', marginBottom: 10 }}>{ta('Code active until {0}', fmtDateTime(recovery.expires))}</div>
    <div className="small muted" style={{ lineHeight: 1.5, marginBottom: 14 }}>
      {ta('{0} opens the app, taps “Lost your passkey?” and enters this code. It works once, for 48 hours; their old passkeys then stop working and every device is signed out.', name)}
    </div>
    <Button variant="primary" icon="clipboard" onClick={() => { navigator.clipboard?.writeText(recovery.code).catch(() => {}); toast(ta('Copied {0}', recovery.code)) }}>{ta('Copy')}</Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" onClick={close}>{ta('Done')}</Button>
  </>
}
const fmtDateTime = iso => new Date(iso).toLocaleString(dateLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Passkeys and a recovery code for a lost passkey.
function AccountCard({ d, onChanged }) {
  const u = d.user
  const toast = useUI(s => s.toast)
  const openSheet = useUI(s => s.openSheet)
  const showCode = recovery => openSheet(c => <RecoveryCodeSheet name={u.name} recovery={recovery} close={c} />)
  const newCode = () => api('/api/admin/user/recovery', { method: 'POST', body: JSON.stringify({ id: u.id }) })
    .then(r => { onChanged(); showCode(r.recovery) }).catch(e => toast(e.message))
  return <>
    <h4 className="sec">{ta('Account')}</h4>
    <div className="card" style={{ padding: '10px 14px', marginBottom: 10 }}>
      <div className="row between" style={{ gap: 8, minHeight: 36 }}>
        <span className="small" style={{ fontWeight: 600 }}>{plural(d.passkeys, '{0} passkey', '{0} passkeys')}</span>
        {!u.disabled && <Button size="sm" variant="tinted" icon="key" onClick={newCode}>{ta('New recovery code')}</Button>}
      </div>
      {d.recovery && <div className="small dim" style={{ marginTop: 8 }}>
        <button className="btn ghost sm" style={{ padding: 0 }} onClick={() => showCode(d.recovery)}>{ta('Recovery code')}: {d.recovery.code}</button>
        {' · '}{ta('Code active until {0}', fmtDateTime(d.recovery.expires))}
      </div>}
    </div>
  </>
}

/** Disable and delete, together at the very bottom of the user sheet. */
function DangerZone({ d, onDeleted, onDisable }) {
  const u = d.user
  const toast = useUI(s => s.toast)
  if (u.admin) return null
  const del = () => confirmSheet({
    title: ta('Delete {0}?', u.name),
    message: ta('Removes the profile, passkeys, workouts, routines and body data from the server. This cannot be undone. The credit history stays.'),
    confirmText: ta('Delete'), danger: true,
    onConfirm: () => api('/api/admin/user/delete', { method: 'POST', body: JSON.stringify({ id: u.id }) })
      .then(() => { toast(ta('Account deleted')); onDeleted() }).catch(e => toast(e.message))
  })
  return <div style={{ marginTop: 22 }}>
    {/* destructive actions live together at the very bottom of the sheet */}
    {onDisable && <><Button variant="danger" icon="lock" onClick={onDisable}>{ta('Disable account')}</Button><div style={{ height: 8 }} /></>}
    <Button variant="danger" icon="trash" disabled={!d.canDelete} onClick={del}>{ta('Delete account')}</Button>
    {!d.canDelete && <div className="small dim" style={{ marginTop: 6, textAlign: 'center' }}>{ta('Detach or delete its clients first.')}</div>}
  </div>
}

function UserDetail({ id, onChanged, close }) {
  const [d, setD] = useState(null)
  const toast = useUI(s => s.toast)
  const load = () => api('/api/admin/user?id=' + encodeURIComponent(id)).then(setD).catch(e => toast(e.message))
  useEffect(() => { load() }, [id])
  if (!d) return <div className="muted small">{ta('Loading…')}</div>
  const u = d.user
  const setDisabled = disabled => {
    api('/api/admin/user/disable', { method: 'POST', body: JSON.stringify({ id: u.id, disabled }) })
      .then(() => { toast(ta(disabled ? 'User disabled' : 'User enabled')); onChanged(); close() })
      .catch(e => toast(e.message))
  }
  return <>
    <h3 className="capitalize">{u.name}</h3>
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '8px 0 12px' }}>
      {u.admin && <span className="tag acc">{ta('admin')}</span>}
      {!u.admin && u.role === 'trainer' && <span className="tag acc">{ta('personal trainer')}</span>}
      {u.trainerId && <span className="tag acc">{ta('client of {0}', u.trainerName || '—')}</span>}
      {!u.admin && u.access?.expired && <span className="tag" style={{ color: 'var(--red)' }}>{ta(u.access.client ? (u.access.reason === 'paused' ? 'paused' : 'trainer not active') : u.access.pending ? 'not activated' : 'expired')}</span>}
      {u.disabled && <span className="tag" style={{ color: 'var(--red)' }}>{ta('disabled')}</span>}
      {u.invitedBy && <span className="tag">{ta('invite {0}', u.invitedBy)}</span>}
      <span className="tag">{ta('joined {0}', u.created ? fmtDate(u.created.slice(0, 10)) : '—')}</span>
    </div>
    <div className="tiles" style={{ textAlign: 'left' }}>
      <div className="tile"><div className="l">{ta('Workouts')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{d.workouts.length}</div></div>
      <div className="tile"><div className="l">{ta('Weigh-ins')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{d.bodyweight.length}</div></div>
      <div className="tile"><div className="l">{ta('Routines')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{d.routines.length}</div></div>
      <div className="tile"><div className="l">{ta('Last sync')}</div><div className="v" style={{ fontSize: '.95rem' }}>{rel(d.lastSync)}</div></div>
    </div>
    {u.disabled && <Button variant="primary" style={{ margin: '12px 0 4px' }} onClick={() => setDisabled(false)}>{ta('Enable account')}</Button>}
    {!u.admin && !u.trainerId && <AccessCard key={JSON.stringify(u.access) + u.role} user={u} grants={d.grants} credits={d.credits} onChanged={() => { load(); onChanged() }} />}
    {u.trainerId && <ClientCard user={u} onChanged={() => { load(); onChanged() }} />}
    {!u.admin && u.role === 'trainer' && <TrainerClientsCard key={'cap' + u.clientCap} user={u} clients={d.clients || []} onChanged={() => { load(); onChanged() }} />}
    <AccountCard d={d} onChanged={load} />
    <h4 className="sec">{ta('Workout history')}</h4>
    {d.workouts.length ? <div className="list" style={{ gap: 0 }}>
      {d.workouts.slice(0, 60).map(w => <div key={w.id} className="row between" style={{ padding: '9px 2px', borderBottom: '1px solid var(--sep)' }}>
        <div><div className="small" style={{ fontWeight: 600 }}>{w.name}</div>
          <div className="dim" style={{ fontSize: '.72rem' }}>{fmtDate(w.d, true)} · {fmtDur((w.end || w.start) - w.start)} · {plural(setsDone(w), '{0} set', '{0} sets')}{w.prs?.length ? ' · ' + w.prs.length + ' PR' : ''}</div></div>
        <span className="small muted">{fmtVol(w.vol ?? workoutVolume(w), d.unit)}</span>
      </div>)}
    </div> : <div className="empty small">{ta('No workouts logged.')}</div>}
    <DangerZone d={d} onDisable={u.disabled ? null : () => confirmSheet({ title: ta('Disable {0}?', u.name), message: ta('They are signed out everywhere and can no longer sync or log in until re-enabled.'), confirmText: ta('Disable'), danger: true, onConfirm: () => setDisabled(true) })} onDeleted={() => { onChanged(); close() }} />
  </>
}

const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'

// Last nightly backup (scripts/backup.sh): on the server and in Object Storage.
function BackupCard({ b }) {
  const h = backupHealth(b)
  if (h.level === 'ok') return <div className="row dim small" style={{ gap: 6, margin: '-4px 2px 12px' }}>
    <Icon name="check" style={{ color: 'var(--green)', flex: 'none' }} /><span>{ta('Backups OK · off the server {0}', fmtDateTime(b.offsiteOkAt))}</span></div>
  const color = h.level === 'bad' ? 'var(--red)' : 'var(--label-2)'
  return <div className="card" style={h.level === 'bad' ? { borderColor: 'var(--red)', boxShadow: 'inset 0 0 0 1px var(--red)' } : undefined}>
    <h2 style={{ margin: '0 0 6px', color }}>{ta('Backup')}</h2>
    {h.level === 'none' ? <div className="small">{taNode('No backup recorded yet. On the server run {0} once.', <code>giannigym-backup</code>)}</div> : <>
      <div className="small">{ta('On the server: {0} · {1}', fmtDateTime(b.localAt), kb(b.localSize))}{h.local === 'stale' && <b style={{ color: 'var(--red)' }}> · {ta('more than a day old')}</b>}</div>
      <div className="small" style={{ marginTop: 4, color: h.offsite === 'fail' || h.offsite === 'stale' ? 'var(--red)' : undefined }}>
        {h.offsite === 'off' && taNode('Off the server: not set up. Without it, losing the server loses every account. See {0}.', <code>docs/DEPLOY_VPS.md</code>)}
        {h.offsite === 'ok' && ta('Off the server: {0}', fmtDateTime(b.offsiteOkAt))}
        {h.offsite === 'stale' && ta('Off the server: last copy {0}, more than a day old', fmtDateTime(b.offsiteOkAt))}
        {h.offsite === 'fail' && <>{b.offsiteOkAt ? ta('Off the server: the last upload failed. Last good copy {0}.', fmtDateTime(b.offsiteOkAt)) : ta('Off the server: the upload failed.')}
          {b.offsiteError && <div className="dim" style={{ fontSize: '.72rem', marginTop: 2, wordBreak: 'break-word' }}>{b.offsiteError}</div>}</>}
      </div></>}
  </div>
}

function InvitesCard({ invites, reload }) {
  const toast = useUI(s => s.toast)
  const openSheet = useUI(s => s.openSheet)
  const gen = () => openSheet(close => <NewInviteSheet close={close} onCreated={reload} />)
  const revoke = code => api('/api/admin/invites/revoke', { method: 'POST', body: JSON.stringify({ code }) })
    .then(() => { toast(ta('Code revoked')); reload() }).catch(e => toast(e.message))
  const open = (invites || []).filter(i => !i.usedBy)
  const used = (invites || []).filter(i => i.usedBy)
  return <div className="card">
    <div className="row between" style={{ marginBottom: 10 }}>
      <div className="small muted">{ta('{0} unused · {1} redeemed', open.length, used.length)}</div>
      <Button variant="primary" size="sm" onClick={gen} icon="plus">{ta('Generate')}</Button></div>
    {open.map(i => <div key={i.code} className="row between" style={{ padding: '7px 2px', borderBottom: '1px solid var(--sep)' }}>
      <span style={{ fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', fontWeight: 500, letterSpacing: '.06em' }}
        onClick={() => { navigator.clipboard?.writeText(i.code).catch(() => {}); toast(ta('Copied {0}', i.code)) }}>{i.code}
        <span className="dim" style={{ fontFamily: 'inherit', letterSpacing: 0, fontWeight: 400, fontSize: '.75rem', marginLeft: 8 }}>
          {i.trainerId ? ta('client of {0}', i.trainerName || '—') : ta(i.role === 'trainer' ? 'trainer' : 'user') + (i.months != null ? ' · ' + stepLabel(i.months) : '')}</span></span>
      <button className="iconbtn" style={{ fontSize: 16, color: 'var(--red)' }} onClick={() => revoke(i.code)} aria-label={ta('revoke')}><Icon name="trash" /></button>
    </div>)}
    {used.map(i => <div key={i.code} className="row between dim" style={{ padding: '7px 2px', fontSize: '.8rem' }}>
      <span style={{ fontFamily: 'monospace' }}>{i.code}</span><span>→ {i.usedByName || ta('used')}</span>
    </div>)}
    {!open.length && !used.length && <div className="dim small">{ta('No codes yet — generate one to invite someone.')}</div>}
  </div>
}

const FILTER_LABEL = { all: 'All', user: 'Users', trainer: 'Trainers', client: 'Clients', soon: 'Expiring soon', expired: 'Expired', disabled: 'Disabled' }

export default function Admin() {
  const nav = useNavigate()
  useLang()
  const user = useStore(s => s.user)
  const toast = useUI(s => s.toast)
  const openSheet = useUI(s => s.openSheet)
  const [users, setUsers] = useState(null)
  const [invites, setInvites] = useState(null)
  const [inviteOnly, setInviteOnly] = useState(true)
  const [credits, setCredits] = useState(null)
  const [backup, setBackup] = useState(undefined)
  const wide = useWide()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const [sel, setSel] = useState(null)

  const loadUsers = () => api('/api/admin/users').then(d => { setUsers(d.users); setInviteOnly(d.invite_only); setCredits(d.credits ?? 0); setBackup(d.backup ?? null) }).catch(e => toast(e.message || ta('Failed to load')))
  const loadInvites = () => api('/api/admin/invites').then(d => setInvites(d.invites)).catch(() => {})
  // poll every 15s so the "training now" section stays live without a manual refresh
  const loadAll = () => { loadUsers(); loadInvites() }
  useEffect(() => {
    if (!user?.admin) return
    loadAll()
    const iv = setInterval(loadAll, 15000)
    const onShow = () => { if (document.visibilityState === 'visible') loadAll() }
    document.addEventListener('visibilitychange', onShow)
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', onShow) }
  }, [])
  if (!user?.admin) return null

  // On a computer the account opens next to the list; on a phone it opens in a sheet.
  const openUser = id => wide ? setSel(id) : openSheet(close => <UserDetail id={id} onChanged={loadUsers} close={close} />)
  const shown = filterAccounts(users || [], { q, filter })
  const counts = accountCounts(users || [])
  const current = wide ? (shown.find(u => u.id === sel) || (users || []).find(u => u.id === sel) || shown[0]) : null
  const liveUsers = (users || []).filter(u => u.live)
  const activeCount = (users || []).filter(u => u.lastSync && Date.now() - u.lastSync < 7 * 86400000).length
  const disabledCount = (users || []).filter(u => u.disabled).length
  const expiredCount = (users || []).filter(u => !u.admin && u.access?.expired).length

  return <div className={wide ? '' : 'narrow'}>
    <div className="hdr back">
      {!wide && <button className="iconbtn" onClick={() => nav('/settings')} aria-label={ta('Back')}><Icon name="chevronLeft" /></button>}
      <button className="iconbtn" onClick={loadAll} aria-label={ta('refresh')} title={ta('refresh')}><Icon name="reset" /></button>
      <div><h1>{ta('Admin')}</h1>
        <div className="sub">{users ? ta('{0} users · {1} active this week', users.length, activeCount) : ta('Loading…')}</div></div>
    </div>

    {!inviteOnly && <div className="card" style={{ borderColor: 'var(--red)', boxShadow: 'inset 0 0 0 1px var(--red)', color: 'var(--red)', fontSize: 14, lineHeight: 1.45 }}>
      {ta('Invite-only is off (INVITE_ONLY): anyone can sign up without a code and gets unlimited access. Turn it on to sell access with credits.')}</div>}

    <div className="tiles compact" style={{ marginBottom: 12 }}>
      <div className="tile"><div className="l">{ta('Users')}</div><div className="v">{users ? users.length : '—'}</div></div>
      <div className="tile"><div className="l">{ta('Training now')}</div><div className="v" style={{ color: liveUsers.length ? 'var(--acc)' : undefined }}>{users ? liveUsers.length : '—'}</div></div>
      <div className="tile"><div className="l">{ta('Active 7d')}</div><div className="v">{users ? activeCount : '—'}</div></div>
      <div className="tile"><div className="l">{ta('Disabled')}</div><div className="v">{users ? disabledCount : '—'}</div></div>
      <div className="tile"><div className="l">{ta('Trainers')}</div><div className="v">{users ? users.filter(u => !u.admin && u.role === 'trainer').length : '—'}</div></div>
      <div className="tile"><div className="l">{ta('Clients')}</div><div className="v">{users ? users.filter(u => u.trainerId).length : '—'}</div></div>
      <div className="tile"><div className="l">{ta('Expired')}</div><div className="v" style={{ color: expiredCount ? 'var(--red)' : undefined }}>{users ? expiredCount : '—'}</div></div>
      <div className="tile"><div className="l">{ta('Credits given')}</div><div className="v">{credits ?? '—'}</div></div>
    </div>

    {backup !== undefined && <BackupCard b={backup} />}

    {liveUsers.length > 0 && <div className="card" style={{ borderColor: 'var(--acc)' }}>
      <h2 className="row" style={{ margin: '0 0 8px', gap: 6 }}><Icon name="dot" style={{ fontSize: 10, color: 'var(--green)' }} />{ta('Training now')}</h2>
      {liveUsers.map(u => <div key={u.id} className="row between" style={{ padding: '8px 2px', borderBottom: '1px solid var(--sep)' }} onClick={() => openUser(u.id)}>
        <div><div className="small" style={{ fontWeight: 600 }}>{u.name}</div>
          <div className="dim" style={{ fontSize: '.72rem' }}>{u.live.name} · {ta('exercise {0}/{1}', u.live.exIdx, u.live.exTotal)} · {ta('{0}/{1} sets', u.live.setsDone, u.live.setsTotal)}</div></div>
        <span className="tag acc">{dur(Date.now() - u.live.startedAt)}</span>
      </div>)}
    </div>}

    <div className={wide ? 'split' : ''}>
    <div className="client-list">
    <h4 className="sec">{ta('Users')}</h4>
    <SearchField value={q} onChange={e => setQ(e.target.value)} onClear={() => setQ('')} placeholder={ta('Search by name')} aria-label={ta('Search by name')} />
    <div className={'chips' + (wide ? ' wrap' : '')} role="group" aria-label={ta('Filter')} style={{ margin: '12px 0' }}>
      {ACCOUNT_FILTER_KEYS.map(k => <button key={k} className={'chip nocap' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>
        {ta(FILTER_LABEL[k])} {counts[k]}</button>)}
    </div>
    <div className="list one">
      {shown.map(u => <button key={u.id} className={'item' + (current?.id === u.id ? ' sel' : '')} aria-current={current?.id === u.id ? 'true' : undefined} onClick={() => openUser(u.id)} style={u.disabled ? { opacity: .55 } : null}>
        <div className="grow"><div className="tt">{u.live && <Icon name="dot" style={{ fontSize: 9, color: 'var(--green)', display: 'inline-block', marginRight: 5 }} />}{u.name} {u.admin && <span className="tag acc" style={{ marginLeft: 4 }}>{ta('admin')}</span>}{u.disabled && <span className="tag" style={{ marginLeft: 4, color: 'var(--red)' }}>{ta('off')}</span>}{!u.admin && u.role === 'trainer' && <span className="tag acc" style={{ marginLeft: 4 }}>{ta('PT')}</span>}</div>
          <div className="ss">{u.live ? ta('training now · {0}', u.live.name) : plural(u.workouts, '{0} workout', '{0} workouts') + (u.lastWorkout ? ' · ' + ta('last {0}', fmtDate(u.lastWorkout)) : '') + ' · ' + ta('synced {0}', rel(u.lastSync))}</div>
          {!u.admin && <div className="ss" style={{ color: u.access?.expired ? 'var(--red)' : undefined }}>
            {u.trainerId ? ta('client of {0}', u.trainerName || '—') + ' · ' + accessLabel(u.access) : ta('access {0}', accessLabel(u.access))}
            {u.credits ? ' · ' + ta('{0} cr', u.credits) : ''}
            {u.role === 'trainer' ? ' · ' + (u.clientCap != null ? ta('{0}/{1} active clients', u.activeClients, u.clientCap) : plural(u.clients, '1 client', '{0} clients')) : ''}</div>}</div>
        {u.hasPush && <Icon name="bell" title={ta('push enabled')} style={{ fontSize: 15, color: 'var(--label-3)' }} />}{!wide && <Icon name="chevronRight" className="chev" />}
      </button>)}
      {users && !users.length && <div className="empty">{ta('No users yet.')}</div>}
      {users && users.length > 0 && !shown.length && <div className="empty">{ta('No account matches.')}</div>}
    </div>
    </div>
    {wide && <div className="split-detail admin-detail card">
      {current ? <UserDetail key={current.id} id={current.id} onChanged={loadUsers} close={() => setSel(null)} />
        : <div className="empty">{ta('Pick an account from the list.')}</div>}
    </div>}
    </div>

    <h4 className="sec">{ta('Invite codes')}</h4>
    <InvitesCard invites={invites} reload={loadInvites} />

    <div style={{ height: 14 }} />
    <AdminCoach />
  </div>
}
