// M12 T6 (D-M12-6/7/8): the Insights view's interactive cadence list (prototype L1020-1041) — one
// row per T2 `CadenceRow`, the shared ✓ Contacted / Snooze actions (injected props, reusing the
// digest's `saveLog`-based markContacted + `snoozePerson` paths, D-M12-7), a per-row in-flight
// guard shared by both buttons (the M9-T5 lesson), and a session `acted` pin map.
//
// THE crucial difference from FallingBehindCard (D-M11-13 vs D-M12-8): FallingBehindCard seeds its
// row state ONCE from `rows` (`useState(() => …)`) because the digest page never refetches.
// CadenceCard is the OPPOSITE — the Insights page subscribes to `logNonce` and re-runs
// `getInsightsData` on every contact logged anywhere, so `rows` is re-derived on every refetch and
// this component renders straight from the CURRENT `rows` prop each render — no seed-once copy.
// The ONLY component state is:
// - `acted` — the session pin (`Record<personId, 'contacted' | 'snoozed'>`), seeded EMPTY via
//   `useState(() => ({}))` and never re-derived from props, so it survives the very refetch its own
//   `bumpLog` (after a successful contact) triggers — that persistence is what stops a just-shown
//   "✓ Contacted" from being clobbered back to "On track" by the refetch.
// - `pending` (the per-row in-flight guard) and `error`.
//
// 'use client': state + event handlers, per node_modules/next/dist/docs/01-app/01-getting-
// started/05-server-and-client-components.md — same rationale as FallingBehindCard.tsx.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { NeuButton } from '@/src/ui/NeuButton'
import { EmptyState } from '@/src/ui/EmptyState'
import { Avatar } from '@/src/ui/Avatar'
import { useRefreshStore } from '@/src/state/refreshStore'
import { firstName } from '@/src/domain/scope'
import type { CadenceRow } from '@/src/domain/insights'
import type { InteractionDoc, PersonDoc } from '@/src/data/schema'

export interface CadenceCardProps {
  rows: CadenceRow[]
  onMarkContacted: (personId: string) => Promise<{ entry: InteractionDoc } | { error: string }>
  onSnooze: (personId: string) => Promise<{ person: PersonDoc } | { error: string }>
}

type Pin = 'contacted' | 'snoozed'

// D-M12-6: tone(status) — the status word's colour, reused for the bar's gradient stops.
function toneFor(status: CadenceRow['status']): string {
  if (status === 'On track') return tokens.accent.teal
  if (status === 'Slipping') return tokens.accent.amber
  if (status === 'Drifting') return tokens.accent.coral
  return tokens.text.label // 'Snoozed 1w'
}

export function CadenceCard({ rows, onMarkContacted, onSnooze }: CadenceCardProps): React.JSX.Element {
  const [acted, setActed] = useState<Record<string, Pin>>(() => ({}))
  // Per-row in-flight guard, shared by BOTH of a row's affordances — keyed by personId, not by
  // which action is running, because only one of a row's two actions may be in flight at a time
  // (the M9-T5 lesson: a guard that covers one control and not the other).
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
      // D-M12-7/8: bump the shared refresh signal (sibling surfaces + this page's own refetch) —
      // the `acted` pin below is what stops that refetch from erasing the confirmation.
      bumpLog()
      setActed((a) => ({ ...a, [personId]: 'contacted' }))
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
      // D-M11-5/D-M12-8: snooze never touches isOverdue — no bumpLog here, nothing sibling to
      // refresh, and the picker dot must stay amber. The pinned label is the fixed word
      // "Snoozed 1w" (the status word), not a date — unlike the digest's `snoozeLabel(...)`.
      setActed((a) => ({ ...a, [personId]: 'snoozed' }))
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
        Cadence — actual vs goal
      </h3>

      {rows.length === 0 ? (
        <EmptyState>No people to track yet.</EmptyState>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {rows.map((row) => {
            // Render from the CURRENT `rows` prop, overlaid with the session `acted` pin
            // (D-M12-8) — no seed-once copy of this row's fields into local state.
            const pin = acted[row.personId]
            const disabled = pending.has(row.personId)

            const statusWord = pin === 'contacted' ? '✓ Contacted' : pin === 'snoozed' ? 'Snoozed 1w' : row.status
            const tone = pin === 'contacted' ? tokens.accent.teal : pin === 'snoozed' ? tokens.text.label : toneFor(row.status)
            const barPct = pin === 'contacted' ? 100 : row.barPct
            const detail = pin === 'contacted' ? 'Logged today — cadence reset' : row.detail
            const showButtons = pin === undefined && row.needsAttention

            return (
              <div key={row.personId} data-testid="cadence-row" style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                <Avatar name={row.name} hue={row.hue} size={38} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 13 }}>
                    <span style={{ color: tokens.text.body, fontWeight: 500 }}>{firstName(row.name)}</span>
                    <span style={{ color: tone, fontWeight: 600, fontSize: 12.5 }}>{statusWord}</span>
                  </div>
                  <div
                    data-testid="cadence-bar-track"
                    style={{
                      height: 10,
                      borderRadius: 6,
                      background: tokens.surface.inset,
                      boxShadow: tokens.shadow('inset', 'track'),
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${barPct}%`,
                        height: '100%',
                        borderRadius: 6,
                        background: `linear-gradient(90deg, ${tone}99, ${tone})`,
                      }}
                    />
                  </div>
                  <span style={{ fontSize: 12, color: tokens.text.label }}>{detail}</span>
                  {showButtons && (
                    <div style={{ display: 'flex', gap: 9, marginTop: 4 }}>
                      <NeuButton
                        type="button"
                        variant="soft"
                        disabled={disabled}
                        onClick={() => void markContacted(row.personId)}
                        style={{ color: tokens.accent.teal }}
                      >
                        ✓ Contacted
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
                </div>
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
