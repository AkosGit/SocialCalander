// M11 T5 (§12.2, D-M11-9, D-M11-12): the ✦ Recent life events card — a pure, presentational
// preview of `lifeEvents`'s output (T2, `src/domain/digest.ts`). No hooks, no event handlers, no
// `settings` prop: card gating (whether this component is mounted at all) is the PARENT's job
// (D-M11-12). No `'use client'` — same rationale as WeekCard.tsx.

import { NeuSurface } from '@/src/ui/NeuSurface'
import { EmptyState } from '@/src/ui/EmptyState'
import { tokens } from '@/src/design/tokens'
import type { LifeRow } from '@/src/domain/digest'

export function LifeCard({ rows }: { rows: LifeRow[] }): React.JSX.Element {
  return (
    <NeuSurface size="cardL" style={{ padding: '24px 28px' }}>
      <h3
        style={{
          margin: '0 0 16px',
          fontFamily: tokens.font.head,
          fontSize: 14,
          fontWeight: 600,
          color: tokens.accent.teal,
        }}
      >
        ✦ &nbsp;Recent life events
      </h3>

      {rows.length === 0 ? (
        <EmptyState>No recent updates to act on.</EmptyState>
      ) : (
        <div
          data-testid="life-card-rows"
          style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 13.5, color: tokens.text.secondary }}
        >
          {rows.map((row) => (
            // Keyed by the real note $id (LifeRow.key, D-M11-9) — not the index — so each row
            // tracks its own note across re-renders.
            <div key={row.key} data-row-key={row.key} style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
              <b style={{ color: tokens.text.title }}>{row.name}</b>
              <span>{row.text}</span>
            </div>
          ))}
        </div>
      )}
    </NeuSurface>
  )
}
