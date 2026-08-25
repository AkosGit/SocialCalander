import { describe, it, expect } from 'vitest'
import {
  collect, evDisplay, colorFor, evDate, monthGrid, occursOn, upcoming, agenda, eventList, toICS,
  isoLocalDate, localDateFromISO, targetPerson,
  type CalEvent, type CalTask,
} from './events'
import type { Scope } from './scope'
import { EVERYONE } from './scope'
import type { EventDoc, PersonDoc, SectionDoc, SectionInput } from '../data/schema'

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function section(overrides: Partial<SectionDoc>): SectionDoc {
  return {
    $id: 's0', personId: 'p0', title: 'Section', description: '', sensitive: false, order: 0,
    inputs: [], updatedAt: '', ...overrides,
  }
}

function dateInput(overrides: Partial<Extract<SectionInput, { type: 'date' }>>): SectionInput {
  return { type: 'date', label: 'Birthday', value: '2026-03-01', recurring: false, ...overrides }
}

function textInput(overrides: Partial<Extract<SectionInput, { type: 'text' }>>): SectionInput {
  return { type: 'text', label: 'Note', value: 'hello', ...overrides }
}

function evDoc(overrides: Partial<EventDoc>): EventDoc {
  return { $id: 'e0', personId: 'p0', title: 'Event', date: '2026-05-01', updatedAt: '', ...overrides }
}

function task(overrides: Partial<CalTask>): CalTask {
  return { $id: 't0', personId: 'p0', title: 'Task', date: '2026-06-01', ...overrides }
}

describe('collect', () => {
  it('creates a profile event from a date input with a non-empty value, carrying recurring + secKey', () => {
    const people = [person({ $id: 'lena' })]
    const sections = [section({
      $id: 'sec1', personId: 'lena',
      inputs: [dateInput({ label: 'Birthday', value: '2026-03-01', recurring: true })],
    })]
    const result = collect({ userEvents: [], people, sections }, EVERYONE)
    expect(result).toEqual([
      {
        key: 'profile:sec1:0', src: 'profile', personId: 'lena', title: 'Birthday',
        date: '2026-03-01', recurring: true, secKey: 'sec1',
      },
    ])
  })

  it('skips a date input whose value is empty string', () => {
    const people = [person({ $id: 'lena' })]
    const sections = [section({
      $id: 'sec1', personId: 'lena',
      inputs: [dateInput({ value: '' })],
    })]
    const result = collect({ userEvents: [], people, sections }, EVERYONE)
    expect(result).toEqual([])
  })

  it('skips a non-date input entirely', () => {
    const people = [person({ $id: 'lena' })]
    const sections = [section({
      $id: 'sec1', personId: 'lena',
      inputs: [textInput({})],
    })]
    const result = collect({ userEvents: [], people, sections }, EVERYONE)
    expect(result).toEqual([])
  })

  it('indexes multiple date inputs within one section into distinct keys', () => {
    const people = [person({ $id: 'lena' })]
    const sections = [section({
      $id: 'sec1', personId: 'lena',
      inputs: [
        textInput({}),
        dateInput({ label: 'Birthday', value: '2026-03-01', recurring: true }),
        dateInput({ label: 'Anniversary', value: '2026-07-04', recurring: false }),
      ],
    })]
    const result = collect({ userEvents: [], people, sections }, EVERYONE)
    expect(result.map((e) => e.key)).toEqual(['profile:sec1:1', 'profile:sec1:2'])
    expect(result.map((e) => e.title)).toEqual(['Birthday', 'Anniversary'])
  })

  it('creates an added event from userEvents, carrying eventId and recurring:false', () => {
    const people = [person({ $id: 'lena' })]
    const userEvents = [evDoc({ $id: 'ev1', personId: 'lena', title: 'Dinner', date: '2026-08-01' })]
    const result = collect({ userEvents, people, sections: [] }, EVERYONE)
    expect(result).toEqual([
      {
        key: 'added:ev1', src: 'added', personId: 'lena', title: 'Dinner',
        date: '2026-08-01', recurring: false, eventId: 'ev1',
      },
    ])
  })

  it('creates a task event from tasks, carrying taskId', () => {
    const people = [person({ $id: 'lena' })]
    const tasks = [task({ $id: 'tk1', personId: 'lena', title: 'Send gift', date: '2026-09-01' })]
    const result = collect({ userEvents: [], people, sections: [], tasks }, EVERYONE)
    expect(result).toEqual([
      {
        key: 'task:tk1', src: 'task', personId: 'lena', title: 'Send gift',
        date: '2026-09-01', recurring: false, taskId: 'tk1',
      },
    ])
  })

  it('omits task events entirely when tasks is not passed', () => {
    const people = [person({ $id: 'lena' })]
    const result = collect({ userEvents: [], people, sections: [] }, EVERYONE)
    expect(result).toEqual([])
  })

  it('returns profile, added, then task events in that order — not sorted', () => {
    const people = [person({ $id: 'lena' })]
    const sections = [section({
      $id: 'sec1', personId: 'lena', inputs: [dateInput({ value: '2026-12-01' })],
    })]
    const userEvents = [evDoc({ $id: 'ev1', personId: 'lena', date: '2026-01-01' })]
    const tasks = [task({ $id: 'tk1', personId: 'lena', date: '2026-06-01' })]
    const result = collect({ userEvents, people, sections, tasks }, EVERYONE)
    expect(result.map((e) => e.src)).toEqual(['profile', 'added', 'task'])
  })

  it('keys stay unique across sources even when the underlying $id collides', () => {
    const people = [person({ $id: 'lena' })]
    const sections = [section({
      $id: 'x', personId: 'lena', inputs: [dateInput({ value: '2026-12-01' })],
    })]
    const userEvents = [evDoc({ $id: 'x', personId: 'lena' })]
    const tasks = [task({ $id: 'x', personId: 'lena' })]
    const result = collect({ userEvents, people, sections, tasks }, EVERYONE)
    const keys = result.map((e) => e.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).toEqual(['profile:x:0', 'added:x', 'task:x'])
  })

  it('everyone scope includes non-archived people across every circle, excludes an archived person entirely', () => {
    const people = [
      person({ $id: 'p1', circleId: 'work', archived: false }),
      person({ $id: 'p2', circleId: 'family', archived: false }),
      person({ $id: 'p3', circleId: 'family', archived: true }),
    ]
    const sections = [
      section({ $id: 's1', personId: 'p1', inputs: [dateInput({ value: '2026-01-01' })] }),
      section({ $id: 's2', personId: 'p2', inputs: [dateInput({ value: '2026-02-01' })] }),
      section({ $id: 's3', personId: 'p3', inputs: [dateInput({ value: '2026-03-01' })] }),
    ]
    const userEvents = [
      evDoc({ $id: 'e1', personId: 'p1' }),
      evDoc({ $id: 'e3', personId: 'p3' }),
    ]
    const result = collect({ userEvents, people, sections }, EVERYONE)
    expect(result.map((e) => e.personId)).toEqual(['p1', 'p2', 'p1'])
  })

  it('circle scope includes only that circle\'s members', () => {
    const people = [
      person({ $id: 'p1', circleId: 'work', archived: false }),
      person({ $id: 'p2', circleId: 'family', archived: false }),
    ]
    const sections = [
      section({ $id: 's1', personId: 'p1', inputs: [dateInput({ value: '2026-01-01' })] }),
      section({ $id: 's2', personId: 'p2', inputs: [dateInput({ value: '2026-02-01' })] }),
    ]
    const scope: Scope = { kind: 'circle', id: 'work', name: 'Work' }
    const result = collect({ userEvents: [], people, sections }, scope)
    expect(result.map((e) => e.personId)).toEqual(['p1'])
  })

  it('person scope includes only that person\'s events', () => {
    const people = [
      person({ $id: 'p1', archived: false }),
      person({ $id: 'p2', archived: false }),
    ]
    const userEvents = [
      evDoc({ $id: 'e1', personId: 'p1' }),
      evDoc({ $id: 'e2', personId: 'p2' }),
    ]
    const scope: Scope = { kind: 'person', id: 'p1', name: 'P1' }
    const result = collect({ userEvents, people, sections: [] }, scope)
    expect(result.map((e) => e.eventId)).toEqual(['e1'])
  })
})

describe('evDisplay', () => {
  const people = [person({ $id: 'lena', name: 'Lena Marchetti' })]

  it('person scope returns the bare title, no prefix', () => {
    const e: CalEvent = {
      key: 'k', src: 'added', personId: 'lena', title: 'Dinner', date: '2026-01-01', recurring: false,
    }
    const scope: Scope = { kind: 'person', id: 'lena', name: 'Lena Marchetti' }
    expect(evDisplay(e, scope, people)).toBe('Dinner')
  })

  it('everyone scope prefixes the resolved person\'s first name with an em-dash', () => {
    const e: CalEvent = {
      key: 'k', src: 'added', personId: 'lena', title: 'Dinner', date: '2026-01-01', recurring: false,
    }
    expect(evDisplay(e, EVERYONE, people)).toBe('Lena — Dinner')
  })

  it('circle scope also prefixes the first name (group scope)', () => {
    const e: CalEvent = {
      key: 'k', src: 'added', personId: 'lena', title: 'Dinner', date: '2026-01-01', recurring: false,
    }
    const scope: Scope = { kind: 'circle', id: 'family', name: 'Family' }
    expect(evDisplay(e, scope, people)).toBe('Lena — Dinner')
  })

  it('unknown personId under group scope defensively returns the bare title', () => {
    const e: CalEvent = {
      key: 'k', src: 'added', personId: 'ghost', title: 'Dinner', date: '2026-01-01', recurring: false,
    }
    expect(evDisplay(e, EVERYONE, people)).toBe('Dinner')
  })
})

describe('colorFor', () => {
  it('profile → pink', () => expect(colorFor('profile')).toBe('pink'))
  it('added → indigo', () => expect(colorFor('added')).toBe('indigo'))
  it('task → teal', () => expect(colorFor('task')).toBe('teal'))
})

describe('evDate', () => {
  const now = new Date(2026, 6, 12) // 2026-07-12 local

  function ev(overrides: Partial<CalEvent>): CalEvent {
    return {
      key: 'k', src: 'profile', personId: 'p0', title: 'T', date: '2026-01-01', recurring: false, ...overrides,
    }
  }

  it('non-recurring: returns the date unchanged', () => {
    expect(evDate(ev({ date: '2026-01-01', recurring: false }), now)).toBe('2026-01-01')
  })

  it('recurring, month/day earlier this year than now: rolls forward to next year', () => {
    expect(evDate(ev({ date: '2020-01-05', recurring: true }), now)).toBe('2027-01-05')
  })

  it('recurring, month/day later this year than now: stays this year', () => {
    expect(evDate(ev({ date: '2020-12-25', recurring: true }), now)).toBe('2026-12-25')
  })

  it('recurring, month/day exactly today: stays this year (not treated as passed)', () => {
    expect(evDate(ev({ date: '2020-07-12', recurring: true }), now)).toBe('2026-07-12')
  })

  it('recurring Feb 29 leap day: clamps to Feb 28 in non-leap year and keeps Feb 29 in leap year', () => {
    expect(evDate(ev({ date: '1996-02-29', recurring: true }), now)).toBe('2027-02-28')
    const leapYearNow = new Date(2028, 1, 15) // 2028-02-15
    expect(evDate(ev({ date: '1996-02-29', recurring: true }), leapYearNow)).toBe('2028-02-29')
  })
})

describe('monthGrid', () => {
  const now = new Date(2026, 6, 12) // 2026-07-12 local

  it('returns exactly 42 cells', () => {
    expect(monthGrid(2026, 6, now)).toHaveLength(42)
  })

  it('July 2026 (starts Wednesday) has lead 2: day 1 at index 2, indices 0-1 null', () => {
    const grid = monthGrid(2026, 6, now)
    expect(new Date(2026, 6, 1).getDay()).toBe(3) // Wednesday — confirms the worked example
    expect(grid[0].date).toBeNull()
    expect(grid[1].date).toBeNull()
    expect(grid[2].date).toBe('2026-07-01')
  })

  it('a month starting Monday has lead 0: day 1 at index 0', () => {
    const grid = monthGrid(2026, 5, now) // June 2026
    expect(new Date(2026, 5, 1).getDay()).toBe(1) // Monday
    expect(grid[0].date).toBe('2026-06-01')
  })

  it('a month starting Sunday has lead 6: day 1 at index 6, indices 0-5 null', () => {
    const grid = monthGrid(2026, 1, now) // Feb 2026
    expect(new Date(2026, 1, 1).getDay()).toBe(0) // Sunday
    for (let i = 0; i < 6; i++) expect(grid[i].date).toBeNull()
    expect(grid[6].date).toBe('2026-02-01')
  })

  it('flags today true only for the matching cell when now is in the displayed month', () => {
    const grid = monthGrid(2026, 6, now) // July 2026, now = July 12
    const todayCells = grid.filter((c) => c.today)
    expect(todayCells).toHaveLength(1)
    expect(todayCells[0].date).toBe('2026-07-12')
  })

  it('flags today false everywhere when now is a different month', () => {
    const grid = monthGrid(2026, 6, new Date(2026, 7, 12)) // displaying July, but now is August
    expect(grid.every((c) => !c.today)).toBe(true)
  })

  it('trailing cells beyond the last day of the month are null', () => {
    const grid = monthGrid(2026, 6, now) // July 2026: 31 days, lead 2 -> last real day at index 32
    expect(grid[32].date).toBe('2026-07-31')
    for (let i = 33; i < 42; i++) expect(grid[i].date).toBeNull()
  })
})

describe('occursOn', () => {
  function ev(overrides: Partial<CalEvent>): CalEvent {
    return {
      key: 'k', src: 'profile', personId: 'p0', title: 'T', date: '2026-07-12', recurring: false, ...overrides,
    }
  }

  it('non-recurring: exact date match returns true', () => {
    expect(occursOn(ev({ date: '2026-07-12', recurring: false }), '2026-07-12')).toBe(true)
  })

  it('non-recurring: different date returns false', () => {
    expect(occursOn(ev({ date: '2026-07-12', recurring: false }), '2026-07-13')).toBe(false)
  })

  it('recurring: month+day match regardless of year returns true', () => {
    expect(occursOn(ev({ date: '1994-03-14', recurring: true }), '2026-03-14')).toBe(true)
  })

  it('recurring: month+day mismatch returns false', () => {
    expect(occursOn(ev({ date: '1994-03-14', recurring: true }), '2026-03-15')).toBe(false)
  })
})

describe('upcoming', () => {
  const now = new Date(2026, 6, 12) // 2026-07-12 local

  function ev(overrides: Partial<CalEvent>): CalEvent {
    return {
      key: 'k', src: 'added', personId: 'p0', title: 'T', date: '2026-07-12', recurring: false, ...overrides,
    }
  }

  it('includes an in-window future one-off event', () => {
    const e = ev({ key: 'future', date: '2026-07-20' })
    const result = upcoming([e], now)
    expect(result).toEqual([{ event: e, date: '2026-07-20' }])
  })

  it('includes an event dated today (boundary inclusive)', () => {
    const e = ev({ key: 'today', date: '2026-07-12' })
    const result = upcoming([e], now)
    expect(result).toEqual([{ event: e, date: '2026-07-12' }])
  })

  it('excludes a past one-off event', () => {
    const e = ev({ key: 'past', date: '2026-07-01' })
    expect(upcoming([e], now)).toEqual([])
  })

  it('rolls a recurring date into the window', () => {
    const e = ev({ key: 'recurring', date: '1990-07-25', recurring: true })
    const result = upcoming([e], now)
    expect(result).toEqual([{ event: e, date: '2026-07-25' }])
  })

  it('excludes an event just beyond the default 31-day window', () => {
    const e = ev({ key: 'toofar', date: '2026-08-13' })
    expect(upcoming([e], now)).toEqual([])
  })

  it('sorts results ascending by date', () => {
    const late = ev({ key: 'late', date: '2026-07-25' })
    const early = ev({ key: 'early', date: '2026-07-15' })
    const result = upcoming([late, early], now)
    expect(result.map((r) => r.date)).toEqual(['2026-07-15', '2026-07-25'])
  })

  it('a custom days argument narrows the set (excludes what the default window includes)', () => {
    const e = ev({ key: 'mid', date: '2026-07-25' }) // within default 31-day window (ends 2026-08-12)
    expect(upcoming([e], now)).toHaveLength(1)
    expect(upcoming([e], now, 10)).toEqual([]) // days=10 window ends 2026-07-22
  })

  it('a custom days argument widens the set (includes what the default window excludes)', () => {
    const e = ev({ key: 'far', date: '2026-08-15' }) // beyond default window (ends 2026-08-12)
    expect(upcoming([e], now)).toEqual([])
    expect(upcoming([e], now, 40)).toHaveLength(1) // days=40 window ends 2026-08-21
  })
})

describe('agenda', () => {
  const now = new Date(2026, 6, 12) // 2026-07-12 local

  function ev(overrides: Partial<CalEvent>): CalEvent {
    return {
      key: 'k', src: 'added', personId: 'p0', title: 'T', date: '2026-07-12', recurring: false, ...overrides,
    }
  }

  it('groups two events on the same day into one group', () => {
    const e1 = ev({ key: 'e1', date: '2026-07-20' })
    const e2 = ev({ key: 'e2', date: '2026-07-20' })
    const result = agenda([e1, e2], now)
    expect(result).toEqual([{ date: '2026-07-20', events: [e1, e2] }])
  })

  it('orders groups by ascending date, each group carrying its own events', () => {
    const early = ev({ key: 'early', date: '2026-07-15' })
    const late = ev({ key: 'late', date: '2026-07-20' })
    const result = agenda([late, early], now)
    expect(result).toEqual([
      { date: '2026-07-15', events: [early] },
      { date: '2026-07-20', events: [late] },
    ])
  })
})

describe('eventList', () => {
  const now = new Date(2026, 6, 12) // 2026-07-12 local

  function ev(overrides: Partial<CalEvent>): CalEvent {
    return {
      key: 'k', src: 'added', personId: 'p0', title: 'T', date: '2026-07-12', recurring: false, ...overrides,
    }
  }

  it('includes a past one-off event with its past date', () => {
    const e = ev({ key: 'past', date: '2020-01-01' })
    expect(eventList([e], now)).toEqual([{ event: e, date: '2020-01-01' }])
  })

  it('a recurring event appears at its next occurrence', () => {
    const e = ev({ key: 'recurring', date: '1990-07-25', recurring: true })
    expect(eventList([e], now)).toEqual([{ event: e, date: '2026-07-25' }])
  })

  it('sorts all events ascending by date', () => {
    const late = ev({ key: 'late', date: '2026-07-25' })
    const past = ev({ key: 'past', date: '2020-01-01' })
    const result = eventList([late, past], now)
    expect(result.map((r) => r.date)).toEqual(['2020-01-01', '2026-07-25'])
  })

  it('returns [] for empty input', () => {
    expect(eventList([], now)).toEqual([])
  })
})

describe('toICS', () => {
  const people = [person({ $id: 'tomas', name: 'Tomas Novak' })]
  const now = new Date(Date.UTC(2026, 6, 12, 9, 5, 3)) // 2026-07-12T09:05:03Z

  function ev(overrides: Partial<CalEvent>): CalEvent {
    return {
      key: 'k1', src: 'added', personId: 'tomas', title: 'Birthday', date: '2026-07-28', recurring: false, ...overrides,
    }
  }

  it('emits the VCALENDAR header/footer and only CRLF line breaks', () => {
    const ics = toICS([ev({})], people, now)
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics).toContain('VERSION:2.0')
    expect(ics).toContain('PRODID:-//Social Calendar//Social Calendar v1//EN')
    expect(ics).toContain('CALSCALE:GREGORIAN')
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/\n/)
  })

  it('empty events array yields header + footer only, no VEVENT', () => {
    const ics = toICS([], people, now)
    expect(ics).toBe(
      'BEGIN:VCALENDAR\r\n'
      + 'VERSION:2.0\r\n'
      + 'PRODID:-//Social Calendar//Social Calendar v1//EN\r\n'
      + 'CALSCALE:GREGORIAN\r\n'
      + 'END:VCALENDAR\r\n',
    )
  })

  it('emits one BEGIN:VEVENT/END:VEVENT pair per event', () => {
    const events = [ev({ key: 'a' }), ev({ key: 'b' }), ev({ key: 'c' })]
    const ics = toICS(events, people, now)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3)
    expect(ics.match(/END:VEVENT/g)).toHaveLength(3)
  })

  it('a recurring event includes RRULE:FREQ=YEARLY', () => {
    const ics = toICS([ev({ recurring: true })], people, now)
    expect(ics).toContain('RRULE:FREQ=YEARLY')
  })

  it('a non-recurring event omits RRULE entirely', () => {
    const ics = toICS([ev({ recurring: false })], people, now)
    expect(ics).not.toContain('RRULE')
  })

  it('DTSTART uses the source date unrolled, not the recurrence-rolled year', () => {
    const ics = toICS([ev({ date: '1994-03-14', recurring: true })], people, now)
    expect(ics).toContain('DTSTART;VALUE=DATE:19940314')
    expect(ics).not.toContain('20260314')
  })

  it('SUMMARY matches evDisplay(e, EVERYONE, people) for a resolved person', () => {
    const ics = toICS([ev({ personId: 'tomas', title: 'Birthday' })], people, now)
    expect(ics).toContain('SUMMARY:Tomas — Birthday')
  })

  it('SUMMARY falls back to the bare title when personId has no matching person', () => {
    const ics = toICS([ev({ personId: 'ghost', title: 'Solo trip' })], people, now)
    expect(ics).toContain('SUMMARY:Solo trip')
  })

  it('escapes backslash, semicolon, comma, and a CRLF newline in SUMMARY, keeping it one logical line', () => {
    const ics = toICS([ev({ personId: 'ghost', title: 'A\\B;C,D\r\nE' })], people, now)
    const summaryLine = ics.split('\r\n').find((l) => l.startsWith('SUMMARY:'))
    expect(summaryLine).toBe('SUMMARY:A\\\\B\\;C\\,D\\nE')
  })

  it('folds a very long SUMMARY line into continuation lines starting with a space, none exceeding 75 octets, without corrupting a multi-byte character', () => {
    const longTitle = '—'.repeat(40) // 3-octet em-dash, unmatched person avoids the name prefix
    const ics = toICS([ev({ personId: 'ghost', title: longTitle })], people, now)
    const allLines = ics.split('\r\n')
    const lines = allLines.slice(0, -1) // drop the trailing empty element from the final \r\n
    const enc = new TextEncoder()
    for (const line of lines) {
      expect(enc.encode(line).length).toBeLessThanOrEqual(75)
    }
    const continuationLines = lines.filter((l) => l.startsWith(' '))
    expect(continuationLines.length).toBeGreaterThan(0)
    const unfolded = ics.replace(/\r\n /g, '')
    expect(unfolded).toContain(`SUMMARY:${longTitle}`)
  })

  it('skips an event with a malformed date, exporting only its valid sibling', () => {
    const bad = ev({ key: 'bad', date: 'not-a-date' })
    const good = ev({ key: 'good', date: '2026-07-28' })
    const ics = toICS([bad, good], people, now)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(ics).toContain('DTSTART;VALUE=DATE:20260728')
  })

  it('DTSTAMP is present in each VEVENT in YYYYMMDDTHHMMSSZ form, matching the fixed now', () => {
    const ics = toICS([ev({ key: 'a' }), ev({ key: 'b', personId: 'ghost' })], people, now)
    const stamps = ics.match(/DTSTAMP:\d{8}T\d{6}Z/g)
    expect(stamps).toEqual(['DTSTAMP:20260712T090503Z', 'DTSTAMP:20260712T090503Z'])
  })

  it('never emits DTEND', () => {
    const ics = toICS([ev({ recurring: true }), ev({ key: 'b' })], people, now)
    expect(ics).not.toContain('DTEND')
  })

  it('UID is the event key, escaped, suffixed with @social-calendar', () => {
    const ics = toICS([ev({ key: 'my;key,with\\stuff' })], people, now)
    expect(ics).toContain('UID:my\\;key\\,with\\\\stuff@social-calendar')
  })
})

describe('isoLocalDate', () => {
  it('formats a local date as YYYY-MM-DD', () => {
    expect(isoLocalDate(new Date(2026, 6, 12))).toBe('2026-07-12')
  })

  it('zero-pads a single-digit month and day', () => {
    expect(isoLocalDate(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})

// M-3 (final review): localDateFromISO, hoisted here from EventLists.tsx — the "one canonical
// YYYY-MM-DD parser" rule (see the formatBday comment in sections.ts) now covers this parse too.
describe('localDateFromISO', () => {
  it('is the inverse of isoLocalDate: round-trips a local date through both', () => {
    const d = new Date(2026, 6, 12)
    expect(localDateFromISO(isoLocalDate(d))).toEqual(d)
  })

  it('parses the y/m/d PARTS into a local Date, not a UTC one — no previous-day drift', () => {
    // new Date('2026-03-01') would parse as UTC midnight, which renders as Feb 28 in any
    // timezone west of UTC. Parsing the parts directly and constructing a LOCAL Date avoids that.
    const d = localDateFromISO('2026-03-01')
    expect(d.getFullYear()).toBe(2026)
    expect(d.getMonth()).toBe(2) // 0-based: March
    expect(d.getDate()).toBe(1)
  })

  it('zero-pads correctly parse back (single-digit month/day)', () => {
    const d = localDateFromISO('2026-01-05')
    expect(d.getFullYear()).toBe(2026)
    expect(d.getMonth()).toBe(0)
    expect(d.getDate()).toBe(5)
  })
})

describe('targetPerson', () => {
  it('person scope: returns the matching PersonDoc', () => {
    const lena = person({ $id: 'lena', name: 'Lena Marchetti' })
    const scope: Scope = { kind: 'person', id: 'lena', name: 'Lena Marchetti' }
    expect(targetPerson(scope, [lena])).toEqual(lena)
  })

  it('person scope: no matching person returns null', () => {
    const lena = person({ $id: 'lena', name: 'Lena Marchetti' })
    const scope: Scope = { kind: 'person', id: 'ghost', name: 'Ghost' }
    expect(targetPerson(scope, [lena])).toBeNull()
  })

  it('person scope: matching but archived person returns null', () => {
    const old = person({ $id: 'old', name: 'Old Contact', archived: true })
    const scope: Scope = { kind: 'person', id: 'old', name: 'Old Contact' }
    expect(targetPerson(scope, [old])).toBeNull()
  })

  it('circle scope: returns the first member in people order (archived-filtered)', () => {
    const archivedFirst = person({ $id: 'p-archived', circleId: 'family', archived: true })
    const nadia = person({ $id: 'p-nadia', circleId: 'family', archived: false })
    const lena = person({ $id: 'p-lena', circleId: 'family', archived: false })
    const sam = person({ $id: 'p-sam', circleId: 'work', archived: false })
    const scope: Scope = { kind: 'circle', id: 'family', name: 'Family' }
    // people order: archived (skipped), nadia, lena — nadia is first non-archived family member
    expect(targetPerson(scope, [archivedFirst, nadia, lena, sam])).toEqual(nadia)
  })

  it('everyone scope: returns the first non-archived person in people order', () => {
    const archivedFirst = person({ $id: 'p-archived', archived: true })
    const sam = person({ $id: 'p-sam', archived: false })
    const nadia = person({ $id: 'p-nadia', archived: false })
    expect(targetPerson(EVERYONE, [archivedFirst, sam, nadia])).toEqual(sam)
  })

  it('no people in scope: returns null', () => {
    const scope: Scope = { kind: 'circle', id: 'empty-circle', name: 'Empty' }
    expect(targetPerson(scope, [])).toBeNull()
  })
})
