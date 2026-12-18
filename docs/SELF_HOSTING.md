# Self-hosting G-Gym

G-Gym is two small containers (a web server and an API) plus a folder of your data.
This guide takes you from "just cloned it" to "using it from my phone over the internet".

## 1. Run it locally (5 minutes)

Requirements: [Docker](https://docs.docker.com/get-docker/) with the Compose plugin.

```bash
git clone https://github.com/DuarteSantos8/gym-app opengym
cd opengym
cp .env.example .env
docker compose pull   # prebuilt images from ghcr.io (amd64 + arm64) — or skip and build from source
docker compose up -d
```

- First start downloads the exercise images/GIFs (~140 MB) once into `app/img` and `app/gif`.
- Open **http://localhost:8080** and create a profile with a passkey.
- Rather build from source than pull prebuilt images? Skip `docker compose pull` and run
  `docker compose up -d --build` instead — no Node needed locally either way.

Check it's healthy:

```bash
docker compose ps
curl http://localhost:8080/api/health      # {"ok":true,...}
```

Logs: `docker compose logs -f`. Stop: `docker compose down`.

## 2. Understand the passkey requirement (important)

G-Gym signs you in with **passkeys** (WebAuthn). Browsers enforce two rules:

1. Passkeys are bound to an exact **hostname** (`RP_ID`).
2. They only work over **HTTPS** — with one exception: `http://localhost`.

So `http://localhost:8080` works on the machine running Docker, but **another device (your
phone) cannot use `http://<your-LAN-ip>:8080`** — that's neither localhost nor HTTPS, so the
passkey prompt won't appear. To use G-Gym from your phone you need a real HTTPS hostname.

(You can still open it over LAN in **guest mode**, which stores data only in that browser.)

## 3. Expose it over HTTPS on your own domain

Put G-Gym behind something that terminates TLS for a hostname you control, then point it at
the `web` container. Pick whichever you already run:

### Option A — Cloudflare Tunnel (no open ports)

1. Create a tunnel and route `gym.example.com` → `http://<docker-host>:8080`.
2. Cloudflare gives you HTTPS automatically.

### Option B — Caddy (automatic Let's Encrypt)

Bundled: `docker-compose.caddy.yml` adds a Caddy container that proxies to `web:80` and keeps
its certificates in a volume. Set `DOMAIN`, `WEB_BIND=127.0.0.1` and the `RP_ID`/`ORIGIN`
lines in `.env`, open ports 80 and 443, then

```bash
docker compose -f docker-compose.yml -f docker-compose.caddy.yml up -d --build
```

A step-by-step VPS walkthrough (in Italian) is in [DEPLOY_VPS.md](DEPLOY_VPS.md). Running Caddy
on the host instead is a two-line Caddyfile:

```caddy
gym.example.com {
    reverse_proxy localhost:8080
}
```

### Option C — Traefik / nginx / Nginx Proxy Manager

Route `gym.example.com` (HTTPS) → `web:80` (or `<docker-host>:8080`). Any reverse proxy works —
G-Gym only needs the browser to reach it over `https://gym.example.com`.

Then set your domain in `.env` and restart:

```bash
# .env
RP_ID=gym.example.com
ORIGIN=https://gym.example.com
WEB_PORT=8080
RP_NAME=G-Gym
```

```bash
docker compose up -d
```

Visit `https://gym.example.com`, create your profile, and add it to your home screen
(iOS: Share → Add to Home Screen · Android: ⋮ → Add to Home screen).

> Changing `RP_ID` later invalidates existing passkeys (they were bound to the old hostname).
> Pick your domain before people register.

## 4. Multiple users

Anyone who can reach the URL can create their own profile — each gets isolated data. That's the
default: open signup, no admin.

If you'd rather control who gets in, two optional settings in `.env` turn that around:

```bash
ADMIN_UIDS=youruserid      # comma-separated; these users get the admin dashboard
INVITE_ONLY=1              # new profiles need an invite code
```

Register your own passkey profile first, then find your id in `./data/db.json` under `users[].id`
and put it in `ADMIN_UIDS`. You'll get an **Admin dashboard** link in Settings: who's training
right now, each user's workout history and body weight, the ability to disable an account (signed
out and locked out everywhere until you re-enable it), and — with `INVITE_ONLY=1` — generating and
revoking invite codes. Existing accounts keep working when you switch invite-only on. Admin access
is gated by your passkey and enforced server-side, so it needs no separate login.

### Roles, access time and credits

Each account is a **user** or a **personal trainer**, and has access time sold in credits: a month
costs 1 credit for a user and 10 for a trainer (a trainer's clients do not use credits of their
own, see below). From an account's page in the dashboard you give it 1, 3, 6, 12 or
24 months, or unlimited; the credits are worked out from the role, time still left is extended
rather than lost, and every grant goes into a ledger (`db.json` → `grants`) with who gave it and
when. The latest grant can be undone.

- An invite code carries the role and the starting time of the account that signs up with it
  ("none" creates it locked, waiting for a grant).
- When the time runs out the app shows an "access expired" screen: the account can still sync,
  export a backup and sign out; everything else answers `402` until it gets more time. Admins never
  expire.
- Accounts created before this existed are unlimited. With `INVITE_ONLY` off, anyone who signs up
  without a code is unlimited too, so set `INVITE_ONLY=1` if you sell access.
- The app works offline, so the lock is enforced by the server and the app screen, not on data
  already on a phone.

**Personal trainers and their clients.** A trainer opens **Settings → My clients**, creates an
invite code and gives it to a client; the account created with it is that trainer's client.

- A client has no access time of its own and uses no credits: it can train while its trainer can,
  plus 7 days after the trainer's time runs out. If the admin disables the trainer, or makes it a
  normal user (refused while it still has clients), its clients are suspended at once. Nothing is
  deleted: renewing or re-enabling the trainer brings them back.
- A trainer sees only its own clients — name, number of workouts, date of the last one — and can
  pause or resume each of them. A paused client is locked and does not count toward the limit.
- The admin can set how many active clients a trainer may have (none set = no limit) from the
  trainer's page, and can detach a client from its trainer. A client can also leave its trainer
  from Settings or from the locked screen. Either way it becomes a normal account with no time,
  locked until the admin gives it some.
- **Assigned routines.** From a client's page the trainer picks routines from its own plan (and,
  optionally, their week days) and sends them. The server keeps them in
  `data/ptplan-<client id>.json`, separate from the client's own data, so the client's sync can't
  overwrite them; the client's app picks them up when it opens. The client can change weights, sets
  and alternatives, but not the exercises; sending again replaces the client's copy, and removing
  them deletes it. The file is deleted when the client leaves or is detached.
- **Progress.** The trainer opens a client's progress: workouts in the last 30 days and per week,
  the strength trend (estimated 1RM) of the exercises the client does most, and recent workouts
  set by set. Body weight and measurements (including the weight logged with a workout) are shown
  only if the client turns on **Settings → Share body data**; leaving the trainer turns it off.
  Notes and settings are never sent to the trainer.
- **Notifications** (for devices with notifications on): a client is told when its trainer sends
  or removes routines; any account with an end date is told 7 days and again 1 day before its
  access ends; a trainer whose time ran out is told until when its clients can still train. Access
  notices go out between 9:00 and 21:00 in the user's time zone (UTC if they never set a reminder).

Prefer to keep the whole thing off the open internet? A VPN or an auth proxy (Authelia, Cloudflare
Access…) in front still works, and composes with the above.

## 5. Backups

Everything is in `./data`:

```bash
tar czf opengym-backup-$(date +%F).tar.gz data/
```

That archive contains all profiles, passkeys and workout history. Restore by unpacking it back
into the project folder. (Individual users can also export their own data as JSON from Settings.)

On a Linux server, `scripts/server-setup.sh` schedules `scripts/backup.sh` every night: it keeps
the last 14 archives in `./backups` and, once `giannigym-backup --setup-offsite` has been given a
write-only pre-authenticated request URL of an Oracle Object Storage bucket, also uploads each
archive encrypted with AES-256 (key in `/etc/giannigym/backup.key`; keep a copy of it elsewhere).
The admin dashboard shows the result of the last run. With `giannigym-backup --setup-alert` and
a check URL from a dead man's switch service such as Healthchecks.io, each nightly run pings the
URL on success and `URL/fail` on failure, so you get an e-mail when a backup fails or does not
run at all. Step-by-step (in Italian):
`docs/DEPLOY_VPS.md`, section 7.

## 6. Notifications

G-Gym can push two kinds of alert to your phone/desktop, even when the app isn't open:
rest-timer-over, and a reminder on days you have a workout planned but haven't logged one yet.
Turn it on per-profile in **Settings → Notifications** (requires a signed-in passkey profile and
HTTPS — see section 3).

No setup needed server-side, and nothing to configure per timezone: VAPID keys are generated on
first run and saved to `./data/vapid.json`, and each user's browser reports its own timezone
automatically when they turn the reminder on — it fires at their local time, and follows them if
they travel, regardless of what timezone the server itself runs in.

**Keep screen awake** (Settings → *During a workout*) has the same transport requirement: the
Wake Lock API is only available over HTTPS or on `http://localhost`, so on a plain-LAN-IP
instance the switch shows as unsupported. Nothing to configure server-side either way, and iOS
refuses the lock while the phone is in Low Power Mode.

## 7. Updating

Running prebuilt images:

```bash
git pull                    # picks up compose/config changes
docker compose pull
docker compose up -d
```

Building from source instead:

```bash
git pull
docker compose up -d --build
```

The app shell is versioned (`?v=N`) so clients pick up changes on next load. Your `./data` and the
downloaded media are untouched.

## 8. The AI Coach (optional)

The Coach is an AI that designs training plans and reviews them against what your users
actually log. It is **off on a fresh instance**, and turning it on is entirely a dashboard job
— there is nothing to install and nothing to put in `.env`.

### What you are signing up for

The account is yours: every plan or review is one session on the provider account you connect,
so budget for it and use the caps below. The built-in choices are Claude's official Agent SDK
and a pinned OpenAI Codex CLI. Neither requires an API key: Claude uses an owner-created setup
token, while Codex uses ChatGPT's device-code sign-in and stores its refreshable CLI cache only
in the private `./data/codex` volume. Use the Codex option only on a trusted, owner-controlled
server; that cache is equivalent to a password and must not be exposed to users or public code.

### Turning it on

1. Open **Settings → Admin dashboard → AI Coach** and flip the switch.
2. Pick one built-in provider:
   - **Claude Code**: on a trusted computer where you use Claude Code, run `claude setup-token`.
     Complete its normal browser sign-in, copy the printed token, then choose **Add CLI token**
     in G-Gym. The token is encrypted at rest and passed only to the isolated Agent SDK job.
   - **OpenAI Codex CLI**: choose **Sign in with ChatGPT**, then use the link and one-time code
     on a trusted browser or iPad. This is Codex's device-code login; G-Gym never receives a
     ChatGPT password, API key, browser callback, or access token. Its private CLI cache lives
     in `./data/codex` and is refreshed by Codex itself.
3. Hit **Test the Coach**. Green means a real round-trip to the selected provider worked.

The card then shows the runtime, credential state, jobs run today and the last failure, if any.
For the complete no-API-key Codex flow, see [ChatGPT-setup-instructions.md](../ChatGPT-setup-instructions.md).

### Limits

Set a per-user daily cap (default 10) and, on a shared instance, an instance-wide one. Both
are in the same card; `0` means no limit. Nothing else meters spend, so these are worth
setting before you hand the instance to a family.

### What your users see

Nothing, until they opt in. Each profile gets a **Meet the Coach** card explaining exactly
which categories of their data would leave the server, naming the provider, and stating that
it runs under your account. Declining leaves the app exactly as it was.

You cannot read their intake answers, their payloads or their proposals — the admin card shows
counts, timings and error classes only. That is deliberate: enabling a feature and reading
people's training notes are different powers.

### What leaves the box

Only the profile that asked, and only: their plan, the training window under review, their
weigh-ins and goal weight, their intake answers, and their unit/language/effort scale. Names,
passkeys, push subscriptions and every other profile's data stay here. The job itself runs as
an unprivileged user that cannot read `./data` at all — the CLI sees its own payload and
nothing else.

### Trying it without an account

Select the **Fixture (testing)** provider. It answers with a canned but structurally real
proposal, so you can walk the whole loop — intake, proposal, accept, revert — before
connecting anything that costs money.

### When it breaks

| Symptom | Fix |
|---|---|
| "The Coach couldn't sign in to its provider" | For Claude, replace the setup token. For Codex, disconnect and complete **Sign in with ChatGPT** again. |
| "The Coach isn't installed properly" | A bundled provider runtime is missing — rebuild the API image with `docker compose up -d --build`. |
| "The Coach is resting" | A daily cap was hit. Raise it, or wait. |
| "answered with something the app couldn't use" | The model produced output that failed validation twice. Usually transient; try again. |
| Everything is grey and says force-disabled | `COACH_DISABLED=1` is set in the environment. |

Users never see the provider's own error text — that goes to the admin card, where someone can
act on it.

## Troubleshooting

| Symptom | Fix |
|---|---|
| No passkey prompt on my phone | You're on `http://` or an IP, not HTTPS. Set up a domain (section 3). |
| "verification failed" on login | `RP_ID`/`ORIGIN` don't match the URL in the address bar. Make them exact, restart. |
| Media didn't download | `docker compose logs media`. Re-run `docker compose up -d`, or run `./scripts/fetch-media.sh`. |
| Port 8080 already used | Set `WEB_PORT=9090` in `.env` (and update `ORIGIN` for local testing). |
| No "Notifications" option in Settings | Requires a signed-in profile and HTTPS (or `localhost`) — guest mode and plain HTTP over LAN can't subscribe. |
| Day reminder fires at the wrong time | Toggle it off and on in Settings so it re-detects your browser's timezone (also happens automatically on every app load — see section 6). |
| Want to reset a stuck login | Delete the cookie in your browser; sessions are just signed cookies. |
| `docker compose pull` fails with "denied" / "unauthorized" | The prebuilt images aren't published yet, or need to be, or the GHCR package is still private — build from source instead (`docker compose up -d --build`). |
