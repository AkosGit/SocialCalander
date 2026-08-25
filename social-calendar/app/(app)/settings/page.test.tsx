import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  getSettingsData, setPrivacySettings, exportVaultAction, exportCalendarAction, applyImportAction,
  importTemplatesAction, setPersonArchived, hardDeletePerson, resetDemoAction, loadDemoDataAction,
} from '@/app/(app)/actions'
import { downloadFile } from '@/src/shell/downloadFile'
import { useRefreshStore } from '@/src/state/refreshStore'
import { readCached } from '@/src/data/cache'
import type {
  PersonDoc, CircleDoc, SectionDoc, EventDoc, InteractionDoc, SettingsDoc,
} from '@/src/data/schema'

// M14 T8: SettingsPage's own wire test, scaffolded like insights/page.test.tsx and
// search/page.test.tsx — a `vi.mock('@/app/(app)/actions')` + a deferred-promise loading probe.
// SettingsView is NOT mocked (mirrors the house pattern: capture/insights/search/digest page
// tests never mock their own View), so this file also drives the real SettingsToggles/
// PortabilityPanel/DeletePersonPanel/ResetPanel DOM to prove each of D-M14-29(c)'s eight action
// props reaches the right server action, and each of D-M14-29(d)'s three DIFFERENT bubbled-
// callback rules. The Rule #7 cross-component crux walk (the remount-key oracle, D-M14-29(e))
// lives in its own file, src/settings/settings.composition.test.tsx, per the brief's division of
// labour — this file proves the page's OWN mechanics: loading/error, load-once, the per-effect
// out-of-order drop (M12 whole-branch F1), no `logNonce` subscription (D-M14-29(f)), and each
// individual action/callback wiring in isolation.

vi.mock('@/app/(app)/actions', () => ({
  getSettingsData: vi.fn(),
  setPrivacySettings: vi.fn(),
  exportVaultAction: vi.fn(),
  exportCalendarAction: vi.fn(),
  applyImportAction: vi.fn(),
  importTemplatesAction: vi.fn(),
  setPersonArchived: vi.fn(),
  hardDeletePerson: vi.fn(),
  resetDemoAction: vi.fn(),
  loadDemoDataAction: vi.fn(),
}))

vi.mock('@/src/shell/downloadFile')

import SettingsPage from './page'

const mockedGetSettingsData = vi.mocked(getSettingsData)
const mockedSetPrivacySettings = vi.mocked(setPrivacySettings)
const mockedExportVaultAction = vi.mocked(exportVaultAction)
const mockedExportCalendarAction = vi.mocked(exportCalendarAction)
const mockedApplyImportAction = vi.mocked(applyImportAction)
const mockedImportTemplatesAction = vi.mocked(importTemplatesAction)
const mockedSetPersonArchived = vi.mocked(setPersonArchived)
const mockedHardDeletePerson = vi.mocked(hardDeletePerson)
const mockedResetDemoAction = vi.mocked(resetDemoAction)
const mockedLoadDemoDataAction = vi.mocked(loadDemoDataAction)
const mockedDownloadFile = vi.mocked(downloadFile)

function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person', circleId: 'c-work', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '2026-01-01T00:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false,
    snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function section(overrides: Partial<SectionDoc> & { $id: string; personId: string }): SectionDoc {
  return { title: 'Section', description: '', sensitive: false, order: 0, inputs: [], updatedAt: '', ...overrides }
}

function evt(overrides: Partial<EventDoc> & { $id: string; personId: string }): EventDoc {
  return { title: 'Event', date: '2026-08-01', updatedAt: '', ...overrides }
}

function interaction(overrides: Partial<InteractionDoc> & { $id: string; personId: string }): InteractionDoc {
  return { type: 'Message', note: '', at: '2020-01-01T00:00:00.000Z', updatedAt: '', ...overrides }
}

function settingsDoc(overrides: Partial<SettingsDoc> = {}): SettingsDoc {
  return {
    $id: 'set1', appLock: true, e2eSync: true, hideSensitive: true, ai: false,
    userTimezone: 'UTC', digestDay: 'Sunday', digestTime: '18:00',
    digestDates: true, digestOverdue: true, digestLife: true, digestThreads: true,
    ...overrides,
  }
}

const tomas = person({ $id: 'tomas', name: 'Tomas' })
const circles: CircleDoc[] = [{ $id: 'c-work', name: 'Work', order: 0 }]

type Loaded = {
  settings: SettingsDoc | null
  people: PersonDoc[]
  circles: CircleDoc[]
  sections: SectionDoc[]
  events: EventDoc[]
  interactions: InteractionDoc[]
}

function loaded(overrides: Partial<Loaded> = {}): Loaded {
  return {
    settings: settingsDoc(), people: [tomas], circles, sections: [], events: [], interactions: [],
    ...overrides,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('settings page wire (T8)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useRefreshStore.setState({ logNonce: 0 })
  })

  it('shows Loading… before getSettingsData resolves, then renders the real SettingsView (h1 Privacy present)', async () => {
    const { promise, resolve } = deferred<Loaded>()
    mockedGetSettingsData.mockReturnValue(promise)

    render(<SettingsPage />)
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    resolve(loaded())

    expect(await screen.findByRole('heading', { name: 'Privacy' })).toBeInTheDocument()
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(1)
  })

  it('renders a role=alert error state when getSettingsData returns {error}, with no Privacy heading', async () => {
    mockedGetSettingsData.mockResolvedValue({ error: 'Could not load your settings. Please try again.' })

    render(<SettingsPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your settings. Please try again.')
    expect(screen.queryByRole('heading', { name: 'Privacy' })).not.toBeInTheDocument()
  })

  it('does NOT subscribe to logNonce — bumping it never triggers a second getSettingsData call (D-M14-29(f))', async () => {
    mockedGetSettingsData.mockResolvedValue(loaded())

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(1)

    act(() => useRefreshStore.getState().bumpLog())

    // Give any (incorrect) subscription a chance to fire before asserting it didn't.
    await new Promise((r) => setTimeout(r, 0))
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(1)
  })

  // M12 whole-branch F1, applied to THIS page's dispatch key (`reload`, not `logNonce`). The
  // window is real and reachable: an import's `onImported` fires (closing the preview modal and
  // issuing a refetch), and BEFORE that refetch resolves the user can still click Reset (its own
  // `pending` guard is local to ResetPanel, independent of the import's in-flight refetch) —
  // issuing a SECOND, overlapping getSettingsData call. If the import's stale refetch (B) later
  // resolves AFTER the reset's fresh refetch (C) already landed, B's roster must NOT clobber C's —
  // exactly the shared-`useRef`-can't-tell-old-from-new shape the per-effect `active` closure
  // exists to prevent, proven here on the ONE pair of triggers this page's own UI can actually
  // overlap (mount can never overlap a later trigger — nothing that fires a later reload exists on
  // screen until mount has already resolved).
  it('drops a stale out-of-order resolve: an import-triggered refetch (B) resolves AFTER a later reset-triggered refetch (C), but C (fresh) must win, not B (stale)', async () => {
    const user = userEvent.setup()
    const staleImportRefetch = deferred<Loaded>()
    const freshResetRefetch = deferred<Loaded>()
    mockedGetSettingsData
      .mockResolvedValueOnce(loaded({ people: [tomas] })) // call #1: mount
      .mockReturnValueOnce(staleImportRefetch.promise) // call #2: import's refetch — STALE
      .mockReturnValueOnce(freshResetRefetch.promise) // call #3: reset's refetch — FRESH
    mockedApplyImportAction.mockResolvedValue({
      peopleCreated: 1, peopleMerged: 0, peopleFailed: 0, eventsCreated: 0, eventsFailed: 0,
    })
    mockedResetDemoAction.mockResolvedValue({ created: 0 })
    // O4b (D-M14-29(e), two-sided): the toggle's SERVER-committed value is the witness that
    // survives only if the DROPPED stale resolve below does NOT ALSO remount SettingsView (D4).
    mockedSetPrivacySettings.mockResolvedValue({ settings: settingsDoc({ hideSensitive: false }) })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })
    expect(screen.getByRole('option', { name: 'Tomas' })).toBeInTheDocument()

    // Run the vCard import through to completion — this fires onImported, issuing call #2 (left
    // pending below).
    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    await user.upload(screen.getByLabelText('Import file'), new File([vcf], 'contacts.vcf', { type: 'text/vcard' }))
    await user.click(await screen.findByRole('button', { name: 'Import' }))
    await waitFor(() => expect(mockedGetSettingsData).toHaveBeenCalledTimes(2))
    expect(screen.queryByText('Review import')).not.toBeInTheDocument() // the modal closed

    // Before call #2 resolves, trigger the reset — issuing call #3.
    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(mockedGetSettingsData).toHaveBeenCalledTimes(3))

    // Call #3 (reset, fresh) resolves FIRST — the vault was wiped, nobody left. M16.1 T5:
    // getSettingsData now runs through cacheRead, which awaits its own IndexedDB write after the
    // loader resolves and before the page's `.then()` (and the viewKey-bump remount) fires — so
    // `await freshResetRefetch.promise` alone does not prove the remount has landed yet. Wait for
    // "Tomas" (present since mount, per the baseline assertion above) to actually disappear —
    // a real state transition, unlike the always-vacuously-true "Bob New never showed up" check —
    // before treating the fresh apply as settled.
    await act(async () => {
      freshResetRefetch.resolve(loaded({ people: [] }))
      await freshResetRefetch.promise
    })
    await waitFor(() => expect(screen.queryByRole('option', { name: 'Tomas' })).not.toBeInTheDocument())
    expect(screen.queryByRole('option', { name: /Bob New/ })).not.toBeInTheDocument()

    // O4b: toggle Hide sensitive sections AFTER call #3 landed, BEFORE the stale call #2 resolves.
    // This is local state seeded once by SettingsView's current mount — it survives only if
    // nothing remounts SettingsView between here and the assertion below.
    await user.click(screen.getByRole('switch', { name: 'Hide sensitive sections' }))
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Hide sensitive sections' }))
      .toHaveAttribute('aria-checked', 'false'))

    // Call #2 (import, stale) resolves LATE, carrying a roster the fresh reset never had. Its
    // effect was already deactivated when `reload` changed to `reloaded` (cleanup runs BEFORE the
    // next effect starts), so this write must be dropped entirely — the picker stays empty.
    await act(async () => {
      staleImportRefetch.resolve(loaded({ people: [tomas, person({ $id: 'bob-new', name: 'Bob New' })] }))
      await staleImportRefetch.promise
    })
    // T5 review (F2), same defect as insights/page.test.tsx's twin: "Bob New is absent" is ALREADY
    // TRUE the instant the stale promise settles, so asserting here — with a plain `expect` or an
    // immediately-resolving `waitFor` alike — tolerates a clobber that arrives LATE. cacheRead now
    // defers the would-be clobber behind `writeCached`'s IndexedDB round trips (macrotasks that
    // `await act(async () => …)` need not drain), so late is exactly what it would be. Drain to
    // quiescence first, using the one positive event that must precede any clobber: cacheRead
    // writes its payload regardless of the page's `active` guard (the guard is downstream, in the
    // page's `.then`), so the stale roster appearing in IndexedDB under 'settings' proves the
    // stale load's whole async tail — including the continuation that would clobber — has run.
    await waitFor(async () => {
      expect((await readCached<Loaded>('settings'))?.people).toHaveLength(2)
    })
    expect(screen.queryByRole('option', { name: /Bob New/ })).not.toBeInTheDocument()
    // O4b: a DROPPED resolve produces no observable effect AT ALL — not even a remount. If it
    // remounted SettingsView (D4), the switch would reseed from the page's loaded.settings
    // (hideSensitive: true, the default) and this would read 'true' again.
    expect(screen.getByRole('switch', { name: 'Hide sensitive sections' }))
      .toHaveAttribute('aria-checked', 'false')
    expect(screen.queryByRole('option', { name: 'Tomas' })).not.toBeInTheDocument()
  })

  // CR-F1 (M14 T8 closing review): the per-effect `active` closure must drop a stale resolve on
  // BOTH arms. The test above pins the SUCCESS arm; this pins the ERROR arm — a superseded
  // refetch that fails LATE must not replace a surface a FRESHER load already filled
  // (D-M14-29(a) and (g) read together).
  it('drops a stale out-of-order FAILURE: a late {error} from a superseded refetch never replaces the fresher surface', async () => {
    const user = userEvent.setup()
    const staleImportRefetch = deferred<Loaded | { error: string }>()
    const freshResetRefetch = deferred<Loaded>()
    mockedGetSettingsData
      .mockResolvedValueOnce(loaded({ people: [tomas] }))
      .mockReturnValueOnce(staleImportRefetch.promise)
      .mockReturnValueOnce(freshResetRefetch.promise)
    mockedApplyImportAction.mockResolvedValue({
      peopleCreated: 1, peopleMerged: 0, peopleFailed: 0, eventsCreated: 0, eventsFailed: 0,
    })
    mockedResetDemoAction.mockResolvedValue({ created: 0 })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    await user.upload(screen.getByLabelText('Import file'), new File([vcf], 'contacts.vcf', { type: 'text/vcard' }))
    await user.click(await screen.findByRole('button', { name: 'Import' }))
    await waitFor(() => expect(mockedGetSettingsData).toHaveBeenCalledTimes(2))

    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(mockedGetSettingsData).toHaveBeenCalledTimes(3))

    // M16.1 T5: cacheRead's own IndexedDB write happens after `freshResetRefetch.promise` settles
    // and before the page's `.then()` (and its viewKey-bump remount) fires — poll rather than
    // assert immediately.
    await act(async () => {
      freshResetRefetch.resolve(loaded({ people: [person({ $id: 'nadia', name: 'Nadia' })] }))
      await freshResetRefetch.promise
    })
    expect(await screen.findByRole('option', { name: 'Nadia' })).toBeInTheDocument()

    await act(async () => {
      staleImportRefetch.resolve({ error: 'You need to be logged in to view your settings.' })
      await staleImportRefetch.promise
    })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Privacy' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Nadia' })).toBeInTheDocument()
  })

  // D-M14-29(e), now TWO-SIDED (wave 52): the view remounts when fresh data is applied and AT NO
  // OTHER TIME. A page re-render that is NOT a fresh-data apply — the summary appearing, or the
  // refetch merely being ISSUED (not yet landed) — must never remount SettingsView. The witness is
  // DeletePersonPanel's own two-step confirm: it is LOCAL state inside a T7 component, so it can
  // only survive a re-render if SettingsView was NOT remounted underneath it. Kills E8 (key derived
  // from importSummary's presence) and F10 (key={Math.random()}, every render remounts) — O4b
  // covers the third route (D4, a dropped stale resolve that still remounts).
  it('a page re-render that is NOT a fresh-data apply never remounts SettingsView', async () => {
    const user = userEvent.setup()
    const pendingRefetch = deferred<Loaded>()
    mockedGetSettingsData
      .mockResolvedValueOnce(loaded({ people: [tomas], sections: [section({ $id: 's1', personId: 'tomas' })] }))
      .mockReturnValueOnce(pendingRefetch.promise)
    mockedApplyImportAction.mockResolvedValue({
      peopleCreated: 1, peopleMerged: 2, peopleFailed: 3, eventsCreated: 4, eventsFailed: 5,
    })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText(
      'Delete Tomas, 1 section, 0 logged interactions and 0 events? — this cannot be undone',
    )).toBeInTheDocument()

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    await user.upload(screen.getByLabelText('Import file'), new File([vcf], 'contacts.vcf', { type: 'text/vcard' }))
    await user.click(await screen.findByRole('button', { name: 'Import' }))

    expect(await screen.findByRole('status')).toBeInTheDocument()
    await waitFor(() => expect(mockedGetSettingsData).toHaveBeenCalledTimes(2))
    expect(screen.getByText(
      'Delete Tomas, 1 section, 0 logged interactions and 0 events? — this cannot be undone',
    )).toBeInTheDocument()
  })

  it('onSetPrivacy reaches setPrivacySettings with the toggled patch', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded({ settings: settingsDoc({ hideSensitive: true }) }))
    mockedSetPrivacySettings.mockResolvedValue({ settings: settingsDoc({ hideSensitive: false }) })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })

    // CR-F2: `settings.ai` on the wire is the SECOND of SettingsToggles' two LIVE_ROWS
    // (SettingsToggles.tsx:44-55) — the fixture's `hideSensitive: true, ai: false` DIFFER, so a
    // swap between the two fields on the way from `loaded.settings` to `SettingsView` is visible
    // here. This is the FALSE polarity; the composition test below pins TRUE.
    expect(screen.getByRole('switch', { name: 'AI processing (opt-in)' })).toHaveAttribute('aria-checked', 'false')

    await user.click(screen.getByRole('switch', { name: 'Hide sensitive sections' }))

    expect(mockedSetPrivacySettings).toHaveBeenCalledWith({ hideSensitive: false })
  })

  it('onExportVault reaches exportVaultAction and downloadFile after Confirm', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded())
    mockedExportVaultAction.mockResolvedValue({ markdown: '# Social Calendar export\n' })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })

    await user.click(screen.getByRole('button', { name: 'Export everything (.md)' }))
    await user.click(screen.getByRole('button', { name: 'Export' }))

    expect(mockedExportVaultAction).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(mockedDownloadFile).toHaveBeenCalledWith(
      'social-calendar-export.md', '# Social Calendar export\n', 'text/markdown;charset=utf-8',
    ))
  })

  it('onExportCalendar reaches exportCalendarAction and downloadFile after Confirm', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded())
    mockedExportCalendarAction.mockResolvedValue({ ics: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n' })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })

    await user.click(screen.getByRole('button', { name: 'Export calendar (iCal)' }))
    await user.click(screen.getByRole('button', { name: 'Export' }))

    expect(mockedExportCalendarAction).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(mockedDownloadFile).toHaveBeenCalledWith(
      'social-calendar.ics', 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', 'text/calendar;charset=utf-8',
    ))
  })

  it('onArchivePerson reaches setPersonArchived(personId, true) for a non-archived selection', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded({ people: [tomas] }))
    mockedSetPersonArchived.mockResolvedValue({ person: { ...tomas, archived: true } })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })

    await user.click(screen.getByRole('button', { name: 'Archive' }))

    expect(mockedSetPersonArchived).toHaveBeenCalledWith('tomas', true)
  })

  // D-M14-5/D-M14-29(b): the loader returns people UNFILTERED — the archive panel needs to see
  // who is archived. D-M14-15: archive is a REVERSIBLE toggle, and onArchivePerson takes BOTH
  // (personId, archived) arguments. `nadia` is non-terminal (decoy ahead: tomas; decoy behind:
  // zoe) and differs in the field asserted (`archived`) — the two properties this fixture was
  // previously untestable-by-construction against (D-M13-16 shape 2 / fixture rule 4).
  it('archived people reach the picker, and Un-archive reaches setPersonArchived(id, false)', async () => {
    const user = userEvent.setup()
    const nadia = person({ $id: 'nadia', name: 'Nadia', archived: true })
    const zoe = person({ $id: 'zoe', name: 'Zoe' })
    mockedGetSettingsData.mockResolvedValue(loaded({ people: [tomas, nadia, zoe] }))
    mockedSetPersonArchived.mockResolvedValue({ person: { ...nadia, archived: false } })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })

    const picker = screen.getByLabelText('Person') as HTMLSelectElement
    expect(Array.from(picker.options).map((o) => o.textContent))
      .toEqual(['Tomas', 'Nadia (archived)', 'Zoe'])

    await user.selectOptions(picker, 'nadia')
    await user.click(screen.getByRole('button', { name: 'Un-archive' }))

    expect(mockedSetPersonArchived).toHaveBeenCalledWith('nadia', false)
  })

  // Also pins that the widened loader's sections/events/interactions actually REACH
  // DeletePersonPanel's cascade-count confirm (D-M14-19) — each of the three counts below is
  // DISTINCT (2 sections, 1 interaction, 3 events) so a swap between any pair is visible, and
  // each fixture carries a decoy row for a DIFFERENT person (p-other).
  // F3: the target (tomas) rows bracket the ARRAY'S OWN BOUNDARIES for sections/events, with the
  // p-other decoy(s) strictly INSIDE — not the reviewer's originally-proposed decoy-target-target-
  // decoy shape. Measured reason for the deviation: this test's oracle is a per-person FILTER+COUNT
  // (order-independent), not a keyed/positional lookup, so the property a `.slice()` truncation
  // mutant threatens is "does the FULL array reach the panel" — caught only when the elements a
  // truncation drops include a TARGET, i.e. when a target sits at the boundary the slice cuts.
  // Putting the decoy at the boundary (as originally proposed) means a single-element truncation
  // from that end drops only the decoy and is invisible to the count — confirmed by measurement:
  // `sections.slice(1)`/`events.slice(1)`/`interactions.slice(1)` (all previously reported DYING)
  // SURVIVED against the decoy-bracketed shape. Putting targets at both boundaries instead (decoy
  // pushed inside) makes both `sections.slice(0, 2)` (F5, keep-first) and `sections.slice(1)`
  // (F6, drop-first) die; likewise `events.slice(0, 3)`/`events.slice(1)`. The asserted sentence's
  // three counts (2 sections, 1 interaction, 3 events) are unchanged.
  //
  // CORRECTED (M14 T8 re-review, wave 53) — this comment previously claimed the p-other decoy made
  // "a filter-by-person bug (or its absence) distinguishable from an unfiltered count". That was
  // false when written: a decoy row for a second person only pins an OVER-count (the page handing
  // DeletePersonPanel everybody's rows instead of the selected person's) — the TARGET's own count
  // is invariant under a decoy, so it cannot show a filter-by-person bug. Measured: with only
  // tomas's confirm asserted, `sections`/`events`/`interactions` each hard-coded-filtered to
  // `personId === 'tomas'` SURVIVED the whole suite — every OTHER person's delete confirm would
  // have read "0 sections, 0 logged interactions and 0 events" over a real destructive cascade.
  // Only asserting a SECOND subject's (p-other/Petra) own confirm sentence pins the filter — added
  // below, before the existing tomas flow.
  //
  // `interactions` carries exactly ONE tomas row (the count must stay 1 to remain DISTINCT from
  // sections=2/events=3 — D-M13-16 shape 2), so with a single target, `interactions.slice(1)`
  // (drops index 0) and `interactions.slice(0, 1)` (keeps ONLY index 0, drops everything else) are
  // exact complements UNDER THE PREMISE that the oracle asserts exactly one person's counts.
  // CORRECTED (wave 53) — this comment previously called killing both complements impossible under
  // that premise; the premise is a property of the test as written, not a constraint on the
  // oracle, and the conclusion is refuted by construction and by measurement: asserting a SECOND
  // person's (Petra's) own confirm sentence makes BOTH `interactions.slice(1)` and
  // `interactions.slice(0, 1)` die, because DeletePersonPanel's picker `onChange` resets
  // `confirming` (`DeletePersonPanel.tsx:101-105`), so either person's confirm sentence can be read
  // independently within the same test. `interactions.slice(1)` is therefore fixed below, not a
  // carried dissent.
  it('onHardDeletePerson reaches hardDeletePerson(personId) after the two-step confirm, which names the real per-person cascade counts sourced from getSettingsData', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded({
      people: [tomas, person({ $id: 'p-other', name: 'Petra' })],
      sections: [
        section({ $id: 's1', personId: 'tomas', sensitive: true }),
        section({ $id: 's0', personId: 'p-other' }),
        section({ $id: 's2', personId: 'tomas' }),
      ],
      events: [
        evt({ $id: 'e1', personId: 'tomas' }),
        evt({ $id: 'e2', personId: 'tomas' }),
        evt({ $id: 'e0', personId: 'p-other' }),
        evt({ $id: 'e3', personId: 'tomas' }),
      ],
      interactions: [
        interaction({ $id: 'i0', personId: 'p-other' }),
        interaction({ $id: 'i1', personId: 'tomas' }),
        interaction({ $id: 'i2', personId: 'p-other' }),
      ],
    }))
    mockedHardDeletePerson.mockResolvedValue({ ok: true })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })

    // RR-F1: pin the SECOND subject's own confirm sentence — the only oracle that can catch a
    // filter-by-person bug (every other person's cascade hard-coded to zero).
    await user.selectOptions(screen.getByLabelText('Person'), 'p-other')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText(
      'Delete Petra, 1 section, 2 logged interactions and 1 event? — this cannot be undone',
    )).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Person'), 'tomas')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText(
      'Delete Tomas, 2 sections, 1 logged interaction and 3 events? — this cannot be undone',
    )).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(mockedHardDeletePerson).toHaveBeenCalledWith('tomas')
  })

  // RR-F3 (M14 T8 re-review, wave 53): D-M14-29(g) rules a failed load REPLACES the surface with
  // role="alert" — pinned above only for the MOUNT load. This page's entire reason to exist is
  // that it refetches (import/reset), so a failed REFETCH must be pinned too. Reuses the Reset
  // flow (any trigger that issues a second getSettingsData call works) so the second resolve can
  // be the error branch. Honest limit, measured not assumed: this oracle does NOT kill the mutant
  // that drops `setLoaded(null)` from the error branch (`page.tsx`'s `D1`) — the alert's role and
  // text already fire from `setError` alone, so a still-non-null `loaded` is not observed by
  // anything asserted here. R2 (the first review's residual) stays open, not closed by this test.
  // CR-F3 (M14 T8 closing review): `getSettingsData` can return at least two distinct error
  // strings (`actions.ts:1149-1150`) and the mount-load error test above uses the `fail` copy —
  // this test deliberately uses the loader's OTHER copy (`auth`) so the file carries two DISTINCT
  // error strings and `res.error`'s pass-through (not a hard-coded copy) is what's actually pinned.
  it('a failed REFETCH — not just the mount load — replaces the surface with role=alert (D-M14-29(g))', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData
      .mockResolvedValueOnce(loaded({ people: [tomas] }))
      .mockResolvedValueOnce({ error: 'You need to be logged in to view your settings.' })
    mockedResetDemoAction.mockResolvedValue({ created: 0 })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })
    expect(screen.getByRole('option', { name: 'Tomas' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('You need to be logged in to view your settings.')
    expect(screen.queryByRole('heading', { name: 'Privacy' })).not.toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Tomas' })).not.toBeInTheDocument()
  })

  it('onResetDemo reaches resetDemoAction after the two-step confirm, and onReloaded refetches getSettingsData a second time', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded())
    mockedResetDemoAction.mockResolvedValue({ created: 11 })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(mockedResetDemoAction).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(mockedGetSettingsData).toHaveBeenCalledTimes(2))
  })

  // D-M14-30(a): the "Load demo data" affordance is RESTORED, rendered by SettingsView below
  // ResetPanel — this is the composed page's oracle that it renders and that a click reaches the
  // real onLoaded wiring: loadDemoDataAction (called by LoadDemoDataButton itself, per the
  // accepted exception) then SettingsView's onLoaded={props.onReloaded} bubbles to this page's
  // own onReloaded, which refetches getSettingsData a second time — mirroring the reset test
  // immediately above, the button's other sibling in the same Reset section.
  it('renders "Load demo data" on the composed page, below Reset demo data, and a click reaches loadDemoDataAction and then refetches getSettingsData', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded())
    mockedLoadDemoDataAction.mockResolvedValue({ created: 8 })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(1)

    const resetButton = screen.getByRole('button', { name: 'Reset demo data' })
    const loadButton = screen.getByRole('button', { name: 'Load demo data' })
    // Below Reset demo data in DOM order (D-M14-30(a): "additive next to destructive").
    expect(resetButton.compareDocumentPosition(loadButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await user.click(loadButton)

    expect(mockedLoadDemoDataAction).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(mockedGetSettingsData).toHaveBeenCalledTimes(2))
  })

  // D-M14-29(d)(1): the JSON arm's onTemplatesImported is a deliberate NO-OP — the obvious "any
  // import refreshes" rule would destroy PortabilityPanel's own "✓ Imported N sections." feedback
  // and refetch six collections that never changed. Oracle: after a .json import, the panel's ✓
  // line is STILL on screen and getSettingsData has been called EXACTLY ONCE.
  it('onImportTemplates reaches importTemplatesAction, and onTemplatesImported is a no-op: the ✓ feedback survives and getSettingsData is called only once', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded())
    mockedImportTemplatesAction.mockResolvedValue({ ids: ['tpl-1'] })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(1)

    const json = JSON.stringify([{ title: 'Favorite drink', description: '', sensitive: false, inputs: [{ label: 'Drink', type: 'text' }] }])
    const file = new File([json], 'sections.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Import file'), file)

    expect(await screen.findByText('✓ Imported 1 section.')).toBeInTheDocument()
    expect(mockedImportTemplatesAction).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ title: 'Favorite drink' }),
    ]))

    // Give a wrongly-wired refetch a tick to fire before asserting it never did.
    await new Promise((r) => setTimeout(r, 0))
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(1)
    expect(screen.getByText('✓ Imported 1 section.')).toBeInTheDocument()
  })

  // D-M14-29(d)(2): onImported (vCard/iCal arm) refetches AND surfaces the five-count summary as
  // a role="status" line above SettingsView — nothing else on screen says what the import did.
  // All five counts are DISTINCT (D-M13-16 shape 2: coinciding values would hide a swap).
  it('onApplyImport reaches applyImportAction, and onImported refetches getSettingsData and renders the five-count role=status summary', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded())
    mockedApplyImportAction.mockResolvedValue({
      peopleCreated: 1, peopleMerged: 2, peopleFailed: 3, eventsCreated: 4, eventsFailed: 5,
    })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(1)

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    const file = new File([vcf], 'contacts.vcf', { type: 'text/vcard' })
    await user.upload(screen.getByLabelText('Import file'), file)
    await user.click(await screen.findByRole('button', { name: 'Import' }))

    expect(mockedApplyImportAction).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('status')).toHaveTextContent(
      '✓ Import finished — created 1, merged 2, events added 4, people failed 3, events failed 5.',
    )
    await waitFor(() => expect(mockedGetSettingsData).toHaveBeenCalledTimes(2))
  })

  // D-M14-29(d)(1)'s "does NOTHING" has TWO axes — `reload` (already pinned above) AND
  // `importSummary` (NOT pinned until now). A user who imports contacts (the five-count summary
  // is up) and THEN imports a section-template .json must not silently lose the only report of
  // what the contact import did — the exact harm D-M14-29(d)(1) exists to prevent, in the
  // opposite direction from the no-op's own test.
  it("onTemplatesImported does not clear a summary an EARLIER contact import left on screen", async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded())
    mockedApplyImportAction.mockResolvedValue({
      peopleCreated: 1, peopleMerged: 2, peopleFailed: 3, eventsCreated: 4, eventsFailed: 5,
    })
    mockedImportTemplatesAction.mockResolvedValue({ ids: ['tpl-1'] })

    render(<SettingsPage />)
    // The FIRST SettingsView instance's own heading, held as the remount witness below.
    const seededHeading = await screen.findByRole('heading', { name: 'Privacy' })

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    await user.upload(screen.getByLabelText('Import file'), new File([vcf], 'contacts.vcf', { type: 'text/vcard' }))
    await user.click(await screen.findByRole('button', { name: 'Import' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      '✓ Import finished — created 1, merged 2, events added 4, people failed 3, events failed 5.',
    )
    // T5 review: sync on APPLIED state, not on the loader's CALL COUNT. The count reaches 2 the
    // instant the refetch is ISSUED; cacheRead's tail (openDb + a readwrite transaction — two
    // macrotasks, where pre-M16.1 a resolved loader left a single microtask) still has to run
    // before the page's `.then` fires setLoaded AND setViewKey together (page.tsx:105-109).
    // That deferred bump remounts the keyed SettingsView (page.tsx:141-142) and with it
    // PortabilityPanel, whose `feedback` is per-mount useState — so a remount landing inside the
    // NEXT upload's await window (`file.text()`, then `onImportTemplates`, both before
    // `setFeedback`) delivers the ✓ to a dead instance and the findByText below times out.
    // Waiting for the first instance's heading to DETACH proves the remount has already landed,
    // which closes that window; the second call is then implied, and asserted plainly.
    await waitFor(() => { expect(seededHeading.isConnected).toBe(false) })
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(2)

    const json = JSON.stringify([{ title: 'Favorite drink', description: '', sensitive: false, inputs: [{ label: 'Drink', type: 'text' }] }])
    await user.upload(screen.getByLabelText('Import file'), new File([json], 'sections.json', { type: 'application/json' }))
    expect(await screen.findByText('✓ Imported 1 section.')).toBeInTheDocument()

    // Neither axis of the no-op moved: no third getSettingsData call, and the earlier contact
    // import's summary is still on screen, five counts intact.
    await new Promise((r) => setTimeout(r, 0))
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('status')).toHaveTextContent(
      '✓ Import finished — created 1, merged 2, events added 4, people failed 3, events failed 5.',
    )
  })

  // D-M14-29(d)(2): the summary renders ABOVE SettingsView. SettingsView is a full-height view
  // (four sections), so a summary rendered BELOW it is off-screen for the user who just imported —
  // stated verbatim in the spec, unpinned until now. Uses querySelectorAll's DOCUMENT ORDER rather
  // than a bitwise/position comparator (no new lint suppression needed).
  it('the import summary renders ABOVE SettingsView, not below it', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded())
    mockedApplyImportAction.mockResolvedValue({
      peopleCreated: 1, peopleMerged: 2, peopleFailed: 3, eventsCreated: 4, eventsFailed: 5,
    })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    await user.upload(screen.getByLabelText('Import file'), new File([vcf], 'contacts.vcf', { type: 'text/vcard' }))
    await user.click(await screen.findByRole('button', { name: 'Import' }))
    await screen.findByRole('status')

    const ordered = Array.from(document.querySelectorAll('[role="status"], [data-screen-label="Privacy"]'))
    expect(ordered.map((n) => n.getAttribute('role') ?? 'settings-view')).toEqual(['status', 'settings-view'])
  })
})
