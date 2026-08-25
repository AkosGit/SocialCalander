// Client Component: owns the in-flight new-list name and the validation error, so per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as TaskCard.tsx.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { addList } from '@/src/domain/tasks'
import type { TaskListDoc } from '@/src/data/schema'

// M6 T5: the trailing "New list" panel (§8.1). Purely presentational — it does not persist
// anything and does not hold the board's list array; `onAdd` is the caller's cue to create the
// list. Validation is delegated entirely to addList(lists, name) (trim / empty / case-insensitive
// duplicate checks) so this component never invents its own wording.

export function NewListPanel({ lists, onAdd }: { lists: TaskListDoc[]; onAdd: (name: string) => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  function submit() {
    const result = addList(lists, name)
    if ('error' in result) {
      setError(result.error)
      return
    }
    onAdd(name.trim())
    setName('')
    setError('')
  }

  return (
    <div
      style={{
        width: 250,
        flex: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: 16,
        borderRadius: tokens.radius.cardLg,
        background: tokens.surface.inset,
        boxShadow: tokens.shadow('inset', 'input'),
      }}
    >
      <span
        style={{
          fontSize: 11.5,
          letterSpacing: '.09em',
          textTransform: 'uppercase',
          color: tokens.text.label,
          fontFamily: tokens.font.body,
        }}
      >
        New list
      </span>
      <input
        type="text"
        aria-label="New list name"
        placeholder="e.g. Blocked, Waiting…"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && name.trim() !== '') submit()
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
      {error !== '' && (
        <span role="alert" style={{ fontSize: 12, color: tokens.accent.coral, fontFamily: tokens.font.body }}>
          {error}
        </span>
      )}
      <NeuButton
        type="button"
        variant="cta"
        disabled={name.trim() === ''}
        onClick={submit}
        style={{ width: '100%' }}
      >
        + Add list
      </NeuButton>
    </div>
  )
}
