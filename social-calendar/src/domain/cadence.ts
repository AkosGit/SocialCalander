import type { Cadence } from '@/src/data/schema'

// Seeded in M1 T6 for the scope-bar overdue dot; M4 extends this file (Rule #4
// amendment) with intervalToDays / actualCadence / status rather than rewriting it.
// overdue = now − lastContact > interval (strict >, plan §Global-Constraints D6).
const UNIT_DAYS: Record<Cadence['unit'], number> = { days: 1, weeks: 7, months: 30 }
// `months` as 30 days is the M1 seed approximation; M4 may refine it.

const MS_PER_DAY = 86_400_000

// M4 T1: the cadence interval in whole days. Extracted from what used to be inlined in
// `isOverdue` so `actualCadence`'s unit-conversion can share the same lookup.
export function intervalToDays(cadence: Cadence): number {
  return cadence.every * UNIT_DAYS[cadence.unit]
}

export function isOverdue(lastContactAt: string, interval: Cadence, now: Date): boolean {
  return now.getTime() - new Date(lastContactAt).getTime() > intervalToDays(interval) * MS_PER_DAY
}

// M11 D-M11-11: the singularized interval, extracted out of formatCadenceGoal so digest.ts's
// ⏳ card can reuse it without re-deriving the singularization rule. Every unit
// ('days'/'weeks'/'months') ends in 's', so dropping the trailing char singularizes all three
// when `every === 1`.
export function formatCadenceInterval(cadence: Cadence): string {
  const unit = cadence.every === 1 ? cadence.unit.slice(0, -1) : cadence.unit
  return `${cadence.every} ${unit}`
}

// M2 T6: the header cadence chip text.
export function formatCadenceGoal(cadence: Cadence): string {
  return `Follow up in ${formatCadenceInterval(cadence)}`
}

// M11 D-M11-11: the whole-local-day difference, extracted out of formatLastContact so
// digest.ts's ⏳ card can reuse the same number formatLastContact formats from. BOTH sides are
// normalized to LOCAL midnight (new Date(y, m, d)) before diffing so the result is tz-portable
// (roll-up T1-M2: never diff raw ISO millis). `lastContactAt` is assumed valid (a person always
// has one), so there is no NaN-guard branch.
export function daysSinceContact(lastContactAt: string, now: Date): number {
  const then = new Date(lastContactAt)
  const thenMidnight = new Date(then.getFullYear(), then.getMonth(), then.getDate())
  const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  // Round rather than floor: at a DST boundary the two local midnights differ by 23h or 25h,
  // and rounding recovers the whole-day count.
  return Math.round((nowMidnight.getTime() - thenMidnight.getTime()) / MS_PER_DAY)
}

// M2 T6: the header last-contact chip text.
export function formatLastContact(lastContactAt: string, now: Date): string {
  const diffDays = daysSinceContact(lastContactAt, now)
  if (diffDays <= 0) return 'today'
  if (diffDays === 1) return 'yesterday'
  return `${diffDays} days ago`
}

// M4 T1: the "Actual cadence" stat card (§5.5) — the observed mean gap between logged
// interaction timestamps, rendered as `~ every {n} {unit}`. Weeks are used only when the
// mean rounds to >= 7 days AND divides evenly by 7; everything else (including a 0-day mean)
// stays in days. `dates` may arrive unsorted and needs >= 2 points for a gap to exist.
export function actualCadence(dates: string[]): string {
  if (dates.length < 2) return 'not enough data'
  const sorted = dates.map((d) => new Date(d).getTime()).sort((a, b) => a - b)
  const gaps = sorted.slice(1).map((t, i) => t - sorted[i])
  const meanMs = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length
  const days = Math.round(meanMs / MS_PER_DAY)
  if (days >= 7 && days % 7 === 0) {
    const weeks = days / 7
    return `~ every ${weeks} ${weeks === 1 ? 'week' : 'weeks'}`
  }
  return `~ every ${days} ${days === 1 ? 'day' : 'days'}`
}

// M4 T1: the profile "Status" stat card (§5.5). Two states only, matching the prototype's
// `per.overdue ? 'Drifting' : 'On track'`. No 'Slipping' tier — that's M12's drift-percentage
// status and isn't derivable from a single boolean (YAGNI here, see task brief).
export function status(overdue: boolean): 'On track' | 'Drifting' {
  return overdue ? 'Drifting' : 'On track'
}
