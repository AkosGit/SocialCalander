import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TimelineView } from './TimelineView'
import { EVERYONE } from '@/src/domain/scope'
import { stats, scopeFilter } from '@/src/domain/timeline'
import type { PersonDoc, InteractionDoc } from '@/src/data/schema'

// M4 T6: the global Timeline view (§11). Component computes via the REAL scopeFilter/stats
// (@/src/domain/timeline) — these tests build a small people+interactions fixture across two
// circles plus one archived person, and assert against `scopeFilter`/`stats` output directly
// rather than hard-coding recomputed numbers, so the assertions track the domain fns' contract.

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'family', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-20T00:00:00.000Z', addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function interaction(overrides: Partial<InteractionDoc>): InteractionDoc {
  return {
    $id: 'i0', personId: 'p0', type: 'Call', note: 'Note', at: '2026-07-01T12:00:00.000Z',
    updatedAt: '', ...overrides,
  }
}

const lena = person({ $id: 'p-lena', name: 'Lena Marchetti', circleId: 'family', hue: 210 })
const nadia = person({ $id: 'p-nadia', name: 'Nadia Petrov', circleId: 'family', hue: 40 })
const sam = person({ $id: 'p-sam', name: 'Sam Whitaker', circleId: 'work', hue: 90 })
const nobody = person({ $id: 'p-nobody', name: 'Nobody Yet', circleId: 'work', hue: 10 })
const archivedPerson = person({ $id: 'p-old', name: 'Old Contact', circleId: 'family', archived: true })

const people: PersonDoc[] = [lena, nadia, sam, nobody, archivedPerson]

// newest-first, as getTimelineData (listAll orderDesc('at')) would return them
const iOld = interaction({ $id: 'i-old', personId: 'p-old', at: '2026-07-09T12:00:00.000Z', type: 'Gift', note: 'Sent a gift' })
const iLena1 = interaction({ $id: 'i-lena-1', personId: 'p-lena', at: '2026-07-08T12:00:00.000Z', type: 'Call', note: 'Caught up on her trip' })
const iSam1 = interaction({ $id: 'i-sam-1', personId: 'p-sam', at: '2026-07-05T12:00:00.000Z', type: 'Message', note: 'Sent a quick hello' })
const iNadia1 = interaction({ $id: 'i-nadia-1', personId: 'p-nadia', at: '2026-07-01T12:00:00.000Z', type: 'Video', note: 'Family video chat' })
const iLena2 = interaction({ $id: 'i-lena-2', personId: 'p-lena', at: '2026-06-20T12:00:00.000Z', type: 'In person', note: 'Coffee catch up' })

const interactions: InteractionDoc[] = [iOld, iLena1, iSam1, iNadia1, iLena2]

describe('TimelineView (§11)', () => {
  it('1) Everyone scope: both stat cards match stats(feed); an archived person\'s interaction is excluded', () => {
    render(
      <TimelineView interactions={interactions} people={people} scope={EVERYONE}
        onOpenPerson={vi.fn()} onLog={vi.fn()} />,
    )

    const feed = scopeFilter(interactions, EVERYONE, people)
    const { count, people: peopleReached } = stats(feed)
    expect(count).toBe(4)
    expect(peopleReached).toBe(3)

    expect(screen.getByText('Interactions logged')).toBeInTheDocument()
    expect(screen.getByText(String(count))).toBeInTheDocument()
    expect(screen.getByText('People reached')).toBeInTheDocument()
    expect(screen.getByText(String(peopleReached))).toBeInTheDocument()

    // The archived person's row must not appear at all.
    expect(screen.queryByText('Sent a gift')).not.toBeInTheDocument()
    expect(screen.queryByText('Old Contact')).not.toBeInTheDocument()
  })

  it('2) Circle scope: only that circle\'s interactions render; both stat numbers recompute', () => {
    const circleScope = { kind: 'circle' as const, id: 'family', name: 'Family' }
    render(
      <TimelineView interactions={interactions} people={people} scope={circleScope}
        onOpenPerson={vi.fn()} onLog={vi.fn()} />,
    )

    const feed = scopeFilter(interactions, circleScope, people)
    const { count, people: peopleReached } = stats(feed)
    expect(count).toBe(3) // lena x2 + nadia x1
    expect(peopleReached).toBe(2) // lena, nadia

    expect(screen.getByText(String(count))).toBeInTheDocument()
    expect(screen.getByText(String(peopleReached))).toBeInTheDocument()

    expect(screen.getByText('Caught up on her trip')).toBeInTheDocument()
    expect(screen.getByText('Family video chat')).toBeInTheDocument()
    expect(screen.getByText('Coffee catch up')).toBeInTheDocument()
    // Sam (work circle) must not appear.
    expect(screen.queryByText('Sent a quick hello')).not.toBeInTheDocument()
    expect(screen.queryByText('Sam Whitaker')).not.toBeInTheDocument()
  })

  it('3) Person scope: only that person\'s interactions render', () => {
    const personScope = { kind: 'person' as const, id: 'p-lena', name: 'Lena Marchetti' }
    render(
      <TimelineView interactions={interactions} people={people} scope={personScope}
        onOpenPerson={vi.fn()} onLog={vi.fn()} />,
    )

    expect(screen.getByText('Caught up on her trip')).toBeInTheDocument()
    expect(screen.getByText('Coffee catch up')).toBeInTheDocument()
    expect(screen.queryByText('Family video chat')).not.toBeInTheDocument()
    expect(screen.queryByText('Sent a quick hello')).not.toBeInTheDocument()
  })

  it('4) Empty scoped feed: the §11 empty copy renders and both stat cards still read 0', () => {
    const emptyScope = { kind: 'person' as const, id: 'p-nobody', name: 'Nobody Yet' }
    render(
      <TimelineView interactions={interactions} people={people} scope={emptyScope}
        onOpenPerson={vi.fn()} onLog={vi.fn()} />,
    )

    expect(
      screen.getByText('Nothing logged yet. Hit “Log an interaction” after your next call, coffee or message.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Interactions logged')).toBeInTheDocument()
    expect(screen.getByText('People reached')).toBeInTheDocument()
    expect(screen.getAllByText('0')).toHaveLength(2)
  })

  it('5) Feed row content + order: date chip, name, uppercase type, note; newest-first DOM order', () => {
    render(
      <TimelineView interactions={interactions} people={people} scope={EVERYONE}
        onOpenPerson={vi.fn()} onLog={vi.fn()} />,
    )

    // i-lena-1 is 2026-07-08 → "Jul 8"; i-nadia-1 is 2026-07-01 → "Jul 1".
    expect(screen.getByText('Jul 8')).toBeInTheDocument()
    expect(screen.getByText('Jul 1')).toBeInTheDocument()
    // Lena has two rows in this scope (i-lena-1, i-lena-2); just prove her name renders.
    expect(screen.getAllByText('Lena Marchetti').length).toBeGreaterThan(0)
    expect(screen.getByText('Call')).toBeInTheDocument()
    expect(screen.getByText('Caught up on her trip')).toBeInTheDocument()

    // Newest-first: i-lena-1 (Jul 8) must precede i-nadia-1 (Jul 1) in the DOM.
    const newerNote = screen.getByText('Caught up on her trip')
    const olderNote = screen.getByText('Family video chat')
    expect(newerNote.compareDocumentPosition(olderNote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('6) clicking the avatar/name button calls onOpenPerson once with that PersonDoc', async () => {
    const user = userEvent.setup()
    const onOpenPerson = vi.fn()
    render(
      <TimelineView interactions={interactions} people={people} scope={EVERYONE}
        onOpenPerson={onOpenPerson} onLog={vi.fn()} />,
    )

    // Lena has two rows in this scope (i-lena-1, i-lena-2); either button must resolve to the
    // same PersonDoc, so click the first one.
    await user.click(screen.getAllByRole('button', { name: 'Lena Marchetti' })[0])

    expect(onOpenPerson).toHaveBeenCalledTimes(1)
    expect(onOpenPerson).toHaveBeenCalledWith(lena)
  })

  it('7) clicking "Log an interaction" calls onLog once', async () => {
    const user = userEvent.setup()
    const onLog = vi.fn()
    render(
      <TimelineView interactions={interactions} people={people} scope={EVERYONE}
        onOpenPerson={vi.fn()} onLog={onLog} />,
    )

    await user.click(screen.getByRole('button', { name: /Log an interaction/ }))

    expect(onLog).toHaveBeenCalledTimes(1)
  })
})
