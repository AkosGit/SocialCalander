import { describe, it, expect } from 'vitest'
import { localHour, goodTimeToCall, localClock } from './localtime'

describe('localHour', () => {
  // Fixed instant: 22:15 UTC. Europe/Vienna is UTC+2 in July (DST) — this rolls the
  // calendar date forward to local midnight, doubling as the '24 -> 0' midnight case.
  // America/Los_Angeles is UTC-7 in July (DST) — stays on the same calendar date.
  const now = new Date('2026-07-12T22:15:00Z')

  it('returns null when tz is null (header shows no local-time chip)', () => {
    expect(localHour(null, now)).toBeNull()
  })

  it('computes the local hour for a zone that rolls the date forward, normalizing midnight to 0', () => {
    expect(localHour('Europe/Vienna', now)).toBe(0)
  })

  it('computes the local hour for a zone that does not shift the date', () => {
    expect(localHour('America/Los_Angeles', now)).toBe(15)
  })

  it('lets an invalid IANA zone throw from Intl rather than silently coercing to null', () => {
    expect(() => localHour('Not/AZone', now)).toThrow()
  })
})

describe('goodTimeToCall', () => {
  it('returns null when hour is null', () => {
    expect(goodTimeToCall(null)).toBeNull()
  })
  it('hour 9 is a good time to call (lower boundary)', () => {
    expect(goodTimeToCall(9)).toEqual({ label: 'good time to call', tone: 'good' })
  })
  it('hour 20 is a good time to call (upper boundary)', () => {
    expect(goodTimeToCall(20)).toEqual({ label: 'good time to call', tone: 'good' })
  })
  it('hour 8 is probably asleep (just under the lower boundary)', () => {
    expect(goodTimeToCall(8)).toEqual({ label: 'probably asleep', tone: 'asleep' })
  })
  it('hour 21 is probably asleep (just over the upper boundary)', () => {
    expect(goodTimeToCall(21)).toEqual({ label: 'probably asleep', tone: 'asleep' })
  })
})

// M2 T6: the header local-time chip's clock string. 24h "HH:MM" in the given zone, or null
// when tz is null. Reuses localHour for the hour (the %24 midnight normalization); a single
// Intl minute formatter supplies minutes, zero-padded (ICU emits "5" not "05" for minute alone).
describe('localClock', () => {
  const now = new Date('2026-07-12T22:15:00Z')

  it('returns null when tz is null', () => {
    expect(localClock(null, now)).toBeNull()
  })
  it('formats a zone that rolls forward to local midnight as "00:15"', () => {
    // Europe/Vienna is UTC+2 in July → 00:15 next calendar day.
    expect(localClock('Europe/Vienna', now)).toBe('00:15')
  })
  it('formats a zone that does not shift the date as "15:15"', () => {
    // America/Los_Angeles is UTC-7 in July → 15:15 same day.
    expect(localClock('America/Los_Angeles', now)).toBe('15:15')
  })
  it('zero-pads a single-digit minute', () => {
    // 22:05 UTC → America/Los_Angeles 15:05; ICU would emit minute "5" without the pad.
    expect(localClock('America/Los_Angeles', new Date('2026-07-12T22:05:00Z'))).toBe('15:05')
  })
})
