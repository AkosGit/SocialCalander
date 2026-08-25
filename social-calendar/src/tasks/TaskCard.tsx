// Client Component: owns `useState` for the collapse toggle and the in-flight title/description
// text, so per node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as SectionCard.tsx.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { firstName } from '@/src/domain/scope'
import { localDateFromISO } from '@/src/domain/events'
import type { TaskDoc, PersonDoc } from '@/src/data/schema'

// M6 T4: the single kanban card (§8.2). Purely presentational — collapse state and the two
// locally-buffered text fields are the only state this component owns; every persistent effect
// (title/desc commit, date set/clear, assign, move, delete, drag start/end) leaves through an
// injected callback. No server actions, no useScopeStore, no router, no data fetching here —
// that is TasksBoard's (T6) job, wired through TasksColumn (T5).

// The house short-date label (mirrors EventLists.tsx's EventRow: `Aug 3`).
function shortDate(date: string): string {
  return localDateFromISO(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

const rowStyle = { display: 'flex', alignItems: 'center', gap: 8 } as const

// Square icon-button footprint shared by the clear-date / move / delete controls — a style
// override on top of NeuButton's "soft" skin (matches EventBar's Delete button, which overrides
// NeuButton the same way rather than re-styling from scratch).
const iconButtonSize = { width: 30, height: 30, padding: 0, fontWeight: 400 } as const

const insetFieldStyle = {
  border: 'none',
  fontFamily: tokens.font.body,
  color: tokens.text.secondary,
  background: tokens.surface.inset,
  boxShadow: tokens.shadow('inset', 'chip'),
  borderRadius: tokens.radius.input,
} as const

export function TaskCard({
  task,
  people,
  showPerson,
  canMoveLeft,
  canMoveRight,
  dragging,
  onTitleCommit,
  onDescCommit,
  onDateChange,
  onClearDate,
  onAssign,
  onMoveLeft,
  onMoveRight,
  onDelete,
  onDragStart,
  onDragEnd,
}: {
  task: TaskDoc
  people: PersonDoc[]
  showPerson: boolean
  canMoveLeft: boolean
  canMoveRight: boolean
  dragging: boolean
  onTitleCommit: (title: string) => void
  onDescCommit: (desc: string) => void
  onDateChange: (date: string) => void
  onClearDate: () => void
  onAssign: (personId: string) => void
  onMoveLeft: () => void
  onMoveRight: () => void
  onDelete: () => void
  onDragStart: () => void
  onDragEnd: () => void
}) {
  const [expanded, setExpanded] = useState(true)
  const [title, setTitle] = useState(task.title)
  const [desc, setDesc] = useState(task.desc)

  // KEEP — not a general prop→state copy, and not removable. The seeding above runs once per
  // mount under a $id-stable key, so without these a write that resolves {error} rolls `tasks`
  // back in TasksBoard while the field keeps showing the rejected text: state and screen diverge,
  // and because the field still differs from the prop, every later blur re-fires the same failing
  // write. These props only ever move on an optimistic apply or its rollback — never mid-typing —
  // so resyncing from them cannot stamp on a keystroke. Written as React's "adjusting state when
  // a prop changes" render-time pattern rather than an effect
  // (react.dev/learn/you-might-not-need-an-effect) — an effect here is a lint error and costs an
  // extra paint showing the stale text.
  const [syncedTitle, setSyncedTitle] = useState(task.title)
  if (syncedTitle !== task.title) {
    setSyncedTitle(task.title)
    setTitle(task.title)
  }
  const [syncedDesc, setSyncedDesc] = useState(task.desc)
  if (syncedDesc !== task.desc) {
    setSyncedDesc(task.desc)
    setDesc(task.desc)
  }

  const person = people.find((p) => p.$id === task.personId) ?? null
  const hasDate = task.date !== ''

  return (
    <NeuSurface
      style={{
        display: 'flex', flexDirection: 'column', gap: 10, padding: 14,
        // §8.2's second half of the drag affordance — the column shows the drop ring, the card
        // being dragged dims.
        opacity: dragging ? 0.5 : 1,
      }}
    >
      <div style={{ ...rowStyle, alignItems: 'flex-start' }}>
        <span
          draggable
          title="Drag to another list"
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          style={{
            flex: 'none',
            width: 18,
            height: 26,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'grab',
            color: tokens.text.placeholder,
            fontSize: 12,
          }}
        >
          ⠿
        </span>
        <button
          type="button"
          aria-label={expanded ? 'Collapse card' : 'Expand card'}
          onClick={() => setExpanded((prev) => !prev)}
          style={{
            flex: 'none',
            width: 24,
            height: 26,
            border: 'none',
            cursor: 'pointer',
            borderRadius: tokens.radius.chip,
            fontSize: 12,
            color: tokens.text.label,
            background: 'transparent',
          }}
        >
          {expanded ? '⌄' : '›'}
        </button>
        <input
          type="text"
          aria-label="Task title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => {
            if (title !== task.title) onTitleCommit(title)
          }}
          style={{
            flex: 1,
            minWidth: 0,
            border: 'none',
            outline: 'none',
            padding: '6px 4px',
            borderRadius: tokens.radius.chip,
            fontFamily: tokens.font.body,
            fontSize: 13.5,
            color: tokens.text.body,
            background: 'transparent',
          }}
        />
      </div>

      {!expanded && (
        <div style={{ ...rowStyle, gap: 8, paddingLeft: 32 }}>
          {showPerson && person && (
            <span style={{ fontSize: 11.5, color: tokens.accent.indigo }}>{firstName(person.name)}</span>
          )}
          {/* Same D-M6-4 gate as the expanded "On the calendar" line below: tokens.accent.teal
              means "this is on the calendar" throughout this codebase (calendar task pills use
              the same token), so an unassigned dated card — which produces no event, per
              collect() in src/domain/events.ts keying off scopeIds — must not borrow it here
              even though the date itself is still real due-date information worth showing. */}
          {hasDate && (
            <span style={{ fontSize: 11.5, color: task.personId !== '' ? tokens.accent.teal : tokens.text.muted }}>
              {shortDate(task.date)}
            </span>
          )}
        </div>
      )}

      {expanded && (
        <>
          {showPerson && person && (
            <span
              style={{
                alignSelf: 'flex-start',
                fontSize: 11.5,
                color: tokens.accent.indigo,
                padding: '3px 10px',
                borderRadius: tokens.radius.chip,
                background: tokens.surface.inset,
                boxShadow: tokens.shadow('inset', 'chip'),
                fontFamily: tokens.font.body,
              }}
            >
              {firstName(person.name)}
            </span>
          )}
          {showPerson && !person && (
            <select
              aria-label="Assign a person"
              value=""
              onChange={(e) => {
                if (e.target.value !== '') onAssign(e.target.value)
              }}
              style={{ ...insetFieldStyle, padding: '8px 10px', fontSize: 12, color: tokens.text.muted }}
            >
              <option value="">Assign a person</option>
              {/* Archived people are excluded: scopeIds drops them, so assigning one would make
                  the card vanish from every scope with no message (D-M6-4). The full `people`
                  array still backs the chip's name lookup above — only the options are filtered. */}
              {people.filter((p) => !p.archived).map((p) => (
                <option key={p.$id} value={p.$id}>
                  {firstName(p.name)}
                </option>
              ))}
            </select>
          )}

          <textarea
            aria-label="Task description"
            placeholder="Add a description…"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            onBlur={() => {
              if (desc !== task.desc) onDescCommit(desc)
            }}
            rows={2}
            style={{
              ...insetFieldStyle,
              width: '100%',
              resize: 'vertical',
              boxSizing: 'border-box',
              padding: '9px 11px',
              fontSize: 12.5,
              lineHeight: 1.5,
              color: tokens.text.secondary,
            }}
          />

          <div style={rowStyle}>
            <input
              type="date"
              aria-label="Due date"
              value={task.date}
              onChange={(e) => onDateChange(e.target.value)}
              style={{ ...insetFieldStyle, flex: 1, minWidth: 0, padding: '8px 10px', fontSize: 12, color: tokens.text.muted }}
            />
            {hasDate && (
              <NeuButton
                type="button"
                aria-label="Clear date"
                onClick={onClearDate}
                style={{ ...iconButtonSize, flex: 'none', fontSize: 11.5, color: tokens.text.label }}
              >
                ✕
              </NeuButton>
            )}
          </div>

          {/* Gated on assignment, not on the date alone: collect() keys calendar events off
              scopeIds, which never yields '', so an unassigned dated task produces no event and
              nothing in the .ics (D-M6-4 — legal, but the card must not claim otherwise). Say what
              is missing rather than going silent. */}
          {hasDate && task.personId !== '' && (
            <span style={{ fontSize: 11.5, color: tokens.accent.teal }}>On the calendar · {shortDate(task.date)}</span>
          )}
          {hasDate && task.personId === '' && (
            <span style={{ fontSize: 11.5, color: tokens.text.muted }}>
              Assign a person to show this on the calendar
            </span>
          )}

          <div style={{ ...rowStyle, gap: 6, marginTop: 2 }}>
            {canMoveLeft && (
              <NeuButton
                type="button"
                aria-label="Move left"
                onClick={onMoveLeft}
                style={{ ...iconButtonSize, fontSize: 14 }}
              >
                ‹
              </NeuButton>
            )}
            {canMoveRight && (
              <NeuButton
                type="button"
                aria-label="Move right"
                onClick={onMoveRight}
                style={{ ...iconButtonSize, fontSize: 14 }}
              >
                ›
              </NeuButton>
            )}
            <NeuButton
              type="button"
              aria-label="Delete task"
              onClick={onDelete}
              style={{ ...iconButtonSize, marginLeft: 'auto', fontSize: 12, color: tokens.text.label }}
            >
              🗑
            </NeuButton>
          </div>
        </>
      )}
    </NeuSurface>
  )
}
