/* opengym-api — passkey (WebAuthn) auth + per-user state storage for G-Gym
   No framework, JSON-file storage, signed session cookies.               */
import { clientIp, LIMITED } from './rate-limit.js';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse
} from '@simplewebauthn/server';
import webpush from 'web-push';
import { tp } from './push-i18n.js';
import { routineIdOn, missedSession } from './schedule.js';
import { grant, undoGrant, applyInvite, accessOf, roleOf, validRole, validStep, creditTotal,
  effectiveAccess, activeClients, cannotTakeClient, leaveTrainer, expiryNotice } from './access.js';
import { validatePlanBundle } from './trainer-plan.js';
import { stalledLifts } from './stalled.js';
import { deleteBlocker, purgeAccount, nameMatches, createRecovery, findRecovery, completeRecovery, MAX_PASSKEYS } from './account.js';
import * as coachConfig from './coach/config.js';
import * as coachJobs from './coach/jobs.js';
import { coachRoutes } from './coach/routes.js';
import { startCadence } from './coach/cadence.js';

const PORT = +(process.env.PORT || 3000);
const DATA = process.env.DATA_DIR || '/data';

// Written by scripts/backup.sh after each run (times in seconds). null before the first run.
function backupStatus() {
  try {
    const b = JSON.parse(fs.readFileSync(path.join(DATA, 'backup-status.json'), 'utf8'));
    const ms = v => (Number(v) > 0 ? Number(v) * 1000 : null);
    return {
      localAt: ms(b.localAt), localSize: Number(b.localSize) || 0,
      offsite: ['ok', 'fail', 'off'].includes(b.offsite) ? b.offsite : 'off',
      offsiteAt: ms(b.offsiteAt), offsiteOkAt: ms(b.offsiteOkAt),
      offsiteError: String(b.offsiteError || '').slice(0, 200)
    };
  } catch { return null; }
}
const RP_ID = process.env.RP_ID || 'localhost';
const ORIGIN = process.env.ORIGIN || 'http://localhost:8080';
const RP_NAME = process.env.RP_NAME || 'G-Gym';
// Admin dashboard (issue): admins are matched by uid; INVITE_ONLY gates new signups behind a
// code the admin generates. Both default off so a fresh self-hosted instance stays open.
const ADMIN_UIDS = (process.env.ADMIN_UIDS || '').split(',').map(s => s.trim()).filter(Boolean);
const INVITE_ONLY = /^(1|true|yes|on)$/i.test(process.env.INVITE_ONLY || '');
// 90 days keeps someone who trains a few times a week permanently signed in without a stolen
// cookie staying good for a year. Overridable because a family instance and one on the open
// internet don't want the same number. Only affects cookies minted from now on — the expiry is
// baked into each cookie when it's issued, so lowering this never cuts an existing session short.
const SESSION_DAYS = Math.max(1, +(process.env.SESSION_DAYS || 90) || 90);
const MAX_BODY = 5 * 1024 * 1024;
// Secure cookies require HTTPS; over plain http://localhost the flag would drop the cookie
const SECURE = /^https:/i.test(ORIGIN) ? ' Secure;' : '';

fs.mkdirSync(DATA, { recursive: true });
// 0700 is what stops the unprivileged user that Coach jobs run as from reading any of this —
// state files, db.json, the session secret, the provider credential. The Agent SDK process gets
// its job payload in a temp directory and nothing else. Best-effort: a bind-mounted host directory
// may refuse the chmod, and that is not a reason to refuse to boot.
try { fs.chmodSync(DATA, 0o700); } catch { /* host filesystem says no — carry on */ }

/* ---------- secret + db ---------- */
const secretFile = path.join(DATA, 'secret');
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
const SECRET = fs.readFileSync(secretFile, 'utf8').trim();

const dbFile = path.join(DATA, 'db.json');
let db = { users: [], creds: [], subs: [], invites: [] };
try { db = JSON.parse(fs.readFileSync(dbFile, 'utf8')); } catch {}
db.subs = db.subs || [];
db.invites = db.invites || [];
db.grants = db.grants || [];   // credit ledger, see access.js
db.recovery = db.recovery || [];   // one-time passkey recovery codes, see account.js
const isAdmin = user => !!user && (user.admin === true || ADMIN_UIDS.includes(user.id));
const findUser = id => db.users.find(u => u.id === id);
const nameOf = id => (findUser(id) || {}).name || null;
// Access as enforced, for any account: a personal trainer's client follows its trainer (access.js).
const accessNow = user => effectiveAccess(user, findUser);
// What a client is told about the signed-in account. `access` drives the "access expired" screen;
// a trainer's client also learns its trainer's name (for "ask Sara to renew").
const publicAccess = user => {
  const a = accessNow(user);
  const coach = a.client ? null : directCoachOf(user);
  return {
    role: roleOf(user), ...a,
    ...(a.client ? { trainerName: nameOf(a.trainerId), shareBody: !!user.shareBody } : {}),
    ...(coach ? { coachId: coach.id, coachName: coach.name, shareBody: !!user.shareBody } : {})
  };
};
const userJson = user => ({ id: user.id, name: user.name, admin: isAdmin(user), ...(isAdmin(user) ? { role: roleOf(user) } : { role: roleOf(user), access: publicAccess(user) }) });
// An account whose paid time ran out keeps a session but can only sync, export its own data and
// sign out; everything else answers 402 until the admin grants more time. Admins never expire.
// Saving stays open on purpose: workouts logged offline before the end date must still reach the
// server, and the app is local-first anyway, so refusing the save would only lose data.
const isLocked = user => !!user && !isAdmin(user) && accessNow(user).expired;
const OPEN_WHEN_LOCKED = new Set(['GET /api/health', 'GET /api/config', 'GET /api/me', 'GET /api/data', 'PUT /api/data', 'POST /api/me/leave-trainer', 'POST /api/me/share-body', 'POST /api/logout', 'POST /api/logout/all',
  'POST /api/register/options', 'POST /api/register/verify', 'POST /api/login/options', 'POST /api/login/verify',
  // Deleting the account and getting back into it must work whatever the access state.
  'POST /api/me/delete', 'POST /api/me/passkey/options', 'POST /api/me/passkey/verify', 'POST /api/recover/options', 'POST /api/recover/verify']);
function saveDb() { atomicWrite(dbFile, JSON.stringify(db, null, 2)); }
function atomicWrite(file, content) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}
const stateFile = uid => path.join(DATA, 'state-' + uid.replace(/[^a-zA-Z0-9_-]/g, '') + '.json');
// Routines a trainer assigned to a client: see trainer-plan.js for why they live apart.
const ptPlanFile = uid => path.join(DATA, 'ptplan-' + uid.replace(/[^a-zA-Z0-9_-]/g, '') + '.json');
function readPtPlan(uid) { try { return JSON.parse(fs.readFileSync(ptPlanFile(uid), 'utf8')); } catch { return null; } }
function writePtPlan(uid, by, bundle) {
  const prev = readPtPlan(uid);
  const doc = { version: ((prev && prev.version) || 0) + 1, updatedAt: new Date().toISOString(), by, bundle };
  atomicWrite(ptPlanFile(uid), JSON.stringify(doc));
  return doc;
}
// Leaving a trainer ends its plan (and the trainer's unsent draft for it); the client's app
// keeps the routines as its own.
function dropPtPlan(uid) { for (const f of [ptPlanFile(uid), ptDraftFile(uid)]) { try { fs.unlinkSync(f); } catch {} } }
// A trainer's work in progress on one client's routines: { trainerId, bundle, updatedAt }. Only
// "Send" (PUT /api/trainer/client/plan) reaches the client, and clears it.
const ptDraftFile = uid => path.join(DATA, 'ptdraft-' + uid.replace(/[^a-zA-Z0-9_-]/g, '') + '.json');
function readPtDraft(uid, trainerId) {
  try { const d = JSON.parse(fs.readFileSync(ptDraftFile(uid), 'utf8')); return d && d.trainerId === trainerId ? d : null; } catch { return null; }
}
// A trainer's templates: programs it reuses from client to client.
const TEMPLATE_MAX = 30;
const ptTemplatesFile = uid => path.join(DATA, 'pttemplates-' + uid.replace(/[^a-zA-Z0-9_-]/g, '') + '.json');
function readTemplates(uid) { try { const t = JSON.parse(fs.readFileSync(ptTemplatesFile(uid), 'utf8')); return Array.isArray(t) ? t : []; } catch { return []; } }
const ptPlanSummary = doc => doc && doc.bundle ? {
  version: doc.version, updatedAt: doc.updatedAt,
  routines: doc.bundle.routines.map(r => ({ id: r.id, name: r.name, count: r.ex.length })),
  mode: doc.bundle.plan && doc.bundle.plan.mode === 'rotation' ? 'rotation' : 'fixed',
  days: doc.bundle.plan && doc.bundle.plan.mode === 'rotation' ? (doc.bundle.plan.days || []).length : Object.keys(doc.bundle.week || {}).length
} : null;

function readState(uid) {
  try { return JSON.parse(fs.readFileSync(stateFile(uid), 'utf8')); } catch { return null; }
}

/* ---------- push notifications (Web Push / VAPID) ---------- */
const vapidFile = path.join(DATA, 'vapid.json');
let vapid;
try { vapid = JSON.parse(fs.readFileSync(vapidFile, 'utf8')); }
catch { vapid = webpush.generateVAPIDKeys(); fs.writeFileSync(vapidFile, JSON.stringify(vapid), { mode: 0o600 }); }
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || (SECURE ? ORIGIN : 'mailto:admin@localhost');
webpush.setVapidDetails(VAPID_SUBJECT, vapid.publicKey, vapid.privateKey);

// The recipient's app language (Settings → Language, stored with the rest of their state), so
// a notification reads in the same language as the app that scheduled it.
const langOf = userId => readState(userId)?.lang || 'en';

async function sendPush(userId, payload) {
  const subs = db.subs.filter(s => s.userId === userId);
  if (!subs.length) return;
  const body = JSON.stringify(payload);
  let dirty = false;
  await Promise.all(subs.map(async sub => {
    // urgency 'high' is the one lever we have over delivery speed — iOS/Android throttle
    // low-urgency background push more aggressively under battery-saving modes. TTL is left
    // at the library default (long) so a briefly-offline device still gets it once reconnected,
    // rather than risking it being dropped for the sake of shaving off latency that TTL doesn't
    // actually control anyway.
    try { await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, body, { urgency: 'high' }); }
    catch (e) {
      console.error('push send failed', userId, e.statusCode, e.body || e.message);
      if (e.statusCode === 404 || e.statusCode === 410) {
        db.subs = db.subs.filter(s => s.endpoint !== sub.endpoint); dirty = true;
      }
    }
  }));
  if (dirty) saveDb();
}

// Rest-timer alerts: client schedules on start/extend, cancels on skip or on-screen completion —
// this only fires when the tab was backgrounded/suspended and never got to cancel it itself.
const restTimers = new Map(); // userId -> Timeout
function scheduleRestTimer(userId, sec) {
  const t = restTimers.get(userId);
  if (t) clearTimeout(t);
  restTimers.set(userId, setTimeout(() => {
    restTimers.delete(userId);
    sendPush(userId, { title: tp(langOf(userId), 'Rest over — next set!'), body: '', tag: 'rest-timer' });
  }, sec * 1000));
}
function cancelRestTimer(userId) {
  const t = restTimers.get(userId);
  if (t) { clearTimeout(t); restTimers.delete(userId); }
}

// "Workout planned today" reminder — one per user per day, at their chosen time.
// The same schedule the app shows (fixed days, the trainer's days, the active plan's rotation):
// schedule.js is a copy of frontend/src/lib/schedule.js, pinned to it by a test. `iso` is today.
const effectiveRoutineId = (S, iso) => routineIdOn(S, iso, iso);
// Computes "now" in an arbitrary IANA zone (e.g. "Europe/Lisbon") instead of the server's own —
// each user's reminder fires by their own clock, wherever they and their phone actually are.
function userNow(tz) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    }).formatToParts(new Date());
    const g = t => parts.find(p => p.type === t)?.value;
    const date = `${g('year')}-${g('month')}-${g('day')}`;
    // Weekday is derived from the zone's own date, not the server's — a Sunday-evening review
    // has to be Sunday where the user is, which is what the reminder already assumes for time.
    return { date, hhmm: `${g('hour')}:${g('minute')}`, weekday: new Date(date + 'T12:00:00Z').getUTCDay() };
  } catch { return null; } // unknown/invalid tz string — skip this user rather than guess
}
setInterval(() => {
  for (const user of db.users) {
    if (user.disabled || isLocked(user)) continue;   // no workout reminders for an account that cannot train
    if (!db.subs.some(s => s.userId === user.id)) continue;
    const S = readState(user.id);
    if (!S?.reminder?.on) continue;
    const now = userNow(S.reminder.tz || 'UTC');
    if (!now || S.reminder.time !== now.hhmm) continue;
    if (user.lastReminder === now.date) continue;
    if ((S.workouts || []).some(w => w.d === now.date)) continue;
    const rid = effectiveRoutineId(S, now.date);
    // A planned session that passed without a workout (the same check as Home's card): ask about
    // it, even on a rest day — the reminder is then about the missed one.
    const missed = missedSession(S, now.date);
    const missedR = missed && (S.routines || []).find(r => r.id === missed.id);
    if (!rid && !missedR) continue; // rest day — nothing planned, nothing missed
    const routine = (S.routines || []).find(r => r.id === rid);
    console.log('reminder firing', user.id, rid, missedR ? 'missed ' + missed.d : '');
    user.lastReminder = now.date;
    saveDb();
    const lang = S.lang || 'en';
    if (missedR) {
      let day = missed.d;
      try { day = new Date(missed.d + 'T12:00:00Z').toLocaleDateString(lang, { weekday: 'long', timeZone: 'UTC' }); } catch { /* unknown locale */ }
      sendPush(user.id, {
        title: tp(lang, 'Missed workout'),
        body: tp(lang, '{0} was planned for {1}. Do it today?', missedR.name, day),
        tag: 'day-reminder'
      });
      continue;
    }
    // Same wording as the mobile app's native reminder (lib/mobile.js), in the user's language.
    sendPush(user.id, {
      title: tp(lang, 'Workout day'),
      body: tp(lang, '{0} is on the plan today — let’s go!', routine ? routine.name : '🏋️'),
      tag: 'day-reminder'
    });
  }
// Checked every 10s (not 60s) — ticks aren't aligned to the top of the minute, so a 60s
// interval could sit on your target minute for up to 59s before noticing. 10s caps that at ~9s.
}, 10000).unref();

/* ---------- sessions (signed cookie) ---------- */
function sign(payload) {
  const mac = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return payload + '.' + mac;
}
function verifySig(token) {
  const i = token.lastIndexOf('.');
  if (i < 0) return null;
  const payload = token.slice(0, i), mac = token.slice(i + 1);
  const expect = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return null;
  } catch { return null; }
  return payload;
}
// Session payload is `<uid>:<expiry>:<version>`, where the version is the user's `sv` counter.
// Bumping `sv` (POST /api/logout/all) makes every cookie ever handed out for that account stop
// verifying, which is the only revocation there was before short of deleting ./data/secret and
// signing out the whole instance. Cookies minted before `sv` existed have no third field and are
// read as version 0, matching a user who has never bumped — they stay valid until they expire.
const sessionVersion = user => user.sv || 0;
function makeSession(user) {
  const exp = Date.now() + SESSION_DAYS * 86400000;
  return sign(user.id + ':' + exp + ':' + sessionVersion(user));
}
function readSession(req) {
  const cookies = Object.fromEntries((req.headers.cookie || '').split(';').map(c => {
    const i = c.indexOf('='); return i < 0 ? ['', ''] : [c.slice(0, i).trim(), c.slice(i + 1).trim()];
  }));
  const tok = cookies.gymsid;
  if (!tok) return null;
  const payload = verifySig(tok);
  if (!payload) return null;
  const [uid, exp, ver] = payload.split(':');
  if (!uid || +exp < Date.now()) return null;
  const user = db.users.find(u => u.id === uid) || null;
  if (!user) return null;
  if (user.disabled) return null;           // disabled accounts are locked out everywhere
  // Missing third field = pre-versioning cookie = version 0. Anything non-numeric is a malformed
  // payload (it still had to pass the HMAC, so this is belt-and-braces) and is refused outright.
  const claimed = ver === undefined ? 0 : Number(ver);
  if (!Number.isInteger(claimed) || claimed !== sessionVersion(user)) return null;
  return user;
}
// Guard for /api/admin/* — resolves the caller and 401/403s if they aren't an admin.
// A signed-in personal trainer (the dispatcher has already refused one whose access ran out).
function requireTrainer(req, res) {
  const user = readSession(req);
  if (!user) { json(res, 401, { error: 'not signed in' }); return null; }
  if (roleOf(user) !== 'trainer') { json(res, 403, { error: 'forbidden' }); return null; }
  return user;
}

// Who may build and send someone's routines: a trainer for its own clients, and the admin for
// accounts that have no trainer (not other trainers, not itself). Same 404 for everyone else.
function requireCoach(req, res) {
  const user = readSession(req);
  if (!user) { json(res, 401, { error: 'not signed in' }); return null; }
  if (roleOf(user) !== 'trainer' && !isAdmin(user)) { json(res, 403, { error: 'forbidden' }); return null; }
  return user;
}
const isDirectFor = (me, c) => isAdmin(me) && !c.trainerId && c.id !== me.id && roleOf(c) !== 'trainer' && !isAdmin(c);
function coachedBy(me, id) {
  const c = db.users.find(u => u.id === id);
  return c && (c.trainerId === me.id || isDirectFor(me, c)) ? c : null;
}
// The admin who sends this trainer-less account its routines, while there are any.
function directCoachOf(user) {
  if (user.trainerId) return null;
  const doc = readPtPlan(user.id);
  const by = doc && doc.bundle ? findUser(doc.by) : null;
  return by && isAdmin(by) ? by : null;
}
// Whoever this account's notes for a trainer go to: its trainer, or the admin sending its routines.
const coachIdOf = user => user.trainerId || directCoachOf(user)?.id || null;
// A workout's note for the trainer: { to, text, at }. Only the coach it was written to reads it,
// so a client who changes trainer does not hand the old notes to the new one.
const noteFor = (w, coachId) => w && w.ptNote && w.ptNote.to === coachId && typeof w.ptNote.text === 'string' && w.ptNote.text.trim() ? w.ptNote : null;
function latestNoteFor(workouts, coachId) {
  for (let i = workouts.length - 1; i >= 0; i--) {
    const n = noteFor(workouts[i], coachId);
    if (n) return { d: workouts[i].d, text: n.text.slice(0, 500), at: Number(n.at) || Date.parse(workouts[i].d) || 0 };
  }
  return null;
}

// What the admin sees about trainers and clients on a user row.
function trainerInfo(u) {
  if (u.trainerId) return { trainerId: u.trainerId, trainerName: nameOf(u.trainerId), clientPaused: !!u.clientPaused };
  if (roleOf(u) !== 'trainer') return {};
  return {
    clientCap: Number.isInteger(u.clientCap) ? u.clientCap : null,
    clients: db.users.filter(c => c.trainerId === u.id).length,
    activeClients: activeClients(db.users, u.id).length
  };
}

// 16 hex chars = 64 bits, up from 8 chars / 32 bits. /api/register/options tells a caller
// whether a code is good, so the code itself has to be the thing that isn't worth guessing; the
// per-address limit (rate-limit.js) only slows guessing down further. Codes already in
// db.json keep working — validation is an exact string compare, never a length or format check.
function newInviteCode() {
  let code;
  do { code = crypto.randomBytes(8).toString('hex').toUpperCase(); } while (db.invites.some(i => i.code === code));
  return code;
}

function requireAdmin(req, res) {
  const user = readSession(req);
  if (!user) { json(res, 401, { error: 'not signed in' }); return null; }
  if (!isAdmin(user)) { json(res, 403, { error: 'forbidden' }); return null; }
  return user;
}
function sessionCookie(user) {
  return `gymsid=${makeSession(user)}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly;${SECURE} SameSite=Lax`;
}
const clearCookie = `gymsid=; Path=/; Max-Age=0; HttpOnly;${SECURE} SameSite=Lax`;

/* ---------- challenge store (in-memory, 5 min TTL) ---------- */
const challenges = new Map(); // cid -> {challenge, name?, uid?, exp}
function putChallenge(data) {
  const cid = crypto.randomBytes(16).toString('base64url');
  challenges.set(cid, { ...data, exp: Date.now() + 5 * 60000 });
  return cid;
}
function takeChallenge(cid) {
  const c = challenges.get(cid);
  challenges.delete(cid);
  if (!c || c.exp < Date.now()) return null;
  return c;
}
setInterval(() => { for (const [k, v] of challenges) if (v.exp < Date.now()) challenges.delete(k); }, 60000).unref();

/* ---------- passkeys on an existing account (add one, or recover) ---------- */
// The WebAuthn user handle is the account id, as at sign-up, so an authenticator that already
// holds a passkey for this account replaces it instead of keeping two.
async function passkeyOptionsFor(user, exclude) {
  return generateRegistrationOptions({
    rpName: RP_NAME, rpID: RP_ID,
    userID: Buffer.from(user.id), userName: user.name, userDisplayName: user.name,
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    excludeCredentials: exclude.map(c => ({ id: c.id, transports: c.transports }))
  });
}
// The stored credential, or an error object for json().
async function verifyNewPasskey(c, body, userId) {
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: body.credential, expectedChallenge: c.challenge,
      expectedOrigin: ORIGIN, expectedRPID: RP_ID, requireUserVerification: false
    });
  } catch (e) { return { status: 400, error: 'verification failed: ' + e.message }; }
  if (!verification.verified) return { status: 400, error: 'not verified' };
  const { credential } = verification.registrationInfo;
  if (db.creds.find(x => x.id === credential.id)) return { status: 409, error: 'credential already registered' };
  return { cred: {
    id: credential.id, userId,
    publicKey: Buffer.from(credential.publicKey).toString('base64url'),
    counter: credential.counter || 0,
    transports: body.credential?.response?.transports || []
  } };
}

/* ---------- account deletion ---------- */
// Everything the person left on this server goes, files included. See account.js for the two
// records that stay (credit ledger, spent invite codes) and why.
function deleteAccount(u) {
  purgeAccount(db, u.id);
  for (const f of [stateFile(u.id), ptPlanFile(u.id), ptDraftFile(u.id), ptTemplatesFile(u.id)]) { try { fs.unlinkSync(f); } catch {} }
  coachJobs.clearUser(u.id);
  presence.delete(u.id);
  cancelRestTimer(u.id);
  saveDb();
  console.log('account deleted', u.id);
}

/* ---------- helpers ---------- */
function json(res, code, obj, extraHeaders) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(extraHeaders || {}) });
  res.end(body);
}
// Errors carry the HTTP status the dispatcher answers with. An oversized body is drained
// (up to 4x the limit) before replying: destroying the socket mid-upload meant the client
// saw a connection reset instead of a 413 it could act on.
const httpError = (status, message) => Object.assign(new Error(message), { status });
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0, tooBig = false; const chunks = [];
    req.on('data', d => {
      size += d.length;
      if (size > MAX_BODY * 4) { reject(httpError(413, 'body too large')); req.destroy(); return; }
      if (size > MAX_BODY) { tooBig = true; chunks.length = 0; return; }
      chunks.push(d);
    });
    req.on('end', () => {
      if (tooBig) return reject(httpError(413, 'body too large'));
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(httpError(400, 'bad json')); }
    });
    req.on('error', reject);
  });
}
const b64uToBuf = s => Buffer.from(s, 'base64url');

/* ---------- live presence (in-memory) ---------- */
// Clients heartbeat /api/activity while a workout is on screen; the admin dashboard reads who's
// live. Purely ephemeral — never persisted. Expires shortly after the last ping.
const presence = new Map();               // uid -> { name, exIdx, exTotal, setsDone, setsTotal, startedAt, updatedAt }
const PRESENCE_TTL = 70000;               // ~3.5× the 20s client heartbeat
function livePresence(uid) {
  const p = presence.get(uid);
  if (!p) return null;
  if (Date.now() - p.updatedAt > PRESENCE_TTL) { presence.delete(uid); return null; }
  return p;
}
setInterval(() => { for (const [k, v] of presence) if (Date.now() - v.updatedAt > PRESENCE_TTL) presence.delete(k); }, 30000).unref();

/* ---------- routes ---------- */
const routes = {
  'GET /api/health': async (req, res) => json(res, 200, { ok: true, users: db.users.length }),

  // Public config the login screen needs before anyone is signed in. `coach` is absent unless
  // the instance has both switched the Coach on and successfully connected a provider — the
  // single flag every piece of Coach UI hangs off, so an unconfigured instance is byte-for-byte
  // the app it was before the feature existed.
  'GET /api/config': async (req, res) => {
    // Signed-in admins see the Coach on an admin-only instance; everyone else does not.
    const coach = coachConfig.publicConfig(isAdmin(readSession(req)));
    json(res, 200, { invite_only: INVITE_ONLY, ...(coach ? { coach } : {}) });
  },

  'GET /api/me': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    json(res, 200, { user: userJson(user) });
  },

  'POST /api/register/options': async (req, res) => {
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 40);
    if (!name) return json(res, 400, { error: 'name required' });
    const code = String(body.code || '').trim().toUpperCase();
    const inv = code ? db.invites.find(i => i.code === code && !i.usedBy && !i.revoked) : null;
    if (INVITE_ONLY && !inv) return json(res, 403, { error: 'a valid invite code is required' });
    const full = inv && inv.trainerId && cannotTakeClient(findUser(inv.trainerId), db.users);
    if (full) return json(res, 403, { error: 'this code cannot be used right now: ' + full + ' — ask your trainer' });
    const uid = crypto.randomBytes(12).toString('base64url');
    const options = await generateRegistrationOptions({
      rpName: RP_NAME, rpID: RP_ID,
      userID: Buffer.from(uid), userName: name, userDisplayName: name,
      attestationType: 'none',
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
      excludeCredentials: []
    });
    const cid = putChallenge({ challenge: options.challenge, name, uid, code });
    json(res, 200, { cid, options });
  },

  'POST /api/register/verify': async (req, res) => {
    const body = await readBody(req);
    const c = takeChallenge(body.cid);
    if (!c || !c.uid) return json(res, 400, { error: 'challenge expired — try again' });
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: body.credential,
        expectedChallenge: c.challenge,
        expectedOrigin: ORIGIN,
        expectedRPID: RP_ID,
        requireUserVerification: false
      });
    } catch (e) { return json(res, 400, { error: 'verification failed: ' + e.message }); }
    if (!verification.verified) return json(res, 400, { error: 'not verified' });
    const { credential } = verification.registrationInfo;
    if (db.creds.find(x => x.id === credential.id)) return json(res, 409, { error: 'credential already registered' });
    // Re-check the invite at the last moment (it may have been used/revoked since options), then burn it.
    // A valid code is honoured on an open instance too: it is how an account gets its role and time.
    const invite = c.code ? db.invites.find(i => i.code === c.code && !i.usedBy && !i.revoked) || null : null;
    if (INVITE_ONLY && !invite) return json(res, 403, { error: 'invite code is no longer valid — ask for a new one' });
    const full = invite && invite.trainerId && cannotTakeClient(findUser(invite.trainerId), db.users);
    if (full) return json(res, 403, { error: 'this code cannot be used right now: ' + full + ' — ask your trainer' });
    const user = { id: c.uid, name: c.name, created: new Date().toISOString() };
    if (invite) {
      user.invitedBy = invite.code; invite.usedBy = user.id; invite.usedAt = user.created;
      const entry = applyInvite(user, invite);   // role and starting time, see access.js
      if (entry) db.grants.push(entry);
    }
    db.users.push(user);
    db.creds.push({
      id: credential.id, userId: user.id,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter || 0,
      transports: body.credential?.response?.transports || []
    });
    saveDb();
    json(res, 200, { user: userJson(user) }, { 'Set-Cookie': sessionCookie(user) });
  },

  'POST /api/login/options': async (req, res) => {
    const options = await generateAuthenticationOptions({
      rpID: RP_ID, userVerification: 'preferred', allowCredentials: []
    });
    const cid = putChallenge({ challenge: options.challenge });
    json(res, 200, { cid, options });
  },

  'POST /api/login/verify': async (req, res) => {
    const body = await readBody(req);
    const c = takeChallenge(body.cid);
    if (!c) return json(res, 400, { error: 'challenge expired — try again' });
    const cred = db.creds.find(x => x.id === body.credential?.id);
    if (!cred) return json(res, 404, { error: 'unknown passkey — create a profile first' });
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: body.credential,
        expectedChallenge: c.challenge,
        expectedOrigin: ORIGIN,
        expectedRPID: RP_ID,
        requireUserVerification: false,
        credential: {
          id: cred.id,
          publicKey: b64uToBuf(cred.publicKey),
          counter: cred.counter,
          transports: cred.transports
        }
      });
    } catch (e) { return json(res, 400, { error: 'verification failed: ' + e.message }); }
    if (!verification.verified) return json(res, 400, { error: 'not verified' });
    cred.counter = verification.authenticationInfo.newCounter;
    saveDb();
    const user = db.users.find(u => u.id === cred.userId);
    if (!user) return json(res, 500, { error: 'user missing' });
    if (user.disabled) return json(res, 403, { error: 'this account has been disabled' });
    json(res, 200, { user: userJson(user) }, { 'Set-Cookie': sessionCookie(user) });
  },

  'POST /api/logout': async (req, res) => json(res, 200, { ok: true }, { 'Set-Cookie': clearCookie }),

  // "Sign out everywhere" — bumps this user's session version, which invalidates every cookie
  // ever issued for the account, on every device, including a copy someone else walked off with.
  // The caller's own cookie is cleared here too, so the browser doing it doesn't sit on a token
  // it no longer accepts. Passkeys are untouched: signing back in works immediately.
  'POST /api/logout/all': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    user.sv = sessionVersion(user) + 1;
    saveDb();
    json(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
  },

  // Delete my account. The name typed back is the confirmation; open even when access ran out,
  // because leaving must always be possible.
  'POST /api/me/delete': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    const body = await readBody(req);
    if (!nameMatches(user, body.confirm)) return json(res, 400, { error: 'type your profile name to confirm', code: 'confirm' });
    const why = deleteBlocker(user, db.users, isAdmin);
    if (why) return json(res, 409, why);
    deleteAccount(user);
    json(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
  },

  // Add a passkey to the signed-in account: another device, or a phone through the browser's
  // "use a phone" QR code. Existing passkeys stay.
  'POST /api/me/passkey/options': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    const mine = db.creds.filter(c => c.userId === user.id);
    if (mine.length >= MAX_PASSKEYS) return json(res, 409, { error: 'too many passkeys on this account', code: 'too_many' });
    const options = await passkeyOptionsFor(user, mine);
    json(res, 200, { cid: putChallenge({ challenge: options.challenge, addTo: user.id }), options });
  },

  'POST /api/me/passkey/verify': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    const body = await readBody(req);
    const c = takeChallenge(body.cid);
    if (!c || c.addTo !== user.id) return json(res, 400, { error: 'challenge expired — try again' });
    const r = await verifyNewPasskey(c, body, user.id);
    if (r.error) return json(res, r.status, { error: r.error });
    db.creds.push(r.cred);
    saveDb();
    json(res, 200, { ok: true, passkeys: db.creds.filter(x => x.userId === user.id).length });
  },

  // Recovery with a one-time code from the admin or the trainer. Options names the account so
  // the person can see it is theirs before creating the passkey.
  'POST /api/recover/options': async (req, res) => {
    const body = await readBody(req);
    const entry = findRecovery(db, body.code);
    const user = entry && findUser(entry.userId);
    if (!user || user.disabled) return json(res, 404, { error: 'this recovery code is not valid — ask for a new one', code: 'bad_code' });
    const options = await passkeyOptionsFor(user, []);
    json(res, 200, { cid: putChallenge({ challenge: options.challenge, recover: entry.code }), options, name: user.name });
  },

  'POST /api/recover/verify': async (req, res) => {
    const body = await readBody(req);
    const c = takeChallenge(body.cid);
    if (!c || !c.recover) return json(res, 400, { error: 'challenge expired — try again' });
    const entry = findRecovery(db, c.recover);   // still valid now, not only when options ran
    const user = entry && findUser(entry.userId);
    if (!user || user.disabled) return json(res, 404, { error: 'this recovery code is not valid — ask for a new one', code: 'bad_code' });
    const r = await verifyNewPasskey(c, body, user.id);
    if (r.error) return json(res, r.status, { error: r.error });
    completeRecovery(db, entry, user, r.cred);
    saveDb();
    console.log('account recovered', user.id, 'code by', entry.createdBy);
    json(res, 200, { user: userJson(user) }, { 'Set-Cookie': sessionCookie(user) });
  },

  'GET /api/data': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    try {
      const state = JSON.parse(fs.readFileSync(stateFile(user.id), 'utf8'));
      json(res, 200, { state });
    } catch { json(res, 200, { state: null }); }
  },

  'PUT /api/data': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    const body = await readBody(req);
    if (!body.state || typeof body.state !== 'object') return json(res, 400, { error: 'state required' });
    delete body.state.active;              // in-progress workouts stay device-local
    // Optimistic concurrency. Each save bumps the state's revision (_rev). A client says which
    // revision its copy is based on (`base`); if the server has moved on since (another device,
    // or this one was offline), the save is refused with the server's copy so the client can
    // merge the two (frontend/src/lib/sync-merge.js) and save again. Before this, the last save
    // simply replaced everything and a workout logged on another device could vanish.
    // A client that sends no `base` (an app version from before this) is accepted as before.
    // readState → atomicWrite runs with no await in between, so two saves cannot interleave.
    const cur = readState(user.id);
    const rev = cur && Number.isInteger(cur._rev) ? cur._rev : 0;
    if ('base' in body && cur && body.base !== rev) return json(res, 409, { error: 'conflict', code: 'conflict', rev, state: cur });
    body.state._rev = rev + 1;
    atomicWrite(stateFile(user.id), JSON.stringify(body.state));
    json(res, 200, { ok: true, ts: body.state._ts || null, rev: body.state._rev });
    notifyNewNote(user, cur, body.state);
  },

  'GET /api/push/public-key': async (req, res) => json(res, 200, { key: vapid.publicKey }),

  'POST /api/push/subscribe': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    const body = await readBody(req);
    const sub = body.subscription;
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return json(res, 400, { error: 'invalid subscription' });
    db.subs = db.subs.filter(s => s.endpoint !== sub.endpoint);
    db.subs.push({ userId: user.id, endpoint: sub.endpoint, keys: sub.keys, created: new Date().toISOString() });
    saveDb();
    json(res, 200, { ok: true });
  },

  'POST /api/push/unsubscribe': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    const body = await readBody(req);
    db.subs = db.subs.filter(s => !(s.userId === user.id && s.endpoint === body.endpoint));
    saveDb();
    json(res, 200, { ok: true });
  },

  'POST /api/push/test': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    await sendPush(user.id, { title: 'G-Gym', body: tp(langOf(user.id), 'Test notification — this is what alerts look like.'), tag: 'test' });
    json(res, 200, { ok: true });
  },

  'POST /api/push/rest-timer': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    const body = await readBody(req);
    const sec = Math.max(1, Math.min(3600, Math.round(+body.seconds || 0)));
    if (!sec) return json(res, 400, { error: 'seconds required' });
    scheduleRestTimer(user.id, sec);
    json(res, 200, { ok: true });
  },

  'POST /api/push/rest-timer/cancel': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    cancelRestTimer(user.id);
    json(res, 200, { ok: true });
  },

  // Live-workout heartbeat: client pings while a workout is on screen; { active:false } drops it.
  'POST /api/activity': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    const body = await readBody(req);
    if (body.active) {
      presence.set(user.id, {
        name: String(body.name || '').slice(0, 60),
        exIdx: +body.exIdx || 0, exTotal: +body.exTotal || 0,
        setsDone: +body.setsDone || 0, setsTotal: +body.setsTotal || 0,
        startedAt: +body.startedAt || Date.now(),
        updatedAt: Date.now()
      });
    } else presence.delete(user.id);
    json(res, 200, { ok: true });
  },

  /* ---------- admin dashboard ---------- */
  // One row per user, cheap enough for a personal instance (reads each state file once).
  'GET /api/admin/users': async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const users = db.users.map(u => {
      const S = readState(u.id) || {};
      const workouts = S.workouts || [];
      const last = workouts[workouts.length - 1];
      return {
        id: u.id, name: u.name, created: u.created || null,
        disabled: !!u.disabled, admin: isAdmin(u), invitedBy: u.invitedBy || null,
        role: roleOf(u), access: accessNow(u), credits: creditTotal(db.grants, u.id),
        ...trainerInfo(u),
        workouts: workouts.length,
        lastWorkout: last ? last.d : null,
        lastSync: S._ts || null,
        hasPush: db.subs.some(s => s.userId === u.id),
        live: livePresence(u.id)
      };
    });
    json(res, 200, { users, invite_only: INVITE_ONLY, now: Date.now(), credits: creditTotal(db.grants), backup: backupStatus() });
  },

  // Drill-down: full workout history + body-weight log for one user.
  'GET /api/admin/user': async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const id = new URL(req.url, 'http://x').searchParams.get('id');
    const u = db.users.find(x => x.id === id);
    if (!u) return json(res, 404, { error: 'no such user' });
    const S = readState(u.id) || {};
    json(res, 200, {
      user: { id: u.id, name: u.name, created: u.created || null, disabled: !!u.disabled, admin: isAdmin(u), invitedBy: u.invitedBy || null, role: roleOf(u), access: accessNow(u), ...trainerInfo(u) },
      clients: roleOf(u) === 'trainer' ? db.users.filter(c => c.trainerId === u.id).map(c => ({ id: c.id, name: c.name, paused: !!c.clientPaused, disabled: !!c.disabled })) : [],
      grants: db.grants.filter(g => g.userId === u.id).slice().reverse(),
      credits: creditTotal(db.grants, u.id),
      passkeys: db.creds.filter(c => c.userId === u.id).length,
      recovery: (rc => rc ? { code: rc.code, expires: rc.expires } : null)(db.recovery.find(r => r.userId === u.id && Date.parse(r.expires) > Date.now())),
      canDelete: !deleteBlocker(u, db.users, isAdmin),
      unit: S.unit || 'kg',
      lastSync: S._ts || null,
      routines: (S.routines || []).map(r => ({ id: r.id, name: r.name, emoji: r.emoji, count: (r.ex || []).length })),
      bodyweight: S.bodyweight || [],
      workouts: (S.workouts || []).slice().reverse()   // newest first for display
    });
  },

  'POST /api/admin/user/disable': async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const body = await readBody(req);
    const u = db.users.find(x => x.id === body.id);
    if (!u) return json(res, 404, { error: 'no such user' });
    if (isAdmin(u)) return json(res, 400, { error: 'cannot disable an admin' });
    u.disabled = !!body.disabled;
    if (u.disabled) presence.delete(u.id);   // drop them off "training now" at once
    saveDb();
    json(res, 200, { ok: true, id: u.id, disabled: u.disabled });
  },

  // Credits: give an account 1/3/6/12/24 months or unlimited access. The credit cost follows the
  // account's role (access.js); every grant lands in the ledger.
  'POST /api/admin/user/grant': async (req, res) => {
    const admin = requireAdmin(req, res); if (!admin) return;
    const body = await readBody(req);
    const u = db.users.find(x => x.id === body.id);
    if (!u) return json(res, 404, { error: 'no such user' });
    if (isAdmin(u)) return json(res, 400, { error: 'admins do not need access time' });
    if (u.trainerId) return json(res, 400, { error: "a trainer's client gets its access from the trainer — detach it first" });
    const entry = grant(u, body.months, { by: admin.id, note: body.note });
    db.grants.push(entry);
    saveDb();
    json(res, 200, { ok: true, grant: entry, access: accessOf(u), credits: creditTotal(db.grants, u.id) });
  },

  'POST /api/admin/grants/undo': async (req, res) => {
    const admin = requireAdmin(req, res); if (!admin) return;
    const body = await readBody(req);
    const u = db.users.find(x => x.id === body.userId);
    if (!u) return json(res, 404, { error: 'no such user' });
    const entry = undoGrant(u, db.grants, body.id, { by: admin.id });
    saveDb();
    json(res, 200, { ok: true, grant: entry, access: accessOf(u), credits: creditTotal(db.grants, u.id) });
  },

  // Role changes apply to future grants only: credits already given stay at the price they had.
  'POST /api/admin/user/role': async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const body = await readBody(req);
    const u = db.users.find(x => x.id === body.id);
    if (!u) return json(res, 404, { error: 'no such user' });
    if (!validRole(body.role)) return json(res, 400, { error: 'role must be user or trainer' });
    if (u.trainerId) return json(res, 400, { error: "a trainer's client cannot change role — detach it first" });
    const clients = db.users.filter(c => c.trainerId === u.id).length;
    if (body.role === 'user' && clients) return json(res, 409, { error: 'this trainer still has ' + clients + ' client(s)' });
    if (body.role === 'user') { delete u.role; delete u.clientCap; }
    else { u.role = body.role; if (directCoachOf(u)) { dropPtPlan(u.id); delete u.shareBody; } }
    saveDb();
    json(res, 200, { ok: true, id: u.id, role: roleOf(u) });
  },

  // How many active clients a trainer may have. null = no limit (the default).
  'POST /api/admin/user/client-cap': async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const body = await readBody(req);
    const u = db.users.find(x => x.id === body.id);
    if (!u) return json(res, 404, { error: 'no such user' });
    if (roleOf(u) !== 'trainer') return json(res, 400, { error: 'only a trainer has clients' });
    if (body.cap === null) delete u.clientCap;
    else if (Number.isInteger(body.cap) && body.cap >= 0 && body.cap <= 10000) u.clientCap = body.cap;
    else return json(res, 400, { error: 'cap must be a whole number from 0 to 10000, or null' });
    saveDb();
    json(res, 200, { ok: true, id: u.id, ...trainerInfo(u) });
  },

  // Take a client away from its trainer: it becomes a normal account with no time of its own.
  'POST /api/admin/user/detach': async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const body = await readBody(req);
    const u = db.users.find(x => x.id === body.id);
    if (!u) return json(res, 404, { error: 'no such user' });
    leaveTrainer(u);
    dropPtPlan(u.id);
    saveDb();
    json(res, 200, { ok: true, id: u.id, access: accessNow(u) });
  },

  'POST /api/admin/user/delete': async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const body = await readBody(req);
    const u = db.users.find(x => x.id === body.id);
    if (!u) return json(res, 404, { error: 'no such user' });
    const why = deleteBlocker(u, db.users, isAdmin);
    if (why) return json(res, 409, why);
    deleteAccount(u);
    json(res, 200, { ok: true });
  },

  // A one-time code that lets the person register a new passkey on this account.
  'POST /api/admin/user/recovery': async (req, res) => {
    const admin = requireAdmin(req, res); if (!admin) return;
    const body = await readBody(req);
    const u = db.users.find(x => x.id === body.id);
    if (!u) return json(res, 404, { error: 'no such user' });
    if (u.disabled) return json(res, 400, { error: 'this account is disabled — enable it first' });
    const entry = createRecovery(db, u.id, admin.id);
    saveDb();
    json(res, 200, { recovery: { code: entry.code, expires: entry.expires } });
  },

  'GET /api/admin/invites': async (req, res) => {
    if (!requireAdmin(req, res)) return;
    // resolve usedBy uid → name for display
    const invites = db.invites.map(i => ({
      ...i, usedByName: i.usedBy ? (db.users.find(u => u.id === i.usedBy) || {}).name || null : null,
      ...(i.trainerId ? { trainerName: nameOf(i.trainerId) } : {})
    }));
    json(res, 200, { invites, invite_only: INVITE_ONLY });
  },

  'POST /api/admin/invites/new': async (req, res) => {
    const admin = requireAdmin(req, res); if (!admin) return;
    const body = await readBody(req);
    const invite = { code: newInviteCode(), note: String(body.note || '').slice(0, 60), createdBy: admin.id, created: new Date().toISOString() };
    // What the new account starts with: a role, and months of access (0 = locked until a grant).
    if (body.role != null) {
      if (!validRole(body.role)) return json(res, 400, { error: 'role must be user or trainer' });
      invite.role = body.role;
    }
    if (body.months != null) {
      if (body.months !== 0 && !validStep(body.months)) return json(res, 400, { error: 'months must be 0, 1, 3, 6, 12, 24 or unlimited' });
      invite.months = body.months;
    }
    db.invites.push(invite);
    saveDb();
    json(res, 200, { invite });
  },

  'POST /api/admin/invites/revoke': async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const body = await readBody(req);
    const inv = db.invites.find(i => i.code === String(body.code || '').toUpperCase());
    if (!inv) return json(res, 404, { error: 'no such code' });
    if (inv.usedBy) return json(res, 400, { error: 'already used — cannot revoke' });
    db.invites = db.invites.filter(i => i.code !== inv.code);
    saveDb();
    json(res, 200, { ok: true });
  },

  /* ---------- personal trainer ---------- */
  // A trainer sees and manages only the clients that signed up with one of its own codes. Another
  // trainer's client answers 404, the same as an account that does not exist.
  'GET /api/trainer': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    const trainer = roleOf(me) === 'trainer';
    const clients = db.users.filter(u => u.trainerId === me.id || isDirectFor(me, u)).map(u => {
      const S = readState(u.id) || {};
      const workouts = S.workouts || [];
      const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      return {
        id: u.id, name: u.name, created: u.created || null, paused: !!u.clientPaused, disabled: !!u.disabled,
        workouts: workouts.length, lastWorkout: workouts.length ? workouts[workouts.length - 1].d : null,
        last30: workouts.filter(w => w.d >= since).length, hasPlan: !!readPtPlan(u.id)?.bundle,
        stalled: stalledLifts(workouts, new Date().toISOString().slice(0, 10)).length,
        ...(u.trainerId ? {} : { direct: true }),
        ...noteRow(workouts, me, u.id)
      };
    });
    const invites = trainer ? db.invites.filter(i => i.trainerId === me.id && !i.usedBy).map(i => ({ code: i.code, created: i.created })) : [];
    json(res, 200, { clients, invites, trainer, cap: Number.isInteger(me.clientCap) ? me.clientCap : null, active: activeClients(db.users, me.id).length, access: accessNow(me) });
  },

  'POST /api/trainer/invites/new': async (req, res) => {
    const me = requireTrainer(req, res); if (!me) return;
    const why = cannotTakeClient(me, db.users);
    if (why) return json(res, 409, { error: why, code: 'client_limit' });
    if (db.invites.filter(i => i.trainerId === me.id && !i.usedBy).length >= 20)
      return json(res, 409, { error: 'too many unused codes — revoke some first', code: 'too_many_codes' });
    const invite = { code: newInviteCode(), note: '', createdBy: me.id, trainerId: me.id, created: new Date().toISOString() };
    db.invites.push(invite);
    saveDb();
    json(res, 200, { invite: { code: invite.code, created: invite.created } });
  },

  'POST /api/trainer/invites/revoke': async (req, res) => {
    const me = requireTrainer(req, res); if (!me) return;
    const body = await readBody(req);
    const inv = db.invites.find(i => i.code === String(body.code || '').toUpperCase() && i.trainerId === me.id);
    if (!inv) return json(res, 404, { error: 'no such code' });
    if (inv.usedBy) return json(res, 400, { error: 'already used — cannot revoke' });
    db.invites = db.invites.filter(i => i.code !== inv.code);
    saveDb();
    json(res, 200, { ok: true });
  },

  // Pause or resume a client. A paused client keeps its data and does not count toward the limit.
  'POST /api/trainer/client/pause': async (req, res) => {
    const me = requireTrainer(req, res); if (!me) return;
    const body = await readBody(req);
    const c = db.users.find(u => u.id === body.id && u.trainerId === me.id);
    if (!c) return json(res, 404, { error: 'no such client' });
    if (body.paused) { c.clientPaused = true; presence.delete(c.id); }
    else if (c.clientPaused) {
      const cap = me.clientCap;
      if (Number.isInteger(cap) && activeClients(db.users, me.id).length >= cap)
        return json(res, 409, { error: 'client limit reached (' + cap + ')', code: 'client_limit' });
      delete c.clientPaused;
    }
    saveDb();
    json(res, 200, { ok: true, id: c.id, paused: !!c.clientPaused });
  },


  // Routines assigned to one client. Assigning replaces the whole set (the trainer's version
  // wins on the client, see trainer-plan.js); clearing removes them from the client's app.
  'GET /api/trainer/client/plan': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    const id = new URL(req.url, 'http://x').searchParams.get('id');
    const c = coachedBy(me, id);
    if (!c) return json(res, 404, { error: 'no such client' });
    const doc = readPtPlan(c.id);
    json(res, 200, { plan: ptPlanSummary(doc), routineIds: doc && doc.bundle ? doc.bundle.routines.map(r => r.id) : [], hasWeek: !!(doc && doc.bundle && Object.keys(doc.bundle.week).length) });
  },

  'PUT /api/trainer/client/plan': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    const body = await readBody(req);
    const c = coachedBy(me, body.id);
    if (!c) return json(res, 404, { error: 'no such client' });
    const doc = writePtPlan(c.id, me.id, validatePlanBundle(body.bundle));
    try { fs.unlinkSync(ptDraftFile(c.id)); } catch {}
    notifyClientPlan(c, me, true);
    json(res, 200, { plan: ptPlanSummary(doc) });
  },

  'POST /api/trainer/client/plan/clear': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    const body = await readBody(req);
    const c = coachedBy(me, body.id);
    if (!c) return json(res, 404, { error: 'no such client' });
    if (readPtPlan(c.id)?.bundle) { writePtPlan(c.id, me.id, null); notifyClientPlan(c, me, false); }
    json(res, 200, { plan: null });
  },

  // The editor of one client's routines: the trainer's draft, if any, and what was last sent.
  'GET /api/trainer/client/draft': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    const id = new URL(req.url, 'http://x').searchParams.get('id');
    const c = coachedBy(me, id);
    if (!c) return json(res, 404, { error: 'no such client' });
    const d = readPtDraft(c.id, me.id);
    const sent = readPtPlan(c.id);
    json(res, 200, {
      draft: d ? { updatedAt: d.updatedAt, bundle: d.bundle } : null,
      sent: sent && sent.bundle ? { version: sent.version, updatedAt: sent.updatedAt, bundle: sent.bundle } : null
    });
  },

  'PUT /api/trainer/client/draft': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    const body = await readBody(req);
    const c = coachedBy(me, body.id);
    if (!c) return json(res, 404, { error: 'no such client' });
    const doc = { trainerId: me.id, updatedAt: new Date().toISOString(), bundle: validatePlanBundle(body.bundle, { draft: true }) };
    atomicWrite(ptDraftFile(c.id), JSON.stringify(doc));
    json(res, 200, { draft: { updatedAt: doc.updatedAt } });
  },

  'POST /api/trainer/client/draft/clear': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    const body = await readBody(req);
    const c = coachedBy(me, body.id);
    if (!c) return json(res, 404, { error: 'no such client' });
    if (readPtDraft(c.id, me.id)) { try { fs.unlinkSync(ptDraftFile(c.id)); } catch {} }
    json(res, 200, { draft: null });
  },

  'GET /api/trainer/templates': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    json(res, 200, { templates: readTemplates(me.id) });
  },

  // Save a template: a new one, or (with the id of one) replace it.
  'PUT /api/trainer/templates': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 80);
    if (!name) return json(res, 400, { error: 'a template needs a name' });
    const bundle = validatePlanBundle(body.bundle);
    const list = readTemplates(me.id);
    const now = new Date().toISOString();
    let tpl = typeof body.id === 'string' ? list.find(x => x.id === body.id) : null;
    if (tpl) Object.assign(tpl, { name, bundle: { ...bundle, name }, updatedAt: now });
    else {
      if (list.length >= TEMPLATE_MAX) return json(res, 409, { error: 'at most ' + TEMPLATE_MAX + ' templates — delete one first', code: 'too_many_templates' });
      tpl = { id: crypto.randomBytes(6).toString('hex'), name, updatedAt: now, bundle: { ...bundle, name } };
      list.push(tpl);
    }
    atomicWrite(ptTemplatesFile(me.id), JSON.stringify(list));
    json(res, 200, { template: tpl });
  },

  'POST /api/trainer/templates/delete': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    const body = await readBody(req);
    const list = readTemplates(me.id);
    const next = list.filter(x => x.id !== body.id);
    if (next.length === list.length) return json(res, 404, { error: 'no such template' });
    atomicWrite(ptTemplatesFile(me.id), JSON.stringify(next));
    json(res, 200, { ok: true });
  },

  // The signed-in client's routines from its trainer: the full bundle, for the app to merge.
  // client: false tells an app that held a trainer's routines that they are now its own.
  'GET /api/me/plan': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    if (!user.trainerId) {
      // No trainer: routines can still come from the admin, sent and removed like a trainer's.
      const doc = readPtPlan(user.id);
      const by = doc ? findUser(doc.by) : null;
      if (!by || !isAdmin(by)) return json(res, 200, { client: false, plan: null });
      return json(res, 200, { client: true, plan: doc.bundle ? { version: doc.version, updatedAt: doc.updatedAt, byName: by.name, bundle: doc.bundle } : null });
    }
    const doc = readPtPlan(user.id);
    json(res, 200, {
      client: true,
      plan: doc ? { version: doc.version, updatedAt: doc.updatedAt, byName: nameOf(user.trainerId), bundle: doc.bundle } : null
    });
  },

  // The coach has read a client's notes: the list stops flagging them until a newer one comes.
  'POST /api/trainer/client/notes-seen': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    const body = await readBody(req);
    const c = coachedBy(me, body.id);
    if (!c) return json(res, 404, { error: 'no such client' });
    me.notesSeen = { ...(me.notesSeen || {}), [c.id]: Date.now() };
    saveDb();
    json(res, 200, { ok: true });
  },

  // A client's training history, for its trainer: workouts only, unless the client agreed to
  // share body weight and measurements too. Personal notes never leave the account.
  'GET /api/trainer/client/progress': async (req, res) => {
    const me = requireCoach(req, res); if (!me) return;
    const id = new URL(req.url, 'http://x').searchParams.get('id');
    const c = coachedBy(me, id);
    if (!c) return json(res, 404, { error: 'no such client' });
    json(res, 200, clientProgress(readState(c.id) || {}, !!c.shareBody, me.id));
  },

  // The client's consent to show body weight and measurements to its trainer. Open while locked:
  // withdrawing consent must always be possible.
  'POST /api/me/share-body': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    if (!user.trainerId && !directCoachOf(user)) return json(res, 400, { error: 'this account has no trainer' });
    const body = await readBody(req);
    if (body.on === true) user.shareBody = true; else delete user.shareBody;
    saveDb();
    json(res, 200, { user: userJson(user) });
  },

  // A client may leave its trainer at any time, even while suspended. It becomes a normal
  // account with no time of its own (locked until the admin gives it some); its data stays.
  'POST /api/me/leave-trainer': async (req, res) => {
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'not signed in' });
    leaveTrainer(user);
    dropPtPlan(user.id);
    presence.delete(user.id);
    saveDb();
    json(res, 200, { user: userJson(user) });
  },

  /* ---------- AI Coach ---------- */
  // Routes live in coach/routes.js and are handed the helpers above rather than importing
  // them: they are closures over db and SECRET, and passing them in keeps that module free of
  // a cycle. Every one of them is inert while the feature is unconfigured.
  ...coachRoutes({ json, readBody, readSession, requireAdmin, isAdmin })
};

/* ---------- personal trainer: progress, notifications ---------- */
const PROGRESS_WORKOUTS = 200;
// What a trainer may read of a client's state. Whitelisted field by field so nothing new in the
// state (notes, settings, Coach data) reaches the trainer by accident; the body weight logged
// with a workout counts as body data and follows the client's consent.
function clientProgress(S, shareBody, coachId) {
  const workouts = (S.workouts || []).slice(-PROGRESS_WORKOUTS).map(w => ({
    id: w.id, d: w.d, start: w.start, end: w.end, name: w.name || '',
    entries: (w.entries || []).map(e => ({
      id: e.id, ...(e.topW ? { topW: e.topW } : {}),
      sets: (e.sets || []).map(x => {
        const o = {};
        for (const k of ['w', 'r', 'sec', 'min', 'speed', 'done', 'rir', 'rpe', 't']) if (x[k] !== undefined) o[k] = x[k];
        return o;
      })
    })),
    ...(shareBody && w.bw ? { bw: w.bw } : {}),
    ...(noteFor(w, coachId) ? { ptNote: { text: w.ptNote.text.slice(0, 500), at: Number(w.ptNote.at) || null } } : {})
  }));
  const used = new Set(workouts.flatMap(w => w.entries.map(e => e.id)));
  return {
    unit: S.unit === 'lb' ? 'lb' : 'kg',
    total: (S.workouts || []).length,
    workouts,
    customEx: (S.customEx || []).filter(x => used.has(x.id)).map(x => ({ id: x.id, name: x.name, bp: x.bp })),
    shareBody,
    body: shareBody ? { bodyweight: S.bodyweight || [], measures: S.measures || [] } : null
  };
}

// The client list's view of a client's notes to this coach: the latest, and whether it is unread.
function noteRow(workouts, me, clientId) {
  const note = latestNoteFor(workouts, me.id);
  if (!note) return {};
  return { note, noteUnread: note.at > ((me.notesSeen || {})[clientId] || 0) };
}

// A save that adds (or rewrites) a note for the coach: tell the coach, once per save.
function notifyNewNote(user, before, after) {
  const coachId = coachIdOf(user);
  const coach = coachId && findUser(coachId);
  if (!coach || coach.disabled) return;
  const old = new Map(((before && before.workouts) || []).map(w => [w.id, noteFor(w, coachId)?.text]));
  const fresh = (after.workouts || []).find(w => { const n = noteFor(w, coachId); return n && old.get(w.id) !== n.text; });
  if (!fresh) return;
  const lang = langOf(coach.id);
  sendPush(coach.id, { title: tp(lang, '{0} left you a note', user.name), body: fresh.ptNote.text.slice(0, 140), tag: 'client-note-' + user.id, url: '#/trainer/' + encodeURIComponent(user.id) });
}

function notifyClientPlan(client, trainer, updated) {
  if (isLocked(client)) return;
  const lang = langOf(client.id);
  sendPush(client.id, updated
    ? { title: tp(lang, '{0} updated your routines', trainer.name), body: tp(lang, 'Open the app to see them.'), tag: 'trainer-plan', url: '#/plan' }
    : { title: client.trainerId ? tp(lang, 'Your trainer removed the routines they had assigned you.') : tp(lang, '{0} removed the routines they had sent you.', trainer.name), body: '', tag: 'trainer-plan', url: '#/plan' });
}

// A date in the recipient's language, e.g. "22 dicembre 2026". Node ships full ICU.
function fmtDateFor(lang, iso) {
  try { return new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' }); }
  catch { return iso.slice(0, 10); }
}

// Access running out: one notice a week before the end, one in the last day, and for a trainer
// one when its time has ended while its clients are still in their grace days. Sent between 9:00
// and 21:00 in the user's time zone (the one their reminder uses; UTC when they never set one).
function expiryNotices(now = Date.now()) {
  for (const user of db.users) {
    if (isAdmin(user) || !db.subs.some(s => s.userId === user.id)) continue;
    const n = expiryNotice(user, now);
    if (!n || user.expiryNotice === n.key) continue;
    if (n.stage === 'grace' && !activeClients(db.users, user.id).length) continue;
    const S = readState(user.id) || {};
    const local = userNow(S.reminder?.tz || 'UTC');
    const hour = local ? Number(local.hhmm.slice(0, 2)) : 12;
    if (hour < 9 || hour >= 21) continue;
    user.expiryNotice = n.key;
    saveDb();
    const lang = S.lang || 'en';
    sendPush(user.id, n.stage === 'grace'
      ? { title: tp(lang, 'Your access has ended'), body: tp(lang, 'Your clients can train until {0}. Renew to keep them active.', fmtDateFor(lang, n.date)), tag: 'access', url: '#/settings' }
      : { title: tp(lang, 'Your access ends soon'), body: tp(lang, 'Your access ends on {0}. Ask the administrator to renew it.', fmtDateFor(lang, n.date)), tag: 'access', url: '#/settings' });
  }
}
setInterval(expiryNotices, 10 * 60000).unref();
setTimeout(expiryNotices, 30000).unref();   // and soon after a restart, rather than up to 10 min later

/* ---------- Coach: boot recovery, notifications, scheduled reviews ---------- */
// A job that was running when the process died is not coming back; say so rather than leaving
// a spinner that never resolves.
coachJobs.recoverOnBoot();
// A ready proposal is the one Coach event worth a notification. Failures and "nothing to
// change" stay silent on purpose (FR-38/E4).
coachJobs.setProposalHook((uid, pending) => {
  const n = (pending?.changes || []).length;
  if (!n) return;
  const lang = langOf(uid);
  sendPush(uid, {
    title: tp(lang, 'Your Coach has been reading'),
    body: n === 1 ? tp(lang, '1 suggestion after this week') : tp(lang, '{0} suggestions after this week', n),
    tag: 'coach-proposal', url: '#/coach'
  });
});
startCadence({ users: () => db.users.filter(u => !u.disabled && !isLocked(u)), userNow, isAdmin });

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const key = req.method + ' ' + url.pathname;
  const handler = routes[key];
  if (!handler) return json(res, 404, { error: 'not found' });
  const lim = LIMITED[key];
  const wait = lim ? lim.take(clientIp(req)) : 0;
  if (wait) {
    res.setHeader('Retry-After', String(wait));
    return json(res, 429, { error: 'too many attempts — try again in ' + Math.ceil(wait / 60) + ' min', code: 'rate_limited', retryAfter: wait });
  }
  try {
    if (!OPEN_WHEN_LOCKED.has(key)) {
      const u = readSession(req);
      if (isLocked(u)) { const a = accessNow(u); return json(res, 402, { error: 'access expired', code: 'access_expired', until: a.until, ...(a.reason ? { reason: a.reason } : {}) }); }
    }
    await handler(req, res);
  }
  catch (e) {
    if (e && e.status >= 400 && e.status < 500) { if (!res.headersSent) json(res, e.status, { error: e.message }); return; }
    console.error(key, e);
    if (!res.headersSent) json(res, 500, { error: 'server error' });
  }
}).listen(PORT, () => console.log(`gym-api on :${PORT} (rpID=${RP_ID}, origin=${ORIGIN})`));
