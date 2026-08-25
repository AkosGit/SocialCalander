// M11 T7 (§12, D-M11-3, D-M11-12, D-M11-13, D-M11-14): the digest's composition point — the
// milestone's final task. Assembles T4's DigestConfig, T5's WeekCard/LifeCard, T6's
// FallingBehindCard/StillOpenCard and T2's pure derivations (`src/domain/digest.ts`) into the
// live view. Client Component: it owns the `settings` mirror (so the subtitle and every card
// react to a config change immediately, D-M11-12) and the `now`/data-derived memoized rows, so
// per node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as CaptureView.tsx:20, MapView.tsx:29.
//
// D-M11-3: NO `scopeStore` subscription and no `scope` prop at all — the digest always covers
// everyone. `weekRows` feeds `collect` with `EVERYONE` (never a real scope) and with
// `userEvents: []` / `tasks: []` (the 🎂 card is profile-sourced only, D-M11-8/D-M11-14) — the
// full people/sections/tasks/notes arrays otherwise go straight into `fallingBehind`/
// `lifeEvents`/`stillOpen` unfiltered.
//
// D-M11-13: this component receives its data ONCE (the page loads `getDigestData()` on mount and
// never refetches) and does not subscribe to `logNonce` — the rows below are memoized from the
// load-once props, and each card then owns its own row-mutation state end to end (T6's
// `FallingBehindCard`/`StillOpenCard`). Toggling a card off unmounts it; toggling it back on
// remounts it from this same load-once snapshot, so an acted-on row's pin is lost if its card is
// cycled off-then-on in the same session — accepted (D-M11-12's own note), not a bug to fix here.
'use client'

import { useMemo, useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { DigestConfig } from './DigestConfig'
import { WeekCard } from './WeekCard'
import { LifeCard } from './LifeCard'
import { FallingBehindCard } from './FallingBehindCard'
import { StillOpenCard } from './StillOpenCard'
import { collect } from '@/src/domain/events'
import { EVERYONE } from '@/src/domain/scope'
import { weekDates, fallingBehind, lifeEvents, stillOpen, digestSubtitle } from '@/src/domain/digest'
import type { SettingsPatch } from '@/src/data/repositories/settingsRepo'
import type {
  PersonDoc, SectionDoc, TaskDoc, CaptureNoteDoc, SettingsDoc, InteractionDoc,
} from '@/src/data/schema'

// D-M11-14 (corrected 2026-08-01, controller pre-flight): NOT verbatim `seedNewUser`'s settings
// row — `seedNewUser` (seed.ts:33) sets `appLock`/`e2eSync`/`hideSensitive` to `true` and
// `userTimezone` to the browser zone, and carries no `$id`. This literal deliberately differs.
// Its only load-bearing values are the digest ones: all four `digest*` toggles `true` (every card
// renders), `digestDay: 'Sunday'`, `digestTime: '18:00'`, and `userTimezone: ''` (so the subtitle
// carries no timezone clause, D-M11-12). The rest satisfy the `SettingsDoc` type only —
// `hideSensitive` in particular is ignored by the 'digest' sensitivity arm (D-M11-1), so its
// value here is immaterial. A config write against this state surfaces `setDigestConfig`'s own
// "settings are missing" error, which is correct — this fallback is read-only.
const FALLBACK_SETTINGS: SettingsDoc = {
  $id: '',
  appLock: false,
  e2eSync: false,
  hideSensitive: false,
  ai: false,
  userTimezone: '',
  digestDay: 'Sunday',
  digestTime: '18:00',
  digestDates: true,
  digestOverdue: true,
  digestLife: true,
  digestThreads: true,
}

export interface DigestViewProps {
  people: PersonDoc[]
  sections: SectionDoc[]
  tasks: TaskDoc[]
  notes: CaptureNoteDoc[]
  settings: SettingsDoc | null
  now: Date
  onSetConfig: (patch: SettingsPatch) => Promise<{ settings: SettingsDoc } | { error: string }>
  onMarkContacted: (personId: string) => Promise<{ entry: InteractionDoc } | { error: string }>
  onSnooze: (personId: string) => Promise<{ person: PersonDoc } | { error: string }>
  onToggleThread: (id: string, done: boolean) => Promise<{ ok: true } | { error: string }>
}

export function DigestView(props: DigestViewProps): React.JSX.Element {
  const { people, sections, tasks, notes, now } = props
  // Seeded once from the load-once prop; CONTROLLED thereafter by DigestConfig's own writes
  // (`onSettingsChange={setSettings}`) — never re-derived from `props.settings` again, matching
  // the child-owns-state stance the whole digest is built on (D-M11-13).
  const [settings, setSettings] = useState<SettingsDoc>(() => props.settings ?? FALLBACK_SETTINGS)

  // The 🎂 card is profile-sourced only: `collect` is fed `userEvents: []` and `tasks: []` so
  // no "added" or task-sourced event ever reaches `weekDates` (which would discard them anyway
  // via its own `src === 'profile'` filter, D-M11-8 — this is belt-and-suspenders, not the only
  // guard). `EVERYONE` — never a real scope (D-M11-3). `settings` (the real, current value) is
  // threaded through unchanged so the sensitivity arm's independence from `hideSensitive` stays
  // provable from the outside (D-M11-14) — a hard-coded stand-in here would defeat that proof.
  const weekRows = useMemo(
    () => weekDates(
      collect({ userEvents: [], people, sections, tasks: [] }, EVERYONE),
      sections,
      people,
      settings,
      now,
    ),
    // `settings.hideSensitive` is the only settings field weekDates reads, and it is not
    // writable by DigestConfig, so this memoizes once per load, exactly as the brief specifies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [people, sections, now, settings.hideSensitive],
  )
  const overdueRows = useMemo(() => fallingBehind(people, now), [people, now])
  const lifeRows = useMemo(() => lifeEvents(notes, people, now), [notes, people, now])
  const threadRows = useMemo(() => stillOpen(tasks, people), [tasks, people])

  return (
    <div data-screen-label="Weekly digest" style={{ padding: '34px 40px 48px', animation: 'rise .35s ease', maxWidth: 980 }}>
      <h1 style={{ margin: '0 0 6px', fontFamily: tokens.font.head, fontSize: 26, fontWeight: 600, color: tokens.text.h1 }}>
        Weekly digest
      </h1>
      <p style={{ margin: '0 0 22px', fontSize: 13.5, color: tokens.text.label }}>
        {digestSubtitle(settings)}
      </p>

      <div style={{ marginBottom: 24 }}>
        <DigestConfig settings={settings} onSetConfig={props.onSetConfig} onSettingsChange={setSettings} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 20, alignItems: 'start' }}>
        {settings.digestDates && <WeekCard rows={weekRows} />}
        {settings.digestOverdue && (
          <FallingBehindCard rows={overdueRows} onMarkContacted={props.onMarkContacted} onSnooze={props.onSnooze} />
        )}
        {settings.digestLife && <LifeCard rows={lifeRows} />}
        {settings.digestThreads && <StillOpenCard rows={threadRows} onToggle={props.onToggleThread} />}
      </div>
    </div>
  )
}
