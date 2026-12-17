import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { DAYS, DAYN } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'
import { Button, Segmented, TextField } from '../components/ui.jsx'
import { confirmSheet } from '../sheets.jsx'
import { glyphOf } from '../lib/glyphs.js'
import {
  planById, planName, routinesOf, planDays, setActivePlan, setPlanMode, setPlanDays, renamePlan, removePlan, isTrainerPlan
} from '../lib/plans.js'

const ORDER = [1, 2, 3, 4, 5, 6, 0]
const letter = i => String.fromCharCode(65 + (i % 26))

// One plan: its name, whether it is the active one, how it fills the week, its routines' order.
function PlanSettings({ id, close }) {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const p = planById(S, id)
  if (!p) return null
  const active = S.activePlan === p.id
  const list = routinesOf(S, p.id)
  const turn = list.filter(r => !r.bonus)
  const days = planDays(S, p)
  if (isTrainerPlan(p)) return <TrainerPlanInfo p={p} list={list} days={days} active={active} close={close} />

  const toggleDay = d => update(s => setPlanDays(s, p.id, days.includes(d) ? days.filter(x => x !== d) : [...days, d]))
  // Swap two of the plan's routines in the global list: the plan's order is the rotation's.
  const move = (i, dir) => update(s => {
    const mine = routinesOf(s, p.id)
    const a = mine[i], b = mine[i + dir]
    if (!a || !b) return
    const ia = s.routines.indexOf(a), ib = s.routines.indexOf(b)
    s.routines[ia] = b; s.routines[ib] = a
  })

  return <>
    <h3>{t('Plan settings')}</h3>
    <TextField defaultValue={p.name} placeholder={t('My plan')} maxLength={40} aria-label={t('Plan name')}
      onBlur={e => e.target.value !== p.name && update(s => renamePlan(s, p.id, e.target.value))} />
    <div style={{ height: 12 }} />
    {active
      ? <div className="small dim row" style={{ gap: 6 }}><Icon name="check" className="accent" />{t('This is your active plan.')}</div>
      : <Button variant="primary" icon="play" onClick={() => { update(s => setActivePlan(s, p.id)); close() }}>{t('Make it my active plan')}</Button>}

    <h4 className="sec">{t('How it fills your week')}</h4>
    <Segmented value={p.mode} onChange={v => update(s => setPlanMode(s, p.id, v))}
      options={[{ value: 'rotation', label: t('Rotation') }, { value: 'fixed', label: t('Fixed days') }]} />
    <div className="small dim" style={{ margin: '8px 2px 12px', lineHeight: 1.45 }}>
      {p.mode === 'rotation'
        ? t('Pick the days you train. The routines take turns in order and carry on from the last one you did — a missed day moves to the next session, nothing is skipped.')
        : t('Each routine on its own weekdays. Set them by tapping the days on the Workouts screen.')}
    </div>
    {p.mode === 'rotation' && <div className="chips days7" role="group" aria-label={t('Training days')}>
      {ORDER.map(d => <button key={d} className={'chip' + (days.includes(d) ? ' on' : '')} aria-pressed={days.includes(d)}
        aria-label={t(DAYN[d])} onClick={() => toggleDay(d)}>{t(DAYS[d])}</button>)}
    </div>}

    <h4 className="sec">{p.mode === 'rotation' ? t('Routines, in rotation order') : t('Routines')}</h4>
    {list.length ? <div className="list">{list.map((r, i) => {
      const n = turn.indexOf(r)
      return <div key={r.id} className="item">
        <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
        <button className="grow" style={{ textAlign: 'left' }} onClick={() => { close(); nav('/plan/r/' + r.id) }}>
          <div className="tt">{r.bonus ? '★ ' : n >= 0 ? letter(n) + ' · ' : ''}{r.name}</div>
          <div className="ss">{r.bonus ? t('Bonus — outside the rotation') : t(r.ex.length === 1 ? '{0} exercise' : '{0} exercises', r.ex.length)}</div>
        </button>
        <button className="iconbtn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t('Move up')}><Icon name="chevronUp" /></button>
        <button className="iconbtn" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label={t('Move down')}><Icon name="chevronDown" /></button>
      </div>
    })}</div> : <div className="small dim">{t('No routines in this plan yet.')}</div>}

    <div style={{ height: 18 }} />
    <Button variant="danger" onClick={() => confirmSheet({
      title: t('Delete plan?'),
      message: t('“{0}” and its routines will be removed. Workouts you already did stay in your history.', planName(p)),
      confirmText: t('Delete'), danger: true,
      onConfirm: () => { update(s => removePlan(s, p.id)); close() }
    })}>{t('Delete plan')}</Button>
  </>
}

// The trainer's rotating plan, as the client sees it: what it holds and on which days. Only the
// trainer changes it; the client can make it the active plan or not.
function TrainerPlanInfo({ p, list, days, active, close }) {
  const nav = useNavigate()
  const update = useStore(s => s.update)
  const turn = list.filter(r => !r.bonus)
  const by = list[0]?.pt?.by || t('your trainer')
  return <>
    <h3>{p.name || t('From {0}', by)}</h3>
    <div className="small dim" style={{ lineHeight: 1.45, marginBottom: 12 }}>{t('Plan from {0}. Only your trainer changes its routines and days; you can adjust weights, sets and alternatives.', by)}</div>
    {active
      ? <div className="small dim row" style={{ gap: 6 }}><Icon name="check" className="accent" />{t('This is your active plan.')}</div>
      : <Button variant="primary" icon="play" onClick={() => { update(s => setActivePlan(s, p.id)); close() }}>{t('Make it my active plan')}</Button>}
    <h4 className="sec">{t('Training days')}</h4>
    <div className="small">{days.length ? days.map(d => t(DAYN[d])).join(', ') : '—'}</div>
    <h4 className="sec">{t('Routines, in rotation order')}</h4>
    <div className="list">{list.map(r => {
      const n = turn.indexOf(r)
      return <div key={r.id} className="item" onClick={() => { close(); nav('/plan/r/' + r.id) }}>
        <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
        <div className="grow"><div className="tt">{r.bonus ? '★ ' : n >= 0 ? letter(n) + ' · ' : ''}{r.name}</div>
          <div className="ss">{r.bonus ? t('Bonus — outside the rotation') : t(r.ex.length === 1 ? '{0} exercise' : '{0} exercises', r.ex.length)}</div></div>
        <Icon name="chevronRight" className="chev" />
      </div>
    })}</div>
  </>
}

export const planSettingsSheet = id => useUI.getState().openSheet(close => <PlanSettings id={id} close={close} />)
