'use client'
import { useState } from 'react'
import { Modal } from '@/src/ui/Modal'
import { Chip } from '@/src/ui/Chip'
import { NeuButton } from '@/src/ui/NeuButton'
import { tokens } from '@/src/design/tokens'
import { firstName } from '@/src/domain/scope'
import { INTERACTION_TYPES } from '@/src/data/schema'
import type { InteractionDoc, InteractionType, PersonDoc } from '@/src/data/schema'

/**
 * The single write-surface for logging one interaction. Prop-driven, action-free and
 * router-free: it never reads logModalStore and never calls saveLog. T7 mounts it, feeds
 * `open`/`defaultPersonId` from the store and injects an `onSave` saveLog wrapper.
 *
 * `onSave` mirrors the saveLog action's contract — it resolves `{ entry }` on success or
 * `{ error }` on failure and never throws (Rule #8, client side). Success closes the modal;
 * an error keeps it open, re-enables Save, and surfaces the message in a role="alert".
 */
export function LogModal({ open, onClose, people, defaultPersonId, onSave }: {
  open: boolean
  onClose: () => void
  people: PersonDoc[]
  defaultPersonId?: string
  onSave: (personId: string, type: InteractionType, note: string)
    => Promise<{ entry: InteractionDoc } | { error: string }>
}) {
  // DERIVED, never seeded — the NewPersonModal fix, applied here. `people` is loaded
  // asynchronously by LogModalHost, so the modal can open before any person exists (the `L`
  // shortcut on a cold page). Storing `people[0]?.$id` at that instant froze the selection at
  // `undefined` with nothing to re-seed it, so Save stayed disabled for as long as the modal
  // stayed open, however many people arrived afterwards. `chosen` holds only what the user
  // actually clicked, so it still wins over the default; `undefined` means "no pick yet", and
  // the default is recomputed from the CURRENT props on every render.
  const [chosen, setChosen] = useState<string | undefined>(undefined)
  const [type, setType] = useState<InteractionType>('In person')
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Reset on OPEN (not on close): unlike NewPersonModal's stable default, `defaultPersonId`
  // changes per open, so the fresh scoped person only lands when the modal actually opens.
  // Done during render via React's "adjust state when a prop changes" pattern instead of an
  // effect — the repo lints `react-hooks/set-state-in-effect` as an error, and this keeps the
  // reset synchronous with the same [open, defaultPersonId] keying. The open-session key flips
  // on every close→open transition (via the `null` while closed) so a reopen with the SAME
  // person still resets; it stays constant while the modal is open, so in-progress typing and
  // chip picks are never clobbered.
  const openKey = open ? `open:${defaultPersonId ?? ''}` : null
  const [prevOpenKey, setPrevOpenKey] = useState<string | null>(null)
  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey)
    if (open) {
      setChosen(undefined)
      setType('In person')
      setNote('')
      setError(null)
      setPending(false)
    }
  }

  function handleClose() {
    onClose()
  }

  const selectedPersonId = chosen ?? defaultPersonId ?? people[0]?.$id

  const canSave = note.trim() !== '' && selectedPersonId != null && !pending

  async function handleSave() {
    const trimmed = note.trim()
    if (trimmed === '' || !selectedPersonId) return // belt-and-suspenders: Save is already disabled
    setPending(true)
    setError(null)
    const res = await onSave(selectedPersonId, type, trimmed)
    if ('error' in res) {
      setError(res.error)
      setPending(false)
      return
    }
    handleClose()
  }

  const microHeading = {
    margin: 0, fontFamily: tokens.font.head, fontSize: 12.5, fontWeight: 600, color: tokens.text.title,
  } as const
  const noteInput = {
    border: 'none', padding: '13px 16px', borderRadius: 13, fontFamily: tokens.font.body,
    fontSize: 14, color: tokens.text.body, background: tokens.surface.inset,
    boxShadow: tokens.shadow('inset', 'input'), width: '100%', boxSizing: 'border-box', resize: 'vertical',
  } as const

  return (
    <Modal open={open} onClose={handleClose} title="Log an interaction">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <p style={{ margin: 0, fontSize: 12.5, color: tokens.text.muted }}>
          Feeds their timeline and resets the cadence clock.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={microHeading}>Who</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {people.map((p) => (
              <Chip key={p.$id} active={p.$id === selectedPersonId} onClick={() => setChosen(p.$id)}>
                {firstName(p.name)}
              </Chip>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={microHeading}>How</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {INTERACTION_TYPES.map((t) => (
              <Chip key={t} active={t === type} onClick={() => setType(t)}>{t}</Chip>
            ))}
          </div>
        </div>

        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What happened? One line is plenty…"
          aria-label="Note"
          rows={3}
          style={noteInput}
        />

        {error && (
          <p role="alert" style={{ fontSize: 12.5, color: tokens.accent.coral, margin: 0 }}>{error}</p>
        )}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <NeuButton variant="cta" type="button" disabled={!canSave} onClick={handleSave}>Save to timeline</NeuButton>
          <NeuButton variant="ghost" type="button" onClick={handleClose}>Cancel</NeuButton>
        </div>
      </div>
    </Modal>
  )
}
