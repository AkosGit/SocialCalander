'use client'

import { useEffect, useRef, useState } from 'react'
import type { Map as MapLibreMap, Marker as MapLibreMarker, Popup as MapLibrePopup } from 'maplibre-gl'
import { MAP_STYLE_URL, MAP_ATTRIBUTION } from '@/src/map/mapStyle'
import { tokens } from '@/src/design/tokens'
import type { PersonPin, PlacePin, FitDescriptor } from '@/src/domain/map'

// M8 T4 (D-M8-2): this is the only file in the codebase that may import `maplibre-gl`, because
// MapLibre needs WebGL, which jsdom (this repo's test environment) does not have. A top-level
// `import` would pull the whole library into the module graph at test-collection time and break
// the testability of every component that transitively renders this one — including T5/T6/T7,
// which have not been written yet. So the *runtime* import happens lazily, inside the mount
// effect below. The `import type` above is erased entirely at compile time (never a runtime
// module load) and exists only so TypeScript can type the refs.
//
// maplibre-gl@6 is pure ESM with no default export — only named bindings (`Map`, `Marker`,
// `Popup`, ...) — so the lazy import destructures those directly rather than reading `.default`
// (D-M8-2 originally said `.default`; corrected 2026-07-27 after the installed package proved it
// wrong both at compile time (`tsc` TS2339) and at runtime).
//
// Every rule that decides *who* is a pin, who is overdue, who is focused, or where the camera
// goes was already decided in src/domain/map.ts (T1) and arrives here as plain data — this file
// only turns that data into MapLibre calls.
//
// THREE EFFECTS, NOT ONE (whole-branch review I1). This used to be a single effect over
// `[personPins, placePins, fit, focusedPersonId, onSelectPerson, onOpenProfile]` that created the
// map, rebuilt every marker AND re-issued the camera move on every run. Because MapView recomputed
// all of those on every render, the effect fired once per keystroke in the address editor: 8
// marker DOM subtrees destroyed and rebuilt, open popups killed, and an *animated* `fitBounds`
// restarted — so a user zoom never survived a state change. MapView now memoises its side; this
// file splits the work so the two concerns can no longer trigger each other:
//   1. create   — mount-only; the lazy import and `new Map(...)`, exactly once.
//   2. markers  — re-runs when the pins/focus/handlers change; never touches the camera.
//   3. camera   — re-runs only when the fit's VALUE changes (`fitKey`), so a marker change, or an
//                 identical fit arriving as a fresh object, never re-animates the viewport.

export type MapCanvasProps = {
  personPins: PersonPin[]
  placePins: PlacePin[]
  fit: FitDescriptor
  focusedPersonId: string | null
  onSelectPerson: (id: string) => void
  onOpenProfile: (id: string) => void
}

const PIN_BORDER = '2px solid rgba(38,41,50,.9)'
const PIN_SHADOW = '0 3px 9px rgba(0,0,0,.55)'
const FOCUS_SHADOW = '0 0 16px rgba(143,156,255,.6)'
const OVERDUE_OUTLINE_COLOR = 'rgba(232,167,107,.85)'
const PLACE_GRADIENT = 'linear-gradient(145deg,#7FD3CD,#5FB8B2)'

// Review N2: a real <button>, not a <div> — the prototype's dots are buttons, and a div with a
// click listener is unreachable by keyboard and nameless to a screen reader. `border`/`background`
// are set below anyway, so the only extra resets a button needs are `padding` and `font`.
function personPinElement(pin: PersonPin, focused: boolean): HTMLButtonElement {
  const el = document.createElement('button')
  el.type = 'button'
  const size = focused ? 46 : 40
  el.textContent = pin.initials
  el.setAttribute('aria-label', `${pin.name} — open pin`)
  Object.assign(el.style, {
    padding: '0',
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: tokens.font.body,
    fontWeight: '600',
    color: '#E3E7F7',
    fontSize: '13px',
    letterSpacing: '.02em',
    cursor: 'pointer',
    background: tokens.avatarGradient(pin.hue),
    border: PIN_BORDER,
    boxShadow: PIN_SHADOW,
  })
  // D-M8-9: focus wins over overdue when both apply — checked first, and the `else` makes the
  // two branches mutually exclusive so a person can never carry both outlines at once.
  if (focused) {
    el.style.outlineWidth = '2px'
    el.style.outlineStyle = 'solid'
    el.style.outlineColor = tokens.accent.indigo
    el.style.outlineOffset = '2px'
    el.style.boxShadow = FOCUS_SHADOW
  } else if (pin.overdue) {
    el.style.outlineWidth = '2px'
    el.style.outlineStyle = 'solid'
    el.style.outlineColor = OVERDUE_OUTLINE_COLOR
    el.style.outlineOffset = '2px'
  }
  return el
}

function placePinElement(pin: PlacePin): HTMLButtonElement {
  const el = document.createElement('button')
  el.type = 'button'
  el.setAttribute('aria-label', `${pin.place} — open pin`)
  Object.assign(el.style, {
    padding: '0',
    width: '34px',
    height: '34px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '12px 12px 12px 3px',
    color: '#0F1518',
    background: PLACE_GRADIENT,
    border: PIN_BORDER,
    boxShadow: PIN_SHADOW,
    transform: 'rotate(-45deg)',
    cursor: 'pointer',
  })
  el.innerHTML =
    '<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" style="transform:rotate(45deg)"><path d="M10 18s6-5.3 6-10A6 6 0 0 0 4 8c0 4.7 6 10 6 10Z"></path><circle cx="10" cy="8" r="2"></circle></svg>'
  return el
}

function popupWrap(): HTMLDivElement {
  const wrap = document.createElement('div')
  Object.assign(wrap.style, {
    background: tokens.surface.base,
    color: tokens.text.body,
    borderRadius: '14px',
    boxShadow: '0 8px 24px rgba(0,0,0,.6)',
    padding: '14px 16px',
    fontFamily: tokens.font.body,
  })
  return wrap
}

function popupTitle(text: string): HTMLElement {
  const b = document.createElement('b')
  b.textContent = text
  Object.assign(b.style, { display: 'block', fontSize: '13.5px', color: tokens.text.h1, marginBottom: '2px' })
  return b
}

function popupMeta(text: string): HTMLElement {
  const span = document.createElement('span')
  span.textContent = text
  Object.assign(span.style, { display: 'block', fontSize: '12px', color: tokens.text.label, marginBottom: '8px' })
  return span
}

function personPopupContent(pin: PersonPin, onOpenProfile: (id: string) => void): HTMLDivElement {
  const wrap = popupWrap()
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Open profile'
  Object.assign(button.style, {
    border: 'none',
    cursor: 'pointer',
    padding: '7px 13px',
    borderRadius: '9px',
    fontFamily: tokens.font.body,
    fontSize: '11.5px',
    fontWeight: '600',
    color: tokens.text.onGradient,
    background: tokens.accent.ctaGradient,
  })
  button.addEventListener('click', () => onOpenProfile(pin.id))
  wrap.append(popupTitle(pin.name), popupMeta(`${pin.city} · last contact ${pin.lastContact}`), button)
  return wrap
}

function placePopupContent(pin: PlacePin): HTMLDivElement {
  const wrap = popupWrap()
  wrap.append(popupTitle(pin.place), popupMeta(`${pin.label} · ${pin.ownerName}`))
  return wrap
}

export function MapCanvas({
  personPins,
  placePins,
  fit,
  focusedPersonId,
  onSelectPerson,
  onOpenProfile,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const ctorsRef = useRef<{ Marker: typeof MapLibreMarker; Popup: typeof MapLibrePopup } | null>(null)
  // `ready` is what lets effects 2 and 3 below stay synchronous: they run when it flips, which is
  // the moment the asynchronously-created map and constructors exist.
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)

  // 1. CREATE — mount only.
  useEffect(() => {
    let cancelled = false

    async function create() {
      // The CSS is loaded in the same lazy block as the JS, for the same reason: it must never
      // enter the module graph at test-collection time. It has no exports (a pure side-effect
      // import), so it can be fetched in parallel with the JS module rather than after it.
      const [{ Map, Marker, Popup, NavigationControl }] = await Promise.all([
        import('maplibre-gl'),
        import('maplibre-gl/dist/maplibre-gl.css'),
      ])
      if (cancelled) return
      const map = new Map({
        container: containerRef.current as HTMLElement,
        style: MAP_STYLE_URL,
        attributionControl: { customAttribution: MAP_ATTRIBUTION },
      })
      // WORKFLOWS §9.1 names zoom controls and the prototype sets `zoomControl: true`; MapLibre
      // adds an AttributionControl by default but NO NavigationControl (review I3). No compass —
      // the map never rotates here, so a bearing reset would be a control for a state that cannot
      // occur.
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
      mapRef.current = map
      ctorsRef.current = { Marker, Popup }
      setReady(true)
    }

    // Review N3: a chunk-load failure after a redeploy, or `new Map` throwing because WebGL is
    // unavailable, used to be an unhandled rejection and a silently blank 560px box.
    void create().catch(() => {
      if (!cancelled) setFailed(true)
    })

    return () => {
      cancelled = true
    }
  }, [])

  // 2. MARKERS — never touches the camera.
  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    const ctors = ctorsRef.current
    if (!map || !ctors) return
    const { Marker, Popup } = ctors
    const markers: MapLibreMarker[] = []

    for (const pin of personPins) {
      const focused = pin.id === focusedPersonId
      const element = personPinElement(pin, focused)
      element.addEventListener('click', () => onSelectPerson(pin.id))
      const popup = new Popup().setLngLat([pin.lng, pin.lat]).setDOMContent(personPopupContent(pin, onOpenProfile))
      const marker = new Marker({ element, anchor: 'center' })
        .setLngLat([pin.lng, pin.lat])
        .setPopup(popup)
        .addTo(map)
      markers.push(marker)
      if (focused) popup.addTo(map)
    }

    for (const pin of placePins) {
      const element = placePinElement(pin)
      const popup = new Popup().setLngLat([pin.lng, pin.lat]).setDOMContent(placePopupContent(pin))
      const marker = new Marker({ element, anchor: 'bottom' })
        .setLngLat([pin.lng, pin.lat])
        .setPopup(popup)
        .addTo(map)
      markers.push(marker)
    }

    // Drop this generation's markers when the pins change, rather than accumulating them.
    return () => {
      for (const marker of markers) marker.remove()
    }
  }, [ready, personPins, placePins, focusedPersonId, onSelectPerson, onOpenProfile])

  // 3. CAMERA — by VALUE, not by reference. `fitBounds` is animated; re-issuing it because some
  // unrelated prop got a new identity is exactly what threw the user's viewport away (I1).
  const fitKey =
    fit.kind === 'bounds' ? `b:${fit.sw.join(',')}:${fit.ne.join(',')}` : `c:${fit.center.join(',')}:${fit.zoom}`
  const appliedFitRef = useRef<string | null>(null)
  useEffect(() => {
    if (!ready) return
    const map = mapRef.current
    if (!map) return
    // The dependency array cannot express "by value" for a tuple-carrying object, so the guard
    // does it: an identical fit arriving as a fresh object is a no-op, and a user zoom survives.
    if (appliedFitRef.current === fitKey) return
    appliedFitRef.current = fitKey
    if (fit.kind === 'bounds') {
      map.fitBounds([fit.sw, fit.ne], { padding: 70 })
    } else {
      map.jumpTo({ center: fit.center, zoom: fit.zoom })
    }
  }, [ready, fit, fitKey])

  // Separate from the effects above so the map is removed exactly once, on the component's final
  // unmount, regardless of how many times those re-run for prop changes.
  useEffect(() => {
    return () => {
      mapRef.current?.remove()
      mapRef.current = null
      ctorsRef.current = null
    }
  }, [])

  if (failed) {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 24px',
          textAlign: 'center',
          fontFamily: tokens.font.body,
          fontSize: 13,
          color: tokens.text.placeholder,
        }}
      >
        The map couldn’t load. Switch to List to see everyone.
      </div>
    )
  }

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
}
