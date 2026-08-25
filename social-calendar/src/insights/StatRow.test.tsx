import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { StatRow } from './StatRow'
import { tokens } from '@/src/design/tokens'

// M12 T4 (D-M12-5): the four "at a glance" stat tiles (prototype L999-1016). `src/insights/**`
// carries no coverage gate (systemic residual N9), so every oracle here is a real behavioural
// assertion, hand-verified against a guard-breaking mutation (see the brief's mutation-discipline
// section) rather than coverage-chasing.

// jsdom's CSSOM normalizes a hex color assigned via inline style to `rgb(r, g, b)` form
// (confirmed empirically, and matches the pattern used across the repo's other style-assertion
// tests, e.g. src/ui/surfaces.test.tsx's `toRgb`).
function toRgb(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

const BASE_PROPS = {
  interactionsThisMonth: 14,
  loggingStreakWeeks: 6,
  overdueNow: 3,
  newThisYear: 4,
  now: new Date(2026, 6, 15), // July 15, 2026 (local) — matches the prototype's "July" / "2026"
}

describe('StatRow', () => {
  it('renders each of the four stat values directly under its own label (not swapped with another tile)', () => {
    render(<StatRow {...BASE_PROPS} />)
    // A presence-only check (`getByText('14')` + `getByText('3')` both exist somewhere) would
    // still pass if two tiles' values were swapped — since both strings would still be in the
    // document, just under the wrong label. Reading each label's DOM-adjacent sibling (StatTile
    // renders the value as the label's next sibling) ties each value to its own tile.
    const valueFor = (label: string) => screen.getByText(label).nextElementSibling?.textContent
    expect(valueFor('Interactions · July')).toBe('14')
    expect(valueFor('Logging streak')).toBe('6 weeks')
    expect(valueFor('Overdue now')).toBe('3')
    expect(valueFor('New people · 2026')).toBe('4')
  })

  it('derives the Interactions/New-people labels from `now`, not a hard-coded month/year', () => {
    render(
      <StatRow
        interactionsThisMonth={1}
        loggingStreakWeeks={0}
        overdueNow={0}
        newThisYear={0}
        now={new Date(2025, 11, 1)} // December 1, 2025
      />,
    )
    expect(screen.getByText('Interactions · December')).toBeInTheDocument()
    expect(screen.getByText('New people · 2025')).toBeInTheDocument()
    expect(screen.queryByText('Interactions · July')).not.toBeInTheDocument()
    expect(screen.queryByText('New people · 2026')).not.toBeInTheDocument()
  })

  it('pluralizes the logging streak: 0 weeks, 1 week (singular), 2 weeks', () => {
    const { rerender } = render(<StatRow {...BASE_PROPS} loggingStreakWeeks={0} />)
    expect(screen.getByText('0 weeks')).toBeInTheDocument()

    rerender(<StatRow {...BASE_PROPS} loggingStreakWeeks={1} />)
    expect(screen.getByText('1 week')).toBeInTheDocument()
    expect(screen.queryByText('1 weeks')).not.toBeInTheDocument()

    rerender(<StatRow {...BASE_PROPS} loggingStreakWeeks={2} />)
    expect(screen.getByText('2 weeks')).toBeInTheDocument()
  })

  it('colors each stat value with its designated token', () => {
    render(<StatRow {...BASE_PROPS} />)
    expect(screen.getByText('14').style.color).toBe(toRgb(tokens.text.h1))
    expect(screen.getByText('6 weeks').style.color).toBe(toRgb(tokens.accent.teal))
    expect(screen.getByText('3').style.color).toBe(toRgb(tokens.accent.amber))
    expect(screen.getByText('4').style.color).toBe(toRgb(tokens.accent.indigoBright))
  })
})
