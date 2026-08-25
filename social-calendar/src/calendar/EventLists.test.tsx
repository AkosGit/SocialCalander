import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EventRow, UpcomingList, AgendaList, EventList } from './EventLists'
import { upcoming, evDisplay, type CalEvent } from '@/src/domain/events'
import { EVERYONE } from '@/src/domain/scope'
import type { Scope } from '@/src/domain/scope'
import type { PersonDoc } from '@/src/data/schema'

// M5 T6: EventRow (the shared row) + UpcomingList/AgendaList/EventList (the Split/Agenda/List
// bodies). Tests assert against the real domain fns (upcoming/agenda/eventList/evDisplay), not
// hard-coded output, mirroring the T5 fixture style.

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function calEvent(overrides: Partial<CalEvent>): CalEvent {
  return {
    key: 'k', src: 'added', personId: 'p-lena', title: 'Event', date: '2026-07-15',
    recurring: false, ...overrides,
  }
}

const lena = person({ $id: 'p-lena', name: 'Lena Marchetti' })
const sam = person({ $id: 'p-sam', name: 'Sam Whitaker' })
const people: PersonDoc[] = [lena, sam]
const now = new Date(2026, 6, 12) // 2026-07-12 local

describe('EventRow', () => {
  it('renders the "MMM D" date chip for the RESOLVED date (not the source event.date)', () => {
    const event = calEvent({ date: '2026-07-15' })
    render(<EventRow event={event} date="2026-07-20" scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.getByText('Jul 20')).toBeInTheDocument()
  })

  it('timezone-correctness: a row for 2026-03-01 renders "Mar 1"', () => {
    const event = calEvent({ date: '2026-03-01' })
    render(<EventRow event={event} date="2026-03-01" scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.getByText('Mar 1')).toBeInTheDocument()
  })

  it('title equals evDisplay(event, scope, people)', () => {
    const event = calEvent({ personId: 'p-lena', title: 'Dinner' })
    render(<EventRow event={event} date="2026-07-15" scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.getByText(evDisplay(event, EVERYONE, people))).toBeInTheDocument()
    expect(screen.getByText('Lena — Dinner')).toBeInTheDocument()
  })

  it('title is bare under a person scope (no first-name prefix)', () => {
    const personScope: Scope = { kind: 'person', id: 'p-lena', name: 'Lena Marchetti' }
    const event = calEvent({ personId: 'p-lena', title: 'Dinner' })
    render(<EventRow event={event} date="2026-07-15" scope={personScope} people={people} onPick={vi.fn()} />)
    expect(screen.getByText('Dinner')).toBeInTheDocument()
  })

  it('data-src matches the event source and the tag shows the SRC_LABEL text', () => {
    const event = calEvent({ src: 'profile', personId: 'p-lena', title: 'Birthday', secKey: 's1' })
    render(<EventRow event={event} date="2026-07-15" scope={EVERYONE} people={people} onPick={vi.fn()} />)
    const button = screen.getByRole('button')
    expect(button).toHaveAttribute('data-src', 'profile')
    expect(screen.getByText('From a profile')).toBeInTheDocument()
  })

  it('renders the Added here / Task tags for the other two sources', () => {
    const added = calEvent({ src: 'added', key: 'a' })
    const { unmount } = render(<EventRow event={added} date="2026-07-15" scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.getByText('Added here')).toBeInTheDocument()
    unmount()

    const task = calEvent({ src: 'task', key: 't' })
    render(<EventRow event={task} date="2026-07-15" scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.getByText('Task')).toBeInTheDocument()
  })

  it('clicking fires onPick with the event', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    const event = calEvent({ key: 'unique-1' })
    render(<EventRow event={event} date="2026-07-15" scope={EVERYONE} people={people} onPick={onPick} />)
    await user.click(screen.getByRole('button'))
    expect(onPick).toHaveBeenCalledWith(event)
  })
})

describe('UpcomingList', () => {
  it('renders exactly the rows upcoming(events, now) returns, in that order', () => {
    const events: CalEvent[] = [
      calEvent({ key: 'later', title: 'Later', date: '2026-07-25' }),
      calEvent({ key: 'sooner', title: 'Sooner', date: '2026-07-20' }),
      calEvent({ key: 'past', title: 'PastOne', date: '2026-07-01' }),
    ]
    render(<UpcomingList events={events} now={now} scope={EVERYONE} people={people} onPick={vi.fn()} />)

    const expected = upcoming(events, now)
    expect(expected.map((d) => d.event.key)).toEqual(['sooner', 'later']) // sanity: past excluded, ascending
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(expected.length)
    expected.forEach((d, i) => {
      expect(buttons[i]).toHaveAttribute('data-src', d.event.src)
      expect(buttons[i]).toHaveTextContent(evDisplay(d.event, EVERYONE, people))
    })
  })

  it('a past one-off is absent', () => {
    const events: CalEvent[] = [calEvent({ key: 'past', title: 'PastOne', date: '2020-01-01' })]
    render(<UpcomingList events={events} now={now} scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.queryByText(/PastOne/)).not.toBeInTheDocument()
  })

  it('a recurring date that already passed this year appears at its rolled-forward date', () => {
    const wrapNow = new Date(2026, 11, 25) // 2026-12-25 local — near year-end
    const events: CalEvent[] = [
      calEvent({ key: 'bday', src: 'profile', title: 'Birthday', date: '1994-01-05', recurring: true, secKey: 's1' }),
    ]
    render(<UpcomingList events={events} now={wrapNow} scope={EVERYONE} people={people} onPick={vi.fn()} />)
    const [d] = upcoming(events, wrapNow)
    expect(d.date).toBe('2027-01-05')
    expect(screen.getByText('Jan 5')).toBeInTheDocument()
  })

  it('renders the "Next 30 days" heading', () => {
    render(<UpcomingList events={[]} now={now} scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.getByText('Next 30 days')).toBeInTheDocument()
  })

  it('empty → "Nothing in the next 30 days."', () => {
    render(<UpcomingList events={[]} now={now} scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.getByText('Nothing in the next 30 days.')).toBeInTheDocument()
  })
})

describe('AgendaList', () => {
  it('two events on the same day appear under ONE date card', () => {
    const events: CalEvent[] = [
      calEvent({ key: 'e1', title: 'Coffee', date: '2026-07-14', personId: 'p-lena' }),
      calEvent({ key: 'e2', title: 'Standup', date: '2026-07-14', personId: 'p-sam' }),
    ]
    render(<AgendaList events={events} now={now} scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.getAllByText('14')).toHaveLength(1)
    expect(screen.getByRole('button', { name: /Coffee/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Standup/ })).toBeInTheDocument()
  })

  it('groups render in ascending date order', () => {
    const events: CalEvent[] = [
      calEvent({ key: 'later', title: 'Later', date: '2026-07-25' }),
      calEvent({ key: 'sooner', title: 'Sooner', date: '2026-07-14' }),
    ]
    render(<AgendaList events={events} now={now} scope={EVERYONE} people={people} onPick={vi.fn()} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons[0]).toHaveTextContent('Sooner')
    expect(buttons[1]).toHaveTextContent('Later')
  })

  it('the card shows the right weekday abbreviation and day number', () => {
    const events: CalEvent[] = [calEvent({ key: 'e1', title: 'Coffee', date: '2026-07-14' })]
    render(<AgendaList events={events} now={now} scope={EVERYONE} people={people} onPick={vi.fn()} />)
    // 2026-07-14 is a Tuesday.
    expect(screen.getByText('TUE')).toBeInTheDocument()
    expect(screen.getByText('14')).toBeInTheDocument()
  })

  it('empty → "Nothing in the next month."', () => {
    render(<AgendaList events={[]} now={now} scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.getByText('Nothing in the next month.')).toBeInTheDocument()
  })
})

describe('EventList', () => {
  it('includes a PAST one-off with its past date', () => {
    const events: CalEvent[] = [
      calEvent({ key: 'past', title: 'PastOne', date: '2020-01-01' }),
      calEvent({ key: 'future', title: 'Future', date: '2026-07-20' }),
    ]
    render(<EventList events={events} now={now} scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.getByRole('button', { name: /PastOne/ })).toBeInTheDocument()
  })

  it('renders in ascending date order', () => {
    const events: CalEvent[] = [
      calEvent({ key: 'later', title: 'Later', date: '2026-07-25' }),
      calEvent({ key: 'sooner', title: 'Sooner', date: '2020-01-01' }),
    ]
    render(<EventList events={events} now={now} scope={EVERYONE} people={people} onPick={vi.fn()} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons[0]).toHaveTextContent('Sooner')
    expect(buttons[1]).toHaveTextContent('Later')
  })

  it('empty → "No events in scope yet — add one above."', () => {
    render(<EventList events={[]} now={now} scope={EVERYONE} people={people} onPick={vi.fn()} />)
    expect(screen.getByText('No events in scope yet — add one above.')).toBeInTheDocument()
  })
})
