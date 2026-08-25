// Client Component: owns the input text, the in-flight/error state, and the recorder's timer +
// interval, so per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as LocalTimeChip.tsx:1-4 and NewListPanel.tsx:1-5.
'use client'

import { useEffect, useRef, useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { formatDuration } from '@/src/domain/capture'

// M9 T5 (§10.1/§10.2, D-M9-5): the quick-capture input + voice-recorder placeholder. This is the
// capture *control* only — it does not know about people, scope, matching, note shapes, the
// inbox, or the server (see the T5 brief's Decisions 1-3). It hands the raw text the user typed
// and the raw elapsed seconds of a recording up to the caller (T7's CaptureView), which owns
// matchPerson, note construction, and createCaptureNote.

export interface CaptureBarProps {
  // Report a text capture (already trimmed). Resolves void on success — the bar clears its input.
  // Resolves { error } on failure — the bar KEEPS the typed text and shows the error, so a failed
  // write never silently discards what the user wrote.
  onCaptureText: (text: string) => Promise<{ error: string } | void>

  // Report a stopped voice recording of `durationSec` whole seconds. Resolves void on success;
  // { error } shows an error line (a failed voice write has nothing to preserve).
  onCaptureVoice: (durationSec: number) => Promise<{ error: string } | void>

  // The wall clock, injectable for tests, default Date.now. Drives BOTH the live timer display and
  // the persisted durationSec — ONE source (Decision 5). Mirrors LocalTimeChip's injectable `now`.
  now?: () => number
}

export function CaptureBar({ onCaptureText, onCaptureVoice, now = Date.now }: CaptureBarProps) {
  const [text, setText] = useState('')
  const [textPending, setTextPending] = useState(false)
  const [error, setError] = useState('')

  const [recording, setRecording] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const startedAtRef = useRef(0)

  // The tick is a repaint trigger only (Decision 5) — the source of truth for both the live
  // display and the persisted durationSec is the wall-clock delta computed at read time, not a
  // per-tick counter (the prototype's `recSec + 1` undercounts whenever a backgrounded tab throttles
  // intervals). Keyed on [recording] alone: no interval exists until the user records, and the
  // cleanup below fires on unmount while recording too (Decision 6 — proven by CaptureBar.test.tsx's
  // T-j via vi.getTimerCount()).
  useEffect(() => {
    if (!recording) return
    const id = setInterval(() => {
      setElapsedSec(Math.floor((now() - startedAtRef.current) / 1000))
    }, 1000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on `recording` only, per brief.
  }, [recording])

  async function submitText() {
    const trimmed = text.trim()
    if (trimmed === '') return
    setTextPending(true)
    const result = await onCaptureText(trimmed)
    setTextPending(false)
    if (result && 'error' in result) {
      setError(result.error)
      return
    }
    setText('')
    setError('')
  }

  function startRecording() {
    startedAtRef.current = now()
    setElapsedSec(0)
    setRecording(true)
    setError('')
  }

  async function stopRecording() {
    // The same wall-clock delta the display uses (Decision 5) — computed once, before the
    // recording UI clears, and reused as the persisted durationSec.
    const durationSec = Math.floor((now() - startedAtRef.current) / 1000)
    setRecording(false)
    setElapsedSec(0)
    const result = await onCaptureVoice(durationSec)
    if (result && 'error' in result) {
      setError(result.error)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'stretch', flexWrap: 'wrap' }}>
        <input
          type="text"
          aria-label="Quick capture"
          placeholder="e.g. “Eva got a new job, hates cilantro”"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && text.trim() !== '' && !textPending) submitText()
          }}
          style={{
            flex: 1,
            minWidth: 220,
            boxSizing: 'border-box',
            border: 'none',
            padding: '15px 20px',
            borderRadius: tokens.radius.input,
            fontFamily: tokens.font.body,
            fontSize: 14,
            color: tokens.text.body,
            background: tokens.surface.inset,
            boxShadow: tokens.shadow('inset', 'input'),
          }}
        />
        <NeuButton
          type="button"
          variant="cta"
          disabled={text.trim() === '' || textPending}
          onClick={submitText}
        >
          Capture
        </NeuButton>
        <button
          type="button"
          aria-label={recording ? 'Stop recording' : 'Voice note'}
          onClick={recording ? stopRecording : startRecording}
          style={{
            border: 'none',
            cursor: 'pointer',
            width: 54,
            borderRadius: tokens.radius.button,
            fontSize: 16,
            fontFamily: tokens.font.body,
            background: recording ? tokens.surface.inset : tokens.surface.base,
            boxShadow: recording ? tokens.shadow('inset', 'chip') : tokens.shadow('raised', 'button'),
            color: recording ? tokens.accent.coral : tokens.accent.indigoBright,
          }}
        >
          {recording ? '⏹' : '🎙'}
        </button>
      </div>
      {recording && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 12.5,
            color: tokens.accent.coral,
            fontFamily: tokens.font.body,
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: tokens.accent.coral,
              flex: 'none',
            }}
          />
          {`Recording ${formatDuration(elapsedSec)} — tap ⏹ to stop; the note lands in the inbox below.`}
        </div>
      )}
      {error !== '' && (
        <span role="alert" style={{ fontSize: 12, color: tokens.accent.coral, fontFamily: tokens.font.body }}>
          {error}
        </span>
      )}
    </div>
  )
}
