// M8 T7: Client Component (Rule #9) mirroring app/(app)/tasks/page.tsx's structure — a
// scope-subscribed, load-once-on-mount page that injects server actions straight through to its
// view. Deliberately DOES NOT copy TasksPage's `started` ref: that latch exists solely because
// getTasksData is the only loader in this app with a write side effect (D-M6-6's default-list
// bootstrap), and React Strict Mode's simulated remount would double it into six columns on a
// brand-new account. getMapData (T3) is read-only, so the latch would be cargo-culted here — a
// Strict-Mode double mount just fires two identical, harmless getMapData calls. The `active` ref
// stays, for the same reason CalendarPage/TasksPage keep it: to drop a resolve that lands after
// unmount.
'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getMapData, setPersonAddress } from '@/app/(app)/actions'
import { cacheRead } from '@/src/data/cache'
import { MapView } from '@/src/map/MapView'
import { useScopeStore } from '@/src/state/scopeStore'
import { tokens } from '@/src/design/tokens'
import type { PersonDoc, SectionDoc, SettingsDoc } from '@/src/data/schema'

type Loaded = {
  people: PersonDoc[]
  sections: SectionDoc[]
  // M17.1: threaded through to placePins so a sensitive section's coordinates stay off the map.
  settings: SettingsDoc | null
}

const shellStyle = { padding: '34px 40px 48px', fontFamily: tokens.font.body } as const

export default function MapPage() {
  const router = useRouter()
  // Subscribing here means a scope change re-renders and MapView re-filters the already-loaded
  // data through src/domain/map.ts — matching Calendar/Tasks/Timeline's no-refetch stance.
  const scope = useScopeStore((s) => s.scope)
  const showPerson = useScopeStore((s) => s.showPerson)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const active = useRef(true)

  useEffect(() => {
    active.current = true
    // Load on mount (Rule #9). getMapData returns {error} rather than throwing (Rule #8). No
    // `started` latch here — see the file header; getMapData has no write side effect to guard
    // against.
    cacheRead('map', getMapData).then((res) => {
      if (!active.current) return
      if ('error' in res) {
        setError(res.error)
        setLoaded(null)
        return
      }
      setError(null)
      setLoaded(res)
    })
    return () => {
      active.current = false
    }
  }, [])

  if (error) {
    return (
      <div style={shellStyle}>
        <div role="alert" style={{ color: tokens.accent.coral }}>
          {error}
        </div>
      </div>
    )
  }

  if (!loaded) {
    return (
      <div style={{ ...shellStyle, color: tokens.text.muted }}>Loading…</div>
    )
  }

  // Captured once per render pass — not a fresh `new Date()` per child. There is only one child
  // below, MapView, which threads this same value on into personPins/MapList internally.
  const now = new Date()

  // Narrowed once here, like CalendarPage's own `const people = loaded.people` — a nested
  // function's body is analyzed independently of the enclosing `if (!loaded) return` above, so
  // referencing `loaded` directly inside `handleOpenPerson` would still type as possibly null.
  const people = loaded.people

  function handleOpenPerson(personId: string) {
    // Mirrors TimelinePage/CalendarPage's onOpenPerson: scope to the person first, then push.
    const name = people.find((p) => p.$id === personId)?.name ?? ''
    showPerson(personId, name)
    router.push(`/profile/${personId}`)
  }

  return (
    <MapView
      people={people}
      sections={loaded.sections}
      settings={loaded.settings}
      scope={scope}
      now={now}
      onOpenPerson={handleOpenPerson}
      onSetPersonAddress={setPersonAddress}
    />
  )
}
