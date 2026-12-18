#!/bin/sh
# Daily copy of G-Gym's data folder (profiles, passkeys, every user's workouts).
#
#   giannigym-backup                    back up now (asks for sudo itself); also uploads the
#                                       encrypted copy when the off-server copy is set up
#   giannigym-backup --setup-offsite    set up the off-server copy (Oracle Object Storage)
#   giannigym-backup --show-key         print the key that decrypts the off-server copies
#   giannigym-backup --setup-alert      e-mail me if a nightly backup fails or does not run
#   giannigym-backup --local-only       skip the upload and the alert (giannigym-update uses this)
#   scripts/server-setup.sh schedules it every night
#
# Keeps the last KEEP archives (default 14) in BACKUP_DIR (default <repo>/backups), plus a
# `latest.tgz` link. That protects against a bad update or a corrupted file.
#
# Off-server copy: each archive is encrypted (AES-256, key in /etc/giannigym/backup.key) and
# uploaded with a write-only "pre-authenticated request" URL of an Object Storage bucket, so
# nothing has to be installed and the URL cannot read or list what is already in the bucket.
# The bucket's own lifecycle rule deletes old copies. See docs/DEPLOY_VPS.md, section 7.
#
# The result of the last run goes to data/backup-status.json, which the admin panel shows.
#
# Alert: with a check URL from a "dead man's switch" service (e.g. Healthchecks.io) in
# /etc/giannigym/alert.conf, every run pings it: the URL on success, URL/fail on failure.
# The service e-mails when a failure arrives or when no ping arrives in time (server off,
# timer broken), which is the case the admin panel cannot see.
set -eu

# data/ belongs to root (the API container writes it): elevate when run as a normal user.
if [ "$(id -u)" != 0 ]; then exec sudo "$(readlink -f "$0")" "$@"; fi

ROOT=$(CDPATH='' cd -- "$(dirname -- "$(readlink -f "$0")")/.." && pwd)
DATA=${DATA_DIR:-$ROOT/data}
DEST=${BACKUP_DIR:-$ROOT/backups}
KEEP=${KEEP:-14}
ETC=${GIANNIGYM_ETC:-/etc/giannigym}
CONF=$ETC/offsite.conf
ALERT=$ETC/alert.conf
KEY=$ETC/backup.key
STATUS=$DATA/backup-status.json
CIPHER="-aes-256-cbc -pbkdf2 -iter 200000"
MODE=${1:-}

new_key() {
  mkdir -p "$ETC"; chmod 700 "$ETC"
  if [ ! -s "$KEY" ]; then (umask 077; openssl rand -base64 32 > "$KEY"); echo "new key created"; fi
}

case "$MODE" in
  --show-key)
    [ -s "$KEY" ] || { echo "no key yet: run  giannigym-backup --setup-offsite" >&2; exit 1; }
    cat "$KEY"; exit 0 ;;
  --setup-offsite)
    echo "Paste the pre-authenticated request URL of the bucket (it ends with /o/), then Enter:"
    read -r URL
    URL=$(printf '%s' "$URL" | tr -d '[:space:]')
    case "$URL" in */o) URL="$URL/" ;; esac
    if ! printf '%s' "$URL" | grep -Eq '^https://[A-Za-z0-9.-]+\.(oraclecloud\.com|oci\.customer-oci\.com)/p/[^/]+/n/[^/]+/b/[^/]+/o/$'; then
      echo "That is not a bucket pre-authenticated request URL (https://…/p/…/n/…/b/<bucket>/o/)." >&2
      echo "Create it on the bucket itself, not on one object, with access 'Permit object writes'." >&2
      exit 1
    fi
    new_key
    (umask 077; printf 'OFFSITE_URL=%s\n' "$URL" > "$CONF")
    echo
    echo "Off-server copy set up. This is the key that decrypts the copies:"
    echo
    echo "    $(cat "$KEY")"
    echo
    echo "Save it now outside the server (e.g. in the iPhone Passwords app). Without it the"
    echo "copies cannot be opened. 'giannigym-backup --show-key' prints it again."
    echo
    echo "Testing with a backup now…"
    MODE="" ;;
  --setup-alert)
    echo "Paste the ping URL of the check (e.g. https://hc-ping.com/…), then Enter:"
    read -r URL
    URL=$(printf '%s' "$URL" | tr -d '[:space:]'); URL=${URL%/}
    if ! printf '%s' "$URL" | grep -Eq '^https://[A-Za-z0-9.-]+(:[0-9]+)?/[^ ]+$'; then
      echo "That is not a ping URL (https://…)." >&2; exit 1
    fi
    mkdir -p "$ETC"; chmod 700 "$ETC"
    (umask 077; printf 'ALERT_URL=%s\n' "$URL" > "$ALERT")
    echo "Alert set up. Testing with a backup now: the check should turn green."
    MODE="" ;;
  ""|--local-only) ;;
  *) echo "unknown option: $MODE" >&2; exit 2 ;;
esac

# Ping the alert service when this run ends, however it ends (an error stops the script early).
ALERT_URL=""; MSG=""
if [ "$MODE" != "--local-only" ] && [ -s "$ALERT" ]; then ALERT_URL=$(sed -n 's/^ALERT_URL=//p' "$ALERT" | tail -n1); fi
ping_alert() {
  if curl -fsS --retry 3 --connect-timeout 10 --max-time 30 -o /dev/null --data-raw "$2" "$ALERT_URL$1" 2>/dev/null; then
    echo "alert service notified (${1:-ok})"
  else
    echo "could not reach the alert service" >&2
  fi
}
on_exit() {
  rc=$?
  if [ -n "$ALERT_URL" ]; then
    if [ "$rc" = 0 ]; then ping_alert "" "${MSG:-backup ok}"; else ping_alert /fail "${MSG:-backup stopped with an error (exit $rc)}"; fi
  fi
  return "$rc"
}
trap on_exit EXIT

[ -d "$DATA" ] || { MSG="no data folder at $DATA"; echo "$MSG" >&2; exit 1; }
mkdir -p "$DEST"
chmod 700 "$DEST"

STAMP=$(date +%Y-%m-%d_%H%M)
NAME="giannigym-$STAMP.tgz"
OUT="$DEST/$NAME"
TMP="$OUT.part"

# The Codex sign-in cache is a credential, not training data: it stays out of the archive.
D=$(basename "$DATA")
tar -czf "$TMP" -C "$(dirname "$DATA")" --exclude="$D/codex" --exclude="$D/backup-status.json" "$D"
gzip -t "$TMP"                      # refuse to keep an archive that does not read back
mv "$TMP" "$OUT"
chmod 600 "$OUT"
ln -sf "$NAME" "$DEST/latest.tgz"
SIZE=$(wc -c < "$OUT" | tr -d ' ')

# Rotation: newest first, drop everything after the first KEEP.
# shellcheck disable=SC2012  # names are ours: giannigym-YYYY-MM-DD_HHMM.tgz
ls -1t "$DEST"/giannigym-*.tgz 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r old; do rm -f "$old"; done

echo "backup ok: $OUT ($(du -h "$OUT" | cut -f1)), keeping $KEEP"

# ---- off-server copy ----
OFF=off; ERR=""; NOW=$(date +%s)
OKFILE=$DEST/.offsite-ok              # time of the last upload that worked, kept across failures
if [ "$MODE" != "--local-only" ] && [ -s "$CONF" ]; then
  OFFSITE_URL=$(sed -n 's/^OFFSITE_URL=//p' "$CONF" | tail -n1)
  ENC="$OUT.enc"
  if [ ! -s "$KEY" ]; then
    OFF=fail; ERR="key missing in $KEY"
  # shellcheck disable=SC2086  # CIPHER is a list of options
  elif ! openssl enc $CIPHER -salt -pass "file:$KEY" -in "$OUT" -out "$ENC" 2>/dev/null; then
    OFF=fail; ERR="encryption failed"
  elif ! RES=$(curl -fsS --retry 3 --retry-delay 10 --connect-timeout 20 --max-time 900 \
                 -T "$ENC" "$OFFSITE_URL$NAME.enc" 2>&1); then
    OFF=fail; ERR=$(printf '%s' "$RES" | tr -d '\r"\\' | tr '\n' ' ' | cut -c1-200)
  else
    OFF=ok; echo "$NOW" > "$OKFILE"; echo "off-server copy ok: $NAME.enc"
  fi
  rm -f "$ENC"
  [ "$OFF" = ok ] || echo "off-server copy FAILED: $ERR" >&2
elif [ -s "$CONF" ]; then
  OFF=skip
fi

# Status for the admin panel. --local-only (an update) leaves the last nightly result in place.
if [ "$OFF" != skip ]; then
  OKAT=$(cat "$OKFILE" 2>/dev/null || echo 0)
  printf '{"localAt":%s,"localSize":%s,"keep":%s,"offsite":"%s","offsiteAt":%s,"offsiteOkAt":%s,"offsiteError":"%s"}\n' \
    "$NOW" "$SIZE" "$KEEP" "$OFF" "$NOW" "${OKAT:-0}" "$ERR" > "$STATUS.part" && mv "$STATUS.part" "$STATUS"
fi

if [ "$OFF" = fail ]; then MSG="off-server copy failed: $ERR"; else MSG="backup ok: $NAME ($SIZE bytes), off-server copy: $OFF"; fi
[ "$OFF" != fail ]                  # a failed upload marks the nightly run as failed
