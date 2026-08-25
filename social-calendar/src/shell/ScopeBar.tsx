'use client'
import { useEffect, useRef, useState } from 'react'
import { useScopeStore } from '@/src/state/scopeStore'
import { useRefreshStore } from '@/src/state/refreshStore'
import { scopeButtonModel, scopeHint } from '@/src/domain/scope'
import { getScopeData } from '@/app/(app)/actions'
import { cacheRead, clearCache } from '@/src/data/cache'
import { clearShellCaches } from '@/src/data/shellCache'
import { clearQueue } from '@/src/data/queue'
import { logOut } from '../../app/(auth)/actions'
import { NewPersonModal } from './NewPersonModal'
import { ManageCirclesModal } from './ManageCirclesModal'
import { PersonPicker } from './PersonPicker'
import { Avatar } from '@/src/ui/Avatar'
import { NeuButton } from '@/src/ui/NeuButton'
import { tokens } from '@/src/design/tokens'
import type { CircleDoc, PersonDoc } from '@/src/data/schema'

// The whole sticky top bar (replaces the M0 placeholder). Client component by
// necessity (D11/Rule #9): the layout can't derive request state, so this loads
// `{ people, circles }` itself via the getScopeData server action on mount and
// re-fetches after every mutation, then drives the store, the picker and the rail.
export function ScopeBar({ now }: { now?: Date }) {
  const scope = useScopeStore((s) => s.scope)
  // T7: a logged interaction bumps logNonce → the mount effect re-runs → getScopeData refetches
  // → the PersonPicker's overdue amber dot clears for the contacted person.
  const logNonce = useRefreshStore((s) => s.logNonce)
  const [people, setPeople] = useState<PersonDoc[]>([])
  const [circles, setCircles] = useState<CircleDoc[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [newPersonOpen, setNewPersonOpen] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const selectorRef = useRef<HTMLDivElement>(null)

  function applyScopeData(res: Awaited<ReturnType<typeof getScopeData>>) {
    if ('error' in res) { setError(res.error); return }
    setError(null)
    setPeople(res.people)
    setCircles(res.circles)
  }

  async function refetch() {
    // M16.1 T5: routed through the offline cache under the SAME 'scope' key the mount effect and
    // ProfilePage use, so a rejected refetch after creating a person / renaming a circle degrades
    // to the last-cached roster rather than hanging — consistent with every other mutation-driven
    // reload in the app (e.g. CalendarPage's reloadNonce effect), all of which accept the same
    // tradeoff: a cache hit on a failed refetch shows a stale-but-not-erroring roster instead of
    // surfacing the network failure.
    applyScopeData(await cacheRead('scope', getScopeData))
  }

  useEffect(() => {
    // Load on mount (D11/Rule #9). setState lands in the async `.then` continuation,
    // not synchronously in the effect body; `active` guards a resolve after unmount.
    let active = true
    cacheRead('scope', getScopeData).then((res) => { if (active) applyScopeData(res) })
    return () => { active = false }
  }, [logNonce])

  // Close the picker on Escape / outside-click while it's open.
  useEffect(() => {
    if (!pickerOpen) return
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setPickerOpen(false) }
    function onDown(e: MouseEvent) {
      if (selectorRef.current && !selectorRef.current.contains(e.target as Node)) setPickerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [pickerOpen])

  const model = scopeButtonModel(scope, people)

  const selectorButton = {
    display: 'flex', alignItems: 'center', gap: 8, border: 'none', cursor: 'pointer',
    padding: '8px 14px', borderRadius: tokens.radius.button, fontFamily: tokens.font.body, fontSize: 14,
    color: tokens.text.title, background: tokens.surface.base, boxShadow: tokens.shadow('raised', 'button'),
  } as const

  return (
    <div style={{ position: 'sticky', top: 0, zIndex: 30, display: 'flex', alignItems: 'center', gap: 14,
      padding: '13px 40px', background: tokens.surface.base, borderBottom: '1px solid rgba(0,0,0,.32)' }}>
      <div ref={selectorRef} style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <button type="button" aria-label={`Change scope, currently ${model.label}`} aria-haspopup="menu" aria-expanded={pickerOpen}
          onClick={() => setPickerOpen((o) => !o)} style={selectorButton}>
          {model.person && <Avatar name={model.person.name} hue={model.person.hue} size={22} />}
          <span>{model.label}</span>
        </button>
        {pickerOpen && (
          <div style={{ position: 'absolute', top: 'calc(100% + 8px)', left: 0, zIndex: 40, padding: 14,
            borderRadius: tokens.radius.card, background: tokens.surface.base, boxShadow: tokens.shadow('raised', 'dropdown') }}>
            <PersonPicker people={people} circles={circles} now={now} onClose={() => setPickerOpen(false)} />
          </div>
        )}
      </div>

      <span style={{ fontSize: 13, color: tokens.text.muted }}>{scopeHint(scope, people)}</span>
      {error && <span role="alert" style={{ fontSize: 12.5, color: tokens.accent.coral }}>{error}</span>}

      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
        <NeuButton type="button" variant="soft" onClick={() => setNewPersonOpen(true)}>+ New person</NeuButton>
        <NeuButton type="button" variant="soft" onClick={() => setManageOpen(true)}>✎ Manage circles</NeuButton>
        {/* M16.1 T6: logout is the one place that empties the offline cache. `onSubmit` runs
            before React dispatches the `action`, and nothing here calls preventDefault, so the
            server-side session teardown is untouched. Fire-and-forget: the clear must not delay
            or block the logout, and a failed clear degrades to a no-op inside clearCache itself.
            Residual R1 (spec 2026-08-19) is accepted: a session ending WITHOUT an explicit logout
            — cookie expiry, crash, closed tab — leaves the cache for the next user of this browser
            profile. Cached content is non-sensitive by construction, so the exposure is bounded.
            Sub-project 2 adds the write queue to the same clear (spec D-Q-8). That DISCARDS any
            unreplayed write, which is deliberate (R-Q-2): leaving one user's pending edits in a
            profile the next user signs into is the worse failure, and PendingWritesBanner has
            been showing the count for as long as the queue was non-empty. */}
        <form action={logOut} onSubmit={() => { void clearCache(); void clearShellCaches(); void clearQueue() }}>
          <button style={{ border: 'none', background: 'transparent', color: tokens.text.muted, cursor: 'pointer' }}>Log out</button>
        </form>
      </div>

      {/* Both modals seed local state from props once, so they're mounted fresh per
          open — otherwise a re-fetched circles/people list wouldn't reach them. */}
      {newPersonOpen && (
        <NewPersonModal open onClose={() => setNewPersonOpen(false)} circles={circles} onCreated={refetch} />
      )}
      {manageOpen && (
        <ManageCirclesModal open onClose={() => setManageOpen(false)} circles={circles} people={people} onChanged={refetch} />
      )}
    </div>
  )
}
