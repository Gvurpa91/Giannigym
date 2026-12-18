import { useEffect, useState } from 'react'

// The width at which the app switches to its computer layout (side menu, list next to detail).
// Keep in step with the ≥1000px media queries in index.css.
const QUERY = '(min-width: 1000px)'
const mq = q => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q) : null)

/** True on a computer-sized window (or one matching `query`); follows resizes. */
export function useWide(query = QUERY) {
  const [wide, setWide] = useState(() => !!mq(query)?.matches)
  useEffect(() => {
    const m = mq(query); if (!m) return
    const on = () => setWide(m.matches)
    on(); m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return wide
}
