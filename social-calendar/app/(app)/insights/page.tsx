// M12 T7 (D-M12-8/1/7/13): Client Component (Rule #9 / D6) mirroring app/(app)/timeline/page.tsx
// — the (app) layout may not derive request state, so this page loads its own data client-side on
// mount. Replaces the `ViewShell title="Insights"` stub.
//
// D-M12-8 (the deliberate departure from digest/page.tsx): this page SUBSCRIBES to `logNonce` and
// re-runs `getInsightsData()` on `[logNonce]` — Insights re-syncs when a contact is logged
// ANYWHERE (the Log modal, the ScopeBar, the Digest), unlike the digest, which loads once and
// never refetches (D-M11-13). InsightsView derives its display from these fresh props via
// `useMemo` each render, so the refetch re-syncs every number/row on its own.
//
// D-M12-1: scope-independent, exactly like the digest (D-M11-3) — NO `useScopeStore` subscription
// and no `scope` prop anywhere on this page.
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getInsightsData, saveLog, snoozePerson } from '@/app/(app)/actions'
import { cacheRead } from '@/src/data/cache'
import { InsightsView } from '@/src/insights/InsightsView'
import { useRefreshStore } from '@/src/state/refreshStore'
import { tokens } from '@/src/design/tokens'
import type { PersonDoc, InteractionDoc, CircleDoc } from '@/src/data/schema'

type Loaded = {
  people: PersonDoc[]
  interactions: InteractionDoc[]
  circles: CircleDoc[]
}

const shellStyle = { padding: '34px 40px 48px', fontFamily: tokens.font.body } as const

export default function InsightsPage() {
  const router = useRouter()
  // D-M12-8: a logged interaction anywhere bumps logNonce -> this mount effect re-runs ->
  // getInsightsData refetches and every derived surface re-syncs (the opposite of
  // digest/page.tsx, which never subscribes).
  const logNonce = useRefreshStore((s) => s.logNonce)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Load on mount (Rule #9) and again on every logNonce bump. getInsightsData returns {error}
    // rather than throwing (Rule #8). Whole-branch F1: a per-effect `let active = true` closure
    // (mirrors timeline/page.tsx and profile/[id]/page.tsx) — NOT a shared useRef — because this
    // page refetches on every logNonce bump (D-M12-8). A shared ref can't distinguish an old
    // in-flight load from a new one: if load A is in flight when logNonce bumps and load B is
    // issued, then B resolves fresh and A resolves later out of order, a shared "active" flag
    // would still be true and stale A would clobber fresh B. With a per-effect flag, effect A's
    // own cleanup sets ITS OWN `active = false` before A's late resolve lands, so the stale write
    // is dropped and only the freshest effect's write applies.
    let active = true
    cacheRead('insights', getInsightsData).then((res) => {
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

  // Captured once per render pass (the digest-page stance) — not a fresh `new Date()` per child.
  const now = new Date()

  // D-M12-7: the shared Contacted action IS `saveLog` — no new action, the EXACT digest literal
  // lives HERE, at the one call site (mirrors digest/page.tsx's markContacted verbatim).
  const markContacted = (personId: string) => saveLog(personId, 'Message', 'Quick check-in — logged from the digest.')
  const openPerson = (id: string) => router.push('/profile/' + id)

  return (
    <InsightsView
      people={loaded.people}
      interactions={loaded.interactions}
      circles={loaded.circles}
      now={now}
      onMarkContacted={markContacted}
      onSnooze={snoozePerson}
      onOpenPerson={openPerson}
    />
  )
}
