import { tokens } from '@/src/design/tokens'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { monthGrid, occursOn, evDisplay, colorFor, localDateFromISO, type CalEvent } from '@/src/domain/events'
import { SRC_LABEL } from './SourceLegend'
import type { Scope } from '@/src/domain/scope'
import type { PersonDoc } from '@/src/data/schema'

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']

// M5 T5: the Month layout (§7.3). Renders monthGrid()'s 42 cells verbatim — this component
// does not re-derive lead/day-count math. Router-free / action-free / store-free: click
// behaviour is entirely injected callbacks, so this is unit-testable against the real
// monthGrid/occursOn/evDisplay/colorFor domain fns.

export function MonthGrid({ year, month, now, events, scope, people, selectedDate, onPickDay, onPickEvent }: {
  year: number
  month: number
  now: Date
  events: CalEvent[]
  scope: Scope
  people: PersonDoc[]
  selectedDate: string | null
  onPickDay: (isoDate: string) => void
  onPickEvent: (e: CalEvent) => void
}) {
  const cells = monthGrid(year, month, now)

  return (
    <NeuSurface size="cardL" style={{ padding: 20 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, marginBottom: 10 }}>
        {WEEKDAYS.map((w) => (
          <div key={w} style={{ textAlign: 'center', fontSize: 11, letterSpacing: '.08em', color: tokens.text.label }}>
            {w}
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8 }}>
        {cells.map((cell, i) => {
          if (cell.date === null) {
            return <div key={`empty-${i}`} />
          }
          const isoDate = cell.date
          const dayNum = Number(isoDate.slice(-2))
          const pressed = isoDate === selectedDate
          const dayPills = events.filter((e) => occursOn(e, isoDate))

          // M-8 (final review, a11y): the accessible name reads as a real date, not a raw ISO
          // string ("2026-07-14" announced verbatim by a screen reader) — the ISO value stays
          // available as `data-date`, the stable hook the test suite queries by instead.
          const dayLabel = localDateFromISO(isoDate).toLocaleDateString('en-US', {
            weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
          })

          const dayButton = (
            <button
              type="button"
              data-date={isoDate}
              aria-label={dayLabel}
              aria-current={cell.today ? 'date' : undefined}
              aria-pressed={pressed}
              onClick={() => onPickDay(isoDate)}
              style={{
                width: '100%', border: pressed ? `2px solid ${tokens.accent.indigo}` : 'none',
                borderRadius: tokens.radius.input, cursor: 'pointer', fontFamily: tokens.font.body,
                fontSize: 13, fontWeight: cell.today ? 700 : 400, padding: '8px 6px', textAlign: 'left',
                color: tokens.text.body,
                background: cell.today ? tokens.surface.inset : 'transparent',
                boxShadow: cell.today ? tokens.shadow('inset', 'input') : 'none',
              }}
            >
              {dayNum}
            </button>
          )

          return (
            <div key={isoDate} style={{ minHeight: 68, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {dayButton}
              {dayPills.map((e) => (
                <button
                  key={e.key}
                  type="button"
                  data-src={e.src}
                  aria-label={`${evDisplay(e, scope, people)} — ${SRC_LABEL[e.src]}`}
                  onClick={() => onPickEvent(e)}
                  style={{
                    border: 'none', cursor: 'pointer', textAlign: 'left', width: '100%',
                    borderRadius: tokens.radius.chip, padding: '3px 7px', fontSize: 10.5,
                    fontFamily: tokens.font.body, color: tokens.accent[colorFor(e.src)],
                    background: tokens.surface.inset, whiteSpace: 'nowrap', overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {evDisplay(e, scope, people)}
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </NeuSurface>
  )
}
