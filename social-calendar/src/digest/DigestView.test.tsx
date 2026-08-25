import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { DigestView, type DigestViewProps } from './DigestView'
import { collect } from '@/src/domain/events'
import { weekDates, fallingBehind, lifeEvents, stillOpen, digestSubtitle } from '@/src/domain/digest'
import { EVERYONE } from '@/src/domain/scope'
import type { PersonDoc, SectionDoc, TaskDoc, CaptureNoteDoc, SettingsDoc } from '@/src/data/schema'

// M11 T7: DigestView's own wiring test — mocks the domain layer (`src/domain/events`'s `collect`
// and `src/domain/digest`'s five derivations) at the exact boundary the brief's four mutation
// checks target, so each of them gets a NAMED, precise, argument-level oracle rather than
// something inferred through the card DOM. `src/digest/**` carries no coverage gate (systemic
// residual N9), so every assertion here is a real, hand-verified behavioural assertion — see
// `.superpowers/sdd/m11-task-T7-report.md` for the mutation transcripts these were checked
// against. The Rule #7 cross-surface proof (real domain + real cards, one interaction moving
// state across surfaces) lives in its own file, `digest.composition.test.tsx`, per the brief —
// this file is deliberately the opposite: domain mocked, wiring isolated.

vi.mock('@/src/domain/events', () => ({ collect: vi.fn(() => []) }))
vi.mock('@/src/domain/digest', () => ({
  weekDates: vi.fn(() => []),
  fallingBehind: vi.fn(() => []),
  lifeEvents: vi.fn(() => []),
  stillOpen: vi.fn(() => []),
  digestSubtitle: vi.fn(() => 'mock subtitle'),
}))

const mockedCollect = vi.mocked(collect)
const mockedWeekDates = vi.mocked(weekDates)
const mockedFallingBehind = vi.mocked(fallingBehind)
const mockedLifeEvents = vi.mocked(lifeEvents)
const mockedStillOpen = vi.mocked(stillOpen)
const mockedDigestSubtitle = vi.mocked(digestSubtitle)

function settings(overrides: Partial<SettingsDoc> = {}): SettingsDoc {
  return {
    $id: 's1', appLock: false, e2eSync: false, hideSensitive: false, ai: false, userTimezone: '',
    digestDay: 'Sunday', digestTime: '18:00', digestDates: true, digestOverdue: true,
    digestLife: true, digestThreads: true, ...overrides,
  }
}

function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function section(overrides: Partial<SectionDoc> & { $id: string }): SectionDoc {
  return {
    personId: 'p0', title: 'Section', description: '', sensitive: false, order: 0,
    inputs: [], updatedAt: '', ...overrides,
  }
}

function task(overrides: Partial<TaskDoc> & { $id: string }): TaskDoc {
  return {
    personId: '', listId: '', title: 'Thread', desc: '', date: '',
    looseEnd: true, done: false, order: 0, updatedAt: '', ...overrides,
  }
}

function note(overrides: Partial<CaptureNoteDoc> & { $id: string }): CaptureNoteDoc {
  return {
    text: 'text', personId: 'p0', state: 'pending', source: 'text', durationSec: 0,
    capturedAt: '', proposal: null, updatedAt: '', ...overrides,
  }
}

const NOW = new Date(2026, 0, 10, 10, 0, 0)

function makeProps(overrides: Partial<DigestViewProps> = {}): DigestViewProps {
  return {
    people: [], sections: [], tasks: [], notes: [], settings: settings(), now: NOW,
    onSetConfig: vi.fn(), onMarkContacted: vi.fn(), onSnooze: vi.fn(), onToggleThread: vi.fn(),
    ...overrides,
  }
}

describe('DigestView wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedCollect.mockReturnValue([])
    mockedWeekDates.mockReturnValue([])
    mockedFallingBehind.mockReturnValue([])
    mockedLifeEvents.mockReturnValue([])
    mockedStillOpen.mockReturnValue([])
    mockedDigestSubtitle.mockReturnValue('mock subtitle')
  })

  // Mutation-check #3 (brief §"Mutation checks"): a non-EVERYONE scope, or feeding `collect`
  // the real `tasks` array instead of `[]`, both fail this ONE assertion — it checks the exact
  // input object AND the exact scope in a single call.
  it('collect() receives EVERYONE and userEvents:[]/tasks:[] — the digest is scope-independent and profile-only (D-M11-3/D-M11-8)', () => {
    const people = [person({ $id: 'p1' })]
    const sections = [section({ $id: 's1' })]
    const tasks = [task({ $id: 't1' })] // non-empty on purpose: a wrongly-threaded `tasks` here
    // would show up in the expected object below and fail the exact match.
    render(<DigestView {...makeProps({ people, sections, tasks })} />)

    expect(mockedCollect).toHaveBeenCalledWith({ userEvents: [], people, sections, tasks: [] }, EVERYONE)
  })

  // Mutation-check #4: a hard-coded `{ hideSensitive: true }` stand-in for `settings` fails this
  // assertion outright (a 1-key object never deep-equals the 12-key `SettingsDoc`), regardless of
  // which `hideSensitive` value the fixture below uses — see the report for why the composition
  // test's own it.each([true, false]) canNOT catch this same mutation (D-M11-1 makes the
  // 'digest' sensitivity arm ignore `hideSensitive` outright, so the two rendered OUTPUTS are
  // identical whether the call site is wired correctly or not; only inspecting the call
  // ARGUMENT, as this test does, can tell the two apart).
  it('weekDates receives collect()\'s own return value, sections, people, the REAL settings object (not a stand-in), and now', () => {
    const collected = [{ key: 'e1' }]
    mockedCollect.mockReturnValue(collected as never)
    const people = [person({ $id: 'p1' })]
    const sections = [section({ $id: 's1' })]
    const s = settings({ hideSensitive: false })
    render(<DigestView {...makeProps({ people, sections, settings: s, now: NOW })} />)

    expect(mockedWeekDates).toHaveBeenCalledWith(collected, sections, people, s, NOW)
  })

  it('fallingBehind receives (people, now)', () => {
    const people = [person({ $id: 'p1' })]
    render(<DigestView {...makeProps({ people, now: NOW })} />)
    expect(mockedFallingBehind).toHaveBeenCalledWith(people, NOW)
  })

  it('lifeEvents receives (notes, people, now)', () => {
    const people = [person({ $id: 'p1' })]
    const notes = [note({ $id: 'n1' })]
    render(<DigestView {...makeProps({ people, notes, now: NOW })} />)
    expect(mockedLifeEvents).toHaveBeenCalledWith(notes, people, NOW)
  })

  it('stillOpen receives (tasks, people)', () => {
    const tasks = [task({ $id: 't1' })]
    const people = [person({ $id: 'p1' })]
    render(<DigestView {...makeProps({ tasks, people })} />)
    expect(mockedStillOpen).toHaveBeenCalledWith(tasks, people)
  })

  // D-M14-14: the useMemo at the stillOpen call site must depend on `people`, not just `tasks` —
  // otherwise an archive/un-archive that changes `people` without touching `tasks` would leave a
  // stale threadRows memo. `tasks` is the SAME reference across both renders (captured once
  // outside), so only a `people`-inclusive dep array re-invokes stillOpen on the second render.
  it('stillOpen re-computes when `people` changes even though the `tasks` reference is unchanged (the useMemo dep includes people)', () => {
    const tasks = [task({ $id: 't1' })]
    const peopleA = [person({ $id: 'p1' })]
    const peopleB = [person({ $id: 'p1', archived: true })]
    const { rerender } = render(<DigestView {...makeProps({ tasks, people: peopleA })} />)
    expect(mockedStillOpen).toHaveBeenCalledWith(tasks, peopleA)
    mockedStillOpen.mockClear()
    rerender(<DigestView {...makeProps({ tasks, people: peopleB })} />)
    expect(mockedStillOpen).toHaveBeenCalledWith(tasks, peopleB)
  })

  it('digestSubtitle receives the current settings object', () => {
    const s = settings({ digestDay: 'Monday' })
    render(<DigestView {...makeProps({ settings: s })} />)
    expect(mockedDigestSubtitle).toHaveBeenCalledWith(s)
    expect(screen.getByText('mock subtitle')).toBeInTheDocument()
  })

  it('settings: null seeds the state from FALLBACK_SETTINGS verbatim (D-M11-14, corrected 2026-08-01)', () => {
    render(<DigestView {...makeProps({ settings: null })} />)
    expect(mockedDigestSubtitle).toHaveBeenCalledWith({
      $id: '', appLock: false, e2eSync: false, hideSensitive: false, ai: false, userTimezone: '',
      digestDay: 'Sunday', digestTime: '18:00', digestDates: true, digestOverdue: true,
      digestLife: true, digestThreads: true,
    })
    // All four digest* fields are true in the fallback, so all four cards mount. Queried by
    // `role: 'heading'` rather than plain text: DigestConfig's own "⏳ Falling behind" TOGGLE
    // CHIP renders the identical words as the FallingBehindCard's heading, so a bare
    // `getByText(/Falling behind/)` would ambiguously match both.
    expect(screen.getByRole('heading', { name: /This week/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Falling behind/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Recent life events/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Still open/ })).toBeInTheDocument()
  })

  // Mutation-check #2 (brief): gating WeekCard on `settings.digestOverdue` instead of
  // `settings.digestDates` fails exactly this assertion — digestDates is false and digestOverdue
  // is true, so the wrong-field gate would keep WeekCard mounted.
  it('digestDates:false hides WeekCard even though digestOverdue is true (each card gates on its OWN field, D-M11-12)', () => {
    const s = settings({ digestDates: false, digestOverdue: true, digestLife: false, digestThreads: false })
    render(<DigestView {...makeProps({ settings: s })} />)
    expect(screen.queryByRole('heading', { name: /This week/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Falling behind/ })).toBeInTheDocument()
  })

  it('digestDates:true renders WeekCard even though every other toggle is false', () => {
    const s = settings({ digestDates: true, digestOverdue: false, digestLife: false, digestThreads: false })
    render(<DigestView {...makeProps({ settings: s })} />)
    expect(screen.getByRole('heading', { name: /This week/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Falling behind/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Recent life events/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Still open/ })).not.toBeInTheDocument()
  })

  it('all four toggles off renders no card at all, just the heading, subtitle and config row', () => {
    const s = settings({ digestDates: false, digestOverdue: false, digestLife: false, digestThreads: false })
    render(<DigestView {...makeProps({ settings: s })} />)
    expect(screen.queryByRole('heading', { name: /This week/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Falling behind/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Recent life events/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Still open/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Weekly digest' })).toBeInTheDocument()
  })
})
