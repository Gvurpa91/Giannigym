import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { t, localName } from '../lib/i18n.js'
import SwipeRow from '../components/SwipeRow.jsx'
import { removeFromRoutine } from '../lib/remove-exercise.js'
import { uid, DAYS, DAYN } from '../lib/format.js'
import { exOr, allExercises, exMatches, equipmentOf } from '../lib/exercises.js'
import { altsOf } from '../lib/alternatives.js'
import { exLine, cleanupSg, defaultConfig } from '../lib/history.js'
import { suggestedRest } from '../lib/rest.js'
import { useSortable, moveItem } from '../lib/useSortable.js'
import ExerciseFilters from '../components/ExerciseFilters.jsx'
import { glyphOf, DEFAULT_GLYPH } from '../lib/glyphs.js'
import { useWide } from '../lib/useWide.js'
import { ownPlans, planName } from '../lib/plans.js'
import { PROGRAMS, programToPlanFile } from '../lib/programs.js'
import {
  emptyDraft, draftFromBundle, bundleFromDraft, bundleOfPlan, withFreshIds, draftChanges
} from '../lib/trainer-plan.js'
import { PreviewThumb, exercisePicker, exConfigSheet, glyphPicker, confirmSheet } from '../sheets.jsx'
import { Thumb } from '../components/Media.jsx'
import LocalName from '../components/LocalName.jsx'
import Icon from '../components/Icon.jsx'
import { Button, Segmented, Switch, Row, SelectRow, TextField, SearchField } from '../components/ui.jsx'

// A trainer builds one client's program here: how it fills the week (rotation or fixed days),
// its routines, bonus ones, every exercise with sets, load, rest and alternatives. Nothing
// reaches the client until "Send": in between the work is a draft, saved on the server a moment
// after each change, so it is there on any device. It can start from a template, from one of
// the trainer's own plans or from a ready-made program, and be saved as a template.

const ORDER = [1, 2, 3, 4, 5, 6, 0]
const letter = i => String.fromCharCode(65 + (i % 26))
const SAVE_DELAY = 800

// Why the program cannot be sent (or kept as a template) yet, or null.
function problemOf(d, clientName) {
  if (!d.routines.length) return t('Add at least one routine.')
  if (d.routines.every(r => r.bonus)) return t('At least one routine must not be a bonus.')
  const empty = d.routines.find(r => !r.ex.length)
  if (empty) return t('“{0}” has no exercises yet.', empty.name || t('Routine'))
  if (d.mode === 'rotation' && !d.days.length) return t('Pick the days {0} trains on.', clientName)
  if (d.mode === 'fixed' && !Object.keys(d.week).length) return t('Put at least one routine on a weekday.')
  return null
}

export default function ClientEditor() {
  const { id } = useParams()
  const nav = useNavigate()
  const wide = useWide()
  const S = useStore(s => s.S)
  const toast = useUI(s => s.toast)
  const openSheet = useUI(s => s.openSheet)
  const [client, setClient] = useState(null)
  const [draft, setDraft] = useState(null)
  const [sent, setSent] = useState(null)
  const [sel, setSel] = useState(null)
  const [saving, setSaving] = useState(false)
  const [sending, setSending] = useState(false)
  const timer = useRef(null)
  const pending = useRef(null)
  // Three columns (program, routine, library) need a wide window; below it the library is the
  // "Add exercise" sheet, as on a phone.
  const withLibrary = useWide('(min-width: 1240px)')
  const routineSort = useSortable(draft?.routines.length || 0, (from, to) => edit(d => { moveItem(d.routines, from, to) }))
  const exSort = useSortable(draft?.routines.find(r => r.id === sel)?.ex.length || 0, (from, to) => editEx(ex => { moveItem(ex, from, to) }))

  useEffect(() => {
    let live = true
    Promise.all([api('/api/trainer'), api('/api/trainer/client/draft?id=' + encodeURIComponent(id))])
      .then(([list, d]) => {
        if (!live) return
        const c = list.clients.find(x => x.id === id)
        if (!c) { nav('/trainer', { replace: true }); return }
        setClient(c)
        setSent(d.sent ? d.sent.bundle : null)
        const start = d.draft ? draftFromBundle(d.draft.bundle) : d.sent ? draftFromBundle(d.sent.bundle) : emptyDraft()
        setDraft(start)
        setSel(start.routines[0]?.id || null)
      })
      .catch(e => { toast(e.message); nav('/trainer/' + id, { replace: true }) })
    return () => { live = false }
  }, [id])

  const bundle = useMemo(() => draft ? bundleFromDraft(draft, S.customEx || []) : null, [draft, S.customEx])
  const changes = useMemo(() => bundle ? draftChanges(bundle, sent) : null, [bundle, sent])

  // Save the draft on the server a moment after the last change. A draft that matches what the
  // client already has is no draft at all: it is cleared instead.
  const flush = async () => {
    const job = pending.current
    if (!job) return
    pending.current = null
    setSaving(true)
    try {
      if (job.clear) await api('/api/trainer/client/draft/clear', { method: 'POST', body: JSON.stringify({ id }) })
      else await api('/api/trainer/client/draft', { method: 'PUT', body: JSON.stringify({ id, bundle: job.bundle }) })
    } catch (e) { toast(t('The draft could not be saved: {0}', e.message)) }
    setSaving(false)
  }
  const edit = fn => setDraft(d => {
    const next = structuredClone(d)
    fn(next)
    const b = bundleFromDraft(next, S.customEx || [])
    pending.current = sent && draftChanges(b, sent).count === 0 ? { clear: true } : { bundle: b }
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, SAVE_DELAY)
    return next
  })
  useEffect(() => () => { clearTimeout(timer.current); flush() }, [])

  if (!client || !draft) return <div className="narrow"><div className="small dim" style={{ padding: 20 }}>…</div></div>

  const name = client.name
  const turn = draft.routines.filter(r => !r.bonus)
  const routine = draft.routines.find(r => r.id === sel) || null
  const changed = changes.changed
  const statusText = saving ? t('Saving…')
    : changes.count ? t(changes.count === 1 ? 'Draft · {0} change not sent' : 'Draft · {0} changes not sent', changes.count)
      : sent ? t('Sent — {0} has this program', name) : t('Draft')

  const send = async () => {
    const why = problemOf(draft, name)
    if (why) { toast(why); return }
    setSending(true)
    clearTimeout(timer.current); pending.current = null
    try {
      await api('/api/trainer/client/plan', { method: 'PUT', body: JSON.stringify({ id, bundle }) })
      setSent(JSON.parse(JSON.stringify(bundle)))
      toast(t('Sent to {0}', name))
    } catch (e) { toast(e.message) }
    setSending(false)
  }
  const discard = () => confirmSheet({
    title: t('Discard the changes?'),
    message: t('The program goes back to what {0} has now.', name),
    confirmText: t('Discard'), danger: true,
    onConfirm: () => {
      const back = draftFromBundle(sent)
      clearTimeout(timer.current)
      pending.current = { clear: true }
      flush()
      setDraft(back)
      setSel(back.routines[0]?.id || null)
    }
  })
  const startFrom = (b, label) => {
    const apply = () => {
      const fresh = draftFromBundle(withFreshIds(b))
      edit(d => Object.assign(d, fresh))
      setSel(fresh.routines[0]?.id || null)
      toast(t('Started from “{0}”', label))
    }
    if (!draft.routines.length) apply()
    else confirmSheet({
      title: t('Replace the draft?'),
      message: t('The routines in the draft are replaced by “{0}”. {1} keeps the current program until you send.', label, name),
      confirmText: t('Replace'), onConfirm: apply
    })
  }
  const saveTemplate = () => {
    const why = problemOf(draft, name)
    if (why) { toast(why); return }
    openSheet(close => <SaveTemplate bundle={bundle} defaultName={draft.name} close={close} />)
  }

  // ---- program-level edits
  const setMode = mode => edit(d => {
    if (d.mode === mode) return
    if (mode === 'fixed') {
      const seq = d.routines.filter(r => !r.bonus)
      d.week = {}
      if (seq.length) ORDER.filter(x => d.days.includes(x)).forEach((day, i) => { d.week[day] = seq[i % seq.length].id })
    } else {
      d.days = ORDER.filter(x => d.week[x])
      d.week = {}
    }
    d.mode = mode
  })
  const toggleDay = day => edit(d => { d.days = d.days.includes(day) ? d.days.filter(x => x !== day) : [...d.days, day] })
  const setWeekday = (day, rid) => edit(d => { if (rid) d.week[day] = rid; else delete d.week[day] })

  // ---- routine-level edits
  const addRoutine = () => {
    const r = { id: uid(), name: t('Routine {0}', letter(turn.length)), emoji: DEFAULT_GLYPH, ex: [] }
    edit(d => { d.routines.push(r) })
    setSel(r.id)
  }
  const editR = fn => edit(d => { fn(d.routines.find(x => x.id === sel)) })
  const editEx = fn => editR(r => { fn(r.ex); cleanupSg(r.ex) })
  const deleteR = () => confirmSheet({
    title: t('Delete routine?'), message: t('“{0}” and its exercises will be removed.', routine.name), confirmText: t('Delete'), danger: true,
    onConfirm: () => {
      edit(d => {
        d.routines = d.routines.filter(x => x.id !== sel)
        Object.keys(d.week).forEach(k => { if (d.week[k] === sel) delete d.week[k] })
      })
      setSel(draft.routines.find(x => x.id !== sel)?.id || null)
    }
  })
  const setBonus = v => edit(d => {
    const r = d.routines.find(x => x.id === sel)
    if (!v) { delete r.bonus; return }
    r.bonus = true
    Object.keys(d.week).forEach(k => { if (d.week[k] === r.id) delete d.week[k] })   // a bonus has no weekday
  })
  // One click (or a drop) from the library: the usual starting values and a rest that suits the
  // exercise; the trainer adjusts them by tapping the row.
  const addFromLibrary = (ex, at) => editEx(list => {
    const cfg = { id: ex.id, ...defaultConfig(ex.id) }
    const rest = suggestedRest(cfg)
    if (rest) cfg.rest = rest
    list.splice(at == null ? list.length : at, 0, cfg)
  })

  const header = <div className="hdr back">
    <button className="iconbtn" onClick={() => nav('/trainer/' + id)} aria-label={t('Back')}><Icon name="chevronLeft" /></button>
    <div style={{ flex: 1, minWidth: 0 }}>
      <h1 className="client-name">{t('{0}’s routines', name)}</h1>
      <div className="sub row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className={'tag ' + (changes.count ? 'st-warn' : sent ? 'st-ok' : 'st-off')}>{statusText}</span>
      </div>
    </div>
    {wide && <Button variant="primary" icon="upload" className="hdr-btn" disabled={sending || (!changes.count && !!sent)} onClick={send}>{t('Send to {0}', name)}</Button>}
  </div>

  const tools = <div className="row editor-tools" style={{ gap: 8, flexWrap: 'wrap', margin: '2px 0 14px' }}>
    <Button size="sm" variant="tinted" icon="list" onClick={() => openSheet(close => <StartFrom S={S} close={close} onPick={(b, label) => { close(); startFrom(b, label) }} />)}>{t('Start from a template')}</Button>
    <Button size="sm" variant="tinted" icon="download" onClick={saveTemplate}>{t('Save as template')}</Button>
    {sent && changes.count > 0 && <Button size="sm" variant="tinted" icon="reset" onClick={discard}>{t('Discard changes')}</Button>}
  </div>

  const program = <div className="card">
    <TextField value={draft.name} placeholder={t('Program name')} maxLength={80} aria-label={t('Program name')}
      onChange={e => { const v = e.target.value; edit(d => { d.name = v }) }} />
    <div style={{ height: 12 }} />
    <Segmented value={draft.mode} onChange={setMode}
      options={[{ value: 'rotation', label: t('Rotation') }, { value: 'fixed', label: t('Fixed days') }]} />
    <div className="small dim" style={{ margin: '8px 2px 10px', lineHeight: 1.45 }}>
      {draft.mode === 'rotation'
        ? t('The routines take turns on these days, carrying on from the last one {0} did.', name)
        : t('Each routine on its own weekdays.')}
    </div>
    {draft.mode === 'rotation'
      ? <div className="chips days7" role="group" aria-label={t('Training days')}>
        {ORDER.map(d => <button key={d} className={'chip' + (draft.days.includes(d) ? ' on' : '')} aria-pressed={draft.days.includes(d)}
          aria-label={t(DAYN[d])} onClick={() => toggleDay(d)}>{t(DAYS[d])}</button>)}
      </div>
      : <div className="sect-b">{ORDER.map(d => <SelectRow key={d} title={t(DAYN[d])} sheetTitle={t(DAYN[d])}
        value={draft.week[d] || ''} onChange={v => setWeekday(d, v)}
        options={[{ value: '', label: t('Rest') }, ...turn.map(r => ({ value: r.id, label: r.name || t('Routine') }))]} />)}</div>}
  </div>

  // A row of a sortable list: the drag props merged with the row's own class and style.
  const sortRow = (sortable, i, cls, extra = {}) => {
    const p = sortable.row(i)
    return { ...extra, 'data-sort': '', className: cls + (p.className ? ' ' + p.className : ''), style: p.style }
  }
  const grip = (sortable, i, label) => <button className="iconbtn grip" aria-label={label} title={label} {...sortable.handle(i)}><span aria-hidden="true">⠿</span></button>

  const routineList = <div>
    <h4 className="sec">{draft.mode === 'rotation' ? t('Routines, in rotation order') : t('Routines')}</h4>
    <div className="list one" ref={routineSort.ref}>
      {draft.routines.map((r, i) => {
        const n = turn.indexOf(r)
        return <div key={r.id} {...sortRow(routineSort, i, 'item' + (r.id === sel ? ' sel' : ''), { role: 'button', tabIndex: 0, onClick: () => setSel(r.id), onKeyDown: e => { if (e.key === 'Enter') setSel(r.id) } })}>
          {grip(routineSort, i, t('Drag to reorder'))}
          <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
          <div className="grow" style={{ textAlign: 'left' }}>
            <div className="tt">{r.bonus ? '★ ' : draft.mode === 'rotation' && n >= 0 ? letter(n) + ' · ' : ''}{r.name || t('Routine')}</div>
            <div className="ss">{r.bonus ? t('Bonus — outside the rotation') : t(r.ex.length === 1 ? '{0} exercise' : '{0} exercises', r.ex.length)}</div>
          </div>
          {changed.has(r.id) && <span className="tag st-warn">{sent?.routines?.some(x => x.id === r.id) ? t('Edited') : t('New')}</span>}
        </div>
      })}
    </div>
    <button className="item add-row" onClick={addRoutine}><span className="lrow-i"><Icon name="plus" /></span><div className="grow" style={{ textAlign: 'left' }}><div className="tt">{t('New routine')}</div></div></button>
  </div>

  const exChanged = routine ? changes.exChanged[routine.id] : null
  // Swipe left (or the exercise's settings): gone from the draft at once, with Undo on the toast.
  const removeEx = i => {
    const e = routine?.ex[i]
    if (!e) return
    const nm = localName(e.id) || exOr(e.id).n
    let snap = null
    editEx(x => { snap = removeFromRoutine(x, i) })
    toast(t('{0} deleted from the routine.', nm.charAt(0).toUpperCase() + nm.slice(1)),
      { label: t('Undo'), run: () => editEx(x => { if (snap) x.splice(0, x.length, ...snap) }) })
  }
  // Desktop: an exercise dragged in from the library lands where it is dropped.
  const dropAt = e => {
    const rows = [...(exSort.ref.current?.querySelectorAll(':scope > [data-sort]') || [])]
    const i = rows.findIndex(r => { const b = r.getBoundingClientRect(); return e.clientY < b.top + b.height / 2 })
    return i < 0 ? rows.length : i
  }
  const onDrop = e => {
    const id = e.dataTransfer.getData('application/x-ggym-ex')
    if (!id) return
    e.preventDefault()
    const ex = allExercises(S).find(x => x.id === id)
    if (ex) addFromLibrary(ex, dropAt(e))
  }
  const routineEditor = routine ? <div className="card editor-routine" onDragOver={e => { if (e.dataTransfer.types.includes('application/x-ggym-ex')) e.preventDefault() }} onDrop={onDrop}>
    <div className="row" style={{ gap: 8 }}>
      <button className="iconbtn" aria-label={t('Pick an icon')} onClick={() => glyphPicker(routine.emoji, g => editR(r => { r.emoji = g }))}><Icon name={glyphOf(routine.emoji)} /></button>
      <input className="input grow" value={routine.name} aria-label={t('Routine name')} style={{ fontWeight: 600, fontSize: 18 }}
        onChange={e => { const v = e.target.value; editR(r => { r.name = v }) }} />
    </div>
    <div style={{ height: 10 }} />
    <div className="sect-b">
      <Row icon="star" title={t('Bonus routine')} subtitle={t('Outside the rotation: offered on days off, when {0} feels like an extra session.', name)}>
        <Switch label={t('Bonus routine')} checked={!!routine.bonus} onChange={setBonus} />
      </Row>
    </div>
    <div style={{ height: 12 }} />
    {routine.ex.length > 1 && <div className="small dim" style={{ margin: '0 2px 8px' }}>{withLibrary ? t('Drag ⠿ to change the order, or drag an exercise in from the library.') : t('Drag ⠿ to change the order.')} {t('Swipe an exercise to the left to delete it.')}</div>}
    {routine.ex.length ? <div className="list one" ref={exSort.ref}>{routine.ex.map((e, i) => {
      const ex = exOr(e.id)
      const sp = exSort.row(i)
      return <SwipeRow key={i} onDelete={() => removeEx(i)} outer={{ 'data-sort': '', className: sp.className, style: sp.style }}>
        <div className="item" onClick={() => exConfigSheet(ex, e, cfg => editEx(x => { x[i] = { id: x[i].id, sg: x[i].sg, ...cfg } }), () => removeEx(i), routine, true)}>
        {grip(exSort, i, t('Drag to reorder'))}
        <Thumb ex={ex} />
        <div className="grow"><div className="tt capitalize">{ex.n}</div><LocalName id={e.id} /><div className="ss">{exLine(e, S.unit)}</div>
          {altsOf(e).length > 0 && <div className="ss alt-line"><Icon name="shuffle" /><span className="capitalize">{altsOf(e).map(a => exOr(a).n).join(' · ')}</span></div>}
          {exChanged?.has(i) && <span className="tag st-warn" style={{ marginTop: 4, display: 'inline-block' }}>{t('Edited')}</span>}</div>
        </div>
      </SwipeRow>
    })}</div> : <div className="empty"><div className="ico"><Icon name="dumbbell" /></div>{withLibrary ? t('No exercises yet — add one from the library on the right, or drag it here.') : t('No exercises yet — add your first one.')}</div>}
    <div style={{ height: 12 }} />
    <Button variant={withLibrary ? 'tinted' : 'primary'} icon="plus" onClick={() => exercisePicker(ex => exConfigSheet(ex, null, cfg => editEx(x => { x.push({ id: ex.id, ...cfg }) }), null, routine, true))}>{t('Add exercise')}</Button>
    <div style={{ height: 8 }} />
    <Button variant="danger" onClick={deleteR}>{t('Delete routine')}</Button>
  </div> : <div className="card"><div className="small muted">{t('Add a routine to start, or start from a template.')}</div></div>

  return <div className="client-editor">
    {header}
    {tools}
    {wide
      ? <div className={'editor-grid' + (withLibrary ? ' three' : '')}>
        <div className="editor-side">{program}{routineList}</div>
        <div>{routineEditor}</div>
        {withLibrary && <Library S={S} onAdd={routine ? ex => addFromLibrary(ex) : null} />}
      </div>
      : <>{program}{routineList}<div style={{ height: 14 }} />{routineEditor}</>}
    {!wide && <div className="client-cta">
      <Button variant="primary" icon="upload" disabled={sending || (!changes.count && !!sent)} onClick={send}>{t('Send to {0}', name)}</Button>
    </div>}
  </div>
}

// The exercise library next to the routine (wide windows): search, body part and equipment as in
// the "Add exercise" sheet. "+" adds to the open routine; on a computer a row can also be dragged
// into it.
function Library({ S, onAdd }) {
  const [q, setQ] = useState('')
  const [bp, setBp] = useState('')
  const [eq, setEq] = useState('')
  const [shown, setShown] = useState(40)
  const ql = q.toLowerCase().trim()
  const searched = allExercises(S).filter(e => exMatches(e, ql))
  const base = searched.filter(e => !bp || e.bp === bp)
  const eqOpts = equipmentOf(base)
  const eqOn = eqOpts.includes(eq) ? eq : ''
  const list = eqOn ? base.filter(e => e.eq === eqOn) : base
  return <aside className="card editor-lib" aria-label={t('Exercise library')}>
    <h2 style={{ margin: '0 0 10px' }}>{t('Exercise library')}</h2>
    <SearchField value={q} placeholder={t('Search {0} exercises…', searched.length)} aria-label={t('Search')}
      onChange={e => { setQ(e.target.value); setShown(40) }} onClear={() => setQ('')} />
    <ExerciseFilters bp={bp} onBp={b => { setBp(b); setEq(''); setShown(40) }} bpBase={searched} usage={null}
      eq={eqOn} onEq={x => { setEq(x); setShown(40) }} eqOpts={eqOpts} base={base} count={list.length} />
    <div className="list one">
      {list.slice(0, shown).map(ex => <div key={ex.id} className="item" draggable
        onDragStart={e => { e.dataTransfer.setData('application/x-ggym-ex', ex.id); e.dataTransfer.effectAllowed = 'copy' }}>
        {onAdd ? <PreviewThumb ex={ex} onConfirm={onAdd} confirmLabel={t('Add to routine')} /> : <Thumb ex={ex} />}
        <div className="grow"><div className="tt capitalize">{ex.n}</div><LocalName id={ex.id} /><div className="ss">{t(ex.tg || ex.bp)} · {t(ex.eq)}</div></div>
        <button className="iconbtn" disabled={!onAdd} aria-label={t('Add {0}', ex.n)} title={t('Add to routine')} onClick={() => onAdd && onAdd(ex)}><Icon name="plus" /></button>
      </div>)}
    </div>
    {list.length > shown && <><div style={{ height: 8 }} /><Button size="sm" variant="tinted" onClick={() => setShown(n => n + 40)}>{t('Show more')}</Button></>}
  </aside>
}

// Where a program can start from: the trainer's templates, its own plans, the ready-made ones.
function StartFrom({ S, close, onPick }) {
  const toast = useUI(s => s.toast)
  const [list, setList] = useState(null)
  const load = () => api('/api/trainer/templates').then(r => setList(r.templates)).catch(e => { toast(e.message); setList([]) })
  useEffect(() => { load() }, [])
  const del = tpl => confirmSheet({
    title: t('Delete template?'), message: t('“{0}” will be removed. Programs already sent do not change.', tpl.name), confirmText: t('Delete'), danger: true,
    onConfirm: () => api('/api/trainer/templates/delete', { method: 'POST', body: JSON.stringify({ id: tpl.id }) }).then(load).catch(e => toast(e.message))
  })
  const mine = ownPlans(S).map(p => ({ p, b: bundleOfPlan(S, p.id) })).filter(x => x.b)
  const count = n => t(n === 1 ? '{0} routine' : '{0} routines', n)
  return <>
    <h3>{t('Start from a template')}</h3>
    <h4 className="sec">{t('Your templates')}</h4>
    {!list ? <div className="small dim">…</div> : list.length ? <div className="list">{list.map(tpl => <div key={tpl.id} className="item" onClick={() => onPick(tpl.bundle, tpl.name)}>
      <span className="lrow-i"><Icon name="clipboard" /></span>
      <div className="grow"><div className="tt">{tpl.name}</div><div className="ss">{count(tpl.bundle.routines.length)} · {tpl.bundle.plan?.mode === 'rotation' ? t('Rotation') : t('Fixed days')}</div></div>
      <button className="iconbtn" aria-label={t('Delete template')} onClick={e => { e.stopPropagation(); del(tpl) }}><Icon name="trash" /></button>
    </div>)}</div> : <div className="small dim">{t('No templates yet. Save a program as a template to reuse it for other clients.')}</div>}
    {mine.length > 0 && <>
      <h4 className="sec">{t('Your own plans')}</h4>
      <div className="list">{mine.map(({ p, b }) => <div key={p.id} className="item" onClick={() => onPick(b, planName(p))}>
        <span className="lrow-i"><Icon name="folder" /></span>
        <div className="grow"><div className="tt">{planName(p)}</div><div className="ss">{count(b.routines.length)} · {p.mode === 'rotation' ? t('Rotation') : t('Fixed days')}</div></div>
      </div>)}</div>
    </>}
    <h4 className="sec">{t('Ready-made programs')}</h4>
    <div className="list">{PROGRAMS.map(p => <div key={p.key} className="item" onClick={() => onPick(programToPlanFile(p), t(p.name))}>
      <span className="lrow-i"><Icon name="list" /></span>
      <div className="grow"><div className="tt">{t(p.name)}</div><div className="ss">{count(p.routines.length)} · {t(Object.keys(p.week).length === 1 ? '{0} day a week' : '{0} days a week', Object.keys(p.week).length)}</div></div>
    </div>)}</div>
    <div style={{ height: 8 }} />
    <Button variant="plain" onClick={close}>{t('Cancel')}</Button>
  </>
}

// Keep the program as a template. A template with the same name is replaced.
function SaveTemplate({ bundle, defaultName, close }) {
  const toast = useUI(s => s.toast)
  const [name, setName] = useState(defaultName || '')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const n = name.trim()
    if (!n) return
    setBusy(true)
    try {
      const { templates } = await api('/api/trainer/templates')
      const same = templates.find(x => x.name.toLowerCase() === n.toLowerCase())
      await api('/api/trainer/templates', { method: 'PUT', body: JSON.stringify({ ...(same ? { id: same.id } : {}), name: n, bundle }) })
      toast(same ? t('Template “{0}” updated', n) : t('Saved as template “{0}”', n))
      close()
    } catch (e) { toast(e.data?.code === 'too_many_templates' ? t('Too many templates — delete one first.') : e.message) }
    setBusy(false)
  }
  return <>
    <h3>{t('Save as template')}</h3>
    <div className="small dim" style={{ lineHeight: 1.45, marginBottom: 12 }}>{t('Reuse this program for other clients. A template with the same name is replaced.')}</div>
    <TextField autoFocus value={name} placeholder={t('Template name')} maxLength={80} aria-label={t('Template name')} onChange={e => setName(e.target.value)} />
    <div style={{ height: 14 }} />
    <Button variant="primary" disabled={busy || !name.trim()} onClick={save}>{t('Save')}</Button>
  </>
}
