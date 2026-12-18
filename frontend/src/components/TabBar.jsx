import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { setsDoneActive } from '../lib/history.js'
import { t } from '../lib/i18n.js'
import { APP_NAME } from '../lib/brand.js'
import Icon from './Icon.jsx'

// Three places, one pill: Today, Workouts (plan, library, history) and Progress, plus Clients
// for a personal trainer. On a computer (≥1000px) the same places sit in a side menu instead,
// with Settings and, for the administrator, Admin (on a phone both are reached from Settings).
// Starting a
// session lives on Today's hero card, so there is no centre button. While a workout runs the
// workout screen is full-screen focus mode with no bar at all; anywhere else but Today (whose
// hero card already says "Resume") a strip sits above the pill so the session is one tap away.
const SECTION = { home: 'today', settings: 'settings', plan: 'train', library: 'train', workout: 'train', history: 'train', stats: 'progress', programs: 'train', trainer: 'clients', admin: 'admin' }
const HIDDEN = ['builder', 'coach']

const clock = ms => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

function ResumeStrip({ active, onOpen }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [])
  const total = active.entries.reduce((n, e) => n + e.sets.length, 0)
  return (
    <button className="resume" onClick={onOpen}>
      <span className="resume-dot" aria-hidden="true" />
      <span className="resume-m"><span className="resume-t">{active.name}</span>
        <span className="resume-s">{clock(now - active.start)} · {t('{0} of {1} sets', setsDoneActive(active), total)}</span></span>
      <span className="resume-go">{t('Resume')}</span>
    </button>
  )
}

export default function TabBar() {
  const nav = useNavigate()
  const loc = useLocation()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const isGuest = useStore(s => s.isGuest())
  if (!user && !isGuest) return null
  const cur = loc.pathname.split('/')[1] || 'home'
  if (HIDDEN.includes(cur)) return null
  if (cur === 'workout' && S.active) return null
  const sec = SECTION[cur] || 'today'
  // The admin also builds routines, for accounts without a trainer.
  const trainer = user?.role === 'trainer' || !!user?.admin
  const go = to => e => { e.preventDefault(); nav(to) }
  // The pill has no Settings tab: on a phone Settings is part of Today.
  const pillSec = sec === 'settings' || sec === 'admin' ? 'today' : sec
  const Tab = ({ k, to, label }) => (
    <a href={'#' + to} className={pillSec === k ? 'on' : ''} aria-current={pillSec === k ? 'page' : undefined}
      onClick={go(to)}>{label}</a>
  )
  const Side = ({ k, to, icon, label }) => (
    <a href={'#' + to} className={sec === k ? 'on' : ''} aria-current={sec === k ? 'page' : undefined}
      onClick={go(to)}><Icon name={icon} />{label}</a>
  )
  return <>
    <div id="tabbar">
      {S.active && cur !== 'home' && <ResumeStrip active={S.active} onOpen={() => nav('/workout')} />}
      <nav className={'pillnav' + (trainer ? ' four' : '')} aria-label={t('Main navigation')}>
        <Tab k="today" to="/home" label={t('Today')} />
        <Tab k="train" to="/plan" label={t('Workouts')} />
        <Tab k="progress" to="/stats" label={t('Progress')} />
        {trainer && <Tab k="clients" to="/trainer" label={t('Clients')} />}
      </nav>
    </div>
    <nav id="sidenav" aria-label={t('Main navigation')}>
      <div className="side-brand">{APP_NAME}</div>
      <Side k="today" to="/home" icon="house" label={t('Today')} />
      <Side k="train" to="/plan" icon="dumbbell" label={t('Workouts')} />
      <Side k="progress" to="/stats" icon="chartLine" label={t('Progress')} />
      {trainer && <Side k="clients" to="/trainer" icon="person" label={t('Clients')} />}
      {user?.admin && <Side k="admin" to="/admin" icon="shield" label={t('Admin')} />}
      <Side k="settings" to="/settings" icon="gear" label={t('Settings')} />
      {S.active && cur !== 'home' && <div className="side-resume"><ResumeStrip active={S.active} onOpen={() => nav('/workout')} /></div>}
    </nav>
  </>
}

