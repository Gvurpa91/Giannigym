import { useRef, useState } from 'react'

// Reorder a list by dragging a handle (⠿). Pointer events, so a mouse, a finger and a pen all
// work the same: the handle has touch-action: none, so on a phone the drag starts on the handle
// and the page still scrolls everywhere else. The rows in between slide out of the way while
// dragging. From the keyboard, the arrow keys on a focused handle move the row one place.
//
// Usage: const s = useSortable(list.length, (from, to) => …)
//   container: ref={s.ref}; each row: {...s.row(i)}; its handle: {...s.handle(i)}
export function useSortable(count, onMove) {
  const ref = useRef(null)
  const drag = useRef(null)
  const [st, setSt] = useState(null)          // { from, to, dy, h }

  const rows = () => [...(ref.current?.querySelectorAll(':scope > [data-sort]') || [])]
  // The new place: how many of the other rows have their middle above the dragged row's middle.
  const targetOf = (d, dy) => {
    const c = d.rects[d.from].top + dy + d.rects[d.from].height / 2
    let to = 0
    d.rects.forEach((r, i) => { if (i !== d.from && c > r.top + r.height / 2) to++ })
    return to
  }
  const end = commit => {
    const d = drag.current
    drag.current = null
    setSt(null)
    if (commit && d && d.to !== d.from) onMove(d.from, d.to)
  }

  const handle = i => ({
    'data-sort-handle': '',
    style: { touchAction: 'none', cursor: st ? 'grabbing' : 'grab' },
    onClick: e => e.stopPropagation(),
    onPointerDown: e => {
      if (e.button != null && e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
      const rects = rows().map(r => r.getBoundingClientRect())
      if (!rects[i]) return
      const gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0
      drag.current = { from: i, to: i, y0: e.clientY, rects, gap }
      e.currentTarget.setPointerCapture?.(e.pointerId)
      setSt({ from: i, to: i, dy: 0, h: rects[i].height + gap })
    },
    onPointerMove: e => {
      const d = drag.current
      if (!d) return
      const dy = e.clientY - d.y0
      d.to = targetOf(d, dy)
      setSt({ from: d.from, to: d.to, dy, h: d.rects[d.from].height + d.gap })
    },
    onPointerUp: () => end(true),
    onPointerCancel: () => end(false),
    onKeyDown: e => {
      const j = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : null
      if (j == null || j < 0 || j >= count) return
      e.preventDefault()
      onMove(i, j)
      // keep the focus on the moved row's handle
      requestAnimationFrame(() => ref.current?.querySelectorAll(':scope > [data-sort] [data-sort-handle]')[j]?.focus())
    }
  })

  const row = i => {
    if (!st) return { 'data-sort': '' }
    let y = 0
    if (i === st.from) y = st.dy
    else if (st.from < st.to && i > st.from && i <= st.to) y = -st.h
    else if (st.from > st.to && i < st.from && i >= st.to) y = st.h
    return {
      'data-sort': '',
      className: i === st.from ? 'sort-drag' : 'sort-shift',
      style: { transform: `translateY(${y}px)` }
    }
  }

  return { ref, row, handle, dragging: !!st }
}

/** Move one item of an array (in place): the reorder a drag ends with. */
export function moveItem(list, from, to) {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const [x] = list.splice(from, 1)
  list.splice(to, 0, x)
  return list
}
