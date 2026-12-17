import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { toastPlanSync } from './Trainer.jsx'
import { DAYN, DAYS, uid, fmtDate, isoOf } from '../lib/format.js'
import { t, dateLocale } from '../lib/i18n.js'
import { dayAssignSheet, dayOverrideSheet, loadStarterPlan, planToolsSheet, workoutDetailSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Button, Segmented } from '../components/ui.jsx'
import { DEFAULT_GLYPH } from '../lib/glyphs.js'
import { coachAvailable } from '../lib/coach.js'
import { DEMO } from '../lib/demo.js'
import { MOBILE } from '../lib/mobile.js'
import { estimateMinutes } from '../lib/program-builder.js'
import { effectiveRoutineId, setsDone } from '../lib/history.js'
import { activePlanOf, planName, planDays, routinesOf, looseRoutines, trainerFixedRoutines, planForNewRoutine, createPlan, setActivePlan, planById, isTrainerPlan } from '../lib/plans.js'
import { planSettingsSheet } from './PlanSettings.jsx'

const ORDER = [1, 2, 3, 4, 5, 6, 0]   // Monday first
const letter = i => String.fromCharCode(65 + (i % 26))

// Allenamenti: the plan (week schedule + sessions), and what you have already done with it.
export default function Plan() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const config = useStore(s => s.config)
  const update = useStore(s => s.update)
  const coachOn = coachAvailable(config, user, { demo: DEMO, mobile: MOBILE })
  // A trainer's client: check for routines the trainer changed since the app opened.
  const syncTrainerPlan = useStore(s => s.syncTrainerPlan)
  const toast = useUI(s => s.toast)
  useEffect(() => { if (user?.access?.client) syncTrainerPlan().then(r => toastPlanSync(r, toast)) }, [])
  // Two menus: Programs (what fills the week) and Routines (every session you have). The last
  // one picked is remembered for this tab of the browser only.
  const [tab, setTabState] = useState(() => { try { return sessionStorage.getItem('workouts-tab') || 'programs' } catch { return 'programs' } })
  const setTab = v => { setTabState(v); try { sessionStorage.setItem('workouts-tab', v) } catch { /* private mode */ } }

  const addRoutine = () => {
    const r = { id: uid(), name: t('New routine'), emoji: DEFAULT_GLYPH, ex: [] }
    update(s => { r.plan = planForNewRoutine(s).id; s.routines.push(r) })
    nav('/plan/r/' + r.id)
  }
  const newPlan = () => {
    let id = null
    update(s => { id = createPlan(s, { name: t('New plan') }).id; if (!s.activePlan) setActivePlan(s, id) })
    planSettingsSheet(id)
  }

  const plan = activePlanOf(S)
  const mine = plan ? routinesOf(S, plan.id) : []
  const turn = mine.filter(r => !r.bonus)
  const trainer = trainerFixedRoutines(S)
  const ptActive = isTrainerPlan(plan)
  const loose = looseRoutines(S)
  const others = (S.plans || []).filter(p => p !== plan)
  const rotation = plan?.mode === 'rotation'
  // Letters: the active plan's routines in order (★ for bonus ones), anything else a dot.
  const mark = id => {
    const r = S.routines.find(x => x.id === id)
    if (!r) return '–'
    const i = turn.indexOf(r)
    return i >= 0 ? letter(i) : r.bonus && mine.includes(r) ? '★' : '•'
  }
  const daysOf = id => ORDER.filter(d => S.week[d] === id)
  const planDaysList = plan ? planDays(S, plan) : []
  const trainerDays = ORDER.filter(d => trainer.some(r => r.id === S.week[d]))
  const trainingDays = ORDER.filter(d => planDaysList.includes(d) || trainerDays.includes(d))
  // This week's dates, Monday first: in rotation the routine on a weekday changes week to week.
  const monday = new Date(); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  const weekIso = ORDER.map((d, i) => { const x = new Date(monday); x.setDate(monday.getDate() + i); return isoOf(x) })
  // The session in ink is the one coming up next: today's if there is one, else the next
  // scheduled day's.
  const nextId = (() => {
    const d = new Date()
    for (let i = 0; i < 7; i++) {
      const day = new Date(d); day.setDate(d.getDate() + i)
      const id = effectiveRoutineId(S, isoOf(day))
      if (id) return id
    }
    return null
  })()
  const recent = S.workouts.slice(-3).reverse()
  const card = (r, label) => <button key={r.id} className={'psess-c' + (r.id === nextId ? ' ink' : '')} onClick={() => nav('/plan/r/' + r.id)}>
    <span className="psess-k">{label}</span>
    <span className="psess-m"><span className="psess-t">{r.name}</span>
      <span className="psess-s">{t(r.ex.length === 1 ? '{0} exercise' : '{0} exercises', r.ex.length)}{r.ex.length ? ' · ' + t('{0} min', r.minutes || estimateMinutes(r)) : ''}</span></span>
  </button>
  const daysLabel = r => { const d = daysOf(r.id); return d.length ? ' · ' + d.map(x => t(DAYS[x])).join(' ') : '' }

  return <div className="narrow plan">
    <div className="hdr">
      <h1>{t('Workouts')}</h1>
      <div className="row" style={{ gap: 8 }}>
        {coachOn && <button className="iconbtn" onClick={() => nav('/coach')} aria-label={t('Coach')} title={t('Coach')}><Icon name="sparkles" /></button>}
        <button className="iconbtn" onClick={planToolsSheet} aria-label={t('Share your plan')} title={t('Share your plan')}><Icon name="upload" /></button>
      </div>
    </div>

    {S.routines.length || (S.plans || []).length ? <>
      <Segmented className="ws-tabs" value={tab} onChange={setTab}
        options={[{ value: 'programs', label: t('Plans') }, { value: 'routines', label: t('Routines') }]} />
      {tab === 'routines' ? <RoutinesTab S={S} plan={plan} trainer={trainer} loose={loose} card={card} addRoutine={addRoutine} /> : <>
      <div className="pcard">
        <div className="pcard-h">
          <div className="pcard-m">
            <span className="pcard-k">{plan ? (ptActive ? t('From {0}', mine[0]?.pt?.by || t('your trainer')) : t('Active plan')) + ' · ' + (rotation ? t('Rotation') : t('Fixed days')) : t('Your weekly routine')}</span>
            <span className="pcard-t">{plan ? planName(plan) : t(trainingDays.length === 1 ? '{0} day a week' : '{0} days a week', trainingDays.length)}</span>
            <span className="pcard-s">{trainingDays.length
              // the day names stay together: a narrow card wraps before them, not between them
              ? <>{t(trainingDays.length === 1 ? '{0} day a week' : '{0} days a week', trainingDays.length) + ' · '}<span style={{ whiteSpace: 'nowrap' }}>{trainingDays.map(d => t(DAYS[d])).join(' ')}</span></>
              : rotation ? t('Pick the days you train.') : t('Tap a day to schedule a session.')}</span>
          </div>
          {plan && <button className="pcard-b" onClick={() => planSettingsSheet(plan.id)}>{ptActive ? t('Details') : rotation && !planDaysList.length ? t('Pick days') : t('Edit plan')}</button>}
        </div>
        <div className="pweek" aria-label={t('Week schedule')}>
          {ORDER.map((d, i) => {
            const iso = weekIso[i]
            // Rotation: what each date of this week holds (a tap changes just that date).
            // Fixed days: what the weekday holds every week (a tap assigns it).
            const id = rotation ? effectiveRoutineId(S, iso) : (S.routines.some(r => r.id === S.week[d]) ? S.week[d] : null)
            const r = id ? S.routines.find(x => x.id === id) : null
            return <button key={d} className={r ? (id === nextId ? 'on next' : 'on') : ''}
              onClick={() => (rotation ? dayOverrideSheet(iso) : dayAssignSheet(d))}
              aria-label={t(DAYN[d]) + ': ' + (r ? r.name : t('Rest'))}>
              <span>{t(DAYS[d])}</span><b>{r ? mark(id) : '–'}</b>
            </button>
          })}
        </div>
      </div>

      <div className="psess">
        {mine.map(r => card(r, (r.bonus ? '★ ' + t('Bonus') : letter(turn.indexOf(r))) + (rotation ? '' : daysLabel(r))))}
        {!ptActive && <button className="psess-c add" onClick={addRoutine}><Icon name="plus" /><span className="psess-t">{t('New routine')}</span></button>}
      </div>

      {trainer.length > 0 && <>
        <h4 className="sec">{t('From {0}', trainer[0].pt?.by || t('your trainer'))}</h4>
        <div className="psess">{trainer.map(r => card(r, t('Trainer') + daysLabel(r)))}</div>
      </>}

      <h4 className="sec">{t('Your plans')}</h4>
      <div className="list">
        {others.map(p => <div key={p.id} className="item" onClick={() => planSettingsSheet(p.id)}>
          <span className="lrow-i"><Icon name="folder" /></span>
          <div className="grow"><div className="tt">{isTrainerPlan(p) ? t('From {0}', routinesOf(S, p.id)[0]?.pt?.by || t('your trainer')) + ' · ' : ''}{planName(p)}</div>
            <div className="ss">{t(routinesOf(S, p.id).length === 1 ? '{0} routine' : '{0} routines', routinesOf(S, p.id).length)} · {p.mode === 'rotation' ? t('Rotation') : t('Fixed days')}</div></div>
          <Button size="sm" variant="tinted" style={{ flex: 'none' }} onClick={e => { e.stopPropagation(); update(s => setActivePlan(s, p.id)) }}>{t('Activate')}</Button>
        </div>)}
        <div className="item" onClick={newPlan}><span className="lrow-i"><Icon name="plus" /></span><div className="grow"><div className="tt">{t('New empty plan')}</div></div></div>
        <div className="item" onClick={() => nav('/builder')}><span className="lrow-i"><Icon name="clipboard" /></span><div className="grow"><div className="tt">{t('Build my program')}</div></div></div>
      </div>
      </>}
    </> : <div className="pcard">
      <div className="pcard-m">
        <span className="pcard-t">{t('No routines yet.')}</span>
        <span className="pcard-s">{t('Answer a few questions and get a plan that fits your week, or load the starter plan.')}</span>
      </div>
      <div style={{ height: 14 }} />
      <Button variant="primary" icon="clipboard" onClick={() => nav('/builder')}>{t('Build my program')}</Button>
      <div style={{ height: 8 }} />
      <Button variant="tinted" icon="list" onClick={() => nav('/programs')}>{t('Choose a ready-made program')}</Button>
      <div style={{ height: 8 }} />
      <Button variant="tinted" icon="sparkles" onClick={loadStarterPlan}>{t('Load starter plan (Push / Pull / Legs)')}</Button>
      <div style={{ height: 8 }} />
      <Button variant="tinted" onClick={addRoutine}>{t('Build my own plan')}</Button>
    </div>}

    {tab !== 'routines' && <button className="row-card" onClick={() => nav('/programs')}>
      <span className="row-card-m"><span className="row-card-t">{t('Ready-made programs')}</span>
        <span className="row-card-s">{t('Weekly plans for strength, muscle, fat loss and more')}</span></span>
      <Icon name="chevronRight" className="chev" />
    </button>}

    <button className="row-card" onClick={() => nav('/library')}>
      <span className="row-card-m"><span className="row-card-t">{t('Exercise library')}</span>
        <span className="row-card-s">{t('Every exercise, with how-to and your notes')}</span></span>
      <Icon name="chevronRight" className="chev" />
    </button>

    <section className="plist">
      <div className="plist-h"><h2>{t('History')}</h2>{S.workouts.length > 0 && <button onClick={() => nav('/history')}>{t('See all')}</button>}</div>
      {recent.length ? recent.map(w => {
        const d = new Date(w.d + 'T12:00:00')
        const mins = w.end && w.start ? Math.round((w.end - w.start) / 60000) : null
        return <button key={w.id} className="plist-r" onClick={() => workoutDetailSheet(w)}>
          <span className="plist-d">{d.toLocaleDateString(dateLocale(), { weekday: 'short' })}<br />{fmtDate(w.d)}</span>
          <span className="plist-m"><span className="plist-t">{w.name || t('Workout')}</span>
            <span className="plist-s">{mins ? t('{0} min', mins) + ' · ' : ''}{t('{0} sets', setsDone(w))}</span></span>
          {w.prs?.length > 0 && <span className="tag acc">{t('Record')}</span>}
        </button>
      }) : <div className="muted small" style={{ padding: '4px 2px' }}>{t('No workouts yet.')}</div>}
    </section>
  </div>
}

// Every routine you have, grouped by the program it belongs to: the active one first, then your
// other programs, your trainer's, and any that belong to none.
function RoutinesTab({ S, plan, trainer, loose, card, addRoutine }) {
  const groups = []
  const titleOf = p => isTrainerPlan(p) ? t('From {0}', routinesOf(S, p.id)[0]?.pt?.by || t('your trainer')) + (p.name ? ' · ' + p.name : '') : planName(p)
  if (plan) groups.push({ key: plan.id, title: titleOf(plan), sub: t('Active plan'), list: routinesOf(S, plan.id) })
  for (const p of S.plans || []) if (p !== plan) groups.push({ key: p.id, title: titleOf(p), list: routinesOf(S, p.id) })
  if (trainer.length) groups.push({ key: 'pt', title: t('From {0}', trainer[0].pt?.by || t('your trainer')), list: trainer })
  if (loose.length) groups.push({ key: 'loose', title: t('Other routines'), list: loose })
  // Within a program, the same letters as its rotation (A, B…, ★ for bonus ones).
  const label = (r, list) => r.bonus ? '★ ' + t('Bonus') : planById(S, r.plan) ? letter(list.filter(x => !x.bonus).indexOf(r)) : r.pt ? t('Trainer') : '•'
  return <>
    <button className="psess-c add" style={{ width: '100%', marginBottom: 6 }} onClick={addRoutine}><Icon name="plus" /><span className="psess-t">{t('New routine')}</span></button>
    {groups.filter(g => g.list.length).map(g => <div key={g.key}>
      <h4 className="sec">{g.title}{g.sub ? <span className="dim" style={{ fontWeight: 500 }}> · {g.sub}</span> : null}</h4>
      <div className="psess">{g.list.map(r => card(r, label(r, g.list)))}</div>
    </div>)}
    <div style={{ height: 14 }} />
  </>
}
