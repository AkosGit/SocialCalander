// M13 T5 (D-M13-4/15/16): Client Component (Rule #9 / D6) mirroring app/(app)/insights/page.tsx —
// the (app) layout may not derive request state, so this page loads its own data client-side on
// mount. Replaces the `ViewShell title="Search"` stub.
//
// D-M13-15 (the deliberate departure from digest/page.tsx, same as insights/page.tsx): this page
// SUBSCRIBES to `logNonce` and re-runs `getSearchData()` on `[logNonce]` — a note logged anywhere
// (the Log modal, the ScopeBar, the Digest, Insights) changes what the Notes chip can return, so a
// Search page that never refetched would go stale against a write the user just made in the same
// session.
//
// Per-effect `let active = true` with a cleanup that sets it false — NEVER a shared `useRef`. This
// is the M12 whole-branch F1 defect (`01c845e`): on a refetching page a shared ref cannot
// distinguish an old in-flight load from a new one, so a stale out-of-order resolve can clobber
// fresh data. `insights/page.tsx:50-63` is the correct pattern (copied verbatim below, not the
// digest's shared-ref guard) and its comment explains exactly why.
//
// D-M13-4: scope-independent, exactly like the digest (D-M11-3) and Insights (D-M12-1) — NO
// `useScopeStore` subscription and no `scope` prop anywhere on this page.
//
// SearchView is rendered with NO `key` derived from anything that changes on refetch (D-M13-15's
// state-split rule): a churning key would remount it on every `logNonce` bump and wipe the user's
// typed query — the same class of bug D-M12-8 exists to prevent, and it would silently defeat T4's
// entire query/chip-vs-results state split (query/chip are user-owned state INSIDE SearchView;
// results are derived from props via useMemo — see SearchView.tsx's own header comment).
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getSearchData } from '@/app/(app)/actions'
import { cacheRead } from '@/src/data/cache'
import { SearchView } from '@/src/search/SearchView'
import { useRefreshStore } from '@/src/state/refreshStore'
import { tokens } from '@/src/design/tokens'
import type { PersonDoc, SectionDoc, InteractionDoc, CircleDoc, SettingsDoc } from '@/src/data/schema'

type Loaded = {
  people: PersonDoc[]
  sections: SectionDoc[]
  interactions: InteractionDoc[]
  circles: CircleDoc[]
  settings: SettingsDoc | null
}

const shellStyle = { padding: '34px 40px 48px', fontFamily: tokens.font.body } as const

export default function SearchPage() {
  const router = useRouter()
  // D-M13-15: a logged interaction anywhere bumps logNonce -> this mount effect re-runs ->
  // getSearchData refetches and the Notes chip re-syncs against the fresh logs.
  const logNonce = useRefreshStore((s) => s.logNonce)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Load on mount (Rule #9) and again on every logNonce bump. getSearchData returns {error}
    // rather than throwing (Rule #8). Whole-branch F1: a per-effect `let active = true` closure
    // (mirrors insights/page.tsx and timeline/page.tsx) — NOT a shared useRef — because this page
    // refetches on every logNonce bump (D-M13-15). A shared ref can't distinguish an old
    // in-flight load from a new one: if load A is in flight when logNonce bumps and load B is
    // issued, then B resolves fresh and A resolves later out of order, a shared "active" flag
    // would still be true and stale A would clobber fresh B. With a per-effect flag, effect A's
    // own cleanup sets ITS OWN `active = false` before A's late resolve lands, so the stale write
    // is dropped and only the freshest effect's write applies.
    let active = true
    cacheRead('search', getSearchData).then((res) => {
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

  const openPerson = (id: string) => router.push('/profile/' + id)

  return (
    <SearchView
      people={loaded.people}
      sections={loaded.sections}
      // D-M13-15/16: the loader's fourth collection is named `interactions` (mirroring
      // getInsightsData/getDigestData); SearchView's prop is named `logs`. This rename is the
      // page's own seam — get it right, it is not re-derived anywhere else.
      logs={loaded.interactions}
      circles={loaded.circles}
      settings={loaded.settings}
      onOpenPerson={openPerson}
    />
  )
}
