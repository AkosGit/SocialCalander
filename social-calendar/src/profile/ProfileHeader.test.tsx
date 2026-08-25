import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProfileHeader } from './ProfileHeader'
import { useLogModalStore } from '@/src/state/logModalStore'
import { tokens } from '@/src/design/tokens'
import type { PersonDoc } from '@/src/data/schema'

function toRgb(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

// Local, deterministic clock; last-contact inputs built from local midnights so the
// whole-day diff is tz-portable (mirrors cadence.test.ts).
const NOW = new Date(2026, 6, 24, 10, 0, 0) // 24 Jul 2026 10:00 local
function localMidnightDaysAgo(n: number): string {
  return new Date(2026, 6, 24 - n).toISOString()
}

function person(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p-lena',
    name: 'Lena Marchetti',
    circleId: 'family',
    city: 'Berlin',
    country: 'Germany',
    hue: 210,
    cadence: { every: 2, unit: 'weeks' }, // 14-day interval
    lastContactAt: localMidnightDaysAgo(5),
    addr: '',
    lat: null,
    lng: null,
    bday: '',
    tz: null,
    archived: false,
    snoozedUntil: '',
    updatedAt: '',
    ...overrides,
  }
}

describe('ProfileHeader — name + circle chip', () => {
  it('renders the person name and, when circleName is set, an indigo circle chip', () => {
    render(<ProfileHeader person={person()} circleName="Family" now={NOW} />)
    expect(screen.getByText('Lena Marchetti')).toBeInTheDocument()
    const chip = screen.getByText('Family')
    expect(chip.style.color).toBe(toRgb(tokens.accent.indigoBright))
  })

  it('omits the circle chip entirely when circleName is null', () => {
    render(<ProfileHeader person={person()} circleName={null} now={NOW} />)
    expect(screen.queryByText('Family')).not.toBeInTheDocument()
  })
})

describe('ProfileHeader — location chip', () => {
  it('joins city and country with " · "', () => {
    render(<ProfileHeader person={person({ city: 'Berlin', country: 'Germany' })} circleName={null} now={NOW} />)
    expect(screen.getByText('Berlin · Germany')).toBeInTheDocument()
  })

  it('shows just the city when country is blank', () => {
    render(<ProfileHeader person={person({ city: 'Berlin', country: '' })} circleName={null} now={NOW} />)
    expect(screen.getByText('Berlin')).toBeInTheDocument()
  })

  it('shows "—" when both city and country are blank', () => {
    render(<ProfileHeader person={person({ city: '', country: '' })} circleName={null} now={NOW} />)
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})

describe('ProfileHeader — cadence chip', () => {
  it('renders the cadence goal in teal', () => {
    render(<ProfileHeader person={person()} circleName={null} now={NOW} />)
    const chip = screen.getByText('Follow up in 2 weeks')
    expect(chip.style.color).toBe(toRgb(tokens.accent.teal))
  })
})

describe('ProfileHeader — last-contact chip', () => {
  it('is gray with the relative text when NOT overdue', () => {
    // 5 days ago, 14-day cadence → within cadence → gray.
    render(<ProfileHeader person={person()} circleName={null} now={NOW} />)
    const chip = screen.getByText('Last contact 5 days ago')
    expect(chip.style.color).toBe(toRgb(tokens.text.label))
  })

  it('turns amber when overdue', () => {
    // 30 days ago, 14-day cadence → overdue → amber.
    render(<ProfileHeader person={person({ lastContactAt: localMidnightDaysAgo(30) })} circleName={null} now={NOW} />)
    const chip = screen.getByText('Last contact 30 days ago')
    expect(chip.style.color).toBe(toRgb(tokens.accent.amber))
  })
})

describe('ProfileHeader — Log interaction button (T7)', () => {
  beforeEach(() => {
    useLogModalStore.setState({ open: false, personId: undefined })
  })

  it('clicking "Log interaction" opens the log modal preselected to this person', async () => {
    render(<ProfileHeader person={person()} circleName={null} now={NOW} />)
    await userEvent.click(screen.getByRole('button', { name: 'Log interaction' }))
    expect(useLogModalStore.getState().open).toBe(true)
    expect(useLogModalStore.getState().personId).toBe('p-lena')
  })
})

describe('ProfileHeader — local-time chip', () => {
  it('renders a local-time chip when the person has a tz', () => {
    render(<ProfileHeader person={person({ tz: 'UTC' })} circleName={null} now={NOW} />)
    expect(screen.getByText(/there —/)).toBeInTheDocument()
  })

  it('renders no local-time chip when tz is null', () => {
    render(<ProfileHeader person={person({ tz: null })} circleName={null} now={NOW} />)
    expect(screen.queryByText(/there —/)).not.toBeInTheDocument()
  })
})
