import { describe, it, expect } from 'vitest'
import { matchPerson, inboxScopeFilter, pendingCount, inboxHeader, formatDuration } from './capture'
import type { CaptureNoteDoc, PersonDoc } from '../data/schema'
import type { Scope } from './scope'

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function note(overrides: Partial<CaptureNoteDoc>): CaptureNoteDoc {
  return {
    $id: 'n0', text: 'note', personId: '', state: 'pending', source: 'text', durationSec: 0,
    capturedAt: '2026-01-01T00:00:00.000Z', proposal: null,
    updatedAt: '2026-01-01T00:00:00.000Z', ...overrides,
  }
}

describe('matchPerson', () => {
  it('matches a single person by first name', () => {
    const people = [person({ $id: 'sam', name: 'Sam Levi' })]
    expect(matchPerson('Sam said hi', people)).toEqual({ kind: 'matched', personId: 'sam' })
  })

  it('does not match Samantha against Sam (word boundary, longer word)', () => {
    const people = [person({ $id: 'sam', name: 'Sam Levi' })]
    expect(matchPerson('Samantha called', people)).toEqual({ kind: 'unmatched' })
  })

  it('does not match flotsam against Sam (word boundary, substring)', () => {
    const people = [person({ $id: 'sam', name: 'Sam Levi' })]
    expect(matchPerson('flotsam washed ashore', people)).toEqual({ kind: 'unmatched' })
  })

  it('matches with a trailing comma', () => {
    const people = [person({ $id: 'priya', name: 'Priya Nair' })]
    expect(matchPerson('Priya, call her', people)).toEqual({ kind: 'matched', personId: 'priya' })
  })

  it("matches with a trailing possessive apostrophe-s", () => {
    const people = [person({ $id: 'priya', name: 'Priya Nair' })]
    expect(matchPerson("Priya's raise", people)).toEqual({ kind: 'matched', personId: 'priya' })
  })

  it('matches wrapped in parentheses', () => {
    const people = [person({ $id: 'priya', name: 'Priya Nair' })]
    expect(matchPerson('saw (Priya) yesterday', people)).toEqual({ kind: 'matched', personId: 'priya' })
  })

  it('matches with a trailing period', () => {
    const people = [person({ $id: 'priya', name: 'Priya Nair' })]
    expect(matchPerson('called Priya.', people)).toEqual({ kind: 'matched', personId: 'priya' })
  })

  it('matches case-insensitively: lowercase text against a capitalised person', () => {
    const people = [person({ $id: 'priya', name: 'Priya Nair' })]
    expect(matchPerson('priya got a raise', people)).toEqual({ kind: 'matched', personId: 'priya' })
  })

  it('matches case-insensitively: capitalised text against a lowercased stored name', () => {
    const people = [person({ $id: 'priya', name: 'priya nair' })]
    expect(matchPerson('Priya got a raise', people)).toEqual({ kind: 'matched', personId: 'priya' })
  })

  it('two distinct people mentioned -> ambiguous with both ids in people order (not text-mention order)', () => {
    // people is [tomas, lena] but the text mentions Lena first: a first-text-occurrence
    // implementation would report ['lena', 'tomas'] here, while the correct (people-order)
    // implementation reports ['tomas', 'lena']. Only this ordering of the fixture can tell the
    // two apart — see I3 in the M9-T1 review.
    const people = [
      person({ $id: 'tomas', name: 'Tomas Rehak' }),
      person({ $id: 'lena', name: 'Lena Marchetti' }),
    ]
    expect(matchPerson('Lena and Tomas met for coffee', people)).toEqual({
      kind: 'ambiguous', personIds: ['tomas', 'lena'],
    })
  })

  it('a name mentioned twice in the text is still one match (no double-count from repeated mentions)', () => {
    const people = [person({ $id: 'priya', name: 'Priya Nair' })]
    expect(matchPerson('Priya said Priya would call', people)).toEqual({
      kind: 'matched', personId: 'priya',
    })
  })

  it('the same person appearing twice in `people` (duplicate $id) is one candidate, not two (dedupe by $id)', () => {
    const people = [
      person({ $id: 'priya', name: 'Priya Nair' }),
      person({ $id: 'priya', name: 'Priya Nair' }),
    ]
    expect(matchPerson('Priya called', people)).toEqual({ kind: 'matched', personId: 'priya' })
  })

  it('a person with a blank name never matches on its own (D15 blank-name guard)', () => {
    const people = [person({ $id: 'blank', name: '' })]
    expect(matchPerson('Sam said hi to the team', people)).toEqual({ kind: 'unmatched' })
    expect(matchPerson('12345', people)).toEqual({ kind: 'unmatched' })
  })

  it('a person with a whitespace-only name never matches and does not contaminate a real match into ambiguous', () => {
    const people = [
      person({ $id: 'blank', name: '   ' }),
      person({ $id: 'priya', name: 'Priya Nair' }),
    ]
    expect(matchPerson('Priya got a raise', people)).toEqual({ kind: 'matched', personId: 'priya' })
  })

  // I2 (whole-branch review; D-M9-2's 2026-07-30 amendment). `first === ''` was the old guard and
  // it let every one of these through: NewPersonModal accepts any non-whitespace name, so '-' or
  // '...' is creatable in the product, firstName() returns it unchanged, escapeRegExp leaves it
  // alone, and /\b-\b/i matches ANY hyphenated word — a false 'matched' that CaptureView writes as
  // a resolved personId (D15's never-guess violated with a committed write).
  it('a person whose name carries no letter and no digit never matches, however matchable the text looks (I2)', () => {
    const hyphen = [person({ $id: 'placeholder', name: '-' })]
    expect(matchPerson('Tomas is training for the half-marathon', hyphen)).toEqual({ kind: 'unmatched' })

    const ellipsis = [person({ $id: 'placeholder', name: '...' })]
    expect(matchPerson('wait...what did she say', ellipsis)).toEqual({ kind: 'unmatched' })

    // A lone U+200B ZERO WIDTH SPACE: NOT whitespace to JS's String.trim()/\s, so firstName()
    // returns it and /\b\u200B\b/i matches any text with an embedded ZWSP. Written as an escape
    // here, never as the raw invisible codepoint, so an editor that strips it cannot silently
    // neuter this case.
    const zwsp = [person({ $id: 'placeholder', name: '\u200B' })]
    expect(matchPerson('Sam\u200Bsaid hi', zwsp)).toEqual({ kind: 'unmatched' })

    const apostrophe = [person({ $id: 'placeholder', name: "'" })]
    expect(matchPerson("don't forget the keys", apostrophe)).toEqual({ kind: 'unmatched' })
  })

  it('such a name does not contaminate a real single match into ambiguous either (I2, the second half of the harm)', () => {
    const people = [
      person({ $id: 'placeholder', name: '-' }),
      person({ $id: 'tomas', name: 'Tomas Rehak' }),
    ]
    expect(matchPerson('Tomas is training for the half-marathon', people)).toEqual({
      kind: 'matched', personId: 'tomas',
    })
  })

  it('an archived person never matches, even as the only name present', () => {
    const people = [person({ $id: 'priya', name: 'Priya Nair', archived: true })]
    expect(matchPerson('Priya got a raise', people)).toEqual({ kind: 'unmatched' })
  })

  it('escapes regex metacharacters in a first name (a literal "+" is not a quantifier)', () => {
    const people = [person({ $id: 'jo', name: 'Jo+Ann Rivera' })]
    expect(matchPerson('Jo+Ann called', people)).toEqual({ kind: 'matched', personId: 'jo' })
    // Without escaping, /\bJo+Ann\b/i reads the "+" as "one or more o" and would incorrectly
    // match this text, which has no literal plus sign at all.
    expect(matchPerson('JoAnn called', people)).toEqual({ kind: 'unmatched' })
  })

  it('empty text -> unmatched', () => {
    const people = [person({ $id: 'priya', name: 'Priya Nair' })]
    expect(matchPerson('', people)).toEqual({ kind: 'unmatched' })
  })

  it('empty people -> unmatched', () => {
    expect(matchPerson('Priya got a raise', [])).toEqual({ kind: 'unmatched' })
  })
})

describe('inboxScopeFilter', () => {
  it('everyone scope includes an unmatched note', () => {
    const notes = [note({ $id: 'n1', personId: '' })]
    const result = inboxScopeFilter(notes, { kind: 'everyone' }, [])
    expect(result.map((n) => n.$id)).toEqual(['n1'])
  })

  it('person scope excludes an unmatched note', () => {
    const notes = [note({ $id: 'n1', personId: '' })]
    const scope: Scope = { kind: 'person', id: 'lena', name: 'Lena' }
    expect(inboxScopeFilter(notes, scope, [])).toEqual([])
  })

  it("person scope includes only that person's notes", () => {
    const notes = [
      note({ $id: 'n1', personId: 'lena', capturedAt: '2026-01-01T00:00:00.000Z' }),
      note({ $id: 'n2', personId: 'tomas', capturedAt: '2026-01-02T00:00:00.000Z' }),
    ]
    const scope: Scope = { kind: 'person', id: 'lena', name: 'Lena' }
    const result = inboxScopeFilter(notes, scope, [])
    expect(result.map((n) => n.$id)).toEqual(['n1'])
  })

  it("circle scope spans the circle's members", () => {
    const people = [
      person({ $id: 'lena', circleId: 'family' }),
      person({ $id: 'tomas', circleId: 'family' }),
      person({ $id: 'sam', circleId: 'work' }),
    ]
    const notes = [
      note({ $id: 'n1', personId: 'lena', capturedAt: '2026-01-01T00:00:00.000Z' }),
      note({ $id: 'n2', personId: 'tomas', capturedAt: '2026-01-02T00:00:00.000Z' }),
      note({ $id: 'n3', personId: 'sam', capturedAt: '2026-01-03T00:00:00.000Z' }),
    ]
    const scope: Scope = { kind: 'circle', id: 'family', name: 'Family' }
    const result = inboxScopeFilter(notes, scope, people)
    expect(result.map((n) => n.$id).sort()).toEqual(['n1', 'n2'])
  })

  it('a dismissed note is excluded under everyone scope', () => {
    const notes = [
      note({ $id: 'n1', personId: '', state: 'dismissed' }),
      note({ $id: 'n2', personId: '', state: 'pending' }),
    ]
    const result = inboxScopeFilter(notes, { kind: 'everyone' }, [])
    expect(result.map((n) => n.$id)).toEqual(['n2'])
  })

  it('a dismissed note is excluded under a person scope too', () => {
    const notes = [
      note({ $id: 'n1', personId: 'lena', state: 'dismissed' }),
      note({ $id: 'n2', personId: 'lena', state: 'pending' }),
    ]
    const scope: Scope = { kind: 'person', id: 'lena', name: 'Lena' }
    const result = inboxScopeFilter(notes, scope, [])
    expect(result.map((n) => n.$id)).toEqual(['n2'])
  })

  it('orders newest-first by capturedAt (array given oldest-first)', () => {
    const notes = [
      note({ $id: 'n1', capturedAt: '2026-01-01T00:00:00.000Z' }),
      note({ $id: 'n2', capturedAt: '2026-01-02T00:00:00.000Z' }),
    ]
    const result = inboxScopeFilter(notes, { kind: 'everyone' }, [])
    expect(result.map((n) => n.$id)).toEqual(['n2', 'n1'])
  })

  it('orders newest-first by capturedAt (array given newest-first already)', () => {
    const notes = [
      note({ $id: 'n2', capturedAt: '2026-01-02T00:00:00.000Z' }),
      note({ $id: 'n1', capturedAt: '2026-01-01T00:00:00.000Z' }),
    ]
    const result = inboxScopeFilter(notes, { kind: 'everyone' }, [])
    expect(result.map((n) => n.$id)).toEqual(['n2', 'n1'])
  })

  // m1 (whole-branch review): the four ordering/tie-break fixtures around this one all name the
  // older note n1/nA and the newer n2/nB, so capturedAt-descending and $id-descending COINCIDE in
  // every one of them — a comparator reduced to `a.$id > b.$id ? -1 : 1`, with the capturedAt
  // branch deleted outright, passed all four. This fixture is the one where the three orders are
  // mutually distinct: input order is [zzz, aaa], $id-descending is ['zzz', 'aaa'], and the only
  // correct answer (capturedAt-descending) is ['aaa', 'zzz']. It is not hypothetical — the two
  // seeded demo notes are written in one applyDemoSeed pass, so ID.unique() rises while
  // capturedAt is staggered backwards (seed.ts's offsetSec: -60), which is exactly this shape.
  it('orders by capturedAt, NOT by $id: the newest note sorts first even when its $id sorts last', () => {
    const notes = [
      note({ $id: 'zzz', capturedAt: '2026-01-01T00:00:00.000Z' }),
      note({ $id: 'aaa', capturedAt: '2026-01-02T00:00:00.000Z' }),
    ]
    const result = inboxScopeFilter(notes, { kind: 'everyone' }, [])
    expect(result.map((n) => n.$id)).toEqual(['aaa', 'zzz'])
  })

  it('tie-breaks equal capturedAt by $id descending (array given ascending-id-first)', () => {
    const notes = [
      note({ $id: 'nA', capturedAt: '2026-01-01T00:00:00.000Z' }),
      note({ $id: 'nB', capturedAt: '2026-01-01T00:00:00.000Z' }),
    ]
    const result = inboxScopeFilter(notes, { kind: 'everyone' }, [])
    expect(result.map((n) => n.$id)).toEqual(['nB', 'nA'])
  })

  it('tie-breaks equal capturedAt by $id descending (array given descending-id-first)', () => {
    const notes = [
      note({ $id: 'nB', capturedAt: '2026-01-01T00:00:00.000Z' }),
      note({ $id: 'nA', capturedAt: '2026-01-01T00:00:00.000Z' }),
    ]
    const result = inboxScopeFilter(notes, { kind: 'everyone' }, [])
    expect(result.map((n) => n.$id)).toEqual(['nB', 'nA'])
  })
})

describe('pendingCount', () => {
  it('counts pending notes only, ignoring processed / filed / dismissed', () => {
    const notes = [
      note({ $id: 'n1', state: 'pending' }),
      note({ $id: 'n2', state: 'processed' }),
      note({ $id: 'n3', state: 'filed' }),
      note({ $id: 'n4', state: 'dismissed' }),
      note({ $id: 'n5', state: 'pending' }),
    ]
    expect(pendingCount(notes)).toBe(2)
  })

  it('0 for an empty list', () => {
    expect(pendingCount([])).toBe(0)
  })
})

describe('inboxHeader', () => {
  it('renders the exact copy for zero pending, U+00B7 middle dot separator', () => {
    expect(inboxHeader(0)).toBe('Inbox · 0 to file')
  })

  it('renders the count for a non-zero pending value', () => {
    expect(inboxHeader(3)).toBe('Inbox · 3 to file')
  })
})

describe('formatDuration', () => {
  it('F1: formats 0 seconds as 0:00', () => {
    expect(formatDuration(0)).toBe('0:00')
  })

  it('F2: zero-pads a single-digit second count (kills a bare `${s}`)', () => {
    expect(formatDuration(7)).toBe('0:07')
  })

  it('F3: formats 59 seconds as 0:59', () => {
    expect(formatDuration(59)).toBe('0:59')
  })

  it('F4: rolls over the minute at 60s, resetting seconds to 00 (kills the prototype\'s \'0:\'+pad)', () => {
    expect(formatDuration(60)).toBe('1:00')
  })

  it('F5: formats 65 seconds as 1:05', () => {
    expect(formatDuration(65)).toBe('1:05')
  })

  it('F6: minutes are two digits and uncapped, not zero-padded to three', () => {
    expect(formatDuration(600)).toBe('10:00')
  })
})
