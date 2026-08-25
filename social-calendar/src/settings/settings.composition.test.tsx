import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SettingsPage from '@/app/(app)/settings/page'
import {
  getSettingsData, setPrivacySettings, exportVaultAction, exportCalendarAction, applyImportAction,
  importTemplatesAction, setPersonArchived, hardDeletePerson, resetDemoAction,
} from '@/app/(app)/actions'
import type { PersonDoc, CircleDoc, SettingsDoc } from '@/src/data/schema'

// M14 T8 — the milestone's one required cross-task-boundary composition test (Rule #7), mirroring
// the house pattern set by src/capture/capture.composition.test.tsx and
// src/shell/logInteraction.composition.test.tsx: render the REAL page, mock ONLY
// @/app/(app)/actions (plus the DOM-level download seam applyImport/export never reach here so
// it isn't needed) and drive real interactions end to end across task boundaries. Every PIECE is
// already proven correct in isolation: `src/domain/portability.ts`'s own gated suite proves
// parseVCard/planImport (T3/T4); `SettingsView.test.tsx`/`PortabilityPanel.test.tsx`/
// `DeletePersonPanel.test.tsx`/`ResetPanel.test.tsx` prove T7's components against HAND-PASSED
// props; `app/(app)/settings/page.test.tsx` proves T8's OWN mechanics (loading/error/load-once/
// per-effect out-of-order-drop/no-logNonce/each action wired individually). What NONE of those
// isolation suites can prove is the WIRE across all of it AT ONCE: a real file picked in the real
// PortabilityPanel (T7), parsed by the real parseVCard + planImport (T3/T4, NOT mocked — only the
// action/transport boundary is faked, same rule capture.composition.test.tsx states), applied
// through a mocked T5 action, bubbled through T8's page wiring, and landing back on screen through
// the real DeletePersonPanel (T7) after a genuinely deferred second `getSettingsData` resolve —
// D-M14-29(e)'s crux oracle, plus the three DIFFERENT bubbled-callback rules D-M14-29(d) states.
//
// `src/settings/**` carries no coverage gate (systemic residual N9, D-M14-29's own scope note) —
// every oracle below is a real behavioural assertion, not coverage-chasing.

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
}))

const mockedGetSettingsData = vi.mocked(getSettingsData)
const mockedApplyImportAction = vi.mocked(applyImportAction)
const mockedImportTemplatesAction = vi.mocked(importTemplatesAction)
const mockedResetDemoAction = vi.mocked(resetDemoAction)
const mockedSetPrivacySettings = vi.mocked(setPrivacySettings)
// Referenced only so the mock factory's shape matches the real module — this file drives no
// export/archive/hard-delete interaction (those are page.test.tsx's individual-wiring job).
void exportVaultAction
void exportCalendarAction
void setPersonArchived
void hardDeletePerson

function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person', circleId: 'c-work', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '2026-01-01T00:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false,
    snoozedUntil: '', updatedAt: '', ...overrides,
  }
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
// F2: circles must be >=2 members with the circle resolveNewPeopleCircleId(vault.circles) is
// actually required to pick (`New People`, by NAME, not by lowest order) neither first nor
// lowest-order — c-work sits both first AND lowest-order, so a fixture with only c-work could not
// distinguish "the real circle wiring reached resolveNewPeopleCircleId's body" from "any old array
// (or even the wrong collection) was forwarded and happened to have one element".
const circles: CircleDoc[] = [
  { $id: 'c-work', name: 'Work', order: 0 },
  { $id: 'c-new', name: 'New People', order: 5 },
]

type Loaded = {
  settings: SettingsDoc | null
  people: PersonDoc[]
  circles: CircleDoc[]
  sections: import('@/src/data/schema').SectionDoc[]
  events: import('@/src/data/schema').EventDoc[]
  interactions: import('@/src/data/schema').InteractionDoc[]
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

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Settings page — end-to-end wire (Rule #7 composition, D-M14-29)', () => {
  // The crux walk: import (T7 PortabilityPanel + REAL T3/T4 parseVCard/planImport + mocked T5
  // applyImportAction) -> T8's onImported (refetch + role=status summary) -> a person present
  // ONLY in the second getSettingsData result appears in the DeletePersonPanel picker (T7) once —
  // and only once — that second resolve genuinely lands. Then a reset (T7 ResetPanel + mocked T5
  // resetDemoAction) -> T8's onReloaded (refetch + CLEAR the summary) -> the picker reflects the
  // THIRD, freshest roster. All three of D-M14-29(d)'s rules and the (e) crux, in one continuous
  // session, crossing T1 (the widened loader)/T3/T4 (domain, unmocked)/T5 (mocked actions)/T7 (the
  // real panels)/T8 (this page's wiring).
  it('an import surfaces the five-count summary and, once the genuinely-deferred second load lands, the new person appears in the delete-person picker; a later reset clears the summary and swaps in the reset roster', async () => {
    const user = userEvent.setup()
    const postImportLoad = deferred<Loaded>()
    const postResetLoad = deferred<Loaded>()
    mockedGetSettingsData
      .mockResolvedValueOnce(loaded({ people: [tomas] })) // mount
      .mockReturnValueOnce(postImportLoad.promise) // post-import refetch — GENUINELY deferred
      .mockReturnValueOnce(postResetLoad.promise) // post-reset refetch — GENUINELY deferred (F7)
    mockedApplyImportAction.mockResolvedValue({
      peopleCreated: 1, peopleMerged: 2, peopleFailed: 3, eventsCreated: 4, eventsFailed: 5,
    })
    mockedResetDemoAction.mockResolvedValue({ created: 1 })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })
    expect(screen.getByRole('option', { name: 'Tomas' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Pick a REAL .vcf file — PortabilityPanel runs it through the REAL parseVCard + planImport
    // (T3/T4), producing a genuine `create` row for "Bob New" (nobody named Bob exists yet).
    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    await user.upload(screen.getByLabelText('Import file'), new File([vcf], 'contacts.vcf', { type: 'text/vcard' }))
    expect(await screen.findByText('New contact')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Import' }))

    // applyImportAction reached with the REAL plan built by planImport, carrying the real
    // "Bob New" create row (not a hand-built stub).
    expect(mockedApplyImportAction).toHaveBeenCalledTimes(1)
    const passedPlan = mockedApplyImportAction.mock.calls[0][0]
    expect(passedPlan.rows).toHaveLength(1)
    // F2: the real circles collection reached ImportVault, and the created row's circleId is the
    // circle resolveNewPeopleCircleId's BODY actually picked (the NAMED `New People` circle,
    // c-new — neither first nor lowest-order in the fixture above), not a fabricated list and not
    // the wrong collection (`loaded.people`) forwarded on the wire.
    expect(passedPlan.rows[0]).toMatchObject({ kind: 'create', sourceName: 'Bob New', circleId: 'c-new' })

    // The preview modal is gone (it closes itself on a successful apply) and the five-count
    // summary is up — all five counts DISTINCT (D-M13-16 shape 2), and nothing else on screen
    // says what the import did.
    expect(screen.queryByText('Review import')).not.toBeInTheDocument()
    expect(await screen.findByRole('status')).toHaveTextContent(
      '✓ Import finished — created 1, merged 2, events added 4, people failed 3, events failed 5.',
    )
    await waitFor(() => expect(mockedGetSettingsData).toHaveBeenCalledTimes(2))

    // BEFORE the second load resolves, the picker still reflects the FIRST result — genuinely
    // deferred, so this assertion has reach against a remount keyed on the REQUEST rather than the
    // APPLIED result (which would have already re-seeded from the old data by now regardless).
    expect(screen.queryByRole('option', { name: /Bob New/ })).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Tomas' })).toBeInTheDocument()

    // NOW the second load lands, carrying a roster the FIRST result did not contain. M16.1 T5:
    // getSettingsData now runs through cacheRead, which awaits its own IndexedDB write after the
    // loader resolves and before the page's `.then()` (and its viewKey-bump remount) fires — so
    // `await postImportLoad.promise` alone does not prove the remount has landed yet.
    await act(async () => {
      postImportLoad.resolve(loaded({ people: [tomas, person({ $id: 'bob-new', name: 'Bob New' })] }))
      await postImportLoad.promise
    })

    // D-M14-29(e)'s crux: the person present ONLY in the second result is now on screen in the
    // delete-person picker (non-first member — Tomas, the pre-existing person, sits ahead of it).
    await waitFor(() => {
      const picker = screen.getByLabelText('Person') as HTMLSelectElement
      const optionNames = Array.from(picker.options).map((o) => o.textContent)
      expect(optionNames).toEqual(['Tomas', 'Bob New'])
    })

    // Dissent item 3 (brief §6, now measured): the summary line SURVIVES the SettingsView remount
    // that just happened above — it is a sibling OUTSIDE the keyed subtree, not a child of it.
    expect(screen.getByRole('status')).toHaveTextContent(
      '✓ Import finished — created 1, merged 2, events added 4, people failed 3, events failed 5.',
    )

    // Now reset: T7's ResetPanel -> mocked resetDemoAction -> T8's onReloaded, which refetches
    // AND clears the import summary (D-M14-29(d)(3), corrected wave 52: the strongest property
    // measurable is that the clear is NOT GATED ON the refetch it issued — a stale "✓ Import
    // finished" line over a freshly wiped vault would be a false statement about what's on
    // screen). F7: the post-reset load is GENUINELY deferred here, so the clear below is checked
    // WHILE call #3 is still pending — this pins "not gated on the refetch", nothing stronger.
    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(mockedResetDemoAction).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(mockedGetSettingsData).toHaveBeenCalledTimes(3))
    // NOT gated on the refetch: call #3 is still pending (unresolved) right here.
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // M16.1 T5: see the comment above the previous resolve+waitFor pair — cacheRead's own
    // IndexedDB write again means `await postResetLoad.promise` alone does not prove the remount
    // has landed.
    await act(async () => {
      postResetLoad.resolve(loaded({ people: [person({ $id: 'nadia', name: 'Nadia' })] }))
      await postResetLoad.promise
    })

    // The picker now reflects the THIRD, freshest roster — neither Tomas nor Bob New survive a
    // reset that never returned them.
    await waitFor(() => {
      const pickerAfterReset = screen.getByLabelText('Person') as HTMLSelectElement
      expect(Array.from(pickerAfterReset.options).map((o) => o.textContent)).toEqual(['Nadia'])
    })
  })

  // D-M14-29(d)(1): the JSON arm's onTemplatesImported is a deliberate NO-OP, driven here through
  // the REAL parseVaultJson (T3) — not a hand-built ImportPlan — because the JSON arm has no plan
  // at all (D-M14-24/28). Oracle: PortabilityPanel's OWN "✓ Imported N sections." feedback is
  // still on screen (nothing wiped it) and getSettingsData was called EXACTLY ONCE, across the
  // real page + the real panel.
  it('a .json section-template import never refetches: the panel keeps its own ✓ feedback and getSettingsData is called only once', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded())
    mockedImportTemplatesAction.mockResolvedValue({ ids: ['tpl-a', 'tpl-b'] })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(1)

    const json = JSON.stringify([
      { title: 'Travel Plans', description: 'Trips', sensitive: false, inputs: [{ label: 'Upcoming trip', type: 'text' }] },
      { title: 'Pets', description: '', sensitive: false, inputs: [{ label: 'Names', type: 'text' }] },
    ])
    await user.upload(screen.getByLabelText('Import file'), new File([json], 'sections.json', { type: 'application/json' }))

    expect(await screen.findByText('✓ Imported 2 sections.')).toBeInTheDocument()
    expect(mockedImportTemplatesAction).toHaveBeenCalledTimes(1)

    // A wrongly-wired refetch gets a full tick to fire before this asserts it never did.
    await new Promise((r) => setTimeout(r, 0))
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(1)
    expect(screen.getByText('✓ Imported 2 sections.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Privacy' })).toBeInTheDocument()
  })

  // The simplest cross-task wire, driven through the real toggle: T7's SettingsToggles switch ->
  // T8's injected onSetPrivacy -> a mocked T1 setPrivacySettings -> the SERVER's committed
  // response (not an optimistic echo) lands back on the real switch's aria-checked state, entirely
  // inside SettingsView's own seeded-once local state (no page refetch/remount involved at all —
  // proving the two DIFFERENT settings-update paths, toggle vs. import/reset, are independent).
  it('toggling Hide sensitive sections reaches setPrivacySettings and the SERVER-committed value lands back on the real switch', async () => {
    const user = userEvent.setup()
    mockedGetSettingsData.mockResolvedValue(loaded({ settings: settingsDoc({ hideSensitive: true, ai: true }) }))
    mockedSetPrivacySettings.mockResolvedValue({ settings: settingsDoc({ hideSensitive: false }) })

    render(<SettingsPage />)
    await screen.findByRole('heading', { name: 'Privacy' })
    const toggle = screen.getByRole('switch', { name: 'Hide sensitive sections' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    // CR-F2: the TRUE polarity, complementing page.test.tsx's FALSE-polarity assertion — neither
    // direction is fixture-degenerate. `ai: true` here also makes `settings.ai` DIFFER from
    // `hideSensitive: true`'s sibling field only via the toggle response below, not on the initial
    // wire, so this checks the initial `loaded.settings` -> `SettingsView` pass-through directly.
    expect(screen.getByRole('switch', { name: 'AI processing (opt-in)' })).toHaveAttribute('aria-checked', 'true')

    await user.click(toggle)

    expect(mockedSetPrivacySettings).toHaveBeenCalledWith({ hideSensitive: false })
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    // No refetch/remount for a plain toggle — getSettingsData stays at its mount-only call count.
    expect(mockedGetSettingsData).toHaveBeenCalledTimes(1)
  })
})
