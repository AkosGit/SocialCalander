import { intervalToDays, isOverdue, daysSinceContact, actualCadence, formatCadenceInterval } from '@/src/domain/cadence'
import { isSnoozed } from '@/src/domain/digest'
import { REMOVED_VIA_ID } from '@/src/data/schema'
import type { PersonDoc, InteractionDoc, CircleDoc, Cadence } from '@/src/data/schema'

// M12 T2 (D-M12-5): the Insights view's seven pure derivations, computed entirely from
// logs + people + circles (§13). Pure, synchronous, side-effect-free, no I/O, no React — under
// the 100% src/domain/** branch-coverage gate. Every function takes the FULL collection
// (D-M12-1: Insights is whole-vault, scope-independent) and an injected `now: Date` — no
// Math.random/Date.now()/arg-less `new Date()` anywhere in this file.
//
// Reuse, never re-derive (D-M11-11): every cadence number comes from cadence.ts
// (intervalToDays/isOverdue/daysSinceContact/actualCadence/formatCadenceInterval); the durable
// snooze predicate comes from digest.ts (isSnoozed). insights.ts computes NO cadence/overdue/
// snooze rule of its own. Contract correction (post-brief, before commit): `CadenceRow.name` and
// `IntroPair.introducer/introducedName` carry the FULL `person.name`, not `firstName(name)` — the
// cadence-row and intro-row avatars render 2-letter initials from the full name, which firstName
// cannot produce; the T5/T6 cards derive `firstName(name)` themselves for the visible label. So
// this file does not import `firstName` at all (nothing here needs it).

const MS_PER_DAY = 86_400_000

export interface CadenceRow {
  personId: string
  name: string            // FULL person.name (the T6 card derives firstName for its label)
  hue: number
  status: 'On track' | 'Slipping' | 'Drifting' | 'Snoozed 1w'
  barPct: number          // 0..100 integer
  detail: string
  needsAttention: boolean // base showActions: isOverdue && !isSnoozed (UI further hides once acted)
}

export interface BalanceRow { circleId: string; name: string; count: number; pct: number }
export interface BalanceResult { rows: BalanceRow[]; takeaway: string }

export interface IntroPair {
  introducerId: string; introducerName: string; introducerHue: number // introducerName: FULL name
  introducedId: string; introducedName: string; introducedHue: number // introducedName: FULL name
  met: string
}
export interface IntroGraph { line: string; pairs: IntroPair[] }

// D-M12-5: the stat tile "Interactions · {Month}" count — logs whose `at` falls in `now`'s
// calendar month (same local full year AND same local month).
export function monthlyInteractions(logs: InteractionDoc[], now: Date): number {
  return logs.filter((log) => {
    const d = new Date(log.at)
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()
  }).length
}

// D-M12-5: the stat tile "Logging streak" count — consecutive rolling 7-day windows counting
// back from `now` (window 0 = the most recent 7 days), each containing >= 1 log, stopping at the
// first empty window. A rolling window (not a calendar week) keeps this tz-portable.
export function loggingStreak(logs: InteractionDoc[], now: Date): number {
  const deltas = logs.map((log) => now.getTime() - new Date(log.at).getTime())
  let streak = 0
  for (let j = 0; ; j++) {
    const windowStart = 7 * j * MS_PER_DAY
    const windowEnd = 7 * (j + 1) * MS_PER_DAY
    const hasLog = deltas.some((delta) => delta >= windowStart && delta < windowEnd)
    if (!hasLog) break
    streak++
  }
  return streak
}

// D-M12-5: the stat tile "Overdue now" count — snooze-INDEPENDENT (this is the amber-picker-dot
// population, §16, NOT the digest ⏳ card population, which subtracts snoozed via fallingBehind).
export function overdueCount(people: PersonDoc[], now: Date): number {
  return people.filter((p) => !p.archived && isOverdue(p.lastContactAt, p.cadence, now)).length
}

// D-M12-5/D-M12-3: the stat tile "New people · {Year}" count. An absent/empty `createdAt`
// (creation year unknown) is skipped rather than guessed.
export function newThisYear(people: PersonDoc[], now: Date): number {
  return people.filter((p) => {
    if (p.archived) return false
    if (!p.createdAt) return false
    return new Date(p.createdAt).getFullYear() === now.getFullYear()
  }).length
}

// D-M12-6: overrides (checked before the base status) win over the three derived tiers — a
// durable snooze wins over the overdue tiers. The three-tier split composes isOverdue +
// daysSinceContact + intervalToDays; it does not re-derive any of them.
function cadenceStatus(overdue: boolean, snoozed: boolean, daysSince: number, intervalDays: number): CadenceRow['status'] {
  if (snoozed) return 'Snoozed 1w'
  if (!overdue) return 'On track'
  if (daysSince <= 2 * intervalDays) return 'Slipping'
  return 'Drifting'
}

// D-M12-6: `Actual {actualCadence(personLogs)} · goal every {formatCadenceInterval(cadence)}`,
// reusing both cadence.ts owners. When actualCadence returns 'not enough data' (<2 logs) the
// detail reads honestly as a goal-only line instead.
function cadenceDetail(personLogs: string[], cadence: Cadence): string {
  const actual = actualCadence(personLogs)
  if (actual === 'not enough data') return `Goal every ${formatCadenceInterval(cadence)}`
  return `Actual ${actual} · goal every ${formatCadenceInterval(cadence)}`
}

// D-M12-6: one row per non-archived person, ordered most-drifted-first (like fallingBehind).
export function cadenceRows(people: PersonDoc[], logs: InteractionDoc[], now: Date): CadenceRow[] {
  return people
    .filter((p) => !p.archived)
    .map((p) => ({ p, daysSince: daysSinceContact(p.lastContactAt, now) }))
    .sort((a, b) => (
      b.daysSince - a.daysSince
      || a.p.name.localeCompare(b.p.name)
      || a.p.$id.localeCompare(b.p.$id)
    ))
    .map(({ p, daysSince }) => {
      const overdue = isOverdue(p.lastContactAt, p.cadence, now)
      const snoozed = isSnoozed(p, now)
      const intervalDays = intervalToDays(p.cadence)
      const personLogs = logs.filter((l) => l.personId === p.$id).map((l) => l.at)
      return {
        personId: p.$id,
        name: p.name,
        hue: p.hue,
        status: cadenceStatus(overdue, snoozed, daysSince, intervalDays),
        barPct: Math.min(100, Math.round(100 * intervalDays / Math.max(daysSince, 1))),
        detail: cadenceDetail(personLogs, p.cadence),
        needsAttention: overdue && !snoozed,
      }
    })
}

// D-M12-12: the DERIVED takeaway sentence comparing the busiest and least-busy circles. `rows`
// is already sorted count-descending (tiebreak circle.order ascending), so `rows[0]` is the
// busiest and the last row is the least-busy — deterministic by construction.
function balanceTakeaway(rows: BalanceRow[]): string {
  if (rows.length < 2 || rows[0].count === 0) {
    return 'Not enough logged interactions yet to compare circles.'
  }
  const busiest = rows[0]
  const least = rows[rows.length - 1]
  if (least.count > 0) {
    return `${busiest.name} contacts got ${Math.round(busiest.count / least.count)}× more of your time than ${least.name} over the last 90 days.`
  }
  return `${busiest.name} got the most of your time over the last 90 days — ${least.name} hasn't heard from you.`
}

// D-M12-12: `people` is REQUIRED even though the roadmap shorthand omits it — an InteractionDoc
// carries only `personId`, so attributing a log to a circle needs the personId → non-archived
// person → circleId join.
export function balance(logs: InteractionDoc[], people: PersonDoc[], circles: CircleDoc[], now: Date): BalanceResult {
  const activePeopleById = new Map(people.filter((p) => !p.archived).map((p) => [p.$id, p]))
  const counts = new Map<string, number>()
  for (const l of logs) {
    if (now.getTime() - new Date(l.at).getTime() >= 90 * MS_PER_DAY) continue
    const person = activePeopleById.get(l.personId)
    if (!person) continue
    counts.set(person.circleId, (counts.get(person.circleId) ?? 0) + 1)
  }

  const withCounts = circles.map((c) => ({ circleId: c.$id, name: c.name, order: c.order, count: counts.get(c.$id) ?? 0 }))
  const maxCount = withCounts.reduce((m, r) => Math.max(m, r.count), 0)
  const sorted = [...withCounts].sort((a, b) => b.count - a.count || a.order - b.order)
  const rows: BalanceRow[] = sorted.map((r) => ({
    circleId: r.circleId,
    name: r.name,
    count: r.count,
    pct: maxCount === 0 ? 0 : Math.round(100 * r.count / maxCount),
  }))

  return { rows, takeaway: balanceTakeaway(rows) }
}

// D-M12-13: pairs over non-archived people; fail-closed on an unresolved/archived `viaId` (a pair
// has no honest rendering without a resolvable introducer). Order: input (people-array) order.
// D-M14-17: exactly ONE branch ABOVE the fail-closed one — REMOVED_VIA_ID is the hard-delete
// cascade's tombstone sentinel (D-M14-16) and is unresolvable BY CONSTRUCTION (no person is ever
// created with that $id), so a check placed after the resolve check below would never run; this
// branch must run first. The fail-closed branch stays, for a genuinely dangling id nothing writes.
export function introGraph(people: PersonDoc[]): IntroGraph {
  const active = people.filter((p) => !p.archived)
  const pairs: IntroPair[] = []
  for (const p of active) {
    if (!p.viaId) continue
    if (p.viaId === REMOVED_VIA_ID) {
      pairs.push({
        introducerId: '', introducerName: 'a removed contact', introducerHue: 0,
        introducedId: p.$id, introducedName: p.name, introducedHue: p.hue,
        met: p.met ?? '',
      })
      continue
    }
    const introducer = people.find((x) => x.$id === p.viaId && !x.archived)
    if (!introducer) continue
    pairs.push({
      introducerId: introducer.$id, introducerName: introducer.name, introducerHue: introducer.hue,
      introducedId: p.$id, introducedName: p.name, introducedHue: p.hue,
      met: p.met ?? '',
    })
  }
  return { line: `${pairs.length} of ${active.length} people came through someone you already know.`, pairs }
}
