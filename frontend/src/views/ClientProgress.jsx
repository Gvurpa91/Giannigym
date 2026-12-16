import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import { fmtDate, fmtDateY, fmtNum } from '../lib/format.js'
import { fmtSec } from '../lib/history.js'
import { exOr } from '../lib/exercises.js'
import { SITES, SITE_LABEL, latest } from '../lib/measures.js'
import { progressSummary, topExercises, recentWorkouts, bodyweightPoints } from '../lib/client-progress.js'
import Icon from '../components/Icon.jsx'
import LineChart from '../components/LineChart.jsx'
import LocalName from '../components/LocalName.jsx'

/* A personal trainer's view of one client's training: how often they train, the strength trend
   of the exercises they do most, their recent workouts set by set, and — only if the client
   agreed to share it — body weight and measurements. Read-only; the server sends a trimmed copy
   of the client's data (GET /api/trainer/client/progress), never notes or settings. */

// A logged set, without the exercise database: a client's custom exercise is not in it, so the
// mode is read off the set itself.
const setText = s => s.min != null ? `${s.min} min` + (s.speed ? ` @ ${fmtNum(s.speed)} km/h` : '')
  : s.sec != null ? fmtSec(s.sec) + (s.w > 0 ? ` · ${fmtNum(s.w)}` : '')
    : `${fmtNum(s.w || 0)}×${s.r || 0}`

function Stat({ v, label }) {
  return <div style={{ flex: 1, minWidth: 0 }}>
    <div className="stat-v">{v}</div>
    <div className="small dim">{label}</div>
  </div>
}

export default function ClientProgress() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useUI(s => s.toast)
  const [P, setP] = useState(null)
  const [name, setName] = useState('')
  const [pick, setPick] = useState(null)
  const [open, setOpen] = useState(null)

  useEffect(() => {
    api('/api/trainer/client/progress?id=' + encodeURIComponent(id)).then(setP).catch(e => { toast(e.message); nav('/trainer') })
    api('/api/trainer').then(d => setName(d.clients.find(c => c.id === id)?.name || '')).catch(() => {})
  }, [id])

  const names = useMemo(() => Object.fromEntries((P?.customEx || []).map(x => [x.id, x.name])), [P])
  const exName = exId => names[exId] || exOr(exId).n
  const sum = P && progressSummary(P)
  const top = useMemo(() => (P ? topExercises(P) : []), [P])
  const recent = useMemo(() => (P ? recentWorkouts(P) : []), [P])
  const sel = top.find(x => x.id === pick) || top[0]
  const unit = P?.unit || 'kg'
  const bw = P ? bodyweightPoints(P) : []
  const meas = P?.body ? latest(P.body, unit) : {}
  const sites = SITES.filter(k => meas[k] != null)

  return <div className="narrow">
    <div className="hdr">
      <button className="iconbtn" onClick={() => nav('/trainer')} aria-label={t('Back')}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, marginLeft: 10 }}><h1>{name || '…'}</h1><div className="sub">{t('Progress')}</div></div>
    </div>

    {!P ? <div className="small dim">…</div> : !P.workouts.length ? <div className="card"><div className="empty">{t('{0} has not logged a workout yet.', name)}</div></div> : <>
      <div className="card">
        <div className="row" style={{ gap: 12, alignItems: 'flex-end' }}>
          <Stat v={sum.last30} label={t('workouts in 30 days')} />
          <Stat v={fmtNum(sum.perWeek)} label={t('a week, last 8 weeks')} />
          <Stat v={sum.total} label={t('workouts in total')} />
        </div>
        <div className="small dim" style={{ marginTop: 10 }}>{t('last workout {0}', fmtDateY(sum.lastDate))}</div>
      </div>

      {sel && <>
        <h4 className="sec">{t('Strength trend')}</h4>
        <div className="card">
          <div className="row between" style={{ alignItems: 'flex-end', marginBottom: 6 }}>
            <div><div className="tt capitalize" style={{ fontWeight: 600 }}>{exName(sel.id)}</div><LocalName id={sel.id} /></div>
            <div className="small dim" style={{ textAlign: 'right' }}>{t('best: {0}', fmtNum(sel.best.w) + ' × ' + sel.best.r)}<br />{fmtDate(sel.best.d)}</div>
          </div>
          {sel.points.length > 1
            ? <div className="chart"><LineChart points={sel.points} h={130} unit={unit} /></div>
            : <div className="small dim">{t('One session so far — the curve starts with the second.')}</div>}
          <div className="small dim" style={{ marginTop: 6 }}>{t('Estimated 1RM per session ({0})', unit)}</div>
        </div>
        <div className="list">
          {top.map(x => <div key={x.id} className="item" onClick={() => setPick(x.id)} style={x.id === sel.id ? { outline: '2px solid var(--label)', outlineOffset: -2 } : null}>
            <div className="grow">
              <div className="tt capitalize">{exName(x.id)}</div>
              <LocalName id={x.id} />
              <div className="ss">{t(x.sessions === 1 ? '1 session' : '{0} sessions', x.sessions)} · {t('last: {0}', x.last.note)}</div>
            </div>
            <span className="small" style={{ fontWeight: 600 }}>{fmtNum(x.best.est)} {unit}</span>
          </div>)}
        </div>
      </>}

      <h4 className="sec">{t('Recent workouts')}</h4>
      <div className="list">
        {recent.map(w => <div key={w.id || w.start} className="item" style={{ display: 'block' }} onClick={() => setOpen(open === w.id ? null : w.id)}>
          <div className="row between">
            <div className="grow">
              <div className="tt">{w.name || t('Workout')}</div>
              <div className="ss">{fmtDateY(w.d)} · {t('{0} sets', w.sets)}{w.volume ? ' · ' + fmtNum(w.volume) + ' ' + unit : ''}{w.min ? ' · ' + w.min + ' min' : ''}</div>
            </div>
            <Icon name={open === w.id ? 'chevronUp' : 'chevronDown'} className="chev" />
          </div>
          {open === w.id && <div style={{ marginTop: 8 }}>
            {w.entries.filter(e => e.sets.some(s => s.done)).map((e, i) => <div key={i} className="small" style={{ padding: '5px 0', borderTop: '1px solid var(--sep)' }}>
              <div className="capitalize" style={{ fontWeight: 600 }}>{exName(e.id)}</div>
              <div className="dim">{e.sets.filter(s => s.done).map(setText).join(' · ')}</div>
            </div>)}
          </div>}
        </div>)}
      </div>
    </>}

    {P && <>
      <h4 className="sec">{t('Body')}</h4>
      {!P.shareBody ? <div className="card"><div className="small muted">{t('{0} has not shared body weight and measurements with you. They can turn it on in Settings.', name)}</div></div>
        : <div className="card">
          {bw.length ? <>
            <div className="row between"><span className="small dim">{t('Body weight')}</span><b>{fmtNum(bw[bw.length - 1].y)} {unit}</b></div>
            {bw.length > 1 && <div className="chart"><LineChart points={bw} h={110} unit={unit} /></div>}
          </> : <div className="small dim">{t('No body weight logged yet.')}</div>}
          {sites.length > 0 && <div style={{ marginTop: 10 }}>
            {sites.map(k => <div key={k} className="row between small" style={{ padding: '4px 0' }}>
              <span className="dim">{t(SITE_LABEL[k])}</span><span>{fmtNum(meas[k])} {unit === 'lb' ? 'in' : 'cm'}</span>
            </div>)}
          </div>}
        </div>}
    </>}
    <div style={{ height: 24 }} />
  </div>
}
