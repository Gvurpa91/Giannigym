import { describe, it, expect } from 'vitest'
import { fmtElapsed } from './format.js'

describe('fmtElapsed', () => {
  it('shows m:ss under an hour and h:mm:ss after', () => {
    expect(fmtElapsed(0)).toBe('0:00')
    expect(fmtElapsed(65000)).toBe('1:05')
    expect(fmtElapsed(59 * 60000 + 59000)).toBe('59:59')
    expect(fmtElapsed(3600000)).toBe('1:00:00')
    expect(fmtElapsed(4267 * 60000 + 9000)).toBe('71:07:09')
    expect(fmtElapsed(-5000)).toBe('0:00')
  })
})
