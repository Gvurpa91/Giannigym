import { useEffect, useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'

// A row that slides left to show a red Delete, as in Mail: past half the button it stays open,
// past most of the row's width it deletes at once. Only a sideways drag counts, so the page still
// scrolls with a vertical one; a drag that starts on a ⠿ handle, a button or a field is left
// alone. One row is open at a time, and a tap on an open row closes it instead of opening it.
// The same delete stays reachable without the gesture, in the row's own settings.
const W = 88
let closeOpen = null

export default function SwipeRow({ onDelete, disabled, children, outer = {} }) {
  const [x, setX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const g = useRef(null)          // gesture in progress
  const moved = useRef(false)     // swallow the click that ends a drag
  const box = useRef(null)
  const closeRef = useRef(() => setX(0))
  const close = closeRef.current
  useEffect(() => () => { if (closeOpen === close) closeOpen = null }, [])

  const open = x <= -W / 2
  const fullAt = () => Math.min(240, (box.current?.offsetWidth || 360) * 0.6)

  const onPointerDown = e => {
    if (disabled || (e.button != null && e.button !== 0)) return
    if (closeOpen && closeOpen !== close) closeOpen()
    if (e.target.closest('[data-sort-handle],input,select,textarea,.swipe-act')) return
    g.current = { x0: e.clientX, y0: e.clientY, base: x, cur: x, state: 'pending', id: e.pointerId }
    moved.current = false
  }
  const onPointerMove = e => {
    const d = g.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0
    if (d.state === 'pending') {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g.current = null; return }
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return
      d.state = 'drag'
      moved.current = true
      e.currentTarget.setPointerCapture?.(e.pointerId)
      setDragging(true)
    }
    d.cur = Math.max(-(box.current?.offsetWidth || 400), Math.min(0, d.base + dx))
    setX(d.cur)
  }
  const onPointerUp = () => {
    const d = g.current
    g.current = null
    if (!d || d.state !== 'drag') return
    setDragging(false)
    if (-d.cur > fullAt()) { setX(0); onDelete(); return }
    if (-d.cur > W / 2) { setX(-W); closeOpen = close } else setX(0)
  }
  const onClickCapture = e => {
    if (moved.current) { moved.current = false; e.stopPropagation(); e.preventDefault(); return }
    if (open && !e.target.closest('.swipe-act')) { e.stopPropagation(); e.preventDefault(); close() }
  }

  return <div {...outer} className={'swipe' + (outer.className ? ' ' + outer.className : '')} ref={box}>
    <div className="swipe-act" style={{ width: Math.abs(x) }} aria-hidden={!open}>
      <button tabIndex={open ? 0 : -1} onClick={() => { setX(0); onDelete() }}><Icon name="xmark" />{t('Delete')}</button>
    </div>
    <div className={'swipe-front' + (dragging ? ' drag' : '')} style={{ transform: x ? `translateX(${x}px)` : undefined }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onClickCapture={onClickCapture}>
      {children}
    </div>
  </div>
}
