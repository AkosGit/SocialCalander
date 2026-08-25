import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TasksBoard } from './TasksBoard'
import { EVERYONE } from '@/src/domain/scope'
import type { Scope } from '@/src/domain/scope'
import type { TaskDoc, TaskListDoc, PersonDoc, TaskCreate } from '@/src/data/schema'

// M6 T6: TasksBoard composition test suite (Rule #7 — the composition test this task exists to
// prove). Renders the REAL TaskList / TaskCard / NewListPanel and the real domain functions
// (boardFor, moveTask, deleteList, renameList, addList, nextOrder, neighborLeft) against
// vi.fn() persist callbacks — no mocked child components, mirroring CalendarView.test.tsx.

function makeList(overrides: Partial<TaskListDoc> = {}): TaskListDoc {
  return { $id: 'list-1', name: 'To do', order: 0, updatedAt: '2026-01-01T00:00:00.000Z', ...overrides }
}

function makeTask(overrides: Partial<TaskDoc> = {}): TaskDoc {
  return {
    $id: 'task-1',
    personId: '',
    listId: 'list-1',
    title: 'Buy a gift',
    desc: '',
    date: '',
    looseEnd: false,
    done: false,
    order: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function makePerson(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p-lena',
    name: 'Lena Ortiz',
    circleId: 'circle-1',
    city: '',
    country: '',
    hue: 200,
    cadence: { every: 1, unit: 'months' },
    lastContactAt: '2026-01-01T00:00:00.000Z',
    addr: '',
    lat: null,
    lng: null,
    bday: '',
    tz: null,
    archived: false,
    snoozedUntil: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const listA = makeList({ $id: 'list-1', name: 'To do', order: 0 })
const listB = makeList({ $id: 'list-2', name: 'Doing', order: 1 })
const lena = makePerson({ $id: 'p-lena', name: 'Lena Ortiz' })

function column(id: string): HTMLElement {
  const el = document.querySelector(`[data-list-id="${id}"]`)
  if (!el) throw new Error(`no column for ${id}`)
  return el as HTMLElement
}

function baseProps(overrides: Partial<Parameters<typeof TasksBoard>[0]> = {}) {
  return {
    tasks: [] as TaskDoc[],
    lists: [listA, listB] as TaskListDoc[],
    people: [lena] as PersonDoc[],
    scope: EVERYONE as Scope,
    onCreateTask: vi.fn(async (input: TaskCreate) => ({
      task: { ...input, $id: 'real-1', updatedAt: '2026-01-01T00:00:00.000Z' },
    })),
    onUpdateTask: vi.fn(async () => ({ ok: true as const })),
    onDeleteTask: vi.fn(async () => ({ ok: true as const })),
    onCreateList: vi.fn(async (name: string, order: number) => ({
      list: { $id: 'real-list-1', name, order, updatedAt: '2026-01-01T00:00:00.000Z' },
    })),
    onRenameList: vi.fn(async () => ({ ok: true as const })),
    onDeleteList: vi.fn(async () => ({ ok: true as const })),
    ...overrides,
  }
}

describe('TasksBoard — subtitle', () => {
  it('person scope renders "Tasks for Lena · drag ⠿ to move a card between lists · a dated task shows on the calendar."', () => {
    render(<TasksBoard {...baseProps({ scope: { kind: 'person', id: 'p-lena', name: 'Lena Ortiz' } })} />)
    expect(
      screen.getByText(
        'Tasks for Lena · drag ⠿ to move a card between lists · a dated task shows on the calendar.',
      ),
    ).toBeInTheDocument()
  })

  it('everyone scope renders the "Tasks across everyone" scopeLabel half', () => {
    render(<TasksBoard {...baseProps({ scope: EVERYONE })} />)
    expect(screen.getByText(/^Tasks across everyone ·/)).toBeInTheDocument()
  })

  it('circle scope renders the "Tasks · Work" scopeLabel half', () => {
    render(<TasksBoard {...baseProps({ scope: { kind: 'circle', id: 'c-work', name: 'Work' } })} />)
    expect(screen.getByText(/^Tasks · Work ·/)).toBeInTheDocument()
  })

  it('resolves the CURRENT name from people when a person has been renamed since the scope was pinned', () => {
    render(
      <TasksBoard
        {...baseProps({
          people: [makePerson({ $id: 'p-lena', name: 'Lena Marchetti' })],
          scope: { kind: 'person', id: 'p-lena', name: 'Lena Ortiz' },
        })}
      />,
    )
    expect(screen.getByText(/^Tasks for Lena ·/)).toBeInTheDocument()
  })

  it('falls back to scope.name when scope.id is not present in people (a stale pin)', () => {
    render(
      <TasksBoard
        {...baseProps({
          people: [],
          scope: { kind: 'person', id: 'p-gone', name: 'Ghost Person' },
        })}
      />,
    )
    expect(screen.getByText(/^Tasks for Ghost ·/)).toBeInTheDocument()
  })
})

describe('TasksBoard — the composition test (Rule #7)', () => {
  it('Move right on a card moves it out of the left column into the right column and persists listId+order', async () => {
    const user = userEvent.setup()
    const onUpdateTask = vi.fn(async () => ({ ok: true as const }))
    const tasks = [makeTask({ $id: 'task-1', listId: 'list-1', order: 0 })]
    render(<TasksBoard {...baseProps({ tasks, onUpdateTask })} />)

    expect(within(column('list-1')).getByLabelText('Task title')).toBeInTheDocument()
    expect(within(column('list-2')).queryByLabelText('Task title')).not.toBeInTheDocument()

    await user.click(within(column('list-1')).getByLabelText('Move right'))

    expect(within(column('list-1')).queryByLabelText('Task title')).not.toBeInTheDocument()
    expect(within(column('list-2')).getByLabelText('Task title')).toBeInTheDocument()
    expect(onUpdateTask).toHaveBeenCalledWith('task-1', { listId: 'list-2', order: 0 })
  })

  it('Move left on a card in the right column moves it into the left column and persists listId+order', async () => {
    const user = userEvent.setup()
    const onUpdateTask = vi.fn(async () => ({ ok: true as const }))
    const tasks = [makeTask({ $id: 'task-1', listId: 'list-2', order: 0 })]
    render(<TasksBoard {...baseProps({ tasks, onUpdateTask })} />)

    expect(within(column('list-2')).getByLabelText('Task title')).toBeInTheDocument()
    expect(within(column('list-1')).queryByLabelText('Task title')).not.toBeInTheDocument()

    await user.click(within(column('list-2')).getByLabelText('Move left'))

    expect(within(column('list-2')).queryByLabelText('Task title')).not.toBeInTheDocument()
    expect(within(column('list-1')).getByLabelText('Task title')).toBeInTheDocument()
    expect(onUpdateTask).toHaveBeenCalledWith('task-1', { listId: 'list-1', order: 0 })
  })
})

describe('TasksBoard — scope-filter trap', () => {
  it('a mutation under person scope does not drop out-of-scope tasks or threads from local state', async () => {
    const user = userEvent.setup()
    const onDeleteList = vi.fn(async () => ({ ok: true as const }))
    const onCreateTask = vi.fn(async (input: TaskCreate) => ({
      task: { ...input, $id: 'real-9', updatedAt: '2026-01-01T00:00:00.000Z' },
    }))
    const scopedTask = makeTask({
      $id: 'task-lena', personId: 'p-lena', listId: 'list-2', order: 0, title: 'Lena card',
    })
    const outOfScope = makeTask({
      $id: 'task-other', personId: 'p-other', listId: 'list-2', order: 1, title: 'Other card',
    })
    const thread = makeTask({
      $id: 'thread-1', looseEnd: true, personId: 'p-lena', listId: 'list-1', order: 99, title: 'Thread card',
    })
    const tasks = [scopedTask, outOfScope, thread]
    const scope: Scope = { kind: 'person', id: 'p-lena', name: 'Lena Ortiz' }

    render(<TasksBoard {...baseProps({ tasks, scope, onDeleteList, onCreateTask })} />)

    // Under person scope only the scoped card renders in list-2; task-other and thread-1 are
    // filtered out by boardFor's projection — but must remain alive in the FULL local state.
    expect(within(column('list-2')).getByDisplayValue('Lena card')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('Other card')).not.toBeInTheDocument()
    expect(screen.queryByDisplayValue('Thread card')).not.toBeInTheDocument()

    // Delete list-2 — its scoped card is reassigned to list-1. If handleDeleteList had fed the
    // scope-filtered `board` into deleteList instead of the complete { lists, tasks }, task-other
    // and thread-1 would be silently dropped from local state right here.
    await user.click(within(column('list-2')).getByLabelText('Delete list'))
    await waitFor(() => {
      expect(document.querySelector('[data-list-id="list-2"]')).not.toBeInTheDocument()
    })
    expect(onDeleteList).toHaveBeenCalledWith('list-2')

    // Prove survival observably via a second mutation's payload: nextOrder(tasks, 'list-1') counts
    // every task with that listId regardless of scope or looseEnd. After the deletion above, a
    // correct implementation holds task-lena (reassigned to order 100), task-other (reassigned to
    // order 101, right after task-lena in iteration order) and thread-1 (untouched, already order
    // 99 in list-1) — so the next order handed to + Add task is max(100, 101, 99) + 1 = 102. That
    // value is only reachable if both task-other and thread-1 survived the mutation above.
    await user.click(within(column('list-1')).getByText('+ Add task'))
    expect(onCreateTask).toHaveBeenCalledWith(expect.objectContaining({ order: 102 }))
  })
})

describe('TasksBoard — + Add task (optimistic insert)', () => {
  it('under person scope calls onCreateTask with personId: scope.id and renders the new card immediately', async () => {
    const user = userEvent.setup()
    let deferredResolve!: (v: { task: TaskDoc } | { error: string }) => void
    const onCreateTask = vi.fn(() => new Promise<{ task: TaskDoc } | { error: string }>((resolve) => {
      deferredResolve = resolve
    }))
    render(
      <TasksBoard
        {...baseProps({ onCreateTask, scope: { kind: 'person', id: 'p-lena', name: 'Lena Ortiz' } })}
      />,
    )

    await user.click(within(column('list-1')).getByText('+ Add task'))

    expect(onCreateTask).toHaveBeenCalledWith({
      personId: 'p-lena', listId: 'list-1', title: 'New task', desc: '', date: '',
      looseEnd: false, done: false, order: 0,
    })
    // Renders before the promise resolves — proves the insert is optimistic.
    expect(within(column('list-1')).getByLabelText('Task title')).toHaveValue('New task')
    deferredResolve({ task: { $id: 'real-1', personId: 'p-lena', listId: 'list-1', title: 'New task', desc: '', date: '', looseEnd: false, done: false, order: 0, updatedAt: '2026-01-01T00:00:00.000Z' } })
    await waitFor(() => expect(within(column('list-1')).getByLabelText('Task title')).toBeInTheDocument())
  })

  it('under everyone/circle scope calls onCreateTask with personId: \'\'', async () => {
    const user = userEvent.setup()
    const onCreateTask = vi.fn(async (input: TaskCreate) => ({
      task: { ...input, $id: 'real-2', updatedAt: '2026-01-01T00:00:00.000Z' },
    }))
    render(<TasksBoard {...baseProps({ onCreateTask, scope: EVERYONE })} />)

    await user.click(within(column('list-1')).getByText('+ Add task'))

    expect(onCreateTask).toHaveBeenCalledWith(expect.objectContaining({ personId: '' }))
  })

  it('replaces the optimistic temp $id with the server\'s real $id once onCreateTask resolves', async () => {
    const user = userEvent.setup()
    const onCreateTask = vi.fn(async (input: TaskCreate) => ({
      task: { ...input, $id: 'real-1', updatedAt: '2026-01-01T00:00:00.000Z' },
    }))
    const onDeleteTask = vi.fn(async () => ({ ok: true as const }))
    render(<TasksBoard {...baseProps({ onCreateTask, onDeleteTask, scope: EVERYONE })} />)

    await user.click(within(column('list-1')).getByText('+ Add task'))
    await waitFor(() => expect(onCreateTask).toHaveBeenCalled())

    await user.click(within(column('list-1')).getByLabelText('Delete task'))
    expect(onDeleteTask).toHaveBeenCalledWith('real-1')
  })

  it('rollback: a failed onCreateTask removes the optimistically-inserted card', async () => {
    const user = userEvent.setup()
    const onCreateTask = vi.fn(async () => ({ error: 'Boom' }))
    render(<TasksBoard {...baseProps({ onCreateTask, scope: EVERYONE })} />)

    await user.click(within(column('list-1')).getByText('+ Add task'))
    await waitFor(() => {
      expect(within(column('list-1')).queryByLabelText('Task title')).not.toBeInTheDocument()
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('Boom')
  })
})

describe('TasksBoard — rollback on move', () => {
  it('a Move right whose onUpdateTask resolves {error} returns the card to its original column and shows the error', async () => {
    const user = userEvent.setup()
    const onUpdateTask = vi.fn(async () => ({ error: 'Boom' }))
    const tasks = [makeTask({ $id: 'task-1', listId: 'list-1', order: 0 })]
    render(<TasksBoard {...baseProps({ tasks, onUpdateTask })} />)

    await user.click(within(column('list-1')).getByLabelText('Move right'))

    await waitFor(() => {
      expect(within(column('list-1')).getByLabelText('Task title')).toBeInTheDocument()
      expect(within(column('list-2')).queryByLabelText('Task title')).not.toBeInTheDocument()
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('Boom')
  })

  it('a subsequent successful mutation clears the alert', async () => {
    const user = userEvent.setup()
    const onUpdateTask = vi.fn()
      .mockResolvedValueOnce({ error: 'Boom' })
      .mockResolvedValueOnce({ ok: true as const })
    const tasks = [makeTask({ $id: 'task-1', listId: 'list-1', order: 0 })]
    render(<TasksBoard {...baseProps({ tasks, onUpdateTask })} />)

    await user.click(within(column('list-1')).getByLabelText('Move right'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Boom')

    await user.click(within(column('list-1')).getByLabelText('Move right'))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})

describe('TasksBoard — drag and drop', () => {
  it('dragStart + dragOver on another column sets data-drop-active, and drop moves the card + persists', async () => {
    const onUpdateTask = vi.fn(async () => ({ ok: true as const }))
    const tasks = [makeTask({ $id: 'task-1', listId: 'list-1', order: 0 })]
    render(<TasksBoard {...baseProps({ tasks, onUpdateTask })} />)

    const handle = within(column('list-1')).getByTitle('Drag to another list')
    fireEvent.dragStart(handle)
    fireEvent.dragOver(column('list-2'))
    expect(column('list-2').getAttribute('data-drop-active')).toBe('true')

    fireEvent.drop(column('list-2'))

    await waitFor(() => {
      expect(within(column('list-1')).queryByLabelText('Task title')).not.toBeInTheDocument()
      expect(within(column('list-2')).getByLabelText('Task title')).toBeInTheDocument()
    })
    expect(onUpdateTask).toHaveBeenCalledWith('task-1', { listId: 'list-2', order: 0 })
  })

  it('dims the dragged card for the duration of the drag (§8.2\'s card half of the affordance)', () => {
    const tasks = [makeTask({ $id: 'task-1', listId: 'list-1', order: 0 })]
    render(<TasksBoard {...baseProps({ tasks })} />)

    const surface = within(column('list-1')).getByLabelText('Task title')
      .parentElement?.parentElement as HTMLElement
    const handle = within(column('list-1')).getByTitle('Drag to another list')
    expect(surface.style.opacity).toBe('1')

    fireEvent.dragStart(handle)
    expect(surface.style.opacity).toBe('0.5')

    fireEvent.dragEnd(handle)
    expect(surface.style.opacity).toBe('1')
  })

  it('a drop onto the card\'s own column moves nothing and calls no action', async () => {
    const onUpdateTask = vi.fn(async () => ({ ok: true as const }))
    const tasks = [makeTask({ $id: 'task-1', listId: 'list-1', order: 0 })]
    render(<TasksBoard {...baseProps({ tasks, onUpdateTask })} />)

    const handle = within(column('list-1')).getByTitle('Drag to another list')
    fireEvent.dragStart(handle)
    fireEvent.dragOver(column('list-1'))
    fireEvent.drop(column('list-1'))

    expect(within(column('list-1')).getByLabelText('Task title')).toBeInTheDocument()
    expect(onUpdateTask).not.toHaveBeenCalled()
  })
})

describe('TasksBoard — + Add list', () => {
  it('appends a column immediately with a valid name, before onCreateList resolves, then calls onCreateList(name, order)', async () => {
    const user = userEvent.setup()
    let deferredResolve!: (v: { list: TaskListDoc } | { error: string }) => void
    const onCreateList = vi.fn(() => new Promise<{ list: TaskListDoc } | { error: string }>((resolve) => {
      deferredResolve = resolve
    }))
    render(<TasksBoard {...baseProps({ onCreateList })} />)

    await user.type(screen.getByLabelText('New list name'), 'Blocked')
    await user.click(screen.getByText('+ Add list'))

    // Renders before the promise resolves — proves the append is optimistic, not awaited.
    expect(screen.getByDisplayValue('Blocked')).toBeInTheDocument()
    expect(onCreateList).toHaveBeenCalledWith('Blocked', 2)

    deferredResolve({ list: { $id: 'real-list-3', name: 'Blocked', order: 2, updatedAt: '2026-01-01T00:00:00.000Z' } })
    await waitFor(() => expect(screen.getByDisplayValue('Blocked')).toBeInTheDocument())
  })

  it('rollback: a failed onCreateList removes the optimistically-appended column and shows the error', async () => {
    const user = userEvent.setup()
    const onCreateList = vi.fn(async () => ({ error: 'Boom' }))
    render(<TasksBoard {...baseProps({ onCreateList })} />)

    await user.type(screen.getByLabelText('New list name'), 'Blocked')
    await user.click(screen.getByText('+ Add list'))

    await waitFor(() => {
      expect(screen.queryByDisplayValue('Blocked')).not.toBeInTheDocument()
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('Boom')
  })
})

describe('TasksBoard — Delete list', () => {
  it('removes the column, its card moves to the left neighbour, and onDeleteList is called with the deleted list\'s $id', async () => {
    const user = userEvent.setup()
    const onDeleteList = vi.fn(async () => ({ ok: true as const }))
    const tasks = [makeTask({ $id: 'task-1', listId: 'list-2', order: 0 })]
    render(<TasksBoard {...baseProps({ tasks, onDeleteList })} />)

    await user.click(within(column('list-2')).getByLabelText('Delete list'))

    await waitFor(() => {
      expect(document.querySelector('[data-list-id="list-2"]')).not.toBeInTheDocument()
      expect(within(column('list-1')).getByLabelText('Task title')).toBeInTheDocument()
    })
    expect(onDeleteList).toHaveBeenCalledWith('list-2')
  })

  it('with only one list, no Delete list button exists', () => {
    render(<TasksBoard {...baseProps({ lists: [listA] })} />)
    expect(screen.queryByLabelText('Delete list')).not.toBeInTheDocument()
  })
})

describe('TasksBoard — threads and unassigned visibility', () => {
  it('a looseEnd: true task never renders as a card in any column', () => {
    const tasks = [makeTask({ $id: 'thread-1', looseEnd: true, listId: 'list-1', title: 'Thread' })]
    render(<TasksBoard {...baseProps({ tasks })} />)
    expect(screen.queryByLabelText('Task title')).not.toBeInTheDocument()
  })

  it('an unassigned (personId: \'\') card renders under everyone scope and not under person scope', () => {
    const tasks = [makeTask({ $id: 'task-1', personId: '', listId: 'list-1' })]
    const { unmount } = render(<TasksBoard {...baseProps({ tasks, scope: EVERYONE })} />)
    expect(screen.getByLabelText('Task title')).toBeInTheDocument()
    unmount()

    render(
      <TasksBoard
        {...baseProps({ tasks, scope: { kind: 'person', id: 'p-lena', name: 'Lena Ortiz' } })}
      />,
    )
    expect(screen.queryByLabelText('Task title')).not.toBeInTheDocument()
  })
})

// D-M6-7 promises rollback + a role="alert" on a failed write. The actions never throw BY CONTRACT
// (Rule #8), but a transport failure — an offline PWA, a dropped connection — rejects the promise
// instead of resolving {error}, and the optimistic state must not survive that either. ThreadsCard
// already handles both paths; these prove the board does too.
describe('TasksBoard — a rejected write (offline / transport)', () => {
  it('a rejecting onUpdateTask returns the card to its original column and shows the alert', async () => {
    const user = userEvent.setup()
    const onUpdateTask = vi.fn().mockRejectedValue(new Error('Failed to fetch'))
    const tasks = [makeTask({ $id: 'task-1', listId: 'list-1', order: 0 })]
    render(<TasksBoard {...baseProps({ tasks, onUpdateTask })} />)

    await user.click(within(column('list-1')).getByLabelText('Move right'))

    await waitFor(() => {
      expect(within(column('list-1')).getByLabelText('Task title')).toBeInTheDocument()
      expect(within(column('list-2')).queryByLabelText('Task title')).not.toBeInTheDocument()
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save this change. Please try again.')
  })

  it('a rejecting onCreateTask removes the optimistically-inserted card and shows the alert', async () => {
    const user = userEvent.setup()
    const onCreateTask = vi.fn().mockRejectedValue(new Error('Failed to fetch'))
    render(<TasksBoard {...baseProps({ onCreateTask })} />)

    await user.click(within(column('list-1')).getByText('+ Add task'))

    await waitFor(() => {
      expect(within(column('list-1')).queryByLabelText('Task title')).not.toBeInTheDocument()
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save this task. Please try again.')
  })

  it('a rejecting onCreateList removes the optimistically-appended column and shows the alert', async () => {
    const user = userEvent.setup()
    const onCreateList = vi.fn().mockRejectedValue(new Error('Failed to fetch'))
    render(<TasksBoard {...baseProps({ onCreateList })} />)

    await user.type(screen.getByLabelText('New list name'), 'Blocked')
    await user.click(screen.getByText('+ Add list'))

    await waitFor(() => {
      expect(screen.queryByDisplayValue('Blocked')).not.toBeInTheDocument()
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not add this list. Please try again.')
  })
})

// While onCreateTask is in flight the card carries a temp $id the server has never seen, so a
// structural action against it would 404 — a spurious alert and a rollback of a card that was
// never wrong.
describe('TasksBoard — structural actions on a card whose create is still in flight', () => {
  it('Delete sends nothing while the create is pending, and works once the real $id has landed', async () => {
    const user = userEvent.setup()
    let resolveCreate!: (v: { task: TaskDoc } | { error: string }) => void
    const onCreateTask = vi.fn(() => new Promise<{ task: TaskDoc } | { error: string }>((resolve) => {
      resolveCreate = resolve
    }))
    const onDeleteTask = vi.fn(async () => ({ ok: true as const }))
    render(<TasksBoard {...baseProps({ onCreateTask, onDeleteTask })} />)

    await user.click(within(column('list-1')).getByText('+ Add task'))
    await user.click(within(column('list-1')).getByLabelText('Delete task'))

    expect(onDeleteTask).not.toHaveBeenCalled()
    expect(within(column('list-1')).getByLabelText('Task title')).toBeInTheDocument()

    resolveCreate({
      task: {
        $id: 'real-1', personId: '', listId: 'list-1', title: 'New task', desc: '', date: '',
        looseEnd: false, done: false, order: 0, updatedAt: '2026-01-01T00:00:00.000Z',
      },
    })
    await waitFor(() => expect(within(column('list-1')).getByLabelText('Task title')).toBeInTheDocument())

    await user.click(within(column('list-1')).getByLabelText('Delete task'))
    expect(onDeleteTask).toHaveBeenCalledWith('real-1')
  })

  it('Move right sends nothing while the create is pending', async () => {
    const user = userEvent.setup()
    const onCreateTask = vi.fn(() => new Promise<{ task: TaskDoc } | { error: string }>(() => {}))
    const onUpdateTask = vi.fn(async () => ({ ok: true as const }))
    render(<TasksBoard {...baseProps({ onCreateTask, onUpdateTask })} />)

    await user.click(within(column('list-1')).getByText('+ Add task'))
    await user.click(within(column('list-1')).getByLabelText('Move right'))

    expect(onUpdateTask).not.toHaveBeenCalled()
    expect(within(column('list-1')).getByLabelText('Task title')).toBeInTheDocument()
  })
})

describe('TasksBoard — rename', () => {
  it('editing a column\'s List name and blurring calls onRenameList(listId, name); the column keeps its cards', async () => {
    const user = userEvent.setup()
    const onRenameList = vi.fn(async () => ({ ok: true as const }))
    const tasks = [makeTask({ $id: 'task-1', listId: 'list-1', order: 0 })]
    render(<TasksBoard {...baseProps({ tasks, onRenameList })} />)

    const input = within(column('list-1')).getByLabelText('List name')
    await user.clear(input)
    await user.type(input, 'Doing')
    await user.tab()

    expect(onRenameList).toHaveBeenCalledWith('list-1', 'Doing')
    expect(within(column('list-1')).getByLabelText('Task title')).toBeInTheDocument()
  })

  it('a rejected rename puts the ORIGINAL name back in the input, and a second blur does not re-fire it', async () => {
    const user = userEvent.setup()
    const onRenameList = vi.fn(async () => ({ error: 'Boom' }))
    render(<TasksBoard {...baseProps({ onRenameList })} />)

    const input = within(column('list-1')).getByLabelText('List name')
    await user.clear(input)
    await user.type(input, 'Blocked')
    await user.tab()

    // The rollback has to reach the screen, not just the `lists` array.
    await waitFor(() => expect(input).toHaveValue('To do'))
    expect(onRenameList).toHaveBeenCalledTimes(1)

    // …and the input no longer differs from the prop, so re-focusing and blurring writes nothing.
    await user.click(input)
    await user.tab()
    expect(onRenameList).toHaveBeenCalledTimes(1)
  })
})
