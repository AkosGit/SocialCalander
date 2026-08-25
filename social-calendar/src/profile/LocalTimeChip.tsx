// Client Component: holds a live-ticking clock in `useState` and a `useEffect` interval, so
// per node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("State and event handlers") this needs 'use client'.
'use client'

import { useEffect, useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { goodTimeToCall, localClock, localHour } from '@/src/domain/localtime'

// The header-chip base recipe (shared by all five header chips; only the text color differs).
// Kept here so LocalTimeChip is self-contained; ProfileHeader carries the same base for its chips.
export const headerChipStyle = {
  padding: '5px 12px',
  borderRadius: 16,
  fontSize: 12,
  fontFamily: tokens.font.body,
  background: tokens.surface.inset,
  boxShadow: tokens.shadow('inset', 'chip'),
} as const

// The live local-time chip (WORKFLOWS.md line 53). Renders nothing when the person has no tz.
// `now` is injectable so tests get a deterministic first render; in the app it defaults to the
// real clock and re-ticks every 30s.
export function LocalTimeChip({ tz, now }: { tz: string | null; now?: Date }) {
  const [clock, setClock] = useState(() => now ?? new Date())

  useEffect(() => {
    // The "live" tick — refresh the clock every 30 seconds. Real timers; a test injecting a
    // fixed `now` renders deterministically because this interval never fires within a test.
    const id = setInterval(() => setClock(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])

  const hour = localHour(tz, clock)
  const status = goodTimeToCall(hour)
  // No tz → no chip. (hour and status are null together; the second check also narrows types.)
  if (hour === null || status === null) return null

  const time = localClock(tz, clock)
  const color = status.tone === 'good' ? tokens.accent.teal : tokens.text.label

  return (
    <span style={{ ...headerChipStyle, color }}>
      {`${time} there — ${status.label}`}
    </span>
  )
}
