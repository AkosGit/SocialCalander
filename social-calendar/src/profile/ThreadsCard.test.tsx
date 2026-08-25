import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThreadsCard } from './ThreadsCard'
import { createTask, updateTask } from '@/app/(app)/actions'
import type { TaskDoc } from '@/src/data/schema'
import { listQueued, clearQueue } from '@/src/data/queue'

// T8: ThreadsCard imports createTask/updateTask directly (the profile's house pattern — see
// ProfileView.tsx's own updateSection/deleteSection import), so this file mocks that module the
// same way ProfileView.edit.test.tsx does.
vi.mock('@/app/(app)/actions', () => ({ createTask: vi.fn(), updateTask: vi.fn() }))
const mockedCreateTask = vi.mocked(createTask)
const mockedUpdateTask = vi.mocked(updateTask)

beforeEach(async () => {
  vi.clearAllMocks()
  // The toggle now goes through `cacheWrite`, which really enqueues into fake-indexeddb. Start
  // every test from an empty queue so one test's offline write cannot be another's oracle.
  await clearQueue()
})

function task(overrides: Partial<TaskDoc> = {}): TaskDoc {
  return {
    $id: 't-1',
    personId: 'p-lena',
    listId: '',
    title: 'Send the book link',
    desc: '',
    date: '',
    looseEnd: true,
    done: false,
    order: 0,
    updatedAt: '',
    ...overrides,
  }
}

describe('ThreadsCard — per-person isolation (the §18.2 / D12 proof)', () => {
  it('renders only this person\'s thread — another person\'s thread and a board card for this person are absent', () => {
    const thisThread = task({ $id: 't-mine', personId: 'p-lena', title: 'Send Lena the book link' })
    const otherThread = task({ $id: 't-other', personId: 'p-nadia', title: 'Text Nadia back' })
    const boardCard = task({ $id: 't-card', personId: 'p-lena', title: 'Buy birthday cake', looseEnd: false })

    render(<ThreadsCard personId="p-lena" tasks={[thisThread, otherThread, boardCard]} />)

    expect(screen.getByText('Send Lena the book link')).toBeInTheDocument()
    expect(screen.queryByText('Text Nadia back')).not.toBeInTheDocument()
    expect(screen.queryByText('Buy birthday cake')).not.toBeInTheDocument()
  })
})

describe('ThreadsCard — adding a thread', () => {
  it('adds via Enter: renders the new thread immediately and calls createTask once with the exact document', async () => {
    const user = userEvent.setup()
    mockedCreateTask.mockResolvedValue({ task: task({ $id: 'real-1', title: 'Send Lena the book link' }) })
    render(<ThreadsCard personId="p-lena" tasks={[]} />)

    const input = screen.getByLabelText('New thread')
    await user.type(input, 'Send Lena the book link{Enter}')

    expect(screen.getByText('Send Lena the book link')).toBeInTheDocument()
    expect(mockedCreateTask).toHaveBeenCalledTimes(1)
    expect(mockedCreateTask).toHaveBeenCalledWith({
      personId: 'p-lena',
      listId: '',
      title: 'Send Lena the book link',
      desc: '',
      date: '',
      looseEnd: true,
      done: false,
      order: 0,
    })
  })

  it('adds via + Add: same behaviour, and the input clears afterwards', async () => {
    const user = userEvent.setup()
    mockedCreateTask.mockResolvedValue({ task: task({ $id: 'real-1', title: 'Pick up dry cleaning' }) })
    render(<ThreadsCard personId="p-lena" tasks={[]} />)

    const input = screen.getByLabelText('New thread')
    await user.type(input, 'Pick up dry cleaning')
    await user.click(screen.getByRole('button', { name: '+ Add' }))

    expect(screen.getByText('Pick up dry cleaning')).toBeInTheDocument()
    expect(mockedCreateTask).toHaveBeenCalledTimes(1)
    expect(input).toHaveValue('')
  })

  it('+ Add is disabled while the input is blank, and a whitespace-only Enter calls nothing', async () => {
    const user = userEvent.setup()
    render(<ThreadsCard personId="p-lena" tasks={[]} />)

    expect(screen.getByRole('button', { name: '+ Add' })).toBeDisabled()

    const input = screen.getByLabelText('New thread')
    await user.type(input, '   {Enter}')

    expect(mockedCreateTask).not.toHaveBeenCalled()
  })

  it('a failing createTask ({ error }) removes the optimistic row and shows the message in role=alert', async () => {
    const user = userEvent.setup()
    mockedCreateTask.mockResolvedValue({ error: 'Could not save this task. Please try again.' })
    render(<ThreadsCard personId="p-lena" tasks={[]} />)

    const input = screen.getByLabelText('New thread')
    await user.type(input, 'Send the invite{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save this task. Please try again.')
    expect(screen.queryByText('Send the invite')).not.toBeInTheDocument()
  })

  it('a rejecting createTask leaves no phantom row and shows the alert', async () => {
    const user = userEvent.setup()
    mockedCreateTask.mockRejectedValue(new Error('network down'))
    render(<ThreadsCard personId="p-lena" tasks={[]} />)

    const input = screen.getByLabelText('New thread')
    await user.type(input, 'Send the invite{Enter}')

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('Send the invite')).not.toBeInTheDocument()
  })
})

describe('ThreadsCard — toggling a thread', () => {
  it('clicking a thread toggles it done: check glyph + line-through show, and updateTask is called with (id, { done: true }); clicking again reverts', async () => {
    const user = userEvent.setup()
    mockedUpdateTask.mockResolvedValue({ ok: true })
    const thread = task({ $id: 't-1', title: 'Send the book link', done: false })
    render(<ThreadsCard personId="p-lena" tasks={[thread]} />)

    const row = screen.getByRole('button', { name: 'Send the book link' })
    expect(row).toHaveAttribute('aria-pressed', 'false')

    await user.click(row)
    expect(row).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('✓')).toBeInTheDocument()
    expect(mockedUpdateTask).toHaveBeenCalledWith('t-1', { done: true })

    await user.click(row)
    expect(row).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText('✓')).not.toBeInTheDocument()
    expect(mockedUpdateTask).toHaveBeenCalledWith('t-1', { done: false })
  })

  it('a done thread stays listed (it is not filtered out of the card)', () => {
    const thread = task({ $id: 't-1', title: 'Already handled', done: true })
    render(<ThreadsCard personId="p-lena" tasks={[thread]} />)

    expect(screen.getByText('Already handled')).toBeInTheDocument()
  })

  it('a failing updateTask reverts the row to its pre-click state and shows a role=alert', async () => {
    const user = userEvent.setup()
    mockedUpdateTask.mockResolvedValue({ error: 'Could not update this task. Please try again.' })
    const thread = task({ $id: 't-1', title: 'Send the book link', done: false })
    render(<ThreadsCard personId="p-lena" tasks={[thread]} />)

    const row = screen.getByRole('button', { name: 'Send the book link' })
    await user.click(row)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update this task. Please try again.')
    expect(row).toHaveAttribute('aria-pressed', 'false')
  })

  // CONTRACT CHANGE, sub-project 2 (spec D-Q-7). This test previously asserted that a REJECTING
  // updateTask reverted the row and raised an alert. A rejection is what offline looks like, and
  // the write queue now holds that write on the device instead of throwing it away — so the row
  // stays toggled and there is no error. A resolved `{ error }` still reverts (the test above),
  // because the server refused it.
  it('a rejecting updateTask keeps the toggled row and raises no alert — the write is queued', async () => {
    const user = userEvent.setup()
    mockedUpdateTask.mockRejectedValue(new Error('network down'))
    const thread = task({ $id: 't-1', title: 'Send the book link', done: false })
    render(<ThreadsCard personId="p-lena" tasks={[thread]} />)

    const row = screen.getByRole('button', { name: 'Send the book link' })
    await user.click(row)

    await waitFor(() => expect(row).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect((await listQueued()).map((r) => [r.action, r.docId, r.arg])).toEqual([
      ['updateTask', 't-1', { done: true }],
    ])
  })
})

describe('ThreadsCard — empty state', () => {
  it('shows the empty copy for a person with no threads, and it disappears once one is added', async () => {
    const user = userEvent.setup()
    mockedCreateTask.mockResolvedValue({ task: task({ $id: 'real-1', title: 'First thread' }) })
    render(<ThreadsCard personId="p-lena" tasks={[]} />)

    expect(screen.getByText('No open threads yet — add one when you promise something.')).toBeInTheDocument()

    const input = screen.getByLabelText('New thread')
    await user.type(input, 'First thread{Enter}')

    expect(screen.queryByText('No open threads yet — add one when you promise something.')).not.toBeInTheDocument()
  })
})
