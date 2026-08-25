// M12 T4 (D-M12-12): the Balance-across-circles card (prototype L1045-1061) — renders the T2
// `BalanceResult` (src/domain/insights.ts) with zero computation of its own: row order, `pct`,
// and the takeaway sentence (including its graceful no-spread fallback) are all T2's job. This
// file imports only the `BalanceResult` TYPE, no function. The track/fill are hand-rolled here
// (not src/ui/ProgressBar.tsx) because ProgressBar hardcodes a 10px/6px track — the prototype's
// balance bar is 12px/7px (L1054-1055) — so reusing it as-is would be a real pixel mismatch, not
// a nearest-token snap; the track's surface/shadow tokens still match ProgressBar's own recipe
// (tokens.surface.inset + tokens.shadow('inset','track')). No 'use client' — same rationale as
// WeekCard.tsx (pure render, no state/handlers, per node_modules/next/dist/docs/01-app/01-
// getting-started/05-server-and-client-components.md).

import { NeuSurface } from '@/src/ui/NeuSurface'
import { tokens } from '@/src/design/tokens'
import type { BalanceResult } from '@/src/domain/insights'

// The prototype's own literal balance-bar gradient (L1054-1055, L1942) — not a named design
// token (its darker stop, #5a68d8, appears nowhere else in tokens.ts), so pinned here as-is per
// the brief rather than widening tokens.ts for this one caller.
const BALANCE_BAR_GRADIENT = 'linear-gradient(90deg,#5a68d8,#8F9CFF)'

function pluralizeInteractions(n: number): string {
  return n === 1 ? '1 interaction' : `${n} interactions`
}

export function BalanceCard({ balance }: { balance: BalanceResult }): React.JSX.Element {
  return (
    <NeuSurface size="cardXL" style={{ padding: '26px 30px', borderRadius: tokens.radius.cardLg }}>
      <h3
        style={{
          margin: '0 0 20px',
          fontFamily: tokens.font.head,
          fontSize: 14.5,
          fontWeight: 600,
          color: tokens.text.title,
        }}
      >
        Balance across circles · last 90 days
      </h3>

      {balance.rows.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {balance.rows.map((row) => (
            <div key={row.circleId} data-testid="balance-row" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                <span style={{ color: tokens.text.body, fontWeight: 500 }}>{row.name}</span>
                <span style={{ color: tokens.text.label }}>{pluralizeInteractions(row.count)}</span>
              </div>
              <div data-testid="balance-bar-track" style={{ height: 12, borderRadius: 7, background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'track'), overflow: 'hidden' }}>
                <div style={{ width: `${row.pct}%`, height: '100%', borderRadius: 7, background: BALANCE_BAR_GRADIENT }} />
              </div>
            </div>
          ))}
        </div>
      )}

      <p style={{ margin: '22px 0 0', fontSize: 12.5, lineHeight: 1.6, color: tokens.text.label }}>
        {balance.takeaway}
      </p>
    </NeuSurface>
  )
}
