import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CalendarPage from './page'
import { getCalendarData, saveEvent, updateEvent, deleteEvent } from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import { EVERYONE } from '@/src/domain/scope'
import type { PersonDoc, SectionDoc, EventDoc, SectionInput, TaskDoc } from '@/src/data/schema'

// M5 T7: CalendarPage composition test (Rule #7), scaffolded like timeline/page.test.tsx — a
// hoisted nav mock, `vi.mock('@/app/(app)/actions')`, `useScopeStore.setState` in beforeEach.
// `now` is NOT injectable here (CalendarPage owns `const [now] = useState(() => new Date())`,
// mirroring TimelinePage's stance), so fixtures are built relative to the REAL current date —
// deterministic in this environment (the sandbox clock is fixed for this session) and immune to
// which real month the suite happens to run in (month-rollover math is generic, see monthLabel()).

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
}))
vi.mock('@/app/(app)/actions', () => ({
  getCalendarData: vi.fn(),
  saveEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
}))

const mockedGetCalendarData = vi.mocked(getCalendarData)
const mockedSaveEvent = vi.mocked(saveEvent)
const mockedUpdateEvent = vi.mocked(updateEvent)
const mockedDeleteEvent = vi.mocked(deleteEvent)

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function dateInput(overrides: Partial<Extract<SectionInput, { type: 'date' }>>): SectionInput {
  return { type: 'date', label: 'Birthday', value: '2026-01-01', recurring: false, ...overrides }
}

function section(overrides: Partial<SectionDoc>): SectionDoc {
  return {
    $id: 's0', personId: 'p0', title: 'Section', description: '', sensitive: false, order: 0,
    inputs: [], updatedAt: '', ...overrides,
  }
}

function evDoc(overrides: Partial<EventDoc>): EventDoc {
  return { $id: 'e0', personId: 'p0', title: 'Event', date: '2026-01-01', updatedAt: '', ...overrides }
}

function task(overrides: Partial<TaskDoc>): TaskDoc {
  return {
    $id: 't0', personId: 'p0', listId: 'l0', title: 'Task', desc: '', date: '2026-01-01',
    looseEnd: false, done: false, order: 0, updatedAt: '', ...overrides,
  }
}

const lena = person({ $id: 'p-lena', name: 'Lena Marchetti' })
const people: PersonDoc[] = [lena]

// Real "now", captured once at module load — the page's own `new Date()` runs a moment later in
// the same test process, so both land on the same day.
const now = new Date()
const year = now.getFullYear()
const month = now.getMonth() // 0-based
const mm = String(month + 1).padStart(2, '0')
const thisMonthDate = `${year}-${mm}-05`
const nextMonth = (month + 1) % 12
const nextYear = month === 11 ? year + 1 : year
const nextMonthDate = `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}-05`

function monthLabel(y: number, m: number): string {
  return new Date(y, m, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

// M-8 (final review, a11y): day cells carry a human-readable aria-label instead of the raw ISO
// string, so tests query day cells by the stable `data-date` attribute instead of by accessible
// name — see MonthGrid.tsx/MonthGrid.test.tsx.
function dayButton(iso: string): HTMLElement {
  const el = document.querySelector(`[data-date="${iso}"]`)
  if (!el) throw new Error(`no day cell for ${iso}`)
  return el as HTMLElement
}

async function typeAndClickDay(user: ReturnType<typeof userEvent.setup>, title: string, isoDate: string) {
  // M16.1 T5: getCalendarData now runs through cacheRead, which awaits its own IndexedDB write
  // after the loader resolves and before the page's `.then()` fires — a `waitFor(mocked called)`
  // gate no longer implies the view has rendered, so this first post-load query must poll.
  await user.type(await screen.findByPlaceholderText('What\'s happening?'), title)
  await user.click(dayButton(isoDate))
}

describe('calendar page wire (T7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useScopeStore.setState({ scope: EVERYONE })
  })

  it('loads getCalendarData on mount and renders a loaded event\'s pill', async () => {
    mockedGetCalendarData.mockResolvedValue({
      events: [evDoc({ $id: 'ev-1', personId: 'p-lena', title: 'Dinner', date: thisMonthDate })],
      people,
      sections: [],
      tasks: [],
    })

    render(<CalendarPage />)

    await waitFor(() => expect(mockedGetCalendarData).toHaveBeenCalled())
    expect(await screen.findByText('Lena — Dinner')).toBeInTheDocument()
  })

  it('renders a role=alert fatal branch and no calendar body when getCalendarData returns {error}', async () => {
    mockedGetCalendarData.mockResolvedValue({ error: 'Could not load your calendar. Please try again.' })

    render(<CalendarPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your calendar. Please try again.')
    expect(screen.queryByText('Events')).not.toBeInTheDocument()
    expect(screen.queryByText('MON')).not.toBeInTheDocument()
  })

  it('add flow end to end: saveEvent fires, a refetch runs, and the new event\'s indigo pill renders', async () => {
    const user = userEvent.setup()
    mockedGetCalendarData
      .mockResolvedValueOnce({ events: [], people, sections: [], tasks: [] })
      .mockResolvedValueOnce({
        events: [evDoc({ $id: 'ev-new', personId: 'p-lena', title: 'Coffee', date: thisMonthDate })],
        people,
        sections: [],
        tasks: [],
      })
    mockedSaveEvent.mockResolvedValue({ event: evDoc({ $id: 'ev-new', personId: 'p-lena', title: 'Coffee', date: thisMonthDate }) })

    render(<CalendarPage />)
    await waitFor(() => expect(mockedGetCalendarData).toHaveBeenCalledTimes(1))

    await typeAndClickDay(user, 'Coffee', thisMonthDate)
    await user.click(screen.getByRole('button', { name: 'Add event' }))

    expect(mockedSaveEvent).toHaveBeenCalledWith('p-lena', 'Coffee', thisMonthDate)
    await waitFor(() => expect(mockedGetCalendarData).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Lena — Coffee')).toBeInTheDocument()
    expect(screen.getByText(monthLabel(year, month))).toBeInTheDocument()
    // I-1 (final review): a SUCCESSFUL saveEvent clears the draft (unlike the failed-mutation
    // case below, which must leave it in place).
    await waitFor(() => {
      expect((screen.getByPlaceholderText('What\'s happening?') as HTMLInputElement).value).toBe('')
    })
  })

  it('month jump: adding an event dated in a different month moves the {Month} {Year} label to that month', async () => {
    const user = userEvent.setup()
    mockedGetCalendarData
      .mockResolvedValueOnce({ events: [], people, sections: [], tasks: [] })
      .mockResolvedValueOnce({
        events: [evDoc({ $id: 'ev-new', personId: 'p-lena', title: 'Trip', date: nextMonthDate })],
        people,
        sections: [],
        tasks: [],
      })
    mockedSaveEvent.mockResolvedValue({ event: evDoc({ $id: 'ev-new', personId: 'p-lena', title: 'Trip', date: nextMonthDate }) })

    render(<CalendarPage />)
    await waitFor(() => expect(mockedGetCalendarData).toHaveBeenCalledTimes(1))

    // M16.1 T5: getCalendarData now runs through cacheRead, which awaits its own IndexedDB write
    // after the loader resolves and before the page's `.then()` fires — poll rather than assume
    // the view already rendered. (An early abort here would also leave this test's SECOND
    // mockResolvedValueOnce unconsumed, corrupting the mount-load of whichever test runs next in
    // this file — vi.clearAllMocks() clears call history, not queued Once implementations.)
    await user.type(await screen.findByPlaceholderText('What\'s happening?'), 'Trip')
    const dateField = screen.getByLabelText('Event date')
    await user.clear(dateField)
    await user.type(dateField, nextMonthDate)
    await user.click(screen.getByRole('button', { name: 'Add event' }))

    expect(mockedSaveEvent).toHaveBeenCalledWith('p-lena', 'Trip', nextMonthDate)
    await waitFor(() => expect(mockedGetCalendarData).toHaveBeenCalledTimes(2))
    expect(await screen.findByText(monthLabel(nextYear, nextMonth))).toBeInTheDocument()
  })

  it('edit flow: clicking an indigo pill switches to Edit event; Save changes calls updateEvent and refetches', async () => {
    const user = userEvent.setup()
    mockedGetCalendarData.mockResolvedValueOnce({
      events: [evDoc({ $id: 'ev-1', personId: 'p-lena', title: 'Dinner', date: thisMonthDate })],
      people,
      sections: [],
      tasks: [],
    }).mockResolvedValueOnce({
      events: [evDoc({ $id: 'ev-1', personId: 'p-lena', title: 'Dinner Updated', date: thisMonthDate })],
      people,
      sections: [],
      tasks: [],
    })
    mockedUpdateEvent.mockResolvedValue({ ok: true })

    render(<CalendarPage />)
    await screen.findByText('Lena — Dinner')

    await user.click(await screen.findByText('Lena — Dinner'))
    expect(screen.getByText('Edit event')).toBeInTheDocument()

    const titleInput = screen.getByPlaceholderText('What\'s happening?')
    await user.type(titleInput, ' Updated')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(mockedUpdateEvent).toHaveBeenCalledWith('ev-1', { title: 'Dinner Updated', date: thisMonthDate })
    await waitFor(() => expect(mockedGetCalendarData).toHaveBeenCalledTimes(2))
  })

  it('edit flow: Delete calls deleteEvent with the eventId and triggers a refetch (M-10b)', async () => {
    const user = userEvent.setup()
    mockedGetCalendarData.mockResolvedValue({
      events: [evDoc({ $id: 'ev-1', personId: 'p-lena', title: 'Dinner', date: thisMonthDate })],
      people,
      sections: [],
      tasks: [],
    })
    mockedDeleteEvent.mockResolvedValue({ ok: true })

    render(<CalendarPage />)
    await screen.findByText('Lena — Dinner')
    await waitFor(() => expect(mockedGetCalendarData).toHaveBeenCalledTimes(1))

    await user.click(screen.getByText('Lena — Dinner'))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(mockedDeleteEvent).toHaveBeenCalledWith('ev-1')
    // M-10(b): add and update both assert the post-mutation refetch; delete did not.
    await waitFor(() => expect(mockedGetCalendarData).toHaveBeenCalledTimes(2))
  })

  it('M-10(a): a scope change after mount re-filters client-side and does NOT trigger a refetch', async () => {
    mockedGetCalendarData.mockResolvedValue({
      events: [evDoc({ $id: 'ev-1', personId: 'p-lena', title: 'Dinner', date: thisMonthDate })],
      people,
      sections: [],
      tasks: [],
    })

    render(<CalendarPage />)
    await screen.findByText('Lena — Dinner')
    await waitFor(() => expect(mockedGetCalendarData).toHaveBeenCalledTimes(1))

    useScopeStore.setState({ scope: { kind: 'person', id: 'p-lena', name: 'Lena Marchetti' } })

    // The pill re-renders under the new (person) scope — bare title, no first-name prefix —
    // proving the scope change was picked up client-side, with no second load call.
    expect(await screen.findByText('Dinner')).toBeInTheDocument()
    expect(mockedGetCalendarData).toHaveBeenCalledTimes(1)
  })

  it('I-1 (final review): a failed saveEvent shows the error banner but leaves the draft — title stays in the input, no refetch', async () => {
    const user = userEvent.setup()
    mockedGetCalendarData.mockResolvedValue({ events: [], people, sections: [], tasks: [] })
    mockedSaveEvent.mockResolvedValue({ error: 'Could not save this event. Please try again.' })

    render(<CalendarPage />)
    await waitFor(() => expect(mockedGetCalendarData).toHaveBeenCalledTimes(1))

    await typeAndClickDay(user, 'Coffee', thisMonthDate)
    await user.click(screen.getByRole('button', { name: 'Add event' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save this event. Please try again.')
    expect(mockedGetCalendarData).toHaveBeenCalledTimes(1)
    // The whole point of I-1: the draft must SURVIVE the failure so the user can retry — before
    // the fix, resetDraft() ran unconditionally right after firing onAddEvent, wiping the title
    // out from under this exact banner.
    expect((screen.getByPlaceholderText('What\'s happening?') as HTMLInputElement).value).toBe('Coffee')
    expect((screen.getByLabelText('Event date') as HTMLInputElement).value).toBe(thisMonthDate)
  })

  it('pink pill navigation: clicking a pink pill scopes to the person and navigates to /profile/{id}?section={secKey}', async () => {
    const user = userEvent.setup()
    mockedGetCalendarData.mockResolvedValue({
      events: [],
      people,
      sections: [
        section({
          $id: 'sec-bday', personId: 'p-lena',
          inputs: [dateInput({ label: 'Birthday', value: thisMonthDate, recurring: false })],
        }),
      ],
      tasks: [],
    })

    render(<CalendarPage />)
    await user.click(await screen.findByText('Lena — Birthday'))

    expect(useScopeStore.getState().scope).toEqual({ kind: 'person', id: 'p-lena', name: 'Lena Marchetti' })
    expect(nav.push).toHaveBeenCalledWith('/profile/p-lena?section=sec-bday')
  })

  it('month nav: › then ‹ returns to the starting label', async () => {
    const user = userEvent.setup()
    mockedGetCalendarData.mockResolvedValue({ events: [], people, sections: [], tasks: [] })

    render(<CalendarPage />)
    const startingLabel = await screen.findByText(monthLabel(year, month))
    expect(startingLabel).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next month' }))
    await user.click(screen.getByRole('button', { name: 'Previous month' }))

    expect(screen.getByText(monthLabel(year, month))).toBeInTheDocument()
  })

  it('crossing December rolls the year over', async () => {
    const user = userEvent.setup()
    mockedGetCalendarData.mockResolvedValue({ events: [], people, sections: [], tasks: [] })

    render(<CalendarPage />)
    await screen.findByText(monthLabel(year, month))

    // Click › enough times to pass December and land on January of the following year, no
    // matter which real month the suite happens to run in.
    const stepsToJanuary = ((11 - month + 12) % 12) + 1
    const nextButton = screen.getByRole('button', { name: 'Next month' })
    for (let i = 0; i < stepsToJanuary; i++) {
      await user.click(nextButton)
    }

    expect(screen.getByText(monthLabel(year + 1, 0))).toBeInTheDocument()
  })

  it('T7: passes the mapped tasks through — exactly one data-src="task" pill renders for a dated task, dropping a dateless task and a thread', async () => {
    mockedGetCalendarData.mockResolvedValue({
      events: [],
      people,
      sections: [],
      tasks: [
        task({ $id: 't-dated', personId: 'p-lena', title: 'Buy candles', date: thisMonthDate }),
        task({ $id: 't-dateless', personId: 'p-lena', title: 'No date task', date: '' }),
        task({ $id: 't-thread', personId: 'p-lena', title: 'Thread task', date: thisMonthDate, looseEnd: true }),
      ],
    })

    render(<CalendarPage />)

    await screen.findByText(/Buy candles/)
    expect(document.querySelectorAll('[data-src="task"]')).toHaveLength(1)
    expect(screen.queryByText(/No date task/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Thread task/)).not.toBeInTheDocument()
  })
})
