// Client Component: owns the seeded-once thread list, the in-flight new-thread text, and the
// error line, plus the row click / add handlers — per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as NewListPanel.tsx.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { EmptyState } from '@/src/ui/EmptyState'
import { openThreads, nextOrder } from '@/src/domain/tasks'
import { createTask } from '@/app/(app)/actions'
import { queuedUpdateTask } from '@/src/data/queuedActions'
import type { TaskDoc } from '@/src/data/schema'

// M6 T8 (§21 D12): an open thread is a dateless task, surfaced per-person on the profile's
// Threads & gifts tab. §18.2 recorded the prototype bug this fixes — one shared thread list on
// every profile — so ThreadsCard calls openThreads(tasks, personId) itself rather than trusting
// ProfileView to have filtered already; that per-person filter IS the proof the bug is gone.

export function ThreadsCard({ personId, tasks }: { personId: string; tasks: TaskDoc[] }) {
  // Seeded ONCE from openThreads(tasks, personId) — no prop→state resync. That is correct here:
  // the page keys ProfileView by loaded.person.$id (page.tsx's F1 comment), so a person→person
  // navigation remounts this component with the new person's threads. Accepted consequence: the
  // profile's logNonce refetch (an interaction log) re-runs the loader without remounting, so a
  // task changed in another tab would not appear here until reload — logging an interaction
  // never touches tasks, so this is invisible in practice.
  const [threads, setThreads] = useState<TaskDoc[]>(() => openThreads(tasks, personId))
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  const sorted = [...threads].sort((a, b) => a.order - b.order || a.$id.localeCompare(b.$id))

  async function submit() {
    const title = text.trim()
    if (title === '') return
    const tempId = `tmp-${Date.now()}-${Math.random()}`
    const optimistic: TaskDoc = {
      $id: tempId,
      personId,
      listId: '',
      title,
      desc: '',
      date: '',
      looseEnd: true,
      done: false,
      order: nextOrder(threads, ''),
      updatedAt: '',
    }
    setThreads((prev) => [...prev, optimistic])
    setText('')
    try {
      const res = await createTask({
        personId, listId: '', title, desc: '', date: '', looseEnd: true, done: false,
        order: optimistic.order,
      })
      if ('error' in res) {
        setThreads((prev) => prev.filter((t) => t.$id !== tempId))
        setError(res.error)
        return
      }
      setError(null)
      setThreads((prev) => prev.map((t) => (t.$id === tempId ? res.task : t)))
    } catch {
      // The actions never throw by contract (Rule #8) — this is the offline/transport
      // belt-and-braces for a genuinely rejected promise (open Minor 8 on this branch).
      setThreads((prev) => prev.filter((t) => t.$id !== tempId))
      setError('Could not save this task. Please try again.')
    }
  }

  async function toggle(thread: TaskDoc) {
    const next = !thread.done
    const snapshot = threads
    setThreads((prev) => prev.map((t) => (t.$id === thread.$id ? { ...t, done: next } : t)))
    // Offline, this write is held on the device and replayed on reconnect (design spec D-Q-7):
    // the row stays toggled, the shell banner says the change is on this device only, and
    // NOTHING here claims it is saved. A resolved `{ error }` still reverts — the server refused
    // it. No try/catch: `queuedUpdateTask` never rejects, so a catch here would be a dead branch.
    const res = await queuedUpdateTask(thread.$id, { done: next })
    if ('error' in res) {
      setThreads(snapshot)
      setError(res.error)
      return
    }
    setError(null)
  }

  return (
    <div
      style={{
        background: tokens.surface.base,
        borderRadius: tokens.radius.card,
        boxShadow: tokens.shadow('raised', 'cardL'),
        padding: '24px 26px',
      }}
    >
      <h3
        style={{
          margin: '0 0 16px',
          fontFamily: tokens.font.head,
          fontSize: 14.5,
          fontWeight: 600,
          color: tokens.text.title,
        }}
      >
        Open threads
      </h3>

      {sorted.length === 0 ? (
        <EmptyState>No open threads yet — add one when you promise something.</EmptyState>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
          {sorted.map((thread) => (
            <button
              key={thread.$id}
              type="button"
              aria-pressed={thread.done}
              onClick={() => void toggle(thread)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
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

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <input
          type="text"
          aria-label="New thread"
          placeholder="New thread — e.g. send Lena the book link"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && text.trim() !== '') void submit()
          }}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            border: 'none',
            padding: '11px 13px',
            borderRadius: tokens.radius.chip,
            fontFamily: tokens.font.body,
            fontSize: 13,
            color: tokens.text.body,
            background: tokens.surface.base,
            boxShadow: tokens.shadow('inset', 'chip'),
          }}
        />
        {error !== null && (
          <span role="alert" style={{ color: tokens.accent.coral, fontSize: 12 }}>
            {error}
          </span>
        )}
        <NeuButton
          type="button"
          variant="cta"
          disabled={text.trim() === ''}
          onClick={() => void submit()}
          style={{ width: '100%' }}
        >
          + Add
        </NeuButton>
      </div>
    </div>
  )
}
