import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { IntroCard } from './IntroCard'
import type { IntroGraph } from '@/src/domain/insights'

// M12 T5 (D-M12-13): the Introductions card (prototype L1062-1077). `src/insights/**` carries no
// coverage gate (systemic residual N9), so every oracle here is a real behavioural assertion,
// hand-verified against a guard-breaking mutation, not coverage-chasing — see the brief's
// mutation-discipline section.

const GRAPH: IntroGraph = {
  line: '3 of 9 people came through someone you already know.',
  pairs: [
    {
      introducerId: 'p-lena', introducerName: 'Lena Marchetti', introducerHue: 210,
      introducedId: 'p-priya', introducedName: 'Priya Nair', introducedHue: 40,
      met: 'Met at a wedding',
    },
    {
      introducerId: 'p-nadia', introducerName: 'Nadia Ostrowski', introducerHue: 90,
      introducedId: 'p-felix', introducedName: 'Felix Grant', introducedHue: 300,
      met: 'Met through work',
    },
  ],
}

describe('IntroCard', () => {
  it('renders `intro.line` verbatim', () => {
    render(<IntroCard intro={GRAPH} onOpenPerson={vi.fn()} />)
    expect(screen.getByText('3 of 9 people came through someone you already know.')).toBeInTheDocument()
  })

  it("a pair renders both firstName labels, the `met` text, and two avatars with correct initials from the FULL name", () => {
    render(<IntroCard intro={GRAPH} onOpenPerson={vi.fn()} />)
    // Visible labels are firstName, not the full name (the full name is reserved for the avatar).
    expect(screen.getByText('Lena')).toBeInTheDocument()
    expect(screen.getByText('Priya')).toBeInTheDocument()
    expect(screen.queryByText('Lena Marchetti')).not.toBeInTheDocument()
    expect(screen.queryByText('Priya Nair')).not.toBeInTheDocument()
    // met text renders verbatim.
    expect(screen.getByText('Met at a wedding')).toBeInTheDocument()
    // Avatar initials are derived from the FULL name (D-M12-13): 'LM' from 'Lena Marchetti' and
    // 'PN' from 'Priya Nair'. A firstName-fed Avatar would render a single letter ('L'/'P')
    // instead, so this is the oracle that guards the full-name contract.
    expect(screen.getByText('LM')).toBeInTheDocument()
    expect(screen.getByText('PN')).toBeInTheDocument()
  })

  it("clicking a pair's row calls onOpenPerson with the INTRODUCED person's id, not the introducer's", async () => {
    const user = userEvent.setup()
    const onOpenPerson = vi.fn()
    render(<IntroCard intro={GRAPH} onOpenPerson={onOpenPerson} />)
    await user.click(screen.getByText('Met at a wedding'))
    expect(onOpenPerson).toHaveBeenCalledTimes(1)
    expect(onOpenPerson).toHaveBeenCalledWith('p-priya')
    expect(onOpenPerson).not.toHaveBeenCalledWith('p-lena')
  })

  it('renders multiple pairs in `intro.pairs` order', () => {
    render(<IntroCard intro={GRAPH} onOpenPerson={vi.fn()} />)
    const rows = screen.getAllByTestId('intro-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain('Lena')
    expect(rows[0].textContent).toContain('Priya')
    expect(rows[1].textContent).toContain('Nadia')
    expect(rows[1].textContent).toContain('Felix')
  })

  // D-M14-17: the tombstone row (introducerId === '') must bypass firstName AND the initials
  // avatar — firstName('a removed contact') === 'a', and initials('a removed contact') === 'AR',
  // neither of which is the honest rendering. Fixture carries the tombstone row ALONGSIDE a live
  // pair (D-M13-16 shape 2), so the special-case cannot swallow the ordinary row too.
  const TOMBSTONE_GRAPH: IntroGraph = {
    line: '2 of 9 people came through someone you already know.',
    pairs: [
      {
        introducerId: '', introducerName: 'a removed contact', introducerHue: 0,
        introducedId: 'p-priya', introducedName: 'Priya Nair', introducedHue: 40,
        met: 'Met at a wedding',
      },
      {
        introducerId: 'p-nadia', introducerName: 'Nadia Ostrowski', introducerHue: 90,
        introducedId: 'p-felix', introducedName: 'Felix Grant', introducedHue: 300,
        met: 'Met through work',
      },
    ],
  }

  it('the tombstone row renders the FULL un-abbreviated introducer name, not firstName', () => {
    render(<IntroCard intro={TOMBSTONE_GRAPH} onOpenPerson={vi.fn()} />)
    expect(screen.getByText('a removed contact')).toBeInTheDocument()
    // firstName('a removed contact') === 'a' — must NOT appear as its own text node.
    expect(screen.queryByText('a')).not.toBeInTheDocument()
  })

  it('the tombstone row renders a neutral "—" placeholder avatar, not initials of "a removed contact"', () => {
    render(<IntroCard intro={TOMBSTONE_GRAPH} onOpenPerson={vi.fn()} />)
    expect(screen.getByText('—')).toBeInTheDocument()
    // initials('a removed contact') === 'AR' — must NOT appear anywhere.
    expect(screen.queryByText('AR')).not.toBeInTheDocument()
  })

  it('the live pair beside the tombstone row is unaffected: still firstName + initials avatar', () => {
    render(<IntroCard intro={TOMBSTONE_GRAPH} onOpenPerson={vi.fn()} />)
    expect(screen.getByText('Nadia')).toBeInTheDocument()
    expect(screen.getByText('NO')).toBeInTheDocument() // initials('Nadia Ostrowski')
  })

  it('given empty pairs, renders the header + line but no row buttons, and does not crash', () => {
    const empty: IntroGraph = { line: '0 of 9 people came through someone you already know.', pairs: [] }
    render(<IntroCard intro={empty} onOpenPerson={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Introductions — who brought whom')
    expect(screen.getByText('0 of 9 people came through someone you already know.')).toBeInTheDocument()
    expect(screen.queryAllByTestId('intro-row')).toHaveLength(0)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})
