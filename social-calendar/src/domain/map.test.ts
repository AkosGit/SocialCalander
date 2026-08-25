import { describe, it, expect } from 'vitest'
import {
  personPins, missingAddress, missingAddressNote, placePins, fitBounds,
} from './map'
import type { Scope } from './scope'
import type { PersonDoc, SectionDoc, SectionInput, LocationValue, SettingsDoc } from '../data/schema'

// Fixture coordinates are real cities, always with a distinctive lat vs. lng (never [45, 45]-style
// interchangeable halves), and London supplies the one negative-longitude fixture fitBounds needs.
const MILAN = { lat: 45.4642, lng: 9.19 }
const VIENNA = { lat: 48.2082, lng: 16.3738 }
const LONDON = { lat: 51.5074, lng: -0.1278 } // negative lng — proves sw/ne aren't transposed

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '2026-01-01T00:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false,
    snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function locationInput(label: string, value: LocationValue): SectionInput {
  return { type: 'location', label, value }
}

function section(overrides: Partial<SectionDoc>): SectionDoc {
  return {
    $id: 's0', personId: 'p0', title: '', description: '', sensitive: false, order: 0,
    inputs: [], updatedAt: '', ...overrides,
  }
}

const EVERYONE: Scope = { kind: 'everyone' }
// placePins now takes settings. `SHOWING` is the state every pre-existing case below was written
// under — sensitive content visible — so passing it preserves each one's original meaning.
const SHOWING: SettingsDoc = {
  $id: 's', appLock: false, e2eSync: false, hideSensitive: false, ai: false, userTimezone: '',
  digestDay: '', digestTime: '', digestDates: true, digestOverdue: true, digestLife: true,
  digestThreads: true,
}
const HIDING: SettingsDoc = { ...SHOWING, hideSensitive: true }
const NOW = new Date('2026-07-26T12:00:00.000Z')

describe('personPins', () => {
  it('excludes a person scoped out by circle', () => {
    const people = [
      person({ $id: 'p1', circleId: 'work', ...MILAN }),
      person({ $id: 'p2', circleId: 'family', ...VIENNA }),
    ]
    const scope: Scope = { kind: 'circle', id: 'work', name: 'Work' }
    expect(personPins(people, scope, NOW).map((p) => p.id)).toEqual(['p1'])
  })

  it('excludes a person scoped out by person scope', () => {
    const people = [
      person({ $id: 'p1', ...MILAN }),
      person({ $id: 'p2', ...VIENNA }),
    ]
    const scope: Scope = { kind: 'person', id: 'p1', name: 'P1' }
    expect(personPins(people, scope, NOW).map((p) => p.id)).toEqual(['p1'])
  })

  it('excludes an archived person even when directly targeted by person scope', () => {
    const people = [person({ $id: 'p1', archived: true, ...MILAN })]
    const scope: Scope = { kind: 'person', id: 'p1', name: 'P1' }
    expect(personPins(people, scope, NOW)).toEqual([])
  })

  it('excludes a person with lat: null', () => {
    const people = [person({ $id: 'p1', lat: null, lng: VIENNA.lng })]
    expect(personPins(people, EVERYONE, NOW)).toEqual([])
  })

  it('excludes a person with lng: null', () => {
    const people = [person({ $id: 'p1', lat: VIENNA.lat, lng: null })]
    expect(personPins(people, EVERYONE, NOW)).toEqual([])
  })

  it('passes hue through verbatim rather than recomputing it', () => {
    const people = [person({ $id: 'p1', hue: 217, ...MILAN })]
    expect(personPins(people, EVERYONE, NOW)[0].hue).toBe(217)
  })

  it('marks overdue true when lastContactAt exceeds the cadence interval', () => {
    const people = [person({
      $id: 'p1', ...MILAN, lastContactAt: '2020-01-01T00:00:00.000Z',
      cadence: { every: 1, unit: 'weeks' },
    })]
    expect(personPins(people, EVERYONE, NOW)[0].overdue).toBe(true)
  })

  it('marks overdue false when lastContactAt is within the cadence interval', () => {
    const people = [person({
      $id: 'p1', ...MILAN, lastContactAt: NOW.toISOString(),
      cadence: { every: 1, unit: 'weeks' },
    })]
    expect(personPins(people, EVERYONE, NOW)[0].overdue).toBe(false)
  })

  it('preserves input order', () => {
    const people = [
      person({ $id: 'p3', ...LONDON }),
      person({ $id: 'p1', ...MILAN }),
      person({ $id: 'p2', ...VIENNA }),
    ]
    expect(personPins(people, EVERYONE, NOW).map((p) => p.id)).toEqual(['p3', 'p1', 'p2'])
  })

  it('builds the full pin shape — lat/lng in the correct fields, not transposed', () => {
    const people = [person({
      $id: 'p1', name: 'Lena Marchetti', city: 'Milan', addr: 'Viale Corsica 12', hue: 42,
      ...MILAN, lastContactAt: NOW.toISOString(), cadence: { every: 1, unit: 'weeks' },
    })]
    expect(personPins(people, EVERYONE, NOW)[0]).toEqual({
      id: 'p1', name: 'Lena Marchetti', initials: 'LM', hue: 42,
      lat: MILAN.lat, lng: MILAN.lng,
      // No `addr` (review N7): D-M8-2 specifies PersonPin as {id, name, initials, hue, lat, lng,
      // overdue, city, lastContact}. `addr` was carried beyond the spec and read by nothing — the
      // popup uses `city`, the list reads PersonDoc.addr directly. `toEqual` here is exact, so a
      // re-added field fails this test rather than passing unnoticed.
      overdue: false, city: 'Milan', lastContact: 'today',
    })
  })
})

describe('missingAddress', () => {
  it('returns in-scope non-archived people with null coordinates', () => {
    const people = [
      person({ $id: 'p1', lat: null, lng: null }),
      person({ $id: 'p2', ...MILAN }),
    ]
    expect(missingAddress(people, EVERYONE).map((p) => p.$id)).toEqual(['p1'])
  })

  it('excludes an archived person even with null coordinates', () => {
    const people = [person({ $id: 'p1', archived: true, lat: null, lng: null })]
    expect(missingAddress(people, EVERYONE)).toEqual([])
  })

  it('excludes an archived person even when directly targeted by person scope', () => {
    const people = [person({ $id: 'p1', archived: true, lat: null, lng: null })]
    const scope: Scope = { kind: 'person', id: 'p1', name: 'P1' }
    expect(missingAddress(people, scope)).toEqual([])
  })

  it('includes a person with only lat missing (lat: null, lng present)', () => {
    const people = [person({ $id: 'p1', lat: null, lng: VIENNA.lng })]
    expect(missingAddress(people, EVERYONE).map((p) => p.$id)).toEqual(['p1'])
  })

  it('includes a person with only lng missing (lat present, lng: null)', () => {
    const people = [person({ $id: 'p1', lat: VIENNA.lat, lng: null })]
    expect(missingAddress(people, EVERYONE).map((p) => p.$id)).toEqual(['p1'])
  })

  it('personPins and missingAddress partition the in-scope non-archived set with no overlap, including partial-null people', () => {
    const people = [
      person({ $id: 'placed', circleId: 'work', ...MILAN }),
      person({ $id: 'unplaced', circleId: 'work', lat: null, lng: null }),
      person({ $id: 'partialLat', circleId: 'work', lat: null, lng: VIENNA.lng }),
      person({ $id: 'partialLng', circleId: 'work', lat: VIENNA.lat, lng: null }),
      person({ $id: 'archived', circleId: 'work', archived: true, lat: null, lng: null }),
      person({ $id: 'outOfScope', circleId: 'family', ...VIENNA }),
    ]
    const scope: Scope = { kind: 'circle', id: 'work', name: 'Work' }
    const pins = personPins(people, scope, NOW)
    const missing = missingAddress(people, scope)
    const inScopeActive = people.filter((p) => p.circleId === 'work' && !p.archived)
    expect(pins.length + missing.length).toBe(inScopeActive.length)
    const pinIds = new Set(pins.map((p) => p.id))
    const missingIds = new Set(missing.map((p) => p.$id))
    for (const id of pinIds) expect(missingIds.has(id)).toBe(false)
    expect([...pinIds].sort()).toEqual(['placed'])
    expect([...missingIds].sort()).toEqual(['partialLat', 'partialLng', 'unplaced'])
  })
})

describe('missingAddressNote', () => {
  it('returns null for an empty list', () => {
    expect(missingAddressNote([])).toBeNull()
  })

  it('returns the exact singular copy, including the name, for exactly one person', () => {
    const missing = [person({ $id: 'p1', name: 'Sam Whitaker' })]
    expect(missingAddressNote(missing)).toBe(
      '1 person without an address isn’t shown (Sam Whitaker) — add an address to place them.',
    )
  })

  it('returns the exact plural copy for three or more people', () => {
    const missing = [
      person({ $id: 'p1', name: 'A' }),
      person({ $id: 'p2', name: 'B' }),
      person({ $id: 'p3', name: 'C' }),
    ]
    const note = missingAddressNote(missing)
    expect(note).toBe('3 people without an address aren’t shown — add addresses to place them.')
    expect(note).toContain('aren’t')
  })
})

describe('placePins', () => {
  it('emits a pin for a location input with coordinates, carrying place/label/owner', () => {
    const people = [person({ $id: 'p1', name: 'Lena Marchetti' })]
    const sections = [section({
      personId: 'p1',
      inputs: [locationInput('Favourite café', { place: 'Bar Luce, Milan', ...MILAN })],
    })]
    expect(placePins(sections, people, EVERYONE, SHOWING)).toEqual([{
      place: 'Bar Luce, Milan', label: 'Favourite café', ownerId: 'p1', ownerName: 'Lena Marchetti',
      lat: MILAN.lat, lng: MILAN.lng,
    }])
  })

  it('skips a location input with null lat', () => {
    const people = [person({ $id: 'p1' })]
    const sections = [section({
      personId: 'p1',
      inputs: [locationInput('Café', { place: 'Somewhere', lat: null, lng: MILAN.lng })],
    })]
    expect(placePins(sections, people, EVERYONE, SHOWING)).toEqual([])
  })

  it('skips a location input with null lng', () => {
    const people = [person({ $id: 'p1' })]
    const sections = [section({
      personId: 'p1',
      inputs: [locationInput('Café', { place: 'Somewhere', lat: MILAN.lat, lng: null })],
    })]
    expect(placePins(sections, people, EVERYONE, SHOWING)).toEqual([])
  })

  it('ignores a non-location input', () => {
    const people = [person({ $id: 'p1' })]
    const sections = [section({
      personId: 'p1',
      inputs: [{ type: 'text', label: 'Bio', value: 'hello' }],
    })]
    expect(placePins(sections, people, EVERYONE, SHOWING)).toEqual([])
  })

  it('ignores a section belonging to an out-of-scope person', () => {
    const people = [
      person({ $id: 'p1', circleId: 'work' }),
      person({ $id: 'p2', circleId: 'family' }),
    ]
    const sections = [section({
      personId: 'p2',
      inputs: [locationInput('Café', { place: 'Somewhere', ...MILAN })],
    })]
    const scope: Scope = { kind: 'circle', id: 'work', name: 'Work' }
    expect(placePins(sections, people, scope, SHOWING)).toEqual([])
  })

  it('ignores a section whose personId matches no known person', () => {
    const people = [person({ $id: 'p1' })]
    const sections = [section({
      personId: 'ghost',
      inputs: [locationInput('Café', { place: 'Somewhere', ...MILAN })],
    })]
    const scope: Scope = { kind: 'person', id: 'ghost', name: 'Ghost' }
    expect(placePins(sections, people, scope, SHOWING)).toEqual([])
  })

  it('ignores a section belonging to an archived person even when directly targeted by person scope', () => {
    const people = [person({ $id: 'p1', archived: true })]
    const sections = [section({
      personId: 'p1',
      inputs: [locationInput('Café', { place: 'Somewhere', ...MILAN })],
    })]
    const scope: Scope = { kind: 'person', id: 'p1', name: 'P1' }
    expect(placePins(sections, people, scope, SHOWING)).toEqual([])
  })

  // M17.1: the leak. A sensitive section's location input is still a location — the pin carries
  // its place string and its exact coordinates, which is the most identifying thing this app
  // stores about anyone.
  it('omits a sensitive section\'s location while hideSensitive is on', () => {
    const people = [person({ $id: 'p1', name: 'Priya Raman' })]
    const sections = [section({
      personId: 'p1', sensitive: true,
      inputs: [locationInput('Clinic', { place: 'Clinic place', ...VIENNA })],
    })]
    expect(placePins(sections, people, EVERYONE, HIDING)).toEqual([])
  })

  it('emits a sensitive section\'s location while hideSensitive is off', () => {
    const people = [person({ $id: 'p1', name: 'Priya Raman' })]
    const sections = [section({
      personId: 'p1', sensitive: true,
      inputs: [locationInput('Clinic', { place: 'Clinic place', ...VIENNA })],
    })]
    expect(placePins(sections, people, EVERYONE, SHOWING).map((p) => p.place)).toEqual(['Clinic place'])
  })

  it('never hides a NON-sensitive location, whatever hideSensitive says', () => {
    const people = [person({ $id: 'p1', name: 'Lena Marchetti' })]
    const sections = [section({
      personId: 'p1',
      inputs: [locationInput('Favourite cafe', { place: 'Bar Luce', ...MILAN })],
    })]
    expect(placePins(sections, people, EVERYONE, HIDING).map((p) => p.place)).toEqual(['Bar Luce'])
  })

  // D-M13-6's rule, applied here: settings not loaded yet means hide. The alternative fails OPEN
  // on the one surface that renders coordinates, during the exact window before settings arrive.
  it('treats null settings as hideSensitive: true', () => {
    const people = [person({ $id: 'p1', name: 'Priya Raman' })]
    const sections = [section({
      personId: 'p1', sensitive: true,
      inputs: [locationInput('Clinic', { place: 'Clinic place', ...VIENNA })],
    })]
    expect(placePins(sections, people, EVERYONE, null)).toEqual([])
  })

  it('still emits a non-sensitive location when settings are null', () => {
    const people = [person({ $id: 'p1', name: 'Lena Marchetti' })]
    const sections = [section({
      personId: 'p1',
      inputs: [locationInput('Favourite cafe', { place: 'Bar Luce', ...MILAN })],
    })]
    expect(placePins(sections, people, EVERYONE, null).map((p) => p.place)).toEqual(['Bar Luce'])
  })

  // LocationValue types lat/lng as `number | null`, but this value arrives through JSON.parse of
  // the stored payload (sectionsRepo is the JSON boundary), so a payload written without the keys
  // yields `undefined` — which walks straight past a strict-null guard and emits a pin whose
  // `lat` is `undefined` while its type says `number`.
  it('skips a location whose coordinates are undefined rather than null', () => {
    const people = [person({ $id: 'p1', name: 'Lena Marchetti' })]
    const fromJson = JSON.parse('{"type":"location","label":"Home","value":{"place":"Somewhere"}}') as SectionInput
    const sections = [section({ personId: 'p1', inputs: [fromJson] })]
    expect(placePins(sections, people, EVERYONE, SHOWING)).toEqual([])
  })

  it('emits all inputs of one section, in order', () => {
    const people = [person({ $id: 'p1', name: 'Lena Marchetti' })]
    const sections = [section({
      personId: 'p1',
      inputs: [
        locationInput('Home', { place: 'Home place', ...MILAN }),
        locationInput('Favourite café', { place: 'Café place', ...VIENNA }),
      ],
    })]
    expect(placePins(sections, people, EVERYONE, SHOWING).map((p) => p.place)).toEqual(['Home place', 'Café place'])
  })
})

describe('fitBounds', () => {
  it('returns the continental overview descriptor for an empty list', () => {
    expect(fitBounds([])).toEqual({ kind: 'center', center: [10, 49], zoom: 4 })
  })

  it('returns a city-level center at zoom 11 for a single pin, center in [lng, lat] order', () => {
    expect(fitBounds([MILAN])).toEqual({ kind: 'center', center: [MILAN.lng, MILAN.lat], zoom: 11 })
  })

  it('returns a bounds box for several pins, correctly handling a negative longitude', () => {
    const result = fitBounds([MILAN, VIENNA, LONDON])
    expect(result).toEqual({
      kind: 'bounds',
      sw: [LONDON.lng, MILAN.lat], // London's negative lng is the min; Milan has the min lat
      ne: [VIENNA.lng, LONDON.lat], // Vienna has the max lng; London has the max lat
    })
  })

  it('produces a valid box for two pins that differ on only one axis', () => {
    const a = { lat: 45, lng: 10 }
    const b = { lat: 45, lng: 20 }
    expect(fitBounds([a, b])).toEqual({ kind: 'bounds', sw: [10, 45], ne: [20, 45] })
  })
})
