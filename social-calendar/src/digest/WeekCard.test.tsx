import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { WeekCard } from './WeekCard'
import type { WeekRow } from '@/src/domain/digest'

// M11 T5 (§12.2, D-M11-8, D-M11-12): the 🎂 This week card. `src/digest/**` carries no coverage
// gate (systemic residual N9), so every oracle here is a real behavioural assertion, not
// coverage-chasing — see the brief's mutation-discipline section for the four hand-verified
// proofs these oracles are checked against.

function row(day: string, text: string): WeekRow {
  return { date: '2026-08-02', day, text }
}

describe('WeekCard', () => {
  it('renders the exact header text', () => {
    render(<WeekCard rows={[]} />)
    // getByText's default normalizer collapses \s+ (which includes U+00A0) to one space, which
    // would hide a missing/wrong nbsp — read the heading's raw textContent instead so the
    // asserted string is what actually rendered, byte for byte: '🎂 ' + U+00A0 + 'This week'
    // (a literal space, then the prototype's &nbsp;, per the brief).
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('🎂  This week')
  })

  it('given two rows, renders both day and text, in the given array order, with no empty-state string', () => {
    const rows = [row('Sat Aug 2', 'Mira — Birthday'), row('Thu Aug 7', 'Dario — Anniversary')]
    render(<WeekCard rows={rows} />)

    // Order assertion: a test that only checked presence would still pass under a reversed list —
    // this reads the rendered DOM order via textContent, not two independent getByText calls.
    const container = screen.getByTestId('week-card-rows')
    const dayTexts = Array.from(container.querySelectorAll('b')).map((el) => el.textContent)
    expect(dayTexts).toEqual(['Sat Aug 2', 'Thu Aug 7'])

    expect(screen.getByText('Mira — Birthday')).toBeInTheDocument()
    expect(screen.getByText('Dario — Anniversary')).toBeInTheDocument()
    expect(screen.queryByText('No dates in the next 7 days.')).not.toBeInTheDocument()
  })

  it('given [], renders the exact empty-state string and no data rows', () => {
    render(<WeekCard rows={[]} />)
    expect(screen.getByText('No dates in the next 7 days.')).toBeInTheDocument()
    expect(screen.queryByTestId('week-card-rows')).not.toBeInTheDocument()
  })
})
