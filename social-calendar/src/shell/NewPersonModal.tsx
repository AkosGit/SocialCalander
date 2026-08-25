'use client'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Modal } from '@/src/ui/Modal'
import { NeuButton } from '@/src/ui/NeuButton'
import { Chip } from '@/src/ui/Chip'
import { tokens } from '@/src/design/tokens'
import { createPersonAction } from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import type { CircleDoc } from '@/src/data/schema'

/** D10: resolved by name at open-time (circle `$id`s are per-user), falling back to the lowest-`order` circle. */
function defaultCircleId(circles: CircleDoc[]): string | undefined {
  const closeFriends = circles.find((c) => c.name === 'Close Friends')
  if (closeFriends) return closeFriends.$id
  const lowestOrder = [...circles].sort((a, b) => a.order - b.order)[0]
  return lowestOrder?.$id
}

export function NewPersonModal({ open, onClose, circles, onCreated }:
  { open: boolean; onClose: () => void; circles: CircleDoc[]; onCreated?: (id: string) => void }) {
  const router = useRouter()
  const [name, setName] = useState('')
  // M16.1 T5 review, Ruling 2 (out of M16.1's stated scope; see the commit message). This used to
  // be `useState(() => defaultCircleId(circles))` — seeded ONCE at mount — while the chip list
  // below renders LIVE from `circles`. A modal opened before ScopeBar's roster landed therefore
  // froze `circleId` at `undefined` and never recovered no matter what arrived afterwards, and
  // `handleSubmit`'s `!circleId` guard turned Create into a SILENT no-op behind an enabled button:
  // the user's primary action did nothing and said nothing. Deriving the default during render
  // instead means a later-arriving list selects one; `chosen` holds an explicit chip click, which
  // still wins. Paired with the `!circleId` term on Create's `disabled` below, so the window in
  // which the button is enabled and inert is closed from both ends.
  const [chosen, setChosen] = useState<string | undefined>(undefined)
  const circleId = chosen ?? defaultCircleId(circles)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function handleClose() {
    // Reset so a reopened modal starts clean (the component itself stays
    // mounted across open/close — only Modal unmounts its own subtree).
    setName('')
    setChosen(undefined)
    setPending(false)
    setError(null)
    onClose()
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (trimmed === '' || !circleId) return // belt-and-suspenders: Create is already disabled

    setPending(true)
    setError(null)
    const res = await createPersonAction(trimmed, circleId)
    if ('error' in res) {
      setError(res.error)
      setPending(false)
      return
    }
    useScopeStore.getState().showPerson(res.id, trimmed)
    router.push('/profile/' + res.id)
    onCreated?.(res.id)
    handleClose()
  }

  const input = {
    border: 'none', padding: '13px 16px', borderRadius: 13, fontFamily: tokens.font.body,
    fontSize: 14, color: tokens.text.body, background: tokens.surface.inset,
    boxShadow: tokens.shadow('inset', 'input'), width: '100%', boxSizing: 'border-box',
  } as const

  return (
    <Modal open={open} onClose={handleClose} title="New person">
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: tokens.text.label }}>
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full name"
            style={input}
          />
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {circles.map((c) => (
            <Chip key={c.$id} active={c.$id === circleId} onClick={() => setChosen(c.$id)}>{c.name}</Chip>
          ))}
        </div>
        {error && (
          <p role="alert" style={{ fontSize: 12.5, color: tokens.accent.coral, margin: 0 }}>{error}</p>
        )}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <NeuButton type="button" variant="ghost" onClick={handleClose}>Cancel</NeuButton>
          <NeuButton type="submit" variant="cta" disabled={pending || name.trim() === '' || !circleId}>Create</NeuButton>
        </div>
      </form>
    </Modal>
  )
}
