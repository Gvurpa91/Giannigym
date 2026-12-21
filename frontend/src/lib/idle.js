// A workout left open: started, then the phone went back in the pocket and the app was never
// told the session ended. After IDLE_MS without anything logged, the app asks instead of
// letting the clock run for days.
export const IDLE_MS = 3 * 3600000

/** When something last happened in the active workout (a set logged or edited, or the start). */
export const lastActivity = A => Math.max(A?.lastAt || 0, A?.start || 0)

export const isIdle = (A, now = Date.now()) => !!A && now - lastActivity(A) > IDLE_MS

/** Carry on after a long pause: the time away is taken out of the clock (mutates A). */
export function resumeIdle(A, now = Date.now()) {
  A.start += Math.max(0, now - lastActivity(A))
  A.lastAt = now
}

/** Whether any set was logged: a session with none has nothing to save. */
export const hasLogged = A => !!A && A.entries.some(e => e.sets.some(s => s.done))
