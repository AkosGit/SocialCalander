import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MapList } from './MapList'
import type { PersonDoc } from '@/src/data/schema'

// M8 T5 (§9.2): List mode's rows. Purely presentational — `people` arrives already scoped and
// ordered by the caller (T6), so these tests never assert anything about scope selection itself,
// only about what the component does with whatever array it is handed. Mirrors TaskCard.test.tsx's
// / GiftRow.test.tsx's house pattern for a presentational row component.

function makePerson(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'person-1',
    name: 'Lena Ortiz',
    circleId: 'circle-1',
    city: '',
    country: '',
    hue: 200,
    cadence: { every: 1, unit: 'months' },
    lastContactAt: '2026-01-01T00:00:00.000Z',
    addr: '123 Main St, Springfield',
    lat: 47.07,
    lng: 15.44,
    bday: '',
    tz: null,
    archived: false,
    snoozedUntil: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const NOW = new Date('2026-01-05T00:00:00.000Z')

describe('MapList', () => {
  it('renders one row per person, in the order given', () => {
    const people = [
      makePerson({ $id: 'p-charlie', name: 'Charlie' }),
      makePerson({ $id: 'p-alpha', name: 'Alpha' }),
      makePerson({ $id: 'p-bravo', name: 'Bravo' }),
    ]
    render(<MapList people={people} now={NOW} onOpenPerson={vi.fn()} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(3)
    expect(buttons.map((b) => b.textContent)).toEqual([
      expect.stringContaining('Charlie'),
      expect.stringContaining('Alpha'),
      expect.stringContaining('Bravo'),
    ])
  })

  it('shows name, address and the last-contact stamp for each row', () => {
    const people = [makePerson({ name: 'Nadia Petrov', addr: 'Vinohradská 92, Prague', lastContactAt: '2026-01-03T00:00:00.000Z' })]
    render(<MapList people={people} now={NOW} onOpenPerson={vi.fn()} />)
    expect(screen.getByText('Nadia Petrov')).toBeInTheDocument()
    expect(screen.getByText('Vinohradská 92, Prague')).toBeInTheDocument()
    expect(screen.getByText('2 days ago')).toBeInTheDocument()
  })

  it('shows the em-dash placeholder for an empty address, and still shows name and stamp', () => {
    const people = [makePerson({ name: 'Sam Whitaker', addr: '', lastContactAt: '2026-01-05T00:00:00.000Z' })]
    render(<MapList people={people} now={NOW} onOpenPerson={vi.fn()} />)
    expect(screen.getByText('Sam Whitaker')).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByText('today')).toBeInTheDocument()
  })

  it('calls onOpenPerson with the clicked row\'s own $id, not the first person', async () => {
    const user = userEvent.setup()
    const onOpenPerson = vi.fn()
    const people = [
      makePerson({ $id: 'p-first', name: 'First Person' }),
      makePerson({ $id: 'p-second', name: 'Second Person' }),
    ]
    render(<MapList people={people} now={NOW} onOpenPerson={onOpenPerson} />)
    await user.click(screen.getByText('Second Person'))
    expect(onOpenPerson).toHaveBeenCalledTimes(1)
    expect(onOpenPerson).toHaveBeenCalledWith('p-second')
  })

  it('derives the stamp from the injected now, not the system clock', () => {
    const people = [makePerson({ lastContactAt: '2026-01-01T00:00:00.000Z' })]
    const { rerender } = render(<MapList people={people} now={new Date('2026-01-03T00:00:00.000Z')} onOpenPerson={vi.fn()} />)
    expect(screen.getByText('2 days ago')).toBeInTheDocument()

    rerender(<MapList people={people} now={new Date('2026-01-10T00:00:00.000Z')} onOpenPerson={vi.fn()} />)
    expect(screen.getByText('9 days ago')).toBeInTheDocument()
  })

  it('lists a person with null coordinates too (unlike personPins)', () => {
    const people = [makePerson({ name: 'No Coords Nora', lat: null, lng: null })]
    render(<MapList people={people} now={NOW} onOpenPerson={vi.fn()} />)
    expect(screen.getByText('No Coords Nora')).toBeInTheDocument()
  })

  it('renders the empty-state copy and no rows when people is empty', () => {
    render(<MapList people={[]} now={NOW} onOpenPerson={vi.fn()} />)
    expect(screen.getByText('No people in this scope yet.')).toBeInTheDocument()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})
