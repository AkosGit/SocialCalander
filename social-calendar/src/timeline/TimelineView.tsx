// M4 T6: the global Timeline view (§11) — the scope-respecting interaction journal at /timeline.
// Client component, but router-free / action-free / store-free (like TimelineTab and LogModal):
// handlers are injected as props, so this stays unit-testable against the REAL scopeFilter/stats
// (@/src/domain/timeline) without a store or router in the test tree.
'use client'

import { StatTile } from '@/src/ui/StatTile'
import { NeuButton } from '@/src/ui/NeuButton'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { EmptyState } from '@/src/ui/EmptyState'
import { Avatar } from '@/src/ui/Avatar'
import { tokens } from '@/src/design/tokens'
import { scopeFilter, stats } from '@/src/domain/timeline'
import type { Scope } from '@/src/domain/scope'
import type { InteractionDoc, PersonDoc } from '@/src/data/schema'

export function TimelineView({ interactions, people, scope, onOpenPerson, onLog }: {
  interactions: InteractionDoc[] // ALL interactions, newest-first (getTimelineData → listAll orderDesc('at'))
  people: PersonDoc[] // ALL people (for avatar lookup + scopeFilter)
  scope: Scope
  onOpenPerson: (person: PersonDoc) => void
  onLog: () => void
}) {
  // scopeFilter already excludes archived people (via scopeIds) and preserves the newest-first
  // order of `interactions` — this component does NOT re-sort. stats() recounts for the scope.
  const feed = scopeFilter(interactions, scope, people)
  const { count, people: peopleReached } = stats(feed)

  return (
    <div data-screen-label="Timeline" style={{ padding: '34px 40px 48px', maxWidth: 900, fontFamily: tokens.font.body }}>
      <div
        style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
          gap: 20, flexWrap: 'wrap', marginBottom: 26,
        }}
      >
        <div>
          <h1 style={{ margin: '0 0 6px', fontFamily: tokens.font.head, fontSize: 26, fontWeight: 600, color: tokens.text.h1 }}>
            Timeline
          </h1>
          <p style={{ margin: 0, fontSize: 13.5, color: tokens.text.label }}>
            Every interaction you've logged, newest first. Press L anywhere to add one.
          </p>
        </div>
        <NeuButton variant="cta" onClick={onLog} style={{ flex: 'none' }}>
          ✎ Log an interaction
        </NeuButton>
      </div>

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 24 }}>
        <StatTile label="Interactions logged" value={String(count)} tone="neutral" />
        <StatTile label="People reached" value={String(peopleReached)} tone="positive" />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {feed.length === 0 ? (
          <EmptyState>
            Nothing logged yet. Hit “Log an interaction” after your next call, coffee or message.
          </EmptyState>
        ) : (
          feed.map((i) => {
            // scopeFilter already excludes archived people, so every row's personId should resolve.
            // Defensive: skip a row whose person can't be found (should not happen post-filter).
            const p = people.find((x) => x.$id === i.personId)
            if (!p) return null
            return (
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
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 11, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => onOpenPerson(p)}
                      style={{ display: 'flex', alignItems: 'center', gap: 9, border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                    >
                      <Avatar name={p.name} hue={p.hue} size={34} />
                      <span style={{ fontFamily: tokens.font.head, fontSize: 14, fontWeight: 600, color: tokens.text.title }}>
                        {p.name}
                      </span>
                    </button>
                    <span
                      style={{
                        padding: '4px 11px',
                        borderRadius: 9,
                        background: tokens.surface.inset,
                        boxShadow: tokens.shadow('inset', 'chip'),
                        fontSize: 11,
                        letterSpacing: '.08em',
                        textTransform: 'uppercase',
                        color: tokens.text.label,
                      }}
                    >
                      {i.type}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: tokens.text.secondary }}>
                    {i.note}
                  </p>
                </div>
              </NeuSurface>
            )
          })
        )}
      </div>
    </div>
  )
}
