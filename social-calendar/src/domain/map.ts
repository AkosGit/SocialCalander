import type { PersonDoc, SectionDoc, SettingsDoc } from '../data/schema'
import { SensitiveContentGateway } from '../data/sensitivity'
import { scopeIds, type Scope } from './scope'
import { initials } from './people'
import { isOverdue, formatLastContact } from './cadence'

// M8 T1 (D-M8-2/3/7/8, §9 Map View): the pure core of the Map view. Every export here is a
// synchronous, side-effect-free function over plain data — no map, no React, no I/O — so the
// MapLibre adapter (T4), the list (T5) and the view (T6) can all be built and tested against this
// module without a map library or a DOM. src/domain/** is coverage-gated at 100%.
//
// THE INVARIANT: coordinates are [lng, lat] everywhere in this file (MapLibre's order, the
// inverse of Leaflet's). Every FitDescriptor and PlacePin/PersonPin field pair below carries that
// order explicitly through its type or its tuple position — see fitBounds.

export type PersonPin = {
  id: string
  name: string
  initials: string
  hue: number
  lat: number
  lng: number // non-null by construction — that is the point of the type
  overdue: boolean
  city: string
  lastContact: string
}

export type PlacePin = {
  place: string
  label: string
  ownerId: string
  ownerName: string
  lat: number
  lng: number
}

export type FitDescriptor =
  | { kind: 'bounds'; sw: [number, number]; ne: [number, number] } // [lng, lat] each
  | { kind: 'center'; center: [number, number]; zoom: number } // [lng, lat]

// Shared by personPins and missingAddress (D-M8-3's exact-complement pair): in-scope AND
// non-archived. scopeIds already excludes archived people for 'everyone'/'circle' scope, but
// returns [scope.id] unfiltered for 'person' scope — so the archived check here is NOT redundant,
// it is the only place a directly-targeted archived person gets excluded.
//
// EXPORTED (whole-branch review N4) so MapView's List-mode row set can call this ONE predicate
// instead of hand-copying `ids.has(p.$id) && !p.archived`. The duplicate compiled and passed all
// tests with its `!p.archived` half deleted; there is now exactly one definition and MapView's
// list is the same set personPins/missingAddress partition.
export function inScopeActive(people: PersonDoc[], scope: Scope): PersonDoc[] {
  const ids = new Set(scopeIds(scope, people))
  return people.filter((p) => ids.has(p.$id) && !p.archived)
}

export function personPins(people: PersonDoc[], scope: Scope, now: Date): PersonPin[] {
  return inScopeActive(people, scope)
    .filter((p) => p.lat !== null && p.lng !== null)
    .map((p) => ({
      id: p.$id,
      name: p.name,
      initials: initials(p.name),
      hue: p.hue, // verbatim — the demo palette is hand-curated; never recompute via avatarHue
      lat: p.lat as number,
      lng: p.lng as number,
      overdue: isOverdue(p.lastContactAt, p.cadence, now),
      city: p.city,
      lastContact: formatLastContact(p.lastContactAt, now),
    }))
}

// D-M8-3: the exact complement of personPins over the same in-scope/non-archived set — keyed on
// coordinates, not on the addr string, because a stored address can predate its own geocode.
export function missingAddress(people: PersonDoc[], scope: Scope): PersonDoc[] {
  return inScopeActive(people, scope).filter((p) => p.lat === null || p.lng === null)
}

// The prototype's copy, verbatim, including its U+2019 apostrophes and U+2014 em dashes.
export function missingAddressNote(missing: PersonDoc[]): string | null {
  if (missing.length === 0) return null
  if (missing.length === 1) {
    return `1 person without an address isn’t shown (${missing[0].name}) — add an address to place them.`
  }
  return `${missing.length} people without an address aren’t shown — add addresses to place them.`
}

/**
 * D-M13-6's rule, applied to the map: settings that have not loaded yet mean HIDE. Local rather
 * than shared with `search.ts`'s own copy — the two surfaces are free to diverge, and the shape
 * is three lines.
 */
function effectiveSettings(settings: SettingsDoc | null): { hideSensitive: boolean } {
  return { hideSensitive: settings === null ? true : settings.hideSensitive }
}

// D-M8-8: every in-scope, non-archived person's sections, every 'location' input with both
// coordinates present. A location input with a place string but absent coordinates is silently
// skipped, same as a person without coordinates. A section whose personId matches no person in
// `people` is skipped (never emit a pin with an empty owner name) — this is reachable because
// scopeIds returns a person-scope id unconditionally, even one absent from `people`.
//
// M17.1: sensitivity is enforced here through SensitiveContentGateway, never by writing
// `section.sensitive && …` in this file — the same discipline D-M13-1 imposes on search.ts. A
// sensitive section's location is the sharpest thing this app could leak: a place name plus exact
// coordinates. Before this, placePins had no sensitivity check of any kind.
export function placePins(
  sections: SectionDoc[], people: PersonDoc[], scope: Scope, settings: SettingsDoc | null,
): PlacePin[] {
  const ids = new Set(scopeIds(scope, people))
  const byId = new Map(people.map((p) => [p.$id, p]))
  const pins: PlacePin[] = []
  for (const section of sections) {
    if (!ids.has(section.personId)) continue
    const owner = byId.get(section.personId)
    if (!owner || owner.archived) continue
    for (const input of section.inputs) {
      if (input.type !== 'location') continue
      // The ONLY sensitivity check in this file. `readableContentFor` returns the value or null.
      const readable = SensitiveContentGateway.readableContentFor(
        'map', section, input.value, effectiveSettings(settings),
      )
      if (readable === null) continue
      const { place, lat, lng } = readable
      // `== null`, not `=== null`: LocationValue types these `number | null`, but the value
      // arrives through JSON.parse of the stored payload (sectionsRepo is the JSON boundary), so
      // a payload written without the keys yields `undefined` — which walks past a strict-null
      // guard and emits a pin whose `lat` is `undefined` while its type says `number`.
      if (lat == null || lng == null) continue
      pins.push({ place, label: input.label, ownerId: owner.$id, ownerName: owner.name, lat, lng })
    }
  }
  return pins
}

// D-M8-7: a descriptor, not a map call, so the auto-fit rule stays unit-testable. Coordinate
// order is [lng, lat] throughout, matching MapLibre and inverting the Leaflet prototype's.
export function fitBounds(pins: { lat: number; lng: number }[]): FitDescriptor {
  if (pins.length === 0) return { kind: 'center', center: [10, 49], zoom: 4 }
  if (pins.length === 1) return { kind: 'center', center: [pins[0].lng, pins[0].lat], zoom: 11 }
  const lats = pins.map((p) => p.lat)
  const lngs = pins.map((p) => p.lng)
  return {
    kind: 'bounds',
    sw: [Math.min(...lngs), Math.min(...lats)],
    ne: [Math.max(...lngs), Math.max(...lats)],
  }
}
