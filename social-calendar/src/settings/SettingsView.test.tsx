import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SettingsView } from './SettingsView'
import { downloadFile } from '@/src/shell/downloadFile'
import type { PersonDoc, CircleDoc, SectionDoc, EventDoc, InteractionDoc, SettingsDoc, SectionTemplate } from '@/src/data/schema'
import type { ImportPlan } from '@/src/domain/portability'

// C2 (closing review): five of the six ACTION props at the SettingsView -> PortabilityPanel seam
// (`onExportVault`, `onExportCalendar`, `onImportTemplates`, `onApplied`/`onImported`,
// `onTemplatesImported`) were never examined — the fix wave that closed the four DATA props
// (people/circles/sections/events) never touched these. `downloadFile` is mocked here (mirroring
// PortabilityPanel.test.tsx) so the export tests can assert the real markdown/ics reached it,
// which only happens if `onExportVault`/`onExportCalendar` are the INJECTED props, not a stub.
vi.mock('@/src/shell/downloadFile')

afterEach(() => {
  vi.clearAllMocks()
})

// M14 T7: the Settings view's composition point (mirrors DigestView.tsx/InsightsView.tsx's
// derive-and-compose shape) — assembles SettingsToggles, PortabilityPanel, DeletePersonPanel and
// ResetPanel over the injected data/action props. `src/settings/**` carries no coverage gate
// (N9) — every oracle here is a mutation-proven behavioural assertion.

function makeSettings(overrides: Partial<SettingsDoc> = {}): SettingsDoc {
  return {
    $id: 'settings-1', appLock: true, e2eSync: true, hideSensitive: true, ai: false,
    userTimezone: 'Europe/Vienna', digestDay: 'Sunday', digestTime: '18:00',
    digestDates: true, digestOverdue: true, digestLife: true, digestThreads: true, ...overrides,
  }
}

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '2026-07-01T12:00:00.000Z', addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '',
    updatedAt: '2026-07-01T12:00:00.000Z', ...overrides,
  }
}

function section(overrides: Partial<SectionDoc>): SectionDoc {
  return {
    $id: 's0', personId: '', title: 'T', description: '', sensitive: false, order: 0,
    inputs: [], updatedAt: '2026-07-01T12:00:00.000Z', ...overrides,
  }
}

function interaction(overrides: Partial<InteractionDoc>): InteractionDoc {
  return {
    $id: 'i0', personId: '', type: 'Message', note: '', at: '2026-07-01T12:00:00.000Z',
    updatedAt: '2026-07-01T12:00:00.000Z', ...overrides,
  }
}

function evt(overrides: Partial<EventDoc>): EventDoc {
  return { $id: 'e0', personId: '', title: 'T', date: '2026-07-01', updatedAt: '2026-07-01T12:00:00.000Z', ...overrides }
}

// N2 (D-M14-11/D-M14-12): TWO circles, with `New People` deliberately NOT first — a mutant that
// picks `circles[0]` instead of resolving by NAME would pick `c-work`, distinguishably wrong.
const circles: CircleDoc[] = [
  { $id: 'c-work', name: 'Work', order: 0 },
  { $id: 'c-new', name: 'New People', order: 1 },
]

// F5 (D-M14-19, THE FIXTURE RULE shape 3): `sections`/`events`/`interactions` used to be `[]` in
// EVERY test in this file — untestable by construction, so `SettingsView` could hand
// `DeletePersonPanel` empty arrays (every hard-delete confirm reading "…0 sections, 0 logged
// interactions and 0 events?") or hand `PortabilityPanel` an empty vault, with a green suite.
// Target ('p-target') is NON-TERMINAL among the three people; its counts (2 sections, 4
// interactions, 1 event) are all DIFFERENT from each other AND from both decoys'.
// N1 (D-M14-9's email/phone matching arm): `s2` is a real `Contact` section carrying a stored
// Email pair, so an import whose match can ONLY succeed via `vault.sections` (not `vault.people`)
// is observable end to end when `sections` actually reaches `PortabilityPanel`.
const sections: SectionDoc[] = [
  section({ $id: 's-decoy1', personId: 'p-a' }),
  section({ $id: 's1', personId: 'p-target' }),
  section({
    $id: 's2', personId: 'p-target', title: 'Contact',
    inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'priya@example.com' }] }],
  }),
  section({ $id: 's-decoy2', personId: 'p-z' }),
]
const events: EventDoc[] = [
  evt({ $id: 'ev-decoy1', personId: 'p-a' }),
  evt({ $id: 'ev1', personId: 'p-target', title: 'Coffee', date: '2026-09-10' }),
]
const interactions: InteractionDoc[] = [
  interaction({ $id: 'i-decoy1', personId: 'p-a' }),
  interaction({ $id: 'i1', personId: 'p-target' }),
  interaction({ $id: 'i2', personId: 'p-target' }),
  interaction({ $id: 'i3', personId: 'p-target' }),
  interaction({ $id: 'i4', personId: 'p-target' }),
]

function baseProps(overrides: Partial<Parameters<typeof SettingsView>[0]> = {}) {
  return {
    settings: makeSettings(),
    people: [person({ $id: 'p-a', name: 'Adam Ahead' }), person({ $id: 'p-target', name: 'Priya Nair' }), person({ $id: 'p-z', name: 'Zoe Behind' })],
    circles, sections, events, interactions,
    onSetPrivacy: vi.fn(),
    onExportVault: vi.fn(),
    onExportCalendar: vi.fn(),
    onApplyImport: vi.fn(),
    onImportTemplates: vi.fn(),
    onArchivePerson: vi.fn(),
    onHardDeletePerson: vi.fn(),
    onResetDemo: vi.fn(),
    onImported: vi.fn(),
    onTemplatesImported: vi.fn(),
    onReloaded: vi.fn(),
    ...overrides,
  }
}

describe('SettingsView', () => {
  it('renders the "Privacy" h1 (the h1 the prototype and the pre-existing stub both use)', () => {
    render(<SettingsView {...baseProps()} />)
    expect(screen.getByRole('heading', { name: 'Privacy' })).toBeInTheDocument()
  })

  it('renders SettingsToggles seeded from the real settings prop', () => {
    render(<SettingsView {...baseProps({ settings: makeSettings({ hideSensitive: true, ai: false }) })} />)
    expect(screen.getByRole('switch', { name: 'Hide sensitive sections' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: 'AI processing (opt-in)' })).toHaveAttribute('aria-checked', 'false')
  })

  it('falls back to a read-only literal when settings is null (the SeedNotice state) — a live switch still renders', () => {
    render(<SettingsView {...baseProps({ settings: null })} />)
    // D-M14-5: settings: null passes through as-is; the view falls back to a literal exactly as
    // DigestView's FALLBACK_SETTINGS does, rather than crashing or hiding the toggles.
    expect(screen.getByRole('switch', { name: 'Hide sensitive sections' })).toBeInTheDocument()
  })

  it('toggling a live switch calls onSetPrivacy and re-renders from the SERVER response', async () => {
    const user = userEvent.setup()
    const onSetPrivacy = vi.fn().mockResolvedValue({ settings: makeSettings({ hideSensitive: false, ai: false }) })
    render(<SettingsView {...baseProps({ settings: makeSettings({ hideSensitive: true, ai: false }), onSetPrivacy })} />)

    await user.click(screen.getByRole('switch', { name: 'Hide sensitive sections' }))

    await waitFor(() => expect(screen.getByRole('switch', { name: 'Hide sensitive sections' })).toHaveAttribute('aria-checked', 'false'))
  })

  it('archiving the target person through DeletePersonPanel updates the local person list (the option label gains "(archived)")', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    const archived = { ...props.people[1], archived: true }
    const onArchivePerson = vi.fn().mockResolvedValue({ person: archived })
    render(<SettingsView {...props} onArchivePerson={onArchivePerson} />)

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Archive' }))

    await waitFor(() => expect(screen.getByRole('option', { name: 'Priya Nair (archived)' })).toBeInTheDocument())
  })

  it('hard-deleting the target person removes them from the local picker options', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    const onHardDeletePerson = vi.fn().mockResolvedValue({ ok: true })
    render(<SettingsView {...props} onHardDeletePerson={onHardDeletePerson} />)

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    // F5 (D-M14-19): pins that `sections`/`events`/`interactions` are actually FORWARDED to
    // `DeletePersonPanel` — with an empty-array pass-through (M34) this would read "…0 sections, 0
    // logged interactions and 0 events?" with a green suite.
    expect(screen.getByText('Delete Priya Nair, 2 sections, 4 logged interactions and 1 event? — this cannot be undone')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(screen.queryByRole('option', { name: 'Priya Nair' })).not.toBeInTheDocument())
    expect(screen.getByRole('option', { name: 'Adam Ahead' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Zoe Behind' })).toBeInTheDocument()
  })

  // F5 (D-M14-19): the OTHER half of the empty-pass-through mutant — forcing `people`/`circles`/
  // `sections`/`events` to `[]` on the `PortabilityPanel` call site (M35). An existing event on
  // the target person blocks a duplicate `.ics` import ONLY if `events` actually reaches
  // `PortabilityPanel`'s `ImportVault`.
  it('forwards sections/events (not just people/circles) to PortabilityPanel — an existing event blocks a duplicate .ics import', async () => {
    const user = userEvent.setup()
    render(<SettingsView {...baseProps()} />)

    const ics = [
      'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20260910', 'SUMMARY:Priya — Coffee', 'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n')
    const file = new File([ics], 'events.ics', { type: 'text/calendar' })
    await user.upload(screen.getByLabelText('Import file'), file)

    await waitFor(() => expect(screen.getByText('0 to create, 0 to merge, 1 to skip')).toBeInTheDocument())
    expect(screen.getByText('Already on your calendar')).toBeInTheDocument()
  })

  // N1: `sections={[]}` alone at the PortabilityPanel call site survived the whole suite — the
  // existing forwarding test above only uploads a `.ics`, which never reads `vault.sections`.
  // "Riley Import" matches NONE of the three people by name; the merge can only happen via the
  // stored Contact section's email pair, which requires `sections` to actually reach
  // `PortabilityPanel`. The incoming TEL is a genuinely NEW pair (the stored section has no
  // Phone), so the row plans as a fill-arm MERGE rather than 'nothing to import'.
  it('forwards sections (not just people/circles/events) to PortabilityPanel — an email-only match via a stored Contact section plans a MERGE', async () => {
    const user = userEvent.setup()
    render(<SettingsView {...baseProps()} />)

    const vcf = [
      'BEGIN:VCARD', 'FN:Riley Import', 'EMAIL;TYPE=INTERNET:priya@example.com', 'TEL;TYPE=CELL:+43 555 9999', 'END:VCARD',
    ].join('\r\n')
    const file = new File([vcf], 'contacts.vcf', { type: 'text/vcard' })
    await user.upload(screen.getByLabelText('Import file'), file)

    await waitFor(() => expect(screen.getByText('0 to create, 1 to merge, 0 to skip')).toBeInTheDocument())
    expect(screen.getByText('Riley Import')).toBeInTheDocument()
  })

  // N2 (D-M14-11/12, wave 47): `circleId`'s only observer is the plan handed to `onApplyImport` —
  // `circles={[]}` alone at the PortabilityPanel call site survived the whole suite because
  // nothing here ever imported through SettingsView with a CREATE row. "Bob New" matches nobody,
  // so `resolveNewPeopleCircleId` must run — over a `circles` fixture where `New People` is NOT
  // first, so picking the rule's circle and picking `circles[0]` are distinguishable.
  //
  // C2 (closing review): this test is also extended to assert `onImported` (the injected prop) —
  // not a stub — receives the summary, since `PortabilityPanel`'s `onApplied={props.onImported}`
  // wiring (`onApplied={props.onImported}` -> `() => {}`) survived the whole suite. `onApplied` is
  // called from `PortabilityPanel`'s own `onApplied={(summary) => { onApplied(summary); … }}`
  // wrapper on this exact successful-import path, so one test closes both.
  it('forwards circles (not just people/sections/events) to PortabilityPanel — an imported CREATE row lands in the New People circle, not circles[0] — and bubbles the summary through the INJECTED onImported (C2)', async () => {
    const user = userEvent.setup()
    const summary = { peopleCreated: 1, peopleMerged: 0, peopleFailed: 0, eventsCreated: 0, eventsFailed: 0 }
    const onApplyImport = vi.fn().mockResolvedValue(summary)
    const onImported = vi.fn()
    render(<SettingsView {...baseProps({ onApplyImport, onImported })} />)

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    const file = new File([vcf], 'contacts.vcf', { type: 'text/vcard' })
    await user.upload(screen.getByLabelText('Import file'), file)
    await waitFor(() => expect(screen.getByText('1 to create, 0 to merge, 0 to skip')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Import' }))

    await waitFor(() => expect(onApplyImport).toHaveBeenCalledTimes(1))
    const passedPlan = onApplyImport.mock.calls[0][0] as ImportPlan
    expect(passedPlan.rows[0].circleId).toBe('c-new')
    await waitFor(() => expect(onImported).toHaveBeenCalledWith(summary))
  })

  // C2 (closing review): `onExportVault`/`onExportCalendar` are two of the five action props at
  // the SettingsView -> PortabilityPanel seam with no oracle — stubbing either at the composition
  // point (`onExportVault={props.onExportVault}` -> `() => Promise.resolve({ markdown: 'stub' })`)
  // survived the whole suite, which means D-M14-6's entire export mechanism could be disconnected
  // from the injected server actions with a green suite. `downloadFile` is mocked (module-level,
  // above) so the real markdown/ics reaching it proves the INJECTED action ran, not a stub.
  it('forwards the injected onExportVault to PortabilityPanel — Export everything calls the real action and downloads its markdown (C2)', async () => {
    const user = userEvent.setup()
    const onExportVault = vi.fn().mockResolvedValue({ markdown: '# real export\n' })
    render(<SettingsView {...baseProps({ onExportVault })} />)

    await user.click(screen.getByRole('button', { name: 'Export everything (.md)' }))
    await user.click(screen.getByRole('button', { name: 'Export' }))

    expect(onExportVault).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(downloadFile).toHaveBeenCalledWith(
      'social-calendar-export.md', '# real export\n', 'text/markdown;charset=utf-8',
    ))
  })

  it('forwards the injected onExportCalendar to PortabilityPanel — Export calendar calls the real action and downloads its ics (C2)', async () => {
    const user = userEvent.setup()
    const onExportCalendar = vi.fn().mockResolvedValue({ ics: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n' })
    render(<SettingsView {...baseProps({ onExportCalendar })} />)

    await user.click(screen.getByRole('button', { name: 'Export calendar (iCal)' }))
    await user.click(screen.getByRole('button', { name: 'Export' }))

    expect(onExportCalendar).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(downloadFile).toHaveBeenCalledWith(
      'social-calendar.ics', 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', 'text/calendar;charset=utf-8',
    ))
  })

  // C2 (closing review): `onImportTemplates`/`onTemplatesImported` are the remaining two of the
  // five unpinned action props — both stub mutations at the SettingsView call site
  // (`onImportTemplates={props.onImportTemplates}` -> `() => Promise.resolve({ ids: [] })` and
  // `onTemplatesImported={props.onTemplatesImported}` -> `() => {}`) survived the whole suite. One
  // .json upload, asserting the INJECTED `onImportTemplates` was called and the INJECTED
  // `onTemplatesImported` received exactly the ids it returned, closes both.
  it('forwards the injected onImportTemplates/onTemplatesImported to PortabilityPanel — a JSON import calls the real actions (C2)', async () => {
    const user = userEvent.setup()
    const onImportTemplates = vi.fn().mockResolvedValue({ ids: ['t-real-1'] })
    const onTemplatesImported = vi.fn()
    render(<SettingsView {...baseProps({ onImportTemplates, onTemplatesImported })} />)

    const json = JSON.stringify([
      { title: 'Travel Plans', description: 'Trips', sensitive: false, inputs: [{ label: 'Upcoming trip', type: 'text' }] },
    ])
    const file = new File([json], 'sections.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Import file'), file)

    await waitFor(() => expect(onImportTemplates).toHaveBeenCalledTimes(1))
    const passed = onImportTemplates.mock.calls[0][0] as SectionTemplate[]
    expect(passed[0].title).toBe('Travel Plans')
    expect(onTemplatesImported).toHaveBeenCalledWith(['t-real-1'])
  })

  it('confirming Reset demo data calls onResetDemo and, on success, onReloaded', async () => {
    const user = userEvent.setup()
    const onResetDemo = vi.fn().mockResolvedValue({ created: 9 })
    const onReloaded = vi.fn()
    render(<SettingsView {...baseProps({ onResetDemo, onReloaded })} />)

    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(onResetDemo).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(onReloaded).toHaveBeenCalledTimes(1))
  })
})
