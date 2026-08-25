// M14 T7 (§15, D-M14-2, D-M14-3, D-M14-4, D-M14-5, D-M14-6, D-M14-15, D-M14-16, D-M14-18,
// D-M14-19, D-M14-20, D-M14-30(a)): the Settings view's composition point — assembles
// SettingsToggles (the four toggle rows), PortabilityPanel (export/import), DeletePersonPanel
// (archive/hard-delete), ResetPanel and, additively below it in the same Reset section,
// LoadDemoDataButton (the app's only non-destructive route to demo data — D-M14-30(a) reverses
// D-M14-29(a)'s removal of it) — over the injected data/action props, mirroring DigestView.tsx's
// seed-once-into-state shape (D-M11-13's stance, one level down): `settings` and `people` are
// seeded ONCE from the load-once props and then owned locally, updated only from what the
// server actually committed (D-M11-7's discipline) — never re-derived from `props` on every
// render, and never a locally-constructed optimistic guess.
//
// Actions are injected as props; the PAGE owns the load (T8's job) — this component never calls
// a server action module directly, never imports `next/navigation`, and is router-/store-free
// like every other `*View` component in this repo (CalendarView, DigestView, InsightsView).
//
// `sections`/`events`/`interactions` are NOT part of `getSettingsData` TODAY, but wave 45 rules
// that they NEED to be: `DeletePersonPanel` needs the per-person cascade counts (D-M14-19) and
// `PortabilityPanel` needs them for `planImport`'s `ImportVault` (D-M14-9…13), and neither existed
// in the original `{ settings, people, circles }` shape. **Ruled (D-M14-5, wave 45):
// `getSettingsData` gains `sections`, `events` and `interactions` in its existing `Promise.all`**
// — NOT a second load from the existing `getCalendarData`/`getInsightsData` actions, which would
// re-fetch `people` and `circles` a second time on top of `getSettingsData`. T8's file set widens
// to include `app/(app)/actions.ts` to add them there. This component's prop seam is unchanged —
// only the sourcing plan moved.
//
// 'use client': composes SettingsToggles/PortabilityPanel/DeletePersonPanel/ResetPanel, all
// already 'use client' for their own event handlers — per node_modules/next/dist/docs/01-app/
// 01-getting-started/05-server-and-client-components.md, a Client subtree needs its ancestor
// boundary marked too (same rationale as DigestView.tsx/InsightsView.tsx).
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { SettingsToggles } from './SettingsToggles'
import { PortabilityPanel } from './PortabilityPanel'
import { DeletePersonPanel } from './DeletePersonPanel'
import { ResetPanel } from './ResetPanel'
import { LoadDemoDataButton } from '@/src/shell/LoadDemoDataButton'
import type { SettingsPatch } from '@/src/data/repositories/settingsRepo'
import type { ImportPlan } from '@/src/domain/portability'
import type { ApplyImportSummary } from '@/app/(app)/actions'
import type {
  SettingsDoc, PersonDoc, CircleDoc, SectionDoc, EventDoc, InteractionDoc, SectionTemplate,
} from '@/src/data/schema'

// D-M14-5's fallback for a missing settings row (the `SeedNotice` state) — mirrors DigestView's
// `FALLBACK_SETTINGS` one level down. Only `hideSensitive`/`ai` (the two fields this view can
// write) are load-bearing; the rest satisfy the `SettingsDoc` type. A write against this state
// surfaces `setPrivacySettings`'s own "settings are missing" error — this fallback is read-only,
// same as the digest's.
const FALLBACK_SETTINGS: SettingsDoc = {
  $id: '', appLock: false, e2eSync: false, hideSensitive: false, ai: false, userTimezone: '',
  digestDay: 'Sunday', digestTime: '18:00', digestDates: true, digestOverdue: true,
  digestLife: true, digestThreads: true,
}

export interface SettingsViewProps {
  settings: SettingsDoc | null
  people: PersonDoc[]
  circles: CircleDoc[]
  sections: SectionDoc[]
  events: EventDoc[]
  interactions: InteractionDoc[]
  onSetPrivacy: (patch: SettingsPatch) => Promise<{ settings: SettingsDoc } | { error: string }>
  onExportVault: () => Promise<{ markdown: string } | { error: string }>
  onExportCalendar: () => Promise<{ ics: string } | { error: string }>
  onApplyImport: (plan: ImportPlan) => Promise<ApplyImportSummary | { error: string }>
  onImportTemplates: (templates: SectionTemplate[]) => Promise<{ ids: string[] } | { error: string }>
  onArchivePerson: (personId: string, archived: boolean) => Promise<{ person: PersonDoc } | { error: string }>
  onHardDeletePerson: (personId: string) => Promise<{ ok: true } | { error: string }>
  onResetDemo: () => Promise<{ created: number } | { error: string }>
  // Bubbled to the page (T8) rather than reconciled here: an import/reset can touch collections
  // this component never loaded (new people, new sections, a full re-seed), so the honest thing
  // is to tell the page something happened and let it decide what "refreshed" means.
  onImported: (summary: ApplyImportSummary) => void
  onTemplatesImported: (ids: string[]) => void
  onReloaded: () => void
}

export function SettingsView(props: SettingsViewProps): React.JSX.Element {
  const { circles, sections, events, interactions } = props
  const [settings, setSettings] = useState<SettingsDoc>(() => props.settings ?? FALLBACK_SETTINGS)
  const [people, setPeople] = useState<PersonDoc[]>(() => props.people)

  return (
    <div data-screen-label="Privacy" style={{ padding: '34px 40px 48px', animation: 'rise .35s ease', maxWidth: 900 }}>
      <h1 style={{ margin: '0 0 6px', fontFamily: tokens.font.head, fontSize: 26, fontWeight: 600, color: tokens.text.h1 }}>
        Privacy
      </h1>
      <p style={{ margin: '0 0 26px', fontSize: 13.5, color: tokens.text.label }}>
        You&rsquo;re keeping notes about people who never consented to a database. This page is why they
        can trust you with it.
      </p>

      <section style={{ marginBottom: 32 }}>
        <SettingsToggles settings={settings} onSetPrivacy={props.onSetPrivacy} onSettingsChange={setSettings} />
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ margin: '0 0 14px', fontFamily: tokens.font.head, fontSize: 17, fontWeight: 600, color: tokens.text.title }}>
          Your data, portable
        </h2>
        <PortabilityPanel
          people={people}
          circles={circles}
          sections={sections}
          events={events}
          onExportVault={props.onExportVault}
          onExportCalendar={props.onExportCalendar}
          onApplyImport={props.onApplyImport}
          onApplied={props.onImported}
          onImportTemplates={props.onImportTemplates}
          onTemplatesImported={props.onTemplatesImported}
        />
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ margin: '0 0 14px', fontFamily: tokens.font.head, fontSize: 17, fontWeight: 600, color: tokens.text.title }}>
          Delete a person
        </h2>
        <DeletePersonPanel
          people={people}
          sections={sections}
          interactions={interactions}
          events={events}
          onArchive={props.onArchivePerson}
          onHardDelete={props.onHardDeletePerson}
          onPersonArchived={(person) => setPeople((ps) => ps.map((p) => (p.$id === person.$id ? person : p)))}
          onPersonDeleted={(personId) => setPeople((ps) => ps.filter((p) => p.$id !== personId))}
        />
      </section>

      <section>
        <h2 style={{ margin: '0 0 14px', fontFamily: tokens.font.head, fontSize: 17, fontWeight: 600, color: tokens.text.title }}>
          Reset
        </h2>
        <ResetPanel onReset={props.onResetDemo} onReloaded={props.onReloaded} />
        <LoadDemoDataButton onLoaded={props.onReloaded} />
      </section>
    </div>
  )
}
