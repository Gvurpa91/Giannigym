// Rest between sets, per exercise. A routine exercise may carry `rest` (seconds); without it the
// workout uses the profile's rest timer (Settings → During a workout). Heavy compound sets need
// longer than isolation work: the ACSM position stand on progression models (2009) advises at
// least 2–3 minutes for heavy multi-joint lifts and about 1–2 minutes for assistance work.
export const REST_CHOICES = [30, 45, 60, 75, 90, 120, 150, 180, 240, 300]
export const REST_MIN = 15, REST_MAX = 600

export const validRest = v => Number.isInteger(v) && v >= REST_MIN && v <= REST_MAX

/** Seconds of rest after a set of `cfg` (a routine exercise or a workout entry's target). */
export const restOf = (S, cfg) => (cfg && validRest(cfg.rest) ? cfg.rest : (S && S.restSec) || 90)

/**
 * The rest a ready-made program gives an exercise that does not set its own: by the heaviest
 * reps it asks for — 6 or fewer is heavy work, up to 10 moderate, more is light. Holds get a
 * minute; cardio has none.
 */
export function suggestedRest(cfg) {
  if (!cfg || cfg.mode === 'cardio') return undefined
  if (cfg.mode === 'time') return 60
  const reps = Number(cfg.reps) || 10
  return reps <= 6 ? 180 : reps <= 10 ? 120 : 75
}
