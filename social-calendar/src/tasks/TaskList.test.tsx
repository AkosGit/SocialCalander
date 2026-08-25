import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TaskList } from './TaskList'
import type { TaskDoc, TaskListDoc, PersonDoc } from '@/src/data/schema'

// M6 T5: the kanban column (§8.1). Purely presentational — composes TaskCard (T4) and forwards
// every persistent effect through an injected callback. These tests drive it entirely through
// props + user interaction, mirroring TaskCard.test.tsx / EventBar.test.tsx's house pattern.

function noop() {}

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
    $id: 'person-1',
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

function baseProps() {
  return {
    list: makeList(),
    tasks: [] as TaskDoc[],
    people: [] as PersonDoc[],
    showPerson: true,
    hasLeft: true,
    hasRight: true,
    removable: true,
    dropActive: false,
    dragTaskId: null as string | null,
    onRenameCommit: noop,
    onDelete: noop,
    onAddTask: noop,
    onDragOver: noop,
    onDrop: noop,
    onTaskTitleCommit: noop,
    onTaskDescCommit: noop,
    onTaskDateChange: noop,
    onTaskClearDate: noop,
    onTaskAssign: noop,
    onTaskMoveLeft: noop,
    onTaskMoveRight: noop,
    onTaskDelete: noop,
    onTaskDragStart: noop,
    onTaskDragEnd: noop,
  }
}

describe('TaskList — card selection and order', () => {
  it('renders only cards whose listId matches, sorted by order ascending', () => {
    const tasks = [
      makeTask({ $id: 'a', listId: 'list-1', title: 'Third', order: 2 }),
      makeTask({ $id: 'b', listId: 'other-list', title: 'Not mine', order: 0 }),
      makeTask({ $id: 'c', listId: 'list-1', title: 'First', order: 0 }),
      makeTask({ $id: 'd', listId: 'list-1', title: 'Second', order: 1 }),
    ]
    render(<TaskList {...baseProps()} tasks={tasks} />)
    const titles = screen.getAllByLabelText('Task title').map((el) => (el as HTMLInputElement).value)
    expect(titles).toEqual(['First', 'Second', 'Third'])
    expect(screen.queryByDisplayValue('Not mine')).not.toBeInTheDocument()
  })

  it('breaks ties on $id when two cards share one order', () => {
    const tasks = [
      makeTask({ $id: 'zeta', listId: 'list-1', title: 'Zeta', order: 0 }),
      makeTask({ $id: 'alpha', listId: 'list-1', title: 'Alpha', order: 0 }),
    ]
    render(<TaskList {...baseProps()} tasks={tasks} />)
    const titles = screen.getAllByLabelText('Task title').map((el) => (el as HTMLInputElement).value)
    expect(titles).toEqual(['Alpha', 'Zeta'])
  })

  it('an empty column renders no cards and still renders + Add task', () => {
    render(<TaskList {...baseProps()} tasks={[]} />)
    expect(screen.queryAllByLabelText('Task title')).toHaveLength(0)
    expect(screen.getByText('+ Add task')).toBeInTheDocument()
  })
})

describe('TaskList — count', () => {
  it('reflects the number of cards this column renders (not the total board)', () => {
    const tasks = [
      makeTask({ $id: 'a', listId: 'list-1' }),
      makeTask({ $id: 'b', listId: 'list-1' }),
      makeTask({ $id: 'c', listId: 'other-list' }),
    ]
    render(<TaskList {...baseProps()} tasks={tasks} />)
    expect(screen.getByText('2')).toBeInTheDocument()
  })
})

describe('TaskList — header (rename / delete)', () => {
  it('editing then blurring the list name calls onRenameCommit once with the new value', async () => {
    const user = userEvent.setup()
    const onRenameCommit = vi.fn()
    render(<TaskList {...baseProps()} onRenameCommit={onRenameCommit} />)
    const input = screen.getByLabelText('List name')
    await user.clear(input)
    await user.type(input, 'Doing')
    await user.tab()
    expect(onRenameCommit).toHaveBeenCalledTimes(1)
    expect(onRenameCommit).toHaveBeenCalledWith('Doing')
  })

  it('blurring an unchanged name does not call onRenameCommit', async () => {
    const user = userEvent.setup()
    const onRenameCommit = vi.fn()
    render(<TaskList {...baseProps()} onRenameCommit={onRenameCommit} />)
    await user.click(screen.getByLabelText('List name'))
    await user.tab()
    expect(onRenameCommit).not.toHaveBeenCalled()
  })

  // addList refuses an empty name ("Name a list before adding it."); the rename blur had no such
  // guard, so clearing the header and tabbing away persisted a nameless column with no way back.
  it('blurring a cleared list name restores the original and commits nothing', async () => {
    const user = userEvent.setup()
    const onRenameCommit = vi.fn()
    render(<TaskList {...baseProps()} onRenameCommit={onRenameCommit} />)
    const input = screen.getByLabelText('List name')
    await user.clear(input)
    await user.tab()
    expect(onRenameCommit).not.toHaveBeenCalled()
    expect(input).toHaveValue('To do')
  })

  it('blurring a whitespace-only list name restores the original and commits nothing', async () => {
    const user = userEvent.setup()
    const onRenameCommit = vi.fn()
    render(<TaskList {...baseProps()} onRenameCommit={onRenameCommit} />)
    const input = screen.getByLabelText('List name')
    await user.clear(input)
    await user.type(input, '   ')
    await user.tab()
    expect(onRenameCommit).not.toHaveBeenCalled()
    expect(input).toHaveValue('To do')
  })

  it('follows the list prop back to the original name when a rejected rename rolls it back', () => {
    const { rerender } = render(<TaskList {...baseProps()} />)
    const input = screen.getByLabelText('List name')
    fireEvent.change(input, { target: { value: 'Blocked' } })

    // The optimistic rename lands first…
    rerender(<TaskList {...baseProps()} list={makeList({ name: 'Blocked' })} />)
    expect(input).toHaveValue('Blocked')

    // …then the failed write rolls the prop back, and the input has to follow it (D-M6-7).
    rerender(<TaskList {...baseProps()} list={makeList({ name: 'To do' })} />)
    expect(input).toHaveValue('To do')
  })

  it('removable: false renders no Delete list button', () => {
    render(<TaskList {...baseProps()} removable={false} />)
    expect(screen.queryByLabelText('Delete list')).not.toBeInTheDocument()
  })

  it('removable: true renders a Delete list button that calls onDelete', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn()
    render(<TaskList {...baseProps()} removable onDelete={onDelete} />)
    await user.click(screen.getByLabelText('Delete list'))
    expect(onDelete).toHaveBeenCalledTimes(1)
  })
})

describe('TaskList — footer', () => {
  it('+ Add task calls onAddTask', async () => {
    const user = userEvent.setup()
    const onAddTask = vi.fn()
    render(<TaskList {...baseProps()} onAddTask={onAddTask} />)
    await user.click(screen.getByText('+ Add task'))
    expect(onAddTask).toHaveBeenCalledTimes(1)
  })
})

describe('TaskList — hasLeft / hasRight propagation', () => {
  it('hasLeft: false hides Move left on every card', () => {
    const tasks = [makeTask({ $id: 'a' }), makeTask({ $id: 'b' })]
    render(<TaskList {...baseProps()} tasks={tasks} hasLeft={false} />)
    expect(screen.queryAllByLabelText('Move left')).toHaveLength(0)
    expect(screen.getAllByLabelText('Move right')).toHaveLength(2)
  })

  it('hasRight: false hides Move right on every card', () => {
    const tasks = [makeTask({ $id: 'a' }), makeTask({ $id: 'b' })]
    render(<TaskList {...baseProps()} tasks={tasks} hasRight={false} />)
    expect(screen.queryAllByLabelText('Move right')).toHaveLength(0)
    expect(screen.getAllByLabelText('Move left')).toHaveLength(2)
  })
})

describe('TaskList — per-task callback identity', () => {
  it('clicking Move right on the second card calls onTaskMoveRight with that card\'s $id', async () => {
    const user = userEvent.setup()
    const onTaskMoveRight = vi.fn()
    const tasks = [
      makeTask({ $id: 'first', order: 0, title: 'First' }),
      makeTask({ $id: 'second', order: 1, title: 'Second' }),
    ]
    render(<TaskList {...baseProps()} tasks={tasks} onTaskMoveRight={onTaskMoveRight} />)
    const buttons = screen.getAllByLabelText('Move right')
    await user.click(buttons[1])
    expect(onTaskMoveRight).toHaveBeenCalledWith('second')
    expect(onTaskMoveRight).not.toHaveBeenCalledWith('first')
  })

  it('clicking Delete task on the first card calls onTaskDelete with that card\'s $id', async () => {
    const user = userEvent.setup()
    const onTaskDelete = vi.fn()
    const tasks = [
      makeTask({ $id: 'first', order: 0, title: 'First' }),
      makeTask({ $id: 'second', order: 1, title: 'Second' }),
    ]
    render(<TaskList {...baseProps()} tasks={tasks} onTaskDelete={onTaskDelete} />)
    const buttons = screen.getAllByLabelText('Delete task')
    await user.click(buttons[0])
    expect(onTaskDelete).toHaveBeenCalledWith('first')
    expect(onTaskDelete).not.toHaveBeenCalledWith('second')
  })
})

describe('TaskList — showPerson propagation', () => {
  it('showPerson: false hides the person chip and assign picker on every card', () => {
    const tasks = [
      makeTask({ $id: 'a', personId: 'person-1' }),
      makeTask({ $id: 'b', personId: '' }),
    ]
    render(<TaskList {...baseProps()} tasks={tasks} people={[makePerson()]} showPerson={false} />)
    expect(screen.queryByText('Lena')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Assign a person')).not.toBeInTheDocument()
  })
})

describe('TaskList — drag affordance propagation (§8.2)', () => {
  it('dims only the card whose $id matches dragTaskId', () => {
    const tasks = [
      makeTask({ $id: 'a', order: 0, title: 'First' }),
      makeTask({ $id: 'b', order: 1, title: 'Second' }),
    ]
    render(<TaskList {...baseProps()} tasks={tasks} dragTaskId="b" />)
    const surfaces = screen.getAllByLabelText('Task title')
      .map((el) => el.parentElement?.parentElement as HTMLElement)
    expect(surfaces[0].style.opacity).toBe('1')
    expect(surfaces[1].style.opacity).toBe('0.5')
  })
})

describe('TaskList — drop target', () => {
  it('carries data-list-id and reflects dropActive via data-drop-active', () => {
    const { rerender, container } = render(<TaskList {...baseProps()} dropActive={false} />)
    const el = container.querySelector('[data-list-id="list-1"]') as HTMLElement
    expect(el).toBeInTheDocument()
    expect(el.getAttribute('data-drop-active')).toBe('false')
    rerender(<TaskList {...baseProps()} dropActive />)
    expect(el.getAttribute('data-drop-active')).toBe('true')
  })

  it('dragOver calls onDragOver and default-prevents the event', () => {
    const onDragOver = vi.fn()
    const { container } = render(<TaskList {...baseProps()} onDragOver={onDragOver} />)
    const el = container.querySelector('[data-list-id="list-1"]') as HTMLElement
    const result = fireEvent.dragOver(el)
    expect(onDragOver).toHaveBeenCalledTimes(1)
    expect(result).toBe(false)
  })

  it('drop calls onDrop and default-prevents the event', () => {
    const onDrop = vi.fn()
    const { container } = render(<TaskList {...baseProps()} onDrop={onDrop} />)
    const el = container.querySelector('[data-list-id="list-1"]') as HTMLElement
    const result = fireEvent.drop(el)
    expect(onDrop).toHaveBeenCalledTimes(1)
    expect(result).toBe(false)
  })
})
