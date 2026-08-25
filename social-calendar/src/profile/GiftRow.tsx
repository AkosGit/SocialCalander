// Client Component: owns the in-flight occasion-editor text and whether the editor is open — no
// other state. Every persistent effect (toggle sorted, set occasion, mark given, remove) leaves
// through an injected callback; this component performs no server action, reads no store, and
// generates no ids or dates. Per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as TaskCard.tsx.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import type { GiftDoc } from '@/src/data/schema'

// M7 T4 (§5.6, D-M7-2/3/4): one gift idea — the "sorted?" box, title, occasion chip/editor,
// "Mark as given" and remove ✕. D-M7-3 is the trap this file exists to avoid: a sorted idea dims
// its title to tokens.text.placeholder but never gets a strike-through — that belongs to
// ThreadsCard's *done* threads, which are finished, not to a gift idea, which is merely handled.

export function GiftRow({
  gift,
  onToggleSorted,
  onSetOccasion,
  onMarkGiven,
  onRemove,
}: {
  gift: GiftDoc
  onToggleSorted: () => void
  onSetOccasion: (occasion: string) => void
  onMarkGiven: () => void
  onRemove: () => void
}): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')

  function openEditor() {
    setText(gift.occasion)
    setEditing(true)
  }

  // Commit-on-blur-only-when-changed (D-M6-7), carried into M7 per the brief: committing '' when
  // the stored occasion was non-empty is the documented clearing path (T1's setOccasion) and must
  // fire, so the guard compares against gift.occasion rather than special-casing an empty string.
  function commitOccasion() {
    const trimmed = text.trim()
    if (trimmed !== gift.occasion) onSetOccasion(trimmed)
    setEditing(false)
  }

  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
      <button
        type="button"
        aria-label="Sorted?"
        aria-pressed={gift.sorted}
        title="Sorted?"
        onClick={onToggleSorted}
        style={{
          flex: 'none',
          width: 22,
          height: 22,
          marginTop: 1,
          border: 'none',
          cursor: 'pointer',
          borderRadius: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 12,
          fontFamily: tokens.font.body,
          color: gift.sorted ? tokens.accent.pink : undefined,
          background: gift.sorted ? tokens.surface.inset : tokens.surface.base,
          boxShadow: gift.sorted ? tokens.shadow('inset', 'track') : tokens.shadow('raised', 'chip'),
        }}
      >
        {gift.sorted ? '✓' : ''}
      </button>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0, flex: 1 }}>
        <span
          style={{
            fontSize: 13.5,
            lineHeight: 1.5,
            fontFamily: tokens.font.body,
            color: gift.sorted ? tokens.text.placeholder : tokens.text.secondary,
          }}
        >
          {gift.title}
        </span>

        {editing ? (
          <input
            type="text"
            aria-label="Occasion"
            placeholder="Occasion — e.g. Birthday · Mar 14"
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitOccasion()
            }}
            onBlur={commitOccasion}
            style={{
              border: 'none',
              padding: '11px 13px',
              borderRadius: tokens.radius.chip,
              fontFamily: tokens.font.body,
              fontSize: 11,
              color: tokens.text.body,
              background: tokens.surface.base,
              boxShadow: tokens.shadow('inset', 'chip'),
            }}
          />
        ) : gift.occasion !== '' ? (
          <button
            type="button"
            onClick={openEditor}
            style={{
              alignSelf: 'flex-start',
              fontSize: 11,
              color: tokens.accent.pinkText,
              padding: '3px 10px',
              borderRadius: 9,
              background: tokens.surface.inset,
              boxShadow: tokens.shadow('inset', 'chip'),
              border: 'none',
              cursor: 'pointer',
              fontFamily: tokens.font.body,
            }}
          >
            ✦ {gift.occasion}
          </button>
        ) : (
          <button
            type="button"
            onClick={openEditor}
            style={{
              alignSelf: 'flex-start',
              fontSize: 11,
              color: tokens.accent.indigo,
              background: 'transparent',
              padding: 0,
              border: 'none',
              cursor: 'pointer',
              fontFamily: tokens.font.body,
            }}
          >
            + Occasion
          </button>
        )}
      </div>

      <button
        type="button"
        aria-label="Mark as given"
        title="Mark as given"
        onClick={onMarkGiven}
        style={{
          flex: 'none',
          fontSize: 11,
          color: tokens.accent.teal,
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
        }}
      >
        Given
      </button>

      <button
        type="button"
        aria-label="Remove idea"
        title="Remove idea"
        onClick={onRemove}
        style={{
          flex: 'none',
          width: 26,
          height: 26,
          borderRadius: 8,
          fontSize: 11,
          color: tokens.text.placeholder,
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
        }}
      >
        ✕
      </button>
    </div>
  )
}
