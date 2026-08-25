import { describe, it, expect, vi, beforeEach } from 'vitest'
import { StrictMode } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TasksPage from './page'
import { getTasksData, createTask, updateTask } from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import { listQueued, clearQueue } from '@/src/data/queue'
import { EVERYONE } from '@/src/domain/scope'
import type { TaskDoc, TaskListDoc, PersonDoc } from '@/src/data/schema'

// vi.mock below explicitly stubs all seven `actions` exports (getTasksData, createTask,
// updateTask, deleteTask, createTaskList, renameTaskList, deleteTaskList) — there is no
// object-spread shortcut here. Only getTasksData and createTask are exercised by assertions in
// this file; the other five actions are wired through by page.tsx to TasksBoard and just need to
// resolve without throwing.

// M6 T6: TasksPage composition test, scaffolded like calendar/page.test.tsx — `vi.mock`
// '@/app/(app)/actions', `useScopeStore.setState` in beforeEach. No refetch nonce here at all
// (unlike the calendar page): a mutation never re-invokes getTasksData (D-M6-7 / the brief).

vi.mock('@/app/(app)/actions', () => ({
  getTasksData: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(async () => ({ ok: true as const })),
  deleteTask: vi.fn(async () => ({ ok: true as const })),
  createTaskList: vi.fn(),
  renameTaskList: vi.fn(async () => ({ ok: true as const })),
  deleteTaskList: vi.fn(async () => ({ ok: true as const })),
}))

const mockedGetTasksData = vi.mocked(getTasksData)
const mockedCreateTask = vi.mocked(createTask)
const mockedUpdateTask = vi.mocked(updateTask)

function list(overrides: Partial<TaskListDoc> = {}): TaskListDoc {
  return { $id: 'list-1', name: 'To do', order: 0, updatedAt: '2026-01-01T00:00:00.000Z', ...overrides }
}

function task(overrides: Partial<TaskDoc> = {}): TaskDoc {
  return {
    $id: 'task-1', personId: 'p-lena', listId: 'list-1', title: 'Buy a gift', desc: '',
    date: '', looseEnd: false, done: false, order: 0, updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function person(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p-lena', name: 'Lena Ortiz', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

describe('tasks page wire (T6)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useScopeStore.setState({ scope: EVERYONE })
  })

  it('loads getTasksData on mount and renders a loaded task\'s title', async () => {
    mockedGetTasksData.mockResolvedValue({
      tasks: [task({ title: 'Buy a gift' })],
      lists: [list()],
      people: [person()],
    })

    render(<TasksPage />)

    await waitFor(() => expect(mockedGetTasksData).toHaveBeenCalledTimes(1))
    expect(await screen.findByDisplayValue('Buy a gift')).toBeInTheDocument()
  })

  // getTasksData is the only loader in this app that WRITES (D-M6-6's lazy default-list bootstrap),
  // so a mount effect that fires twice bootstraps twice — six columns on a brand-new account. React
  // Strict Mode, on by default for the app router, simulates exactly that remount.
  it('loads exactly once under React Strict Mode, whose simulated remount re-runs the mount effect', async () => {
    mockedGetTasksData.mockResolvedValue({ tasks: [], lists: [list()], people: [person()] })

    render(
      <StrictMode>
        <TasksPage />
      </StrictMode>,
    )

    expect(await screen.findByText('Tasks')).toBeInTheDocument()
    expect(mockedGetTasksData).toHaveBeenCalledTimes(1)
  })

  it('renders a role=alert fatal branch and no board when getTasksData returns {error}', async () => {
    mockedGetTasksData.mockResolvedValue({ error: 'Could not load your tasks. Please try again.' })

    render(<TasksPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your tasks. Please try again.')
    expect(screen.queryByText('Tasks')).not.toBeInTheDocument()
    expect(document.querySelector('[data-list-id]')).not.toBeInTheDocument()
  })

  it('a scope change after mount re-filters client-side and does not trigger a second getTasksData', async () => {
    mockedGetTasksData.mockResolvedValue({
      tasks: [task({ title: 'Buy a gift', personId: 'p-lena' })],
      lists: [list()],
      people: [person()],
    })

    render(<TasksPage />)
    await screen.findByDisplayValue('Buy a gift')
    await waitFor(() => expect(mockedGetTasksData).toHaveBeenCalledTimes(1))

    useScopeStore.setState({ scope: { kind: 'person', id: 'p-someone-else', name: 'Someone Else' } })

    await waitFor(() => {
      expect(screen.queryByDisplayValue('Buy a gift')).not.toBeInTheDocument()
    })
    expect(mockedGetTasksData).toHaveBeenCalledTimes(1)
  })

  it('a mutation (+ Add task) reaches the mocked action and does not trigger a second getTasksData', async () => {
    const user = userEvent.setup()
    mockedGetTasksData.mockResolvedValue({ tasks: [], lists: [list()], people: [person()] })
    mockedCreateTask.mockResolvedValue({
      task: {
        $id: 'real-1', personId: '', listId: 'list-1', title: 'New task', desc: '', date: '',
        looseEnd: false, done: false, order: 0, updatedAt: '2026-01-01T00:00:00.000Z',
      },
    })

    render(<TasksPage />)
    // M16.1 T5: getTasksData now runs through cacheRead, which awaits its own IndexedDB write
    // after the loader resolves and before the page's `.then()` fires — "the mock was called" no
    // longer implies "the board has rendered", so wait for the actual column to exist.
    await waitFor(() => expect(document.querySelector('[data-list-id="list-1"]')).not.toBeNull())
    const column = document.querySelector('[data-list-id="list-1"]') as HTMLElement
    await user.click(within(column).getByText('+ Add task'))

    expect(mockedCreateTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'New task', listId: 'list-1' }))
    expect(mockedGetTasksData).toHaveBeenCalledTimes(1)
  })

  it('a title edit made offline is held on the device and the card keeps the new title', async () => {
    // The board is optimistic (`withRollback`), which is the precondition for wiring it to the
    // queue at all: a queued write keeps the optimistic card, and the shell banner — not this
    // view — is what tells the user the change is on this device only (spec D-Q-7).
    const user = userEvent.setup()
    await clearQueue()
    mockedGetTasksData.mockResolvedValue({ tasks: [task()], lists: [list()], people: [person()] })
    mockedUpdateTask.mockRejectedValue(new TypeError('Failed to fetch'))

    render(<TasksPage />)
    await waitFor(() => expect(screen.getByDisplayValue('Buy a gift')).toBeInTheDocument())
    const title = screen.getByDisplayValue('Buy a gift')
    await user.clear(title)
    await user.type(title, 'Buy two gifts')
    await user.tab()

    await waitFor(async () => {
      expect((await listQueued()).map((r) => [r.action, r.docId, r.arg])).toEqual([
        ['updateTask', 'task-1', { title: 'Buy two gifts' }],
      ])
    })
    expect(screen.getByDisplayValue('Buy two gifts')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
