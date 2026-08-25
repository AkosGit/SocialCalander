import { describe, expect, it } from 'vitest'
import { geocodeUrl, parseGeocodeResult } from './geocode'

describe('geocodeUrl', () => {
  it('encodes a space-containing address', () => {
    const url = geocodeUrl('Columbia Rd 7, London')
    expect(url).toBe(
      'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=Columbia%20Rd%207%2C%20London'
    )
  })

  it('percent-encodes a non-ASCII address instead of passing it through raw', () => {
    const url = geocodeUrl('Praterstraße 40, Vienna')
    expect(url).not.toContain('ß')
    expect(url).toContain(encodeURIComponent('Praterstraße 40, Vienna'))
  })

  it('encodes a query containing & so it cannot inject a second parameter', () => {
    const url = geocodeUrl('Smith & Sons, Prague')
    const afterQ = url.split('q=')[1]
    expect(afterQ).not.toContain('&Sons')
    expect(afterQ).toBe(encodeURIComponent('Smith & Sons, Prague'))
  })

  it('carries format=jsonv2 and limit=1', () => {
    const url = geocodeUrl('Vinohradská 92, Prague')
    expect(url).toContain('format=jsonv2')
    expect(url).toContain('limit=1')
  })

  it('targets nominatim.openstreetmap.org over https', () => {
    const url = geocodeUrl('Viale Corsica 12, Milan')
    expect(url.startsWith('https://nominatim.openstreetmap.org/search?')).toBe(true)
  })
})

describe('parseGeocodeResult', () => {
  it('returns { lat, lng } as numbers from a realistic single-result payload', () => {
    const payload = [
      {
        place_id: 12345,
        lat: '45.4642',
        lon: '9.1900',
        display_name: '12, Viale Corsica, Milano, Italia',
        type: 'house',
      },
    ]

    const result = parseGeocodeResult(payload)

    expect(result).toEqual({ lat: 45.4642, lng: 9.19 })
    expect(typeof result?.lat).toBe('number')
    expect(typeof result?.lng).toBe('number')
  })

  it('renames lon to lng explicitly', () => {
    const payload = [{ lat: '10.0', lon: '20.0' }]
    const result = parseGeocodeResult(payload)
    expect(result?.lng).toBe(20.0)
  })

  it('returns a real point for negative longitude (London), lat/lng not swapped', () => {
    const payload = [{ lat: '51.5074', lon: '-0.070' }]
    const result = parseGeocodeResult(payload)
    expect(result).toEqual({ lat: 51.5074, lng: -0.07 })
  })

  it('returns null for an empty array', () => {
    expect(parseGeocodeResult([])).toBeNull()
  })

  it('returns null for a non-array object payload', () => {
    expect(parseGeocodeResult({})).toBeNull()
  })

  it('returns null for a null payload', () => {
    expect(parseGeocodeResult(null)).toBeNull()
  })

  it('returns null for a string payload', () => {
    expect(parseGeocodeResult('error')).toBeNull()
  })

  it('returns null for an undefined payload', () => {
    expect(parseGeocodeResult(undefined)).toBeNull()
  })

  it('returns null for a number payload', () => {
    expect(parseGeocodeResult(42)).toBeNull()
  })

  it('returns null when the first element is not an object', () => {
    expect(parseGeocodeResult(['not an object'])).toBeNull()
  })

  it('returns null when the first element is null', () => {
    expect(parseGeocodeResult([null])).toBeNull()
  })

  it('returns null when lat is missing', () => {
    expect(parseGeocodeResult([{ lon: '9.19' }])).toBeNull()
  })

  it('returns null when lon is missing', () => {
    expect(parseGeocodeResult([{ lat: '45.4642' }])).toBeNull()
  })

  it('returns null when lat does not parse as a number', () => {
    expect(parseGeocodeResult([{ lat: 'abc', lon: '9.19' }])).toBeNull()
  })

  it('returns null when lat is a single-element array (Number([x]) coerces to a finite number)', () => {
    // Number(['45.4642']) === 45.4642 via JS array-to-primitive coercion — a non-string lat must
    // be rejected on type alone, not allowed through to Number() where this coercion hides.
    expect(parseGeocodeResult([{ lat: ['45.4642'], lon: '9.19' }])).toBeNull()
  })

  it('returns null when lon is a single-element array', () => {
    expect(parseGeocodeResult([{ lat: '45.4642', lon: ['9.19'] }])).toBeNull()
  })

  it('returns null when lat is a boolean (Number(true) === 1, a finite number)', () => {
    expect(parseGeocodeResult([{ lat: true, lon: '9.19' }])).toBeNull()
  })

  it('returns null when lon is a boolean', () => {
    expect(parseGeocodeResult([{ lat: '45.4642', lon: false }])).toBeNull()
  })

  it('returns null when lat is an empty string (Number("") is 0, not NaN)', () => {
    expect(parseGeocodeResult([{ lat: '', lon: '9.19' }])).toBeNull()
  })

  it('returns null when lon is an empty string', () => {
    expect(parseGeocodeResult([{ lat: '45.4642', lon: '' }])).toBeNull()
  })

  it('returns null when lat is a whitespace-only string (Number("  ") is 0, not NaN)', () => {
    expect(parseGeocodeResult([{ lat: '   ', lon: '9.19' }])).toBeNull()
  })

  it('returns null when lon is a whitespace-only string', () => {
    expect(parseGeocodeResult([{ lat: '45.4642', lon: '   ' }])).toBeNull()
  })

  it('returns null when lat is a tab/newline-only string', () => {
    expect(parseGeocodeResult([{ lat: '\t\n', lon: '9.19' }])).toBeNull()
  })

  it('returns null when lat is a hex numeric literal (Number("0x1A") === 26)', () => {
    expect(parseGeocodeResult([{ lat: '0x1A', lon: '9.19' }])).toBeNull()
  })

  it('returns null when lat is an octal numeric literal (Number("0o17") === 15)', () => {
    expect(parseGeocodeResult([{ lat: '0o17', lon: '9.19' }])).toBeNull()
  })

  it('returns null when lat is a binary numeric literal (Number("0b11") === 3)', () => {
    expect(parseGeocodeResult([{ lat: '0b11', lon: '9.19' }])).toBeNull()
  })

  it('returns null when lat is a decimal digit string so long it overflows to Infinity', () => {
    // Matches the strict decimal regex (it's all digits), but Number() of a ~400-digit literal
    // exceeds Number.MAX_VALUE and overflows to Infinity — the Number.isFinite guard, not the
    // format regex, is what has to catch this one.
    expect(parseGeocodeResult([{ lat: '9'.repeat(400), lon: '9.19' }])).toBeNull()
  })

  it('returns null when lon is a decimal digit string so long it overflows to Infinity', () => {
    expect(parseGeocodeResult([{ lat: '45.4642', lon: '9'.repeat(400) }])).toBeNull()
  })

  it('returns null when lat is the string "Infinity"', () => {
    expect(parseGeocodeResult([{ lat: 'Infinity', lon: '9.19' }])).toBeNull()
  })

  it('returns null when lon is the string "Infinity"', () => {
    expect(parseGeocodeResult([{ lat: '45.4642', lon: 'Infinity' }])).toBeNull()
  })

  it('returns null when lat is the string "-Infinity"', () => {
    expect(parseGeocodeResult([{ lat: '-Infinity', lon: '9.19' }])).toBeNull()
  })

  // Review N12: these all pass the decimal regex AND Number.isFinite; only the range guard
  // rejects them. MapLibre would otherwise place the pin at a clamped/wrapped position.
  it('returns null for an out-of-range latitude above 90', () => {
    expect(parseGeocodeResult([{ lat: '999', lon: '9.19' }])).toBeNull()
    expect(parseGeocodeResult([{ lat: '90.0001', lon: '9.19' }])).toBeNull()
  })

  it('returns null for an out-of-range latitude below -90', () => {
    expect(parseGeocodeResult([{ lat: '-90.0001', lon: '9.19' }])).toBeNull()
  })

  it('returns null for an out-of-range longitude beyond ±180', () => {
    expect(parseGeocodeResult([{ lat: '45.4642', lon: '999' }])).toBeNull()
    expect(parseGeocodeResult([{ lat: '45.4642', lon: '-180.0001' }])).toBeNull()
  })

  it('accepts the exact range boundaries — the guard rejects OUT of range, not AT it', () => {
    expect(parseGeocodeResult([{ lat: '90', lon: '180' }])).toEqual({ lat: 90, lng: 180 })
    expect(parseGeocodeResult([{ lat: '-90', lon: '-180' }])).toEqual({ lat: -90, lng: -180 })
  })

  it('accepts a legitimate lat: "0" / lon: "0" as a real point, not null', () => {
    expect(parseGeocodeResult([{ lat: '0', lon: '0' }])).toEqual({ lat: 0, lng: 0 })
  })

  it('ignores extra unknown fields', () => {
    const payload = [
      { lat: '45.4642', lon: '9.1900', extra: 'field', nested: { a: 1 }, arr: [1, 2, 3] },
    ]
    expect(parseGeocodeResult(payload)).toEqual({ lat: 45.4642, lng: 9.19 })
  })

  it('returns the first element of a multi-result array', () => {
    const payload = [
      { lat: '1.0', lon: '2.0' },
      { lat: '99.0', lon: '99.0' },
    ]
    expect(parseGeocodeResult(payload)).toEqual({ lat: 1.0, lng: 2.0 })
  })
})
