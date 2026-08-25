// M4 T6: Client Component (Rule #9 / D6) mirroring app/(app)/profile/[id]/page.tsx — the (app)
// layout may not derive request state, so this page loads its own data client-side on mount.
// Unlike the profile page, getTimelineData is the view's ONLY data source, so its {error} is
// FATAL here (there is no non-fatal secondary loader to degrade instead).
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getTimelineData } from '@/app/(app)/actions'
import { cacheRead } from '@/src/data/cache'
import { TimelineView } from '@/src/timeline/TimelineView'
import { useScopeStore } from '@/src/state/scopeStore'
import { useLogModalStore } from '@/src/state/logModalStore'
import { useRefreshStore } from '@/src/state/refreshStore'
import { tokens } from '@/src/design/tokens'
import type { InteractionDoc, PersonDoc } from '@/src/data/schema'

type Loaded = {
  interactions: InteractionDoc[]
  people: PersonDoc[]
}

const shellStyle = { padding: '34px 40px 48px', maxWidth: 900, fontFamily: tokens.font.body } as const

export default function TimelinePage() {
  const router = useRouter()
  // Subscribing here means a scope change (via ScopeBar) re-renders and re-filters the
  // already-loaded data — matching §11 "both recount for the current scope".
  const scope = useScopeStore((s) => s.scope)
  const showPerson = useScopeStore((s) => s.showPerson)
  const openLog = useLogModalStore((s) => s.openLog)
  // T7: a logged interaction bumps logNonce → the mount effect re-runs → getTimelineData
  // refetches and the feed gains the new entry (recounting stats for the current scope).
  const logNonce = useRefreshStore((s) => s.logNonce)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Load on mount (Rule #9). getTimelineData returns {error} rather than throwing (Rule #8);
    // the `active` guard drops a resolve that lands after unmount, like ScopeBar/ProfilePage.
    let active = true
    cacheRead('timeline', getTimelineData).then((res) => {
      if (!active) return
      if ('error' in res) {
        setError(res.error)
        setLoaded(null)
        return
      }
      setError(null)
      setLoaded(res)
    })
    return () => {
      active = false
    }
  }, [logNonce])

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

  return (
    <TimelineView
      interactions={loaded.interactions}
      people={loaded.people}
      scope={scope}
      onOpenPerson={(p) => {
        // Mirrors PersonPicker's pickPerson: set scope first, then push.
        showPerson(p.$id, p.name)
        router.push('/profile/' + p.$id)
      }}
      onLog={openLog}
    />
  )
}
