import { describe, it, expect } from 'vitest'
import { scopeFilter, stats } from './timeline'
import type { Scope } from './scope'
import { EVERYONE } from './scope'
import type { InteractionDoc, PersonDoc } from '../data/schema'

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function interaction(overrides: Partial<InteractionDoc>): InteractionDoc {
  return {
    $id: 'i0', personId: 'p0', type: 'Call', note: '', at: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z', ...overrides,
  }
}

describe('scopeFilter', () => {
  it('person scope: returns only that person\'s interactions, excludes another person\'s (ids.has false path)', () => {
    const scope: Scope = { kind: 'person', id: 'lena', name: 'Lena Marchetti' }
    const people = [person({ $id: 'lena', circleId: 'family' }), person({ $id: 'sam', circleId: 'work' })]
    const interactions = [
      interaction({ $id: 'i1', personId: 'lena' }),
      interaction({ $id: 'i2', personId: 'sam' }),
    ]
    const result = scopeFilter(interactions, scope, people)
    expect(result.map((i) => i.$id)).toEqual(['i1'])
  })

  it('circle scope: returns only interactions of that circle\'s non-archived members, excludes another circle\'s member', () => {
    const scope: Scope = { kind: 'circle', id: 'work', name: 'Work' }
    const people = [
      person({ $id: 'p1', circleId: 'work', archived: false }),
      person({ $id: 'p2', circleId: 'family', archived: false }),
    ]
    const interactions = [
      interaction({ $id: 'i1', personId: 'p1' }),
      interaction({ $id: 'i2', personId: 'p2' }),
    ]
    const result = scopeFilter(interactions, scope, people)
    expect(result.map((i) => i.$id)).toEqual(['i1'])
  })

  it('everyone scope: returns all non-archived people\'s interactions', () => {
    const people = [
      person({ $id: 'p1', circleId: 'work', archived: false }),
      person({ $id: 'p2', circleId: 'family', archived: false }),
    ]
    const interactions = [
      interaction({ $id: 'i1', personId: 'p1' }),
      interaction({ $id: 'i2', personId: 'p2' }),
    ]
    const result = scopeFilter(interactions, EVERYONE, people)
    expect(result.map((i) => i.$id)).toEqual(['i1', 'i2'])
  })

  it('excludes an interaction belonging to an archived person under everyone scope', () => {
    const people = [
      person({ $id: 'p1', archived: false }),
      person({ $id: 'p2', archived: true }),
    ]
    const interactions = [
      interaction({ $id: 'i1', personId: 'p1' }),
      interaction({ $id: 'i2', personId: 'p2' }),
    ]
    const result = scopeFilter(interactions, EVERYONE, people)
    expect(result.map((i) => i.$id)).toEqual(['i1'])
  })

  it('excludes an interaction belonging to an archived person under circle scope', () => {
    const scope: Scope = { kind: 'circle', id: 'work', name: 'Work' }
    const people = [
      person({ $id: 'p1', circleId: 'work', archived: false }),
      person({ $id: 'p2', circleId: 'work', archived: true }),
    ]
    const interactions = [
      interaction({ $id: 'i1', personId: 'p1' }),
      interaction({ $id: 'i2', personId: 'p2' }),
    ]
    const result = scopeFilter(interactions, scope, people)
    expect(result.map((i) => i.$id)).toEqual(['i1'])
  })

  it('empty interactions input returns []', () => {
    const people = [person({ $id: 'p1', archived: false })]
    expect(scopeFilter([], EVERYONE, people)).toEqual([])
  })
})

describe('stats', () => {
  it('empty interactions → { count: 0, people: 0 }', () => {
    expect(stats([])).toEqual({ count: 0, people: 0 })
  })

  it('multiple interactions for one person → { count: N, people: 1 } (distinctness)', () => {
    const interactions = [
      interaction({ $id: 'i1', personId: 'p1' }),
      interaction({ $id: 'i2', personId: 'p1' }),
      interaction({ $id: 'i3', personId: 'p1' }),
    ]
    expect(stats(interactions)).toEqual({ count: 3, people: 1 })
  })

  it('multiple people → { count: total, people: distinctCount }', () => {
    const interactions = [
      interaction({ $id: 'i1', personId: 'p1' }),
      interaction({ $id: 'i2', personId: 'p2' }),
      interaction({ $id: 'i3', personId: 'p1' }),
      interaction({ $id: 'i4', personId: 'p3' }),
    ]
    expect(stats(interactions)).toEqual({ count: 4, people: 3 })
  })
})
