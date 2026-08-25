import { describe, it, expect } from 'vitest'
import { isComposite, defaultOpen, deriveBasicInfo } from './sections'
import type { PersonDoc, SectionInput } from '../data/schema'

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}
function textInput(label: string): SectionInput {
  return { type: 'text', label, value: 'x' }
}

describe('isComposite', () => {
  it('is true when a section has more than one input', () => {
    expect(isComposite({ inputs: [textInput('A'), textInput('B')] })).toBe(true)
  })
  it('is false when a section has exactly one input', () => {
    expect(isComposite({ inputs: [textInput('A')] })).toBe(false)
  })
  it('is false when a section has zero inputs', () => {
    expect(isComposite({ inputs: [] })).toBe(false)
  })
})

describe('defaultOpen', () => {
  it('opens the first section (index 0) even when composite/title conditions are false', () => {
    const section = { title: 'Random', inputs: [textInput('A')] }
    expect(defaultOpen(section, 0)).toBe(true)
  })
  it('opens a composite section (>1 input) even at a non-zero index with an unlisted title', () => {
    const section = { title: 'Random', inputs: [textInput('A'), textInput('B')] }
    expect(defaultOpen(section, 3)).toBe(true)
  })
  it('opens a simple section at a non-zero index when its title is in the always-open list', () => {
    const section = { title: 'Likes', inputs: [textInput('A')] }
    expect(defaultOpen(section, 2)).toBe(true)
  })
  it('collapses a mid-list simple section with a non-listed title', () => {
    const section = { title: 'Habits', inputs: [textInput('A')] }
    expect(defaultOpen(section, 1)).toBe(false)
  })
})

describe('deriveBasicInfo', () => {
  // Local-time Date constructor (year, monthIndex, day), not a UTC-parsed ISO string —
  // deriveBasicInfo/ageFromBirthday read `now` via local getters, so a UTC-midnight fixture
  // would roll to the previous local calendar day on negative-UTC-offset machines.
  const now = new Date(2026, 6, 12)

  it('populates every field for a full person, including the computed age', () => {
    const p = person({
      name: 'Lena Marchetti', city: 'Milan', country: 'Italy', addr: '12 Via Roma', bday: '1994-03-14',
    })
    const result = deriveBasicInfo(p, now)
    expect(result.title).toBe('Basic Info')
    expect(result.sensitive).toBe(false)
    expect(result.inputs).toHaveLength(1)
    const fields = result.inputs[0]
    expect(fields.type).toBe('fields')
    if (fields.type !== 'fields') throw new Error('expected fields input')
    expect(fields.value).toEqual([
      { k: 'Name', v: 'Lena Marchetti' },
      { k: 'Location', v: 'Milan, Italy' },
      { k: 'Address', v: '12 Via Roma' },
      { k: 'Birthday', v: '14 Mar 1994' },
      { k: 'Age', v: '32' },
    ])
  })

  it('em-dashes every blank field, including age with no birthday', () => {
    const p = person({ name: '', city: '', country: '', addr: '', bday: '' })
    const result = deriveBasicInfo(p, now)
    const fields = result.inputs[0]
    if (fields.type !== 'fields') throw new Error('expected fields input')
    expect(fields.value).toEqual([
      { k: 'Name', v: '—' },
      { k: 'Location', v: '—' },
      { k: 'Address', v: '—' },
      { k: 'Birthday', v: '—' },
      { k: 'Age', v: '—' },
    ])
  })

  it('joins city only (no country) for a one-sided location', () => {
    const p = person({ city: 'Milan', country: '' })
    const result = deriveBasicInfo(p, now)
    const fields = result.inputs[0]
    if (fields.type !== 'fields') throw new Error('expected fields input')
    expect(fields.value.find((f) => f.k === 'Location')).toEqual({ k: 'Location', v: 'Milan' })
  })

  it('joins country only (no city) for a one-sided location', () => {
    const p = person({ city: '', country: 'Italy' })
    const result = deriveBasicInfo(p, now)
    const fields = result.inputs[0]
    if (fields.type !== 'fields') throw new Error('expected fields input')
    expect(fields.value.find((f) => f.k === 'Location')).toEqual({ k: 'Location', v: 'Italy' })
  })

  it('formats a single-digit birthday day without a leading zero', () => {
    // formatBday does Number(d) on the parsed day, so '04' must render as '4', not '04'.
    const p = person({ bday: '1994-03-04' })
    const result = deriveBasicInfo(p, now)
    const fields = result.inputs[0]
    if (fields.type !== 'fields') throw new Error('expected fields input')
    expect(fields.value.find((f) => f.k === 'Birthday')).toEqual({ k: 'Birthday', v: '4 Mar 1994' })
  })
})
