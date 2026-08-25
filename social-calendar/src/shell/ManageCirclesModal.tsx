'use client'
import { useState } from 'react'
import { Modal } from '@/src/ui/Modal'
import { NeuButton } from '@/src/ui/NeuButton'
import { tokens } from '@/src/design/tokens'
import { addCircleAction, renameCircleAction, deleteCircleAction } from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import {
  renameCircle, canDeleteCircle, deleteCircle, validateNewCircleName, autoNameBlank,
} from '@/src/domain/circles'
import type { CircleDoc, PersonDoc } from '@/src/data/schema'

function countLabel(n: number): string {
  return `· ${n} ${n === 1 ? 'person' : 'people'}`
}

export function ManageCirclesModal({ open, onClose, circles, people, onChanged }:
  {
    open: boolean
    onClose: () => void
    circles: CircleDoc[]
    people: PersonDoc[]
    onChanged?: () => void
  }) {
  const [working, setWorking] = useState(circles)
  const [addName, setAddName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function handleAdd() {
    const trimmed = addName.trim()
    if (!validateNewCircleName(trimmed, working).valid) return // belt-and-suspenders: Add is already disabled

    setPending(true)
    setError(null)
    const res = await addCircleAction(trimmed)
    if ('error' in res) {
      setError(res.error)
      setPending(false)
      return
    }
    setWorking((w) => [...w, { $id: res.id, name: trimmed, order: res.order }])
    setAddName('')
    setPending(false)
    onChanged?.()
  }

  async function handleDelete(id: string) {
    setPending(true)
    setError(null)
    const res = await deleteCircleAction(id)
    if ('error' in res) {
      setError(res.error)
      setPending(false)
      return
    }
    setWorking(deleteCircle(working, people, id).circles)
    useScopeStore.getState().onCircleDeleted(id)
    setPending(false)
    onChanged?.()
  }

  async function handleDone() {
    setPending(true)
    setError(null)
    // autoNameBlank names by 1-based array position, so it must run against the
    // order-ascending (visually displayed) array, not `working`'s raw insertion order.
    const named = autoNameBlank(sorted)
    setWorking(named)
    // A "real" rename is a name that differs from the original `circles` prop (D-i) — this
    // includes a blank auto-named to "Circle N", but leaves untouched circles unpersisted.
    const toPersist = named.filter((c) => circles.find((o) => o.$id === c.$id)?.name !== c.name)
    for (const c of toPersist) {
      const res = await renameCircleAction(c.$id, c.name)
      if ('error' in res) {
        setError(res.error)
        setPending(false)
        return
      }
      useScopeStore.getState().onCircleRenamed(c.$id, c.name)
    }
    // Modal is conditionally unmounted by ScopeBar right after onClose(), so no
    // setPending(false) here — a post-unmount setState would warn (Fix 1).
    onChanged?.()
    onClose()
  }

  const input = {
    border: 'none', padding: '13px 16px', borderRadius: 13, fontFamily: tokens.font.body,
    fontSize: 14, color: tokens.text.body, background: tokens.surface.inset,
    boxShadow: tokens.shadow('inset', 'input'), width: '100%', boxSizing: 'border-box',
  } as const

  const sorted = [...working].sort((a, b) => a.order - b.order)

  return (
    <Modal open={open} onClose={onClose} title="Manage circles">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {error && (
          <p role="alert" style={{ fontSize: 12.5, color: tokens.accent.coral, margin: 0 }}>{error}</p>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {sorted.map((c) => {
            const count = people.filter((p) => !p.archived && p.circleId === c.$id).length
            return (
              <div key={c.$id} data-testid={`circle-row-${c.$id}`}
                style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  aria-label={`Circle name: ${c.name}`}
                  value={c.name}
                  onChange={(e) => setWorking((w) => renameCircle(w, c.$id, e.target.value))}
                  style={{ ...input, flex: 1 }}
                />
                <span style={{ fontSize: 12, color: tokens.text.label, whiteSpace: 'nowrap' }}>
                  {countLabel(count)}
                </span>
                {canDeleteCircle(working) && (
                  <NeuButton type="button" variant="ghost" aria-label={`Delete ${c.name}`} disabled={pending}
                    onClick={() => handleDelete(c.$id)}>✕</NeuButton>
                )}
              </div>
            )
          })}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input
            value={addName}
            onChange={(e) => setAddName(e.target.value)}
            placeholder="New circle name"
            style={{ ...input, flex: 1 }}
          />
          <NeuButton type="button" variant="soft" disabled={pending || !validateNewCircleName(addName, working).valid}
            onClick={handleAdd}>Add</NeuButton>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <NeuButton type="button" variant="cta" disabled={pending} onClick={handleDone}>Done</NeuButton>
        </div>
      </div>
    </Modal>
  )
}
