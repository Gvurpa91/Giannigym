import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { DAYN, exCount } from '../lib/format.js'
import { exOr } from '../lib/exercises.js'
import { exLine, fmtSec } from '../lib/history.js'
import { parsePlan, mergePlan } from '../lib/plan-share.js'
import { estimateMinutes } from '../lib/program-builder.js'
import { PROGRAMS, programByKey, daysOf, programToPlanFile } from '../lib/programs.js'
import { glyphOf } from '../lib/glyphs.js'
import { exerciseDetailSheet, confirmSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Thumb } from '../components/Media.jsx'
import { Button, Switch } from '../components/ui.jsx'
import LocalName from '../components/LocalName.jsx'
import { suggestedRest } from '../lib/rest.js'

/* Ready-made programs: a list filtered by goal, and one program in full before it is added.
   Adding one is the ordinary plan-import path, the same as the program builder. */

// Goal labels shared with the intake wizard, so the same goal reads the same everywhere.
const GOAL_LABEL = { strength: 'Get stronger', muscle: 'Build muscle', fatloss: 'Lose fat', general: 'General fitness', endurance: 'Endurance' }
// The builder's experience levels, named for a program rather than as an answer about yourself.
const LEVEL_LABEL = { new: 'Beginner', returning: 'Intermediate', regular: 'Advanced' }
const WEEK = [1, 2, 3, 4, 5, 6, 0]

const avgMinutes = p => Math.round(p.routines.reduce((n, r) => n + estimateMinutes(r), 0) / p.routines.length)

export default function Programs() {
  const { key } = useParams()
  const program = key ? programByKey(key) : null
  return program ? <ProgramDetail p={program} /> : <ProgramList />
}

function ProgramList() {
  const nav = useNavigate()
  const [goal, setGoal] = useState(null)
  const shown = goal ? PROGRAMS.filter(p => p.goal === goal) : PROGRAMS
  const goals = Object.keys(GOAL_LABEL).filter(g => PROGRAMS.some(p => p.goal === g))

  return <div className="narrow">
    <div className="hdr back">
      <button className="iconbtn" onClick={() => nav(-1)} aria-label={t('Back')}><Icon name="chevronLeft" /></button>
      <div><h1>{t('Ready-made programs')}</h1>
        <div className="sub">{t('Weekly plans based on published training research. Pick one for your goal, look it over, add it to your plan.')}</div></div>
    </div>

    <div className="chips" style={{ margin: '4px 0 14px' }}>
      <button className={'chip' + (goal ? '' : ' on')} onClick={() => setGoal(null)}>{t('All')}</button>
      {goals.map(g => <button key={g} className={'chip' + (goal === g ? ' on' : '')} onClick={() => setGoal(g)}>{t(GOAL_LABEL[g])}</button>)}
    </div>

    {shown.map(p => <button key={p.key} className="card prog-card" onClick={() => nav('/programs/' + p.key)}>
      <div className="row between" style={{ gap: 10, alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div className="big" style={{ fontSize: 19 }}>{t(p.name)}</div>
          <div className="small muted" style={{ marginTop: 4, lineHeight: 1.45 }}>{t(p.summary)}</div>
        </div>
        <Icon name="chevronRight" className="chev" />
      </div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
        <span className="tag acc">{t(GOAL_LABEL[p.goal])}</span>
        <span className="tag">{t(daysOf(p) === 1 ? '{0} day a week' : '{0} days a week', daysOf(p))}</span>
        <span className="tag">{t('about {0} min', avgMinutes(p))}</span>
        <span className="tag">{t(LEVEL_LABEL[p.level])}</span>
      </div>
    </button>)}
    <div style={{ height: 30 }} />
  </div>
}

function ProgramDetail({ p }) {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const [schedule, setSchedule] = useState(true)
  const byKey = Object.fromEntries(p.routines.map(r => [r.key, r]))

  const apply = () => {
    const parsed = parsePlan(programToPlanFile(p))
    const go = () => {
      update(s => mergePlan(s, parsed, { schedule, plan: { name: t(p.name), emoji: p.routines[0]?.emoji || '' } }))
      toast(t(schedule ? 'New plan added and active' : 'New plan added'))
      nav('/plan')
    }
    if (S.routines.length > 0 && schedule) confirmSheet({
      title: t('Make this your active plan?'),
      message: t('Your current plan and its routines are kept — you can switch back to it from Workouts.'),
      confirmText: t('Use this plan'), onConfirm: go
    })
    else go()
  }

  return <div className="narrow">
    <div className="hdr back">
      <button className="iconbtn" onClick={() => nav('/programs')} aria-label={t('Back')}><Icon name="chevronLeft" /></button>
      <div><h1>{t(p.name)}</h1>
        <div className="sub">{t(GOAL_LABEL[p.goal])} · {t(daysOf(p) === 1 ? '{0} day a week' : '{0} days a week', daysOf(p))} · {t(LEVEL_LABEL[p.level])}</div></div>
    </div>

    <div className="card">
      <div className="muted small" style={{ lineHeight: 1.5 }}>{t(p.summary)}</div>
      <h4 className="sec" style={{ marginTop: 12 }}>{t('Why it works')}</h4>
      <div className="small" style={{ lineHeight: 1.5 }}>{t(p.evidence)}</div>
      <h4 className="sec" style={{ marginTop: 12 }}>{t('Sources')}</h4>
      <ul className="prog-refs">{p.refs.map(r => <li key={r} className="dim small">{r}</li>)}</ul>
      <div className="dim small" style={{ marginTop: 8, lineHeight: 1.5 }}>{t('This is a training suggestion, not medical advice. Results depend on consistency, sleep and nutrition — nothing here is guaranteed.')}</div>
    </div>

    <h4 className="sec">{t('Week schedule')}</h4>
    <div className="list" style={{ display: 'flex', flexDirection: 'column' }}>
      {WEEK.map(d => {
        const r = byKey[p.week[d]]
        return <div key={d} className="item">
          <div className="grow"><div className="tt">{t(DAYN[d])}</div></div>
          {r ? <span className="tag acc"><Icon name={glyphOf(r.emoji)} />{t(r.name)}</span> : <span className="tag">{t('Rest')}</span>}
        </div>
      })}
    </div>

    {p.routines.map(r => <div key={r.key} className="card" style={{ marginTop: 14 }}>
      <div className="row" style={{ gap: 10, marginBottom: 4 }}>
        <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
        <div><div className="big" style={{ fontSize: 20 }}>{t(r.name)}</div><div className="small muted">{exCount(r.ex.length)} · {t('about {0} min', estimateMinutes(r))}</div></div>
      </div>
      <div className="list" style={{ marginTop: 10 }}>
        {r.ex.map((e, i) => {
          const ex = exOr(e.id)
          const linkedPrev = i > 0 && e.sg && r.ex[i - 1].sg === e.sg
          // The rest it will get once added (lib/rest.js), so the list matches the routine.
          const rest = e.rest || suggestedRest(e)
          const range = e.prog === 'double' ? `${e.sets} × ${e.repsMin}–${e.reps}` + (rest ? ' · ' + t('{0} rest', fmtSec(rest)) : '') : exLine({ ...e, ...(rest ? { rest } : {}) }, S.unit)
          return <div key={e.id + i}>
            {e.sg && !linkedPrev && <div className="ss-label"><Icon name="link" />{t('Superset')}</div>}
            <div className={'item' + (e.sg ? ' in-ss' : '')} style={{ alignItems: 'flex-start' }} onClick={() => exerciseDetailSheet(ex)}>
              <Thumb ex={ex} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="tt capitalize">{ex.n}</div>
                <LocalName id={ex.id} />
                <div className="ss">{range} · <span className="capitalize">{t(ex.tg || ex.bp)}</span></div>
                {e.alt?.length > 0 && <div className="ss alt-line"><Icon name="shuffle" /><span className="capitalize">{e.alt.map(a => exOr(a).n).join(' · ')}</span></div>}
              </div>
            </div>
          </div>
        })}
      </div>
    </div>)}

    <div className="row between" style={{ padding: '12px 2px', borderTop: '1px solid var(--sep)', borderBottom: '1px solid var(--sep)', margin: '16px 0', gap: 12 }}>
      <div><div className="tt" style={{ fontSize: 15 }}>{t('Make it my active plan')}</div><div className="small dim">{t('Your current plan is kept and you can switch back.')}</div></div>
      <Switch label={t('Make it my active plan')} checked={schedule} onChange={setSchedule} />
    </div>
    <div className="dim small" style={{ marginBottom: 12, lineHeight: 1.4 }}>{t('Routines are added next to the ones you already have; you can fine-tune sets, reps and progression in the Plan tab afterwards.')}</div>
    <Button variant="primary" icon="check" onClick={apply}>{t('Use this plan')}</Button>
    <div style={{ height: 30 }} />
  </div>
}
