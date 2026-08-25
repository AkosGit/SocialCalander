// M8 T2 (D-M8-5/6, §9 Map View): the pure half of the address→coordinates path. Building the
// Nominatim request URL and parsing its response are both synchronous, side-effect-free — no
// fetch, no I/O, no React — so T3's server action can stay a thin wrapper around a `fetch` and a
// `User-Agent` header. src/domain/** is coverage-gated at 100%.
//
// THE TRAP: Nominatim returns `lon` (this codebase's fields are `lat`/`lng` everywhere else — see
// PersonDoc, LocationValue, src/domain/map.ts's GeoPoint-shaped fields) and returns both
// coordinates as strings. `Number('')` is `0`, not `NaN`, and `0` is a legitimate latitude (the
// equator) — so validity must be an explicit finite-number check, never a truthiness check and
// never a bare `Number(x)` without validating the input first.

/** A successfully geocoded point. `[lng, lat]` order is NOT used here — these are named fields. */
export type GeoPoint = { lat: number; lng: number }

/** Builds the Nominatim search URL for a free-text address query. */
export function geocodeUrl(query: string): string {
  return `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`
}

/**
 * Parses a Nominatim `jsonv2` search response (untrusted third-party JSON) into the first
 * result's coordinates, or `null` if the payload is not a usable single-result shape.
 */
export function parseGeocodeResult(payload: unknown): GeoPoint | null {
  if (!Array.isArray(payload) || payload.length === 0) return null

  const first = payload[0]
  if (typeof first !== 'object' || first === null) return null

  const { lat: rawLat, lon: rawLon } = first as Record<string, unknown>
  if (typeof rawLat !== 'string' || typeof rawLon !== 'string') return null

  // Strict decimal format, checked before Number() ever runs. `Number()` coerces whitespace-only
  // strings and non-decimal numeric literals (hex/octal/binary) to a finite value the same way it
  // coerces '' to 0 — so a truthiness/emptiness check alone is not enough; only a shape check that
  // runs first closes all of those holes at once.
  const NUM_RE = /^-?\d+(\.\d+)?$/
  if (!NUM_RE.test(rawLat) || !NUM_RE.test(rawLon)) return null

  const lat = Number(rawLat)
  const lng = Number(rawLon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  // Review N12: '999' passes the decimal regex and the finiteness check, and MapLibre would then
  // place the pin at a clamped/wrapped position rather than reject it. Nominatim will not return
  // such a value, but this is untrusted third-party JSON and the range is the actual contract.
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null

  return { lat, lng }
}
