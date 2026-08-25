import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PortabilityPanel } from './PortabilityPanel'
import { downloadFile } from '@/src/shell/downloadFile'
import { tokens } from '@/src/design/tokens'
import type { CircleDoc, PersonDoc, SectionDoc, EventDoc, SectionTemplate } from '@/src/data/schema'
import type { ImportPlan } from '@/src/domain/portability'

afterEach(() => {
  vi.clearAllMocks()
})

// M14 T7 (§15.2, D-M14-6, D-M14-20, D-M14-24): the portability panel — export (server string ->
// `downloadFile`, no Blob/anchor dance in this view), the sample-files line (T0 review finding
// 15), and the import file picker (vCard/iCal through the REAL `parseVCard`/`parseICal` +
// `planImport` -> the preview modal; JSON through the REAL `parseVaultJson` straight to
// `onImportTemplates`, per D-M14-24/28 — no plan involved). `src/settings/**` carries no
// coverage gate (N9) — every oracle here is a mutation-proven behavioural assertion.

vi.mock('@/src/shell/downloadFile')

// N2 (D-M14-11/12, wave 47): TWO circles, `New People` deliberately NOT first — so a mutant that
// picks `circles[0]` instead of resolving by NAME (`c-work`, wrongly) is distinguishable from the
// correct pick (`c-new`).
const circles: CircleDoc[] = [
  { $id: 'c-work', name: 'Work', order: 0 },
  { $id: 'c-new', name: 'New People', order: 1 },
]
const people: PersonDoc[] = []

// F4/F6 fixture helpers — this file's other describes deliberately leave `people`/`sections`/
// `events` at `[]` (they test the picker/export/JSON paths, which do not need the vault), but
// F4's fixture below needs real PersonDoc/SectionDoc/EventDoc shapes.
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

function evt(overrides: Partial<EventDoc>): EventDoc {
  return { $id: 'e0', personId: '', title: 'T', date: '2026-07-01', updatedAt: '2026-07-01T12:00:00.000Z', ...overrides }
}

function baseProps(overrides: Partial<Parameters<typeof PortabilityPanel>[0]> = {}) {
  return {
    people, circles, sections: [], events: [],
    onExportVault: vi.fn(),
    onExportCalendar: vi.fn(),
    onApplyImport: vi.fn(),
    onApplied: vi.fn(),
    onImportTemplates: vi.fn(),
    onTemplatesImported: vi.fn(),
    ...overrides,
  }
}

describe('PortabilityPanel — export (F1: routes through ONE confirm modal, D-M14-6/D-M14-7)', () => {
  it('clicking Export everything (.md) opens the confirm modal with D-M14-7\'s copy and calls neither onExportVault nor downloadFile until Confirm', async () => {
    const user = userEvent.setup()
    const onExportVault = vi.fn().mockResolvedValue({ markdown: '# Social Calendar export\n' })
    render(<PortabilityPanel {...baseProps({ onExportVault })} />)

    // N7: the panel's LIVE open/closed guard for the export modal (`exportModal !== null`) has no
    // oracle before this — `{true && (...)}` would render the modal permanently and this would
    // still pass without this assertion.
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Export everything (.md)' }))

    // The mutation-killing oracle: a mutant that fires the download from the BUTTON's own click
    // must die here, before Confirm is ever clicked.
    expect(
      screen.getByText('This file contains everything, including sections you marked sensitive. Treat it like the notebook it is.'),
    ).toBeInTheDocument()
    expect(onExportVault).not.toHaveBeenCalled()
    expect(downloadFile).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Export' }))

    expect(onExportVault).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(downloadFile).toHaveBeenCalledWith(
      'social-calendar-export.md', '# Social Calendar export\n', 'text/markdown;charset=utf-8',
    ))
    // N6: the modal must CLOSE after a successful export — dropping `setExportModal(null)` from
    // `confirmExport`'s `finally` leaves the disclosure up over the page indefinitely.
    await waitFor(() => expect(screen.queryByText(/Treat it like the notebook it is/)).not.toBeInTheDocument())
  })

  it('clicking Export calendar (iCal) opens the confirm modal with its OWN, DIFFERENT copy and calls neither onExportCalendar nor downloadFile until Confirm', async () => {
    const user = userEvent.setup()
    const onExportCalendar = vi.fn().mockResolvedValue({ ics: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n' })
    render(<PortabilityPanel {...baseProps({ onExportCalendar })} />)

    await user.click(screen.getByRole('button', { name: 'Export calendar (iCal)' }))

    expect(screen.getByText("Every person's events — their titles and dates — go into this file.")).toBeInTheDocument()
    expect(screen.queryByText(/Treat it like the notebook it is/)).not.toBeInTheDocument()
    expect(onExportCalendar).not.toHaveBeenCalled()
    expect(downloadFile).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Export' }))

    expect(onExportCalendar).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(downloadFile).toHaveBeenCalledWith(
      'social-calendar.ics', 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', 'text/calendar;charset=utf-8',
    ))
  })

  it('Cancel on the export confirm closes the modal and calls neither the export action nor downloadFile', async () => {
    const user = userEvent.setup()
    const onExportVault = vi.fn()
    render(<PortabilityPanel {...baseProps({ onExportVault })} />)

    await user.click(screen.getByRole('button', { name: 'Export everything (.md)' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onExportVault).not.toHaveBeenCalled()
    expect(downloadFile).not.toHaveBeenCalled()
    expect(screen.queryByText(/Treat it like the notebook it is/)).not.toBeInTheDocument()
  })

  it('a failed vault export shows the server error and never calls downloadFile', async () => {
    const user = userEvent.setup()
    const onExportVault = vi.fn().mockResolvedValue({ error: 'Could not export your data. Please try again.' })
    render(<PortabilityPanel {...baseProps({ onExportVault })} />)

    await user.click(screen.getByRole('button', { name: 'Export everything (.md)' }))
    await user.click(screen.getByRole('button', { name: 'Export' }))

    await waitFor(() => expect(screen.getByText('Could not export your data. Please try again.')).toBeInTheDocument())
    expect(downloadFile).not.toHaveBeenCalled()
  })

  // N-catch: the merged export handler's `catch` ternary (`kind === 'md' ? '…your data' :
  // '…your calendar'`) has no oracle — its two arms swap freely under the whole suite. One test
  // per kind, each pinning its OWN, DIFFERENT copy.
  it('a vault export that THROWS shows the .md-specific error message', async () => {
    const user = userEvent.setup()
    const onExportVault = vi.fn().mockRejectedValue(new Error('boom'))
    render(<PortabilityPanel {...baseProps({ onExportVault })} />)

    await user.click(screen.getByRole('button', { name: 'Export everything (.md)' }))
    await user.click(screen.getByRole('button', { name: 'Export' }))

    await waitFor(() => expect(screen.getByText('Could not export your data. Please try again.')).toBeInTheDocument())
    expect(screen.queryByText('Could not export your calendar. Please try again.')).not.toBeInTheDocument()
  })

  it('a calendar export that THROWS shows the .ics-specific error message', async () => {
    const user = userEvent.setup()
    const onExportCalendar = vi.fn().mockRejectedValue(new Error('boom'))
    render(<PortabilityPanel {...baseProps({ onExportCalendar })} />)

    await user.click(screen.getByRole('button', { name: 'Export calendar (iCal)' }))
    await user.click(screen.getByRole('button', { name: 'Export' }))

    await waitFor(() => expect(screen.getByText('Could not export your calendar. Please try again.')).toBeInTheDocument())
    expect(screen.queryByText('Could not export your data. Please try again.')).not.toBeInTheDocument()
  })

  // C1 (closing review, D-M14-6's "pinned at the WIRING" clause): `ExportModal`'s own suite pins
  // that `pending` disables its buttons, but it renders `ExportModal` directly and cannot see
  // whether THIS panel ever passes it `true` — `pending={exportPending}` -> `pending={false}` at
  // this panel's own call site (`PortabilityPanel.tsx:197`) survived the whole suite. Hold the
  // export action's promise open and observe the disabled buttons THROUGH THE PANEL.
  //
  // DISSENT, measured rather than assumed: the closing review's own proposed fix claims its final
  // assertion (`onExportVault` called exactly once) "pins the re-entrancy guard as well"
  // (`if (exportPending) return`, `PortabilityPanel.tsx:71`). Implemented verbatim and measured:
  // deleting that guard and re-running the WHOLE suite still passes (11 168/11 168) — the guard
  // mutation SURVIVES this test. Reason, verified empirically (a probe test, not a guess): both
  // `Export` and `Cancel` are `disabled={pending}` in `ExportModal.tsx`, `NeuButton` renders a REAL
  // native `disabled` attribute (`src/ui/NeuButton.tsx`), and neither `fireEvent.click` nor
  // `userEvent.click` causes `onClick` to fire on a natively-disabled `<button>` in this repo's
  // jsdom. CORRECTED (spec D-M14-6 wave 50, final review S2): this is REACT DOM's own
  // disabled-interactive-element filter, not jsdom's — a raw `new MouseEvent('click', { bubbles:
  // true })` dispatched at the disabled button IS dispatched by jsdom and DOES bubble to React's
  // delegated root listener, and `onClick` still does not run. The observed behaviour is therefore
  // MORE robust than "jsdom drops the click" would imply, and it still matches real-browser
  // semantics because the filter is React's own, identical in the browser. With Cancel *also*
  // disabled, there is no click-based path left to
  // reach `confirmExport` a second time while `exportPending` is true, and swapping `exportModal`
  // to the OTHER kind via the (always-enabled) outer button re-renders the SAME shared `pending`
  // flag, so that route is blocked too. The guard is genuinely unreachable by any simulated user
  // interaction given today's wiring — the same shape the closing review itself files as residual
  // R5 ("re-entrancy guards ... unpinned across all four panels ... a house-wide shape, not a T7
  // regression"), not something a test-only fix in this file's scope can close without forcing a
  // click through a disabled control (which no real user, and no honest test, can do).
  it('the export modal\'s Export and Cancel buttons are disabled while the export is in flight — wired through the PANEL, not just the modal component (C1)', async () => {
    const user = userEvent.setup()
    let resolveExport!: (v: { markdown: string }) => void
    const onExportVault = vi.fn().mockReturnValue(new Promise<{ markdown: string }>((r) => { resolveExport = r }))
    render(<PortabilityPanel {...baseProps({ onExportVault })} />)

    await user.click(screen.getByRole('button', { name: 'Export everything (.md)' }))
    await user.click(screen.getByRole('button', { name: 'Export' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled())
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()

    resolveExport({ markdown: '# x\n' })

    await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(1))
    expect(onExportVault).toHaveBeenCalledTimes(1)
  })
})

describe('PortabilityPanel — sample files line', () => {
  it('links all three sample files at their /samples/ path (public/** is served at /<path>)', () => {
    render(<PortabilityPanel {...baseProps()} />)
    expect(screen.getByRole('link', { name: /contacts-sample\.vcf/ })).toHaveAttribute('href', '/samples/contacts-sample.vcf')
    expect(screen.getByRole('link', { name: /events-sample\.ics/ })).toHaveAttribute('href', '/samples/events-sample.ics')
    expect(screen.getByRole('link', { name: /sections-sample\.json/ })).toHaveAttribute('href', '/samples/sections-sample.json')
  })
})

describe('PortabilityPanel — import: vCard arm', () => {
  it('picking a .vcf file runs it through the REAL parseVCard + planImport and opens the preview modal', async () => {
    const user = userEvent.setup()
    render(<PortabilityPanel {...baseProps()} />)

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    const file = new File([vcf], 'contacts.vcf', { type: 'text/vcard' })
    await user.upload(screen.getByLabelText('Import file'), file)

    // Empty vault.people -> the real planImport plans a CREATE row for Bob New.
    await waitFor(() => expect(screen.getByText('1 to create, 0 to merge, 0 to skip')).toBeInTheDocument())
    expect(screen.getByText('Bob New')).toBeInTheDocument()
  })

  // F6 (D-M14-11): only the iCal arm's ParseResult.warnings was asserted anywhere in this file —
  // the vCard arm's own warnings had NO oracle. `parseVCard` emits a real, user-facing warning for
  // an unparseable BDAY; silently dropping it means the user imports a contact whose birthday was
  // discarded and is never told.
  it('a vCard entry with an unparseable BDAY renders the vCard-arm parse warning', async () => {
    const user = userEvent.setup()
    render(<PortabilityPanel {...baseProps()} />)

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nBDAY:not-a-date\r\nEND:VCARD\r\n'
    const file = new File([vcf], 'contacts.vcf', { type: 'text/vcard' })
    await user.upload(screen.getByLabelText('Import file'), file)

    await waitFor(() => expect(screen.getByText('1 to create, 0 to merge, 0 to skip')).toBeInTheDocument())
    expect(screen.getByText('Bob New: BDAY "not-a-date" is not a recognised date — dropped')).toBeInTheDocument()
  })

  // F5 (final review §7): `file.name.toLowerCase()` (PortabilityPanel.tsx:105) is deliberate code
  // with no oracle — deleting it survived the whole suite. An UPPERCASE extension (the spelling
  // Windows and many macOS exports produce, e.g. `CONTACTS.VCF`) would then fail every
  // `.endsWith('.vcf')` check and fall through to "Unrecognized file type", silently refusing a
  // legitimate file.
  it('an UPPERCASE .VCF extension still runs through the vCard arm (F5)', async () => {
    const user = userEvent.setup()
    render(<PortabilityPanel {...baseProps()} />)

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    const file = new File([vcf], 'CONTACTS.VCF', { type: 'text/vcard' })
    await user.upload(screen.getByLabelText('Import file'), file)

    await waitFor(() => expect(screen.getByText('1 to create, 0 to merge, 0 to skip')).toBeInTheDocument())
    expect(screen.getByText('Bob New')).toBeInTheDocument()
  })

  // D-M14-30(c) (whole-branch review F3): a .vcf carrying at least one unmatched contact reaches
  // planContactRow's CREATE branch, which calls resolveNewPeopleCircleId — a throw on an EMPTY
  // circles array, reachable via two real, supported degraded states (a failed signup seed; a
  // reset that wipes circles before reseeding). Before the fix this was an unhandled rejection
  // with zero on-screen feedback. Fixture: circles: [] specifically (the module-level `circles`
  // fixture above is non-empty), the exact fixable-cause copy, and NO preview modal opens.
  it('a .vcf import against a ZERO-CIRCLE account shows the specific, fixable-cause message and opens no preview (D-M14-30(c))', async () => {
    const user = userEvent.setup()
    render(<PortabilityPanel {...baseProps({ circles: [] })} />)

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    const file = new File([vcf], 'contacts.vcf', { type: 'text/vcard' })
    await user.upload(screen.getByLabelText('Import file'), file)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your account has no circles yet, so imported contacts have nowhere to go. Load the demo data or add a circle first.',
    )
    expect(screen.queryByText('Review import')).not.toBeInTheDocument()
  })
})

describe('PortabilityPanel — import: iCal arm', () => {
  it('picking a .ics file runs it through the REAL parseICal + planImport, opens the preview, and surfaces the parse warning for the no-separator entry', async () => {
    const user = userEvent.setup()
    render(<PortabilityPanel {...baseProps()} />)

    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'DTSTART;VALUE=DATE:20260910',
      'SUMMARY:Lena — Gallery opening',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'DTSTART;VALUE=DATE:20260920',
      'SUMMARY:Team offsite',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    const file = new File([ics], 'events.ics', { type: 'text/calendar' })
    await user.upload(screen.getByLabelText('Import file'), file)

    // No people in the vault -> "Lena — Gallery opening" resolves to a real IncomingEvent but
    // SKIPS with 'no match'; "Team offsite" has no " — " separator and never becomes an
    // IncomingEvent at all — it surfaces ONLY as a parseICal warning (D-M14-9's SkipReason vs
    // ParseResult.warnings distinction, proven end to end).
    await waitFor(() => expect(screen.getByText('0 to create, 0 to merge, 1 to skip')).toBeInTheDocument())
    expect(screen.getByText('Lena — Gallery opening')).toBeInTheDocument()
    expect(screen.getByText('No matching person found')).toBeInTheDocument()
    expect(screen.getByText(/SUMMARY "Team offsite" has no " — " separator — skipped/)).toBeInTheDocument()
  })

  // D-M14-30(c): unlike the .vcf arm, event import never resolves a circle — planEventRow matches
  // people by first name only, with no `resolveNewPeopleCircleId` call anywhere in its path. A
  // zero-circle account is therefore NOT a fixable-cause precondition for THIS arm, and must not
  // be blocked by the .vcf arm's precheck — the preview modal still opens normally.
  it('a .ics import against a ZERO-CIRCLE account is NOT blocked — circles are irrelevant to event import (D-M14-30(c))', async () => {
    const user = userEvent.setup()
    render(<PortabilityPanel {...baseProps({ circles: [] })} />)

    const ics = [
      'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20260910', 'SUMMARY:Lena — Gallery opening', 'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n')
    const file = new File([ics], 'events.ics', { type: 'text/calendar' })
    await user.upload(screen.getByLabelText('Import file'), file)

    await waitFor(() => expect(screen.getByText('0 to create, 0 to merge, 1 to skip')).toBeInTheDocument())
    expect(screen.queryByText(/no circles yet/)).not.toBeInTheDocument()
  })
})

// F4 (D-M14-9…13): `people`, `sections` and `events` were `[]` in EVERY test in this file —
// untestable by construction (THE FIXTURE RULE shape 3). One populated `ImportVault` — >=3 people
// with the targets NON-TERMINAL, a `Contact` section whose `fields` input carries a target's
// email, and an existing event matching a picked `.ics` line — kills all three
// `people: []` / `sections: []` / `events: []` mutants at `PortabilityPanel.tsx`'s
// `const vault = { people, circles, sections, events }`.
describe('PortabilityPanel — the ImportVault seam actually carries people/sections/events (F4)', () => {
  function populatedFixture() {
    const people: PersonDoc[] = [
      person({ $id: 'p-decoy-ahead', name: 'Adam Ahead' }),
      person({ $id: 'p-target', name: 'Priya Nair' }),
      person({ $id: 'p-email-target', name: 'Dana Fields' }),
      person({ $id: 'p-decoy-behind', name: 'Zoe Behind' }),
    ]
    const sections: SectionDoc[] = [
      section({
        $id: 's-contact', personId: 'p-email-target', title: 'Contact',
        inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'dana@example.com' }] }],
      }),
    ]
    const events: EventDoc[] = [
      evt({ $id: 'ev-existing', personId: 'p-target', title: 'Coffee', date: '2026-09-10' }),
    ]
    return { people, sections, events }
  }

  it('a NAME match (people) and an EMAIL-only match (sections) both plan as MERGE — an empty people or sections array would plan them as CREATE', async () => {
    const user = userEvent.setup()
    const { people, sections, events } = populatedFixture()
    render(<PortabilityPanel {...baseProps({ people, sections, events })} />)

    const vcf = [
      'BEGIN:VCARD', 'FN:Priya Nair', 'ADR:;;Elm Street 5;Vienna;;;Austria', 'END:VCARD',
      'BEGIN:VCARD', 'FN:Someone New', 'EMAIL;TYPE=INTERNET:dana@example.com', 'TEL;TYPE=CELL:+43 555 1234', 'END:VCARD',
    ].join('\r\n')
    const file = new File([vcf], 'contacts.vcf', { type: 'text/vcard' })
    await user.upload(screen.getByLabelText('Import file'), file)

    // Priya Nair matches by NAME (needs `vault.people`); "Someone New" matches ONLY via the
    // Contact section's stored email (needs `vault.sections`) despite a different display name —
    // D-M14-9's "plus vCard email/phone" arm, proven end to end.
    await waitFor(() => expect(screen.getByText('0 to create, 2 to merge, 0 to skip')).toBeInTheDocument())
    expect(screen.getByText('Priya Nair')).toBeInTheDocument()
    expect(screen.getByText('Someone New')).toBeInTheDocument()
  })

  it('an existing event with the same person/title/date plans a DUPLICATE skip — an empty events array would plan it as CREATE', async () => {
    const user = userEvent.setup()
    const { people, sections, events } = populatedFixture()
    render(<PortabilityPanel {...baseProps({ people, sections, events })} />)

    const ics = [
      'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20260910', 'SUMMARY:Priya — Coffee', 'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n')
    const file = new File([ics], 'events.ics', { type: 'text/calendar' })
    await user.upload(screen.getByLabelText('Import file'), file)

    await waitFor(() => expect(screen.getByText('0 to create, 0 to merge, 1 to skip')).toBeInTheDocument())
    expect(screen.getByText('Already on your calendar')).toBeInTheDocument()
  })
})

describe('PortabilityPanel — import: JSON arm (section templates, D-M14-24/28 — no ImportPlan)', () => {
  it('picking a .json file runs it through the REAL parseVaultJson and persists straight through onImportTemplates — no preview modal', async () => {
    const user = userEvent.setup()
    const onImportTemplates = vi.fn().mockResolvedValue({ ids: ['t1', 't2'] })
    const onTemplatesImported = vi.fn()
    render(<PortabilityPanel {...baseProps({ onImportTemplates, onTemplatesImported })} />)

    const json = JSON.stringify([
      { title: 'Travel Plans', description: 'Trips', sensitive: false, inputs: [{ label: 'Upcoming trip', type: 'text' }] },
    ])
    const file = new File([json], 'sections.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Import file'), file)

    await waitFor(() => expect(onImportTemplates).toHaveBeenCalledTimes(1))
    const passed = onImportTemplates.mock.calls[0][0] as SectionTemplate[]
    expect(passed).toHaveLength(1)
    expect(passed[0].title).toBe('Travel Plans')
    expect(onTemplatesImported).toHaveBeenCalledWith(['t1', 't2'])
    expect(screen.queryByText('Review import')).not.toBeInTheDocument()
    // C5 (closing review): NOTHING about any JSON-arm message was pinned before this wave — not
    // even the success feedback's own text. X11: `section${… > 1 ? 's' : ''}` -> always `sections`
    // survived; ONE imported section pins the singular. X12: the success feedback's `ok: true` ->
    // `ok: false` survived (renders the success in the error colour) — asserting the TEAL colour
    // (not `role="alert"`, which both `ok` values render) is the oracle.
    const feedback = screen.getByText('✓ Imported 1 section.')
    expect(feedback).toBeInTheDocument()
    expect(feedback).toHaveStyle({ color: tokens.accent.teal })
    // F6 (final review §7): `e.target.value = ''` (PortabilityPanel.tsx:99) carries its own
    // comment ("Reset the input so picking the SAME file again still fires onChange") with no
    // oracle behind the claim — deleting it survived the whole suite.
    const input = screen.getByLabelText('Import file') as HTMLInputElement
    expect(input.value).toBe('')
    expect(input.files?.length ?? 0).toBe(0)
  })

  // C5 (closing review): X08 — `result.warnings[0] ?? 'No valid section definitions found.'` ->
  // the literal fallback ONLY, dropping the parser's own message. A syntactically VALID JSON file
  // whose one candidate has no inputs takes `importTemplates`'s "no valid section definitions"
  // branch deterministically (unlike a JSON-syntax-error fixture, whose exact wording is V8's own
  // and not this repo's contract — see `portability.test.ts`'s `.startsWith` precedent for the
  // same reason) — `parseVaultJson`'s real `warnings[0]` is `'⚠ No valid section definitions
  // found.'`, which the mutant's plain-text fallback (no `⚠`) cannot produce.
  it('a JSON file with no valid definitions shows the PARSER\'S OWN warning, not a generic fallback (C5)', async () => {
    const user = userEvent.setup()
    const onImportTemplates = vi.fn()
    render(<PortabilityPanel {...baseProps({ onImportTemplates })} />)

    const json = JSON.stringify([{ title: 'Empty Section' }])
    const file = new File([json], 'sections.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Import file'), file)

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('⚠ No valid section definitions found.'))
    expect(onImportTemplates).not.toHaveBeenCalled()
  })

  // F2 (final review §7): C5/X08's fixture (`[{ title: 'Empty Section' }]`) closes the mutant that
  // drops the `⚠`, but `result.warnings[0]` has only two possible values on this branch — the
  // no-definitions sentence above, or the syntax-error sentence below — so a fallback literal that
  // ALSO carries `⚠ No valid section definitions found.` (X08p) survives: the fixture is
  // (near-)invariant under the mutation, so no assertion on it can distinguish "read from the
  // parser" from "hard-coded to match the parser's current wording". This test exercises the OTHER
  // value the branch can take — a genuine JSON syntax error — asserted on the REPO-OWNED
  // `'⚠ Invalid JSON — '` prefix (`sectionTemplates.ts:300`), not on V8's own message text, so it
  // stays engine-version-independent (matching `portability.test.ts`'s own precedent).
  it("a JSON SYNTAX error shows the parser's Invalid JSON message, not the no-definitions fallback (F2)", async () => {
    const user = userEvent.setup()
    const onImportTemplates = vi.fn()
    render(<PortabilityPanel {...baseProps({ onImportTemplates })} />)

    const file = new File(['not json at all'], 'sections.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Import file'), file)

    const alert = await screen.findByRole('alert')
    expect(alert.textContent ?? '').toMatch(/^⚠ Invalid JSON — /)
    expect(onImportTemplates).not.toHaveBeenCalled()
  })

  // D-M14-30(d) (whole-branch review F4): a SUCCESSFUL import must not silently discard its
  // warnings — `parseVaultJson`'s `ImportResult.warnings` "may be non-empty even when ok === true"
  // (sectionTemplates.ts's own doc comment), but before this fix the success path never read
  // `result.warnings` at all. Fixture: TWO DISTINCT warnings (an unknown input type coerced to
  // Text, and a second candidate skipped for having no inputs) alongside one surviving template —
  // `[0]`-only rendering would be indistinguishable from a single-warning fixture, so both strings
  // must be on screen, not just the first.
  it('a successful JSON import with warnings shows BOTH the ✓ line AND every warning, not just warnings[0] (D-M14-30(d))', async () => {
    const user = userEvent.setup()
    const onImportTemplates = vi.fn().mockResolvedValue({ ids: ['t1'] })
    render(<PortabilityPanel {...baseProps({ onImportTemplates })} />)

    const json = JSON.stringify([
      {
        title: 'Travel Plans', description: 'Trips', sensitive: false,
        inputs: [{ label: 'Upcoming trip', type: 'text' }, { label: 'Mood', type: 'colour' }],
      },
      { title: 'Empty Section', inputs: [] },
    ])
    const file = new File([json], 'sections.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Import file'), file)

    expect(await screen.findByText('✓ Imported 1 section.')).toBeInTheDocument()
    expect(onImportTemplates).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Unknown input type "colour" in "Travel Plans" (input 2) — imported as Text.')).toBeInTheDocument()
    expect(screen.getByText('Skipped "Empty Section" — it has no inputs (candidate 2).')).toBeInTheDocument()
  })

  // C5 — X09: `setFeedback({ message: res.error, ok: false })` -> a hard-coded string, so the
  // server's own error is never shown (the exact shape `exportError` already pins for the export
  // arm).
  it('a JSON import whose server call returns an error shows THAT error, not a generic message (C5)', async () => {
    const user = userEvent.setup()
    const onImportTemplates = vi.fn().mockResolvedValue({ error: 'Could not save these section templates right now.' })
    render(<PortabilityPanel {...baseProps({ onImportTemplates })} />)

    const json = JSON.stringify([
      { title: 'Travel Plans', description: 'Trips', sensitive: false, inputs: [{ label: 'Upcoming trip', type: 'text' }] },
    ])
    const file = new File([json], 'sections.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Import file'), file)

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not save these section templates right now.'))
  })

  // C5 — X10: the `catch` copy ('Could not import these sections. Please try again.') -> 'Nope.'
  // survived — nothing throws in this arm anywhere else in the suite.
  it('a JSON import whose server call THROWS shows the JSON-arm-specific catch copy (C5)', async () => {
    const user = userEvent.setup()
    const onImportTemplates = vi.fn().mockRejectedValue(new Error('boom'))
    render(<PortabilityPanel {...baseProps({ onImportTemplates })} />)

    const json = JSON.stringify([
      { title: 'Travel Plans', description: 'Trips', sensitive: false, inputs: [{ label: 'Upcoming trip', type: 'text' }] },
    ])
    const file = new File([json], 'sections.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Import file'), file)

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not import these sections. Please try again.'))
  })
})

describe('PortabilityPanel — import: unrecognized file type', () => {
  // The input's `accept=".vcf,.ics,.json"` is only an OS-picker HINT — a real browser still lets
  // a user override it ("All Files") or drag-and-drop an unfiltered file, so the component must
  // handle it defensively. `userEvent.upload` itself enforces `accept` and silently no-ops on a
  // mismatched file, which would test testing-library's behaviour instead of the component's —
  // `fireEvent.change` bypasses that filter, exactly mirroring the real "All Files" escape hatch.
  it('a .txt file shows an error and opens no preview and calls no import action', async () => {
    const onImportTemplates = vi.fn()
    render(<PortabilityPanel {...baseProps({ onImportTemplates })} />)

    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    const input = screen.getByLabelText('Import file') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [file] })
    fireEvent.change(input)

    const alert = await screen.findByText('Unrecognized file type — pick a .vcf, .ics or .json file.')
    expect(onImportTemplates).not.toHaveBeenCalled()
    expect(screen.queryByText('Review import')).not.toBeInTheDocument()
    // F4 (final review §7): wave 3 pinned the SUCCESS feedback colour (teal, C5/X12) but not its
    // mirror — the ERROR feedback colour (coral). `color: feedback.ok ? tokens.accent.teal :
    // tokens.accent.coral` -> a bare `tokens.accent.teal` survived the whole suite, so every
    // JSON-arm error (including this unrecognised-file-type message) could render in success green.
    expect(alert).toHaveStyle({ color: tokens.accent.coral })
  })
})

describe('PortabilityPanel — preview modal confirm bubbles up', () => {
  it('confirming the vCard import calls onApplyImport with the real plan and, on success, onApplied then closes the modal', async () => {
    const user = userEvent.setup()
    const onApplyImport = vi.fn().mockResolvedValue({ peopleCreated: 1, peopleMerged: 0, peopleFailed: 0, eventsCreated: 0, eventsFailed: 0 })
    const onApplied = vi.fn()
    render(<PortabilityPanel {...baseProps({ onApplyImport, onApplied })} />)

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    const file = new File([vcf], 'contacts.vcf', { type: 'text/vcard' })
    await user.upload(screen.getByLabelText('Import file'), file)
    await waitFor(() => expect(screen.getByText('1 to create, 0 to merge, 0 to skip')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Import' }))

    expect(onApplyImport).toHaveBeenCalledTimes(1)
    // N2 (D-M14-11/12, wave 47): `circleId`'s oracle lives HERE, on `onApplyImport`'s argument —
    // "New People" is deliberately NOT `circles[0]` in this file's fixture, so a mutant that
    // resolves the circle positionally rather than by name is distinguishable.
    const passedPlan = onApplyImport.mock.calls[0][0] as ImportPlan
    expect(passedPlan.rows[0].circleId).toBe('c-new')
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith({ peopleCreated: 1, peopleMerged: 0, peopleFailed: 0, eventsCreated: 0, eventsFailed: 0 }))
    await waitFor(() => expect(screen.queryByText('Review import')).not.toBeInTheDocument())
  })
})

// F1 (final review §7, D-M14-6 waves 48/49): the export modal's `onClose` wiring
// (`PortabilityPanel.tsx:199`) is pinned by the tests above, but the import preview modal's own
// `onClose` wiring (`PortabilityPanel.tsx:213`, `onClose={() => setPreview(null)}`) had NO oracle
// — `onClose={() => {}}` survived the whole 11 168-test suite. Cancel AND the backdrop are both
// wired through this one prop (`ImportPreviewModal.tsx:158,199`), and both go dead under that
// mutant: a user who opens the preview and decides not to import is trapped in it. The existing
// "confirming the vCard import ... closes the modal" test above does not catch this because the
// SUCCESS path closes via `onApplied`'s own `setPreview(null)` (PortabilityPanel.tsx:211), a
// second, independent call — that redundancy is exactly what masks the mutant on the confirm path.
describe('PortabilityPanel — import preview modal close wiring (F1)', () => {
  it('Cancel on the import preview closes it', async () => {
    const user = userEvent.setup()
    render(<PortabilityPanel {...baseProps()} />)

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    await user.upload(screen.getByLabelText('Import file'), new File([vcf], 'contacts.vcf', { type: 'text/vcard' }))
    await waitFor(() => expect(screen.getByText('Review import')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Review import')).not.toBeInTheDocument()
  })

  it('clicking the backdrop closes the import preview', async () => {
    const user = userEvent.setup()
    render(<PortabilityPanel {...baseProps()} />)

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    await user.upload(screen.getByLabelText('Import file'), new File([vcf], 'contacts.vcf', { type: 'text/vcard' }))
    await waitFor(() => expect(screen.getByText('Review import')).toBeInTheDocument())

    await user.click(screen.getByTestId('modal-backdrop'))

    expect(screen.queryByText('Review import')).not.toBeInTheDocument()
  })
})

// F3 (final review §7): the panel's three stale-message clears — `setFeedback(null)` and
// `setExportError('')` at the top of `handleFile`, and `setExportError('')` at the top of
// `confirmExport` — had no oracle each. Each one, deleted, survived the whole suite.
describe('PortabilityPanel — stale message clearing (F3)', () => {
  it('picking a new import file clears a stale import feedback message', async () => {
    render(<PortabilityPanel {...baseProps()} />)

    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    const input = screen.getByLabelText('Import file') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [badFile], configurable: true })
    fireEvent.change(input)
    await waitFor(() => expect(screen.getByText('Unrecognized file type — pick a .vcf, .ics or .json file.')).toBeInTheDocument())

    // Same manually-overridden input (not `userEvent.upload`, which cannot re-target a `files`
    // property that a prior `Object.defineProperty` replaced with a plain array).
    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    const vcfFile = new File([vcf], 'contacts.vcf', { type: 'text/vcard' })
    Object.defineProperty(input, 'files', { value: [vcfFile], configurable: true })
    fireEvent.change(input)

    await waitFor(() => expect(screen.getByText('1 to create, 0 to merge, 0 to skip')).toBeInTheDocument())
    expect(screen.queryByText('Unrecognized file type — pick a .vcf, .ics or .json file.')).not.toBeInTheDocument()
  })

  it('picking an import file clears a stale export error', async () => {
    const user = userEvent.setup()
    const onExportVault = vi.fn().mockResolvedValue({ error: 'Could not export your data. Please try again.' })
    render(<PortabilityPanel {...baseProps({ onExportVault })} />)

    await user.click(screen.getByRole('button', { name: 'Export everything (.md)' }))
    await user.click(screen.getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(screen.getByText('Could not export your data. Please try again.')).toBeInTheDocument())

    const vcf = 'BEGIN:VCARD\r\nFN:Bob New\r\nEND:VCARD\r\n'
    await user.upload(screen.getByLabelText('Import file'), new File([vcf], 'contacts.vcf', { type: 'text/vcard' }))

    await waitFor(() => expect(screen.getByText('1 to create, 0 to merge, 0 to skip')).toBeInTheDocument())
    expect(screen.queryByText('Could not export your data. Please try again.')).not.toBeInTheDocument()
  })

  it('a successful export clears a stale export error from a previous failed attempt', async () => {
    const user = userEvent.setup()
    const onExportVault = vi.fn()
      .mockResolvedValueOnce({ error: 'Could not export your data. Please try again.' })
      .mockResolvedValueOnce({ markdown: '# x\n' })
    render(<PortabilityPanel {...baseProps({ onExportVault })} />)

    await user.click(screen.getByRole('button', { name: 'Export everything (.md)' }))
    await user.click(screen.getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(screen.getByText('Could not export your data. Please try again.')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Export everything (.md)' }))
    await user.click(screen.getByRole('button', { name: 'Export' }))

    await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Could not export your data. Please try again.')).not.toBeInTheDocument()
  })
})
