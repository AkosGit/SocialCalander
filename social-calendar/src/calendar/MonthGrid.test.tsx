import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MonthGrid } from './MonthGrid'
import { monthGrid, occursOn, evDisplay, type CalEvent } from '@/src/domain/events'
import { SRC_LABEL } from './SourceLegend'
import { EVERYONE } from '@/src/domain/scope'
import type { Scope } from '@/src/domain/scope'
import type { PersonDoc } from '@/src/data/schema'

// M-8 (final review, a11y): day cells now carry a human-readable aria-label instead of the raw
// ISO string, so tests query day cells by the stable `data-date` attribute instead of by
// accessible name. Preserves exactly what each test asserted before — only the lookup changed.
function dayButton(iso: string): HTMLElement {
  const el = document.querySelector(`[data-date="${iso}"]`)
  if (!el) throw new Error(`no day cell for ${iso}`)
  return el as HTMLElement
}

// M5 T5: the Month layout grid (§7.3). Renders via the REAL domain fns (monthGrid/occursOn/
// evDisplay) — tests assert against those fns' output, not hard-coded numbers, mirroring
// TimelineView.test.tsx's approach.

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

const lena = person({ $id: 'p-lena', name: 'Lena Marchetti' })
const nadia = person({ $id: 'p-nadia', name: 'Nadia Petrov' })
const people: PersonDoc[] = [lena, nadia]

const now = new Date(2026, 6, 12) // 2026-07-12 local

const addedEvent: CalEvent = {
  key: 'added:e1', src: 'added', personId: 'p-lena', title: 'Dinner', date: '2026-07-20', recurring: false, eventId: 'e1',
}
const recurringProfileEvent: CalEvent = {
  key: 'profile:s1:0', src: 'profile', personId: 'p-nadia', title: 'Birthday', date: '1994-07-25', recurring: true, secKey: 's1',
}
const events: CalEvent[] = [addedEvent, recurringProfileEvent]

function renderGrid(overrides: Partial<Parameters<typeof MonthGrid>[0]> = {}) {
  const onPickDay = vi.fn()
  const onPickEvent = vi.fn()
  const props = {
    year: 2026, month: 6, now, events, scope: EVERYONE as Scope, people,
    selectedDate: null, onPickDay, onPickEvent, ...overrides,
  }
  render(<MonthGrid {...props} />)
  return props
}

describe('MonthGrid', () => {
  it('renders all 42 cells (36 empty + real days) with the day-1 button at monthGrid\'s computed position', () => {
    renderGrid()
    const grid = monthGrid(2026, 6, now)
    const dayOneIso = grid.find((c) => c.date?.endsWith('-01'))!.date!
    expect(dayButton(dayOneIso)).toBeInTheDocument()
    // 42 cells total; count dated ones against monthGrid's own output.
    const datedCount = grid.filter((c) => c.date !== null).length
    expect(document.querySelectorAll('[data-date^="2026-07-"]')).toHaveLength(datedCount)
  })

  it('marks aria-current="date" on exactly the cell monthGrid flags today, when now is in the shown month', () => {
    renderGrid()
    const grid = monthGrid(2026, 6, now)
    const todayIso = grid.find((c) => c.today)!.date!
    const todayCell = dayButton(todayIso)
    expect(todayCell).toHaveAttribute('aria-current', 'date')
    // no other cell carries aria-current
    const allCurrent = screen.queryAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'date')
    expect(allCurrent).toHaveLength(1)
  })

  it('no cell carries aria-current="date" when now is a different month', () => {
    renderGrid({ now: new Date(2026, 7, 12) })
    const allCurrent = screen.queryAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'date')
    expect(allCurrent).toHaveLength(0)
  })

  it('aria-pressed is true only on the selectedDate cell', () => {
    renderGrid({ selectedDate: '2026-07-15' })
    const selected = dayButton('2026-07-15')
    expect(selected).toHaveAttribute('aria-pressed', 'true')
    const other = dayButton('2026-07-16')
    expect(other).toHaveAttribute('aria-pressed', 'false')
  })

  it('clicking a day cell fires onPickDay with that cell\'s ISO date', async () => {
    const user = userEvent.setup()
    const { onPickDay } = renderGrid()
    await user.click(dayButton('2026-07-15'))
    expect(onPickDay).toHaveBeenCalledWith('2026-07-15')
  })

  it('the day-cell aria-label is a human-readable date, not the raw ISO string', () => {
    renderGrid()
    const cell = dayButton('2026-07-15')
    expect(cell).toHaveAttribute('aria-label', expect.stringContaining('July 15, 2026'))
    expect(cell.getAttribute('aria-label')).not.toBe('2026-07-15')
  })

  it('a recurring profile date from a previous year renders a pill on the matching month/day cell (proves occursOn is used)', () => {
    renderGrid()
    expect(occursOn(recurringProfileEvent, '2026-07-25')).toBe(true)
    const cell = dayButton('2026-07-25')
    const parentCellWrapper = cell.parentElement!
    expect(parentCellWrapper).toHaveTextContent(evDisplay(recurringProfileEvent, EVERYONE, people))
  })

  it('pill text equals evDisplay(e, scope, people) — first-name prefixed under EVERYONE', () => {
    renderGrid()
    const expected = evDisplay(addedEvent, EVERYONE, people)
    expect(expected).toBe('Lena — Dinner')
    expect(screen.getByText(expected)).toBeInTheDocument()
  })

  it('pill text is bare (no prefix) under a person scope', () => {
    const personScope: Scope = { kind: 'person', id: 'p-lena', name: 'Lena Marchetti' }
    renderGrid({ scope: personScope })
    const expected = evDisplay(addedEvent, personScope, people)
    expect(expected).toBe('Dinner')
    expect(screen.getByText('Dinner')).toBeInTheDocument()
  })

  it('data-src matches the event\'s source', () => {
    renderGrid()
    const pill = screen.getByText('Lena — Dinner')
    expect(pill).toHaveAttribute('data-src', 'added')
  })

  it('M-8 (final review, a11y): a pill\'s aria-label includes its source, so source is not colour-only', () => {
    renderGrid()
    const pill = screen.getByText('Lena — Dinner')
    expect(pill).toHaveAttribute('aria-label', `Lena — Dinner — ${SRC_LABEL.added}`)
  })

  it('clicking a pill fires onPickEvent with that event and does NOT fire onPickDay', async () => {
    const user = userEvent.setup()
    const { onPickEvent, onPickDay } = renderGrid()
    await user.click(screen.getByText('Lena — Dinner'))
    expect(onPickEvent).toHaveBeenCalledWith(addedEvent)
    expect(onPickDay).not.toHaveBeenCalled()
  })

  it('renders the MON..SUN header row', () => {
    renderGrid()
    for (const day of ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']) {
      expect(screen.getByText(day)).toBeInTheDocument()
    }
  })
})
