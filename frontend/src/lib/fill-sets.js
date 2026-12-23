// When a set is logged, the sets after it that are still to do and left at 0 (no weight, no reps)
// take its values: an exercise you have never done starts every set at 0 kg, and typing the
// weight once should be enough. Values already set (a pyramid, a drop set, last time's numbers)
// are left alone, and so are sets already logged or skipped.
const FIELDS = { reps: ['w', 'r'], time: ['sec', 'w'], cardio: ['min', 'speed'] }

/** Fill the open sets after `i` from set `i` (mutates `sets`); returns how many values changed. */
export function fillFollowing(sets, i, mode = 'reps') {
  const src = sets?.[i]
  // a warm-up set never sets the weight of the work sets, nor is it filled from them
  if (!src || src.t === 'w') return 0
  const fields = FIELDS[mode] || FIELDS.reps
  let n = 0
  for (let j = i + 1; j < sets.length; j++) {
    const s = sets[j]
    if (s.done || s.skip || s.t === 'w') continue
    for (const f of fields) {
      if (!(s[f] > 0) && src[f] > 0) { s[f] = src[f]; n++ }
    }
  }
  return n
}
