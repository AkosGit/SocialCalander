import { describe, it, expect } from 'vitest'
import {
  isOverdue, formatCadenceGoal, formatLastContact, intervalToDays, actualCadence, status,
  daysSinceContact, formatCadenceInterval,
} from './cadence'
import type { Cadence } from '../data/schema'

// M1 T6 seeds only `isOverdue` (Rule #4 amendment); M4 extends this file. The
// overdue rule is strict: now − lastContact > interval (plan §Global-Constraints D6).
const now = new Date('2026-07-24T00:00:00.000Z')
function daysAgo(n: number): string {
  return new Date(now.getTime() - n * 86_400_000).toISOString()
}

describe('isOverdue', () => {
  it('days unit: overdue once more than `every` days have passed, not before', () => {
    const cadence: Cadence = { every: 3, unit: 'days' }
    expect(isOverdue(daysAgo(4), cadence, now)).toBe(true) // just-over
    expect(isOverdue(daysAgo(2), cadence, now)).toBe(false) // just-under
  })

  it('weeks unit: `every` weeks is measured as every × 7 days', () => {
    const cadence: Cadence = { every: 2, unit: 'weeks' } // 14 days
    expect(isOverdue(daysAgo(15), cadence, now)).toBe(true)
    expect(isOverdue(daysAgo(13), cadence, now)).toBe(false)
  })

  it('months unit: `every` months is approximated as every × 30 days', () => {
    const cadence: Cadence = { every: 1, unit: 'months' } // 30 days
    expect(isOverdue(daysAgo(31), cadence, now)).toBe(true)
    expect(isOverdue(daysAgo(29), cadence, now)).toBe(false)
  })

  it('boundary: exactly at the interval is NOT overdue (strict >)', () => {
    const cadence: Cadence = { every: 1, unit: 'days' }
    expect(isOverdue(daysAgo(1), cadence, now)).toBe(false)
  })
})

// M2 T6: the header cadence chip text. Singularizes the unit when every === 1.
describe('formatCadenceGoal', () => {
  it('every > 1 keeps the plural unit (the Lena demo value)', () => {
    expect(formatCadenceGoal({ every: 2, unit: 'weeks' })).toBe('Follow up in 2 weeks')
  })
  it('every === 1 singularizes weeks', () => {
    expect(formatCadenceGoal({ every: 1, unit: 'weeks' })).toBe('Follow up in 1 week')
  })
  it('every > 1 with days', () => {
    expect(formatCadenceGoal({ every: 3, unit: 'days' })).toBe('Follow up in 3 days')
  })
  it('every === 1 singularizes months', () => {
    expect(formatCadenceGoal({ every: 1, unit: 'months' })).toBe('Follow up in 1 month')
  })
})

// M11 D-M11-11: the singularized interval, extracted out of formatCadenceGoal so digest.ts's
// ⏳ card can reuse it without re-deriving the singularization rule.
describe('formatCadenceInterval', () => {
  it('every === 1 singularizes months', () => {
    expect(formatCadenceInterval({ every: 1, unit: 'months' })).toBe('1 month')
  })
  it('every > 1 keeps the plural unit', () => {
    expect(formatCadenceInterval({ every: 2, unit: 'weeks' })).toBe('2 weeks')
  })
})

// M2 T6: the header last-contact chip text. Whole-calendar-day difference, both sides
// normalized to LOCAL midnight (new Date(y, m, d)) before diffing — tz-portable (roll-up
// T1-M2). Inputs are built from local Dates so the round-trip is deterministic on any machine.
describe('formatLastContact', () => {
  const now = new Date(2026, 6, 24, 10, 0, 0) // local: 24 Jul 2026 10:00
  function localMidnightDaysAgo(n: number): string {
    return new Date(2026, 6, 24 - n).toISOString()
  }

  it('same local day → "today"', () => {
    // A different clock time on the same local calendar day still normalizes to diff 0.
    const earlierSameDay = new Date(2026, 6, 24, 6, 30).toISOString()
    expect(formatLastContact(earlierSameDay, now)).toBe('today')
  })
  it('one calendar day back → "yesterday"', () => {
    expect(formatLastContact(localMidnightDaysAgo(1), now)).toBe('yesterday')
  })
  it('the lower boundary of the "days ago" branch (2 days) → "2 days ago"', () => {
    expect(formatLastContact(localMidnightDaysAgo(2), now)).toBe('2 days ago')
  })
  it('five calendar days back → "5 days ago" (the Lena demo value)', () => {
    expect(formatLastContact(localMidnightDaysAgo(5), now)).toBe('5 days ago')
  })
})

// M11 D-M11-11: the whole-local-day difference, extracted out of formatLastContact so
// digest.ts's ⏳ card can reuse the same number formatLastContact formats from.
describe('daysSinceContact', () => {
  const now = new Date(2026, 6, 24, 10, 0, 0) // local: 24 Jul 2026 10:00
  function localMidnightDaysAgo(n: number): string {
    return new Date(2026, 6, 24 - n).toISOString()
  }

  it('same local day → 0', () => {
    const earlierSameDay = new Date(2026, 6, 24, 6, 30).toISOString()
    expect(daysSinceContact(earlierSameDay, now)).toBe(0)
  })
  it('one calendar day back → 1', () => {
    expect(daysSinceContact(localMidnightDaysAgo(1), now)).toBe(1)
  })
  it('35 calendar days back → 35 (the Tomas demo value)', () => {
    expect(daysSinceContact(localMidnightDaysAgo(35), now)).toBe(35)
  })
  it('DST-boundary rounding: local midnights 23h apart still round to 1 whole day', () => {
    // Spring-forward DST boundary (2026-03-29, when this suite's machine timezone observes
    // EU DST): the two LOCAL midnights either side of the transition are only 23h apart in
    // real elapsed time (a clock hour is skipped), because new Date(y, m, d) constructs each
    // midnight from wall-clock components and JS Date already absorbs the DST jump between
    // them. 23h / 24h rounds to 1, not 0 — this is why the function rounds rather than floors.
    // Verified against this repo's own vitest run (no explicit TZ is pinned in
    // vitest.config.ts, per the M11 design doc's residual N4): `new Date(2026,2,29,0,0,0)` to
    // `new Date(2026,2,30,0,0,0)` measures exactly 23h apart here. A machine whose local zone
    // does not observe DST on this date would see an exact 24h gap instead, and the assertion
    // below would still hold (round(24/24) === round(23/24) === 1) — it just would not
    // exercise the DST branch specifically.
    const dstNow = new Date(2026, 2, 30, 10, 0, 0) // local: 30 Mar 2026 10:00 (day after the jump)
    const dstYesterday = new Date(2026, 2, 29, 22, 0, 0).toISOString() // local: 29 Mar 2026 22:00
    expect(daysSinceContact(dstYesterday, dstNow)).toBe(1)
  })
})

// M4 T1: the cadence interval in whole days — the multiplication previously inlined in
// `isOverdue`, extracted so `actualCadence`'s unit-conversion can share it.
describe('intervalToDays', () => {
  it('days unit', () => {
    expect(intervalToDays({ every: 3, unit: 'days' })).toBe(3)
  })
  it('weeks unit', () => {
    expect(intervalToDays({ every: 2, unit: 'weeks' })).toBe(14)
  })
  it('months unit', () => {
    expect(intervalToDays({ every: 1, unit: 'months' })).toBe(30)
  })
})

// M4 T1: the "Actual cadence" stat card (§5.5) — the observed mean gap between logged
// interaction timestamps. Unit choice: weeks when the mean is >= 7 days AND divisible by 7,
// days otherwise (this is what keeps a 0-day mean as "0 days" rather than "0 weeks").
describe('actualCadence', () => {
  const anchor = new Date('2026-01-01T00:00:00.000Z').getTime()
  function d(daysOffset: number): string {
    return new Date(anchor + daysOffset * 86_400_000).toISOString()
  }

  it('0 dates → not enough data', () => {
    expect(actualCadence([])).toBe('not enough data')
  })
  it('1 date → not enough data', () => {
    expect(actualCadence([d(0)])).toBe('not enough data')
  })
  it('exactly 2 dates one gap apart (6 days)', () => {
    expect(actualCadence([d(0), d(6)])).toBe('~ every 6 days')
  })
  it('>=3 dates uses the mean of the gaps, not first/last span (gaps 4,8 → mean 6)', () => {
    expect(actualCadence([d(0), d(4), d(12)])).toBe('~ every 6 days')
  })
  it('unsorted input still works (same dates as the mean-of-gaps case, shuffled)', () => {
    expect(actualCadence([d(12), d(0), d(4)])).toBe('~ every 6 days')
  })
  it('weeks branch, multiple: 35-day mean', () => {
    expect(actualCadence([d(0), d(35)])).toBe('~ every 5 weeks')
  })
  it('weeks branch, singular: 7-day mean', () => {
    expect(actualCadence([d(0), d(7)])).toBe('~ every 1 week')
  })
  it('days branch, singular: 1-day mean', () => {
    expect(actualCadence([d(0), d(1)])).toBe('~ every 1 day')
  })
  it('19-day mean (the §5.5 roadmap example; div-by-7 false)', () => {
    expect(actualCadence([d(0), d(19)])).toBe('~ every 19 days')
  })
  it('14-day mean (div-by-7 true)', () => {
    expect(actualCadence([d(0), d(14)])).toBe('~ every 2 weeks')
  })
  it('two same-day timestamps (gap 0) stays in the days branch', () => {
    expect(actualCadence([d(0), d(0)])).toBe('~ every 0 days')
  })
})

// M4 T1: the profile "Status" stat card (§5.5). Two states only — no 'Slipping' tier here
// (that is M12's drift-percentage status; out of scope, see task brief).
describe('status', () => {
  it('not overdue → On track', () => {
    expect(status(false)).toBe('On track')
  })
  it('overdue → Drifting', () => {
    expect(status(true)).toBe('Drifting')
  })
})
