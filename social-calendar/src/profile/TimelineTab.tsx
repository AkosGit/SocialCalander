// M4 T5: the profile's Timeline tab (§5.5) — 3 stat cards (reusing StatTile, D-note in the task
// brief: pixel size differs slightly from the prototype's per-person variant, DRY wins since T6's
// global Timeline reuses StatTile too) + the person's interaction history, newest-first (the
// loader already returns orderDesc('at') — this component does NOT re-sort).
'use client'

import { StatTile } from '@/src/ui/StatTile'
import { EmptyState } from '@/src/ui/EmptyState'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { tokens } from '@/src/design/tokens'
import { actualCadence, status, formatCadenceGoal, isOverdue } from '@/src/domain/cadence'
import type { PersonDoc, InteractionDoc } from '@/src/data/schema'

export function TimelineTab({
  person,
  interactions,
  now,
}: {
  person: PersonDoc
  interactions: InteractionDoc[] // newest-first (getPersonTimeline returns orderDesc('at'))
  now?: Date
}) {
  const clock = now ?? new Date()
  const overdue = isOverdue(person.lastContactAt, person.cadence, clock)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <StatTile
          label="Actual cadence"
          value={actualCadence(interactions.map((i) => i.at))}
          tone="neutral"
        />
        <StatTile label="Goal" value={formatCadenceGoal(person.cadence)} tone="positive" />
        <StatTile label="Status" value={status(overdue)} tone={overdue ? 'warning' : 'positive'} />
      </div>

      {interactions.length === 0 ? (
        <EmptyState>Interactions you log will show up here.</EmptyState>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {interactions.map((i) => (
            <NeuSurface
              key={i.$id}
              size="cardL"
              style={{ padding: '20px 24px', display: 'flex', gap: 18, alignItems: 'flex-start' }}
            >
              <NeuSurface
                kind="inset"
                size="chip"
                style={{
                  flex: 'none',
                  width: 64,
                  textAlign: 'center',
                  padding: '10px 6px',
                  borderRadius: tokens.radius.input,
                  fontSize: 12,
                  fontWeight: 600,
                  color: tokens.accent.indigoBright,
                }}
              >
                {new Date(i.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </NeuSurface>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span
                  style={{
                    fontSize: 11.5,
                    letterSpacing: '.08em',
                    textTransform: 'uppercase',
                    color: tokens.text.label,
                  }}
                >
                  {i.type}
                </span>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: tokens.text.secondary }}>
                  {i.note}
                </p>
              </div>
            </NeuSurface>
          ))}
        </div>
      )}
    </div>
  )
}
