import { describe, it, expect } from 'vitest'
import {
  personGifts, nextGiftOrder, toggleSorted, setOccasion, removeGift, givenEntry, givenHistory,
} from './gifts'
import type { GiftDoc, GiftHistoryDoc } from '../data/schema'

function gift(overrides: Partial<GiftDoc>): GiftDoc {
  return {
    $id: 'g0', personId: 'p0', title: 'Gift', occasion: '', sorted: false, order: 0,
    updatedAt: '', ...overrides,
  }
}

function historyDoc(overrides: Partial<GiftHistoryDoc>): GiftHistoryDoc {
  return {
    $id: 'h0', personId: 'p0', title: 'Gift', givenAt: '2025-01-01', updatedAt: '', ...overrides,
  }
}

describe('personGifts', () => {
  it("returns only that person's ideas (another person's idea is excluded)", () => {
    const gifts = [gift({ $id: 'g1', personId: 'lena' }), gift({ $id: 'g2', personId: 'sam' })]
    expect(personGifts(gifts, 'lena').map((g) => g.$id)).toEqual(['g1'])
  })

  it('sorts by order ascending', () => {
    const gifts = [gift({ $id: 'g1', order: 2 }), gift({ $id: 'g2', order: 0 }), gift({ $id: 'g3', order: 1 })]
    expect(personGifts(gifts, 'p0').map((g) => g.$id)).toEqual(['g2', 'g3', 'g1'])
  })

  it('tie-breaks equal order by $id', () => {
    const gifts = [gift({ $id: 'gB', order: 0 }), gift({ $id: 'gA', order: 0 })]
    expect(personGifts(gifts, 'p0').map((g) => g.$id)).toEqual(['gA', 'gB'])
  })

  it('returns [] for a person with no ideas', () => {
    expect(personGifts([], 'lena')).toEqual([])
  })

  it("does not mutate the input array", () => {
    const gifts = [gift({ $id: 'g1', order: 2 }), gift({ $id: 'g2', order: 0 })]
    const snapshot = [...gifts]
    personGifts(gifts, 'p0')
    expect(gifts).toEqual(snapshot)
  })
})

describe('nextGiftOrder', () => {
  it('0 for an empty list', () => {
    expect(nextGiftOrder([])).toBe(0)
  })

  it('max + 1 for a non-empty list', () => {
    const gifts = [gift({ $id: 'g1', order: 0 }), gift({ $id: 'g2', order: 5 })]
    expect(nextGiftOrder(gifts)).toBe(6)
  })
})

describe('toggleSorted', () => {
  it('false -> true', () => {
    const gifts = [gift({ $id: 'g1', sorted: false })]
    const result = toggleSorted(gifts, 'g1')
    expect(result.find((g) => g.$id === 'g1')?.sorted).toBe(true)
  })

  it('true -> false (proves it is a toggle, not a set)', () => {
    const gifts = [gift({ $id: 'g1', sorted: true })]
    const result = toggleSorted(gifts, 'g1')
    expect(result.find((g) => g.$id === 'g1')?.sorted).toBe(false)
  })

  it('leaves the other gifts untouched', () => {
    const gifts = [gift({ $id: 'g1', sorted: false }), gift({ $id: 'g2', sorted: false })]
    const result = toggleSorted(gifts, 'g1')
    expect(result.find((g) => g.$id === 'g2')).toEqual(gifts[1])
  })

  it('unknown id -> returns the list unchanged', () => {
    const gifts = [gift({ $id: 'g1', sorted: false })]
    expect(toggleSorted(gifts, 'unknown')).toEqual(gifts)
  })
})

describe('setOccasion', () => {
  it('sets the trimmed value', () => {
    const gifts = [gift({ $id: 'g1', occasion: '' })]
    const result = setOccasion(gifts, 'g1', 'Birthday')
    expect(result.find((g) => g.$id === 'g1')?.occasion).toBe('Birthday')
  })

  it("trims surrounding whitespace ('  Birthday · Mar 14  ' -> 'Birthday · Mar 14')", () => {
    const gifts = [gift({ $id: 'g1', occasion: '' })]
    const result = setOccasion(gifts, 'g1', '  Birthday · Mar 14  ')
    expect(result.find((g) => g.$id === 'g1')?.occasion).toBe('Birthday · Mar 14')
  })

  it('a whitespace-only string clears it to \'\'', () => {
    const gifts = [gift({ $id: 'g1', occasion: 'Birthday' })]
    const result = setOccasion(gifts, 'g1', '   ')
    expect(result.find((g) => g.$id === 'g1')?.occasion).toBe('')
  })

  it('unknown id -> returns the list unchanged', () => {
    const gifts = [gift({ $id: 'g1', occasion: '' })]
    expect(setOccasion(gifts, 'unknown', 'Birthday')).toEqual(gifts)
  })

  it('leaves the other gifts untouched', () => {
    const gifts = [gift({ $id: 'g1', occasion: '' }), gift({ $id: 'g2', occasion: '' })]
    const result = setOccasion(gifts, 'g1', 'Birthday')
    expect(result.find((g) => g.$id === 'g2')).toEqual(gifts[1])
  })
})

describe('removeGift', () => {
  it('removes the named gift', () => {
    const gifts = [gift({ $id: 'g1' }), gift({ $id: 'g2' })]
    expect(removeGift(gifts, 'g1').map((g) => g.$id)).toEqual(['g2'])
  })

  it('unknown id -> nothing is lost', () => {
    const gifts = [gift({ $id: 'g1' }), gift({ $id: 'g2' })]
    expect(removeGift(gifts, 'unknown').map((g) => g.$id)).toEqual(['g1', 'g2'])
  })
})

describe('givenEntry', () => {
  it('maps personId / title / the injected today into givenAt', () => {
    const g = gift({ personId: 'lena', title: 'Scarf' })
    expect(givenEntry(g, '2026-07-26')).toEqual({
      personId: 'lena', title: 'Scarf', givenAt: '2026-07-26',
    })
  })

  it('carries no occasion and no sorted (assert the returned object\'s keys)', () => {
    const g = gift({ personId: 'lena', title: 'Scarf', occasion: 'Birthday', sorted: true })
    expect(Object.keys(givenEntry(g, '2026-07-26')).sort()).toEqual(['givenAt', 'personId', 'title'])
  })
})

describe('givenHistory', () => {
  it('[] for an empty history', () => {
    expect(givenHistory([], 'lena')).toEqual([])
  })

  it("[] for a person with no given gifts (another person's row is excluded)", () => {
    const history = [historyDoc({ $id: 'h1', personId: 'sam' })]
    expect(givenHistory(history, 'lena')).toEqual([])
  })

  it('two years group and descend (2025 before 2024)', () => {
    const history = [
      historyDoc({ $id: 'h1', givenAt: '2024-05-01' }),
      historyDoc({ $id: 'h2', givenAt: '2025-05-01' }),
    ]
    expect(givenHistory(history, 'p0').map((y) => y.year)).toEqual(['2025', '2024'])
  })

  it('two entries in one year are newest-first', () => {
    const history = [
      historyDoc({ $id: 'h1', givenAt: '2025-01-01' }),
      historyDoc({ $id: 'h2', givenAt: '2025-06-01' }),
    ]
    const result = givenHistory(history, 'p0')
    expect(result[0].items.map((h) => h.$id)).toEqual(['h2', 'h1'])
  })

  it('two entries in one year with the same givenAt tie-break by $id', () => {
    const history = [
      historyDoc({ $id: 'hB', givenAt: '2025-01-01' }),
      historyDoc({ $id: 'hA', givenAt: '2025-01-01' }),
    ]
    const result = givenHistory(history, 'p0')
    expect(result[0].items.map((h) => h.$id)).toEqual(['hA', 'hB'])
  })

  it("a malformed givenAt (e.g. '2025-3-14') groups under '—'", () => {
    const history = [historyDoc({ $id: 'h1', givenAt: '2025-3-14' })]
    expect(givenHistory(history, 'p0').map((y) => y.year)).toEqual(['—'])
  })

  it("an empty givenAt groups under '—'", () => {
    const history = [historyDoc({ $id: 'h1', givenAt: '' })]
    expect(givenHistory(history, 'p0').map((y) => y.year)).toEqual(['—'])
  })

  it("orders multiple '—' rows by $id alone (no usable date to sort by)", () => {
    const history = [historyDoc({ $id: 'hB', givenAt: '' }), historyDoc({ $id: 'hA', givenAt: 'not-a-date' })]
    const result = givenHistory(history, 'p0')
    expect(result[0].items.map((h) => h.$id)).toEqual(['hA', 'hB'])
  })

  it("the '—' group sorts last, even when its rows would otherwise sort first", () => {
    const history = [
      historyDoc({ $id: 'h1', givenAt: '' }),
      historyDoc({ $id: 'h2', givenAt: '2024-01-01' }),
    ]
    expect(givenHistory(history, 'p0').map((y) => y.year)).toEqual(['2024', '—'])
  })

  it('does not mutate the input array', () => {
    const history = [historyDoc({ $id: 'h1', givenAt: '2025-01-01' }), historyDoc({ $id: 'h2', givenAt: '2024-01-01' })]
    const snapshot = [...history]
    givenHistory(history, 'p0')
    expect(history).toEqual(snapshot)
  })
})
