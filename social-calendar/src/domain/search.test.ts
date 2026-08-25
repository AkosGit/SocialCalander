import { describe, it, expect } from 'vitest'
import {
  SEARCH_RESULT_CAP, SNIPPET_MAX, CHIP_EVERYTHING, CHIP_NOTES,
  chipRow, search, searchAll, resultCountLabel,
} from './search'
import type { SearchData } from './search'
import type { PersonDoc, SectionDoc, SectionInput, InteractionDoc, CircleDoc, SettingsDoc } from '../data/schema'

// M13 T2 (D-M13-3, D-M13-5..14, D-M13-16): src/domain/search.ts's pure search engine —
// matching, chips, snippets, cap, count label. src/domain/** is 100% branch-gated, but per the
// T1 lesson (a predicate that passed 2059 tests at 100% coverage while hiding ordinary content),
// every ruling below is also proven by a guard-breaking mutation (captured to
// /private/tmp/claude-501/-Users-akos/dce949ea-2436-49e6-92c8-f96b7e42c64c/scratchpad/m13/),
// not by coverage alone.

function circleFx(overrides: Partial<CircleDoc> = {}): CircleDoc {
  return { $id: 'c0', name: 'Close Friends', order: 0, ...overrides }
}
function personFx(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p0', name: 'Person One', circleId: 'c0', city: '', country: '', hue: 100,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-01-01T12:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '',
    updatedAt: '2026-01-01T12:00:00.000Z', ...overrides,
  }
}
function sectionFx(overrides: Partial<SectionDoc> = {}): SectionDoc {
  return {
    $id: 's0', personId: 'p0', title: 'Section', description: '', sensitive: false,
    order: 0, inputs: [], updatedAt: '2026-01-01T12:00:00.000Z', ...overrides,
  }
}
function logFx(overrides: Partial<InteractionDoc> = {}): InteractionDoc {
  return {
    $id: 'i0', personId: 'p0', type: 'Message', note: 'note', at: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z', ...overrides,
  }
}
function settingsFx(hideSensitive: boolean): SettingsDoc {
  return {
    $id: 'set0', appLock: false, e2eSync: false, hideSensitive, ai: false, userTimezone: '',
    digestDay: 'Sunday', digestTime: '18:00', digestDates: true, digestOverdue: true,
    digestLife: true, digestThreads: true,
  }
}
function dataFx(overrides: Partial<SearchData> = {}): SearchData {
  return { people: [], sections: [], logs: [], circles: [], settings: settingsFx(true), ...overrides }
}

describe('constants', () => {
  it('pins the public constants (D-M13-16)', () => {
    expect(SEARCH_RESULT_CAP).toBe(12)
    expect(SNIPPET_MAX).toBe(90)
    expect(CHIP_EVERYTHING).toBe('Everything')
    expect(CHIP_NOTES).toBe('Notes')
  })
})

describe('empty query and empty vault', () => {
  it('empty string query → []', () => {
    const d = dataFx({ people: [personFx({ name: 'Tomas' })] })
    expect(search('', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('whitespace-only query → [] (never falls back to "everything")', () => {
    const d = dataFx({ people: [personFx({ name: 'Tomas' })] })
    expect(search('   ', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('leading/trailing whitespace is trimmed — a padded query returns the same rows as unpadded (Fix 1)', () => {
    const d = dataFx({
      people: [personFx({ $id: 'p1', name: 'Lena' })],
      sections: [sectionFx({ personId: 'p1', title: 'Likes', inputs: [{ type: 'tags', label: 'Likes', value: ['jazz vinyl'] }] })],
    })
    const unpadded = search('jazz', d, CHIP_EVERYTHING)
    const padded = search('  jazz  ', d, CHIP_EVERYTHING)
    expect(padded).toEqual(unpadded)
    expect(padded).toHaveLength(1)
  })

  it('empty vault → [] for any query', () => {
    expect(search('anything', dataFx(), CHIP_EVERYTHING)).toEqual([])
  })

  it('empty vault → chip row is just [Everything, Notes]', () => {
    expect(chipRow(dataFx())).toEqual(['Everything', 'Notes'])
  })
})

describe('person matching (D-M13-3) — name and city are IN, country and addr are OUT', () => {
  it('matches on name, case-insensitively (hue pinned on the Person row — Fix 1)', () => {
    const d = dataFx({ people: [personFx({ $id: 'p1', name: 'Tomas Rehak', hue: 100 })] })
    const results = search('tomas', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ personId: 'p1', name: 'Tomas Rehak', badge: 'Person', hue: 100 })
  })

  it('matches on city (the Prague → Tomas User-Test step)', () => {
    const d = dataFx({ people: [personFx({ $id: 'p1', name: 'Tomas Rehak', city: 'Prague' })] })
    const results = search('Prague', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(1)
    expect(results[0].personId).toBe('p1')
  })

  it('does NOT match on country — a ruling, asserted as a negative', () => {
    const d = dataFx({ people: [personFx({ $id: 'p1', name: 'Tomas Rehak', country: 'Austria' })] })
    expect(search('Austria', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('does NOT match on addr — a ruling, asserted as a negative', () => {
    const d = dataFx({ people: [personFx({ $id: 'p1', name: 'Tomas Rehak', addr: 'Vinohradska 92, Prague' })] })
    expect(search('Vinohradska', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('person rows appear only under the Everything chip, never a section-title chip', () => {
    const d = dataFx({
      people: [personFx({ $id: 'p1', name: 'Tomas Rehak' })],
      sections: [sectionFx({ personId: 'p1', title: 'Likes', inputs: [{ type: 'tags', label: 'Likes', value: ['jazz'] }] })],
    })
    expect(search('Tomas', d, 'Likes')).toEqual([])
  })

  it('person rows appear only under the Everything chip, never the Notes chip', () => {
    const d = dataFx({ people: [personFx({ $id: 'p1', name: 'Tomas Rehak' })] })
    expect(search('Tomas', d, CHIP_NOTES)).toEqual([])
  })
})

describe('identity fields (personId/name/hue) are asserted on EVERY result kind (D-M13-16 Test-consequence note, Fix 2)', () => {
  it('a section result carries the correct personId/name/hue triple, not just the Person row', () => {
    const p = personFx({ $id: 'p1', name: 'Lena Novak', hue: 210 })
    const sec = sectionFx({ personId: 'p1', title: 'Likes', inputs: [{ type: 'tags', label: 'Likes', value: ['jazz vinyl'] }] })
    const d = dataFx({ people: [p], sections: [sec] })
    const results = search('jazz', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ personId: 'p1', name: 'Lena Novak', hue: 210 })
  })

  it('a note result carries the correct personId/name/hue triple, not just the Person row', () => {
    const p = personFx({ $id: 'p1', name: 'Lena Novak', hue: 210 })
    const note = logFx({ personId: 'p1', note: 'talked about jazz' })
    const d = dataFx({ people: [p], logs: [note] })
    const results = search('jazz', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ personId: 'p1', name: 'Lena Novak', hue: 210 })
  })
})

describe('person snippet — the no-dangling-separator rule', () => {
  it('circle name and city both present → "{circle} · {city}" (keyed lookup — not circles[0] — Fix 2)', () => {
    // Two circles, with circleId pointing at the SECOND: proves the circle is resolved by
    // `circleId`, not read positionally. `circles[0]` ('Family') must never appear here.
    const d = dataFx({
      circles: [circleFx({ $id: 'c0', name: 'Family' }), circleFx({ $id: 'c1', name: 'Close Friends' })],
      people: [personFx({ $id: 'p1', name: 'Tomas', circleId: 'c1', city: 'Prague' })],
    })
    const results = search('Tomas', d, CHIP_EVERYTHING)
    expect(results[0].snippet).toBe('Close Friends · Prague')
  })

  it('no city → circle name alone (no dangling separator)', () => {
    const d = dataFx({
      circles: [circleFx({ $id: 'c1', name: 'New People' })],
      people: [personFx({ $id: 'p1', name: 'Sam', circleId: 'c1', city: '' })],
    })
    const results = search('Sam', d, CHIP_EVERYTHING)
    expect(results[0].snippet).toBe('New People')
  })

  it('circleId resolves to no circle → city alone', () => {
    const d = dataFx({
      circles: [],
      people: [personFx({ $id: 'p1', name: 'Tomas', circleId: 'missing', city: 'Prague' })],
    })
    const results = search('Tomas', d, CHIP_EVERYTHING)
    expect(results[0].snippet).toBe('Prague')
  })

  it('circleId unresolved and no city → empty snippet', () => {
    const d = dataFx({
      circles: [],
      people: [personFx({ $id: 'p1', name: 'Tomas', circleId: 'missing', city: '' })],
    })
    const results = search('Tomas', d, CHIP_EVERYTHING)
    expect(results[0].snippet).toBe('')
  })

  it('a long circle name + city is truncated like any other snippet (Fix 7a)', () => {
    const longCircleName = `Studio Circle ${'x'.repeat(80)}`
    const d = dataFx({
      circles: [circleFx({ $id: 'c1', name: longCircleName })],
      people: [personFx({ $id: 'p1', name: 'Tomas', circleId: 'c1', city: 'Prague' })],
    })
    const results = search('Tomas', d, CHIP_EVERYTHING)
    const full = `${longCircleName} · Prague`
    expect(full.length).toBeGreaterThan(90)
    expect(results[0].snippet).toBe(`${full.slice(0, 90)}…`)
    expect(results[0].snippet).toHaveLength(91)
  })

  it('a circle whose name is the empty string produces no dangling separator (Fix 7b, D-M13-17)', () => {
    const d = dataFx({
      circles: [circleFx({ $id: 'c1', name: '' })],
      people: [personFx({ $id: 'p1', name: 'Tomas', circleId: 'c1', city: 'Prague' })],
    })
    const results = search('Tomas', d, CHIP_EVERYTHING)
    expect(results[0].snippet).toBe('Prague')
    expect(results[0].snippet).not.toContain('·')
  })
})

describe('archived people (D-M13-5) are invisible everywhere', () => {
  const person = personFx({ $id: 'p1', name: 'Ghost Person', city: 'Nowhere', archived: true })
  const otherPerson = personFx({ $id: 'p2', name: 'Active Person' })
  const section = sectionFx({
    $id: 'sec1', personId: 'p1', title: 'Ghost Section',
    inputs: [{ type: 'text', label: 'Note', value: 'ghostword' }],
  })
  const note = logFx({ $id: 'i1', personId: 'p1', note: 'ghostword note' })

  it('archived person row is absent', () => {
    const d = dataFx({ people: [person] })
    expect(search('Ghost Person', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('archived person section content is absent', () => {
    const d = dataFx({ people: [person], sections: [section] })
    expect(search('ghostword', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('archived person notes are absent', () => {
    const d = dataFx({ people: [person], logs: [note] })
    expect(search('ghostword', d, CHIP_NOTES)).toEqual([])
  })

  it("archived person's section title is absent from the chip row", () => {
    const d = dataFx({ people: [person, otherPerson], sections: [section] })
    expect(chipRow(d)).toEqual(['Everything', 'Notes'])
  })
})

describe('sensitivity (D-M13-1) — asserted as an opposite-outcome PAIR, never a single shared value', () => {
  // T1's lesson, inverted here: `section.sensitive === settings.hideSensitive` agrees with the
  // correct arm on three of four quadrants and differs only on (non-sensitive, hideSensitive:
  // false). So every one of these it.each blocks runs BOTH values, and the non-sensitive block
  // asserts the SAME (included) outcome at both values while the sensitive block asserts
  // OPPOSITE outcomes — the combination is what a single shared SETTINGS const cannot fake.

  const sensitivePerson = personFx({ $id: 'p1', name: 'Priya' })
  const sensitiveSection = sectionFx({
    $id: 'sec1', personId: 'p1', title: 'Health', sensitive: true,
    inputs: [{ type: 'bullets', label: 'Notes', value: ['Vegetarian since 2019'] }],
  })

  it.each([
    [true, []],
    [false, ['sec1']],
  ])('sensitive section content: hideSensitive=%s → results %s', (hideSensitive, expectedIds) => {
    const d = dataFx({ people: [sensitivePerson], sections: [sensitiveSection], settings: settingsFx(hideSensitive) })
    const results = search('Vegetarian', d, CHIP_EVERYTHING)
    expect(results.map(() => 'sec1')).toEqual(expectedIds)
  })

  it.each([true, false])('sensitive section title: hideSensitive=%s → in chip row only when false', (hideSensitive) => {
    const d = dataFx({ people: [sensitivePerson], sections: [sensitiveSection], settings: settingsFx(hideSensitive) })
    const chips = chipRow(d)
    expect(chips.includes('Health')).toBe(!hideSensitive)
  })

  // The T1-lesson quadrant: a NON-sensitive section must be readable at BOTH hideSensitive
  // values. A suite that only ever exercised hideSensitive: true here would pass identically
  // against `section.sensitive === settings.hideSensitive`, which hides ordinary content when
  // the toggle is off.
  const plainPerson = personFx({ $id: 'p2', name: 'Nadia' })
  const plainSection = sectionFx({
    $id: 'sec2', personId: 'p2', title: 'Likes', sensitive: false,
    inputs: [{ type: 'tags', label: 'Likes', value: ['pottery'] }],
  })

  it.each([true, false])('non-sensitive section content is returned at hideSensitive=%s', (hideSensitive) => {
    const d = dataFx({ people: [plainPerson], sections: [plainSection], settings: settingsFx(hideSensitive) })
    const results = search('pottery', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(1)
  })

  it.each([true, false])("non-sensitive section's title stays in the chip row at hideSensitive=%s", (hideSensitive) => {
    const d = dataFx({ people: [plainPerson], sections: [plainSection], settings: settingsFx(hideSensitive) })
    expect(chipRow(d)).toContain('Likes')
  })

  it('settings: null behaves like hideSensitive: true for results (fail closed)', () => {
    const d = dataFx({ people: [sensitivePerson], sections: [sensitiveSection], settings: null })
    expect(search('Vegetarian', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('settings: null behaves like hideSensitive: true for the chip row (fail closed)', () => {
    const d = dataFx({ people: [sensitivePerson], sections: [sensitiveSection], settings: null })
    expect(chipRow(d)).not.toContain('Health')
  })

  // Fix 5: a section-title chip's own gateway filtering is unpinned by every test above, because
  // they all search under CHIP_EVERYTHING. D-M13-12: "matching is still gateway-filtered" when
  // the chip itself IS a sensitive section's title.
  it('a sensitive section-title chip is matchable when hideSensitive is false', () => {
    const d = dataFx({ people: [sensitivePerson], sections: [sensitiveSection], settings: settingsFx(false) })
    const results = search('Vegetarian', d, 'Health')
    expect(results).toHaveLength(1)
  })

  it('a sensitive section-title chip returns [] when hideSensitive is true, even though the chip string itself is exact', () => {
    const d = dataFx({ people: [sensitivePerson], sections: [sensitiveSection], settings: settingsFx(true) })
    const results = search('Vegetarian', d, 'Health')
    expect(results).toEqual([])
  })
})

describe('notes carry no sensitivity dimension (D-M13-13)', () => {
  it('a note matches regardless of hideSensitive — there is no gateway call for notes', () => {
    const p = personFx({ $id: 'p1', name: 'Priya' })
    const note = logFx({ personId: 'p1', note: 'a private worry, unfiltered' })
    const trueD = dataFx({ people: [p], logs: [note], settings: settingsFx(true) })
    const falseD = dataFx({ people: [p], logs: [note], settings: settingsFx(false) })
    expect(search('private worry', trueD, CHIP_EVERYTHING)).toHaveLength(1)
    expect(search('private worry', falseD, CHIP_EVERYTHING)).toHaveLength(1)
  })
})

describe('the 11-member SectionInput walk (D-M13-10)', () => {
  const p = personFx({ $id: 'p1', name: 'Person' })

  function withInput(input: SectionInput, sectionOverrides: Partial<SectionDoc> = {}): SearchData {
    return dataFx({
      people: [p],
      sections: [sectionFx({ personId: 'p1', title: 'Sect', inputs: [input], ...sectionOverrides })],
    })
  }

  it('text: label matches', () => {
    const d = withInput({ type: 'text', label: 'Nickname', value: 'unrelated' })
    expect(search('Nickname', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('text: value matches', () => {
    const d = withInput({ type: 'text', label: 'Nickname', value: 'Tommy' })
    expect(search('Tommy', d, CHIP_EVERYTHING)).toHaveLength(1)
  })

  it('tags: label matches', () => {
    const d = withInput({ type: 'tags', label: 'Likes', value: ['pottery'] })
    expect(search('Likes', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('tags: a tag value matches', () => {
    const d = withInput({ type: 'tags', label: 'Likes', value: ['jazz vinyl', 'negronis'] })
    expect(search('jazz', d, CHIP_EVERYTHING)).toHaveLength(1)
  })

  it('bullets: label matches', () => {
    const d = withInput({ type: 'bullets', label: 'Habits', value: ['runs daily'] })
    expect(search('Habits', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('bullets: a bullet value matches', () => {
    const d = withInput({ type: 'bullets', label: 'Habits', value: ['runs daily', 'espresso only'] })
    expect(search('espresso', d, CHIP_EVERYTHING)).toHaveLength(1)
  })

  it('fields: label hit snippets as the label', () => {
    const d = withInput({ type: 'fields', label: 'Details', value: [{ k: 'Employer', v: 'Loop Studio' }] })
    const results = search('Details', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(1)
    expect(results[0].snippet).toBe('Details')
  })
  it('fields: a k hit snippets as "k: v"', () => {
    const d = withInput({ type: 'fields', label: 'Details', value: [{ k: 'Employer', v: 'Loop Studio' }] })
    const results = search('Employer', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(1)
    expect(results[0].snippet).toBe('Employer: Loop Studio')
  })
  it('fields: a v hit snippets as "k: v"', () => {
    const d = withInput({ type: 'fields', label: 'Details', value: [{ k: 'Employer', v: 'Loop Studio' }] })
    const results = search('Loop Studio', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(1)
    expect(results[0].snippet).toBe('Employer: Loop Studio')
  })
  it('fields: a query matching BOTH k and v in the same pair yields two results (one per matching content string)', () => {
    const d = withInput({ type: 'fields', label: 'Details', value: [{ k: 'moved', v: 'moved to Loop Studio' }] })
    const results = search('moved', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(2)
    expect(results[0].snippet).toBe('moved: moved to Loop Studio')
    expect(results[1].snippet).toBe('moved: moved to Loop Studio')
  })

  it('number: label matches', () => {
    const d = withInput({ type: 'number', label: 'Shoe size', value: 42 })
    expect(search('Shoe size', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('number: the numeric value does NOT match — a ruling, asserted as a negative', () => {
    const d = withInput({ type: 'number', label: 'Shoe size', value: 42 })
    expect(search('42', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('date: label matches', () => {
    const d = withInput({ type: 'date', label: 'Birthday', value: '2026-03-14', recurring: true })
    expect(search('Birthday', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('date: the date value does NOT match — a ruling, asserted as a negative', () => {
    const d = withInput({ type: 'date', label: 'Birthday', value: '2026-03-14', recurring: true })
    expect(search('2026-03-14', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('choice: label matches', () => {
    const d = withInput({ type: 'choice', label: 'Coffee order', value: 'Oat flat white', options: ['Oat flat white', 'Black'] })
    expect(search('Coffee order', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('choice: the selected value matches', () => {
    const d = withInput({ type: 'choice', label: 'Coffee order', value: 'Oat flat white', options: ['Oat flat white', 'Black'] })
    expect(search('Oat flat white', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('choice: an UNSELECTED option does NOT match — a ruling, asserted as a negative', () => {
    const d = withInput({ type: 'choice', label: 'Coffee order', value: 'Oat flat white', options: ['Oat flat white', 'Black'] })
    expect(search('Black', d, CHIP_EVERYTHING)).toEqual([])
  })
  it('choice: an empty selected value ("" = none) contributes nothing beyond the label', () => {
    const d = withInput({ type: 'choice', label: 'Coffee order', value: '', options: ['Oat flat white', 'Black'] })
    expect(search('Coffee order', d, CHIP_EVERYTHING)).toHaveLength(1)
  })

  it('toggle: label matches', () => {
    const d = withInput({ type: 'toggle', label: 'Vegetarian', value: true })
    expect(search('Vegetarian', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('toggle: the boolean value does NOT match — a ruling, asserted as a negative', () => {
    const d = withInput({ type: 'toggle', label: 'Vegetarian', value: true })
    expect(search('true', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('rating: label matches', () => {
    const d = withInput({ type: 'rating', label: 'Closeness', value: 5, max: 5 })
    expect(search('Closeness', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('rating: the numeric value does NOT match — a ruling, asserted as a negative', () => {
    const d = withInput({ type: 'rating', label: 'Closeness', value: 5, max: 5 })
    expect(search('5', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('link: label matches', () => {
    const d = withInput({ type: 'link', label: 'Instagram handle', value: 'https://instagram.com/example', text: 'lena.ceramics' })
    expect(search('handle', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('link: the display text matches', () => {
    const d = withInput({ type: 'link', label: 'Instagram', value: 'https://instagram.com/example', text: 'lena.ceramics' })
    expect(search('lena.ceramics', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('link: the URL value does NOT match — a ruling, asserted as a negative', () => {
    const d = withInput({ type: 'link', label: 'Instagram', value: 'https://instagram.com/secretpath', text: 'lena.ceramics' })
    expect(search('secretpath', d, CHIP_EVERYTHING)).toEqual([])
  })

  it('location: label matches', () => {
    const d = withInput({ type: 'location', label: 'Favourite café', value: { place: 'Bar Luce, Milan', lat: 1, lng: 2 } })
    expect(search('Favourite', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('location: value.place matches', () => {
    const d = withInput({ type: 'location', label: 'Favourite café', value: { place: 'Bar Luce, Milan', lat: 1, lng: 2 } })
    expect(search('Bar Luce', d, CHIP_EVERYTHING)).toHaveLength(1)
  })
  it('location: lat/lng do NOT match — a ruling, asserted as a negative (Fix 6)', () => {
    const d = withInput({ type: 'location', label: 'Favourite café', value: { place: 'Bar Luce, Milan', lat: 45.4642, lng: 9.19 } })
    expect(search('45.4642', d, CHIP_EVERYTHING)).toEqual([])
    expect(search('9.19', d, CHIP_EVERYTHING)).toEqual([])
  })
})

describe('two hits in one section → two results, in input/value order (D-M13-7)', () => {
  it('a section matching in two different tags yields two results, in array order', () => {
    const p = personFx({ $id: 'p1', name: 'Person' })
    const sec = sectionFx({
      personId: 'p1', title: 'Likes',
      inputs: [{ type: 'tags', label: 'Likes', value: ['jazz vinyl', 'jazz records', 'negronis'] }],
    })
    const d = dataFx({ people: [p], sections: [sec] })
    const results = search('jazz', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(2)
    expect(results.map((r) => r.snippet)).toEqual(['jazz vinyl', 'jazz records'])
  })

  it('an input matching in both its label and its value yields two results', () => {
    const p = personFx({ $id: 'p1', name: 'Person' })
    const sec = sectionFx({
      personId: 'p1', title: 'Sect',
      inputs: [{ type: 'text', label: 'move note', value: 'planning the move' }],
    })
    const d = dataFx({ people: [p], sections: [sec] })
    const results = search('move', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(2)
    expect(results.map((r) => r.snippet)).toEqual(['move note', 'planning the move'])
  })
})

describe('ordering (D-M13-7) — deterministic, no relevance ranking', () => {
  it('people in array order, and for each person: Person row, then sections, then notes', () => {
    const p1 = personFx({ $id: 'p1', name: 'match Alice' })
    const p2 = personFx({ $id: 'p2', name: 'match Bob' })
    const secP1 = sectionFx({ personId: 'p1', title: 'Sect', inputs: [{ type: 'text', label: 'match label', value: '' }] })
    const noteP1 = logFx({ personId: 'p1', note: 'match note' })
    const d = dataFx({ people: [p1, p2], sections: [secP1], logs: [noteP1] })
    const results = search('match', d, CHIP_EVERYTHING)
    expect(results.map((r) => r.badge)).toEqual(['Person', 'Sect', 'Meeting note · Jan 1', 'Person'])
  })

  it("sections are sorted by `order`, then `$id` as the tie-break", () => {
    const p = personFx({ $id: 'p1', name: 'Person' })
    const secB = sectionFx({ $id: 'sec-b', personId: 'p1', title: 'B', order: 1, inputs: [{ type: 'text', label: 'match', value: '' }] })
    const secATie2 = sectionFx({ $id: 'sec-a2', personId: 'p1', title: 'A2', order: 0, inputs: [{ type: 'text', label: 'match', value: '' }] })
    const secATie1 = sectionFx({ $id: 'sec-a1', personId: 'p1', title: 'A1', order: 0, inputs: [{ type: 'text', label: 'match', value: '' }] })
    // Deliberately inserted out of final order, so the sort itself (not array order) is what's proven.
    const d = dataFx({ people: [p], sections: [secB, secATie2, secATie1] })
    const results = search('match', d, CHIP_EVERYTHING)
    expect(results.map((r) => r.badge)).toEqual(['A1', 'A2', 'B'])
  })

  it("within an input, values are matched in array order", () => {
    const p = personFx({ $id: 'p1', name: 'Person' })
    const sec = sectionFx({ personId: 'p1', title: 'Sect', inputs: [{ type: 'bullets', label: 'B', value: ['match two', 'match one'] }] })
    const d = dataFx({ people: [p], sections: [sec] })
    const results = search('match', d, CHIP_EVERYTHING)
    expect(results.map((r) => r.snippet)).toEqual(['match two', 'match one'])
  })

  it('notes are matched in logs array order', () => {
    const p = personFx({ $id: 'p1', name: 'Person' })
    const noteB = logFx({ $id: 'i-b', personId: 'p1', note: 'match second' })
    const noteA = logFx({ $id: 'i-a', personId: 'p1', note: 'match first' })
    const d = dataFx({ people: [p], logs: [noteB, noteA] })
    const results = search('match', d, CHIP_NOTES)
    expect(results.map((r) => r.snippet)).toEqual(['match second', 'match first'])
  })
})

describe('cap = 12 (D-M13-7)', () => {
  it('> 12 matches → search returns exactly the first 12 in the defined order; searchAll returns them all', () => {
    const p = personFx({ $id: 'p1', name: 'Person' })
    const tags = Array.from({ length: 15 }, (_, i) => `match-${String(i).padStart(2, '0')}`)
    const sec = sectionFx({ personId: 'p1', title: 'Sect', inputs: [{ type: 'tags', label: 'Tags', value: tags }] })
    const d = dataFx({ people: [p], sections: [sec] })

    const all = searchAll('match', d, CHIP_EVERYTHING)
    expect(all).toHaveLength(15)
    expect(all.map((r) => r.snippet)).toEqual(tags)

    const capped = search('match', d, CHIP_EVERYTHING)
    expect(capped).toHaveLength(SEARCH_RESULT_CAP)
    expect(capped.map((r) => r.snippet)).toEqual(tags.slice(0, SEARCH_RESULT_CAP))
  })
})

describe('snippet truncation (D-M13-8) — > 90 chars only; exactly 90 is verbatim', () => {
  it('exactly 90 characters is NOT truncated', () => {
    const value = 'x'.repeat(90)
    const p = personFx({ $id: 'p1', name: 'Person' })
    const sec = sectionFx({ personId: 'p1', title: 'Sect', inputs: [{ type: 'text', label: 'Note', value }] })
    const d = dataFx({ people: [p], sections: [sec] })
    const results = search('xxx', d, CHIP_EVERYTHING)
    expect(results[0].snippet).toBe(value)
    expect(results[0].snippet).toHaveLength(90)
  })

  it('91 characters is truncated to 90 chars + one ellipsis character', () => {
    const value = 'x'.repeat(91)
    const p = personFx({ $id: 'p1', name: 'Person' })
    const sec = sectionFx({ personId: 'p1', title: 'Sect', inputs: [{ type: 'text', label: 'Note', value }] })
    const d = dataFx({ people: [p], sections: [sec] })
    const results = search('xxx', d, CHIP_EVERYTHING)
    expect(results[0].snippet).toHaveLength(91)
    expect(results[0].snippet.slice(0, 90)).toBe('x'.repeat(90))
    expect(results[0].snippet.slice(-1)).toBe('…')
  })
})

describe('meeting-note badges (D-M13-9) — the snoozeLabel precedent, midday-UTC fixtures (N4)', () => {
  it('badge is "Meeting note · {Mon} {D}" from a local calendar day', () => {
    const p = personFx({ $id: 'p1', name: 'Person' })
    const note = logFx({ personId: 'p1', note: 'match this', at: '2026-07-08T12:00:00.000Z' })
    const d = dataFx({ people: [p], logs: [note] })
    const results = search('match', d, CHIP_NOTES)
    expect(results[0].badge).toBe('Meeting note · Jul 8')
  })

  it('a note that does not match the query is excluded while a sibling note that does still matches', () => {
    const p = personFx({ $id: 'p1', name: 'Person' })
    const missNote = logFx({ $id: 'i-miss', personId: 'p1', note: 'nothing relevant here' })
    const hitNote = logFx({ $id: 'i-hit', personId: 'p1', note: 'talked about the move' })
    const d = dataFx({ people: [p], logs: [missNote, hitNote] })
    const results = search('move', d, CHIP_NOTES)
    expect(results).toHaveLength(1)
    expect(results[0].snippet).toBe('talked about the move')
  })

  it('a note matching text yields a result with the note as its snippet', () => {
    const p = personFx({ $id: 'p1', name: 'Person' })
    const note = logFx({ personId: 'p1', note: 'talked about the move', at: '2026-01-01T12:00:00.000Z' })
    const d = dataFx({ people: [p], logs: [note] })
    const results = search('move', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(1)
    expect(results[0].snippet).toBe('talked about the move')
  })

  it('two notes with different `at` values each carry their own badge — not `data.logs[0].at` (Fix 3)', () => {
    const p = personFx({ $id: 'p1', name: 'Person' })
    const noteA = logFx({ $id: 'i-a', personId: 'p1', note: 'match first', at: '2026-07-08T12:00:00.000Z' })
    const noteB = logFx({ $id: 'i-b', personId: 'p1', note: 'match second', at: '2026-09-20T12:00:00.000Z' })
    const d = dataFx({ people: [p], logs: [noteA, noteB] })
    const results = search('match', d, CHIP_NOTES)
    expect(results).toHaveLength(2)
    expect(results[0].badge).toBe('Meeting note · Jul 8')
    expect(results[1].badge).toBe('Meeting note · Sep 20')
  })

  it('a note snippet longer than 90 chars is truncated with an ellipsis (Fix 4 — the note path has its own truncation oracle)', () => {
    const longNote = `match ${'x'.repeat(95)}`
    const p = personFx({ $id: 'p1', name: 'Person' })
    const note = logFx({ personId: 'p1', note: longNote, at: '2026-01-01T12:00:00.000Z' })
    const d = dataFx({ people: [p], logs: [note] })
    const results = search('match', d, CHIP_EVERYTHING)
    expect(results).toHaveLength(1)
    expect(results[0].snippet).toBe(`${longNote.slice(0, 90)}…`)
    expect(results[0].snippet).toHaveLength(91)
  })
})

describe('chip semantics (D-M13-11/12)', () => {
  const p1 = personFx({ $id: 'p1', name: 'match Alice' })
  const secLikes = sectionFx({
    $id: 'sec-likes', personId: 'p1', title: 'Likes', order: 0,
    inputs: [{ type: 'tags', label: 'Likes', value: ['match jazz'] }],
  })
  const secHobbies = sectionFx({
    $id: 'sec-hobbies', personId: 'p1', title: 'Hobbies', order: 1,
    inputs: [{ type: 'tags', label: 'Hobbies', value: ['match pottery'] }],
  })
  const note = logFx({ personId: 'p1', note: 'match note text' })

  function fullData(): SearchData {
    return dataFx({ people: [p1], sections: [secLikes, secHobbies], logs: [note] })
  }

  it("chipRow: distinct titles, deduped by exact string, first appearance wins, ['Everything', ..., 'Notes']", () => {
    const dup = sectionFx({ $id: 'sec-likes-2', personId: 'p1', title: 'Likes', order: 2, inputs: [] })
    const d = dataFx({ people: [p1], sections: [secLikes, secHobbies, dup] })
    expect(chipRow(d)).toEqual(['Everything', 'Likes', 'Hobbies', 'Notes'])
  })

  it('chipRow skips an empty section title', () => {
    const blank = sectionFx({ $id: 'sec-blank', personId: 'p1', title: '', order: 0, inputs: [] })
    const d = dataFx({ people: [p1], sections: [blank] })
    expect(chipRow(d)).toEqual(['Everything', 'Notes'])
  })

  it("'Everything' returns person rows + readable section content + notes", () => {
    const results = search('match', fullData(), CHIP_EVERYTHING)
    expect(results.map((r) => r.badge)).toEqual(['Person', 'Likes', 'Hobbies', 'Meeting note · Jan 1'])
  })

  it('a section-title chip restricts to that section only — no person rows, no notes', () => {
    const results = search('match', fullData(), 'Likes')
    expect(results).toHaveLength(1)
    expect(results[0].badge).toBe('Likes')
    expect(results[0].snippet).toBe('match jazz')
  })

  it("the 'Notes' chip returns interaction notes only — no person rows, no section content", () => {
    const results = search('match', fullData(), CHIP_NOTES)
    expect(results).toHaveLength(1)
    expect(results[0].badge).toBe('Meeting note · Jan 1')
  })

  it('an unknown chip string matches nothing → [] (defined behaviour, not a crash, not a fallback to Everything)', () => {
    expect(search('match', fullData(), 'Some Deleted Title')).toEqual([])
  })
})

describe('chipRow ordering is pinned, not just membership (Fix 3 — D-M13-11 requires the exact order)', () => {
  // Synthetic fixtures (never the real seed, per the T2 fix brief): two people, and person 1's
  // sections are inserted in an order that is DELIBERATELY neither (order, $id)-sorted nor
  // alphabetical, with an explicit $id tie-break pair (secY/secZ share order: 0). This single
  // fixture distinguishes BOTH surviving mutants at once:
  //  - "unsorted `data.sections.filter(...)`" → would yield the raw array-insertion order
  //    (X, Y, Z) for person 1 instead of the (order, $id)-sorted order (Z, Y, X).
  //  - "iterate active people in reverse" → would emit person 2's chip (W) before person 1's.
  it('pins the exact chip order across two people, per-person (order, $id) sort, with a tie-break pair', () => {
    const p1 = personFx({ $id: 'p1', name: 'Person One' })
    const p2 = personFx({ $id: 'p2', name: 'Person Two' })
    const secX = sectionFx({ $id: 's1-x', personId: 'p1', title: 'X', order: 1 })
    const secY = sectionFx({ $id: 's1y-2', personId: 'p1', title: 'Y', order: 0 })
    const secZ = sectionFx({ $id: 's1y-1', personId: 'p1', title: 'Z', order: 0 }) // ties secY on order; 's1y-1' < 's1y-2'
    const secW = sectionFx({ $id: 's2-w', personId: 'p2', title: 'W', order: 0 })
    // Inserted in array order X, Y, Z, W — NOT the (order, $id)-sorted order (Z, Y, X, W).
    const d = dataFx({ people: [p1, p2], sections: [secX, secY, secZ, secW] })
    expect(chipRow(d)).toEqual(['Everything', 'Z', 'Y', 'X', 'W', 'Notes'])
  })
})

describe('resultCountLabel (D-M13-14)', () => {
  it('total === 1 → "1 result"', () => {
    expect(resultCountLabel(1, 1)).toBe('1 result')
  })
  it('total === shown (and > 1) → "{n} results"', () => {
    expect(resultCountLabel(5, 5)).toBe('5 results')
  })
  it('total > shown → "{n} results · showing first {shown}"', () => {
    expect(resultCountLabel(15, 12)).toBe('15 results · showing first 12')
  })
  it('total === 0 → "0 results"', () => {
    expect(resultCountLabel(0, 0)).toBe('0 results')
  })
})
