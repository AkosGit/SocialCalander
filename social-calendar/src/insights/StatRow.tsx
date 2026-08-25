// M12 T4 (D-M12-5): the Insights "at a glance" stat row (prototype L999-1016) — four StatTile
// tiles (src/ui/StatTile.tsx, M0) rendered from injected numbers. This component computes
// nothing: monthlyInteractions/loggingStreak/overdueCount/newThisYear all live in
// src/domain/insights.ts (T2) and the loader (T7) computes + injects them (this file imports no
// domain function). The only local derivation here is string formatting — the dynamic
// "{Month}"/"{Year}" label text and streak pluralization — not domain logic. No 'use client':
// same rationale as WeekCard.tsx (a pure render with no state/handlers needs no directive per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md).

import { StatTile } from '@/src/ui/StatTile'

// Defined locally (not exported from another module) per the brief — a full month-name array,
// distinct from digest.ts's local MONTHS_SHORT.
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function pluralizeWeeks(n: number): string {
  return n === 1 ? '1 week' : `${n} weeks`
}

export function StatRow(props: {
  interactionsThisMonth: number
  loggingStreakWeeks: number
  overdueNow: number
  newThisYear: number
  now: Date
}): React.JSX.Element {
  const month = MONTHS[props.now.getMonth()]
  const year = props.now.getFullYear()
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 18, marginBottom: 30 }}>
      <StatTile label={`Interactions · ${month}`} value={String(props.interactionsThisMonth)} tone="neutral" />
      <StatTile label="Logging streak" value={pluralizeWeeks(props.loggingStreakWeeks)} tone="positive" />
      <StatTile label="Overdue now" value={String(props.overdueNow)} tone="warning" />
      <StatTile label={`New people · ${year}`} value={String(props.newThisYear)} tone="accent" />
    </div>
  )
}
