// M14 T8 (D-M14-29, D-M14-30(a)): Client Component (Rule #9 / D6) mirroring
// app/(app)/insights/page.tsx and app/(app)/search/page.tsx — the (app) layout may not derive
// request state, so this page loads its own data client-side on mount. Replaces the
// `ViewShell title="Privacy"` stub — `SettingsView` renders its own `data-screen-label="Privacy"`
// container and its own `<h1>Privacy</h1>`, so a `ViewShell` wrapper would produce a second
// heading. `LoadDemoDataButton` (the stub's other child) is NOT orphaned: D-M14-30(a) reverses
// D-M14-29(a) and restores it, rendered by `SettingsView` itself in its Reset section rather than
// by this page directly — this page's own render tree is otherwise unchanged.
//
// D-M14-29(f): UNLIKE Insights/Search, this page does NOT subscribe to `useRefreshStore` —
// `logNonce`'s only effect here would be D-M14-19's cascade counts, and a bump would remount
// `SettingsView` through the key below, wiping an open import preview, export modal or
// half-finished delete confirm out from under the user. That staleness cost is recorded, not
// fixed, per D-M14-29(f).
//
// D-M14-29(d)/(e): SettingsView's three bubbled callbacks (onImported/onTemplatesImported/
// onReloaded) carry THREE DIFFERENT rules, not one shared "refresh" behaviour:
//   - onTemplatesImported: a deliberate NO-OP. The JSON arm imports section TEMPLATES, none of
//     which are among this page's six loaded collections, and PortabilityPanel sets its own
//     "✓ Imported N sections." feedback AFTER calling this callback — a refetch-and-remount here
//     would destroy the only confirmation the user gets.
//   - onImported (vCard/iCal arm): stores the five-count summary IMMEDIATELY (the summary is
//     already-known data — the RESULT of the apply call that already completed — so showing it
//     does not, and must not, wait on the SEPARATE refetch below) AND issues a refetch. The
//     summary renders as a role="status" line ABOVE SettingsView (a sibling OUTSIDE the keyed
//     subtree below, so remounting SettingsView on the refetch's later resolve never touches it).
//   - onReloaded (reset): clears any import summary IMMEDIATELY (same reasoning — a stale
//     "✓ Import finished" line over a freshly wiped-and-reseeded vault would be a false statement
//     about what's on screen from the moment the reset is known to have happened, not only once
//     the following refetch happens to land) AND issues a refetch.
// Both refetch paths funnel through the SAME effect, keyed on `reload` (an internal, page-local
// state value — never the global refresh store) so that each load — the initial mount AND every
// later refetch — gets its OWN per-effect `let active = true` closure with a cleanup that clears
// it, mirroring insights/page.tsx:50-63 exactly (the M12 whole-branch F1 defect: a shared
// `useRef` guard cannot tell an old in-flight load from a new one).
//
// The remount key (`viewKey`) is incremented in the SAME state update that stores the fresh
// data — inside the `.then()` callback, right alongside `setLoaded` — NEVER when `reload` is set
// (i.e. never at the moment a refetch is merely issued). `SettingsView` seeds `settings`/`people`
// into local state ONCE per mount (D-M11-13's stance, one level down), so a key bumped at request
// time would remount the view against the OLD props (re-seeding it from stale data) and then the
// arriving fresh props would hit an already-seeded component and be silently ignored — exactly
// the "component A is correct, component B is correct, the wire between them isn't" shape Rule #7
// exists for.
'use client'

import { useEffect, useState } from 'react'
import {
  getSettingsData, setPrivacySettings, exportVaultAction, exportCalendarAction, applyImportAction,
  importTemplatesAction, setPersonArchived, hardDeletePerson, resetDemoAction,
} from '@/app/(app)/actions'
import { cacheRead } from '@/src/data/cache'
import type { ApplyImportSummary } from '@/app/(app)/actions'
import { SettingsView } from '@/src/settings/SettingsView'
import { tokens } from '@/src/design/tokens'
import type {
  SettingsDoc, PersonDoc, CircleDoc, SectionDoc, EventDoc, InteractionDoc,
} from '@/src/data/schema'

type Loaded = {
  settings: SettingsDoc | null
  people: PersonDoc[]
  circles: CircleDoc[]
  sections: SectionDoc[]
  events: EventDoc[]
  interactions: InteractionDoc[]
}

// The dispatch key behind every load — mount as well as every later refetch. A fresh object on
// every call so the effect below always re-runs, exactly mirroring `logNonce` on Insights/Search
// (a changing dependency value), except this key is page-local, never the global refresh store.
type Reload = { kind: 'mount' } | { kind: 'refetch' }

const shellStyle = { padding: '34px 40px 48px', fontFamily: tokens.font.body } as const

const statusStyle = {
  margin: '20px 40px 0', padding: '12px 16px', borderRadius: tokens.radius.chip,
  background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'chip'),
  fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.accent.teal,
} as const

export default function SettingsPage(): React.JSX.Element {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [viewKey, setViewKey] = useState(0)
  const [importSummary, setImportSummary] = useState<ApplyImportSummary | null>(null)
  const [reload, setReload] = useState<Reload>({ kind: 'mount' })

  useEffect(() => {
    // Per-effect `let active = true` closure with a cleanup that clears it — NEVER a shared
    // `useRef` (M12 whole-branch F1). `reload` changing (mount -> refetch -> refetch -> …) is
    // this page's OWN dispatch key, standing in for `logNonce` on Insights/Search: React runs the
    // PREVIOUS effect's cleanup before this one starts, so an in-flight load whose `reload` value
    // has since changed drops its own late resolve instead of clobbering a fresher one.
    let active = true
    cacheRead('settings', getSettingsData).then((res) => {
      if (!active) return
      if ('error' in res) {
        // D-M14-29(g): a failed refetch follows the existing precedent — the surface is REPLACED
        // by role="alert", not left showing data the server just failed to confirm.
        setError(res.error)
        setLoaded(null)
        return
      }
      setError(null)
      setLoaded(res)
      // The crux: bumped HERE, in the same state update that stores the fresh data — never when
      // `reload` above was set (that only ISSUES the refetch).
      setViewKey((k) => k + 1)
    })
    return () => {
      active = false
    }
  }, [reload])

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
    <>
      {importSummary !== null && (
        <div role="status" style={statusStyle}>
          {`✓ Import finished — created ${importSummary.peopleCreated}, merged ${importSummary.peopleMerged}, `
            + `events added ${importSummary.eventsCreated}, people failed ${importSummary.peopleFailed}, `
            + `events failed ${importSummary.eventsFailed}.`}
        </div>
      )}
      <SettingsView
        key={viewKey}
        settings={loaded.settings}
        people={loaded.people}
        circles={loaded.circles}
        sections={loaded.sections}
        events={loaded.events}
        interactions={loaded.interactions}
        onSetPrivacy={setPrivacySettings}
        onExportVault={exportVaultAction}
        onExportCalendar={exportCalendarAction}
        onApplyImport={applyImportAction}
        onImportTemplates={importTemplatesAction}
        onArchivePerson={setPersonArchived}
        onHardDeletePerson={hardDeletePerson}
        onResetDemo={resetDemoAction}
        onImported={(summary) => {
          setImportSummary(summary)
          setReload({ kind: 'refetch' })
        }}
        onTemplatesImported={() => {
          // D-M14-29(d)(1): deliberate no-op — see the file header. Do NOT refetch here.
        }}
        onReloaded={() => {
          setImportSummary(null)
          setReload({ kind: 'refetch' })
        }}
      />
    </>
  )
}
