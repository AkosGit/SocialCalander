import { describe, it, expect } from 'vitest'
import {
  weekDates, fallingBehind, lifeEvents, stillOpen, isSnoozed, snoozeTarget, snoozeLabel, digestSubtitle,
  type WeekRow, type OverdueRow, type LifeRow,
} from './digest'
import type { CalEvent } from './events'
import type { PersonDoc, SectionDoc, CaptureNoteDoc, AiProposal, TaskDoc, SettingsDoc } from '../data/schema'
import type { SensitivitySettings } from '../data/sensitivity'

// D-M11-1 / D-M10-11's own pattern (aiFiling.test.ts): an unconditional rule cannot be proved by
// a suite that only ever runs one hideSensitive value. Every digest sensitivity assertion below
// runs BOTH values and asserts the SAME outcome — a single fixed SETTINGS const is exactly the
// defect this array exists to rule out.
const HIDE_SENSITIVE_VALUES = [true, false] as const

function settings(hideSensitive: boolean): SensitivitySettings {
  return { hideSensitive }
}

function person(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function section(overrides: Partial<SectionDoc> = {}): SectionDoc {
  return {
    $id: 's0', personId: 'p0', title: 'Section', description: '', sensitive: false, order: 0,
    inputs: [], updatedAt: '', ...overrides,
  }
}

function proposal(overrides: Partial<AiProposal> = {}): AiProposal {
  return {
    sectionId: 'sec0', sectionTitle: 'Personal Info', label: 'Details', key: 'Employer',
    value: 'Loop Studio', summary: 'New employer → Loop Studio', ...overrides,
  }
}

function note(overrides: Partial<CaptureNoteDoc> = {}): CaptureNoteDoc {
  return {
    $id: 'n0', text: 'text', personId: 'p0', state: 'filed', source: 'text', durationSec: 0,
    capturedAt: '2026-01-01T00:00:00.000Z', proposal: proposal(), updatedAt: '2026-01-10T00:00:00.000Z',
    ...overrides,
  }
}

function evt(overrides: Partial<CalEvent> & Pick<CalEvent, 'key'>): CalEvent {
  return {
    src: 'profile', personId: 'p0', title: 'Event', date: '2026-01-01', recurring: false,
    ...overrides,
  }
}

// Fixed local "now": Sat 10 Jan 2026. Window is [2026-01-10, 2026-01-17] inclusive.
const NOW = new Date(2026, 0, 10, 10, 0, 0)

describe('weekDates', () => {
  const lena = person({ $id: 'lena', name: 'Lena Marchetti' })
  const priya = person({ $id: 'priya', name: 'Priya Nair' })
  const nadia = person({ $id: 'nadia', name: 'Nadia Osei' })
  const secLena = section({ $id: 'sec-lena', personId: 'lena', sensitive: false })
  const secPriyaHealth = section({ $id: 'sec-priya-health', personId: 'priya', sensitive: true })
  const secNadia = section({ $id: 'sec-nadia', personId: 'nadia', sensitive: false })

  const evLena = evt({
    key: 'e-lena', personId: 'lena', title: 'Gallery opening', date: '2026-01-12', secKey: 'sec-lena',
  })
  const evPriya = evt({
    key: 'e-priya', personId: 'priya', title: 'Specialist appointment', date: '2026-01-14', secKey: 'sec-priya-health',
  })
  const evNadia = evt({
    key: 'e-nadia', personId: 'nadia', title: 'Flight to Lisbon', date: '2026-01-16', secKey: 'sec-nadia',
  })

  const rowLena: WeekRow = { date: '2026-01-12', day: 'Mon Jan 12', text: 'Lena — Gallery opening' }
  const rowNadia: WeekRow = { date: '2026-01-16', day: 'Fri Jan 16', text: 'Nadia — Flight to Lisbon' }

  // D-M11-1 (the most important oracle) + the middle-sort proof (mirrors T1's seed): the
  // sensitive date (Priya's) sorts strictly BETWEEN the two non-sensitive dates (Lena's,
  // Nadia's). Running this under BOTH hideSensitive values and asserting the identical
  // two-row result is exactly D-M11-1's "Test consequence" — a leak here would insert a row
  // in the MIDDLE of the result, which no truncation-shaped bug and no "it only ever
  // appended" reading could hide.
  it.each(HIDE_SENSITIVE_VALUES)(
    'excludes a date in a sensitive section regardless of hideSensitive (hideSensitive=%s), and the surviving rows are correctly mapped and sorted',
    (hideSensitive) => {
      const result = weekDates(
        [evLena, evPriya, evNadia],
        [secLena, secPriyaHealth, secNadia],
        [lena, priya, nadia],
        settings(hideSensitive),
        NOW,
      )
      expect(result).toEqual([rowLena, rowNadia])
    },
  )

  it('keeps only src === "profile" rows (an "added" event in-window is excluded)', () => {
    const added = evt({ key: 'e-added', src: 'added', personId: 'lena', title: 'Coffee', date: '2026-01-12' })
    const result = weekDates([evLena, added], [secLena], [lena], settings(true), NOW)
    expect(result).toEqual([rowLena])
  })

  describe('the window is [today, today+7] inclusive (8 distinct days)', () => {
    const personA = person({ $id: 'a', name: 'A Person' })
    const sec = section({ $id: 'sec-a', personId: 'a', sensitive: false })

    function windowResult(date: string): WeekRow[] {
      const e = evt({ key: 'e-a', personId: 'a', title: 'X', date, secKey: 'sec-a' })
      return weekDates([e], [sec], [personA], settings(true), NOW)
    }

    it('today (the lower boundary) is included', () => {
      expect(windowResult('2026-01-10')).toHaveLength(1)
    })
    it('today - 1 (just before the lower boundary) is excluded', () => {
      expect(windowResult('2026-01-09')).toEqual([])
    })
    it('today + 7 (the upper boundary) is included', () => {
      expect(windowResult('2026-01-17')).toHaveLength(1)
    })
    it('today + 8 (just after the upper boundary) is excluded', () => {
      expect(windowResult('2026-01-18')).toEqual([])
    })
  })

  it('rolls a recurring date forward via evDate (does not reimplement roll-forward)', () => {
    // Anchored in the past, month-day 01-14 — evDate rolls this to 2026-01-14, inside the window.
    const recurring = evt({
      key: 'e-recurring', personId: 'priya', title: 'Birthday', date: '2020-01-14', recurring: true, secKey: 'sec-priya-health',
    })
    // Use a NON-sensitive section so the roll-forward itself is what's under test here.
    const secNonSensitive = section({ $id: 'sec-priya-health', personId: 'priya', sensitive: false })
    const result = weekDates([recurring], [secNonSensitive], [priya], settings(true), NOW)
    expect(result).toEqual([{ date: '2026-01-14', day: 'Wed Jan 14', text: 'Priya — Birthday' }])
  })

  it('sorts by rolled date ascending, ties broken by key ascending', () => {
    const personA = person({ $id: 'a', name: 'A Person' })
    const sec = section({ $id: 'sec-a', personId: 'a', sensitive: false })
    const evZ = evt({ key: 'zzz', personId: 'a', title: 'Z', date: '2026-01-12', secKey: 'sec-a' })
    const evA = evt({ key: 'aaa', personId: 'a', title: 'A', date: '2026-01-12', secKey: 'sec-a' })
    const result = weekDates([evZ, evA], [sec], [personA], settings(true), NOW)
    // Same rolled date for both — the row built from evA (key 'aaa') must sort first.
    expect(result[0]).toEqual({ date: '2026-01-12', day: 'Mon Jan 12', text: 'A — A' })
    expect(result[1]).toEqual({ date: '2026-01-12', day: 'Mon Jan 12', text: 'A — Z' })
  })

  describe('fail-closed branches (each needs its own discriminating oracle)', () => {
    it('a profile row whose secKey resolves to no section is excluded; a sibling valid row remains', () => {
      const orphanSecKey = evt({
        key: 'e-orphan-sec', personId: 'lena', title: 'Orphan', date: '2026-01-12', secKey: 'no-such-section',
      })
      const result = weekDates([orphanSecKey, evNadia], [secNadia], [lena, nadia], settings(true), NOW)
      expect(result).toEqual([rowNadia])
    })

    it('a row whose personId resolves to no person is excluded; a sibling valid row remains', () => {
      const orphanPerson = evt({
        key: 'e-orphan-person', personId: 'nobody', title: 'Orphan', date: '2026-01-12', secKey: 'sec-lena',
      })
      const result = weekDates([orphanPerson, evNadia], [secLena, secNadia], [nadia], settings(true), NOW)
      expect(result).toEqual([rowNadia])
    })
  })
})

function daysAgoISO(n: number): string {
  return new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - n).toISOString()
}

describe('fallingBehind', () => {
  const tomas = person({
    $id: 'tomas', name: 'Tomas Rehak', cadence: { every: 1, unit: 'months' }, lastContactAt: daysAgoISO(35),
  })
  const lena = person({
    $id: 'lena', name: 'Lena Marchetti', cadence: { every: 2, unit: 'weeks' }, lastContactAt: daysAgoISO(19),
  })
  const dario = person({
    $id: 'dario', name: 'Dario Kovan', cadence: { every: 2, unit: 'weeks' }, lastContactAt: daysAgoISO(16),
  })

  it('sorts descending by daysSinceContact, and each row is mapped to first name + the derived detail line', () => {
    const result = fallingBehind([dario, tomas, lena], NOW)
    const expected: OverdueRow[] = [
      { personId: 'tomas', name: 'Tomas', detail: '35 days since contact · goal every 1 month' },
      { personId: 'lena', name: 'Lena', detail: '19 days since contact · goal every 2 weeks' },
      { personId: 'dario', name: 'Dario', detail: '16 days since contact · goal every 2 weeks' },
    ]
    expect(result).toEqual(expected)
  })

  it('excludes an overdue person who is currently snoozed', () => {
    const snoozed = person({
      $id: 'snoozed', name: 'Snoozed Person', cadence: { every: 1, unit: 'months' },
      lastContactAt: daysAgoISO(40), snoozedUntil: '2026-01-15', // strictly future vs. NOW's '2026-01-10'
    })
    const result = fallingBehind([snoozed, tomas], NOW)
    expect(result.map((r) => r.personId)).toEqual(['tomas'])
  })

  it('excludes an archived person even if overdue', () => {
    const archived = person({
      $id: 'archived', name: 'Archived Person', cadence: { every: 1, unit: 'months' },
      lastContactAt: daysAgoISO(40), archived: true,
    })
    const result = fallingBehind([archived, tomas], NOW)
    expect(result.map((r) => r.personId)).toEqual(['tomas'])
  })

  it('excludes a person who is not overdue', () => {
    const onTrack = person({
      $id: 'on-track', name: 'On Track', cadence: { every: 1, unit: 'months' }, lastContactAt: daysAgoISO(2),
    })
    expect(fallingBehind([onTrack], NOW)).toEqual([])
  })

  it('ties on daysSinceContact break by full name ascending (two people can share a first name)', () => {
    const nair = person({
      $id: 'z-nair', name: 'Priya Nair', cadence: { every: 2, unit: 'weeks' }, lastContactAt: daysAgoISO(20),
    })
    const raman = person({
      $id: 'a-raman', name: 'Priya Raman', cadence: { every: 2, unit: 'weeks' }, lastContactAt: daysAgoISO(20),
    })
    // $id ordering would put 'a-raman' first; full-name ordering ('Priya Nair' < 'Priya Raman')
    // must win instead.
    const result = fallingBehind([raman, nair], NOW)
    expect(result.map((r) => r.personId)).toEqual(['z-nair', 'a-raman'])
  })

  it('ties on daysSinceContact AND full name break by $id ascending (a total order)', () => {
    const b = person({
      $id: 'id-b', name: 'Zoe Two', cadence: { every: 2, unit: 'weeks' }, lastContactAt: daysAgoISO(20),
    })
    const a = person({
      $id: 'id-a', name: 'Zoe Two', cadence: { every: 2, unit: 'weeks' }, lastContactAt: daysAgoISO(20),
    })
    const result = fallingBehind([b, a], NOW)
    expect(result.map((r) => r.personId)).toEqual(['id-a', 'id-b'])
  })
})

const MS_PER_DAY = 86_400_000
function daysAgoUpdatedAt(n: number): string {
  return new Date(NOW.getTime() - n * MS_PER_DAY).toISOString()
}

describe('lifeEvents', () => {
  const felix = person({ $id: 'felix', name: 'Felix Brandt' })

  it('renders {firstName} — {proposal.summary} for a filed note within the 14-day window', () => {
    const n = note({ $id: 'n-felix', personId: 'felix', updatedAt: daysAgoUpdatedAt(1), proposal: proposal({ summary: 'New employer → Loop Studio' }) })
    const result: LifeRow[] = lifeEvents([n], [felix], NOW)
    expect(result).toEqual([{ key: 'n-felix', name: 'Felix', text: 'New employer → Loop Studio' }])
  })

  it('sorts newest first', () => {
    const older = note({ $id: 'n-old', personId: 'felix', updatedAt: daysAgoUpdatedAt(10) })
    const newer = note({ $id: 'n-new', personId: 'felix', updatedAt: daysAgoUpdatedAt(1) })
    const result = lifeEvents([older, newer], [felix], NOW)
    expect(result.map((r) => r.key)).toEqual(['n-new', 'n-old'])
  })

  it('a filed note at 15 days old is absent (past the 14-day cutoff)', () => {
    const stale = note({ $id: 'n-stale', personId: 'felix', updatedAt: daysAgoUpdatedAt(15) })
    expect(lifeEvents([stale], [felix], NOW)).toEqual([])
  })

  it('a filed note at 13 days old is present', () => {
    const fresh = note({ $id: 'n-fresh', personId: 'felix', updatedAt: daysAgoUpdatedAt(13) })
    expect(lifeEvents([fresh], [felix], NOW).map((r) => r.key)).toEqual(['n-fresh'])
  })

  it('a filed note at exactly 14 days old is present (the cutoff is inclusive, >=)', () => {
    const boundary = note({ $id: 'n-boundary', personId: 'felix', updatedAt: daysAgoUpdatedAt(14) })
    expect(lifeEvents([boundary], [felix], NOW).map((r) => r.key)).toEqual(['n-boundary'])
  })

  it('skips a note whose personId resolves to no person; a sibling valid note remains', () => {
    const orphan = note({ $id: 'n-orphan', personId: 'nobody', updatedAt: daysAgoUpdatedAt(1) })
    const valid = note({ $id: 'n-valid', personId: 'felix', updatedAt: daysAgoUpdatedAt(1) })
    const result = lifeEvents([orphan, valid], [felix], NOW)
    expect(result.map((r) => r.key)).toEqual(['n-valid'])
  })

  // D-M14-14: lifeEvents drops a note whose resolved person is archived. Shape 2 (D-M13-16):
  // the archived person's note and the active person's note differ in outcome, side by side, so
  // the branch cannot swallow both.
  it('skips a note whose resolved person is archived; a sibling active person\'s note remains', () => {
    const archivedPerson = person({ $id: 'archived-nadia', name: 'Archived Nadia', archived: true })
    const archivedNote = note({ $id: 'n-archived', personId: 'archived-nadia', updatedAt: daysAgoUpdatedAt(1) })
    const activeNote = note({ $id: 'n-active', personId: 'felix', updatedAt: daysAgoUpdatedAt(1) })
    const result = lifeEvents([archivedNote, activeNote], [archivedPerson, felix], NOW)
    expect(result.map((r) => r.key)).toEqual(['n-active'])
  })

  it('skips a filed note whose proposal is null (D-M10-2 defensive guard)', () => {
    const nullProposal = note({ $id: 'n-null', personId: 'felix', updatedAt: daysAgoUpdatedAt(1), proposal: null })
    expect(lifeEvents([nullProposal], [felix], NOW)).toEqual([])
  })

  it('skips a non-"filed" note, even one that (unrealistically) carries a proposal', () => {
    const pending = note({ $id: 'n-pending', personId: 'felix', state: 'pending', updatedAt: daysAgoUpdatedAt(1) })
    expect(lifeEvents([pending], [felix], NOW)).toEqual([])
  })
})

function task(overrides: Partial<TaskDoc> = {}): TaskDoc {
  return {
    $id: 't0', personId: 'p0', listId: '', title: 'Task', desc: '', date: '',
    looseEnd: true, done: false, order: 0, updatedAt: '', ...overrides,
  }
}

// D-M11-10: every loose-end thread across ALL people (D-M11-3), the SAME total order
// ThreadsCard.tsx:32 already applies. No personId parameter — that would be openThreads.
describe('stillOpen', () => {
  it('orders by order ascending, ties broken by $id ascending', () => {
    const b = task({ $id: 'b', order: 0 })
    const a = task({ $id: 'a', order: 0 })
    const middle = task({ $id: 'm', order: 1 })
    expect(stillOpen([middle, b, a], []).map((t) => t.$id)).toEqual(['a', 'b', 'm'])
  })

  it('a done thread is still listed (the card strikes it through, it is not filtered out)', () => {
    const done = task({ $id: 'done-thread', done: true })
    expect(stillOpen([done], []).map((t) => t.$id)).toEqual(['done-thread'])
  })

  it('excludes a non-looseEnd task', () => {
    const boardTask = task({ $id: 'board-task', looseEnd: false })
    expect(stillOpen([boardTask], [])).toEqual([])
  })

  // D-M14-14 (widened 2026-08-08, wave 42, after the T6 review): stillOpen gains `people` and
  // drops a task whose personId resolves to an archived person, while KEEPING every task whose
  // personId does NOT resolve to an archived person — unassigned (personId === '') OR DANGLING
  // (a non-empty personId that matches nobody in `people`, e.g. a task that survived
  // hardDeletePerson's cascade race). Four categories in one fixture — dropping any one
  // category's handling (invert the archived predicate, drop the unassigned carve-out, or fail
  // closed on an unresolved id instead of keeping it) fails this alone. The dangling case is what
  // the spec-literal reading (`personId === ''` only) misses: without it, a fixture with just the
  // empty-id case cannot distinguish "keep unresolved ids" from "keep only the empty string".
  it('drops an archived person\'s task, keeps an active person\'s task, keeps an unassigned task, and keeps a dangling task', () => {
    const archivedPerson = person({ $id: 'archived-owner', archived: true })
    const activePerson = person({ $id: 'active-owner', archived: false })
    const archivedTask = task({ $id: 'archived-task', personId: 'archived-owner', order: 0 })
    const activeTask = task({ $id: 'active-task', personId: 'active-owner', order: 1 })
    const unassignedTask = task({ $id: 'unassigned-task', personId: '', order: 2 })
    const danglingTask = task({ $id: 'dangling-task', personId: 'ghost-owner', order: 3 })
    const result = stillOpen(
      [archivedTask, activeTask, unassignedTask, danglingTask],
      [archivedPerson, activePerson],
    )
    expect(result.map((t) => t.$id)).toEqual(['active-task', 'unassigned-task', 'dangling-task'])
  })
})

// D-M11-5: active while isoLocalDate(now) < person.snoozedUntil. Four cases — the target-date
// boundary especially, since that is what makes "the person reappears ON that date" true.
describe('isSnoozed', () => {
  it('empty string → false (never snoozed)', () => {
    expect(isSnoozed(person({ snoozedUntil: '' }), NOW)).toBe(false)
  })
  it('a past date → false', () => {
    expect(isSnoozed(person({ snoozedUntil: '2026-01-05' }), NOW)).toBe(false)
  })
  it('the target date itself → false (the person reappears ON that date, D-M11-5)', () => {
    expect(isSnoozed(person({ snoozedUntil: '2026-01-10' }), NOW)).toBe(false)
  })
  it('a strictly-future date → true', () => {
    expect(isSnoozed(person({ snoozedUntil: '2026-01-11' }), NOW)).toBe(true)
  })
})

describe('snoozeTarget', () => {
  it('isoLocalDate(now + 7 days)', () => {
    expect(snoozeTarget(NOW)).toBe('2026-01-17')
  })
})

describe('snoozeLabel', () => {
  it('formats "Snoozed until {Mon} {day}"', () => {
    expect(snoozeLabel('2026-08-07')).toBe('Snoozed until Aug 7')
  })
})

function settingsDoc(overrides: Partial<SettingsDoc> = {}): SettingsDoc {
  return {
    $id: 'set0', appLock: true, e2eSync: true, hideSensitive: true, ai: false,
    userTimezone: 'Europe/Vienna', digestDay: 'Sunday', digestTime: '18:00',
    digestDates: true, digestOverdue: true, digestLife: true, digestThreads: true,
    ...overrides,
  }
}

describe('digestSubtitle', () => {
  it('appends " · {tz}" when userTimezone is non-empty', () => {
    expect(digestSubtitle(settingsDoc({ userTimezone: 'Europe/Vienna' })))
      .toBe('Sunday 18:00 · Europe/Vienna · the app comes to you — this is what lands as one notification.')
  })

  it('omits the timezone clause entirely when userTimezone is empty (no dangling separator)', () => {
    expect(digestSubtitle(settingsDoc({ userTimezone: '' })))
      .toBe('Sunday 18:00 · the app comes to you — this is what lands as one notification.')
  })
})
