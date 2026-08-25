import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LocalTimeChip } from './LocalTimeChip'
import { tokens } from '@/src/design/tokens'

// jsdom normalizes inline hex colors to `rgb(r, g, b)`. Mirrors SectionCard.test.tsx.
function toRgb(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

// Inject a fixed `now` + tz='UTC' so the local hour == the UTC hour and the render is
// deterministic (real timers — the 30s live tick never fires within a test).
function at(hourUtc: number, minute = 0): Date {
  const hh = String(hourUtc).padStart(2, '0')
  const mm = String(minute).padStart(2, '0')
  return new Date(`2026-07-12T${hh}:${mm}:00Z`)
}

describe('LocalTimeChip', () => {
  it('renders nothing when tz is null', () => {
    const { container } = render(<LocalTimeChip tz={null} now={at(14)} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('a good hour (14:00) → teal chip reading "14:00 there — good time to call"', () => {
    render(<LocalTimeChip tz="UTC" now={at(14, 32)} />)
    const chip = screen.getByText('14:32 there — good time to call')
    expect(chip.style.color).toBe(toRgb(tokens.accent.teal))
  })

  it('an asleep hour (03:00) → gray chip reading "03:00 there — probably asleep"', () => {
    render(<LocalTimeChip tz="UTC" now={at(3, 10)} />)
    const chip = screen.getByText('03:10 there — probably asleep')
    expect(chip.style.color).toBe(toRgb(tokens.text.label))
  })

  it('an evening asleep hour (22:00) → gray "probably asleep"', () => {
    render(<LocalTimeChip tz="UTC" now={at(22)} />)
    const chip = screen.getByText('22:00 there — probably asleep')
    expect(chip.style.color).toBe(toRgb(tokens.text.label))
  })

  it('boundary hour 9 → good time to call (teal)', () => {
    render(<LocalTimeChip tz="UTC" now={at(9)} />)
    expect(screen.getByText('09:00 there — good time to call').style.color).toBe(toRgb(tokens.accent.teal))
  })

  it('boundary hour 20 → good time to call (teal)', () => {
    render(<LocalTimeChip tz="UTC" now={at(20)} />)
    expect(screen.getByText('20:00 there — good time to call').style.color).toBe(toRgb(tokens.accent.teal))
  })

  it('boundary hour 8 → probably asleep (gray)', () => {
    render(<LocalTimeChip tz="UTC" now={at(8)} />)
    expect(screen.getByText('08:00 there — probably asleep').style.color).toBe(toRgb(tokens.text.label))
  })

  it('boundary hour 21 → probably asleep (gray)', () => {
    render(<LocalTimeChip tz="UTC" now={at(21)} />)
    expect(screen.getByText('21:00 there — probably asleep').style.color).toBe(toRgb(tokens.text.label))
  })
})
