// Client Component (Rule #9 / D6): the (app) layout may not derive request state, so this page
// loads its own data client-side on mount — mirroring ScopeBar. The dynamic `[id]` segment is
// read the Next 16 way, with useParams() from next/navigation (verified against
// node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/dynamic-routes.md
// "In Client Components" and .../04-functions/use-params.md — a Client Component page reads its
// params via `use(params)` or the useParams() hook; we use the hook).
'use client'

import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { getProfileData, getScopeData, getPersonTimeline } from '@/app/(app)/actions'
import { cacheRead } from '@/src/data/cache'
import { useRefreshStore } from '@/src/state/refreshStore'
import { ProfileView } from '@/src/profile/ProfileView'
import { tokens } from '@/src/design/tokens'
import type {
  PersonDoc, SectionDoc, InteractionDoc, TaskDoc, GiftDoc, GiftHistoryDoc, SettingsDoc,
} from '@/src/data/schema'

type Loaded = {
  person: PersonDoc
  sections: SectionDoc[]
  circleName: string | null
  interactions: InteractionDoc[]
  tasks: TaskDoc[]
  gifts: GiftDoc[]
  giftHistory: GiftHistoryDoc[]
  settings: SettingsDoc | null
}

const shellStyle = { padding: '34px 40px 48px', maxWidth: 1460, fontFamily: tokens.font.body } as const

export default function ProfilePage() {
  const { id } = useParams<{ id: string }>()
  // T7: a calendar pink-pill click lands here as /profile/{id}?section={secKey}. Read the same
  // Next-16 way SeedNotice does (useSearchParams from next/navigation — a Client Component hook).
  const focusSectionId = useSearchParams().get('section') ?? undefined
  // T7: a logged interaction bumps logNonce → the mount-load re-runs → the header's "Last
  // contact" chip flips to "today" (overdue amber cleared) and the Timeline tab gains the entry.
  const logNonce = useRefreshStore((s) => s.logNonce)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Load on mount (Rule #9). All three actions return {error} rather than throwing (Rule #8);
    // the `active` guard drops a resolve that lands after unmount, like ScopeBar.
    let active = true
    Promise.all([
      cacheRead(`profile:${id}`, () => getProfileData(id)),
      cacheRead('scope', getScopeData),
      cacheRead(`person-timeline:${id}`, () => getPersonTimeline(id)),
    ]).then(
      ([profileRes, scopeRes, timelineRes]) => {
        if (!active) return
        if ('error' in profileRes) {
          setError(profileRes.error)
          setLoaded(null)
          return
        }
        // circleName is non-fatal (D-circle): getProfileData does NOT carry it, so it comes from
        // getScopeData's circles. A getScopeData {error} or a missing circle → null (no circle chip).
        const circleName =
          'error' in scopeRes
            ? null
            : scopeRes.circles.find((c) => c.$id === profileRes.person.circleId)?.name ?? null
        // interactions is also non-fatal (T5, mirrors circleName): a getPersonTimeline {error}
        // degrades to [] (the Timeline tab shows its empty state) rather than blanking the whole
        // profile. Accepted trade-off: an errored load looks like "nothing logged yet".
        const interactions = 'error' in timelineRes ? [] : timelineRes.interactions
        setError(null)
        setLoaded({
          person: profileRes.person, sections: profileRes.sections, circleName, interactions,
          tasks: profileRes.tasks, gifts: profileRes.gifts, giftHistory: profileRes.giftHistory,
          settings: profileRes.settings,
        })
      },
    )
    return () => {
      active = false
    }
  }, [id, logNonce])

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

  // D-M14-25/T9: `loaded.settings` is the real settings row `getProfileData` now reads. The
  // `?? { hideSensitive: true }` fallback is FAIL-CLOSED for the one case `loaded.settings` is
  // `null` — no settings row yet (the same `SeedNotice` state every other loader's missing-row
  // case is) — never an error, so this is not a "loading" fallback; it is the deliberate default
  // that keeps sensitive sections behind tap-to-reveal until a real row says otherwise.
  //
  // F1: `key={loaded.person.$id}` — NOT the route `id`. A person→person soft nav (PersonPicker /
  // NavRail push within this same [id] segment; no template.tsx; the (app) layout renders bare
  // {children}) reuses this page's client instance. ProfileView seeds draftSections/revealedIds/
  // editMode/dirtyIds/layout/tab with once-only useState initializers, so without a key that
  // flips when the RENDERED data flips to the new person, it would keep the old person's state
  // under the new person's header. Keying on `loaded.person.$id` (rather than the route `id`,
  // which changes a render earlier, while `loaded` still holds the old person) makes ProfileView
  // remount exactly when the data being rendered changes — never a remount that briefly shows the
  // old person's data under the new person's key.
  return (
    <ProfileView
      key={loaded.person.$id}
      person={loaded.person}
      sections={loaded.sections}
      circleName={loaded.circleName}
      settings={loaded.settings ?? { hideSensitive: true }}
      interactions={loaded.interactions}
      tasks={loaded.tasks}
      gifts={loaded.gifts}
      giftHistory={loaded.giftHistory}
      focusSectionId={focusSectionId}
    />
  )
}
