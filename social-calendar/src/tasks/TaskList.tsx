// Client Component: owns the in-flight list-name text, so per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as TaskCard.tsx.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { TaskCard } from '@/src/tasks/TaskCard'
import type { TaskDoc, TaskListDoc, PersonDoc } from '@/src/data/schema'

// M6 T5: one kanban column (§8.1). Purely presentational — it owns only its own in-flight list
// name; every persistent effect (rename, delete, add task, drop, and every per-card action)
// leaves through an injected callback. Composes TaskCard (T4) verbatim, passing every one of its
// props through. No server actions, no useScopeStore, no router, no data fetching — that is
// TasksBoard's (T6) job.

export function TaskList({
  list,
  tasks,
  people,
  showPerson,
  hasLeft,
  hasRight,
  removable,
  dropActive,
  dragTaskId,
  onRenameCommit,
  onDelete,
  onAddTask,
  onDragOver,
  onDrop,
  onTaskTitleCommit,
  onTaskDescCommit,
  onTaskDateChange,
  onTaskClearDate,
  onTaskAssign,
  onTaskMoveLeft,
  onTaskMoveRight,
  onTaskDelete,
  onTaskDragStart,
  onTaskDragEnd,
}: {
  list: TaskListDoc
  tasks: TaskDoc[]
  people: PersonDoc[]
  showPerson: boolean
  hasLeft: boolean
  hasRight: boolean
  removable: boolean
  dropActive: boolean
  /** The $id of the card currently being dragged, board-wide — §8.2's card half of the drag
   *  affordance (the column half is `dropActive`). `null` when nothing is being dragged. */
  dragTaskId: string | null
  onRenameCommit: (name: string) => void
  onDelete: () => void
  onAddTask: () => void
  onDragOver: () => void
  onDrop: () => void
  onTaskTitleCommit: (taskId: string, title: string) => void
  onTaskDescCommit: (taskId: string, desc: string) => void
  onTaskDateChange: (taskId: string, date: string) => void
  onTaskClearDate: (taskId: string) => void
  onTaskAssign: (taskId: string, personId: string) => void
  onTaskMoveLeft: (taskId: string) => void
  onTaskMoveRight: (taskId: string) => void
  onTaskDelete: (taskId: string) => void
  onTaskDragStart: (taskId: string) => void
  onTaskDragEnd: () => void
}) {
  const [name, setName] = useState(list.name)

  // KEEP — not a general prop→state copy, and not removable. The seeding above runs once per
  // mount under a $id-stable key, so without this a rejected onRenameList rolls `lists` back in
  // TasksBoard while the header keeps showing the rejected name — and since it still differs from
  // the prop, every later blur re-fires the same failing write. `list.name` only ever moves on an
  // optimistic apply or its rollback, never mid-typing, so this cannot stamp on a keystroke.
  // Written as React's "adjusting state when a prop changes" render-time pattern rather than an
  // effect (react.dev/learn/you-might-not-need-an-effect) — an effect here is a lint error and
  // costs an extra paint showing the stale name.
  const [syncedName, setSyncedName] = useState(list.name)
  if (syncedName !== list.name) {
    setSyncedName(list.name)
    setName(list.name)
  }

  // `order` is append-only and never rewritten in place, so ties are not expected — but nothing
  // forbids one (an older row, a second tab), and the $id tie-break keeps render order
  // deterministic rather than leaving it to sort stability.
  const cards = tasks
    .filter((t) => t.listId === list.$id)
    .sort((a, b) => a.order - b.order || a.$id.localeCompare(b.$id))

  return (
    <div
      data-list-id={list.$id}
      data-drop-active={dropActive ? 'true' : 'false'}
      onDragOver={(e) => {
        e.preventDefault()
        onDragOver()
      }}
      onDrop={(e) => {
        e.preventDefault()
        onDrop()
      }}
      style={{
        width: 270,
        flex: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: 16,
        borderRadius: tokens.radius.cardLg,
        background: tokens.surface.inset,
        boxShadow: tokens.shadow('inset', 'input'),
        outline: dropActive ? `2px solid ${tokens.accent.indigo}` : 'none',
        outlineOffset: -2,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          type="text"
          aria-label="List name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            // A cleared header must never persist a nameless column — restore what it was called
            // and commit nothing, the same stance addList takes on an empty new-list name.
            const trimmed = name.trim()
            if (trimmed === '') {
              setName(list.name)
              return
            }
            if (trimmed !== list.name) onRenameCommit(trimmed)
          }}
          style={{
            flex: 1,
            minWidth: 0,
            border: 'none',
            outline: 'none',
            padding: '8px 10px',
            borderRadius: tokens.radius.chip,
            fontFamily: tokens.font.head,
            fontSize: 13.5,
            fontWeight: 600,
            color: tokens.text.title,
            background: 'transparent',
          }}
        />
        <span style={{ fontSize: 11.5, color: tokens.text.placeholder, flex: 'none' }}>{cards.length}</span>
        {removable && (
          <NeuButton
            type="button"
            aria-label="Delete list"
            title="Delete list"
            onClick={onDelete}
            style={{ flex: 'none', width: 26, height: 26, padding: 0, fontSize: 12, color: tokens.text.label }}
          >
            ✕
          </NeuButton>
        )}
      </div>

      {cards.map((task) => (
        <TaskCard
          key={task.$id}
          task={task}
          people={people}
          showPerson={showPerson}
          canMoveLeft={hasLeft}
          canMoveRight={hasRight}
          dragging={dragTaskId === task.$id}
          onTitleCommit={(title) => onTaskTitleCommit(task.$id, title)}
          onDescCommit={(desc) => onTaskDescCommit(task.$id, desc)}
          onDateChange={(date) => onTaskDateChange(task.$id, date)}
          onClearDate={() => onTaskClearDate(task.$id)}
          onAssign={(personId) => onTaskAssign(task.$id, personId)}
          onMoveLeft={() => onTaskMoveLeft(task.$id)}
          onMoveRight={() => onTaskMoveRight(task.$id)}
          onDelete={() => onTaskDelete(task.$id)}
          onDragStart={() => onTaskDragStart(task.$id)}
          onDragEnd={onTaskDragEnd}
        />
      ))}

      <NeuButton type="button" onClick={onAddTask} style={{ color: tokens.accent.indigoBright }}>
        + Add task
      </NeuButton>
    </div>
  )
}
