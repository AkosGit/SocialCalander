import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TaskCard } from './TaskCard'
import { tokens } from '@/src/design/tokens'
import type { TaskDoc, PersonDoc } from '@/src/data/schema'

// M6 T4: the single kanban card (§8.2). Purely presentational — every persistent effect is an
// injected callback, so these tests drive it entirely through props + user interaction, mirroring
// EventBar.test.tsx / SectionCard.test.tsx's house pattern. No server actions, no store, no router.

function noop() {}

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
    task: makeTask(),
    people: [makePerson()],
    showPerson: true,
    canMoveLeft: true,
    canMoveRight: true,
    dragging: false,
    onTitleCommit: noop,
    onDescCommit: noop,
    onDateChange: noop,
    onClearDate: noop,
    onAssign: noop,
    onMoveLeft: noop,
    onMoveRight: noop,
    onDelete: noop,
    onDragStart: noop,
    onDragEnd: noop,
  }
}

describe('TaskCard — collapse / expand', () => {
  it('is expanded by default: description, date input, ‹ ›, and 🗑 are all present', () => {
    render(<TaskCard {...baseProps()} task={makeTask({ date: '2026-08-03' })} />)
    expect(screen.getByLabelText('Task description')).toBeInTheDocument()
    expect(screen.getByLabelText('Due date')).toBeInTheDocument()
    expect(screen.getByLabelText('Move left')).toBeInTheDocument()
    expect(screen.getByLabelText('Move right')).toBeInTheDocument()
    expect(screen.getByLabelText('Delete task')).toBeInTheDocument()
    expect(screen.getByLabelText('Collapse card')).toBeInTheDocument()
  })

  it('clicking the chevron collapses the card, hiding description/date/move/delete but keeping the title and handle', async () => {
    const user = userEvent.setup()
    // Assigned, so the "On the calendar" assertion below is about the collapse and not about
    // D-M6-4's assignment gate.
    render(<TaskCard {...baseProps()} task={makeTask({ personId: 'person-1', date: '2026-08-03' })} />)
    await user.click(screen.getByLabelText('Collapse card'))

    expect(screen.getByLabelText('Expand card')).toBeInTheDocument()
    expect(screen.queryByLabelText('Task description')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Due date')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Move left')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Move right')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Delete task')).not.toBeInTheDocument()
    expect(screen.queryByText('On the calendar · Aug 3')).not.toBeInTheDocument()

    // Title input and drag handle stay visible in both states.
    expect(screen.getByLabelText('Task title')).toBeInTheDocument()
    expect(screen.getByTitle('Drag to another list')).toBeInTheDocument()
  })

  it('collapsed summary shows the person (indigo) and short date (teal) for a dated, assigned card', async () => {
    const user = userEvent.setup()
    render(
      <TaskCard {...baseProps()} task={makeTask({ personId: 'person-1', date: '2026-08-03' })} showPerson />,
    )
    await user.click(screen.getByLabelText('Collapse card'))
    expect(screen.getByText('Lena')).toBeInTheDocument()
    expect(screen.getByText('Aug 3')).toBeInTheDocument()
  })

  it('collapsed summary omits the person when showPerson is false', async () => {
    const user = userEvent.setup()
    render(
      <TaskCard
        {...baseProps()}
        task={makeTask({ personId: 'person-1', date: '2026-08-03' })}
        showPerson={false}
      />,
    )
    await user.click(screen.getByLabelText('Collapse card'))
    expect(screen.queryByText('Lena')).not.toBeInTheDocument()
    expect(screen.getByText('Aug 3')).toBeInTheDocument()
  })

  it('collapsed summary omits the date when the task is dateless', async () => {
    const user = userEvent.setup()
    render(
      <TaskCard {...baseProps()} task={makeTask({ personId: 'person-1', date: '' })} showPerson />,
    )
    await user.click(screen.getByLabelText('Collapse card'))
    expect(screen.getByText('Lena')).toBeInTheDocument()
    expect(screen.queryByText(/On the calendar/)).not.toBeInTheDocument()
  })

  // A collapsed card's date chip reuses tokens.accent.teal — the same token the expanded
  // "On the calendar" line and the calendar's own task pills use to mean "this is on the
  // calendar". D-M6-4: an unassigned dated task produces no event (collect() in
  // src/domain/events.ts keys off scopeIds, which never yields ''), so the collapsed chip must
  // not borrow that token when there is no person assigned — only tokens.text.muted, matching
  // the expanded view's "Assign a person…" line.
  it('collapsed summary renders the date chip in tokens.accent.teal for an assigned dated card', async () => {
    const user = userEvent.setup()
    render(
      <TaskCard {...baseProps()} task={makeTask({ personId: 'person-1', date: '2026-08-03' })} showPerson />,
    )
    await user.click(screen.getByLabelText('Collapse card'))
    expect(screen.getByText('Aug 3')).toHaveStyle({ color: tokens.accent.teal })
  })

  it('collapsed summary renders the date chip in tokens.text.muted for an unassigned dated card', async () => {
    const user = userEvent.setup()
    render(
      <TaskCard {...baseProps()} task={makeTask({ personId: '', date: '2026-08-03' })} showPerson />,
    )
    await user.click(screen.getByLabelText('Collapse card'))
    expect(screen.getByText('Aug 3')).toHaveStyle({ color: tokens.text.muted })
  })
})

describe('TaskCard — title (blur-commit)', () => {
  it('editing then blurring the title calls onTitleCommit once with the new value', async () => {
    const user = userEvent.setup()
    const onTitleCommit = vi.fn()
    render(<TaskCard {...baseProps()} onTitleCommit={onTitleCommit} />)
    const input = screen.getByLabelText('Task title')
    await user.clear(input)
    await user.type(input, 'Buy flowers')
    await user.tab()
    expect(onTitleCommit).toHaveBeenCalledTimes(1)
    expect(onTitleCommit).toHaveBeenCalledWith('Buy flowers')
  })

  it('blurring an unchanged title does not call onTitleCommit', async () => {
    const user = userEvent.setup()
    const onTitleCommit = vi.fn()
    render(<TaskCard {...baseProps()} onTitleCommit={onTitleCommit} />)
    await user.click(screen.getByLabelText('Task title'))
    await user.tab()
    expect(onTitleCommit).not.toHaveBeenCalled()
  })

  it('never fires onTitleCommit on keystroke', async () => {
    const user = userEvent.setup()
    const onTitleCommit = vi.fn()
    render(<TaskCard {...baseProps()} onTitleCommit={onTitleCommit} />)
    await user.type(screen.getByLabelText('Task title'), 'X')
    expect(onTitleCommit).not.toHaveBeenCalled()
  })
})

describe('TaskCard — description (blur-commit)', () => {
  it('has the placeholder "Add a description…"', () => {
    render(<TaskCard {...baseProps()} />)
    expect(screen.getByPlaceholderText('Add a description…')).toBeInTheDocument()
  })

  it('editing then blurring the description calls onDescCommit once with the new value', async () => {
    const user = userEvent.setup()
    const onDescCommit = vi.fn()
    render(<TaskCard {...baseProps()} onDescCommit={onDescCommit} />)
    const textarea = screen.getByLabelText('Task description')
    await user.type(textarea, 'Something nice')
    await user.tab()
    expect(onDescCommit).toHaveBeenCalledTimes(1)
    expect(onDescCommit).toHaveBeenCalledWith('Something nice')
  })

  it('blurring an unchanged description does not call onDescCommit', async () => {
    const user = userEvent.setup()
    const onDescCommit = vi.fn()
    render(<TaskCard {...baseProps()} task={makeTask({ desc: 'Already set' })} onDescCommit={onDescCommit} />)
    await user.click(screen.getByLabelText('Task description'))
    await user.tab()
    expect(onDescCommit).not.toHaveBeenCalled()
  })
})

describe('TaskCard — person chip / assign picker (D-M6-4)', () => {
  it('showPerson: false renders neither the chip nor the "Assign a person" picker', () => {
    render(<TaskCard {...baseProps()} task={makeTask({ personId: 'person-1' })} showPerson={false} />)
    expect(screen.queryByText('Lena')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Assign a person')).not.toBeInTheDocument()
  })

  it('assigned + showPerson: true shows a static chip with the first name, and no picker', () => {
    render(<TaskCard {...baseProps()} task={makeTask({ personId: 'person-1' })} showPerson />)
    expect(screen.getByText('Lena')).toBeInTheDocument()
    expect(screen.queryByLabelText('Assign a person')).not.toBeInTheDocument()
  })

  it('unassigned (personId: "") + showPerson: true shows the picker listing every person; selecting one calls onAssign', async () => {
    const user = userEvent.setup()
    const onAssign = vi.fn()
    const people = [makePerson({ $id: 'p1', name: 'Lena Ortiz' }), makePerson({ $id: 'p2', name: 'Marco Diaz' })]
    render(
      <TaskCard {...baseProps()} task={makeTask({ personId: '' })} people={people} showPerson onAssign={onAssign} />,
    )
    const select = screen.getByLabelText('Assign a person')
    expect(screen.getByRole('option', { name: 'Lena' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Marco' })).toBeInTheDocument()
    await user.selectOptions(select, 'p2')
    expect(onAssign).toHaveBeenCalledWith('p2')
  })

  it('a personId matching no person renders the picker (does not crash, does not show a blank chip)', () => {
    render(<TaskCard {...baseProps()} task={makeTask({ personId: 'ghost' })} showPerson />)
    const select = screen.getByLabelText('Assign a person') as HTMLSelectElement
    expect(select.options[0].value).toBe('')
    expect(select.options[0].textContent).toBe('Assign a person')
  })

  // boardFor's scopeIds is archived-filtered, so assigning an archived person would make the card
  // vanish from every scope on the spot — exactly the silent disappearance D-M6-4 exists to stop.
  it('omits an archived person from the assign options while keeping an active one', () => {
    const people = [
      makePerson({ $id: 'p1', name: 'Lena Ortiz' }),
      makePerson({ $id: 'p2', name: 'Marco Diaz', archived: true }),
    ]
    render(<TaskCard {...baseProps()} task={makeTask({ personId: '' })} people={people} showPerson />)
    expect(screen.getByRole('option', { name: 'Lena' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Marco' })).not.toBeInTheDocument()
  })
})

describe('TaskCard — prop resync after a rollback', () => {
  it('follows the task prop back to the original title when a rejected commit rolls it back', () => {
    const { rerender } = render(<TaskCard {...baseProps()} task={makeTask({ title: 'Buy a gift' })} />)
    const input = screen.getByLabelText('Task title')
    fireEvent.change(input, { target: { value: 'Buy flowers' } })

    // The optimistic patch lands first — the prop catches up with what is already on screen…
    rerender(<TaskCard {...baseProps()} task={makeTask({ title: 'Buy flowers' })} />)
    expect(input).toHaveValue('Buy flowers')

    // …then the failed write rolls the prop back, and the input has to follow it (D-M6-7).
    rerender(<TaskCard {...baseProps()} task={makeTask({ title: 'Buy a gift' })} />)
    expect(input).toHaveValue('Buy a gift')
  })

  it('follows the task prop back to the original description when a rejected commit rolls it back', () => {
    const { rerender } = render(<TaskCard {...baseProps()} task={makeTask({ desc: 'Original' })} />)
    const textarea = screen.getByLabelText('Task description')
    fireEvent.change(textarea, { target: { value: 'Edited' } })

    rerender(<TaskCard {...baseProps()} task={makeTask({ desc: 'Edited' })} />)
    expect(textarea).toHaveValue('Edited')

    rerender(<TaskCard {...baseProps()} task={makeTask({ desc: 'Original' })} />)
    expect(textarea).toHaveValue('Original')
  })
})

describe('TaskCard — the calendar line (D-M6-4)', () => {
  it('an unassigned dated card prompts for an assignment instead of claiming it is on the calendar', () => {
    render(<TaskCard {...baseProps()} task={makeTask({ personId: '', date: '2026-08-03' })} />)
    expect(screen.queryByText(/On the calendar/)).not.toBeInTheDocument()
    expect(screen.getByText('Assign a person to show this on the calendar')).toBeInTheDocument()
  })

  it('an assigned dated card still says "On the calendar · <short label>" and no prompt', () => {
    render(<TaskCard {...baseProps()} task={makeTask({ personId: 'person-1', date: '2026-08-03' })} />)
    expect(screen.getByText('On the calendar · Aug 3')).toBeInTheDocument()
    expect(screen.queryByText('Assign a person to show this on the calendar')).not.toBeInTheDocument()
  })

  it('an unassigned dateless card shows neither line', () => {
    render(<TaskCard {...baseProps()} task={makeTask({ personId: '', date: '' })} />)
    expect(screen.queryByText(/On the calendar/)).not.toBeInTheDocument()
    expect(screen.queryByText('Assign a person to show this on the calendar')).not.toBeInTheDocument()
  })
})

describe('TaskCard — drag affordance (§8.2)', () => {
  it('dims while it is the card being dragged and is fully opaque otherwise', () => {
    const { rerender, container } = render(<TaskCard {...baseProps()} dragging={false} />)
    const surface = container.firstElementChild as HTMLElement
    expect(surface.style.opacity).toBe('1')

    rerender(<TaskCard {...baseProps()} dragging />)
    expect(surface.style.opacity).toBe('0.5')
  })
})

describe('TaskCard — date', () => {
  it('a dated card holds the value in the date input, shows "On the calendar · <short label>", and the clear button calls onClearDate', async () => {
    const user = userEvent.setup()
    const onClearDate = vi.fn()
    render(
      <TaskCard
        {...baseProps()}
        task={makeTask({ personId: 'person-1', date: '2026-08-03' })}
        onClearDate={onClearDate}
      />,
    )
    const dateInput = screen.getByLabelText('Due date') as HTMLInputElement
    expect(dateInput.value).toBe('2026-08-03')
    expect(screen.getByText('On the calendar · Aug 3')).toBeInTheDocument()
    await user.click(screen.getByLabelText('Clear date'))
    expect(onClearDate).toHaveBeenCalledTimes(1)
  })

  it('a dateless card shows no "On the calendar" line and no clear button; changing the date fires onDateChange', () => {
    const onDateChange = vi.fn()
    render(<TaskCard {...baseProps()} task={makeTask({ date: '' })} onDateChange={onDateChange} />)
    expect(screen.queryByText(/On the calendar/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Clear date')).not.toBeInTheDocument()
    // fireEvent avoids userEvent's per-keystroke typing into a native date input, which is flaky
    // across environments — this assertion only cares that the raw value reaches onDateChange.
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2026-09-01' } })
    expect(onDateChange).toHaveBeenCalledWith('2026-09-01')
  })
})

describe('TaskCard — move / delete', () => {
  it('canMoveLeft: false hides the Move left button', () => {
    render(<TaskCard {...baseProps()} canMoveLeft={false} />)
    expect(screen.queryByLabelText('Move left')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Move right')).toBeInTheDocument()
  })

  it('canMoveRight: false hides the Move right button', () => {
    render(<TaskCard {...baseProps()} canMoveRight={false} />)
    expect(screen.queryByLabelText('Move right')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Move left')).toBeInTheDocument()
  })

  it('clicking Move left and Move right fires their callbacks when enabled', async () => {
    const user = userEvent.setup()
    const onMoveLeft = vi.fn()
    const onMoveRight = vi.fn()
    render(<TaskCard {...baseProps()} onMoveLeft={onMoveLeft} onMoveRight={onMoveRight} />)
    await user.click(screen.getByLabelText('Move left'))
    await user.click(screen.getByLabelText('Move right'))
    expect(onMoveLeft).toHaveBeenCalledTimes(1)
    expect(onMoveRight).toHaveBeenCalledTimes(1)
  })

  it('clicking Delete task fires onDelete', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn()
    render(<TaskCard {...baseProps()} onDelete={onDelete} />)
    await user.click(screen.getByLabelText('Delete task'))
    expect(onDelete).toHaveBeenCalledTimes(1)
  })
})

describe('TaskCard — drag handle', () => {
  it('fires onDragStart and onDragEnd', () => {
    const onDragStart = vi.fn()
    const onDragEnd = vi.fn()
    render(<TaskCard {...baseProps()} onDragStart={onDragStart} onDragEnd={onDragEnd} />)
    const handle = screen.getByTitle('Drag to another list')
    fireEvent.dragStart(handle)
    fireEvent.dragEnd(handle)
    expect(onDragStart).toHaveBeenCalledTimes(1)
    expect(onDragEnd).toHaveBeenCalledTimes(1)
  })
})
