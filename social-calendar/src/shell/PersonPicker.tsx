'use client'
import { useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { groupByCircle } from '@/src/domain/scope'
import { isOverdue } from '@/src/domain/cadence'
import { useScopeStore } from '@/src/state/scopeStore'
import { Avatar } from '@/src/ui/Avatar'
import { EmptyState } from '@/src/ui/EmptyState'
import { tokens } from '@/src/design/tokens'
import type { CircleDoc, PersonDoc } from '@/src/data/schema'

// The picker's data source is `groupByCircle` (T3) verbatim — it does the live
// name-or-city filtering and drops empty circles only while searching. The picker
// itself never filters; it just renders and routes.
export function PersonPicker({ people, circles, onClose, now }:
  { people: PersonDoc[]; circles: CircleDoc[]; onClose: () => void; now?: Date }) {
  const router = useRouter()
  const pathname = usePathname()
  const showPerson = useScopeStore((s) => s.showPerson)
  const showCircle = useScopeStore((s) => s.showCircle)
  const showEveryone = useScopeStore((s) => s.showEveryone)
  const [query, setQuery] = useState('')
  const at = now ?? new Date()

  const groups = groupByCircle(people, circles, query)

  // A group pick (Everyone / a circle) leaves a stale profile view behind — that
  // person is no longer in scope — so bounce to the map when we're on one.
  function leaveProfile() {
    if (pathname.startsWith('/profile')) router.push('/map')
  }
  function pickEveryone() {
    showEveryone()
    leaveProfile()
    onClose()
  }
  function pickCircle(circle: CircleDoc) {
    showCircle(circle.$id, circle.name)
    leaveProfile()
    onClose()
  }
  function pickPerson(p: PersonDoc) {
    showPerson(p.$id, p.name)
    router.push('/profile/' + p.$id)
    onClose()
  }

  const groupHeader = {
    display: 'flex', alignItems: 'baseline', gap: 8, width: '100%', border: 'none', cursor: 'pointer',
    background: 'transparent', padding: '8px 10px', borderRadius: tokens.radius.button, textAlign: 'left' as const,
    fontFamily: tokens.font.head, fontSize: 11.5, letterSpacing: '.08em', textTransform: 'uppercase' as const,
    color: tokens.text.label,
  }
  const row = {
    display: 'flex', alignItems: 'center', gap: 11, width: '100%', border: 'none', cursor: 'pointer',
    background: 'transparent', padding: '8px 10px', borderRadius: tokens.radius.button, textAlign: 'left' as const,
    fontFamily: tokens.font.body, fontSize: 13.5, color: tokens.text.body,
  }
  const input = {
    border: 'none', padding: '11px 14px', borderRadius: 13, fontFamily: tokens.font.body, fontSize: 13.5,
    color: tokens.text.body, background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'input'),
    width: '100%', boxSizing: 'border-box' as const,
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: 320, maxHeight: '70vh' }}>
      <input
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search people…"
        aria-label="Search people"
        style={input}
      />
      <button type="button" onClick={pickEveryone}
        style={{ ...row, fontWeight: 600, color: tokens.accent.indigoBright }}>
        Everyone
      </button>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, overflowY: 'auto' }}>
        {groups.length === 0 && <EmptyState>No people match that search.</EmptyState>}
        {groups.map((group) => (
          <div key={group.circle.$id} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <button type="button" onClick={() => pickCircle(group.circle)} style={groupHeader}>
              <span>{group.circle.name}</span>
              <span style={{ color: tokens.text.placeholder, letterSpacing: 0 }}>· {group.people.length}</span>
            </button>
            {group.people.map((p) => (
              <button key={p.$id} type="button" onClick={() => pickPerson(p)} style={row}>
                <Avatar name={p.name} hue={p.hue} size={30} />
                <span style={{ flex: 1 }}>{p.name}</span>
                {p.city && <span style={{ color: tokens.text.muted, fontSize: 12 }}>{p.city}</span>}
                {isOverdue(p.lastContactAt, p.cadence, at) && (
                  <span role="img" aria-label="Overdue" style={{
                    width: 9, height: 9, borderRadius: '50%', flex: 'none',
                    background: tokens.accent.amber, boxShadow: '0 0 6px rgba(232,167,107,.6)',
                  }} />
                )}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
