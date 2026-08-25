import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NewListPanel } from './NewListPanel'
import type { TaskListDoc } from '@/src/data/schema'

// M6 T5: the trailing "New list" panel (§8.1). Purely presentational — validates by calling the
// real addList(lists, name) from src/domain/tasks and rendering its returned message verbatim;
// it does not persist anything and does not hold the board's list array.

function makeList(overrides: Partial<TaskListDoc> = {}): TaskListDoc {
  return { $id: 'list-1', name: 'To do', order: 0, updatedAt: '2026-01-01T00:00:00.000Z', ...overrides }
}

describe('NewListPanel — CTA enablement', () => {
  it('+ Add list is disabled while the input is empty', () => {
    render(<NewListPanel lists={[]} onAdd={vi.fn()} />)
    expect(screen.getByText('+ Add list')).toBeDisabled()
  })

  it('+ Add list is disabled while the input holds only whitespace', async () => {
    const user = userEvent.setup()
    render(<NewListPanel lists={[]} onAdd={vi.fn()} />)
    await user.type(screen.getByLabelText('New list name'), '   ')
    expect(screen.getByText('+ Add list')).toBeDisabled()
  })

  it('+ Add list is enabled once a non-empty name is typed', async () => {
    const user = userEvent.setup()
    render(<NewListPanel lists={[]} onAdd={vi.fn()} />)
    await user.type(screen.getByLabelText('New list name'), 'Blocked')
    expect(screen.getByText('+ Add list')).not.toBeDisabled()
  })
})

describe('NewListPanel — placeholder', () => {
  it('has the exact placeholder text', () => {
    render(<NewListPanel lists={[]} onAdd={vi.fn()} />)
    expect(screen.getByPlaceholderText('e.g. Blocked, Waiting…')).toBeInTheDocument()
  })
})

describe('NewListPanel — submit success', () => {
  it('clicking + Add list with a valid name calls onAdd with the trimmed name and clears the input', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<NewListPanel lists={[]} onAdd={onAdd} />)
    const input = screen.getByLabelText('New list name') as HTMLInputElement
    await user.type(input, '  Blocked  ')
    await user.click(screen.getByText('+ Add list'))
    expect(onAdd).toHaveBeenCalledWith('Blocked')
    expect(input.value).toBe('')
  })

  it('pressing Enter in the input submits the same way the button does', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<NewListPanel lists={[]} onAdd={onAdd} />)
    const input = screen.getByLabelText('New list name') as HTMLInputElement
    await user.type(input, 'Waiting{Enter}')
    expect(onAdd).toHaveBeenCalledWith('Waiting')
    expect(input.value).toBe('')
  })
})

describe('NewListPanel — validation (delegates to addList)', () => {
  it('a duplicate name differing only in case renders role="alert" carrying addList\'s message, keeps the typed text, and does not call onAdd', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    const lists = [makeList({ name: 'Blocked' })]
    render(<NewListPanel lists={lists} onAdd={onAdd} />)
    const input = screen.getByLabelText('New list name') as HTMLInputElement
    await user.type(input, 'blocked')
    await user.click(screen.getByText('+ Add list'))
    expect(screen.getByRole('alert')).toHaveTextContent('That list already exists.')
    expect(input.value).toBe('blocked')
    expect(onAdd).not.toHaveBeenCalled()
  })

  it('a successful add after a rejected one clears the alert', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    const lists = [makeList({ name: 'Blocked' })]
    render(<NewListPanel lists={lists} onAdd={onAdd} />)
    const input = screen.getByLabelText('New list name')
    await user.type(input, 'blocked')
    await user.click(screen.getByText('+ Add list'))
    expect(screen.getByRole('alert')).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, 'Waiting')
    await user.click(screen.getByText('+ Add list'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(onAdd).toHaveBeenCalledWith('Waiting')
  })
})
