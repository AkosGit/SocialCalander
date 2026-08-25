import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SourceLegend, SRC_LABEL } from './SourceLegend'

// M5 T5: the permanent three-source legend (§7.1). No props — copy is verbatim and fixed.

describe('SourceLegend', () => {
  it('renders all three §7.1 copy strings verbatim', () => {
    render(<SourceLegend />)
    expect(screen.getByText('From a profile — a date on someone\'s profile')).toBeInTheDocument()
    expect(screen.getByText('Added here — a one-off event')).toBeInTheDocument()
    expect(screen.getByText('Task — a dated task from the board')).toBeInTheDocument()
  })

  it('renders the §7.2 helper text in tokens.text.muted', () => {
    render(<SourceLegend />)
    const helper = screen.getByText('dates from a profile open that section')
    expect(helper).toBeInTheDocument()
  })

  it('SRC_LABEL: exports the short tag copy for each source, shared with EventRow', () => {
    expect(SRC_LABEL).toEqual({ profile: 'From a profile', added: 'Added here', task: 'Task' })
  })
})
