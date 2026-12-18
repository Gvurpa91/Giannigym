import { useEffect } from 'react'
import { HashRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { bindUI } from './components/ui.jsx'
import { ACCENTS } from './lib/format.js'
import { setLang, useLang } from './lib/i18n.js'
import { setNav } from './lib/nav.js'
import { useWakeLock } from './lib/wakelock.js'
import Icon from './components/Icon.jsx'
import TabBar from './components/TabBar.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import Modals from './components/Modals.jsx'
import Toast from './components/Toast.jsx'
import RestTimer from './components/RestTimer.jsx'
import Login from './views/Login.jsx'
import Home from './views/Home.jsx'
import Plan from './views/Plan.jsx'
import RoutineEdit from './views/RoutineEdit.jsx'
import Workout from './views/Workout.jsx'
import Stats from './views/Stats.jsx'
import History from './views/History.jsx'
import Library from './views/Library.jsx'
import Settings from './views/Settings.jsx'
import Admin from './views/Admin.jsx'
import Coach from './views/Coach.jsx'
import CoachIntake from './views/CoachIntake.jsx'
import CoachProposal from './views/CoachProposal.jsx'
import ProgramBuilder from './views/ProgramBuilder.jsx'
import Programs from './views/Programs.jsx'
import AccessExpired from './views/AccessExpired.jsx'
import Trainer, { toastPlanSync } from './views/Trainer.jsx'
import ClientEditor from './views/ClientEditor.jsx'

bindUI(useUI)   // lets the shared controls open sheets without importing the store at module scope

function applyPrefs(theme, accent) {
  const de = document.documentElement
  de.dataset.theme = theme === 'dark' ? 'dark' : 'light'
  de.dataset.accent = ACCENTS[accent] ? accent : 'signal'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = de.dataset.theme === 'dark' ? '#0f0f10' : '#f6f5f1'
}

function Shell() {
  const navigate = useNavigate()
  const loc = useLocation()
  const { S, user, ready } = useStore()
  const isGuest = useStore(s => s.isGuest())
  const langV = useLang()   // re-renders the whole shell when the language (pack) changes
  useEffect(() => { setNav(navigate) }, [navigate])
  useEffect(() => { applyPrefs(S.theme, S.accent) }, [S.theme, S.accent])
  // One-time switch to the v2 design for profiles saved under the old one (dark + volt).
  // Keyed on the version, so a state pulled from the server later is migrated too.
  const update = useStore(s => s.update)
  useEffect(() => { if (S.uiV !== 2) update(s => { s.uiV = 2; s.theme = 'light'; if (!ACCENTS[s.accent] || s.accent === 'volt') s.accent = 'signal' }) }, [S.uiV])
  useEffect(() => { setLang(S.lang || 'en') }, [S.lang])
  useEffect(() => { document.documentElement.lang = S.lang || 'en' }, [langV, S.lang])
  // every tab/route change starts at the top of the page
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  // bound to the workout, not to the route — checking Stats mid-session keeps the screen on
  useWakeLock(!!S.active && S.keepAwake !== false)

  const authed = user || isGuest
  // Paid time ran out: the app is replaced by a screen that can only export, re-check or sign out.
  const locked = !!user && !user.admin && !!user.access?.expired
  const coach = user?.role === 'trainer' || !!user?.admin
  // A trainer's client picks up the routines its trainer assigned (also after being unlocked).
  const syncTrainerPlan = useStore(s => s.syncTrainerPlan)
  const toast = useUI(s => s.toast)
  useEffect(() => {
    if (ready && user && !locked) syncTrainerPlan().then(r => toastPlanSync(r, toast))
  }, [ready, user?.id, locked, !!user?.access?.client])
  if (!ready && !authed) return (
    <div id="app">
      <div style={{ paddingTop: '44vh', display: 'flex', justifyContent: 'center', fontSize: 34, color: 'var(--label-3)' }}>
        <Icon name="dumbbell" />
      </div>
    </div>
  )

  return (
    <>
      {/* keyed on the route: a view that throws is contained, and switching tabs
          re-mounts the boundary, so the tab bar is always a way out */}
      <div id="app" className={'vfade' + (/^\/(trainer|admin)(\/|$)/.test(loc.pathname) ? ' wide' : '')} key={loc.pathname}>
        <ErrorBoundary>
          {!authed ? <Login /> : locked ? <AccessExpired /> : (
            <Routes>
              <Route path="/home" element={<Home />} />
              <Route path="/plan" element={<Plan />} />
              <Route path="/plan/r/:id" element={<RoutineEdit />} />
              <Route path="/builder" element={<ProgramBuilder />} />
              <Route path="/programs" element={<Programs />} />
              <Route path="/programs/:key" element={<Programs />} />
              <Route path="/workout" element={<Workout />} />
              <Route path="/stats" element={<Stats />} />
              <Route path="/history" element={<History />} />
              <Route path="/library" element={<Library />} />
              <Route path="/settings" element={<Settings />} />
              {/* The Coach screens gate themselves on the instance config; the routes exist
                  unconditionally so a deep link from a notification lands somewhere sane
                  rather than on the catch-all. */}
              <Route path="/coach" element={<Coach />} />
              <Route path="/coach/intake" element={<CoachIntake />} />
              <Route path="/coach/proposal" element={<CoachProposal />} />
              <Route path="/trainer" element={coach ? <Trainer /> : <Navigate to="/home" replace />} />
              <Route path="/trainer/:id" element={coach ? <Trainer /> : <Navigate to="/home" replace />} />
              <Route path="/trainer/:id/edit" element={coach ? <ClientEditor /> : <Navigate to="/home" replace />} />
              <Route path="/admin" element={user?.admin ? <Admin /> : <Navigate to="/home" replace />} />
              <Route path="*" element={<Navigate to="/home" replace />} />
            </Routes>
          )}
        </ErrorBoundary>
      </div>
      {!locked && <TabBar />}
      {!locked && <RestTimer />}
      <Modals />
      <Toast />
    </>
  )
}

export default function App() {
  const boot = useStore(s => s.boot)
  useEffect(() => { boot() }, [boot])
  return <HashRouter><Shell /></HashRouter>
}
