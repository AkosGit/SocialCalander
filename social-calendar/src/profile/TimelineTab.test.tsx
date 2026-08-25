import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TimelineTab } from './TimelineTab'
import { actualCadence, formatCadenceGoal, status, isOverdue } from '@/src/domain/cadence'
import type { PersonDoc, InteractionDoc } from '@/src/data/schema'

const NOW = new Date(2026, 6, 24, 10, 0, 0) // 24 Jul 2026 10:00 local

function person(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p-lena',
    name: 'Lena Marchetti',
    circleId: 'family',
    city: 'Berlin',
    country: 'Germany',
    hue: 210,
    cadence: { every: 2, unit: 'weeks' },
    lastContactAt: new Date(2026, 6, 19).toISOString(),
    addr: '',
    lat: null,
    lng: null,
    bday: '1990-04-02',
    tz: 'UTC',
    archived: false,
    snoozedUntil: '',
    updatedAt: '',
    ...overrides,
  }
}

function interaction(overrides: Partial<InteractionDoc> = {}): InteractionDoc {
  return {
    $id: 'i-1',
    personId: 'p-lena',
    type: 'Call',
    note: 'Talked about her trip',
    at: '2026-07-08T12:00:00.000Z',
    updatedAt: '',
    ...overrides,
  }
}

describe('TimelineTab — stat cards (§5.5)', () => {
  it('1) renders the 3 stat cards with values computed by the real domain fns', () => {
    const p = person()
    const interactions = [
      interaction({ $id: 'i-1', at: '2026-07-01T12:00:00.000Z' }),
      interaction({ $id: 'i-2', at: '2026-07-08T12:00:00.000Z' }),
    ]
    render(<TimelineTab person={p} interactions={interactions} now={NOW} />)

    expect(screen.getByText('Actual cadence')).toBeInTheDocument()
    expect(screen.getByText(actualCadence(interactions.map((i) => i.at)))).toBeInTheDocument()

    expect(screen.getByText('Goal')).toBeInTheDocument()
    expect(screen.getByText(formatCadenceGoal(p.cadence))).toBeInTheDocument()

    expect(screen.getByText('Status')).toBeInTheDocument()
    const overdue = isOverdue(p.lastContactAt, p.cadence, NOW)
    expect(screen.getByText(status(overdue))).toBeInTheDocument()
  })

  it('2) Status flips: "Drifting" when overdue, "On track" when not', () => {
    const overduePerson = person({
      cadence: { every: 2, unit: 'weeks' },
      lastContactAt: new Date(2026, 5, 1).toISOString(), // ~7 weeks before NOW — well past a 2-week cadence
    })
    const { unmount } = render(<TimelineTab person={overduePerson} interactions={[]} now={NOW} />)
    expect(screen.getByText('Drifting')).toBeInTheDocument()
    unmount()

    const onTrackPerson = person({
      cadence: { every: 2, unit: 'weeks' },
      lastContactAt: NOW.toISOString(), // just now — within cadence
    })
    render(<TimelineTab person={onTrackPerson} interactions={[]} now={NOW} />)
    expect(screen.getByText('On track')).toBeInTheDocument()
  })

  it('3) Actual cadence shows "not enough data" for 0 and for 1 interaction', () => {
    const p = person()
    const { rerender } = render(<TimelineTab person={p} interactions={[]} now={NOW} />)
    expect(screen.getByText('not enough data')).toBeInTheDocument()

    rerender(<TimelineTab person={p} interactions={[interaction()]} now={NOW} />)
    expect(screen.getByText('not enough data')).toBeInTheDocument()
  })
})

describe('TimelineTab — interaction history (§5.5)', () => {
  it('4) renders history rows newest-first with date chip, type, and note', () => {
    // Loader contract: getPersonTimeline returns orderDesc('at') — the component must NOT re-sort,
    // so the newer interaction is passed first here and must render first in the DOM.
    const interactions = [
      interaction({ $id: 'i-newer', at: '2026-07-08T12:00:00.000Z', type: 'Call', note: 'Second: caught up by phone' }),
      interaction({ $id: 'i-older', at: '2026-07-01T12:00:00.000Z', type: 'Message', note: 'First: sent a quick hello' }),
    ]
    render(<TimelineTab person={person()} interactions={interactions} now={NOW} />)

    expect(screen.getByText('Jul 8')).toBeInTheDocument()
    expect(screen.getByText('Jul 1')).toBeInTheDocument()
    expect(screen.getByText('Call')).toBeInTheDocument()
    expect(screen.getByText('Message')).toBeInTheDocument()

    const newerNote = screen.getByText('Second: caught up by phone')
    const olderNote = screen.getByText('First: sent a quick hello')
    expect(newerNote.compareDocumentPosition(olderNote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('5) zero interactions shows the empty-history copy, with the 3 stat cards still present', () => {
    render(<TimelineTab person={person()} interactions={[]} now={NOW} />)

    expect(screen.getByText('Interactions you log will show up here.')).toBeInTheDocument()
    expect(screen.getByText('Actual cadence')).toBeInTheDocument()
    expect(screen.getByText('Goal')).toBeInTheDocument()
    expect(screen.getByText('Status')).toBeInTheDocument()
  })
})
