import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { NeuSurface } from '@/src/ui/NeuSurface'

// M5 T5: the calendar's add/edit bar (§7.2). Fully CONTROLLED — it owns no draft state of its
// own, because a day-cell click in the Month grid must be able to set the date from outside;
// CalendarView owns title/date and passes them down, like TimelineTab/LogModal's props-only
// stance. Router-free / action-free / store-free.

export function EventBar({
  personName, mode, title, date, onTitleChange, onDateChange, onSubmit, onDelete, onCancel,
}: {
  personName: string | null
  mode: 'new' | 'edit'
  title: string
  date: string
  onTitleChange: (title: string) => void
  onDateChange: (date: string) => void
  onSubmit: () => void
  onDelete?: () => void
  onCancel?: () => void
}) {
  const label = mode === 'edit'
    ? 'Edit event'
    : personName
      ? `New event · ${personName}`
      : 'New event'
  const submitDisabled = title.trim() === '' || personName === null

  return (
    <NeuSurface size="cardL" style={{ padding: '18px 22px', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
      <span style={{ fontFamily: tokens.font.head, fontSize: 13.5, fontWeight: 600, color: tokens.text.title, flex: 'none' }}>
        {label}
      </span>
      <input
        type="text"
        placeholder="What's happening?"
        aria-label="What's happening?"
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        style={{
          flex: 1, minWidth: 160, border: 'none', outline: 'none', fontFamily: tokens.font.body,
          fontSize: 13.5, color: tokens.text.body, background: tokens.surface.inset,
          boxShadow: tokens.shadow('inset', 'input'), borderRadius: tokens.radius.input, padding: '10px 14px',
        }}
      />
      <input
        type="date"
        aria-label="Event date"
        value={date}
        onChange={(e) => onDateChange(e.target.value)}
        style={{
          flex: 'none', width: 150, border: 'none', outline: 'none', fontFamily: tokens.font.body,
          fontSize: 13, color: tokens.text.body, background: tokens.surface.inset,
          boxShadow: tokens.shadow('inset', 'input'), borderRadius: tokens.radius.input, padding: '10px 14px',
        }}
      />
      <div style={{ display: 'flex', gap: 10, flex: 'none' }}>
        {mode === 'new' ? (
          <NeuButton variant="cta" disabled={submitDisabled} onClick={onSubmit}>
            Add event
          </NeuButton>
        ) : (
          <>
            <NeuButton variant="cta" disabled={submitDisabled} onClick={onSubmit}>
              Save changes
            </NeuButton>
            <NeuButton variant="soft" onClick={onDelete} style={{ color: tokens.accent.coral }}>
              Delete
            </NeuButton>
            <NeuButton variant="ghost" onClick={onCancel}>
              Cancel
            </NeuButton>
          </>
        )}
      </div>
    </NeuSurface>
  )
}
