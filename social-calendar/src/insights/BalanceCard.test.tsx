import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BalanceCard } from './BalanceCard'
import type { BalanceResult } from '@/src/domain/insights'

// M12 T4 (D-M12-12): the circle-balance card (prototype L1045-1061). `src/insights/**` carries
// no coverage gate (systemic residual N9), so every oracle here is a real behavioural assertion,
// hand-verified against a guard-breaking mutation, not coverage-chasing.

const RESULT: BalanceResult = {
  rows: [
    { circleId: 'c-work', name: 'Work', count: 9, pct: 78 },
    { circleId: 'c-family', name: 'Family', count: 3, pct: 21 },
    { circleId: 'c-new', name: 'New People', count: 1, pct: 8 },
  ],
  takeaway: 'Work contacts got 3× more of your time than New People over the last 90 days.',
}

describe('BalanceCard', () => {
  it('renders the header text', () => {
    render(<BalanceCard balance={RESULT} />)
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Balance across circles · last 90 days')
  })

  it('renders each row with its circle name and pluralized interaction count', () => {
    render(<BalanceCard balance={RESULT} />)
    expect(screen.getByText('Work')).toBeInTheDocument()
    expect(screen.getByText('9 interactions')).toBeInTheDocument()
    expect(screen.getByText('Family')).toBeInTheDocument()
    expect(screen.getByText('3 interactions')).toBeInTheDocument()
    expect(screen.getByText('New People')).toBeInTheDocument()
    expect(screen.getByText('1 interaction')).toBeInTheDocument()
    expect(screen.queryByText('1 interactions')).not.toBeInTheDocument()
  })

  it("renders each row's bar at exactly the row's pct width, not just a nonzero bar", () => {
    render(<BalanceCard balance={RESULT} />)
    const rows = screen.getAllByTestId('balance-row')
    const widths = rows.map((row) => {
      const track = row.querySelector('[data-testid="balance-bar-track"]') as HTMLElement
      const fill = track.firstElementChild as HTMLElement
      return fill.style.width
    })
    expect(widths).toEqual(['78%', '21%', '8%'])
  })

  it('renders rows in `balance.rows` order (not re-sorted)', () => {
    render(<BalanceCard balance={RESULT} />)
    const rows = screen.getAllByTestId('balance-row')
    const names = rows.map((row) => row.querySelector('span')?.textContent)
    expect(names).toEqual(['Work', 'Family', 'New People'])
  })

  it('renders `balance.takeaway` verbatim', () => {
    render(<BalanceCard balance={RESULT} />)
    expect(screen.getByText(RESULT.takeaway)).toBeInTheDocument()
  })

  it('renders a different takeaway string when the prop changes (not a hard-coded string)', () => {
    render(<BalanceCard balance={{ rows: [], takeaway: 'Not enough logged interactions yet to compare circles.' }} />)
    expect(screen.getByText('Not enough logged interactions yet to compare circles.')).toBeInTheDocument()
    expect(screen.queryByText(RESULT.takeaway)).not.toBeInTheDocument()
  })

  it('given empty rows, renders no row and does not crash, but still renders the takeaway', () => {
    render(<BalanceCard balance={{ rows: [], takeaway: 'Not enough logged interactions yet to compare circles.' }} />)
    expect(screen.queryAllByTestId('balance-row')).toHaveLength(0)
    expect(screen.getByText('Not enough logged interactions yet to compare circles.')).toBeInTheDocument()
  })
})
