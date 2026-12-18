// How the admin panel reads data/backup-status.json (written by scripts/backup.sh).
// The nightly run is at 03:17 with up to 10 min of jitter; 36 h leaves room for one late run.
export const BACKUP_STALE_MS = 36 * 3600000

/**
 * level: 'none' (never ran) · 'ok' · 'warn' (works, but something to do) · 'bad' (needs action).
 * local / offsite: 'ok' | 'stale' | 'off' | 'fail' | 'none'.
 */
export function backupHealth(b, now = Date.now()) {
  if (!b || !b.localAt) return { level: 'none', local: 'none', offsite: 'none' }
  const local = now - b.localAt > BACKUP_STALE_MS ? 'stale' : 'ok'
  let offsite = b.offsite === 'ok' || b.offsite === 'fail' ? b.offsite : 'off'
  if (offsite === 'ok' && (!b.offsiteOkAt || now - b.offsiteOkAt > BACKUP_STALE_MS)) offsite = 'stale'
  const level = offsite === 'fail' || offsite === 'stale' || local === 'stale' ? 'bad'
    : offsite === 'off' ? 'warn' : 'ok'
  return { level, local, offsite }
}
