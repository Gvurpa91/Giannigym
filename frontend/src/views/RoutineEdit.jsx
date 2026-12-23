import { useNavigate, useParams } from 'react-router-dom'
import { useEffect } from 'react'
import { useStore } from '../store/useStore.js'
import { exOr } from '../lib/exercises.js'
import { altsOf } from '../lib/alternatives.js'
import { uid } from '../lib/format.js'
import { t, localName } from '../lib/i18n.js'
import { supersetUnits, cleanupSg, exLine } from '../lib/history.js'
import { Thumb } from '../components/Media.jsx'
import { glyphPicker, exercisePicker, exConfigSheet, confirmSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { glyphOf } from '../lib/glyphs.js'
import { Button, SelectRow, Row, Switch } from '../components/ui.jsx'
import { planById, planName, moveRoutine, ownPlans } from '../lib/plans.js'
import { POLICIES_FOR, POLICY_NAME, POLICY_DESC } from '../lib/progression.js'
import BodyMap from '../components/BodyMap.jsx'
import { loadOfRoutine, rankOf, MUSCLE_NAME } from '../lib/muscles.js'
import LocalName from '../components/LocalName.jsx'
import SwipeRow from '../components/SwipeRow.jsx'
import { useUI } from '../store/useUI.js'
import { removeFromRoutine } from '../lib/remove-exercise.js'

export default function RoutineEdit() {
  const nav = useNavigate()
  const { id } = useParams()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const r = S.routines.find(x => x.id === id)
  useEffect(() => { if (!r) nav('/plan') }, [!!r])
  if (!r) return null
  // Assigned by a personal trainer (lib/trainer-plan.js): the exercises and their order are the
  // trainer's, so they cannot be added, removed, moved or renamed here. Weights, sets and
  // alternatives can be adjusted until the trainer's next update replaces them.
  const locked = !!r.pt

  const edit = fn => update(s => { fn(s.routines.find(x => x.id === id).ex) })
  const move = (i, dir) => edit(ex => { const j = i + dir; if (j < 0 || j >= ex.length) return;[ex[i], ex[j]] = [ex[j], ex[i]]; cleanupSg(ex) })
  const toggleLink = i => edit(ex => {
    if (i < 1) return
    const cur = ex[i], prev = ex[i - 1]
    if (cur.sg && prev.sg && cur.sg === prev.sg) delete cur.sg
    else { const gid = prev.sg || ('sg' + uid()); prev.sg = gid; cur.sg = gid }
    cleanupSg(ex)
  })

  // Swipe left (or the row's settings): gone at once, with Undo on the toast.
  const removeAt = i => {
    const e = r.ex[i]
    if (!e) return
    const name = localName(e.id) || exOr(e.id).n
    let snap = null
    edit(x => { snap = removeFromRoutine(x, i) })
    useUI.getState().toast(t('{0} deleted from the routine.', name.charAt(0).toUpperCase() + name.slice(1)),
      { label: t('Undo'), run: () => update(s => { const rr = s.routines.find(x => x.id === id); if (rr && snap) rr.ex = snap }) })
  }

  const units = supersetUnits(r.ex)
  const unitFirst = new Set(units.filter(u => u.length > 1).map(u => u[0]))
  const inSS = new Set(units.filter(u => u.length > 1).flat())

  return <div className="narrow">
    <div className="hdr">
      <button className="iconbtn" onClick={() => nav('/plan')} aria-label={t('Plan')}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, margin: '0 12px' }}>
        <input className="input" defaultValue={r.name} readOnly={locked} style={{ fontWeight: 600, fontSize: 20, letterSpacing: '-.021em' }}
          onChange={e => update(s => { s.routines.find(x => x.id === id).name = e.target.value.trim() || t('Routine') })} />
      </div>
      <button className="iconbtn" aria-label={t('Pick an icon')} disabled={locked} onClick={() => glyphPicker(r.emoji, g => update(s => { s.routines.find(x => x.id === id).emoji = g }))}><Icon name={glyphOf(r.emoji)} /></button>
    </div>

    {locked && <div className="card" style={{ padding: 14, marginBottom: 14, borderColor: 'var(--acc)' }}>
      <div className="small" style={{ fontWeight: 600, marginBottom: 4 }}>{t('Routine from {0}', r.pt.by || t('your trainer'))}</div>
      <div className="small dim" style={{ lineHeight: 1.45 }}>{t('You can adjust weights, sets and alternatives. The exercises are chosen by your trainer, and their next update replaces your changes.')}</div>
    </div>}

    <div className="sect-b" style={{ marginBottom: 16 }}>
      <SelectRow icon="chartLine" title={t('Progression')} sheetTitle={t('Progression')}
        value={r.prog || 'linear'} onChange={v => update(s => { s.routines.find(x => x.id === id).prog = v })}
        options={POLICIES_FOR.reps.map(p => ({ value: p, label: t(POLICY_NAME[p]), subtitle: t(POLICY_DESC[p]) }))} />
      {!locked && ownPlans(S).length > 0 && <SelectRow icon="folder" title={t('Plan')} sheetTitle={t('Move to plan')}
        value={planById(S, r.plan) ? r.plan : ''} onChange={v => update(s => moveRoutine(s, id, v || null))}
        options={[...ownPlans(S).map(p => ({ value: p.id, label: planName(p) })), { value: '', label: t('No plan') }]} />}
      {!locked && planById(S, r.plan) && <Row icon="star" title={t('Bonus routine')}
        subtitle={t('Outside the rotation: offered on days off, when you feel like an extra session.')}>
        <Switch label={t('Bonus routine')} checked={!!r.bonus} onChange={v => update(s => { const x = s.routines.find(y => y.id === id); if (v) x.bonus = true; else delete x.bonus })} />
      </Row>}
    </div>
    <div className="small dim" style={{ margin: '-10px 2px 16px' }}>
      {t('Applies to every exercise in this routine that does not set its own rule.')}
    </div>

    {!locked && r.ex.length > 0 && <div className="small dim row" style={{ margin: '0 2px 8px', gap: 5 }}><Icon name="chevronLeft" style={{ fontSize: 13 }} />{t('Swipe an exercise to the left to delete it.')}</div>}
    {r.ex.length ? <div className="list">{r.ex.map((e, i) => {
      // An unresolvable id is shown rather than skipped — hiding it left an entry you
      // could neither see nor delete, but that still turned up in the workout.
      const ex = exOr(e.id)
      const linkedPrev = i > 0 && e.sg && r.ex[i - 1].sg === e.sg
      return <div key={i}>
        {unitFirst.has(i) && <div className="ss-label"><Icon name="link" />{t('Superset')}</div>}
        <SwipeRow disabled={locked} onDelete={() => removeAt(i)}>
        <div className={'item' + (inSS.has(i) ? ' in-ss' : '')} onClick={() => {
          exConfigSheet(ex, e, cfg => edit(x => { x[i] = { id: x[i].id, sg: x[i].sg, ...cfg } }), locked ? null : () => removeAt(i), r, true)
        }}>
          <Thumb ex={ex} />
          <div className="grow"><div className="tt capitalize">{ex.n}</div><LocalName id={e.id} /><div className="ss">{exLine(e, S.unit)}</div>
            {altsOf(e).length > 0 && <div className="ss alt-line"><Icon name="shuffle" /><span className="capitalize">{altsOf(e).map(a => exOr(a).n).join(' · ')}</span></div>}</div>
          {!locked && <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 'none', alignItems: 'center' }}>
            {i > 0 && <button className={'iconbtn' + (linkedPrev ? ' on-ss' : '')} title={t('Superset with exercise above')} style={{ width: 32, height: 28, borderRadius: 8, fontSize: 15 }} onClick={ev => { ev.stopPropagation(); toggleLink(i) }}><Icon name="link" /></button>}
            <div style={{ display: 'flex', gap: 4 }}>
              <button className="iconbtn" aria-label={t('Move up')} style={{ width: 34, height: 34, borderRadius: 10, fontSize: 14 }} onClick={ev => { ev.stopPropagation(); move(i, -1) }}><Icon name="chevronUp" /></button>
              <button className="iconbtn" aria-label={t('Move down')} style={{ width: 34, height: 34, borderRadius: 10, fontSize: 14 }} onClick={ev => { ev.stopPropagation(); move(i, 1) }}><Icon name="chevronDown" /></button>
            </div>
          </div>}
        </div>
        </SwipeRow>
      </div>
    })}</div> : <div className="empty"><div className="ico"><Icon name="dumbbell" /></div>{t('No exercises yet — add your first one.')}</div>}

    {/* Coverage of the routine as planned, so a gap shows up while you're building it
        rather than after a month of training around it. */}
    {r.ex.length > 0 && (() => {
      const load = loadOfRoutine(r)
      const { worked } = rankOf(load)
      return <div className="card" style={{ marginTop: 12 }}>
        <h2>{t('What this session hits')}</h2>
        <BodyMap load={load} body={S.body} />
        <div className="mchips">
          {worked.slice(0, 6).map(m => <span key={m} className="mchip">{t(MUSCLE_NAME[m])}</span>)}
        </div>
      </div>
    })()}

    {!locked && <>
    <div className="small dim row" style={{ margin: '10px 2px', gap: 5 }}><Icon name="link" style={{ fontSize: 13 }} />{t('Tap the link button on an exercise to superset it with the one above — you’ll do them back-to-back.')}</div>
    <Button variant="primary" onClick={() => exercisePicker(ex => exConfigSheet(ex, null, cfg => edit(x => { x.push({ id: ex.id, ...cfg }) }), null, r, true))} icon="plus">{t('Add exercise')}</Button>
    <div style={{ height: 10 }} />
    <Button variant="danger" onClick={() => confirmSheet({
      title: t('Delete routine?'), message: t('“{0}” and its exercises will be removed.', r.name), confirmText: t('Delete'), danger: true,
      onConfirm: () => {
        update(s => {
          s.routines = s.routines.filter(x => x.id !== id)
          Object.keys(s.week).forEach(k => { if (s.week[k] === id) delete s.week[k] })
          Object.keys(s.dayPlan).forEach(k => { if (s.dayPlan[k] === id) delete s.dayPlan[k] })
        })
        nav('/plan')
      }
    })}>{t('Delete routine')}</Button>
    </>}
  </div>
}
