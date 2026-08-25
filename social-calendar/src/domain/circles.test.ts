import { describe, it, expect } from 'vitest'
import {
  renameCircle, canDeleteCircle, deleteCircle, validateNewCircleName, autoNameBlank,
} from './circles'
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

describe('renameCircle', () => {
  const circles = [
    circle({ $id: 'family', name: 'Family', order: 0 }),
    circle({ $id: 'work', name: 'Work', order: 1 }),
  ]
  const people = [
    person({ $id: 'p1', circleId: 'family' }),
    person({ $id: 'p2', circleId: 'work' }),
  ]

  it("changes the target circle's name, leaving its id and order untouched", () => {
    const result = renameCircle(circles, 'family', 'Familia')
    const renamed = result.find((c) => c.$id === 'family')
    expect(renamed).toEqual({ $id: 'family', name: 'Familia', order: 0 })
  })

  it('leaves sibling circles completely untouched', () => {
    const result = renameCircle(circles, 'family', 'Familia')
    const sibling = result.find((c) => c.$id === 'work')
    expect(sibling).toEqual({ $id: 'work', name: 'Work', order: 1 })
  })

  it("does not change any person's circleId — the cascade is by-reference, not by-copy (D-a)", () => {
    renameCircle(circles, 'family', 'Familia')
    expect(people[0].circleId).toBe('family')
    expect(people[1].circleId).toBe('work')
  })

  it('does not mutate the input circles array', () => {
    const before = JSON.parse(JSON.stringify(circles))
    renameCircle(circles, 'family', 'Familia')
    expect(circles).toEqual(before)
  })
})

describe('canDeleteCircle', () => {
  it('returns false when exactly one circle remains', () => {
    expect(canDeleteCircle([circle({ $id: 'only' })])).toBe(false)
  })

  it('returns true when two or more circles remain', () => {
    expect(canDeleteCircle([circle({ $id: 'a' }), circle({ $id: 'b' })])).toBe(true)
  })
})

describe('deleteCircle', () => {
  it('throws when only one circle remains (precondition, defensive)', () => {
    const only = [circle({ $id: 'only' })]
    expect(() => deleteCircle(only, [], 'only')).toThrow()
  })

  it('throws when zero circles remain (same <= 1 precondition, empty array)', () => {
    expect(() => deleteCircle([], [], 'anything')).toThrow()
  })

  it('throws when given an id that matches no circle, instead of silently no-opping', () => {
    const circles = [
      circle({ $id: 'family', name: 'Family', order: 0 }),
      circle({ $id: 'work', name: 'Work', order: 1 }),
    ]
    expect(() => deleteCircle(circles, [], 'does-not-exist')).toThrow()
  })

  it('moves members of a middle circle to the circle above (by order) and removes it from the list', () => {
    const circles = [
      circle({ $id: 'family', name: 'Family', order: 0 }),
      circle({ $id: 'friends', name: 'Close Friends', order: 1 }),
      circle({ $id: 'work', name: 'Work', order: 2 }),
    ]
    const people = [person({ $id: 'p1', circleId: 'friends' })]
    const result = deleteCircle(circles, people, 'friends')
    expect(result.circles.map((c) => c.$id)).toEqual(['family', 'work'])
    expect(result.people[0].circleId).toBe('family')
    expect(result.fallbackCircleId).toBe('family')
  })

  it("leaves non-members' circleId untouched", () => {
    const circles = [
      circle({ $id: 'family', name: 'Family', order: 0 }),
      circle({ $id: 'friends', name: 'Close Friends', order: 1 }),
      circle({ $id: 'work', name: 'Work', order: 2 }),
    ]
    const people = [
      person({ $id: 'p1', circleId: 'friends' }),
      person({ $id: 'p2', circleId: 'work' }),
    ]
    const result = deleteCircle(circles, people, 'friends')
    const untouched = result.people.find((p) => p.$id === 'p2')
    expect(untouched?.circleId).toBe('work')
  })

  it('moves members of the topmost circle to the nearest remaining circle below (D-b edge)', () => {
    const circles = [
      circle({ $id: 'family', name: 'Family', order: 0 }),
      circle({ $id: 'friends', name: 'Close Friends', order: 1 }),
      circle({ $id: 'work', name: 'Work', order: 2 }),
    ]
    const people = [person({ $id: 'p1', circleId: 'family' })]
    const result = deleteCircle(circles, people, 'family')
    expect(result.people[0].circleId).toBe('friends')
    expect(result.fallbackCircleId).toBe('friends')
    expect(result.circles.map((c) => c.$id)).toEqual(['friends', 'work'])
  })

  it('computes "above" from order, not array position, given unsorted input', () => {
    // Deliberately arranged so array-position-above('friends') = 'work' (wrong) while
    // order-position-above('friends') = 'family' (correct) — the two must disagree, or this
    // test can't distinguish sort-by-order logic from raw-array-index logic.
    const circles = [
      circle({ $id: 'friends', name: 'Close Friends', order: 1 }),
      circle({ $id: 'work', name: 'Work', order: 2 }),
      circle({ $id: 'family', name: 'Family', order: 0 }),
    ]
    const people = [person({ $id: 'p1', circleId: 'friends' })]
    const result = deleteCircle(circles, people, 'friends')
    // order-ascending: family(0), friends(1), work(2) -> above friends is family, not the
    // array's preceding element (there is none — 'friends' is array index 0).
    expect(result.fallbackCircleId).toBe('family')
    expect(result.people[0].circleId).toBe('family')
  })

  it('does not mutate the input circles or people arrays', () => {
    const circles = [
      circle({ $id: 'family', name: 'Family', order: 0 }),
      circle({ $id: 'friends', name: 'Close Friends', order: 1 }),
    ]
    const people = [person({ $id: 'p1', circleId: 'friends' })]
    const circlesBefore = JSON.parse(JSON.stringify(circles))
    const peopleBefore = JSON.parse(JSON.stringify(people))
    deleteCircle(circles, people, 'friends')
    expect(circles).toEqual(circlesBefore)
    expect(people).toEqual(peopleBefore)
  })
})

describe('validateNewCircleName', () => {
  const existing = [
    circle({ $id: 'family', name: 'Family', order: 0 }),
    circle({ $id: 'work', name: 'Work', order: 1 }),
  ]

  it('rejects an empty name after trimming (whitespace-only)', () => {
    expect(validateNewCircleName('   ', existing)).toEqual({ valid: false, reason: 'empty' })
  })

  it('rejects an exact duplicate of an existing circle name', () => {
    expect(validateNewCircleName('Work', existing)).toEqual({ valid: false, reason: 'duplicate' })
  })

  it('rejects a different-case duplicate of an existing circle name', () => {
    expect(validateNewCircleName('work', existing)).toEqual({ valid: false, reason: 'duplicate' })
  })

  it('accepts a genuinely new name', () => {
    expect(validateNewCircleName('Neighbors', existing)).toEqual({ valid: true })
  })
})

describe('autoNameBlank', () => {
  it('names a blank circle "Circle {position}" using its 1-based array position', () => {
    const circles = [
      circle({ $id: 'a', name: 'Family', order: 0 }),
      circle({ $id: 'b', name: '', order: 1 }),
    ]
    const result = autoNameBlank(circles)
    expect(result.find((c) => c.$id === 'b')?.name).toBe('Circle 2')
  })

  it('leaves already-named circles untouched', () => {
    const circles = [
      circle({ $id: 'a', name: 'Family', order: 0 }),
      circle({ $id: 'b', name: '', order: 1 }),
    ]
    const result = autoNameBlank(circles)
    expect(result.find((c) => c.$id === 'a')?.name).toBe('Family')
  })

  it('assigns two blank circles their two distinct positions', () => {
    const circles = [
      circle({ $id: 'a', name: '   ', order: 0 }),
      circle({ $id: 'b', name: 'Work', order: 1 }),
      circle({ $id: 'c', name: '', order: 2 }),
    ]
    const result = autoNameBlank(circles)
    expect(result.find((c) => c.$id === 'a')?.name).toBe('Circle 1')
    expect(result.find((c) => c.$id === 'c')?.name).toBe('Circle 3')
  })

  it('does not mutate the input array', () => {
    const circles = [circle({ $id: 'a', name: '', order: 0 })]
    const before = JSON.parse(JSON.stringify(circles))
    autoNameBlank(circles)
    expect(circles).toEqual(before)
  })
})
