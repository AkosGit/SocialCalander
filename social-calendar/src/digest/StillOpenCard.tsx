// M11 T6 (§12.2, D-M11-10, D-M11-12): the ◷ Still open card — every loose-end thread across ALL
// people (`stillOpen(tasks)`, already sorted by the parent), toggled through the injected
// `onToggle`. Client Component: it owns the seeded-once thread list, the optimistic toggle and
// the error line, so per node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-
// client-components.md this needs 'use client' — same rationale as ThreadsCard.tsx:1-6, whose
// `toggle` this mirrors exactly (optimistic flip + rollback on error), minus the per-person filter
// (the parent already ran `stillOpen`, D-M11-10) and the add input (this card has no add
// affordance — D-M11-12's empty string deliberately drops ThreadsCard's "— add one…" tail).
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { EmptyState } from '@/src/ui/EmptyState'
import type { TaskDoc } from '@/src/data/schema'

export interface StillOpenCardProps {
  rows: TaskDoc[]
  onToggle: (id: string, done: boolean) => Promise<{ ok: true } | { error: string }>
}

export function StillOpenCard({ rows, onToggle }: StillOpenCardProps): React.JSX.Element {
  // Seeded ONCE from `rows` — no prop→state resync (D-M11-13's "the page loads once" stance,
  // applied here too: app/(app)/digest/page.tsx loads getDigestData() once on mount).
  const [threads, setThreads] = useState<TaskDoc[]>(() => rows)
  const [error, setError] = useState('')

  async function toggle(thread: TaskDoc) {
    const next = !thread.done
    const snapshot = threads
    setThreads((prev) => prev.map((t) => (t.$id === thread.$id ? { ...t, done: next } : t)))
    try {
      const res = await onToggle(thread.$id, next)
      if ('error' in res) {
        setThreads(snapshot)
        setError(res.error)
        return
      }
      setError('')
    } catch {
      setThreads(snapshot)
      setError('Could not update this thread. Please try again.')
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
          color: tokens.accent.indigoBright,
        }}
      >
        ◷ &nbsp;Still open
      </h3>

      {threads.length === 0 ? (
        <EmptyState>No open threads right now.</EmptyState>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          {threads.map((thread) => (
            // Done threads are NOT filtered out (D-M11-10 / §5.6): a checked thread stays listed,
            // struck through — the row vanishing on check would give no confirmation the write
            // landed, the same failure mode D-M11-13 pins the ⏳ rows for.
            <button
              key={thread.$id}
              type="button"
              aria-pressed={thread.done}
              onClick={() => void toggle(thread)}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  flex: 'none',
                  color: thread.done ? tokens.accent.pink : undefined,
                  background: thread.done ? tokens.surface.inset : tokens.surface.base,
                  boxShadow: thread.done ? tokens.shadow('inset', 'track') : tokens.shadow('raised', 'chip'),
                }}
              >
                {thread.done ? '✓' : ''}
              </span>
              <span
                style={{
                  fontSize: 13.5,
                  lineHeight: 1.5,
                  fontFamily: tokens.font.body,
                  color: thread.done ? tokens.text.placeholder : tokens.text.secondary,
                  textDecoration: thread.done ? 'line-through' : 'none',
                }}
              >
                {thread.title}
              </span>
            </button>
          ))}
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
