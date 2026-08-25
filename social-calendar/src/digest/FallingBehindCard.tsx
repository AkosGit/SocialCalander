// M11 T6 (§12.2, D-M11-13, D-M11-5, D-M11-6, D-M11-12): the ⏳ Falling behind card — the digest's
// most behaviour-dense component. Client Component: it owns per-row status state, the in-flight
// guard and both actions' event handlers, so per node_modules/next/dist/docs/01-app/01-getting-
// started/05-server-and-client-components.md ("Use Client Components when you need: State and
// event handlers") this needs 'use client' — same rationale as ThreadsCard.tsx:1-6.
//
// D-M11-13: the page loads getDigestData() ONCE, and this card owns its rows' fates end to end —
// it does NOT subscribe to logNonce and does NOT re-derive its list from a refetch. `statuses` is
// seeded ONCE from the `rows` prop (the useState(() => …) initializer, no prop→state resync — the
// ThreadsCard/GiftsCard stance) and every row is rendered from the ORIGINAL `rows` array in its
// original order, so an acted-on row can never move or disappear: it stays pinned in place and
// swaps its two buttons for its confirmation line. bumpLog() is still called after a successful
// Mark contacted so SIBLING surfaces (ScopeBar's overdue dot) refresh — this card simply is not
// one of its own subscribers.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { NeuButton } from '@/src/ui/NeuButton'
import { EmptyState } from '@/src/ui/EmptyState'
import { useRefreshStore } from '@/src/state/refreshStore'
import { snoozeLabel, type OverdueRow } from '@/src/domain/digest'
import type { InteractionDoc, PersonDoc } from '@/src/data/schema'

export interface FallingBehindCardProps {
  rows: OverdueRow[]
  onMarkContacted: (personId: string) => Promise<{ entry: InteractionDoc } | { error: string }>
  onSnooze: (personId: string) => Promise<{ person: PersonDoc } | { error: string }>
}

type RowStatus = { kind: 'active' } | { kind: 'contacted' } | { kind: 'snoozed'; label: string }

export function FallingBehindCard({ rows, onMarkContacted, onSnooze }: FallingBehindCardProps): React.JSX.Element {
  const [statuses, setStatuses] = useState<Record<string, RowStatus>>(
    () => Object.fromEntries(rows.map((r) => [r.personId, { kind: 'active' as const }])),
  )
  // Per-row in-flight guard, shared by BOTH of a row's affordances (Mark contacted and Snooze
  // read the same `pending.has(personId)`) — the M9-T5 lesson: a guard that covers one control
  // and not the other. Keyed by personId, not by which action is running, because only one of a
  // row's two actions may be in flight at a time.
  const [pending, setPending] = useState<Set<string>>(() => new Set())
  const [error, setError] = useState('')
  const bumpLog = useRefreshStore((s) => s.bumpLog)

  async function markContacted(personId: string) {
    if (pending.has(personId)) return
    setPending((p) => new Set(p).add(personId))
    setError('')
    try {
      const res = await onMarkContacted(personId)
      if ('error' in res) {
        setError(res.error)
        return
      }
      bumpLog() // D-M11-6: sibling surfaces refresh (ScopeBar's overdue dot); this card does not.
      setStatuses((s) => ({ ...s, [personId]: { kind: 'contacted' } }))
    } catch {
      setError('Could not log this check-in. Please try again.')
    } finally {
      setPending((p) => {
        const n = new Set(p)
        n.delete(personId)
        return n
      })
    }
  }

  async function snooze(personId: string) {
    if (pending.has(personId)) return
    setPending((p) => new Set(p).add(personId))
    setError('')
    try {
      const res = await onSnooze(personId)
      if ('error' in res) {
        setError(res.error)
        return
      }
      // D-M11-5: snooze never touches isOverdue, so no bumpLog here — the picker dot must stay
      // amber. The label is formatted from the RETURNED person, never a client guess (D-M11-13).
      setStatuses((s) => ({ ...s, [personId]: { kind: 'snoozed', label: snoozeLabel(res.person.snoozedUntil) } }))
    } catch {
      setError('Could not snooze this reminder. Please try again.')
    } finally {
      setPending((p) => {
        const n = new Set(p)
        n.delete(personId)
        return n
      })
    }
  }

  return (
    <NeuSurface size="cardL" style={{ padding: '24px 28px' }}>
      <h3
        style={{
          margin: '0 0 16px',
          fontFamily: tokens.font.head,
          fontSize: 14,
          fontWeight: 600,
          color: tokens.accent.amber,
        }}
      >
        ⏳ &nbsp;Falling behind
      </h3>

      {rows.length === 0 ? (
        // D-M11-12: renders when rows.length === 0, and only then. Because acted-on rows stay
        // pinned (never removed), a non-empty card can never become empty mid-session, so this
        // string and pinned rows are never on screen together.
        <EmptyState>All caught up — nobody is drifting.</EmptyState>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontSize: 13.5, color: tokens.text.secondary }}>
          {rows.map((row) => {
            const status = statuses[row.personId] ?? { kind: 'active' as const }
            const disabled = pending.has(row.personId)
            return (
              <div key={row.personId} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
                  <b style={{ color: tokens.text.title }}>{row.name}</b>
                  <span>{row.detail}</span>
                </div>
                {status.kind === 'active' && (
                  <div style={{ display: 'flex', gap: 9 }}>
                    <NeuButton
                      type="button"
                      variant="soft"
                      disabled={disabled}
                      onClick={() => void markContacted(row.personId)}
                      style={{ color: tokens.accent.teal }}
                    >
                      ✓ Mark contacted
                    </NeuButton>
                    <NeuButton
                      type="button"
                      variant="ghost"
                      disabled={disabled}
                      onClick={() => void snooze(row.personId)}
                    >
                      Snooze 1w
                    </NeuButton>
                  </div>
                )}
                {status.kind === 'contacted' && (
                  <span style={{ fontSize: 12, color: tokens.accent.teal }}>✓ Logged just now — cadence reset</span>
                )}
                {status.kind === 'snoozed' && (
                  <span style={{ fontSize: 12, color: tokens.text.label }}>{status.label}</span>
                )}
              </div>
            )
          })}
        </div>
      )}

      {error !== '' && (
        <span role="alert" style={{ display: 'block', marginTop: 12, color: tokens.accent.coral, fontSize: 12 }}>
          {error}
        </span>
      )}
    </NeuSurface>
  )
}
