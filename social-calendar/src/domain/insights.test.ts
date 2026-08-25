import { describe, it, expect } from 'vitest'
import { monthlyInteractions, loggingStreak, overdueCount, newThisYear, cadenceRows, balance, introGraph } from './insights'
import type { InteractionDoc, PersonDoc, CircleDoc } from '../data/schema'
import { REMOVED_VIA_ID } from '../data/schema'
import { demoPeopleInputs, demoInteractionInputs } from '../data/seed'

// M12 T2 (D-M12-5): src/domain/insights.ts owns the seven pure Insights derivations. Every
// derivation is pure/synchronous/side-effect-free — src/domain/** is 100% branch-gated.
const NOW = new Date('2026-07-24T00:00:00.000Z') // local: 24 Jul 2026

function log(overrides: Partial<InteractionDoc> = {}): InteractionDoc {
  return {
    $id: 'i0', personId: 'p0', type: 'Message', note: 'note', at: NOW.toISOString(),
    updatedAt: NOW.toISOString(), ...overrides,
  }
}

describe('monthlyInteractions', () => {
  it('counts logs in the same local year and month as `now`', () => {
    const logs = [
      log({ at: new Date(2026, 6, 1).toISOString() }),
      log({ at: new Date(2026, 6, 24).toISOString() }),
      log({ at: new Date(2026, 6, 31).toISOString() }),
    ]
    expect(monthlyInteractions(logs, NOW)).toBe(3)
  })

  it('excludes a log from the prior month', () => {
    const logs = [log({ at: new Date(2026, 5, 30).toISOString() })]
    expect(monthlyInteractions(logs, NOW)).toBe(0)
  })

  it('excludes a log from the next month', () => {
    const logs = [log({ at: new Date(2026, 7, 1).toISOString() })]
    expect(monthlyInteractions(logs, NOW)).toBe(0)
  })

  it('excludes a log from the same month but a prior year', () => {
    const logs = [log({ at: new Date(2025, 6, 24).toISOString() })]
    expect(monthlyInteractions(logs, NOW)).toBe(0)
  })

  it('empty logs → 0', () => {
    expect(monthlyInteractions([], NOW)).toBe(0)
  })
})

// Window j (j = 0,1,2,…) contains a log iff 7*j*DAY <= (now - at) < 7*(j+1)*DAY. Counts the
// largest S such that windows 0..S-1 are all non-empty — stops at the first empty window.
describe('loggingStreak', () => {
  const MS_PER_DAY = 86_400_000
  function daysAgo(n: number): string {
    return new Date(NOW.getTime() - n * MS_PER_DAY).toISOString()
  }

  it('empty logs → 0', () => {
    expect(loggingStreak([], NOW)).toBe(0)
  })

  it('window 0 empty (most recent log 8+ days ago) → 0', () => {
    const logs = [log({ at: daysAgo(8) })]
    expect(loggingStreak(logs, NOW)).toBe(0)
  })

  it('a single log in window 0 → 1', () => {
    const logs = [log({ at: daysAgo(2) })]
    expect(loggingStreak(logs, NOW)).toBe(1)
  })

  it('a contiguous run (windows 0,1,2) then a gap at window 3, plus a log in window 5 → 3 (the gap stops it, window 5 does not extend it)', () => {
    const logs = [
      log({ at: daysAgo(1) }),   // window 0
      log({ at: daysAgo(9) }),   // window 1
      log({ at: daysAgo(16) }),  // window 2
      // window 3 (21-28 days ago) deliberately empty
      log({ at: daysAgo(38) }),  // window 5
    ]
    expect(loggingStreak(logs, NOW)).toBe(3)
  })

  it('future-dated logs (at > now) do not crash and do not count', () => {
    const logs = [log({ at: new Date(NOW.getTime() + 3 * MS_PER_DAY).toISOString() })]
    expect(loggingStreak(logs, NOW)).toBe(0)
  })
})

function person(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p0', name: 'Person One', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: NOW.toISOString(), addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '',
    updatedAt: NOW.toISOString(), ...overrides,
  }
}
function daysAgoISO(n: number): string {
  return new Date(NOW.getTime() - n * 86_400_000).toISOString()
}

// D-M12-5: snooze-independent (this is the amber-picker-dot population, NOT the digest ⏳
// population, which subtracts snoozed via `fallingBehind`).
describe('overdueCount', () => {
  it('counts a mix of overdue and on-track people correctly', () => {
    const people = [
      person({ $id: 'p1', lastContactAt: daysAgoISO(20), cadence: { every: 2, unit: 'weeks' } }), // overdue
      person({ $id: 'p2', lastContactAt: daysAgoISO(1), cadence: { every: 2, unit: 'weeks' } }),  // on track
    ]
    expect(overdueCount(people, NOW)).toBe(1)
  })

  it('a snoozed-but-overdue person STILL counts (snooze-independent)', () => {
    const future = new Date(NOW.getTime() + 5 * 86_400_000)
    const snoozedUntil = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`
    const people = [
      person({ $id: 'p1', lastContactAt: daysAgoISO(20), cadence: { every: 2, unit: 'weeks' }, snoozedUntil }),
    ]
    expect(overdueCount(people, NOW)).toBe(1)
  })

  it('an archived overdue person is NOT counted', () => {
    const people = [person({ $id: 'p1', lastContactAt: daysAgoISO(20), cadence: { every: 2, unit: 'weeks' }, archived: true })]
    expect(overdueCount(people, NOW)).toBe(0)
  })

  it('empty people → 0', () => {
    expect(overdueCount([], NOW)).toBe(0)
  })
})

// D-M12-5: needs a person creation date. An absent/empty `createdAt` (unknown) is skipped.
describe('newThisYear', () => {
  it('counts a person created this year', () => {
    const people = [person({ $id: 'p1', createdAt: new Date(2026, 5, 1).toISOString() })]
    expect(newThisYear(people, NOW)).toBe(1)
  })

  it('skips a person created in a prior year', () => {
    const people = [person({ $id: 'p1', createdAt: new Date(2025, 5, 1).toISOString() })]
    expect(newThisYear(people, NOW)).toBe(0)
  })

  it('skips a person with createdAt undefined', () => {
    const people = [person({ $id: 'p1', createdAt: undefined })]
    expect(newThisYear(people, NOW)).toBe(0)
  })

  it("skips a person with createdAt === ''", () => {
    const people = [person({ $id: 'p1', createdAt: '' })]
    expect(newThisYear(people, NOW)).toBe(0)
  })

  it('skips an archived person created this year', () => {
    const people = [person({ $id: 'p1', createdAt: new Date(2026, 5, 1).toISOString(), archived: true })]
    expect(newThisYear(people, NOW)).toBe(0)
  })

  it('empty people → 0', () => {
    expect(newThisYear([], NOW)).toBe(0)
  })
})

// D-M12-6: three-tier status, one health-ratio bar, the "Actual … · goal every …" detail line,
// and the base showActions predicate. Reuses cadence.ts + digest.ts's owners for every number.
describe('cadenceRows', () => {
  it('On track: not overdue → status "On track", barPct 100, needsAttention false, detail "Goal every …" (no logs, <2)', () => {
    // Contract correction (post-brief): CadenceRow.name is the FULL person.name (avatars render
    // 2-letter initials from the full name, which firstName cannot produce) — the T6 card derives
    // firstName(name) for its own visible label.
    const people = [person({ $id: 'p1', name: 'Ada Lovelace', lastContactAt: daysAgoISO(1), cadence: { every: 2, unit: 'weeks' }, hue: 40 })]
    const rows = cadenceRows(people, [], NOW)
    expect(rows).toEqual([{
      personId: 'p1', name: 'Ada Lovelace', hue: 40, status: 'On track', barPct: 100,
      detail: 'Goal every 2 weeks', needsAttention: false,
    }])
  })

  it('Slipping: overdue AND daysSinceContact <= 2× interval → status "Slipping"', () => {
    // interval 14d; 20 days since contact: overdue (20>14), and 20 <= 28 (2×14) → Slipping.
    const people = [person({ $id: 'p1', lastContactAt: daysAgoISO(20), cadence: { every: 2, unit: 'weeks' } })]
    const rows = cadenceRows(people, [], NOW)
    expect(rows[0].status).toBe('Slipping')
    expect(rows[0].barPct).toBe(70) // round(100*14/20)
    expect(rows[0].needsAttention).toBe(true)
  })

  it('Drifting: overdue AND daysSinceContact > 2× interval → status "Drifting"', () => {
    // interval 14d; 35 days since contact: 35 > 28 (2×14) → Drifting.
    const people = [person({ $id: 'p1', lastContactAt: daysAgoISO(35), cadence: { every: 2, unit: 'weeks' } })]
    const rows = cadenceRows(people, [], NOW)
    expect(rows[0].status).toBe('Drifting')
    expect(rows[0].barPct).toBe(40) // round(100*14/35)
    expect(rows[0].needsAttention).toBe(true)
  })

  it('a durably-snoozed person: status "Snoozed 1w", needsAttention false even though overdue (snooze wins over the overdue tiers)', () => {
    const future = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + 3)
    const snoozedUntil = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`
    const people = [person({ $id: 'p1', lastContactAt: daysAgoISO(20), cadence: { every: 2, unit: 'weeks' }, snoozedUntil })]
    const rows = cadenceRows(people, [], NOW)
    expect(rows[0].status).toBe('Snoozed 1w')
    expect(rows[0].needsAttention).toBe(false)
  })

  it('a person with >= 2 logs gets the "Actual … · goal every …" detail', () => {
    const people = [person({ $id: 'p1', lastContactAt: NOW.toISOString(), cadence: { every: 2, unit: 'weeks' } })]
    const logs = [
      log({ personId: 'p1', at: NOW.toISOString() }),
      log({ personId: 'p1', at: daysAgoISO(6) }),
    ]
    const rows = cadenceRows(people, logs, NOW)
    expect(rows[0].detail).toBe('Actual ~ every 6 days · goal every 2 weeks')
  })

  it('a person with < 2 logs (0 or 1) gets the "Goal every …" detail, not "Actual …"', () => {
    const people = [person({ $id: 'p1', lastContactAt: NOW.toISOString(), cadence: { every: 1, unit: 'months' } })]
    const logs = [log({ personId: 'p1', at: NOW.toISOString() })] // exactly 1 log
    const rows = cadenceRows(people, logs, NOW)
    expect(rows[0].detail).toBe('Goal every 1 month')
  })

  it('excludes archived people', () => {
    const people = [person({ $id: 'p1', archived: true })]
    expect(cadenceRows(people, [], NOW)).toEqual([])
  })

  it('empty people → []', () => {
    expect(cadenceRows([], [], NOW)).toEqual([])
  })

  it('orders rows by daysSinceContact descending (most-drifted first), independent of input order', () => {
    const people = [
      person({ $id: 'p-fresh', name: 'Fresh Person', lastContactAt: daysAgoISO(1) }),
      person({ $id: 'p-mid', name: 'Mid Person', lastContactAt: daysAgoISO(20) }),
      person({ $id: 'p-old', name: 'Old Person', lastContactAt: daysAgoISO(60) }),
    ]
    const rows = cadenceRows(people, [], NOW)
    expect(rows.map((r) => r.personId)).toEqual(['p-old', 'p-mid', 'p-fresh'])
  })

  it('tiebreaks equal daysSinceContact by name ascending', () => {
    const people = [
      person({ $id: 'p-z', name: 'Zoe', lastContactAt: daysAgoISO(10) }),
      person({ $id: 'p-a', name: 'Amir', lastContactAt: daysAgoISO(10) }),
    ]
    const rows = cadenceRows(people, [], NOW)
    expect(rows.map((r) => r.personId)).toEqual(['p-a', 'p-z'])
  })

  it('tiebreaks equal daysSinceContact AND equal name by $id ascending', () => {
    const people = [
      person({ $id: 'p-2', name: 'Same Name', lastContactAt: daysAgoISO(10) }),
      person({ $id: 'p-1', name: 'Same Name', lastContactAt: daysAgoISO(10) }),
    ]
    const rows = cadenceRows(people, [], NOW)
    expect(rows.map((r) => r.personId)).toEqual(['p-1', 'p-2'])
  })
})

function circle(overrides: Partial<CircleDoc> = {}): CircleDoc {
  return { $id: 'c0', name: 'Circle', order: 0, ...overrides }
}

// D-M12-12: `people` is REQUIRED (a log carries only personId, so attributing it to a circle
// needs the personId → non-archived person → circleId join). rows sorted count desc, tiebreak
// circle.order asc. takeaway is DERIVED from the sorted busiest/least rows.
describe('balance', () => {
  it('rows: one per circle, count = 90-day logs whose person resolves to that (non-archived) circle; pct: busiest = 100', () => {
    const circles = [circle({ $id: 'cA', name: 'Circle A', order: 0 }), circle({ $id: 'cB', name: 'Circle B', order: 1 })]
    const people = [person({ $id: 'pA', circleId: 'cA' }), person({ $id: 'pB', circleId: 'cB' })]
    const logs = [
      log({ personId: 'pA', at: daysAgoISO(1) }),
      log({ personId: 'pA', at: daysAgoISO(2) }),
      log({ personId: 'pA', at: daysAgoISO(3) }),
      log({ personId: 'pB', at: daysAgoISO(1) }),
    ]
    const result = balance(logs, people, circles, NOW)
    expect(result.rows).toEqual([
      { circleId: 'cA', name: 'Circle A', count: 3, pct: 100 },
      { circleId: 'cB', name: 'Circle B', count: 1, pct: 33 }, // round(100*1/3)
    ])
  })

  it('takeaway: an imbalance where least.count > 0 → the "N× more" sentence (busiest 3× least)', () => {
    const circles = [circle({ $id: 'cA', name: 'Circle A', order: 0 }), circle({ $id: 'cB', name: 'Circle B', order: 1 })]
    const people = [person({ $id: 'pA', circleId: 'cA' }), person({ $id: 'pB', circleId: 'cB' })]
    const logs = [
      log({ personId: 'pA', at: daysAgoISO(1) }),
      log({ personId: 'pA', at: daysAgoISO(2) }),
      log({ personId: 'pA', at: daysAgoISO(3) }),
      log({ personId: 'pB', at: daysAgoISO(1) }),
    ]
    const result = balance(logs, people, circles, NOW)
    expect(result.takeaway).toBe('Circle A contacts got 3× more of your time than Circle B over the last 90 days.')
  })

  it('takeaway: a circle with zero 90-day logs while another has some → the "hasn\'t heard from you" sentence (least.count === 0)', () => {
    const circles = [circle({ $id: 'cA', name: 'Circle A', order: 0 }), circle({ $id: 'cB', name: 'Circle B', order: 1 })]
    const people = [person({ $id: 'pA', circleId: 'cA' }), person({ $id: 'pB', circleId: 'cB' })]
    const logs = [log({ personId: 'pA', at: daysAgoISO(1) })] // circle B gets zero
    const result = balance(logs, people, circles, NOW)
    expect(result.takeaway).toBe("Circle A got the most of your time over the last 90 days — Circle B hasn't heard from you.")
  })

  it('takeaway: a single circle → the neutral fallback (circles.length < 2)', () => {
    const circles = [circle({ $id: 'cA', name: 'Circle A', order: 0 })]
    const people = [person({ $id: 'pA', circleId: 'cA' })]
    const logs = [log({ personId: 'pA', at: daysAgoISO(1) })]
    const result = balance(logs, people, circles, NOW)
    expect(result.takeaway).toBe('Not enough logged interactions yet to compare circles.')
  })

  it('takeaway: >= 2 circles but all-empty (busiest.count === 0) → the neutral fallback', () => {
    const circles = [circle({ $id: 'cA', name: 'Circle A', order: 0 }), circle({ $id: 'cB', name: 'Circle B', order: 1 })]
    const people = [person({ $id: 'pA', circleId: 'cA' }), person({ $id: 'pB', circleId: 'cB' })]
    const result = balance([], people, circles, NOW)
    expect(result.takeaway).toBe('Not enough logged interactions yet to compare circles.')
  })

  it('the person→circle join: a log whose person is archived is NOT counted', () => {
    const circles = [circle({ $id: 'cA', name: 'Circle A', order: 0 })]
    const people = [person({ $id: 'pA', circleId: 'cA', archived: true })]
    const logs = [log({ personId: 'pA', at: daysAgoISO(1) })]
    const result = balance(logs, people, circles, NOW)
    expect(result.rows).toEqual([{ circleId: 'cA', name: 'Circle A', count: 0, pct: 0 }])
  })

  it('a log older than 90 days is NOT counted (boundary: exactly 90 days ago is excluded, strict <)', () => {
    const circles = [circle({ $id: 'cA', name: 'Circle A', order: 0 })]
    const people = [person({ $id: 'pA', circleId: 'cA' })]
    const logs = [
      log({ $id: 'i-old', personId: 'pA', at: daysAgoISO(90) }), // exactly 90 days: excluded
      log({ $id: 'i-in', personId: 'pA', at: daysAgoISO(89) }),  // just inside: counted
    ]
    const result = balance(logs, people, circles, NOW)
    expect(result.rows).toEqual([{ circleId: 'cA', name: 'Circle A', count: 1, pct: 100 }])
  })

  it('sort order: rows sorted by count descending, tiebreak circle.order ascending', () => {
    const circles = [
      circle({ $id: 'cB', name: 'Circle B', order: 1 }),
      circle({ $id: 'cA', name: 'Circle A', order: 0 }),
      circle({ $id: 'cC', name: 'Circle C', order: 2 }),
    ]
    const people = [person({ $id: 'pC', circleId: 'cC' })]
    const logs = [log({ personId: 'pC', at: daysAgoISO(1) })] // only cC has any count
    const result = balance(logs, people, circles, NOW)
    // cC (count 1) first; cA and cB tie at 0, tiebroken by order ascending (cA order 0 before cB order 1)
    expect(result.rows.map((r) => r.circleId)).toEqual(['cC', 'cA', 'cB'])
  })

  it('empty circles → []', () => {
    const result = balance([], [], [], NOW)
    expect(result.rows).toEqual([])
    expect(result.takeaway).toBe('Not enough logged interactions yet to compare circles.')
  })
})

// D-M12-13: fail-closed on an unresolved/archived `viaId` — the pair has no honest rendering
// without a resolvable introducer. Order: input (people-array) order.
describe('introGraph', () => {
  it('emits a resolving pair with full names, both hues, and `met`', () => {
    const people = [
      person({ $id: 'p-intro', name: 'Lena Marchetti', hue: 248 }),
      person({ $id: 'p-introduced', name: 'Priya Nair', hue: 28, viaId: 'p-intro', met: 'Ceramics class · 2021' }),
    ]
    const graph = introGraph(people)
    expect(graph.pairs).toEqual([{
      introducerId: 'p-intro', introducerName: 'Lena Marchetti', introducerHue: 248,
      introducedId: 'p-introduced', introducedName: 'Priya Nair', introducedHue: 28,
      met: 'Ceramics class · 2021',
    }])
  })

  it('skips a pair whose `viaId` does not resolve to any person (unresolved, fail-closed) — not counted in the numerator', () => {
    const people = [person({ $id: 'p1', name: 'Solo Person', viaId: 'nobody', met: 'Somewhere' })]
    const graph = introGraph(people)
    expect(graph.pairs).toEqual([])
    expect(graph.line).toBe('0 of 1 people came through someone you already know.')
  })

  it('skips a pair whose introducer resolves but is archived (fail-closed)', () => {
    const people = [
      person({ $id: 'p-intro', name: 'Archived Introducer', archived: true }),
      person({ $id: 'p-introduced', name: 'Someone', viaId: 'p-intro', met: 'Party' }),
    ]
    const graph = introGraph(people)
    expect(graph.pairs).toEqual([])
  })

  it('an archived introduced person is skipped entirely — not in the pairs, and not in `m` either', () => {
    const people = [
      person({ $id: 'p-intro', name: 'Introducer' }),
      person({ $id: 'p-introduced', name: 'Archived Introduced', archived: true, viaId: 'p-intro', met: 'Somewhere' }),
    ]
    const graph = introGraph(people)
    expect(graph.pairs).toEqual([])
    expect(graph.line).toBe('0 of 1 people came through someone you already know.') // only the introducer counts toward m
  })

  // D-M14-17: a viaId of REMOVED_VIA_ID renders a tombstone pair instead of fail-closing.
  // THE FIXTURE RULE, shape 3 (D-M13-16, wave 43): the tombstoned pair must be NON-TERMINAL —
  // a real pair-producing element on BOTH sides of it, not merely "not last". A side array that
  // collects tombstones and appends them before the return (`pairs.push(...tombstones)`) is
  // indistinguishable from pushing in place when the tombstoned person is last; moving it to
  // first only swaps which reordering mutant hides (`pairs.unshift(...tombstones)` then becomes
  // invisible instead). Because a pure introducer contributes no pair of its own, a three-person
  // fixture cannot place the tombstone in the middle of the OUTPUT — this needs a FOURTH person:
  // an introducer, a live introduced person, the tombstoned person, then a second live introduced
  // person, so `pairs` comes out [live-a, tombstone, live-b] and neither push nor unshift of a
  // side array can reproduce it.
  it('emits a tombstone pair for viaId === REMOVED_VIA_ID, in array order, between two live pairs', () => {
    const people = [
      person({ $id: 'p-intro', name: 'Lena Marchetti', hue: 248 }),
      person({ $id: 'p-introduced-a', name: 'Priya Nair', hue: 28, viaId: 'p-intro', met: 'Ceramics class · 2021' }),
      person({ $id: 'p-tombstoned', name: 'Felix Brandt', hue: 90, viaId: REMOVED_VIA_ID, met: 'A gallery opening' }),
      person({ $id: 'p-introduced-b', name: 'Omar Rask', hue: 12, viaId: 'p-intro', met: 'A conference' }),
    ]
    const graph = introGraph(people)
    expect(graph.pairs).toEqual([
      {
        introducerId: 'p-intro', introducerName: 'Lena Marchetti', introducerHue: 248,
        introducedId: 'p-introduced-a', introducedName: 'Priya Nair', introducedHue: 28,
        met: 'Ceramics class · 2021',
      },
      {
        introducerId: '', introducerName: 'a removed contact', introducerHue: 0,
        introducedId: 'p-tombstoned', introducedName: 'Felix Brandt', introducedHue: 90,
        met: 'A gallery opening',
      },
      {
        introducerId: 'p-intro', introducerName: 'Lena Marchetti', introducerHue: 248,
        introducedId: 'p-introduced-b', introducedName: 'Omar Rask', introducedHue: 12,
        met: 'A conference',
      },
    ])
    expect(graph.line).toBe('3 of 4 people came through someone you already know.')
  })

  // D-M14-17: the `continue` immediately after the tombstone push must run — without it,
  // execution falls through to the resolve-or-fail-closed branch below, and a person whose OWN
  // $id happens to equal the sentinel would be found by `people.find(x => x.$id === p.viaId...)`
  // and wrongly resolved as an introducer, emitting a SECOND pair for the same tombstoned person
  // and double-counting the numerator. `$id === REMOVED_VIA_ID` never occurs in production (every
  // person is created via `ID.unique()`, peopleRepo.ts:125) — this decoy mirrors the identical one
  // already pinning the same sentinel on the sibling surface, portability.test.ts:352.
  it('the continue after the tombstone push stops a person whose OWN $id is REMOVED_VIA_ID from being resolved as the introducer', () => {
    const decoy = person({ $id: REMOVED_VIA_ID, name: 'Should Never Resolve' })
    const people = [
      decoy,
      person({ $id: 'p-tombstoned', name: 'Felix Brandt', hue: 90, viaId: REMOVED_VIA_ID, met: 'A gallery opening' }),
    ]
    const graph = introGraph(people)
    expect(graph.pairs).toEqual([{
      introducerId: '', introducerName: 'a removed contact', introducerHue: 0,
      introducedId: 'p-tombstoned', introducedName: 'Felix Brandt', introducedHue: 90,
      met: 'A gallery opening',
    }])
    expect(graph.line).toBe('1 of 2 people came through someone you already know.')
  })

  it('a tombstone pair still counts toward the line\'s numerator (the introduced person resolved fine, only the introducer was removed)', () => {
    const people = [person({ $id: 'p-tombstoned', name: 'Felix Brandt', viaId: REMOVED_VIA_ID, met: 'Somewhere' })]
    const graph = introGraph(people)
    expect(graph.line).toBe('1 of 1 people came through someone you already know.')
  })

  it('a tombstone pair with `met` undefined resolves to an empty string too', () => {
    const people = [person({ $id: 'p-tombstoned', name: 'Felix Brandt', viaId: REMOVED_VIA_ID, met: undefined })]
    const graph = introGraph(people)
    expect(graph.pairs[0].met).toBe('')
  })

  it('`met` undefined resolves to an empty string', () => {
    const people = [
      person({ $id: 'p-intro', name: 'Introducer' }),
      person({ $id: 'p-introduced', name: 'Introduced', viaId: 'p-intro', met: undefined }),
    ]
    const graph = introGraph(people)
    expect(graph.pairs[0].met).toBe('')
  })

  it('the line reports N (resolving pairs) of M (non-archived people)', () => {
    const people = [
      person({ $id: 'p1', name: 'A' }),
      person({ $id: 'p2', name: 'B', viaId: 'p1', met: 'x' }),
      person({ $id: 'p3', name: 'C' }),
      person({ $id: 'p4', name: 'D' }),
      person({ $id: 'p5', name: 'E', viaId: 'p3', met: 'y' }),
    ]
    const graph = introGraph(people)
    expect(graph.line).toBe('2 of 5 people came through someone you already know.')
  })

  it('empty people → "0 of 0 people came through someone you already know."', () => {
    const graph = introGraph([])
    expect(graph.pairs).toEqual([])
    expect(graph.line).toBe('0 of 0 people came through someone you already know.')
  })
})

// D-M12-11 (the reachability blocker): T1 seeded demo interaction logs computed from `now` so
// four Insights surfaces (interactions-this-month, logging-streak, balance, and every cadence
// row's "Actual …" detail) are non-empty on a FRESH demo account, not empty by construction. This
// suite proves it end-to-end on the REAL Appendix-B seed (`demoPeopleInputs` + `demoInteractionInputs`
// from `seed.ts`), not a synthetic fixture that could hide a degenerate derivation.
describe('reachability — the real demo seed', () => {
  // The four seed circles `demoPeopleInputs` requires by name (it throws if one is missing).
  const SEED_CIRCLES: CircleDoc[] = [
    { $id: 'c-fam', name: 'Family', order: 0 },
    { $id: 'c-cf', name: 'Close Friends', order: 1 },
    { $id: 'c-work', name: 'Work', order: 2 },
    { $id: 'c-new', name: 'New People', order: 3 },
  ]

  // A fixed, mid-month `now` (chosen so the calendar-month count is non-trivial): 15 Jul 2026.
  const SEED_NOW = new Date('2026-07-15T12:00:00.000Z')

  // Converts the real Appendix-B seed plan to full PersonDocs, resolving each `via` reference to
  // the real `$id` of an earlier row in the same left-to-right pass — the same topological
  // resolution `applyDemoSeed` performs (DEMO_ROWS order guarantees a referent precedes its
  // referrer) — plus a `createdAt` in `now`'s year (T0's system-field mapping, stubbed here since
  // there is no live Appwrite doc in a unit test).
  function seedPeopleFor(now: Date): PersonDoc[] {
    const plans = demoPeopleInputs(SEED_CIRCLES, now)
    const byName = new Map<string, PersonDoc>()
    const people: PersonDoc[] = []
    for (const plan of plans) {
      const viaId = plan.via ? byName.get(plan.via.name)?.$id : undefined
      const doc: PersonDoc = {
        $id: `id-${plan.input.name}`,
        ...plan.input,
        viaId,
        met: plan.via?.met,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      }
      byName.set(doc.name, doc)
      people.push(doc)
    }
    return people
  }

  function seedLogsFor(people: PersonDoc[], now: Date): InteractionDoc[] {
    return demoInteractionInputs(people, now).map((input, i) => ({
      $id: `log-${i}`, updatedAt: now.toISOString(), ...input,
    }))
  }

  const seedPeople = seedPeopleFor(SEED_NOW)
  const seedLogs = seedLogsFor(seedPeople, SEED_NOW)

  it('monthlyInteractions is non-trivial on the real seed (7, for the chosen mid-month `now`)', () => {
    expect(monthlyInteractions(seedLogs, SEED_NOW)).toBe(7)
    expect(monthlyInteractions(seedLogs, SEED_NOW)).toBeGreaterThanOrEqual(1)
  })

  it('loggingStreak is >= 4 weeks on the real seed', () => {
    expect(loggingStreak(seedLogs, SEED_NOW)).toBeGreaterThanOrEqual(4)
  })

  it('balance shows every circle with >= 1 ninety-day log and a real imbalance, with the "N× more" takeaway (not the fallback)', () => {
    const result = balance(seedLogs, seedPeople, SEED_CIRCLES, SEED_NOW)
    for (const row of result.rows) {
      expect(row.count).toBeGreaterThanOrEqual(1)
    }
    const lastRow = result.rows[result.rows.length - 1]
    expect(result.rows[0].count).toBeGreaterThan(lastRow.count)
    expect(result.takeaway).toBe('Close Friends contacts got 3× more of your time than New People over the last 90 days.')
  })

  it('every cadenceRows detail starts with "Actual " — every seed person got >= 2 logs (the real-actual branch, not "Goal every …")', () => {
    const rows = cadenceRows(seedPeople, seedLogs, SEED_NOW)
    expect(rows).toHaveLength(9)
    for (const row of rows) {
      expect(row.detail.startsWith('Actual ')).toBe(true)
    }
  })
})
