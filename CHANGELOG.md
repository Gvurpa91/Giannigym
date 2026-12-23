# Changelog

## Unreleased

### Messages at the top of the screen
- Toasts now appear as a banner under the status bar instead of at the bottom, where the one with
  Undo covered "Set done" (and Save and the tab bar elsewhere) for 6 seconds.
- With an action the banner is compact (two lines at most, a smaller tinted button), shows a bar
  running down for as long as the action is offered, and closes when its text is tapped.
- Italian: "Undo" is now "Ripristina", so it no longer reads like "Annulla" (cancel).

### Set types, warm-up sets and plates per side
- **Set types.** During a workout, a chip next to "Set 2 of 4" sets the type of the set on screen:
  normal, warm-up, drop set or to failure. All sets shows R / D / C (per language) instead of the
  number, and history and the trainer's client page show the letter too.
- **Warm-up sets are logged but are not work.** `isWork` in `lib/history.js` keeps them out of
  volume, best weight, records, 1RM estimates, the progression engine, stalled loads, muscle load
  and hard-set counts (also in the Coach payload, where each set now carries its type). They do
  not fill or get filled by "fill the sets left at 0", get a rest of at most 60 s and no effort
  question.
- **Drop sets** start no rest timer before them.
- **Warm-up button** in All sets, on an exercise not started yet: about 50% × 8, 70% × 5, 85% × 3
  of the first work set, rounded to what can be loaded, never below the empty bar.
- **Plates per side** under the weight for barbell, EZ bar, trap bar and Smith machine exercises.
  A tap opens the bar: the plates drawn, what cannot be loaded, and the bar weight and plates you
  have, saved per unit for every exercise with that bar. `lib/plates.js`.
- 27 new strings in 11 languages; tests for plates, warm-ups and set types.

### Cancel a workout from the home card
- The "In progress" card on Today has a Cancel button, top right. With no set logged the workout
  goes at once; with sets logged it asks first ("Cancel workout" / "Continue workout").
- Either way the toast offers Undo for 6 seconds, which puts the workout back as it was. The same
  `cancelWorkout` now backs "Discard workout" in the Exercises sheet and the "Workout left open"
  card, which used to ask every time and had no Undo.
- Fix: the toast helper in `sheets.jsx` dropped the Undo action. 5 new strings in 11 languages.

### Switch exercise: one tap, and the next workout remembers it
- In Switch exercise a tap on a row goes straight back to the workout, the exercise already on
  screen included (it used to leave the sheet open). The picture still opens a preview with Back
  and "Switch to this exercise".
- A routine now starts each slot on the alternative done there in its last workout; the planned
  exercise stays first in Switch exercise, a tap away. Saved workouts record the slot each
  exercise filled (`si`); older ones are matched by exercise. `lastPicks` in
  `lib/alternatives.js` (+ 5 tests).

### Logging a set fills the sets after it that are still at 0
- An exercise you have never done starts every set at 0 kg. When a set is logged, the later sets
  still to do take its values for whatever they have at 0 (weight and reps; duration and weight
  for a timed exercise; minutes and speed for cardio). Values already set — a pyramid, a drop set,
  last time's numbers — and sets already logged or skipped are left alone. `lib/fill-sets.js`
  (+ tests).

### Preview an exercise before picking it
- In the exercise picker, a tap on a row's picture opens the exercise's page (animation, muscles,
  how-to) with Back and "Add this exercise"; a tap anywhere else on the row picks it at once, as
  before. The same preview is on the recommended alternatives ("Add as alternative"), the switch
  list during a workout ("Switch to this exercise") and the trainer's exercise library ("Add to
  routine"). A small badge on the picture and a line above the list say so. 7 new strings in 11
  languages.

### Remove an exercise: during a workout, and by swiping in the routine editor
- Workout screen: a trash button next to Switch and Details removes the exercise on screen, after a
  confirmation. Only this workout by default; "Also remove it from the routine" drops it from the
  user's own routine too (never offered for a routine assigned by a trainer). Sets already logged
  are kept by default — the part stays in the session, unnumbered, marked `removed` — or deleted
  with it. The workout moves on to the next exercise. Hidden when only one exercise is left.
- Routine editor and the trainer's client editor: swipe an exercise left to show a red Delete, as in
  Mail; a long swipe deletes at once. Only a sideways drag counts, so the page still scrolls, and
  the ⠿ handle still reorders. A tap on an open row closes it; the exercise's settings still have
  Remove exercise.
- Every removal shows Undo on the toast for 6 seconds (`toast(msg, { label, run })`), which puts
  the session and the routine back.
- `lib/remove-exercise.js` (+ tests), `components/SwipeRow.jsx`; 13 new strings in 11 languages.

### Switching exercise mid-slot no longer creates a fake superset
- When an exercise was switched after some sets were logged, the logged part stayed in place and
  the new exercise was inserted after it with the same superset id, so the two halves of one slot
  showed as an "A / B" superset and the rest timer sent you back to A. Now the new exercise takes
  the slot's place (and its real superset partner, if any); the logged part moves after the
  superset, without the superset id, marked `swapped`. The workout screen skips it when choosing
  what's next or counting exercises; the exercise list shows it, unnumbered, with its sets.
- A real superset still alternates A, B, A, B as before.

### A workout left open
- A set logged, edited or switched records `active.lastAt`. After 3 hours with nothing logged
  the workout screen and Home show "Workout left open" instead of a running clock: **Finish and
  save** saves the session ending at the last set (its duration is the real one), **Resume**
  carries on with the time away taken out of the clock, or discard it. `finishWorkout({ end })`.
- The workout clock shows hours past 60 minutes (`71:07:09` instead of `4267:09`).

### E-mail alert when a backup fails or does not run
- `giannigym-backup --setup-alert` stores the ping URL of a check (e.g. Healthchecks.io) in
  `/etc/giannigym/alert.conf` and runs a test backup.
- Every run except `--local-only` pings it when it ends, from an `EXIT` trap: the URL with a
  one-line summary on success, `URL/fail` with the reason on failure, including errors that stop
  the script early. A check with a 1-day period then e-mails on a failure or when no ping
  arrives (server off, timer broken), which the admin panel cannot show. An unreachable alert
  service never fails the backup.
- `docs/DEPLOY_VPS.md` section 7.2.

### Off-server backup
- `scripts/backup.sh` can also upload each nightly archive to an Oracle Object Storage bucket,
  encrypted with AES-256 (`openssl enc -aes-256-cbc -pbkdf2 -iter 200000`, random key in
  `/etc/giannigym/backup.key`). The upload uses a write-only pre-authenticated request URL, so
  nothing needs to be installed and the URL cannot read or list the bucket.
- New options: `giannigym-backup --setup-offsite` (asks for the URL, creates the key, prints it,
  runs a test backup), `--show-key`, `--local-only`. `giannigym-update` uses `--local-only`, so an
  update never waits on, or fails because of, the upload.
- A failed upload makes the nightly run fail (`systemctl status giannigym-backup`) and is written
  to `data/backup-status.json` (kept out of the archive), which `GET /api/admin/users` returns as
  `backup`. The admin dashboard shows it: a one-line "Backups OK" when both copies are fresh, a
  warning when the off-server copy is not set up, red when the upload failed or a copy is older
  than 36 hours.
- `docs/DEPLOY_VPS.md` section 7: bucket, 30-day lifecycle rule, pre-authenticated request, key
  and restore from an encrypted copy.

### Limits on sign-in, sign-up and recovery attempts
- Per client address, in memory (`api/rate-limit.js`): 30 requests in 10 minutes for the passkey
  sign-in (`/api/login/*`), 20 in 10 minutes for the requests that check an invite or recovery
  code (`/api/register/*`, `/api/recover/*`), enough for a trainer signing up ten clients on one
  gym Wi-Fi. Over the limit the API answers 429 with
  `Retry-After`, and the app says "Too many attempts. Try again in N min." in the user's language.
- The address is the rightmost public one in `X-Forwarded-For` (nginx and Caddy append on the
  right), so an address a client writes into the header is ignored; on a home network, the one
  nginx saw. SECURITY.md updated.

### A client's note to the trainer
- After a workout (and later, in the workout's detail) a client with a trainer, or an account
  the admin sends routines to, can write a note for them ("my knee hurt on the squat"). It is
  stored on the workout as `ptNote: { to, text, at }`; every other note stays private.
- The server shows a note only to the coach it was written to, so a client who changes trainer
  does not hand old notes to the new one. A save that adds or rewrites a note sends that coach a
  push ("Marco left you a note").
- Client list: the latest note and whether it is unread (`note`, `noteUnread`; read state in
  `notesSeen` on the coach, `POST /api/trainer/client/notes-seen`). An unread note puts the
  client first, under "To follow up", with "New note" and a preview. The client's overview lists
  the last five notes. Opening the client marks them read; the wide layout's automatic first
  client does not.

### The admin as a trainer, for accounts without one
- The admin gets "Clients" in the navigation and the same panel and editor as a trainer, listing
  the accounts that have no trainer (not trainers, not a trainer's clients). Drafts, templates,
  ready-made programs and sending work the same; such an account shows "No trainer" until it has
  routines, and has no Manage tab (its access stays in the admin panel).
- Server: `requireCoach` and `coachedBy` let a trainer reach its own clients and the admin
  reach accounts without a trainer on the plan, draft, template and progress endpoints; anyone
  else is still a 404. `GET /api/trainer` marks such rows `direct` and returns `trainer: false`
  and no invite codes to an admin who is not a trainer.
- The account receives the routines like a trainer's client ("From Gianni"), keeps its own
  access and credits, and can share body data with the admin by consent, as a client can with
  its trainer (`access.coachName`, `POST /api/me/share-body`). Clearing the routines removes
  them from the app; making the account a trainer ends them.
- The removal notification names who removed the routines when it was the admin.

### Trainer: stalled loads, drag to reorder, exercise library in the editor (phase 3)
- Stalled loads: a lift whose best estimated 1RM (Epley, completed sets) is 3 weeks old or more,
  while the client still does it (at least 4 sessions in 12 weeks, the last within 2 weeks, 2 or
  more since the best), is flagged. `lib/stalled.js`, mirrored by `api/stalled.js` and pinned by a
  test. `GET /api/trainer` counts them per client; the list tags the client "Load stalled" and
  puts them under "Needs attention"; the overview names up to three lifts ("stalled at 100 kg for
  4 weeks").
- Drag to reorder: routines and exercises in the client editor have a ⠿ handle (mouse, touch,
  or arrow keys on the focused handle). `lib/useSortable.js`, pointer events only. The up/down
  arrows are gone.
- Exercise library: in windows 1240 px and wider the editor gets a third column with search,
  body part and equipment filters. "+" adds the exercise to the open routine with a suggested
  rest; on a computer a row can also be dragged into the routine, landing where it is dropped.
- The client overview counted workouts in the last 30 days by start time; it now counts by date,
  as the client list does, so the two numbers agree.

### Trainer: a client's program editor, drafts and templates (phase 2)
- "Change routines" on a client now opens an editor of that client's whole program
  (`views/ClientEditor.jsx`, `/trainer/:id/edit`): rotation or fixed days, training days, routines
  in order, bonus routines, and each exercise with sets, load, rest and alternatives. The
  trainer's own plan is not touched. On a computer the program sits on the left and the routine
  on the right; on a phone they stack, with "Send" at the bottom.
- Drafts: every change is saved on the server a moment later (`ptdraft-<client>.json`,
  `GET/PUT /api/trainer/client/draft`, `POST …/draft/clear`), so it is there on any device. Only
  "Send to {name}" reaches the client, and clears the draft. The editor shows how many changes
  are not sent, marks new and edited routines and exercises, and can discard them.
- Templates: "Save as template" and "Start from a template" (the trainer's templates, its own
  plans, the ready-made programs). Up to 30 per trainer (`pttemplates-<trainer>.json`,
  `GET/PUT /api/trainer/templates`, `POST …/templates/delete`).
- A trainer's bundle can now be a rotation (`plan: { mode: 'rotation', days }`) and mark bonus
  routines; bundles without `plan` keep meaning fixed days. On the client a rotation becomes a
  plan of its own ("From {trainer}"), active when it first arrives; only the trainer changes its
  routines and days, the client can switch back to its own plan. The Coach leaves it alone, and
  undoing Coach changes keeps it as it is. Leaving the trainer keeps it as the client's own.
- Removed: the old sheet that copied routines from the trainer's own plan (the editor's "Start
  from a template → Your own plans" does that now).

### Trainer and admin panels: computer and phone layout (phase 1)
- On a computer (≥1000px) the bottom pill becomes a side menu: Today, Workouts, Progress, Clients
  (trainers), Admin (administrator) and Settings. Phones keep the pill; a trainer gets a fourth
  tab, Clients.
- Clients: search by name and filters (All, To follow up, Active, Paused). A client is "to follow
  up" with no routines from the trainer or no workout for 7 days (`lib/panel-filters.js`).
  `GET /api/trainer` now also says whether a client has routines and how many workouts it did in
  the last 30 days.
- A client opens as a page with four sections (Overview, Routines, Progress, Manage) instead of a
  bottom sheet; on a computer it sits next to the list. The old progress screen is now the
  Progress section.
- Admin: search and filters (users, trainers, clients, expiring within 14 days, expired,
  disabled); on a computer the account opens next to the list.

### Coach: plans, rotation, bonus routines and rest

- A plan the Coach creates becomes a plan of its own (Workouts → Programs): a rotation by default
  (or fixed days when asked), with an optional bonus routine kept out of the turn and a rest per
  exercise. "Make it my active plan" switches to it; the previous plan stays under Your plans.
  Undoing the Coach's last changes restores plans and the active one too.
- Reviews read the active plan only (plus the trainer's routines, still read-only) and know how
  it fills the week. Three new change types: `rest` (per exercise, or back to the default),
  `plan-days` (a rotation's training days) and `bonus` (in or out of the turn). A `week` change
  is refused on a rotation, and `plan-days` on fixed days. A routine the Coach adds joins the
  active plan.
- The plan fingerprint covers the active plan's mode and days, bonus flags and rest, in both
  runtimes (`canonicalPlan`/`hashPlan`, pinned together by coach.test.js). Adherence counts a
  rotation's days.
- Prompts: how plans, rotation, bonus routines and rest work; `why` texts are one short sentence
  and summaries at most three, so answers are shorter and arrive sooner.
- While the Coach works, its card shows how long it has been running, and says so when the
  request is queued behind another one. Job durations are listed in Admin → Coach AI.
- Change titles keep the language's own capitalisation ("recupero tra le serie"); only exercise
  names are title-cased.

### Rest per exercise

- Each exercise in a routine can have its own rest between sets (Routine → exercise → **Rest
  between sets**, 0:30–5:00). Left on **Default** it follows the rest timer in Settings, as before.
  The list marks a suggested value from the reps: 6 or fewer 3:00, up to 10 2:00, more 1:15,
  holds 1:00 — after the ACSM 2009 position stand on progression models.
- The rest timer after a set starts from that exercise's rest; in a superset, from the last
  exercise of the round. The routine list shows the rest when an exercise sets its own.
- Ready-made programs and the program builder give every strength exercise a rest by its reps,
  so heavy compounds rest longer than accessories. The rest survives plan files, trainer
  routines and Coach rewrites (`api/coach/validate.js`).
- Home's hero says "1 exercise" / "1 set" instead of "1 exercises" / "1 sets".
- The skipped-session card no longer asks about a routine you already moved onto today by hand.

### Programs and routines menus, skipped sessions

- Workouts has two menus: **Plans** (the active plan, its week and rotation, your other plans,
  ready-made programs) and **Routines** (every routine, grouped by the plan it belongs to). The
  last one picked is remembered while the tab stays open.
- A planned session that passed without a workout now shows a card on Home: "You skipped Day B
  on Wednesday". In a rotation it is still the next session — do it today, or skip it and the
  turn moves on (`plan.skips`). On fixed days you can make it up today or carry on. It asks
  once per date (`missAck`), only about the most recent one, never before your first workout.
- The workout-day reminder asks about a skipped session the next day (even on a rest day).
- Italian: a plan is now a "programma" and a routine a "scheda" throughout the app. Russian
  "Routines" no longer reads as "Programs".

### Recommended alternatives in the routine editor

- When you set up an exercise in a routine, the Alternatives section now lists recommended
  stand-ins — exercises with the same movement and muscles as the main one (`lib/similar.js`,
  the same ranking the workout's switch sheet uses). One tap adds one; "Show more" widens the
  list from 4 to 8. Alternatives show their Italian name too when the app is in Italian.
- Workouts: "Ready-made programs" no longer touches the list of plans above it.

### Renamed to G-Gym

The app, its passkey prompts, notifications, installed-app name (web, Android, iOS), backup and
plan file names (`g-gym-backup-…json`), the Coach's instructions, scripts, docs and the README
banner now say **G-Gym**. The README banner is drawn with thin outlines: black on the light version, white on the dark one. GitHub picks
the one matching the page theme. openGym is still named where the licence requires it: `LICENSE`,
`NOTICE.md`, the README fork notice and the "Based on openGym · AGPL" line in Settings.

Kept on purpose, because changing them would break something: the `opengym_*` keys inside plan
and backup files (old files would stop importing), the Docker Compose project name `opengym`
(a rename starts a second stack on the same ports), the label the Coach's stored credentials are
encrypted with, the app ids `ch.duartesantos.opengym`, the `giannigym-update` command and
`/opt/giannigym`, and the `giannigym-*.tgz` server backup names (old backups would never be
pruned). Servers that set `RP_NAME` in `.env` show that name in passkey prompts until it is
changed.

### Buttons, icons and text in every language

Checked the main screens (Today, Workouts, plan settings, routine, ready-made programs, program
builder, Settings, Admin, Progress, History, Exercises, workout, switch exercise) in all 12
languages at 360 px wide: no clipped text, nothing off-screen, no page scrolling sideways, and
every icon name in the code exists.

- "Exercise" on the Progress page had no translation in any language. A new test
  (`lib/i18n-keys.test.js`) now fails when a `t('…')` string is missing from the locale packs —
  `scripts/check-locales.mjs` only compared the packs with each other.
- Screen-reader labels that were hard-coded in English are translated: clear, decrease/increase,
  move up/down, delete, previous/next month, the colour swatches; every on/off switch is named
  after its row.
- Settings footer: shows this app's name, links "Source code" to this fork (AGPL v3 asks for the
  source of the version people use), credits openGym, and is translated.
- History and the workout sheet showed "NaN kg" for a workout without a stored volume (imported
  or old data); the volume is now worked out when missing.
- Plan settings: the seven training-day toggles stay on one row on narrow phones. The plan card
  keeps the day names together instead of breaking between them.
- Hindi, Chinese and Korean are set without the Latin letter-spacing tweak, which can pull
  Devanagari letters apart and crowds CJK and Hangul.

### Switching exercises mid-workout

- "Switch exercise" is offered on every exercise with a set still to do, not only on those
  with alternatives. The sheet lists, in order: the planned exercise and the alternatives set
  in the routine; then **Same muscles** — up to 8 exercises ranked by how alike the movement
  is (by name: a lying leg curl suggests the seated leg curl, not a deadlift), how much of the
  same muscles they train, the movement pattern in the program builder's lists, and whether
  you have done them before (bands and near-duplicate variants are pushed down or dropped);
  then a search over the whole library.
- An exercise picked outside the alternatives joins the session's options, so switching back
  stays one tap away. Its load comes from its own history, as for alternatives.
- After the first set on such an exercise, if the routine slot has a free place (under 3
  alternatives), the app asks "Save … as an alternative?" — on the rest screen and in the
  workout. Yes adds it to the routine slot; either answer is remembered for that exercise in
  that session. Workout entries now record the routine slot they came from (`slotIdx`).

### Plans: rotation, training days and bonus routines

- Routines now live in **plans** (`S.plans`, `S.activePlan`, `routine.plan`). One plan is active
  at a time; the others stay saved and are switched on with one tap from Workouts. Routines a
  trainer assigned stay in their own group and are never moved or renumbered.
- A plan fills the week in one of two ways:
  - **Rotation** (default for new plans): pick the days you train, the routines alternate in
    order (A, B, A, B…) and continue from the last one you actually did. A missed day does not
    lose its routine — it moves to the next session.
  - **Fixed days**: as before, a weekday maps to a routine (`S.week`).
- A routine can be marked **bonus**: it is left out of the rotation, and on a rest day the Home
  screen offers it ("Bonus: …").
- Day overrides (`dayPlan`) still win over both modes.
- The schedule engine is one module shared by the app and the server
  (`frontend/src/lib/schedule.js`, `api/schedule.js`; a test checks both give the same answer),
  so the server's workout-day reminder follows rotation too. Native reminders and the weekly
  target on Home and Progress count the plan's training days.
- Ready-made programs, the program builder, the starter plan and imported plans arrive as a new
  plan instead of being mixed into the current routines; making it active is optional and the
  previous plan can be switched back on.
- Migration: an existing profile gets one plan, "My plan", in fixed-days mode with its current
  weekly schedule, so nothing changes until the user chooses rotation. `plans` merges by id in
  safe sync.

### Coach: admin-only by default, and hands off the trainer's routines

- New setting in Admin → Coach AI, "Who can use it": **Only me (admin)** (default) or
  **Everyone**. Admin-only: `/api/config` carries `coach` for admins alone, every Coach user route
  answers 503 to anyone else, and scheduled reviews skip them. A config saved before this has no
  audience and reads as admin-only. The app asks `/api/config` again when the signed-in account
  changes, since the answer now depends on who asks.
- Routines a personal trainer assigned are read-only for the Coach: the model sees them as
  `"locked": true` and is told to leave them (and their days) alone; the server refuses a review
  that targets them; the app marks such a change "Your trainer assigned this part of the plan"
  and never applies it; undoing Coach changes keeps the trainer's current routines and days; a
  Coach-created schedule never takes a day that holds a trainer's routine.

### Coach: knows the app it is coaching for

- Exercises picked under "exercises to avoid" in the Coach intake were never sent to the model
  and never checked. They are now listed in `coachProfile.avoid`, removed from the library the
  model chooses from, and refused by the validator.
- Equipment was only filtered in the prompt: a proposal using an exercise outside the person's
  equipment still passed. The validator now accepts only ids from the library slice the model was
  given, and refuses the same exercise twice in one routine.
- Alternatives: the model sees each slot's `alt`, created plans can carry up to 3 per exercise,
  `add-exercise` / `add-routine` can bring them, and a new change type `alternatives` replaces a
  slot's list. A swap keeps the slot's alternatives (the old main takes the place of the one
  swapped in). Workout entries done on an alternative are marked `insteadOf`, so a switch reads
  as the same slot, not a new exercise.
- The prompt explains how the app actually behaves: the progression policies with their real
  deload rules and default increments, 2 kg steps for dumbbells, supersets, rest being one global
  setting.
- Italian names: under an Italian UI the model gets the name the app shows and uses it in its text.
- `api/coach/library.json` now carries the Italian name (`it`) and marks the 104 exercises the
  app's own programs use (`c: 1`); the model is told to prefer them over the catalogue's long tail.
- The library goes into the prompt as one line per exercise, grouped by body part, mainstream
  first, instead of indented JSON: a full-gym prompt drops from about 170 KB to 83 KB (133 KB with
  Italian names).

### Safe sync between devices

- Before: every save replaced the whole profile on the server. A phone that had been offline
  overwrote whatever another device (or the trainer's routines merge) had saved meanwhile — a
  workout deleted on the computer came back, and one logged there could vanish.
- The server now keeps a revision number in the state (`_rev`). The app sends the revision its
  copy is based on (`base`); if the server has moved on, `PUT /api/data` answers 409 with its copy.
- The app then does a three-way merge (`lib/sync-merge.js`) against the copy it last agreed with
  the server on (kept in localStorage as `gym_base` / `gym_rev`) and saves the result:
  workouts, routines, custom exercises, weigh-ins and measurements merge record by record, maps
  (`exWeights`, `exNotes`, `week`, …) key by key, settings value by value. Additions on either
  side are kept, a deletion is honoured unless the other side edited that record, and when both
  sides changed the same thing this device wins. A toast says when another device's changes were
  added.
- Saves run one at a time; a change made during a save is saved right after it.
- An app version from before this sends no `base` and is accepted as before. If the base copy
  does not fit in localStorage, a merge keeps everything from both sides.

### Button layout

- Pages with a back button (Admin, Settings, My clients, client progress, ready-made programs,
  Coach, History, Exercises) put it on its own row above the large title. It used to sit beside
  the subtitle, and on the admin page the long title pushed the refresh button off-screen.
- Admin page: the INVITE_ONLY warning is a banner at the top; the stats are a compact 4-column
  grid; users come before invite codes and the Coach settings; invite codes refresh on their own
  with the user list and when the app returns to the foreground. Refresh uses an icon, not "↻".
- Admin user sheet: "Disable account" moved from the top to the bottom, next to "Delete account";
  "Enable account" stays at the top when the account is disabled.
- Buttons that passed `danger` instead of `variant="danger"` were not red (pause client, remove
  routines, leave trainer, discard proposal, detach, disconnect): fixed.
- Secondary actions that looked like plain text (freestyle workout, add/remove set, ±15 s, export
  backup, add alternative, show more…) use the grey tinted style. Text-only stays for "Later",
  "Not now", "Undo" and "Cancel".
- Routine editor: move up/down buttons grew from 28×24 to 34×34 px.

### Account deletion and passkey recovery

- **Delete account** (Settings, and the "access expired" screen): removes the profile, passkeys,
  push subscriptions, workouts and every other server file of the account, then this device's copy.
  The profile name typed back is the confirmation (`POST /api/me/delete`, open even while locked).
  The admin can delete any account from its detail page (`POST /api/admin/user/delete`). Admins
  cannot be deleted, and a trainer only once it has no clients. The credit ledger and spent invite
  codes stay: they are the admin's records and point at nothing afterwards.
- **Lost passkey**: the admin creates a one-time recovery code, valid 48 hours
  (`POST /api/admin/user/recovery`). Not a trainer: recovering an account opens all of it, notes and
  body data included, which a trainer sees only with the client's consent.
  On the sign-in screen, "Lost your passkey?" takes the code, shows whose profile it is and creates
  a new passkey (`POST /api/recover/options|verify`). The account then keeps only that passkey and
  every old session ends, so a lost or stolen device stops working.
- **Add a passkey** (Settings): another device or a new phone, through the browser's "use a phone"
  QR code; existing passkeys keep working (`POST /api/me/passkey/options|verify`).
- Signing out keeps the app language, so the sign-in screen reads like the app did.

### Exercise names in Italian

- With the app in Italian, every exercise shows its Italian name under the English one (library,
  exercise picker and details, routines, workout, ready-made programs, program builder, a client's
  progress). All 1324 exercises, hand-written in `frontend/src/exnames/it.js`: gym terms Italians
  say in English stay in English, the equipment goes last ("Panca piana con bilanciere",
  "Pulley basso", "Leg press 45°"). Other languages show the English name only, as before.
- Searching in Italian also matches the Italian name ("panca" finds the bench presses).
- The names file loads only when the app is in Italian; another language is another file there.

### Personal trainers: client progress and notifications (phase 4)

- A trainer opens a client's **Progress**: workouts in the last 30 days and per week, the
  estimated-1RM trend of the exercises the client does most, and recent workouts set by set
  (`GET /api/trainer/client/progress`, a whitelisted copy: no notes or settings).
- Body weight and measurements reach the trainer only with the client's consent (Settings →
  Share body data, `POST /api/me/share-body`, open even while locked); leaving the trainer clears it.
- Push notifications, in the recipient's language: routines sent or removed by the trainer; access
  ending in 7 days and in 1 day (any account with an end date); a trainer whose time ran out, with
  the date its clients can train until.
- Tapping a notification opens the screen it is about (the Coach's notification included); before,
  the service worker always opened the home screen.

### Personal trainers: routines for clients (phase 3)

- From a client's page a trainer sends routines from its own plan, optionally with their week
  days, and can change or remove them later. They are stored apart from the client's data
  (`ptplan-<id>.json`, versioned) so the client's whole-state sync can't overwrite them.
- The client's app fetches them when it opens and shows them as "from <trainer>": weights, sets and
  alternatives can be adjusted, the exercises can't; the client's own routines and other days are
  left alone. A newer version from the trainer replaces the client's copy; removing them, leaving
  the trainer or being detached removes them from the client's plan.

### Personal trainers and their clients (phase 2)

- A personal trainer has a **My clients** screen: it creates invite codes for clients, sees only
  the clients that signed up with its codes (name, number of workouts, last workout) and can pause
  or resume each one.
- A client uses no credits and has no access time of its own: it can train while its trainer can,
  plus 7 days of grace after the trainer's time ends; a disabled trainer suspends its clients at
  once. Paused or suspended clients see a screen that names their trainer, and can leave the
  trainer (they become a normal account, locked until the admin gives them time).
- The admin sets a per-trainer limit on active clients, sees who is whose client, and can detach a
  client. Grants and role changes are refused on a client; demoting a trainer that still has
  clients is refused.

### Admin dashboard in five languages

- The admin dashboard (users, invites, access and credits, AI Coach) now follows the app language
  in English, Italian, German, French and Spanish; other app languages show it in English. Its
  strings live in `frontend/src/lib/admin-i18n.js`, outside the end-user locale packs, and a test
  fails if a translation is missing or a view uses a string that is not in the dictionary.

### Roles, access time and credits (personal trainer, phase 1)

- Accounts have a role (user or personal trainer) and access time sold in credits: a month costs
  1 credit for a user, 10 for a trainer. The admin gives 1/3/6/12/24 months or unlimited from the
  account's page; remaining time is extended, never lost; every grant is in a ledger
  (`db.grants`), and the latest one can be undone. The dashboard shows trainers, expired accounts
  and total credits given.
- Invite codes carry the role and starting time of the account they create (or none: locked until
  a grant).
- Expired accounts see an "access expired" screen (re-check, export backup, sign out). The API
  answers 402 to everything except signing in/out, `/api/me` and syncing the account's own data,
  and skips their workout reminders and scheduled Coach reviews. Admins never expire; accounts from
  before this release are unlimited.
- Settings shows your access (role, end date, days left in the last two weeks).

### Ready-made programs

- New "Ready-made programs" screen (Workouts tab, and the empty plan): 9 fixed weekly plans,
  filterable by goal — beginner full body, full body 2 + 1 bonus, strength 5 × 5, upper/lower
  hypertrophy, push/pull/legs ×2, fat loss (weights + cardio), minimal effective dose, home with
  dumbbells only, and a muscular endurance circuit. Each shows why it works and the published
  sources it follows (ACSM position stands, WHO guidelines, meta-analyses on volume, frequency,
  load and proximity to failure, a review on time-efficient training).
- Every exercise comes with up to 3 alternatives, ready for "Switch exercise" in the workout.
  Adding a program uses the plan-import path: routines are added, the week schedule optionally
  replaced.
- Program builder: its suggested swaps are now kept as the exercise's alternatives when the plan
  is applied, instead of being dropped.

### Progression: the step shown is the step applied

- Going up used to snap the new weight to a multiple of the step, so an off-grid weight moved by
  something other than what the advice said: 16 kg + 5 became 20 ("5 kg more" for 4), 17.5 + 5
  became 25. It now adds exactly the step (linear, double progression, Greyskull double jump).
  Deloads still land on a loadable multiple of the step.

### Exercise alternatives

- A routine exercise can name up to 3 alternatives (exercise settings → Alternatives). Machine
  taken? The switch button on the workout screen moves the slot to one of them, for that
  session only. Sets already logged stay on the exercise they were done on; the rest move to
  the alternative, which starts from its own history, never from the main exercise's weight.
- Alternatives travel with shared plans (export, import, custom exercises included).

### Notifications in the app language

- Server push notifications (rest timer, workout-day reminder, test, Coach) are sent in the
  language set in Settings instead of always in English. The text comes from the frontend
  locale packs via `scripts/build-push-strings.mjs` → `api/push-strings.json` (checked in CI).
- Mobile app: the workout-day reminder was scheduled at launch before the language had loaded,
  so it went out in English until something else re-synced it. It now loads the language first.

### Stress test fixes

- The API answers an oversized body with 413 (it used to reset the connection) and malformed
  JSON with 400 (it used to be a 500); a new test boots the server to keep it that way.
- The app writes its state to browser storage 300 ms after the last change instead of on
  every tap, flushes when hidden or closed, and no longer loses a change when storage is full
  (it says so once instead). A sync refused for size is reported too.
- History renders 40 workouts at a time.
- An exhaustive program-builder test covers all 1800 questionnaire combinations.
- Results and how to rerun everything: `docs/STRESS_TEST.md`, `scripts/stress/`.

### One-command updates

- `giannigym-update` (no sudo: it elevates itself) backs up `data/`, pulls the code as the checkout's owner (git
  refuses repos owned by someone else), rebuilds with or without the Caddy proxy depending
  on `DOMAIN`, waits for `/api/health`, and prunes old images. Exits early when nothing
  changed; `--force` rebuilds anyway; `DRY_RUN=1` prints the steps.
- `scripts/server-setup.sh` (run once, idempotent) installs `giannigym-update` and
  `giannigym-backup`, schedules the nightly backup with a systemd timer, and turns on
  automatic security updates (`dnf-automatic` or `unattended-upgrades`).

### Body measurements

- Waist, hips, chest, arm and thigh, logged from Stats or from a new waist line under the
  body-weight card on Home. One entry per day, stored in centimetres (inches for pound
  profiles), with typos outside 10–300 cm ignored. Stats draws a chart per measurement and
  the 30-day change; Home shows the latest waist and its 30-day change. Measurements are
  synced and backed up, and are not sent to the AI Coach. Logic in `lib/measures.js`, tested.

### Backups you can count on

- **Monthly reminder.** Home asks for a backup 30 days after the last export (or after the
  first workout, if there never was one), with "Export now" and "Later" (7 days). The last
  export date is synced, so exporting on any device counts, and Settings shows it.
- **Export through the share sheet** where the browser can share files — on an iPhone
  home-screen app that means "Save to Files" or iCloud instead of a download viewer you
  cannot leave.
- **Nightly server archives.** `scripts/backup.sh` compresses `data/`, checks the archive
  reads back, keeps the last 14 and links `latest.tgz`; the Codex sign-in cache stays out.
  Restore steps are in `docs/DEPLOY_VPS.md`.

### Tab bar stays at the bottom on iPhone

- iOS could leave the fixed tab bar floating halfway up the screen — after the on-screen
  keyboard closed, after a sheet unpinned the page, or on returning to the app. The app now
  nudges WebKit into laying fixed elements out again at each of those moments
  (`lib/viewport.js`).

### A calmer weight picker

- **Type it.** Tapping the big number turns it into a field with the decimal keypad;
  "72,5" and "72.5" both work.
- **Fine-tuning drag.** The bar no longer jumps to where you touch it and moves the value
  by 0.05 kg (0.1 lb) per pixel from where it was, so 1 kg is a 20 px swipe instead of
  under 2 px. The ±0.1, ±0.5 and ±1 buttons are unchanged.
- **200 kg ceiling for body weight and the goal weight** (440 lb). The working-weight
  confirmation after an exercise keeps its wider range, since lifts pass 200 kg.
### No grab handle on sheets that cannot be swiped away

- Locked sheets — the pre-workout check-in — no longer show the grab handle and no longer
  move under the finger. The handle promised a swipe-to-close that locked sheets never had,
  so a swipe just bounced back. The check-in still closes through its own buttons.

### Flick a sheet away

- Bottom sheets now close on a quick downward flick, not only on a drag of 90 px or more:
  a short fast swipe used to spring the sheet back. Short sheets need proportionally less
  travel, and a downward start is claimed immediately so iOS cannot take the gesture over.
  The decision lives in `lib/gesture.js`, with tests.

### Exercise notes and touch-friendly filters

- **A note on every exercise.** During a workout each exercise shows an "Add note" button;
  what you write ("seat on 4, grip wide") is kept per exercise and shown again, highlighted
  under the name, every time that exercise comes round. Finishing a workout stamps the note
  in force onto that workout's entry, so history keeps what you had written then. Notes live
  in synced state (`exNotes`), travel with backups, and are not sent to the AI Coach.
- **Filters built for thumbs.** The exercise picker and the library replace the two
  sideways-scrolling chip strips (body part, equipment) with two large buttons that open a
  vertical list with a count per option. In the picker, search and filters stay pinned while
  the list scrolls. Bottom sheets now decide a gesture's direction before reacting, so a
  sideways swipe inside a sheet no longer drags the sheet down.

### HTTPS in one command

- `docker-compose.caddy.yml` + `Caddyfile`: an optional Caddy reverse proxy that obtains and
  renews a Let's Encrypt certificate for `DOMAIN` and fronts the web container, so a VPS
  deployment with working passkeys is `docker compose -f docker-compose.yml -f
  docker-compose.caddy.yml up -d --build`. New `WEB_BIND` variable keeps the plain-HTTP port
  on localhost behind it. Step-by-step guide in `docs/DEPLOY_VPS.md`.

### GianniGym — new name, new look

- **Native apps and README carry the brand too.** Android launcher icons (legacy, round and
  adaptive layers), Android and iOS splash screens and the iOS app icon are regenerated from
  the same GianniGym mark as the PWA icon; the Capacitor app name, Android strings and iOS
  display name read GianniGym (bundle ids are unchanged, so an installed build updates in
  place). The README is rewritten in Italian around what the fork does, with a new banner and
  screenshots of the current design, and `.env.example` defaults `RP_NAME` to GianniGym.
- The app is now **GianniGym**: title, home-screen name, icon, sign-in screen, notifications,
  backup and plan file names. Upstream remains openGym (AGPL v3, see NOTICE.md); share and
  backup files keep their `opengym_*` keys so they stay compatible both ways. Translated
  strings that name the product are re-branded on the way out of `t()`, so the twelve locale
  packs are untouched.
- **A sporty, high-energy design.** Cold near-black surfaces with a faint accent wash at the
  top of every screen, a new default accent — *volt*, an electric lime-yellow with black type —
  heavier, tighter titles, tracked uppercase section labels in the accent, outlined cards and
  list rows, gradient primary buttons with a glow, bold uppercase tags, a larger start button,
  thicker progress bars. Light theme keeps the same character on light surfaces. All existing
  accents and both themes remain available in Settings.
- New app icons (512 and 180 px), rendered from the same palette.

### Program builder (no AI)

- 📋 **Build my program.** Answer five questions — goal (strength, muscle, fat loss, general
  fitness, endurance), experience, days a week, session length, equipment — plus a list of
  exercises to leave out, and get a complete weekly plan: the split that fits your days (full
  body A/B for two days, upper/lower for four, push/pull/legs for six), compounds first, sets
  and reps by goal, a progression policy per exercise, supersets when time is short, a
  conditioning finisher when the goal calls for one. Every pick says why it is there and offers
  alternatives; swap or remove anything before applying, then fine-tune in the Plan tab. It is
  deterministic, runs entirely on the device, needs no account and no AI provider, and says
  plainly that no exercise burns belly fat on its own. **[Guide →](docs/PROGRAM_BUILDER.md)**
- The intake wizard is now shared between the builder and the AI Coach, so answers given to
  one are the starting point for the other.
- Fixed: five API tests used fixed dates that fell out of the 12-week review window; fixtures
  are now relative to today.

### The AI Coach

openGym could always progress a plan. It could never *write* one, and it never looked at the
plan itself — the engine adjusted your weights inside whatever structure you had built, and the
effort ratings you logged were, by the app's own admission, read by nothing.

The Coach is an optional AI that does both jobs the engine deliberately doesn't: it designs
plans, and it changes them when your training says they should change. It runs as a CLI on your
own server, under your own provider account, and it is off until an admin turns it on.

- 🤖 **It builds you a plan.** A six-screen intake — goal, experience, days, session length,
  equipment, limitations, likes and dislikes — produces a complete weekly plan: routines,
  exercise selection, sets × reps, supersets, the week schedule, and a progression policy per
  routine with per-exercise overrides. Every exercise carries a sentence on why it is there.
  Don't like it? Say so in your own words ("swap the squats for split squats, Mondays are
  short") and the whole plan comes back revised.
- 🔍 **It reads what actually happened.** On demand, or weekly, or after every N sessions: sets
  hit and missed against their targets, effort trends, the stalls and deloads the engine fired,
  sessions you keep moving to another day, session length against the time you said you had,
  body weight against your goal, and muscle groups that got nothing. **Your RIR and RPE ratings
  finally have a reader.**
- ✅ **Changes you approve one at a time.** A review comes back as a list of discrete changes,
  each with a before → after and a rationale naming the evidence — "bench came in at RPE ≥ 9.5
  for three sessions and stalled twice; swapping to dumbbell press for four weeks". Tick the
  ones you want. Advice with no plan change attached goes in a separate notes section and
  applies nothing.
- ↩️ **Nothing is one-way.** Accepting snapshots your plan first, so one tap puts it back.
  Reverting a plan never touches a logged workout — the log is what happened.
- 🚦 **It knows when to say nothing.** A review that finds no reason to change anything says so
  and sends no notification. Suggestions you turn down are remembered, so the next review
  doesn't re-propose them without new evidence.
- 🔒 **The engine still owns your weights.** The Coach sets the plan and the policies; the
  deterministic progression engine still computes every session's target and still tells you
  why. Plans are where judgement lives, targets are where the math lives, and the math stays
  auditable and offline.
- 🧾 **A visible paper trail.** Every job, decision and applied change lands in a per-profile
  Coach log that syncs with your data and travels in your JSON backup.
- ⭐ **How did that feel?** An optional one-tap rating on the finish summary — too easy / about
  right / brutal, plus a note. The Coach reads both.

**For whoever runs the instance.** Both provider runtimes — Claude's Agent SDK and a pinned
OpenAI Codex CLI — ship inside the api image, so there is nothing to install and neither path
needs an API key. Enable the Coach, sign in (a `claude setup-token` you paste, or Codex's
ChatGPT device-code flow) and set spending caps entirely from the admin dashboard — no `.env`
editing, no restart. The card shows runtime version, sign-in state, jobs run today and the last
failure; it never shows anybody's intake answers, payloads or proposals. A **Fixture** provider
walks the entire loop with no AI account at all.

**For everyone else.** An instance with the Coach switched off is the app it was before, to the
byte: no new UI, no new requests, no change to the state you sync. Turning it on adds one
dismissible card until a profile consents, and consent is per profile — the admin enabling the
feature does not enable it for you. The consent screen lists exactly which categories of data
leave the server, names the provider, and says whose account pays. The mobile build has no
server and hides it; the demo runs it against a canned local provider so you can try the loop.

Under the hood: the provider runtime runs as an unprivileged user that cannot read `./data`,
with a scrubbed environment and no tools; every answer is validated against a closed list of
change types and the real exercise library before anyone sees it, with one repair round and
then a clean failure. A pasted Claude setup token is encrypted at rest with a key derived from
the instance secret; Codex's ChatGPT credential stays in Codex's own private cache, mounted
separately from app data and never copied into `coach.json`.

Documented in **[docs/AI_COACH.md](docs/AI_COACH.md)**, with setup walkthroughs for
[Claude](Claude-setup-instructions.md) and [ChatGPT/Codex](ChatGPT-setup-instructions.md) and
the design rationale in [openGym_AI_Strategy.pdf](openGym_AI_Strategy.pdf).

### The effort ratings, read back as statistics

v1.2.3 let you rate how hard a set was. Nothing then read that rating back — it lived in the set
label and nowhere else. Stats now answers the question the number was recorded for.

- 📊 **An Effort card in Stats** over 30d / 90d / 1Y / all time: average effort, the share of sets
  taken close to failure, and — always alongside them — how much of your training was rated at
  all. Rating is optional and off by default, so a partly rated history is normal; an average
  without its denominator would quietly speak for sets you never rated.
- **Week by week.** The weekly average with that week's set count in the tooltip, because the
  pair is the reading: volume up with effort up is fatigue accumulating, volume up with effort
  flat is the adaptation you were training for. Weeks resting on a single rated set are dropped
  rather than drawn.
- **Where the sets land.** The spread across the scale, not just the middle of it. Half your sets
  at failure and half in warm-up territory average out to a healthy-looking number; this is the
  chart that shows it.
- 🔥 **Hard-sets mode on the muscle map.** The same body diagram, counting only sets taken near
  failure — "where did the stimulus go" rather than "where did the volume go". A muscle can lead
  on set count and still never be trained hard.
- **Effort on the exercise curve.** Each session's dot on the top-set chart fills in as less is
  left in the tank, so the same weight moved with more in reserve stops reading as a flat line.
  Exercises with enough ratings also get an Effort curve of their own.
- **One history, whichever scale you use.** Everything aggregates internally in RIR and converts
  back for display, so a history that mixes your own RIR logs with imported RPE averages as one
  series instead of two half-empty ones. RIR charts count downward on the axis, so harder sets
  sit higher.
- Translated into all 12 UI languages.

## v1.2.3 — 2026-07-31

How hard a set was, in whichever of the two scales you already think in — and the ratings your
old app recorded come across with the rest of your history. Plus: the phone stops locking itself
mid-workout, the rest timer can hand time back as well as take it, and Settings is grouped by
what each thing actually affects.

### The screen stays on while you train

- ☀️ **Keep screen awake — Settings → *During a workout*, on by default.** Locking, unlocking
  and finding your place again between every set was the single most annoying thing about
  logging on a phone. The screen now stays lit for as long as a workout is running and lets go
  the moment you finish it, so nothing is held while you are not training.
- **It survives a tab switch.** Browsers release the lock whenever the page stops being visible,
  which is exactly what happens when you glance at a message. The lock is taken again each time
  the app comes back, rather than dying the first time you look away.
- **It follows the workout, not the screen you are on.** Checking Stats mid-session keeps the
  screen awake.
- **Where it isn't available, it says so.** iOS grants no wake lock in Low Power Mode, and older
  browsers have no Wake Lock API at all — the first is silent, the second shows the row disabled
  rather than offering a switch that does nothing. Needs HTTPS, like every other modern browser
  capability.

### Rest timer: take 15 seconds off, too

- ⏳ **A −15s button next to +15s.** The timer could only ever be extended or skipped outright;
  now it goes both ways. Taking off more than is left finishes the rest rather than counting
  into the negative — the same thing Skip does.
- **Rearranged so three controls fit.** The clock and the progress bar take the top row and the
  controls sit underneath: −15 and +15 together in number-line order, Skip pushed to the far
  edge so the button that ends the rest is not next to the one you tap to buy more time. On a
  wide screen it stays on one line. Tap targets are bigger than they were.
- **The bar is nearly opaque.** The set rows underneath were reading through it and making the
  clock hard to pick out.

### Settings, grouped by what it affects

- **General** (language, units) · **During a workout** (rest timer, keep screen awake, sounds,
  effort per set) · **Notifications** · **Appearance** (theme, body diagram, accent) · **Data**.
- The old grouping mixed axes: "Units & timer" put a display preference next to two workout
  behaviours, language sat under Appearance, and *Load starter plan* was buried between the
  backup actions and the destructive reset. Data now reads in the order you would use it — fill
  the plan, bring history over from another app, restore a backup, export one, wipe everything.
- Nothing was removed and no setting changed its meaning.

### Effort per set: RIR or RPE (#21)

- 🎯 **A third column on a working set, off by default.** Settings → *Effort per set* switches
  it between **Off**, **RIR** and **RPE**. It only appears on weighted rep sets: a plank or a
  treadmill row has nowhere to put it.
- **Two names for the same judgement.** RIR counts the reps you left in the tank; RPE reads the
  same effort off a 10-point scale, so RPE ≈ 10 − RIR. The setting has an (i) that lays the two
  scales side by side in a conversion table rather than explaining them in a paragraph.
- **Each set keeps the scale it was logged with.** Switching the setting changes what new sets
  ask for and nothing else — history is never silently rewritten, and a set logged as RIR 2
  still reads back as RIR 2 years later.
- **An unrated set stays unrated.** Blank and 0 are different things: RIR 0 says the set went to
  failure. So `−` on an untouched cell leaves it empty, `+` starts at the bottom of the scale
  and walks up in even steps, and stepping back off the bottom clears the cell again — a mistap
  is always undoable.
- **Nothing else reads the value.** Progression rules and estimated 1RM are unaffected; the
  rating is yours to look at, not an input to the maths.
- Upgrading keeps the column you had: a profile still carrying the old `showRir` flag — from
  this device, a sync, or a backup restored later — comes across as RIR.

### Import brings your ratings with it

- 📥 **The RPE Hevy and Strong export is no longer dropped.** An `RPE` column is read into the
  set, as is an `RIR` column if a file has one, and the import summary says how many sets
  arrived with a rating — plus where to switch the column on if it's off.
- A blank cell stays unrated rather than becoming 0. A written-out `0` counts as a rating on the
  RIR scale (a set to failure) but not on RPE, which starts at 1 — apps write 0 there to mean
  "nothing here", and reading it as an effort would stamp one on every unrated set in the file.
- Ratings above the scale are capped instead of thrown away, and junk in the column is ignored
  without losing the set.
- Backups already carried both fields and the setting, since a backup is the whole state — there
  are now tests pinning that, so it can't quietly stop being true.

## v1.2.2 — 2026-07-25

Training that moves on its own: an exercise can now be logged by time instead of reps, the
next weight follows a progression rule you choose rather than a single hard-coded hint, and
every lift carries an estimated 1RM. Plus a standalone mobile app, a shareable plan, and an
importer for your history from other apps.

### Timed sets and a timer for the set itself (#16)

- ⏱️ **Reps or time, per exercise.** Planks, hangs, wall sits, dead hangs and loaded
  carries no longer have to be filed under cardio to be timed. Each exercise in a routine
  picks its own mode, and a timed set can still carry weight for a weighted plank or a
  farmer's walk.
- ▶️ **A work timer, separate from the rest timer.** Start a timed set and it counts the
  hold down, beeping and buzzing at zero exactly as the rest timer does, then checks the
  set off itself. The two timers can never run at once — they mean opposite things.
- Finishing a hold early logs **the time you actually held**, not the target. A 38-second
  hold against a 45-second target is recorded as 38 seconds.
- The mode travels everywhere it should: routine editor, workout, history, exercise
  statistics (timed exercises chart their longest hold), the printable plan and the shared
  plan file.
- Plans made before this release are read exactly as they always were — nothing to migrate.

### Progression rules you can read (#17)

- 📈 **Pick a rule per routine, override it per exercise.** Linear progression, **Greyskull
  LP** (two straight sets plus an AMRAP final set, with double jumps and a 10 % reset),
  double progression through a rep range, or adding time for timed work. Or none at all.
- 🧾 **Every target explains itself.** "Every rep last time — 2.5 kg more." "Missed reps
  3 sessions running — reset to 55 kg and work back up." The rule is visible before you
  train, not after.
- The session opens with the right weights already in the rows, instead of suggesting them
  once you are standing at the bar.
- 🚫 **A bad session can't look like a good one.** Short reps count as a miss even when you
  checked the set off; a set you never checked counts as a miss because you did not do it.
  Nothing advances the load on a session that fell apart.
- Stalls and deloads are worked out from your log every time they are needed. Nothing is
  written back into a finished workout and no counters are stored, so fixing a mistyped set
  immediately produces the right next target.
- Lower-body lifts step up in larger jumps than upper-body ones by default, and any
  exercise can set its own step.
- Bodyweight exercises progress in **reps**, because there is no load to add to a push-up
  and no load to take off it either.

### Estimated 1RM (#18)

- 💪 **An estimated one-rep max for every lift**, in the exercise progress card (with its
  own curve you can switch to) and in the exercise detail sheet.
- It always names the set it came from — "from 90 kg × 5 on 15 Jul" — because an estimate
  off a heavy triple and one off a set of ten are very different claims.
- 🧮 **A calculator** for a set you have not done yet, so the number is reachable before
  there is any history.
- Epley by default, and it **refuses to guess above 12 reps**, where the common formulas
  disagree by double digits.
- A new best estimate is reported at the end of a workout separately from a weight PR —
  same weight for more reps is real progress, but it is not a heavier lift.

### Share a plan

- 📤 **Send someone your plan.** Plan → *Share your plan* writes a small file with your
  routines, the week schedule and any custom exercises they use — and nothing else. No
  workouts, no weigh-ins, no settings.
- Importing **merges**: shared routines arrive as new ones with fresh ids, custom exercises
  are matched by name so they are not duplicated, and your own plan is never overwritten.
  Taking the week schedule with it is optional.
- 🖨️ **A printable plan** (Save as PDF) laid out so a single exercise never breaks across
  a page.

### Fixes

- A shared plan file naming an exercise this build doesn't have can no longer take the app
  down. Unknown ids are dropped on import, anything that slips through renders as a
  placeholder you can delete, and an error boundary around the screens means a bad state is
  recoverable by switching tabs instead of reloading.
- Importing from another app converts weights **per row**, not per file. FitNotes writes the
  unit on each set, so a mixed export used to land 185 lb as 185 kg.
- Numbers follow the UI language instead of a hardcoded locale, which was putting Swiss
  apostrophes ("7'535 kg") in front of everyone. Volume stays in your own unit rather than
  switching to tonnes, which was wrong for pound profiles.
- Taking over a week schedule from a shared plan now really replaces Monday–Sunday instead
  of only the days the shared file happened to fill.
- The body-weight slider's ceiling follows your unit (300 kg / 660 lb).
- "Best: 85 Kg" is capitalised correctly again.

### One codebase, two flavors

openGym is also a standalone mobile app — and it ships as a direct APK download, not
through app stores.

- 📱 **Standalone mobile app.** The same frontend now also builds as a native iPhone /
  Android app (Capacitor) — the install-and-done flavor of openGym: no account, no server,
  no sync. Everything stays on the phone.
  - State is mirrored into a file in the app's private storage on every change, so your
    log survives even when the OS evicts WebView storage (iOS does).
  - The workout-day reminder becomes a **native notification** scheduled on the weekdays
    your plan actually has a routine — no push server involved.
  - Backups go out through the OS **share sheet** (Files, AirDrop, mail…).
  - Exercise images/animations load from the same CDN as the live demo.
  - `npm run build:mobile`, then open `android/` in Android Studio or `ios/` in Xcode —
    see **docs/MOBILE.md**. `NOTICE.md` now carries an AGPL §7 app-store exception.
- 🤖 **Android APK, no Play Store.** The official build is a signed, sideloadable APK
  (~4.5 MB) from [opengym.duarte-santos.ch](https://opengym.duarte-santos.ch) — deliberately
  store-free. docs/MOBILE.md covers building and signing your own.
- 🍎 **iOS reality check.** Apple permits no installs outside the App Store, so there is no
  iOS download; the docs explain the free options (self-hosted PWA on the home screen, or
  running the native app onto your own iPhone from Xcode).

- 📥 **Import your history from another app.** Settings → Data → *Import from another app*
  reads an export from **FitNotes** (both the Android and the FitNotes 2 iOS format),
  **Strong** and **Hevy**, and pulls body-weight history out of an **Apple Health** export.
  Anything else with a date, an exercise name and weight/reps columns is read too.
  - Every row becomes a set, grouped into workouts by date, so your history arrives with
    its real dates rather than as one lump. Hevy and Strong also carry session length, so
    the activity heatmap fills in properly.
  - Exercise names are matched against the 1,324-exercise library — parenthetical
    qualifiers like "(Barbell)" and shorthand like BB/DB are normalised, and a curated
    table covers the plain names people actually log ("Bench Press", "Squat", "RDL").
    Where a name is genuinely ambiguous it is *not* guessed at: it becomes one of your own
    exercises instead, because filing years of training under the wrong lift is worse than
    an unmatched name you can see and fix.
  - A summary shows what will happen — workouts, sets, how many exercises matched, which
    ones didn't, and whether weights need converting — before anything is written.
  - Importing is idempotent: days you already have data for are left alone, so running it
    twice, or importing from two apps, never duplicates a workout.

## v1.2.1 — 2026-07-23

A muscle map across the app, and a live demo you can try without installing anything.

- 💪 **Muscle map.** Three places now show which muscles your training actually reaches, drawn on a
  front-and-back body diagram shaded like the activity heatmap — more accent means more work.
  - **Stats → Muscle balance** aggregates a week, 30 days, 90 days or everything, lists your
    hardest-worked muscles with their set counts, and names the ones that got *nothing* in that
    period. That last list is the point of the card: the gaps are what you'd otherwise never notice.
    Tap any muscle to read its name and volume.
  - **Routine editor** previews what a session hits as you build it, so a hole in the plan shows up
    before you train around it for a month.
  - **The finish screen** shows what you just trained.
  - Load is counted in *effective sets* — a set counts fully for the exercise's target muscle and
    partially for its supporting ones — not in kilograms, because 100 kg of leg press and 12 kg of
    lateral raise say nothing about which muscle worked harder. Shading is relative within the
    period you're looking at, so the map always reads as a balance rather than an absolute.
  - Settings → Appearance → **Body diagram** switches between a male and female figure.
  - The exercise dataset spells muscles inconsistently ("delts", "deltoids" and "shoulders" are one
    muscle); all 50 spellings it uses are normalised onto the 18 the diagram can draw. Custom
    exercises, which only carry a body part, fall back to it. The geometry is ~90 kB and loads on
    demand, so the initial bundle is unchanged.
- 🐛 **Fixed: finishing a workout from its last exercise could blank the whole app.** The
  per-exercise weight sheet read the running workout without checking it was still there, and
  finishing clears it while that sheet is still on screen.
- ▶️ **Live demo** at [duartesantos8.github.io/openGym](https://duartesantos8.github.io/openGym/) —
  a browser-only build (`VITE_DEMO=1`) published to GitHub Pages on every push to `main`. It boots
  into guest mode with a seeded example profile (12 weeks of Push/Pull/Legs, weigh-ins, PRs) so
  every screen has something to show, and it never talks to a server. Passkeys, sync and the admin
  dashboard stay exclusive to self-hosted instances, which is where the backend lives.
- 🖼️ Builds can point the exercise media elsewhere via `VITE_IMG_BASE` / `VITE_GIF_BASE` — the demo
  serves the ~140 MB dataset from a CDN instead of shipping it. The default (`img/` and `gif/` next
  to the app) is unchanged.

## v1.2.0 — 2026-07-23

A complete visual redesign. Same app, same data — every screen redrawn.

### A designed interface, not an assembled one

- 🎨 **Rebuilt design system.** One type scale carrying hierarchy through size instead of making
  everything bold, a neutral surface ramp instead of saturated blue-greys, hairline separators
  instead of outlined boxes, and motion that acknowledges a press rather than animating for
  decoration. Light and dark are both first-class, and the eight accent colours now pick their
  label colour by measured contrast — the default green in light mode was failing WCAG AA on
  every primary button before.
- ✏️ **A hand-drawn icon set** (77 icons, single stroke weight, drawn on one 24×24 grid) replaces
  every emoji in the interface. Emoji render differently on each platform, sit on their own
  baseline and can't take a theme colour, which is what made the old UI feel stitched together.
  Icons inherit the surrounding text colour and optical size.
- 🏋️ **Routine icons.** Picking an icon for a routine now offers a grouped set — strength,
  equipment, cardio, recovery — instead of an emoji keyboard. Routines you already made keep
  their look: the old emoji are mapped forward automatically, so nothing to migrate and nothing
  to redo.
- ▶️ **New tab bar** with a raised Start button that turns into a pulsing orange Resume while a
  workout is running.
- 🏠 **Home reads as a plan for today** — week strip, today's session as one tappable row, body
  weight, and your streak.

### Charts

- 📈 **Axis labels, gridlines and the target-weight line are visible again** in dark mode. They
  were painted with colour variables that no longer existed, which silently fell back to black
  on black — and to no stroke at all for the lines.
- 💬 **The hover readout stays on screen.** It used to be positioned with a fixed offset that
  assumed one label width, so the first and last point pushed it under the chart's clip; it's now
  placed from its measured size and kept inside the frame, dropping below the point when the
  point sits high enough that the label would cover the value it reports.
- 🖱️ **It also goes away again** — moving off the chart now clears the readout, crosshair and
  marker, which previously stayed until you hovered somewhere else.

## v1.1.3 — 2026-07-22

Admin dashboard for self-hosters (opt-in — off by default), equipment filtering, and
workout-screen fixes.

### Admin dashboard

- 🛠️ **Admin dashboard** (Settings → Admin dashboard) for whoever runs the instance: a users
  overview with workout counts and last-active times, plus a per-user drill-down into their full
  workout history and body-weight log.
- 🟢 **Live "training now"** — see who's mid-workout in real time, with their current exercise and
  set progress, updated by a lightweight heartbeat while a workout is on screen.
- 🚫 **Disable / enable accounts** — a disabled account is signed out and locked out everywhere
  until you re-enable it.
- 🔑 **Invite-only signup** (optional) — require an invite code to create a profile; generate and
  revoke codes from the dashboard. Existing accounts are unaffected.
- ⚙️ Configured via environment: `ADMIN_UIDS` (comma-separated user ids who are admins) and
  `INVITE_ONLY=1`; both default off, so a fresh instance stays open with no admin. See
  `.env.example`. Admin access is gated by your passkey and enforced server-side.

### Exercises & workout

- 🏋️ **Filter exercises by equipment** (#6). A second filter row under the body parts lets you
  narrow the list to what you actually have — body weight, dumbbell, barbell, cable, band, and so
  on — in both the Exercises library and the exercise picker. The options adapt to what you've
  already selected and are ordered by how many exercises use them, so every combination on screen
  has results behind it and the row stays short. Building a bodyweight-only plan is now two taps
  per body part.
- 🔎 **Minimize the exercise animation during a workout** (#12). A ⤡ Minimize / ⤢ Expand button
  on the animation shrinks it to a thin strip so the set rows sit right under your thumb — no more
  scrolling past a big GIF to tick off a set. Your choice is remembered and applied to every
  exercise and future workout until you change it, so you set it once. Tapping the animation still
  pauses/plays it as before.
- ⏱️ **Fixed: the rest timer froze at 0:01** (#14) instead of counting down to the end. It also
  meant the timer could only be cleared with Skip, and a redundant "rest over" push notification
  could still fire.

## v1.1.2 — 2026-07-22

Custom exercises, full localization, and input fixes.

### Custom exercises (#11)

- ✨ **Create your own exercise** from the exercise picker or the Exercises tab: a name and a
  body part is all it takes. Your search text is pre-filled as the name, so "no match" flows
  straight into "create it".
- 📝 **Optional description** — setup, cues, anything you want to remember. It shows on the
  exercise's detail and config sheets (where a built-in exercise would show its animation),
  and it's searchable, so you can find your own exercises by their cues too.
- 🏋️ Custom exercises behave like built-in ones everywhere — routines, supersets, workout
  logging, weight suggestions, PRs, stats and history. The animation stays blank by design.
- 🏃 Pick the *cardio* body part and it logs time + speed instead of weight × reps, like the
  built-in cardio exercises.
- ✏️ Edit (rename, change body part or description) or delete your custom exercises — from
  their detail sheet in the Exercises tab, or straight from the exercise inside a routine via
  "Edit or delete this exercise". Deleting removes them from your routines; already-logged
  workouts keep their sets and still show the exercise name. (The routine sheet's old "Remove
  exercise" button is now labelled "Remove from routine", so the two are no longer confusable.)

### Localization (#7)

- 🌍 **12 UI languages**: English, Deutsch, Español, Français, Italiano, Português, Polski,
  Türkçe, Русский, 中文, 한국어, हिन्दी. Pick yours under Settings → Appearance → Language;
  the choice syncs with your profile like the theme does.
- 📖 **Localized exercise instructions** for 10 of those languages (all except German and
  Portuguese, which the upstream dataset doesn't cover yet — those fall back to English),
  covering all 1,324 exercises. Body-part filters, equipment and muscle tags are translated
  too; exercise *names* stay English (upstream limitation). Custom exercises are translated too.
- 📅 Dates, weekday and month labels follow the selected language.
- ⚡ Zero cost when unused: the app still ships English-only by default. Each UI language is a
  ~7 kB chunk and each instruction pack ~80–120 kB (gzipped), downloaded only when you switch —
  the initial bundle size is unchanged.
- 🛠️ New `scripts/build-instructions.mjs` regenerates the instruction packs from the upstream
  dataset; translations live in `frontend/src/locales/` (PRs welcome — it's one flat
  English-string → translation map per language).
- Known gaps: push notification texts (sent by the server) and plural forms in some languages
  are approximated; happy to take corrections from native speakers.

### Fixes

- ⌨️ Weight and other numeric fields now accept a comma as decimal separator ("33,5") — iOS
  decimal keyboards in many locales only offer a comma, which previously reset the field to 0.
  Partial input like "33," no longer snaps to 0 while typing. (#13)
- 📱 Fixed the exercise-config sheet (Sets / Reps / Weight, and the cardio variant) overflowing the
  screen edge on narrow phones — the Weight stepper was clipped and could make the whole page pan
  sideways in iOS Safari. Steppers now shrink to fit the viewport. (#10)
- 🛡️ Added a global horizontal-overflow guard so a single too-wide element can no longer knock the
  page layout off-scale.

## v1.1.1 — 2026-07-21

Reliability fixes for the push notifications shipped in v1.1.0, found through live testing:

- 🌍 Workout day reminder now fires by each user's own browser-detected timezone instead of a
  single server-wide one — works correctly regardless of where the server runs, and follows you
  automatically if you travel.
- 💾 Settings changes (like the reminder time) are flushed to the server immediately when the tab
  backgrounds or closes, instead of relying solely on a 1.5s debounce that could get cut short.
- ⏱️ Reminder check tightened from a 60s to a 10s interval, and pushes are now marked
  `urgency: 'high'` — cuts avoidable delay on top of it, though delivery time is ultimately up to
  Apple/Google's push relay.
- 🪵 Push send failures are now logged instead of silently swallowed.

## v1.1.0 — 2026-07-21

- 🐳 Prebuilt Docker images published to `ghcr.io/duartesantos8/opengym-{api,web}` (amd64 + arm64)
  via GitHub Actions, so self-hosting no longer requires building from source. `docker compose pull`
  grabs them; `docker compose up -d --build` still builds locally if you'd rather.
- 🔔 Push notifications: rest-timer-over alert (fires even if the app is closed) and an optional
  daily reminder on days you have a workout planned but haven't logged one yet. Opt in per-profile
  in Settings — requires a signed-in passkey profile. Backend gains one dependency (`web-push`);
  VAPID keys are generated on first run.
- 🐛 Fixed the rest timer stalling when the tab/app is backgrounded — it's now anchored to a real
  timestamp instead of a plain per-second counter, so it stays accurate after you come back.

## v1.0.0 — 2026-07-20

First public release. A complete, self-hostable gym & body-weight tracker.

**Highlights**
- ⚖️ Body-weight tracking with an interactive chart + goal line
- 🏋️ Weekly routine planner over 1,324 exercises with animated demos
- ▶️ Guided workouts: body-weight check-in, pre-filled weights, rest timer, PR detection, per-exercise weight tracking
- 🔗 Supersets and 🏃 cardio (time + speed) logging
- 🗓️ Per-day rescheduling without touching your weekly plan
- 🟩 GitHub-style activity heatmap (by time trained)
- 🔑 Passkey (WebAuthn) login with per-profile data that syncs across devices
- 🎨 Light/dark themes + 8 accent colors, synced to your profile
- 📦 JSON export/import, guest mode, PWA install, no telemetry

**Stack**
- React 19 + Vite (React Router, Zustand)
- Node backend, no framework, single dependency (`@simplewebauthn/server`), JSON-file storage
- nginx + multi-stage Docker so `docker compose up` builds and serves everything

**Notes**
- Exercise media (~140 MB) is fetched from [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) on first run.
- Licensed under GNU AGPL v3.0.
