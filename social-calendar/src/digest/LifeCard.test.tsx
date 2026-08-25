import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LifeCard } from './LifeCard'
import type { LifeRow } from '@/src/domain/digest'

// M11 T5 (§12.2, D-M11-9, D-M11-12): the ✦ Recent life events card. `src/digest/**` carries no
// coverage gate (systemic residual N9), so every oracle here is a real behavioural assertion.

describe('LifeCard', () => {
  it('renders the exact header text', () => {
    render(<LifeCard rows={[]} />)
    // Same rationale as WeekCard.test.tsx: read raw textContent, not getByText's normalized
    // match, since the default normalizer would collapse the nbsp+space into one space and hide
    // a missing/wrong nbsp.
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('✦  Recent life events')
  })

  it('given two rows, renders both name and text, in order, with each name and its matching text in the SAME row', () => {
    const rows: LifeRow[] = [
      { key: 'note-1', name: 'Priya', text: 'started at Loop Studio — ask how week one went' },
      { key: 'note-2', name: 'Sam', text: 'you met 5 days ago at the design meetup — follow up while it is warm' },
    ]
    render(<LifeCard rows={rows} />)

    // A test that would still pass if `name` and `text` were swapped between rows is not
    // discriminating (brief §Tests) — so assert on each row element's own text content, not
    // independent getByText calls for name and text.
    const container = screen.getByTestId('life-card-rows')
    const rowEls = container.querySelectorAll('[data-row-key]')
    expect(rowEls).toHaveLength(2)
    expect(rowEls[0].getAttribute('data-row-key')).toBe('note-1')
    expect(rowEls[0].textContent).toBe('Priyastarted at Loop Studio — ask how week one went')
    expect(rowEls[1].getAttribute('data-row-key')).toBe('note-2')
    expect(rowEls[1].textContent).toBe('Samyou met 5 days ago at the design meetup — follow up while it is warm')
  })

  it('given [], renders the exact empty-state string', () => {
    render(<LifeCard rows={[]} />)
    expect(screen.getByText('No recent updates to act on.')).toBeInTheDocument()
  })
})
