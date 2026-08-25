'use client'

import { tokens } from '@/src/design/tokens'
import { Avatar } from '@/src/ui/Avatar'
import { EmptyState } from '@/src/ui/EmptyState'
import { formatLastContact } from '@/src/domain/cadence'
import type { PersonDoc } from '@/src/data/schema'

// M8 T5 (§9.2): List mode's rows — avatar, name, full address, last-contact stamp, click →
// profile. `people` arrives already scoped and ordered by MapView (T6); this component renders
// exactly what it is handed, in that order, including people with no coordinates (§9.2 says "the
// same in-scope people" — that's a broader set than MapCanvas's `personPins`, which needs
// coordinates to place a pin). No sorting, filtering, search or count header — none is requested.
// No `new Date()` here: `now` is the injected clock, passed straight through to the domain
// formatter that already owns this stamp (src/domain/cadence.ts).

export type MapListProps = {
  people: PersonDoc[]
  now: Date
  onOpenPerson: (id: string) => void
}

export function MapList({ people, now, onOpenPerson }: MapListProps) {
  if (people.length === 0) {
    return <EmptyState>No people in this scope yet.</EmptyState>
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {people.map((person) => (
        <button
          key={person.$id}
          type="button"
          onClick={() => onOpenPerson(person.$id)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            width: '100%',
            border: 'none',
            cursor: 'pointer',
            textAlign: 'left',
            fontFamily: tokens.font.body,
            padding: '16px 22px',
            borderRadius: tokens.radius.card,
            background: tokens.surface.base,
            boxShadow: tokens.shadow('raised', 'card'),
          }}
        >
          <Avatar name={person.name} hue={person.hue} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 14, fontWeight: 500, color: tokens.text.body }}>{person.name}</span>
            {/* '—' (U+2014): the row must never collapse to an empty gap when addr is '' (D-M8-3
                seeds real addresses for seven demo people and leaves Sam Whitaker's '' on purpose). */}
            <span style={{ fontSize: 12, color: tokens.text.label }}>{person.addr === '' ? '—' : person.addr}</span>
          </div>
          <span style={{ marginLeft: 'auto', flex: 'none', fontSize: 12, color: tokens.text.label }}>
            {formatLastContact(person.lastContactAt, now)}
          </span>
        </button>
      ))}
    </div>
  )
}
