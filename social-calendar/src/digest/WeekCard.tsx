// M11 T5 (§12.2, D-M11-8, D-M11-12): the 🎂 This week card — a pure, presentational preview of
// `weekDates`'s output (T2, `src/domain/digest.ts`). No hooks, no event handlers, no `settings`
// prop: card gating (whether this component is mounted at all) is the PARENT's job (D-M11-12);
// this component only renders the rows it is handed, or the empty-state string when there are
// none. No `'use client'` — same rationale as MapList.tsx/ThreadsCard's read-only siblings that
// take no handlers: per node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-
// client-components.md, a component needs the directive only for state/handlers/browser APIs,
// none of which this file has.

import { NeuSurface } from '@/src/ui/NeuSurface'
import { EmptyState } from '@/src/ui/EmptyState'
import { tokens } from '@/src/design/tokens'
import type { WeekRow } from '@/src/domain/digest'

export function WeekCard({ rows }: { rows: WeekRow[] }): React.JSX.Element {
  return (
    <NeuSurface size="cardL" style={{ padding: '24px 28px' }}>
      <h3
        style={{
          margin: '0 0 16px',
          fontFamily: tokens.font.head,
          fontSize: 14,
          fontWeight: 600,
          color: tokens.accent.pink,
        }}
      >
        🎂 &nbsp;This week
      </h3>

      {rows.length === 0 ? (
        <EmptyState>No dates in the next 7 days.</EmptyState>
      ) : (
        <div
          data-testid="week-card-rows"
          style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 13.5, color: tokens.text.secondary }}
        >
          {rows.map((row, i) => (
            // Index key: a WeekRow carries no id (two dates can share a `day`), and this is a
            // static, non-reordering list re-derived fresh on every load (D-M11-8) — not a list
            // the user reorders or mutates in place — so the index key is correct here, per the
            // brief.
            <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
              <b style={{ color: tokens.text.title, flex: 'none' }}>{row.day}</b>
              <span>{row.text}</span>
            </div>
          ))}
        </div>
      )}
    </NeuSurface>
  )
}
