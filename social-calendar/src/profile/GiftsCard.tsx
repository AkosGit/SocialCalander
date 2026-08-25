// Client Component: owns the seeded-once gift-idea list, the Given history, the in-flight
// new-idea text, the error line, and the five optimistic-write handlers (add, toggle sorted, set
// occasion, remove, mark given) — per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as ThreadsCard.tsx.
'use client'

import { useRef, useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { EmptyState } from '@/src/ui/EmptyState'
import { GiftRow } from '@/src/profile/GiftRow'
import {
  personGifts, nextGiftOrder, toggleSorted, setOccasion, removeGift, givenEntry, givenHistory,
} from '@/src/domain/gifts'
import { isoLocalDate } from '@/src/domain/events'
import { createGift, updateGift, deleteGift, markGiftGiven } from '@/app/(app)/actions'
import type { GiftDoc, GiftHistoryDoc } from '@/src/data/schema'

// M7 T5 (§5.6, D-M7-4/5/6/7): the *Gift ideas* card — ideas list (composed of T4's GiftRow), the
// add input, and the Given history below it. D-M7-6 (carried from M6-T8's §18.2 stance): the
// props are already scoped to this person by the repo query, but the card re-filters ITSELF via
// personGifts/givenHistory rather than trusting the caller — that per-person filter is the proof
// the shared-list bug class stays fixed.

export function GiftsCard({
  personId, gifts, giftHistory, now,
}: {
  personId: string
  gifts: GiftDoc[]
  giftHistory: GiftHistoryDoc[]
  now?: Date
}): React.JSX.Element {
  // Seeded ONCE from the props, no prop→state resync — same rationale as ThreadsCard: the page
  // keys ProfileView by loaded.person.$id, so a person→person navigation remounts this component
  // with the new person's gifts. Accepted consequence: the profile's logNonce refetch (an
  // interaction log) re-runs the loader without remounting, so a gift changed in another tab
  // wouldn't appear here until reload — logging an interaction never touches gifts, so this is
  // invisible in practice.
  const [items, setItems] = useState<GiftDoc[]>(() => gifts)
  const [history, setHistory] = useState<GiftHistoryDoc[]>(() => giftHistory)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  // The in-flight guard (M6's Minor 7, fixed here from the first commit): a row whose create is
  // still in flight has a temp $id that means nothing to the server. Acting on it before the
  // create resolves would send an id the server has never seen, producing a "not found" error for
  // an action the user will simply repeat a moment later — so every row action below returns
  // early, doing nothing at all, while the row's $id is still pending.
  const pendingIds = useRef<Set<string>>(new Set())

  // Deterministic, collision-free-within-a-mount temp id source for an optimistic insert (a new
  // idea or a new Given row) — never Date.now()/Math.random(), matching TasksBoard's
  // tempIdRef/nextTempId convention (its "Temp ids" comment) rather than ThreadsCard's older
  // Date.now()-based one.
  const tempIdRef = useRef(0)
  function nextTempId(): string {
    const id = `tmp-${tempIdRef.current}`
    tempIdRef.current += 1
    return id
  }

  const ideas = personGifts(items, personId)
  const years = givenHistory(history, personId)

  async function submit() {
    const title = text.trim()
    if (title === '') return
    const tempId = nextTempId()
    const order = nextGiftOrder(ideas)
    const optimistic: GiftDoc = {
      $id: tempId, personId, title, occasion: '', sorted: false, order, updatedAt: '',
    }
    pendingIds.current.add(tempId)
    setItems((prev) => [...prev, optimistic])
    setText('')
    try {
      const res = await createGift({ personId, title, occasion: '', sorted: false, order })
      if ('error' in res) {
        pendingIds.current.delete(tempId)
        setItems((prev) => prev.filter((g) => g.$id !== tempId))
        setError(res.error)
        return
      }
      pendingIds.current.delete(tempId)
      setError(null)
      setItems((prev) => prev.map((g) => (g.$id === tempId ? res.gift : g)))
    } catch {
      // The actions never throw by contract (Rule #8) — this is the offline/transport
      // belt-and-braces for a genuinely rejected promise (D-M7-7).
      pendingIds.current.delete(tempId)
      setItems((prev) => prev.filter((g) => g.$id !== tempId))
      setError('Could not save this gift idea. Please try again.')
    }
  }

  // Every optimistic write below (and every rollback) uses the FUNCTIONAL updater form with an
  // id-scoped edit, NOT ThreadsCard's whole-array snapshot-then-restore. That's a deliberate
  // divergence, not an oversight: this card has four per-row actions PLUS the given-promotion,
  // any of which can be in flight at once for different rows (e.g. mark gift1 given, then mark
  // gift2 given before gift1's call resolves). A snapshot captured at gift1's call-time is stale
  // the moment gift2's optimistic write lands; restoring it on gift1's failure would silently
  // undo gift2's already-confirmed result. An id-scoped functional updater only ever touches its
  // own gift's row, so a late failure can't clobber a concurrent action's success.
  async function toggle(gift: GiftDoc) {
    if (pendingIds.current.has(gift.$id)) {
      setError('Still saving this idea — try again in a moment.')
      return
    }
    const written = !gift.sorted
    setItems((prev) => toggleSorted(prev, gift.$id))
    // A rollback must not undo a LATER edit that already superseded this one: revert only while
    // the row still holds exactly what this call wrote (m1 — the same hole `setOcc` has).
    const rollback = () => setItems((prev) => (
      prev.find((g) => g.$id === gift.$id)?.sorted === written
        ? toggleSorted(prev, gift.$id)
        : prev
    ))
    try {
      const res = await updateGift(gift.$id, { sorted: written })
      if ('error' in res) {
        rollback()
        setError(res.error)
        return
      }
      setError(null)
    } catch {
      rollback()
      setError('Could not update this gift idea. Please try again.')
    }
  }

  async function setOcc(gift: GiftDoc, occasion: string) {
    if (pendingIds.current.has(gift.$id)) {
      setError('Still saving this idea — try again in a moment.')
      return
    }
    const previous = gift.occasion
    const written = occasion.trim()
    setItems((prev) => setOccasion(prev, gift.$id, written))
    // A rollback must not undo a LATER edit that already superseded this one: revert only while
    // the row still holds exactly what this call wrote.
    const rollback = () => setItems((prev) => (
      prev.find((g) => g.$id === gift.$id)?.occasion === written
        ? setOccasion(prev, gift.$id, previous)
        : prev
    ))
    try {
      const res = await updateGift(gift.$id, { occasion: written })
      if ('error' in res) {
        rollback()
        setError(res.error)
        return
      }
      setError(null)
    } catch {
      rollback()
      setError('Could not update this gift idea. Please try again.')
    }
  }

  async function remove(gift: GiftDoc) {
    if (pendingIds.current.has(gift.$id)) {
      setError('Still saving this idea — try again in a moment.')
      return
    }
    setItems((prev) => removeGift(prev, gift.$id))
    try {
      const res = await deleteGift(gift.$id)
      if ('error' in res) {
        setItems((prev) => [...prev, gift])
        setError(res.error)
        return
      }
      setError(null)
    } catch {
      setItems((prev) => [...prev, gift])
      setError('Could not delete this gift idea. Please try again.')
    }
  }

  async function markGiven(gift: GiftDoc) {
    if (pendingIds.current.has(gift.$id)) {
      setError('Still saving this idea — try again in a moment.')
      return
    }
    const today = isoLocalDate(now ?? new Date())
    const tempId = nextTempId()
    const tempEntry: GiftHistoryDoc = { ...givenEntry(gift, today), $id: tempId, updatedAt: '' }
    setItems((prev) => removeGift(prev, gift.$id))
    setHistory((prev) => [...prev, tempEntry])
    try {
      const res = await markGiftGiven(gift, today)
      if ('error' in res) {
        setItems((prev) => [...prev, gift])
        if ('entry' in res) {
          // The history row was committed before the delete failed — keep it, swapped to the
          // real id, rather than discarding a row the DB really has (I1).
          setHistory((prev) => prev.map((h) => (h.$id === tempId ? res.entry : h)))
        } else {
          setHistory((prev) => prev.filter((h) => h.$id !== tempId))
        }
        setError(res.error)
        return
      }
      setError(null)
      setHistory((prev) => prev.map((h) => (h.$id === tempId ? res.entry : h)))
    } catch {
      setItems((prev) => [...prev, gift])
      setHistory((prev) => prev.filter((h) => h.$id !== tempId))
      setError('Could not record this gift. Please try again.')
    }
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
        Gift ideas
      </h3>

      {ideas.length === 0 ? (
        // Deliberate, recorded deviation from the prototype (Rule #6): the prototype's gift card
        // uses a bare muted <span> for this empty state, but ThreadsCard — the card sitting
        // immediately beside this one in the same two-column grid — uses <EmptyState>, and two
        // adjacent cards with different empty-state treatments would read as a bug, not a choice.
        <EmptyState>No ideas yet — jot one when they mention something.</EmptyState>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 13, marginBottom: 18 }}>
          {ideas.map((gift) => (
            <GiftRow
              key={gift.$id}
              gift={gift}
              onToggleSorted={() => void toggle(gift)}
              onSetOccasion={(occasion) => void setOcc(gift, occasion)}
              onMarkGiven={() => void markGiven(gift)}
              onRemove={() => void remove(gift)}
            />
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 9, marginBottom: 22 }}>
        <input
          type="text"
          aria-label="New idea"
          placeholder="New idea — e.g. that ceramics book"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && text.trim() !== '') void submit()
          }}
          style={{
            flex: 1,
            minWidth: 0,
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
        <NeuButton
          type="button"
          variant="soft"
          disabled={text.trim() === ''}
          onClick={() => void submit()}
          style={{ flex: 'none' }}
        >
          + Add
        </NeuButton>
      </div>

      {error !== null && (
        <span role="alert" style={{ color: tokens.accent.coral, fontSize: 12 }}>
          {error}
        </span>
      )}

      <h3
        style={{
          margin: '0 0 12px',
          fontFamily: tokens.font.head,
          fontSize: 12,
          fontWeight: 600,
          letterSpacing: '.08em',
          textTransform: 'uppercase',
          color: tokens.text.label,
        }}
      >
        Given
      </h3>

      {years.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {years.map((group) => (
            <div key={group.year} style={{ display: 'flex', gap: 14, fontSize: 13, color: tokens.text.muted }}>
              <span style={{ color: tokens.text.placeholder, width: 38, flex: 'none' }}>{group.year}</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {group.items.map((item) => (
                  <span key={item.$id}>{item.title}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
