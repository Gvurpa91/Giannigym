/* Routines a personal trainer assigns to a client.
 *
 * They are stored apart from the client's own data (DATA_DIR/ptplan-<clientId>.json), never
 * written into its state file: the app syncs its whole state last-write-wins, so anything the
 * server slipped into state-<uid>.json would be overwritten by the client's next save. The app
 * fetches this file instead and merges it (frontend/src/lib/trainer-plan.js), keyed on `version`,
 * which goes up on every change — including clearing, so a client always notices a removal.
 *
 * The bundle is the same shape as a shared plan file (frontend/src/lib/plan-share.js):
 * { opengym_plan, routines: [{ id, name, emoji, prog?, ex: [...] }], customEx: [...], week: { 0..6: routineId } }.
 * Validation here only bounds size and shape; exercise ids are resolved by the app, which drops
 * any it does not know, exactly as when importing a shared plan.
 */
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const bad = msg => Object.assign(new Error(msg), { status: 400 });

export const LIMITS = { routines: 20, exercises: 60, customEx: 200, bytes: 200 * 1024 };

/** Check and normalise a bundle from a trainer. Throws a 400 error on anything off. */
export function validatePlanBundle(b) {
  if (!isObj(b) || !Array.isArray(b.routines)) throw bad('a plan needs a list of routines');
  if (!b.routines.length) throw bad('pick at least one routine');
  if (b.routines.length > LIMITS.routines) throw bad('at most ' + LIMITS.routines + ' routines');
  const ids = new Set();
  const routines = b.routines.map(r => {
    if (!isObj(r) || typeof r.id !== 'string' || !ID.test(r.id)) throw bad('a routine has no valid id');
    if (ids.has(r.id)) throw bad('two routines share an id');
    ids.add(r.id);
    if (!Array.isArray(r.ex)) throw bad('a routine has no exercise list');
    if (r.ex.length > LIMITS.exercises) throw bad('at most ' + LIMITS.exercises + ' exercises in a routine');
    const ex = r.ex.map(e => {
      if (!isObj(e) || typeof e.id !== 'string' || !e.id || e.id.length > 64) throw bad('an exercise has no valid id');
      return e;
    });
    return {
      id: r.id, name: String(r.name || '').slice(0, 80), emoji: typeof r.emoji === 'string' ? r.emoji.slice(0, 40) : undefined,
      ...(typeof r.prog === 'string' ? { prog: r.prog.slice(0, 40) } : {}), ex
    };
  });
  const customEx = Array.isArray(b.customEx) ? b.customEx : [];
  if (customEx.length > LIMITS.customEx) throw bad('too many custom exercises');
  customEx.forEach(c => { if (!isObj(c) || typeof c.id !== 'string' || !c.id || c.id.length > 64) throw bad('a custom exercise has no valid id'); });
  const week = {};
  if (b.week != null) {
    if (!isObj(b.week)) throw bad('week must be an object');
    for (const [d, rid] of Object.entries(b.week)) {
      if (!/^[0-6]$/.test(d)) throw bad('week days are 0 to 6');
      if (rid == null || rid === '') continue;
      if (!ids.has(rid)) throw bad('the week names a routine that is not in the plan');
      week[d] = rid;
    }
  }
  const out = { opengym_plan: 1, name: String(b.name || '').slice(0, 80), week, routines, customEx };
  if (Buffer.byteLength(JSON.stringify(out)) > LIMITS.bytes) throw bad('the plan is too large');
  return out;
}
