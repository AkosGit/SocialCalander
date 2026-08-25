import { describe, it, expect } from 'vitest'
import {
  scopeIds, scopeHint, groupByCircle, scopeButtonModel, EVERYONE, type Scope,
} from './scope'
import type { CircleDoc, PersonDoc } from '../data/schema'

function circle(overrides: Partial<CircleDoc>): CircleDoc {
  return { $id: 'c0', name: 'Circle', order: 0, ...overrides }
}
function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

describe('scopeIds', () => {
  it('person scope returns the single selected id, regardless of the people list', () => {
    const scope: Scope = { kind: 'person', id: 'lena', name: 'Lena Marchetti' }
    const people = [person({ $id: 'other' })]
    expect(scopeIds(scope, people)).toEqual(['lena'])
  })

  it('everyone scope returns every non-archived person id', () => {
    const people = [
      person({ $id: 'p1', archived: false }),
      person({ $id: 'p2', archived: false }),
      person({ $id: 'p3', archived: true }),
    ]
    expect(scopeIds(EVERYONE, people)).toEqual(['p1', 'p2'])
  })

  it('circle scope returns only non-archived members of that circle', () => {
    const people = [
      person({ $id: 'p1', circleId: 'work', archived: false }),
      person({ $id: 'p2', circleId: 'family', archived: false }),
      person({ $id: 'p3', circleId: 'work', archived: true }),
    ]
    const scope: Scope = { kind: 'circle', id: 'work', name: 'Work' }
    expect(scopeIds(scope, people)).toEqual(['p1'])
  })
})

describe('scopeHint', () => {
  it('everyone: "Showing everyone · {N} people" counts only non-archived people', () => {
    const people = [
      person({ $id: 'p1', archived: false }),
      person({ $id: 'p2', archived: false }),
      person({ $id: 'p3', archived: true }),
    ]
    expect(scopeHint(EVERYONE, people)).toBe('Showing everyone · 2 people')
  })

  it('circle: "Scoped to {name} · {N} people" counts only non-archived members of that circle', () => {
    const people = [
      person({ $id: 'p1', circleId: 'work', archived: false }),
      person({ $id: 'p2', circleId: 'family', archived: false }),
      person({ $id: 'p3', circleId: 'work', archived: true }),
    ]
    const scope: Scope = { kind: 'circle', id: 'work', name: 'Work' }
    expect(scopeHint(scope, people)).toBe('Scoped to Work · 1 person')
  })

  it('singularizes the count to "person" for a one-member everyone scope', () => {
    expect(scopeHint(EVERYONE, [person({ $id: 'p1', archived: false })])).toBe('Showing everyone · 1 person')
  })

  it('person: uses the first name only, proving first-name extraction (D-f)', () => {
    const scope: Scope = { kind: 'person', id: 'lena', name: 'Lena Marchetti' }
    expect(scopeHint(scope, [])).toBe('Events, map & capture scoped to Lena')
  })
})

describe('groupByCircle', () => {
  const circles = [
    circle({ $id: 'family', name: 'Family', order: 0 }),
    circle({ $id: 'friends', name: 'Friends', order: 1 }),
    circle({ $id: 'work', name: 'Work', order: 2 }),
  ]

  it('groups non-archived people under their circle, groups ordered by circle order ascending', () => {
    const people = [
      person({ $id: 'p1', name: 'Sam Whitaker', circleId: 'work' }),
      person({ $id: 'p2', name: 'Lena Marchetti', circleId: 'family' }),
    ]
    const result = groupByCircle(people, circles, '')
    expect(result.map((g) => g.circle.$id)).toEqual(['family', 'friends', 'work'])
    expect(result.find((g) => g.circle.$id === 'family')?.people.map((p) => p.$id)).toEqual(['p2'])
    expect(result.find((g) => g.circle.$id === 'work')?.people.map((p) => p.$id)).toEqual(['p1'])
  })

  it('with an empty query, includes every circle in order, even ones with zero members', () => {
    const people = [person({ $id: 'p1', circleId: 'family' })]
    const result = groupByCircle(people, circles, '')
    expect(result.map((g) => g.circle.$id)).toEqual(['family', 'friends', 'work'])
    expect(result.find((g) => g.circle.$id === 'friends')?.people).toEqual([])
  })

  it('excludes archived people from their circle group', () => {
    const people = [
      person({ $id: 'p1', circleId: 'family', archived: false }),
      person({ $id: 'p2', circleId: 'family', archived: true }),
    ]
    const result = groupByCircle(people, circles, '')
    expect(result.find((g) => g.circle.$id === 'family')?.people.map((p) => p.$id)).toEqual(['p1'])
  })

  it('a non-empty query widens across the whole people set — matches surface under every circle they belong to', () => {
    const people = [
      person({ $id: 'p1', name: 'Marco Lopez', circleId: 'family' }),
      person({ $id: 'p2', name: 'Marco Reyes', circleId: 'work' }),
      person({ $id: 'p3', name: 'Sam Whitaker', circleId: 'friends' }),
    ]
    const result = groupByCircle(people, circles, 'marco')
    expect(result.map((g) => g.circle.$id)).toEqual(['family', 'work'])
    expect(result.find((g) => g.circle.$id === 'family')?.people.map((p) => p.$id)).toEqual(['p1'])
    expect(result.find((g) => g.circle.$id === 'work')?.people.map((p) => p.$id)).toEqual(['p2'])
  })

  it('drops a circle from the results entirely when none of its members match the query (D-g)', () => {
    const people = [
      person({ $id: 'p1', name: 'Marco Lopez', circleId: 'family' }),
      person({ $id: 'p2', name: 'Sam Whitaker', circleId: 'friends' }),
    ]
    const result = groupByCircle(people, circles, 'marco')
    expect(result.map((g) => g.circle.$id)).toEqual(['family'])
  })

  it('matches by city as well as name (case-insensitive substring)', () => {
    const people = [
      person({ $id: 'p1', name: 'Zed Zephyr', city: 'Lisbon', circleId: 'family' }),
    ]
    const result = groupByCircle(people, circles, 'lisbon')
    expect(result.find((g) => g.circle.$id === 'family')?.people.map((p) => p.$id)).toEqual(['p1'])
  })

  it('excludes an archived person from search results even when their name matches the query', () => {
    const people = [
      person({ $id: 'p1', name: 'Marco Lopez', circleId: 'family', archived: true }),
    ]
    const result = groupByCircle(people, circles, 'marco')
    expect(result).toEqual([])
  })

  it('drops a person whose circleId matches no known circle (defensive)', () => {
    const people = [person({ $id: 'p1', circleId: 'ghost-circle' })]
    const result = groupByCircle(people, circles, '')
    expect(result.every((g) => g.people.every((p) => p.$id !== 'p1'))).toBe(true)
  })
})

describe('scopeButtonModel', () => {
  it('everyone: { label: "Everyone", person: null }', () => {
    expect(scopeButtonModel(EVERYONE, [])).toEqual({ label: 'Everyone', person: null })
  })

  it('circle: label is the circle name, no mini-avatar person', () => {
    const scope: Scope = { kind: 'circle', id: 'work', name: 'Work' }
    expect(scopeButtonModel(scope, [])).toEqual({ label: 'Work', person: null })
  })

  it('person: resolves the live PersonDoc by id and prefers its current name for the label', () => {
    const people = [person({ $id: 'lena', name: 'Lena Marchetti' })]
    const scope: Scope = { kind: 'person', id: 'lena', name: 'Stale Name' }
    const result = scopeButtonModel(scope, people)
    expect(result.label).toBe('Lena')
    expect(result.person).toEqual(people[0])
  })

  it('person: falls back to the cached scope name when the person id is not found', () => {
    const scope: Scope = { kind: 'person', id: 'missing', name: 'Lena Marchetti' }
    const result = scopeButtonModel(scope, [])
    expect(result).toEqual({ label: 'Lena', person: null })
  })
})
