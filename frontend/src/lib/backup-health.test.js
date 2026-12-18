import { describe, it, expect } from 'vitest'
import { backupHealth, BACKUP_STALE_MS } from './backup-health.js'

const NOW = Date.parse('2026-12-18T09:00:00Z')
const H = 3600000

describe('backupHealth', () => {
  it('never ran', () => {
    expect(backupHealth(null, NOW)).toEqual({ level: 'none', local: 'none', offsite: 'none' })
    expect(backupHealth({}, NOW).level).toBe('none')
  })
  it('local only is a warning', () => {
    expect(backupHealth({ localAt: NOW - 6 * H, offsite: 'off' }, NOW)).toEqual({ level: 'warn', local: 'ok', offsite: 'off' })
  })
  it('both recent is ok', () => {
    expect(backupHealth({ localAt: NOW - 6 * H, offsite: 'ok', offsiteOkAt: NOW - 6 * H }, NOW).level).toBe('ok')
  })
  it('a failed upload or an old copy needs action', () => {
    expect(backupHealth({ localAt: NOW - H, offsite: 'fail', offsiteOkAt: NOW - 30 * H }, NOW)).toEqual({ level: 'bad', local: 'ok', offsite: 'fail' })
    expect(backupHealth({ localAt: NOW - H, offsite: 'ok', offsiteOkAt: NOW - BACKUP_STALE_MS - 1 }, NOW).offsite).toBe('stale')
    expect(backupHealth({ localAt: NOW - BACKUP_STALE_MS - 1, offsite: 'ok', offsiteOkAt: NOW - H }, NOW)).toEqual({ level: 'bad', local: 'stale', offsite: 'ok' })
  })
  it('an unknown offsite value counts as not set up', () => {
    expect(backupHealth({ localAt: NOW, offsite: 'weird' }, NOW).offsite).toBe('off')
  })
})
