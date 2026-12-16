/* Account deletion and passkey recovery.
 *
 * Deletion removes everything that identifies a person: the profile, its passkeys, push
 * subscriptions, recovery codes and unused invite codes it created. The server removes the files
 * (state, trainer plan, Coach record). Two things are kept on purpose:
 *   - the credit ledger (db.grants): it is the admin's own record of what was given and when,
 *     and after deletion its user id points at nothing;
 *   - used invite codes: forgetting usedBy would make a spent code valid again.
 *
 * Recovery: the admin creates a one-time code. Whoever holds it registers a new passkey on that
 * account. Only the admin, not a trainer: whoever recovers an account can read all of it, notes and
 * body data included, which a trainer may see only with the client's consent. Recovery replaces
 * every old passkey and signs out every session, because the person recovering has, by
 * definition, lost a device and that device must stop working. Pure functions only: the server
 * owns db and saving.
 */
import crypto from 'node:crypto';
import { roleOf } from './access.js';

export const RECOVERY_HOURS = 48;
export const MAX_PASSKEYS = 10;

/** Why this account cannot be deleted right now, or null. */
export function deleteBlocker(user, users, isAdmin) {
  if (isAdmin(user)) return { code: 'admin', error: 'an admin account cannot be deleted from the app' };
  const clients = users.filter(c => c.trainerId === user.id).length;
  if (roleOf(user) === 'trainer' && clients)
    return { code: 'has_clients', error: 'this trainer still has ' + clients + ' client(s) — they must leave or be detached first' };
  return null;
}

/** Removes the account and every db row that belongs to it. Returns the number of passkeys removed. */
export function purgeAccount(db, uid) {
  const creds = db.creds.filter(c => c.userId === uid).length;
  db.users = db.users.filter(u => u.id !== uid);
  db.creds = db.creds.filter(c => c.userId !== uid);
  db.subs = db.subs.filter(s => s.userId !== uid);
  db.invites = db.invites.filter(i => i.usedBy || (i.createdBy !== uid && i.trainerId !== uid));
  db.recovery = (db.recovery || []).filter(r => r.userId !== uid && r.createdBy !== uid);
  return creds;
}

/** Same name typed back, ignoring case and outer spaces: the confirmation for self-deletion. */
export const nameMatches = (user, typed) =>
  String(typed || '').trim().toLowerCase() === String(user.name || '').trim().toLowerCase();

function newCode(db) {
  let code;
  do { code = crypto.randomBytes(8).toString('hex').toUpperCase(); } while ((db.recovery || []).some(r => r.code === code));
  return code;
}

/** A fresh recovery code for uid. Any older code for the same account stops working. */
export function createRecovery(db, uid, by, now = Date.now()) {
  db.recovery = (db.recovery || []).filter(r => r.userId !== uid && Date.parse(r.expires) > now);
  const entry = {
    code: newCode(db), userId: uid, createdBy: by,
    created: new Date(now).toISOString(),
    expires: new Date(now + RECOVERY_HOURS * 3600000).toISOString()
  };
  db.recovery.push(entry);
  return entry;
}

/** The live recovery entry for a typed code, or null (unknown, expired or already used). */
export function findRecovery(db, code, now = Date.now()) {
  const c = String(code || '').trim().toUpperCase().replace(/[^0-9A-F]/g, '');
  if (!c) return null;
  return (db.recovery || []).find(r => r.code === c && Date.parse(r.expires) > now) || null;
}

/** Spends a code: the account keeps only the new passkey and every old session ends. */
export function completeRecovery(db, entry, user, cred) {
  db.recovery = db.recovery.filter(r => r !== entry);
  db.creds = db.creds.filter(c => c.userId !== user.id);
  db.creds.push(cred);
  user.sv = (user.sv || 0) + 1;
}
