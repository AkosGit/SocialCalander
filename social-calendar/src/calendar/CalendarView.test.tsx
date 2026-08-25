import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CalendarView } from './CalendarView'
import { collect, evDisplay, toICS } from '@/src/domain/events'
import { datedTasksToEvents } from '@/src/domain/tasks'
import { EVERYONE } from '@/src/domain/scope'
import type { Scope } from '@/src/domain/scope'
import type { PersonDoc, SectionDoc, EventDoc, SectionInput, TaskDoc } from '@/src/data/schema'
import { downloadFile } from '@/src/shell/downloadFile'

// M-8 (final review, a11y): day cells carry a human-readable aria-label instead of the raw ISO
// string, so tests query day cells by the stable `data-date` attribute instead of by accessible
// name — see MonthGrid.tsx/MonthGrid.test.tsx.
function dayButton(iso: string): HTMLElement {
  const el = document.querySelector(`[data-date="${iso}"]`)
  if (!el) throw new Error(`no day cell for ${iso}`)
  return el as HTMLElement
}

// M5 T5/T6: CalendarView composition (§7.2/§7.3/§7.4 header + bar + legend + all four
// layouts + the .ics export). Component calls the real `collect`/`toICS` domain fns itself —
// tests build fixtures and assert against their output, mirroring TimelineView.test.tsx.

// M5 T6 / M14 T7 (D-M14-20): the .ics button's Blob/anchor download is a real DOM side effect,
// isolated in its own module (moved to src/shell/downloadFile.ts, generalised to take a mime)
// and unit-tested there (downloadFile.test.ts) — here we only assert CalendarView calls it with
// the right filename + content + mime.
vi.mock('@/src/shell/downloadFile')

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function dateInput(overrides: Partial<Extract<SectionInput, { type: 'date' }>>): SectionInput {
  return { type: 'date', label: 'Birthday', value: '2026-03-01', recurring: false, ...overrides }
}

function section(overrides: Partial<SectionDoc>): SectionDoc {
  return {
    $id: 's0', personId: 'p0', title: 'Section', description: '', sensitive: false, order: 0,
    inputs: [], updatedAt: '', ...overrides,
  }
}

function evDoc(overrides: Partial<EventDoc>): EventDoc {
  return { $id: 'e0', personId: 'p0', title: 'Event', date: '2026-07-01', updatedAt: '', ...overrides }
}

function task(overrides: Partial<TaskDoc>): TaskDoc {
  return {
    $id: 't0', personId: 'p0', listId: 'l0', title: 'Task', desc: '', date: '2026-07-10',
    looseEnd: false, done: false, order: 0, updatedAt: '', ...overrides,
  }
}

const lena = person({ $id: 'p-lena', name: 'Lena Marchetti', circleId: 'family' })
const sam = person({ $id: 'p-sam', name: 'Sam Whitaker', circleId: 'work' })
const archivedPerson = person({ $id: 'p-old', name: 'Old Contact', circleId: 'family', archived: true })
const people: PersonDoc[] = [lena, sam, archivedPerson]

// One section carrying a recurring date input (birthday, lands in March — outside the July view)
// and a non-recurring one (anniversary, lands in July → a pink pill in the shown month).
const sections: SectionDoc[] = [
  section({
    $id: 's1', personId: 'p-lena',
    inputs: [
      dateInput({ label: 'Birthday', value: '1994-03-14', recurring: true }),
      dateInput({ label: 'Anniversary', value: '2026-07-20', recurring: false }),
    ],
  }),
]

const events: EventDoc[] = [
  evDoc({ $id: 'ev1', personId: 'p-lena', title: 'Dinner', date: '2026-07-15' }),
  evDoc({ $id: 'ev2', personId: 'p-sam', title: 'Standup', date: '2026-07-22' }),
]

const now = new Date(2026, 6, 12) // 2026-07-12 local

function renderView(overrides: Partial<Parameters<typeof CalendarView>[0]> = {}) {
  const onPrevMonth = vi.fn()
  const onNextMonth = vi.fn()
  const onAddEvent = vi.fn()
  const onUpdateEvent = vi.fn()
  const onDeleteEvent = vi.fn()
  const onOpenProfile = vi.fn()
  const onOpenTasks = vi.fn()
  const props = {
    events, people, sections, tasks: [], scope: EVERYONE as Scope, now,
    viewMonth: { year: 2026, month: 6 },
    onPrevMonth, onNextMonth, onAddEvent, onUpdateEvent, onDeleteEvent, onOpenProfile, onOpenTasks,
    ...overrides,
  }
  render(<CalendarView {...props} />)
  return props
}

describe('CalendarView', () => {
  it('renders the "{Month} {Year}" label for viewMonth', () => {
    renderView()
    expect(screen.getByText('July 2026')).toBeInTheDocument()
  })

  it('‹ fires onPrevMonth and › fires onNextMonth', async () => {
    const user = userEvent.setup()
    const { onPrevMonth, onNextMonth } = renderView()
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(onPrevMonth).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(onNextMonth).toHaveBeenCalledTimes(1)
  })

  it('add flow: click a day cell, type a title, click Add event → onAddEvent fires with (targetPersonId, trimmedTitle, clickedDate); draft resets on success', async () => {
    const user = userEvent.setup()
    const { onAddEvent } = renderView()

    await user.click(dayButton('2026-07-05'))
    const titleInput = screen.getByPlaceholderText('What\'s happening?')
    await user.type(titleInput, '  Coffee  ')
    await user.click(screen.getByRole('button', { name: 'Add event' }))

    // targetPerson(EVERYONE, people) resolves to the first non-archived person: lena.
    expect(onAddEvent).toHaveBeenCalledWith('p-lena', 'Coffee', '2026-07-05')
    // I-1 (final review): onAddEvent is a bare vi.fn() here (returns undefined/void), which
    // resolveOk treats as an immediate success — the draft resets. See the failure-path test
    // in page.test.tsx for the "does NOT reset on a real {error}" half of this contract.
    await waitFor(() => expect((titleInput as HTMLInputElement).value).toBe(''))
  })

  it('day ring: after clicking a day, that cell is aria-pressed and the previously selected one is not', async () => {
    const user = userEvent.setup()
    renderView()
    await user.click(dayButton('2026-07-05'))
    expect(dayButton('2026-07-05')).toHaveAttribute('aria-pressed', 'true')
    await user.click(dayButton('2026-07-06'))
    expect(dayButton('2026-07-06')).toHaveAttribute('aria-pressed', 'true')
    expect(dayButton('2026-07-05')).toHaveAttribute('aria-pressed', 'false')
  })

  it('edit flow: clicking an indigo pill loads Edit event with title+date, Save changes calls onUpdateEvent', async () => {
    const user = userEvent.setup()
    const { onUpdateEvent } = renderView()

    const pillLabel = evDisplay(
      { key: 'added:ev1', src: 'added', personId: 'p-lena', title: 'Dinner', date: '2026-07-15', recurring: false, eventId: 'ev1' },
      EVERYONE, people,
    )
    await user.click(screen.getByText(pillLabel))

    expect(screen.getByText('Edit event')).toBeInTheDocument()
    const titleInput = screen.getByPlaceholderText('What\'s happening?') as HTMLInputElement
    expect(titleInput.value).toBe('Dinner')
    const dateInputEl = screen.getByLabelText('Event date') as HTMLInputElement
    expect(dateInputEl.value).toBe('2026-07-15')

    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onUpdateEvent).toHaveBeenCalledWith('ev1', { title: 'Dinner', date: '2026-07-15' })
  })

  it('edit flow: Delete calls onDeleteEvent with the eventId', async () => {
    const user = userEvent.setup()
    const { onDeleteEvent } = renderView()

    const pillLabel = evDisplay(
      { key: 'added:ev1', src: 'added', personId: 'p-lena', title: 'Dinner', date: '2026-07-15', recurring: false, eventId: 'ev1' },
      EVERYONE, people,
    )
    await user.click(screen.getByText(pillLabel))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onDeleteEvent).toHaveBeenCalledWith('ev1')
  })

  it('edit flow: Cancel returns to "New event · …" with an empty title', async () => {
    const user = userEvent.setup()
    renderView()

    const pillLabel = evDisplay(
      { key: 'added:ev1', src: 'added', personId: 'p-lena', title: 'Dinner', date: '2026-07-15', recurring: false, eventId: 'ev1' },
      EVERYONE, people,
    )
    await user.click(screen.getByText(pillLabel))
    expect(screen.getByText('Edit event')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('New event · Lena')).toBeInTheDocument()
    expect((screen.getByPlaceholderText('What\'s happening?') as HTMLInputElement).value).toBe('')
  })

  it('pink pill click calls onOpenProfile(personId, secKey) and does NOT enter edit mode', async () => {
    const user = userEvent.setup()
    const { onOpenProfile } = renderView()

    const pinkPillLabel = evDisplay(
      { key: 'profile:s1:1', src: 'profile', personId: 'p-lena', title: 'Anniversary', date: '2026-07-20', recurring: false, secKey: 's1' },
      EVERYONE, people,
    )
    await user.click(screen.getByText(pinkPillLabel))

    expect(onOpenProfile).toHaveBeenCalledWith('p-lena', 's1')
    expect(screen.queryByText('Edit event')).not.toBeInTheDocument()
  })

  it('scope filtering is live: a person scope shows only that person\'s pills and drops the first-name prefix', () => {
    const personScope: Scope = { kind: 'person', id: 'p-lena', name: 'Lena Marchetti' }
    renderView({ scope: personScope })

    const scoped = collect({ userEvents: events, people, sections }, personScope)
    const lenaAdded = scoped.find((e) => e.eventId === 'ev1')!
    expect(evDisplay(lenaAdded, personScope, people)).toBe('Dinner')
    expect(screen.getByText('Dinner')).toBeInTheDocument()
    // Sam's event must not render under Lena's person scope.
    expect(screen.queryByText(/Standup/)).not.toBeInTheDocument()
  })

  it('switching the layout SegmentedControl to List hides the Month grid, and back to Month shows it again', async () => {
    const user = userEvent.setup()
    renderView()

    // MON header is unique to the Month grid.
    expect(screen.getByText('MON')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.queryByText('MON')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Month' }))
    expect(screen.getByText('MON')).toBeInTheDocument()
  })

  it('Split shows both the Month grid and the "Next 30 days" side list', async () => {
    const user = userEvent.setup()
    renderView()
    await user.click(screen.getByRole('button', { name: 'Split' }))
    expect(screen.getByText('MON')).toBeInTheDocument() // the grid is still present
    expect(screen.getByText('Next 30 days')).toBeInTheDocument()
  })

  it('Agenda shows the agenda groups and hides the Month grid', async () => {
    const user = userEvent.setup()
    renderView()
    // Grid day-cells carry a data-date attribute — unique to MonthGrid (AgendaList's own date
    // card uses only the weekday abbreviation + day number, no data-date hook).
    expect(dayButton('2026-07-01')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Agenda' }))
    expect(document.querySelector('[data-date="2026-07-01"]')).not.toBeInTheDocument()
    // Dinner (2026-07-15) falls inside the 31-day window from now (2026-07-12).
    expect(screen.getByText(/Dinner/)).toBeInTheDocument()
  })

  it('List shows past events too', async () => {
    const user = userEvent.setup()
    const pastEvent = evDoc({ $id: 'ev-past', personId: 'p-lena', title: 'OldThing', date: '2020-01-01' })
    renderView({ events: [...events, pastEvent] })
    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByText(/OldThing/)).toBeInTheDocument()
  })

  it('a row click in List on an added event switches the bar to Edit event (shared handler)', async () => {
    const user = userEvent.setup()
    renderView()
    await user.click(screen.getByRole('button', { name: 'List' }))

    const pillLabel = evDisplay(
      { key: 'added:ev1', src: 'added', personId: 'p-lena', title: 'Dinner', date: '2026-07-15', recurring: false, eventId: 'ev1' },
      EVERYONE, people,
    )
    await user.click(screen.getByText(pillLabel))
    expect(screen.getByText('Edit event')).toBeInTheDocument()
  })

  it('a pink row in List calls onOpenProfile(personId, secKey)', async () => {
    const user = userEvent.setup()
    const { onOpenProfile } = renderView()
    await user.click(screen.getByRole('button', { name: 'List' }))

    const pinkLabel = evDisplay(
      { key: 'profile:s1:1', src: 'profile', personId: 'p-lena', title: 'Anniversary', date: '2026-07-20', recurring: false, secKey: 's1' },
      EVERYONE, people,
    )
    await user.click(screen.getByText(pinkLabel))
    expect(onOpenProfile).toHaveBeenCalledWith('p-lena', 's1')
  })

  it('the .ics button downloads ALL people\'s events under EVERYONE, regardless of the active scope', async () => {
    const user = userEvent.setup()
    const personScope: Scope = { kind: 'person', id: 'p-lena', name: 'Lena Marchetti' }
    renderView({ scope: personScope })

    await user.click(screen.getByRole('button', { name: /Sync to calendar/ }))

    const expectedContent = toICS(collect({ userEvents: events, people, sections }, EVERYONE), people, now)
    expect(downloadFile).toHaveBeenCalledWith('social-calendar.ics', expectedContent, 'text/calendar;charset=utf-8')
    // The active scope is Lena-only, but the .ics content must still cover BOTH people
    // (ev1/p-lena AND ev2/p-sam) — this is the assertion that catches reusing the
    // scope-filtered list instead of a fresh collect(..., EVERYONE).
    expect(expectedContent).toContain('Lena — Dinner')
    expect(expectedContent).toContain('Sam — Standup')
  })

  it('M-6 (final review): the .ics button carries the §7.4 tooltip copy verbatim', () => {
    renderView()
    expect(
      screen.getByTitle('Download every date — birthdays repeat yearly — for Google / Apple Calendar'),
    ).toBeInTheDocument()
  })

  // T7 (M6): dated tasks reach the calendar as teal events through M5's existing `tasks` seam.

  it('a dated task for an in-scope person renders as a teal pill (data-src="task") on its day', () => {
    const tasks = datedTasksToEvents([
      task({ $id: 't1', personId: 'p-lena', title: 'Buy candles', date: '2026-07-10' }),
    ])
    renderView({ tasks })

    const cell = dayButton('2026-07-10').parentElement as HTMLElement
    const pill = cell.querySelector('[data-src="task"]')
    expect(pill).not.toBeNull()
    expect(pill).toHaveTextContent('Buy candles')
  })

  it('a dateless task and a thread (looseEnd) produce no pill, via the real datedTasksToEvents mapping', () => {
    const tasks = datedTasksToEvents([
      task({ $id: 't-dateless', personId: 'p-lena', title: 'No date task', date: '' }),
      task({ $id: 't-thread', personId: 'p-lena', title: 'Thread task', date: '2026-07-11', looseEnd: true }),
    ])
    renderView({ tasks })

    expect(screen.queryByText(/No date task/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Thread task/)).not.toBeInTheDocument()
  })

  it('an unassigned dated task (personId: "") produces no pill under everyone scope (D-M6-4)', () => {
    const tasks = datedTasksToEvents([
      task({ $id: 't-unassigned', personId: '', title: 'Unassigned task', date: '2026-07-10' }),
    ])
    renderView({ tasks })

    expect(screen.queryByText(/Unassigned task/)).not.toBeInTheDocument()
  })

  it('clicking a task pill routes to the board: onOpenTasks fires and onOpenProfile does not', async () => {
    const user = userEvent.setup()
    const tasks = datedTasksToEvents([
      task({ $id: 't1', personId: 'p-lena', title: 'Buy candles', date: '2026-07-10' }),
    ])
    const { onOpenTasks, onOpenProfile } = renderView({ tasks })

    await user.click(screen.getByText(/Buy candles/))

    expect(onOpenTasks).toHaveBeenCalledTimes(1)
    expect(onOpenProfile).not.toHaveBeenCalled()
  })

  it('the .ics export includes a dated task\'s title', async () => {
    const user = userEvent.setup()
    const tasks = datedTasksToEvents([
      task({ $id: 't1', personId: 'p-lena', title: 'Buy candles', date: '2026-07-10' }),
    ])
    renderView({ tasks })

    await user.click(screen.getByRole('button', { name: /Sync to calendar/ }))

    const expectedContent = toICS(collect({ userEvents: events, people, sections, tasks }, EVERYONE), people, now)
    expect(downloadFile).toHaveBeenCalledWith('social-calendar.ics', expectedContent, 'text/calendar;charset=utf-8')
    expect(expectedContent).toContain('Buy candles')
  })

  it('a task belonging to an out-of-scope person does not appear under person scope', () => {
    const tasks = datedTasksToEvents([
      task({ $id: 't-sam', personId: 'p-sam', title: 'Sam task', date: '2026-07-10' }),
    ])
    const personScope: Scope = { kind: 'person', id: 'p-lena', name: 'Lena Marchetti' }
    renderView({ tasks, scope: personScope })

    expect(screen.queryByText(/Sam task/)).not.toBeInTheDocument()
  })

  it('a task belonging to an out-of-scope person under person scope does appear under everyone scope', () => {
    const tasks = datedTasksToEvents([
      task({ $id: 't-sam', personId: 'p-sam', title: 'Sam task', date: '2026-07-10' }),
    ])
    renderView({ tasks })

    expect(screen.getByText(/Sam task/)).toBeInTheDocument()
  })
})
