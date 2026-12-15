/* Account roles, access time and credits.
 *
 * Access is sold in credits. A credit is one month of access for a normal account; a personal
 * trainer's month costs 10 credits, because the clients a trainer brings in do not consume
 * credits of their own. The admin grants time in fixed steps (1, 3, 6, 12, 24 months or
 * unlimited); the credit count is derived from the role, never typed in.
 *
 * user.access is one of:
 *   undefined              account created before access existed — unlimited (grandfathered)
 *   { unlimited: true }    granted unlimited access
 *   { until: ISO string }  access ends at that instant
 *   { until, pending }     opened by an invite with no time: locked until the first grant
 *
 * Every grant is appended to a ledger (db.grants) so what was given, by whom, and for how many
 * credits can always be reconstructed. Pure functions only: the server owns db and saving.
 */
import crypto from 'node:crypto';

export const ROLES = ['user', 'trainer'];
export const CREDITS_PER_MONTH = { user: 1, trainer: 10 };
export const GRANT_STEPS = [1, 3, 6, 12, 24, 'unlimited'];

export const roleOf = user => (user && user.role === 'trainer' ? 'trainer' : 'user');
export const validRole = r => ROLES.includes(r);
export const validStep = m => GRANT_STEPS.includes(m);

/** Calendar months added in UTC; the day is clamped to the target month (31 Jan + 1 → 28/29 Feb). */
export function addMonths(from, n) {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** What the account can do right now. */
export function accessOf(user, now = Date.now()) {
  const a = user && user.access;
  if (!a) return { unlimited: true, legacy: true, until: null, expired: false };
  if (a.unlimited) return { unlimited: true, legacy: false, until: null, expired: false };
  const t = Date.parse(a.until);
  // pending: opened by an invite without any time, so it has never been active.
  return { unlimited: false, legacy: false, until: a.until, expired: !(t > now), ...(a.pending ? { pending: true } : {}) };
}

/** Credits a step costs for this role. Unlimited is recorded as 0: it has no length to price. */
export const creditsFor = (role, months) => (months === 'unlimited' ? 0 : months * CREDITS_PER_MONTH[role]);

/**
 * Give an account more time. Time still left is extended (a renewal never loses days already
 * paid for); an expired or unlimited account starts from now. Mutates user.access and returns
 * the ledger entry, which the caller appends to db.grants.
 */
export function grant(user, months, { by, note = '', now = Date.now() } = {}) {
  if (!validStep(months)) throw Object.assign(new Error('months must be one of ' + GRANT_STEPS.join(', ')), { status: 400 });
  const before = user.access ? { ...user.access } : null;
  const cur = accessOf(user, now);
  let after;
  if (months === 'unlimited') after = { unlimited: true };
  else {
    const base = !cur.unlimited && !cur.expired ? Date.parse(cur.until) : now;
    after = { until: addMonths(base, months).toISOString() };
  }
  user.access = after;
  const role = roleOf(user);
  return {
    id: crypto.randomBytes(8).toString('hex'),
    userId: user.id, by: by || null, role, months,
    credits: creditsFor(role, months),
    at: new Date(now).toISOString(),
    before, after,
    note: String(note || '').slice(0, 80)
  };
}

/**
 * Undo a grant: only the latest live one for that account, and only while the account still has
 * exactly what that grant gave it — otherwise an older state would silently overwrite a newer one.
 */
export function undoGrant(user, grants, id, { by, now = Date.now() } = {}) {
  const mine = grants.filter(g => g.userId === user.id && !g.undone);
  const last = mine[mine.length - 1];
  if (!last || last.id !== id) throw Object.assign(new Error('only the latest grant can be undone'), { status: 409 });
  if (JSON.stringify(user.access || null) !== JSON.stringify(last.after)) throw Object.assign(new Error('access changed since that grant'), { status: 409 });
  if (last.before) user.access = { ...last.before }; else delete user.access;
  last.undone = { by: by || null, at: new Date(now).toISOString() };
  return last;
}

/**
 * A new account takes its role and starting time from the invite it signed up with. An invite
 * without months (made before credits existed) leaves the account unlimited, as every account
 * was then; months 0 opens a locked account that waits for a grant. Returns the ledger entry or null.
 */
export function applyInvite(user, invite, now = Date.now()) {
  // A trainer's code makes a client: no role, no time of its own, no credits — see effectiveAccess.
  if (invite.trainerId) { user.trainerId = invite.trainerId; return null; }
  if (validRole(invite.role) && invite.role !== 'user') user.role = invite.role;
  if (validStep(invite.months)) return grant(user, invite.months, { by: invite.createdBy, note: 'invite ' + invite.code, now });
  if (invite.months === 0) user.access = { until: new Date(now).toISOString(), pending: true };
  return null;
}

/** Credits actually spent (undone grants excluded), optionally for one account. */
export function creditTotal(grants, userId) {
  return grants.filter(g => !g.undone && (!userId || g.userId === userId)).reduce((n, g) => n + (g.credits || 0), 0);
}

/** What the signed-in user is told about their own account. */
export const publicAccess = (user, now) => ({ role: roleOf(user), ...accessOf(user, now) });

/* ---------- personal trainers and their clients ----------
 *
 * A client is an account with user.trainerId. It has no access time of its own and costs no
 * credits: it can train while its trainer can, plus TRAINER_GRACE_DAYS after the trainer's time
 * runs out (so a late renewal does not lock everyone out overnight), and until the trainer
 * pauses it (user.clientPaused). A trainer the admin disabled, or turned back into a normal user,
 * leaves its clients suspended at once. Nothing is deleted either way: renewing the trainer, or
 * un-pausing, gives the clients their access back.
 */
export const TRAINER_GRACE_DAYS = 7;
const DAY = 86400000;

const isTrainer = u => !!u && u.role === 'trainer';

/**
 * Access as the server enforces it. `findUser(id)` looks up another account (the client's
 * trainer). For a client the answer carries client: true, the trainer's id, and when locked a
 * reason: 'paused' (by the trainer) or 'trainer_inactive'.
 */
export function effectiveAccess(user, findUser, now = Date.now()) {
  if (!user || !user.trainerId) return accessOf(user, now);
  const base = { client: true, trainerId: user.trainerId, legacy: false };
  if (user.clientPaused) return { ...base, unlimited: false, until: null, expired: true, reason: 'paused' };
  const t = findUser(user.trainerId);
  if (!isTrainer(t) || t.disabled) return { ...base, unlimited: false, until: null, expired: true, reason: 'trainer_inactive' };
  const ta = accessOf(t, now);
  if (ta.unlimited) return { ...base, unlimited: true, until: null, expired: false };
  // A trainer that never had time (pending) gives no grace: there was nothing to extend.
  const end = ta.pending ? Date.parse(ta.until) : Date.parse(ta.until) + TRAINER_GRACE_DAYS * DAY;
  const expired = !(end > now);
  return {
    ...base, unlimited: false, until: new Date(end).toISOString(), expired,
    ...(ta.expired && !expired ? { grace: true } : {}),
    ...(expired ? { reason: 'trainer_inactive' } : {})
  };
}

/** Clients that count toward a trainer's limit: the ones not paused. */
export const activeClients = (users, trainerId) => users.filter(u => u.trainerId === trainerId && !u.clientPaused);

/**
 * Can this trainer take one more client right now? Returns null, or the reason it cannot.
 * user.clientCap is set by the admin; absent means no limit.
 */
export function cannotTakeClient(trainer, users, now = Date.now()) {
  if (!isTrainer(trainer) || trainer.disabled) return 'not a trainer';
  if (accessOf(trainer, now).expired) return "the trainer's access has expired";
  const cap = trainer.clientCap;
  if (Number.isInteger(cap) && activeClients(users, trainer.id).length >= cap) return 'client limit reached (' + cap + ')';
  return null;
}

/**
 * A client leaving its trainer (or detached by the admin) becomes a normal account with no time
 * of its own: locked until the admin gives it some. Its data stays where it is.
 */
export function leaveTrainer(user, now = Date.now()) {
  if (!user.trainerId) throw Object.assign(new Error('this account has no trainer'), { status: 400 });
  delete user.trainerId;
  delete user.clientPaused;
  delete user.shareBody;   // consent was given to that trainer, not to the next one
  user.access = { until: new Date(now).toISOString(), pending: true };
}

/* ---------- access-ending notices ---------- */

/** How many days before the end an account is told its access is running out. */
export const NOTICE_DAYS = 7;

/**
 * The access-ending notice an account is due right now, or null.
 *   'soon'  — 7 days or less left (sent again when 1 day or less is left)
 *   'grace' — a trainer whose time ended: its clients keep training until `date`
 * `key` changes with the end date and the stage, so the caller sends each notice once and a
 * renewal starts the count again. Clients get none (their access follows the trainer), nor do
 * unlimited, never-activated or disabled accounts.
 */
export function expiryNotice(user, now = Date.now()) {
  if (!user || user.trainerId || user.disabled) return null;
  const a = accessOf(user, now);
  if (a.unlimited || a.pending || !a.until) return null;
  const end = Date.parse(a.until);
  const left = end - now;
  if (left > 0) {
    if (left <= DAY) return { stage: 'soon', date: a.until, key: a.until + '|1' };
    if (left <= NOTICE_DAYS * DAY) return { stage: 'soon', date: a.until, key: a.until + '|7' };
    return null;
  }
  if (isTrainer(user)) {
    const graceEnd = end + TRAINER_GRACE_DAYS * DAY;
    if (now < graceEnd) return { stage: 'grace', date: new Date(graceEnd).toISOString(), key: a.until + '|grace' };
  }
  return null;
}
