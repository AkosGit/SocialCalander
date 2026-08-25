import { tokens } from '@/src/design/tokens'
import { colorFor, type EventSrc } from '@/src/domain/events'

// M5 T5/T6: the calendar's permanent three-swatch legend (§7.1). Router-free / action-free /
// store-free — no props at all, since the three sources and their copy never vary.

// M5 T6: the short tag copy also used by EventRow's right-aligned source tag (§7.3's Split/
// Agenda/List rows). Shared here so the legend and the row tags can never diverge.
export const SRC_LABEL: Record<EventSrc, string> = {
  profile: 'From a profile', added: 'Added here', task: 'Task',
}

// The legend-only second half of each row's copy — combined with SRC_LABEL below to
// reproduce the §7.1 strings byte-identically without duplicating the shared prefix.
const SRC_DESC: Record<EventSrc, string> = {
  profile: 'a date on someone\'s profile', added: 'a one-off event', task: 'a dated task from the board',
}

const ENTRIES: EventSrc[] = ['profile', 'added', 'task']

export function SourceLegend() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
        {ENTRIES.map((src) => (
          <div key={src} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 9, height: 9, borderRadius: '50%', flex: 'none',
                background: tokens.accent[colorFor(src)],
              }}
            />
            <span style={{ fontSize: 12.5, color: tokens.text.secondary }}>
              {SRC_LABEL[src]} — {SRC_DESC[src]}
            </span>
          </div>
        ))}
      </div>
      <p style={{ margin: 0, fontSize: 12, color: tokens.text.muted }}>
        dates from a profile open that section
      </p>
    </div>
  )
}
