// M14 T7 (§15.3, D-M14-15, D-M14-16, D-M14-19): archive-first, hard-delete-second. Archive is
// reversible in BOTH directions (one action, `onArchive(personId, archived)`); hard delete is a
// separate, confirmed, irreversible cascade behind D-M14-19's two-step in-place confirm — the
// button swaps to `{action} — this cannot be undone` + `Confirm`/`Cancel`, matching
// SectionCard.tsx's existing confirm shape (§16: every mutating action responds in place). NO
// `window.confirm` — the codebase has zero calls to it (SectionCard.tsx:83's own comment says
// why: unstyled, untestable in jsdom without stubbing a global).
//
// The hard-delete confirm names the person AND the counts being destroyed (§15.3's whole
// contract is that the user knows the cascade is a cascade) — computed from `sections`/
// `interactions`/`events` props filtered on the selected person's id. These three arrays were NOT
// part of `getSettingsData`'s original `{ settings, people, circles }` shape; wave 45 rules that
// `getSettingsData` GAINS them in its existing `Promise.all` (D-M14-5) rather than sourcing a
// second load from `getCalendarData`/`getInsightsData`, which would re-fetch `people`/`circles`
// twice. This component's prop seam is unchanged either way.
//
// Client Component: owns the picker selection + confirm state + pending/error, so per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client'.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import type { PersonDoc, SectionDoc, InteractionDoc, EventDoc } from '@/src/data/schema'

export interface DeletePersonPanelProps {
  people: PersonDoc[]
  sections: SectionDoc[]
  interactions: InteractionDoc[]
  events: EventDoc[]
  onArchive: (personId: string, archived: boolean) => Promise<{ person: PersonDoc } | { error: string }>
  onHardDelete: (personId: string) => Promise<{ ok: true } | { error: string }>
  onPersonArchived: (person: PersonDoc) => void
  onPersonDeleted: (personId: string) => void
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

export function DeletePersonPanel({
  people, sections, interactions, events, onArchive, onHardDelete, onPersonArchived, onPersonDeleted,
}: DeletePersonPanelProps): React.JSX.Element {
  const [personId, setPersonId] = useState(people[0]?.$id ?? '')
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  const selected = people.find((p) => p.$id === personId) ?? null

  async function handleArchive() {
    if (selected === null || pending) return
    setPending(true)
    setError('')
    try {
      const res = await onArchive(selected.$id, !selected.archived)
      if ('error' in res) setError(res.error)
      else onPersonArchived(res.person)
    } catch {
      setError('Could not update this person. Please try again.')
    } finally {
      setPending(false)
    }
  }

  async function handleConfirmDelete() {
    if (selected === null || pending) return
    setPending(true)
    setError('')
    try {
      const res = await onHardDelete(selected.$id)
      if ('error' in res) setError(res.error)
      else {
        setConfirming(false)
        onPersonDeleted(selected.$id)
      }
    } catch {
      setError('Could not delete this person. Please try again.')
    } finally {
      setPending(false)
    }
  }

  const sectionCount = selected === null ? 0 : sections.filter((s) => s.personId === selected.$id).length
  const interactionCount = selected === null ? 0 : interactions.filter((i) => i.personId === selected.$id).length
  const eventCount = selected === null ? 0 : events.filter((e) => e.personId === selected.$id).length

  return (
    <div>
      <p style={{ fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.muted, margin: '0 0 14px' }}>
        Deleting removes the profile, their calendar events, and their meeting history together — nothing
        orphaned. Archive keeps their history without the clutter, and it is fully reversible.
      </p>

      <label style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
        <span style={{ fontSize: 11.5, letterSpacing: '.06em', textTransform: 'uppercase', color: tokens.text.label }}>Person</span>
        <select
          aria-label="Person"
          value={personId}
          onChange={(e) => {
            setPersonId(e.target.value)
            setConfirming(false)
            setError('')
          }}
          style={{
            border: 'none', padding: '9px 12px', borderRadius: tokens.radius.input,
            fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.body,
            background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'input'),
          }}
        >
          {people.map((p) => (
            <option key={p.$id} value={p.$id}>
              {p.name}{p.archived ? ' (archived)' : ''}
            </option>
          ))}
        </select>
      </label>

      {selected !== null && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <NeuButton type="button" variant="soft" disabled={pending} onClick={() => void handleArchive()}>
              {selected.archived ? 'Un-archive' : 'Archive'}
            </NeuButton>
          </div>

          {confirming ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ color: tokens.accent.coral, fontFamily: tokens.font.body, fontSize: 12.5 }}>
                {`Delete ${selected.name}, ${plural(sectionCount, 'section')}, ${plural(interactionCount, 'logged interaction')} and ${plural(eventCount, 'event')}? — this cannot be undone`}
              </span>
              <NeuButton type="button" disabled={pending} onClick={() => void handleConfirmDelete()} style={{ color: tokens.accent.coral }}>
                Confirm
              </NeuButton>
              <NeuButton type="button" variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
                Cancel
              </NeuButton>
            </div>
          ) : (
            <div>
              <NeuButton
                type="button"
                disabled={pending}
                onClick={() => setConfirming(true)}
                style={{ color: tokens.accent.coral }}
              >
                Delete
              </NeuButton>
            </div>
          )}
        </div>
      )}

      {error !== '' && (
        <div role="alert" style={{ marginTop: 12, fontSize: 12.5, color: tokens.accent.coral, fontFamily: tokens.font.body }}>
          {error}
        </div>
      )}
    </div>
  )
}
