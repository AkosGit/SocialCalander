import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StillOpenCard } from './StillOpenCard'
import type { TaskDoc } from '@/src/data/schema'

// M11 T6 (§12.2, D-M11-10, D-M11-12): the ◷ Still open card. Mirrors ThreadsCard.tsx's `toggle`
// exactly (optimistic flip + rollback on error) with an injected `onToggle`, no per-person filter
// (the parent already ran `stillOpen`) and no add input. `src/digest/**` carries no coverage gate
// (systemic residual N9), so every oracle here is a real behavioural assertion.

function task(overrides: Partial<TaskDoc>): TaskDoc {
  return {
    $id: 't1', personId: 'p1', listId: '', title: 'Send Lena the book link', desc: '', date: '',
    looseEnd: true, done: false, order: 0, updatedAt: '', ...overrides,
  }
}

describe('StillOpenCard', () => {
  it('renders the exact header text', () => {
    render(<StillOpenCard rows={[]} onToggle={vi.fn()} />)
    // See FallingBehindCard.test.tsx's identical note — the second gap is U+00A0, not a space.
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('◷  Still open')
  })

  it("renders each thread's title, in the given order", () => {
    const rows = [
      task({ $id: 't1', title: 'Send Lena the book link', order: 0 }),
      task({ $id: 't2', title: 'Ask Sam about the meetup', order: 1 }),
    ]
    render(<StillOpenCard rows={rows} onToggle={vi.fn()} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['Send Lena the book link', 'Ask Sam about the meetup'])
  })

  it('a done thread renders struck-through with aria-pressed="true"', () => {
    const rows = [task({ $id: 't1', title: 'Send Lena the book link', done: true })]
    render(<StillOpenCard rows={rows} onToggle={vi.fn()} />)
    const btn = screen.getByRole('button', { name: 'Send Lena the book link' })
    expect(btn).toHaveAttribute('aria-pressed', 'true')
  })

  it('an active (not done) thread renders with aria-pressed="false"', () => {
    const rows = [task({ $id: 't1', title: 'Send Lena the book link', done: false })]
    render(<StillOpenCard rows={rows} onToggle={vi.fn()} />)
    const btn = screen.getByRole('button', { name: 'Send Lena the book link' })
    expect(btn).toHaveAttribute('aria-pressed', 'false')
  })

  it('toggle: clicking calls onToggle(id, !done) and optimistically flips before the write resolves', async () => {
    const user = userEvent.setup()
    let resolveToggle: (v: { ok: true } | { error: string }) => void = () => {}
    const pendingPromise = new Promise<{ ok: true } | { error: string }>((res) => { resolveToggle = res })
    const onToggle = vi.fn().mockReturnValue(pendingPromise)
    const rows = [task({ $id: 't1', title: 'Send Lena the book link', done: false })]
    render(<StillOpenCard rows={rows} onToggle={onToggle} />)

    const btn = screen.getByRole('button', { name: 'Send Lena the book link' })
    await user.click(btn)

    expect(onToggle).toHaveBeenCalledWith('t1', true)
    // optimistic: flipped to pressed BEFORE the write resolves
    expect(btn).toHaveAttribute('aria-pressed', 'true')

    resolveToggle({ ok: true })
    await screen.findByRole('button', { name: 'Send Lena the book link' })
    expect(btn).toHaveAttribute('aria-pressed', 'true')
  })

  it('toggle: on {error} it rolls back to the prior state and shows the error', async () => {
    const user = userEvent.setup()
    const onToggle = vi.fn().mockResolvedValue({ error: 'Could not update this thread. Please try again.' })
    const rows = [task({ $id: 't1', title: 'Send Lena the book link', done: false })]
    render(<StillOpenCard rows={rows} onToggle={onToggle} />)

    const btn = screen.getByRole('button', { name: 'Send Lena the book link' })
    await user.click(btn)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update this thread. Please try again.')
    expect(btn).toHaveAttribute('aria-pressed', 'false')
  })

  it('does NOT filter out done threads — a card seeded with a done thread still renders it, struck through', () => {
    const rows = [
      task({ $id: 't1', title: 'Send Lena the book link', done: false }),
      task({ $id: 't2', title: 'Ask Sam about the meetup', done: true }),
    ]
    render(<StillOpenCard rows={rows} onToggle={vi.fn()} />)
    const doneBtn = screen.getByRole('button', { name: 'Ask Sam about the meetup' })
    expect(doneBtn).toBeInTheDocument()
    expect(doneBtn).toHaveAttribute('aria-pressed', 'true')
  })

  it('empty: rows: [] shows the exact empty-state string', () => {
    render(<StillOpenCard rows={[]} onToggle={vi.fn()} />)
    expect(screen.getByText('No open threads right now.')).toBeInTheDocument()
  })
})
