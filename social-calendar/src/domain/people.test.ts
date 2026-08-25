import { describe, it, expect } from 'vitest'
import {
  initials, avatarHue, ageFromBirthday, isBirthdayThisWeek,
} from './people'

describe('initials', () => {
  it('takes first letters of the first two words', () => {
    expect(initials('Lena Marchetti')).toBe('LM')
    expect(initials('Sam Whitaker')).toBe('SW')
  })
  it('handles a single name', () => { expect(initials('Cher')).toBe('C') })
  it('returns empty string for empty input', () => { expect(initials('   ')).toBe('') })
})

describe('avatarHue', () => {
  it('is deterministic and within 0..359', () => {
    const h = avatarHue('Test Person')
    expect(h).toBe(avatarHue('Test Person'))
    expect(h).toBeGreaterThanOrEqual(0)
    expect(h).toBeLessThan(360)
  })
  it('falls back to 0 for empty input', () => { expect(avatarHue('')).toBe(0) })
})

describe('ageFromBirthday', () => {
  // "Today" fixtures use the local-time Date constructor (year, monthIndex, day) rather
  // than a UTC-parsed ISO string ('2026-07-12'), because ageFromBirthday reads `now` via
  // local getters (getMonth/getDate). An ISO-string fixture parses as UTC midnight, which
  // rolls to the previous local calendar day on any negative-UTC-offset machine and breaks
  // the exact-boundary case below under e.g. TZ=America/Los_Angeles.
  it('computes an integer age for a birthday already passed this year', () => {
    expect(ageFromBirthday('1994-03-14', new Date(2026, 6, 12))).toBe(32)
  })
  it('subtracts one year when this year\'s birthday has not happened yet', () => {
    expect(ageFromBirthday('1994-12-25', new Date(2026, 6, 12))).toBe(31)
  })
  it('returns the same age on the exact birthday date (boundary)', () => {
    expect(ageFromBirthday('1994-07-12', new Date(2026, 6, 12))).toBe(32)
  })
  it('returns null for an empty birthday', () => {
    expect(ageFromBirthday('', new Date(2026, 6, 12))).toBeNull()
  })
  it('returns null for an unparseable birthday', () => {
    expect(ageFromBirthday('not-a-date', new Date(2026, 6, 12))).toBeNull()
  })
})

describe('isBirthdayThisWeek', () => {
  // Same local-time-constructor rationale as ageFromBirthday above: isBirthdayThisWeek
  // also reads `now` via local getters, so "today" fixtures must not be UTC-parsed strings.
  it('returns false for an empty birthday', () => {
    expect(isBirthdayThisWeek('', new Date(2026, 6, 12))).toBe(false)
  })
  it('returns true when the birthday falls within the next 7 days (no year wrap)', () => {
    // now = Jul 12; birthday Jul 18 is 6 days out — inside the window.
    expect(isBirthdayThisWeek('1990-07-18', new Date(2026, 6, 12))).toBe(true)
  })
  it('returns true for the birthday occurring today', () => {
    expect(isBirthdayThisWeek('1990-07-12', new Date(2026, 6, 12))).toBe(true)
  })
  it('returns false when the birthday is more than 7 days out', () => {
    // now = Jul 12; birthday Jul 25 is 13 days out — outside the window.
    expect(isBirthdayThisWeek('1990-07-25', new Date(2026, 6, 12))).toBe(false)
  })
  it('returns true for a birthday exactly 7 days out (last in-window day, cutoff <= 7)', () => {
    // now = Jul 12; birthday Jul 19 is exactly 7 days out — the documented window is
    // daysOut <= 7, so this is the last day that still counts as "this week".
    expect(isBirthdayThisWeek('1990-07-19', new Date(2026, 6, 12))).toBe(true)
  })
  it('returns false for a birthday exactly 8 days out (first out-of-window day)', () => {
    // now = Jul 12; birthday Jul 20 is exactly 8 days out — one past the <= 7 cutoff.
    expect(isBirthdayThisWeek('1990-07-20', new Date(2026, 6, 12))).toBe(false)
  })
  it('handles the year-wrap boundary — now Dec 30, birthday Jan 2', () => {
    expect(isBirthdayThisWeek('1990-01-02', new Date(2026, 11, 30))).toBe(true)
  })
})
