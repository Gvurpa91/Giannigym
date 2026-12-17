import { useEffect, useState } from 'react'

// The width at which the app switches to its computer layout (side menu, list next to detail).
// Keep in step with the ≥1000px media queries in index.css.
const QUERY = '(min-width: 1000px)'
const mq = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY) : null)

/** True on a computer-sized window; follows resizes. */
export function useWide() {
  const [wide, setWide] = useState(() => !!mq()?.matches)
  useEffect(() => {
    const m = mq(); if (!m) return
    const on = () => setWide(m.matches)
    on(); m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}
