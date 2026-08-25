import { tokens } from '@/src/design/tokens'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { EmptyState } from '@/src/ui/EmptyState'
import { SRC_LABEL } from './SourceLegend'
import { upcoming, agenda, eventList, evDisplay, colorFor, localDateFromISO, type CalEvent } from '@/src/domain/events'
import type { Scope } from '@/src/domain/scope'
import type { PersonDoc } from '@/src/data/schema'

// M5 T6: the shared list row (§7.3 Split/Agenda/List) + the three list bodies. Router-free /
// action-free / store-free — like MonthGrid, every click is an injected callback, and every
// body calls the REAL domain fn (upcoming/agenda/eventList) rather than taking pre-derived
// data, so these stay unit-testable against events.ts directly. `localDateFromISO` (the
// timezone-safe ISO→Date parse) lives in the domain module, not here — see events.ts.

export function EventRow({ event, date, scope, people, onPick }: {
  event: CalEvent
  date: string // the RESOLVED display date ('YYYY-MM-DD', post roll-forward)
  scope: Scope
  people: PersonDoc[]
  onPick: (e: CalEvent) => void
}) {
  const chip = localDateFromISO(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const color = tokens.accent[colorFor(event.src)]

  return (
    <button
      type="button"
      data-src={event.src}
      onClick={() => onPick(event)}
      style={{
        display: 'flex', alignItems: 'center', gap: 14, width: '100%', border: 'none',
        cursor: 'pointer', textAlign: 'left', background: 'transparent', padding: '10px 4px',
        fontFamily: tokens.font.body,
      }}
    >
      <NeuSurface
        kind="inset" size="chip"
        style={{
          flex: 'none', width: 62, textAlign: 'center', padding: '7px 4px',
          borderRadius: tokens.radius.input, fontSize: 12, fontWeight: 600, color,
        }}
      >
        {chip}
      </NeuSurface>
      <span style={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', background: color }} />
      <span
        style={{
          flex: 1, minWidth: 0, fontSize: 13.5, color: tokens.text.body,
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }}
      >
        {evDisplay(event, scope, people)}
      </span>
      <span style={{ flex: 'none', fontSize: 11.5, fontWeight: 600, color }}>
        {SRC_LABEL[event.src]}
      </span>
    </button>
  )
}

export function UpcomingList({ events, now, scope, people, onPick }: {
  events: CalEvent[]
  now: Date
  scope: Scope
  people: PersonDoc[]
  onPick: (e: CalEvent) => void
}) {
  const rows = upcoming(events, now)
  return (
    <NeuSurface size="cardL" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <h2 style={{ margin: '0 0 4px', fontFamily: tokens.font.head, fontSize: 14, fontWeight: 600, color: tokens.text.title }}>
        Next 30 days
      </h2>
      {rows.length === 0 ? (
        <EmptyState>Nothing in the next 30 days.</EmptyState>
      ) : (
        rows.map((d) => (
          <EventRow key={d.event.key} event={d.event} date={d.date} scope={scope} people={people} onPick={onPick} />
        ))
      )}
    </NeuSurface>
  )
}

export function AgendaList({ events, now, scope, people, onPick }: {
  events: CalEvent[]
  now: Date
  scope: Scope
  people: PersonDoc[]
  onPick: (e: CalEvent) => void
}) {
  const groups = agenda(events, now)
  if (groups.length === 0) return <EmptyState>Nothing in the next month.</EmptyState>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {groups.map((g) => {
        const d = localDateFromISO(g.date)
        const weekday = d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()
        const dayNum = d.getDate()
        return (
          <div key={g.date} style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            <NeuSurface
              kind="inset" size="input"
              style={{
                flex: 'none', width: 64, textAlign: 'center', padding: '12px 6px',
                borderRadius: tokens.radius.input,
              }}
            >
              <div style={{ fontSize: 11, letterSpacing: '.08em', color: tokens.text.label }}>{weekday}</div>
              <div style={{ fontSize: 24, fontWeight: 700, color: tokens.text.title }}>{dayNum}</div>
            </NeuSurface>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {g.events.map((e) => (
                <EventRow key={e.key} event={e} date={g.date} scope={scope} people={people} onPick={onPick} />
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function EventList({ events, now, scope, people, onPick }: {
  events: CalEvent[]
  now: Date
  scope: Scope
  people: PersonDoc[]
  onPick: (e: CalEvent) => void
}) {
  const rows = eventList(events, now)
  if (rows.length === 0) return <EmptyState>No events in scope yet — add one above.</EmptyState>

  // M-4 (final review): the full-width List layout gets one RAISED card per row — matching
  // TimelineView.tsx's feed rows and the v3-list.png prototype — rather than one shared card
  // wrapping every row (that stance is right for the narrow Split side panel, see
  // UpcomingList above, but reads as a different design system here).
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {rows.map((d) => (
        <NeuSurface key={d.event.key} size="cardL" style={{ padding: '4px 16px' }}>
          <EventRow event={d.event} date={d.date} scope={scope} people={people} onPick={onPick} />
        </NeuSurface>
      ))}
    </div>
  )
}
