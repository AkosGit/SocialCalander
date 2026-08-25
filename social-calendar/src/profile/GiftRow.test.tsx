import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GiftRow } from './GiftRow'
import { tokens } from '@/src/design/tokens'
import type { GiftDoc } from '@/src/data/schema'

// M7 T4: the single gift-idea row (§5.6, D-M7-2/3/4). Purely presentational — every persistent
// effect is an injected callback, so these tests drive it entirely through props + user
// interaction, mirroring TaskCard.test.tsx's house pattern. No server actions, no store, no
// domain calls, no clock.

function noop() {}

function makeGift(overrides: Partial<GiftDoc> = {}): GiftDoc {
  return {
    $id: 'gift-1',
    personId: 'person-1',
    title: 'Ceramics book',
    occasion: '',
    sorted: false,
    order: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function baseProps() {
  return {
    gift: makeGift(),
    onToggleSorted: noop,
    onSetOccasion: noop,
    onMarkGiven: noop,
    onRemove: noop,
  }
}

describe('GiftRow — rendering', () => {
  it('renders the title', () => {
    render(<GiftRow {...baseProps()} gift={makeGift({ title: 'Trail-running socks' })} />)
    expect(screen.getByText('Trail-running socks')).toBeInTheDocument()
  })

  it('unsorted: the box has no ✓ and aria-pressed is false', () => {
    render(<GiftRow {...baseProps()} gift={makeGift({ sorted: false })} />)
    const box = screen.getByLabelText('Sorted?')
    expect(box).toHaveAttribute('aria-pressed', 'false')
    expect(box).toHaveTextContent('')
  })

  it('sorted: the box shows ✓, aria-pressed is true, and its colour is tokens.accent.pink', () => {
    render(<GiftRow {...baseProps()} gift={makeGift({ sorted: true })} />)
    const box = screen.getByLabelText('Sorted?')
    expect(box).toHaveAttribute('aria-pressed', 'true')
    expect(box).toHaveTextContent('✓')
    expect(box).toHaveStyle({ color: tokens.accent.pink })
  })

  it('sorted does NOT strike the title through, and the title dims to tokens.text.placeholder (D-M7-3)', () => {
    render(<GiftRow {...baseProps()} gift={makeGift({ sorted: true, title: 'Negroni kit' })} />)
    const title = screen.getByText('Negroni kit')
    expect(title).not.toHaveStyle({ textDecoration: 'line-through' })
    expect(title).toHaveStyle({ color: tokens.text.placeholder })
  })

  it('occasion present → the chip renders "✦ {occasion}" in tokens.accent.pinkText', () => {
    render(<GiftRow {...baseProps()} gift={makeGift({ occasion: 'Birthday · Mar 14' })} />)
    const chip = screen.getByText('✦ Birthday · Mar 14')
    expect(chip).toHaveStyle({ color: tokens.accent.pinkText })
  })

  it('occasion empty → no chip; the + Occasion button is shown instead', () => {
    render(<GiftRow {...baseProps()} gift={makeGift({ occasion: '' })} />)
    expect(screen.queryByText(/^✦/)).not.toBeInTheDocument()
    expect(screen.getByText('+ Occasion')).toBeInTheDocument()
  })
})

describe('GiftRow — interaction', () => {
  it('clicking the box calls onToggleSorted exactly once, and no other callback', async () => {
    const user = userEvent.setup()
    const onToggleSorted = vi.fn()
    const onSetOccasion = vi.fn()
    const onMarkGiven = vi.fn()
    const onRemove = vi.fn()
    render(
      <GiftRow
        {...baseProps()}
        onToggleSorted={onToggleSorted}
        onSetOccasion={onSetOccasion}
        onMarkGiven={onMarkGiven}
        onRemove={onRemove}
      />,
    )
    await user.click(screen.getByLabelText('Sorted?'))
    expect(onToggleSorted).toHaveBeenCalledTimes(1)
    expect(onSetOccasion).not.toHaveBeenCalled()
    expect(onMarkGiven).not.toHaveBeenCalled()
    expect(onRemove).not.toHaveBeenCalled()
  })

  it('clicking Given calls onMarkGiven exactly once', async () => {
    const user = userEvent.setup()
    const onMarkGiven = vi.fn()
    render(<GiftRow {...baseProps()} onMarkGiven={onMarkGiven} />)
    await user.click(screen.getByLabelText('Mark as given'))
    expect(onMarkGiven).toHaveBeenCalledTimes(1)
  })

  it('clicking Remove idea calls onRemove exactly once', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    render(<GiftRow {...baseProps()} onRemove={onRemove} />)
    await user.click(screen.getByLabelText('Remove idea'))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('clicking + Occasion opens the input, seeded empty', async () => {
    const user = userEvent.setup()
    render(<GiftRow {...baseProps()} gift={makeGift({ occasion: '' })} />)
    await user.click(screen.getByText('+ Occasion'))
    const input = screen.getByLabelText('Occasion') as HTMLInputElement
    expect(input).toBeInTheDocument()
    expect(input.value).toBe('')
  })

  it('clicking an existing chip opens the input seeded with the current occasion', async () => {
    const user = userEvent.setup()
    render(<GiftRow {...baseProps()} gift={makeGift({ occasion: 'Birthday' })} />)
    await user.click(screen.getByText('✦ Birthday'))
    const input = screen.getByLabelText('Occasion') as HTMLInputElement
    expect(input.value).toBe('Birthday')
  })

  it('typing then pressing Enter calls onSetOccasion with the trimmed value and closes the editor', async () => {
    const user = userEvent.setup()
    const onSetOccasion = vi.fn()
    render(<GiftRow {...baseProps()} gift={makeGift({ occasion: '' })} onSetOccasion={onSetOccasion} />)
    await user.click(screen.getByText('+ Occasion'))
    const input = screen.getByLabelText('Occasion')
    await user.type(input, '  Housewarming  {Enter}')
    expect(onSetOccasion).toHaveBeenCalledTimes(1)
    expect(onSetOccasion).toHaveBeenCalledWith('Housewarming')
    expect(screen.queryByLabelText('Occasion')).not.toBeInTheDocument()
  })

  it('typing then blurring calls onSetOccasion with the trimmed value and closes the editor', async () => {
    const user = userEvent.setup()
    const onSetOccasion = vi.fn()
    render(<GiftRow {...baseProps()} gift={makeGift({ occasion: '' })} onSetOccasion={onSetOccasion} />)
    await user.click(screen.getByText('+ Occasion'))
    const input = screen.getByLabelText('Occasion')
    await user.type(input, '  Housewarming  ')
    await user.tab()
    expect(onSetOccasion).toHaveBeenCalledTimes(1)
    expect(onSetOccasion).toHaveBeenCalledWith('Housewarming')
    expect(screen.queryByLabelText('Occasion')).not.toBeInTheDocument()
  })

  it('opening the editor and committing an UNCHANGED value calls onSetOccasion zero times', async () => {
    const user = userEvent.setup()
    const onSetOccasion = vi.fn()
    render(<GiftRow {...baseProps()} gift={makeGift({ occasion: 'Birthday' })} onSetOccasion={onSetOccasion} />)
    await user.click(screen.getByText('✦ Birthday'))
    await user.tab()
    expect(onSetOccasion).not.toHaveBeenCalled()
    expect(screen.queryByLabelText('Occasion')).not.toBeInTheDocument()
  })

  it("clearing a non-empty occasion and committing calls onSetOccasion('') (the clear path)", async () => {
    const user = userEvent.setup()
    const onSetOccasion = vi.fn()
    render(<GiftRow {...baseProps()} gift={makeGift({ occasion: 'Birthday' })} onSetOccasion={onSetOccasion} />)
    await user.click(screen.getByText('✦ Birthday'))
    const input = screen.getByLabelText('Occasion')
    await user.clear(input)
    await user.tab()
    expect(onSetOccasion).toHaveBeenCalledTimes(1)
    expect(onSetOccasion).toHaveBeenCalledWith('')
  })
})
