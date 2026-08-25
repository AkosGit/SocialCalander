// M12 T7 (§13, D-M12-8/1/7/13): the Insights view's composition point — the milestone's final
// task. Assembles T4's StatRow/BalanceCard, T5's IntroCard, T6's CadenceCard and T2's pure
// derivations (`src/domain/insights.ts`) into the live view. DigestView's derive-and-compose
// shape (src/digest/DigestView.tsx), NOT its seed-once-into-state shape: this component holds NO
// state of its own — every surface is a `useMemo` over the raw props, so a refetch (the page's
// `logNonce` subscription, D-M12-8) re-syncs every number and row on its own, the opposite of
// DigestView's `useState(() => props.settings ?? FALLBACK)` (D-M11-13, load-once).
//
// 'use client': composes CadenceCard/IntroCard, both already 'use client' for their own event
// handlers — per node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-
// components.md, a Client subtree needs its ancestor boundary marked too. Same rationale as
// DigestView.tsx:20.
//
// D-M12-8 (component boundary): the session `acted`/`pending` pin state lives INSIDE CadenceCard,
// not here — this view renders straight from CURRENT props each render and does NOT give
// CadenceCard a `key` derived from anything that changes on refetch (rows/now/etc). A churning
// key would remount CadenceCard and wipe a just-shown "✓ Contacted" pin the instant its own
// `bumpLog` triggers this view's next refetch — the exact bug D-M12-8 exists to prevent.
'use client'

import { useMemo } from 'react'
import { tokens } from '@/src/design/tokens'
import { StatRow } from './StatRow'
import { BalanceCard } from './BalanceCard'
import { IntroCard } from './IntroCard'
import { CadenceCard } from './CadenceCard'
import {
  monthlyInteractions, loggingStreak, overdueCount, newThisYear, cadenceRows, balance, introGraph,
} from '@/src/domain/insights'
import type { PersonDoc, InteractionDoc, CircleDoc } from '@/src/data/schema'

export interface InsightsViewProps {
  people: PersonDoc[]
  interactions: InteractionDoc[]
  circles: CircleDoc[]
  now: Date
  onMarkContacted: (personId: string) => Promise<{ entry: InteractionDoc } | { error: string }>
  onSnooze: (personId: string) => Promise<{ person: PersonDoc } | { error: string }>
  onOpenPerson: (personId: string) => void
}

export function InsightsView(props: InsightsViewProps): React.JSX.Element {
  const { people, interactions, circles, now } = props

  // Each a useMemo over the relevant props + `now` (render-from-server, D-M12-8) — no seed-once
  // copy of any of these into local state.
  const interactionsThisMonth = useMemo(() => monthlyInteractions(interactions, now), [interactions, now])
  const streak = useMemo(() => loggingStreak(interactions, now), [interactions, now])
  const overdue = useMemo(() => overdueCount(people, now), [people, now])
  const newPeople = useMemo(() => newThisYear(people, now), [people, now])
  const rows = useMemo(() => cadenceRows(people, interactions, now), [people, interactions, now])
  const bal = useMemo(() => balance(interactions, people, circles, now), [interactions, people, circles, now])
  const intro = useMemo(() => introGraph(people), [people])

  return (
    <div data-screen-label="Relationship health" style={{ padding: '34px 40px 48px', animation: 'rise .35s ease', maxWidth: 1100 }}>
      <h1 style={{ margin: '0 0 6px', fontFamily: tokens.font.head, fontSize: 26, fontWeight: 600, color: tokens.text.h1 }}>
        Insights
      </h1>
      <p style={{ margin: '0 0 26px', fontSize: 13.5, color: tokens.text.label }}>
        Relationship health at a glance — who’s drifting, and where your time actually goes.
      </p>

      <StatRow
        interactionsThisMonth={interactionsThisMonth}
        loggingStreakWeeks={streak}
        overdueNow={overdue}
        newThisYear={newPeople}
        now={now}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(400px,1fr))', gap: 22, alignItems: 'start' }}>
        <CadenceCard rows={rows} onMarkContacted={props.onMarkContacted} onSnooze={props.onSnooze} />
        <BalanceCard balance={bal} />
        <IntroCard intro={intro} onOpenPerson={props.onOpenPerson} />
      </div>
    </div>
  )
}
