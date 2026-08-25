import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { MAP_STYLE_URL, MAP_ATTRIBUTION } from './mapStyle'
import { tokens } from '@/src/design/tokens'
import type { PersonPin, PlacePin, FitDescriptor } from '@/src/domain/map'

// M8 T4 (D-M8-2): MapCanvas is the only file that imports `maplibre-gl`, and it does so lazily
// (inside the mount effect) so the real WebGL-backed library never loads at test-collection time.
// `maplibre-gl` is mocked here with recording stand-ins for Map/Marker/Popup so every assertion
// below is against what the adapter *asked MapLibre to do* (constructor args, chained-call args),
// never against the mock's own existence. The mock exports only the named bindings `Map`/`Marker`/
// `Popup` — no `default` — matching the real installed `maplibre-gl@6` (pure ESM, no default
// export; see D-M8-2's 2026-07-27 correction). If MapCanvas regressed to reading `.default`, every
// test below would fail because the mocked constructors would never be invoked.
const { mapInstances, markerInstances, popupInstances, ctorBehaviour } = vi.hoisted(() => ({
  mapInstances: [] as MockMap[],
  markerInstances: [] as MockMarker[],
  popupInstances: [] as MockPopup[],
  // Review N3: lets one test make `new Map(...)` throw the way MapLibre does when WebGL is
  // unavailable, without every other test paying for a per-test module mock.
  ctorBehaviour: { mapThrows: false },
}))

type MockControl = { kind: string; options: Record<string, unknown> }
type MockMap = {
  options: Record<string, unknown>
  controls: { control: MockControl; position?: string }[]
  fitBoundsCalls: { bounds: [number, number][]; opts: Record<string, unknown> }[]
  jumpToCalls: Record<string, unknown>[]
  fitBoundsArgs?: { bounds: [number, number][]; opts: Record<string, unknown> }
  jumpToArgs?: Record<string, unknown>
  removed: boolean
  addControl: (control: MockControl, position?: string) => void
  fitBounds: (bounds: [number, number][], opts: Record<string, unknown>) => void
  jumpTo: (opts: Record<string, unknown>) => void
  remove: () => void
}
type MockMarker = {
  options: { element: HTMLElement; anchor?: string }
  lngLat?: [number, number]
  popup?: MockPopup
  map?: MockMap
  removed: boolean
  setLngLat: (ll: [number, number]) => MockMarker
  setPopup: (p: MockPopup) => MockMarker
  addTo: (map: MockMap) => MockMarker
  remove: () => MockMarker
  getElement: () => HTMLElement
}
type MockPopup = {
  lngLat?: [number, number]
  domContent?: HTMLElement
  map?: MockMap
  setLngLat: (ll: [number, number]) => MockPopup
  setDOMContent: (node: HTMLElement) => MockPopup
  addTo: (map: MockMap) => MockPopup
  remove: () => MockPopup
}

vi.mock('maplibre-gl', () => {
  class Popup {
    lngLat?: [number, number]
    domContent?: HTMLElement
    map?: MockMap
    constructor() {
      popupInstances.push(this as unknown as MockPopup)
    }
    setLngLat(ll: [number, number]) {
      this.lngLat = ll
      return this
    }
    setDOMContent(node: HTMLElement) {
      this.domContent = node
      return this
    }
    addTo(map: MockMap) {
      this.map = map
      return this
    }
    remove() {
      this.map = undefined
      return this
    }
  }

  class Marker {
    options: { element: HTMLElement; anchor?: string }
    lngLat?: [number, number]
    popup?: MockPopup
    map?: MockMap
    removed = false
    constructor(options: { element: HTMLElement; anchor?: string }) {
      this.options = options
      markerInstances.push(this as unknown as MockMarker)
    }
    setLngLat(ll: [number, number]) {
      this.lngLat = ll
      return this
    }
    setPopup(p: MockPopup) {
      this.popup = p
      return this
    }
    addTo(map: MockMap) {
      this.map = map
      return this
    }
    remove() {
      this.removed = true
      return this
    }
    getElement() {
      return this.options.element
    }
  }

  class NavigationControl {
    kind = 'NavigationControl'
    options: Record<string, unknown>
    constructor(options: Record<string, unknown> = {}) {
      this.options = options
    }
  }

  class Map {
    options: Record<string, unknown>
    controls: { control: MockControl; position?: string }[] = []
    fitBoundsCalls: { bounds: [number, number][]; opts: Record<string, unknown> }[] = []
    jumpToCalls: Record<string, unknown>[] = []
    fitBoundsArgs?: { bounds: [number, number][]; opts: Record<string, unknown> }
    jumpToArgs?: Record<string, unknown>
    removed = false
    constructor(options: Record<string, unknown>) {
      if (ctorBehaviour.mapThrows) throw new Error('WebGL is not supported')
      this.options = options
      mapInstances.push(this as unknown as MockMap)
    }
    addControl(control: MockControl, position?: string) {
      this.controls.push({ control, position })
    }
    fitBounds(bounds: [number, number][], opts: Record<string, unknown>) {
      this.fitBoundsArgs = { bounds, opts }
      this.fitBoundsCalls.push({ bounds, opts })
    }
    jumpTo(opts: Record<string, unknown>) {
      this.jumpToArgs = opts
      this.jumpToCalls.push(opts)
    }
    remove() {
      this.removed = true
    }
  }

  // Named exports only — no `default` — because the real maplibre-gl@6 has none (pure ESM).
  return { Map, Marker, Popup, NavigationControl }
})

import { MapCanvas } from './MapCanvas'

beforeEach(() => {
  mapInstances.length = 0
  markerInstances.length = 0
  popupInstances.length = 0
  ctorBehaviour.mapThrows = false
})

function normalized(prop: 'outlineColor' | 'background' | 'boxShadow', value: string): string {
  const probe = document.createElement('div')
  probe.style[prop] = value
  return probe.style[prop]
}

const centerFit: FitDescriptor = { kind: 'center', center: [10, 49], zoom: 4 }

function person(overrides: Partial<PersonPin> & { id: string }): PersonPin {
  return {
    name: 'Nora Fischer',
    initials: 'NF',
    hue: 210,
    lat: 52.52,
    lng: 13.405,
    overdue: false,
    city: 'Berlin',
    lastContact: '3 months ago',
    ...overrides,
  }
}

function place(overrides: Partial<PlacePin> = {}): PlacePin {
  return {
    place: 'Bar Luce',
    label: 'Favourite café',
    ownerId: 'p2',
    ownerName: 'Lena Marchetti',
    lat: 45.465,
    lng: 9.195,
    ...overrides,
  }
}

function renderCanvas(props: Partial<Parameters<typeof MapCanvas>[0]> = {}) {
  const merged: Parameters<typeof MapCanvas>[0] = {
    personPins: [],
    placePins: [],
    fit: centerFit,
    focusedPersonId: null,
    onSelectPerson: vi.fn(),
    onOpenProfile: vi.fn(),
    ...props,
  }
  const utils = render(<MapCanvas {...merged} />)
  function rerenderWith(next: Partial<Parameters<typeof MapCanvas>[0]> = {}) {
    Object.assign(merged, next)
    utils.rerender(<MapCanvas {...merged} />)
  }
  return { ...utils, rerenderWith }
}

describe('MapCanvas', () => {
  it('constructs the map with MAP_STYLE_URL and MAP_ATTRIBUTION', async () => {
    renderCanvas()
    await waitFor(() => expect(mapInstances.length).toBe(1))
    expect(mapInstances[0].options.style).toBe(MAP_STYLE_URL)
    expect(mapInstances[0].options.attributionControl).toEqual({ customAttribution: MAP_ATTRIBUTION })
  })

  // Review I3: WORKFLOWS §9.1 names zoom controls and the prototype sets `zoomControl: true`.
  // MapLibre adds an AttributionControl by default but NO NavigationControl, so the shipped map
  // had attribution and no zoom buttons and nothing noticed, because nothing asserted the control
  // set. Assert the control set, not merely "addControl was called".
  it('adds a compass-less NavigationControl (the zoom buttons §9.1 names) at top-right', async () => {
    renderCanvas()
    await waitFor(() => expect(mapInstances.length).toBe(1))
    expect(mapInstances[0].controls).toHaveLength(1)
    expect(mapInstances[0].controls[0].control.kind).toBe('NavigationControl')
    expect(mapInstances[0].controls[0].control.options).toEqual({ showCompass: false })
    expect(mapInstances[0].controls[0].position).toBe('top-right')
  })

  it('creates one marker per person pin and one per place pin', async () => {
    const people = [person({ id: 'p1' }), person({ id: 'p2', lat: 45.4642, lng: 9.19, city: 'Milan' })]
    const places = [place()]
    renderCanvas({ personPins: people, placePins: places })
    await waitFor(() => expect(markerInstances.length).toBe(3))
    expect(markerInstances[0].lngLat).toEqual([13.405, 52.52])
    expect(markerInstances[1].lngLat).toEqual([9.19, 45.4642])
    expect(markerInstances[2].lngLat).toEqual([9.195, 45.465])
  })

  it('passes marker coordinates as [lng, lat], never [lat, lng]', async () => {
    // lat and lng deliberately non-interchangeable so a transposition is caught, not masked.
    const pin = person({ id: 'x', lat: 52.52, lng: 13.405 })
    renderCanvas({ personPins: [pin] })
    await waitFor(() => expect(markerInstances.length).toBe(1))
    expect(markerInstances[0].lngLat).toEqual([13.405, 52.52])
    expect(markerInstances[0].lngLat).not.toEqual([52.52, 13.405])
  })

  it('applies a bounds fit via map.fitBounds([sw, ne], { padding: 70 })', async () => {
    const fit: FitDescriptor = { kind: 'bounds', sw: [9.19, 45.4642], ne: [13.405, 52.52] }
    renderCanvas({ fit })
    await waitFor(() => expect(mapInstances[0]?.fitBoundsArgs).toBeDefined())
    expect(mapInstances[0].fitBoundsArgs).toEqual({
      bounds: [
        [9.19, 45.4642],
        [13.405, 52.52],
      ],
      opts: { padding: 70 },
    })
  })

  it('applies a center fit via map.jumpTo({ center, zoom })', async () => {
    const fit: FitDescriptor = { kind: 'center', center: [13.405, 52.52], zoom: 11 }
    renderCanvas({ fit })
    await waitFor(() => expect(mapInstances[0]?.jumpToArgs).toBeDefined())
    expect(mapInstances[0].jumpToArgs).toEqual({ center: [13.405, 52.52], zoom: 11 })
  })

  it('calls onSelectPerson with the pin id when its marker element is clicked', async () => {
    const onSelectPerson = vi.fn()
    renderCanvas({ personPins: [person({ id: 'p1' })], onSelectPerson })
    await waitFor(() => expect(markerInstances.length).toBe(1))
    markerInstances[0].getElement().dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onSelectPerson).toHaveBeenCalledWith('p1')
  })

  it('calls onOpenProfile with the pin id when "Open profile" is pressed in its popup', async () => {
    const onOpenProfile = vi.fn()
    renderCanvas({ personPins: [person({ id: 'p1' })], onOpenProfile })
    await waitFor(() => expect(popupInstances.length).toBe(1))
    const content = popupInstances[0].domContent as HTMLElement
    const button = content.querySelector('button') as HTMLButtonElement
    expect(button.textContent).toBe('Open profile')
    button.click()
    expect(onOpenProfile).toHaveBeenCalledWith('p1')
  })

  it('renders the person popup body as name, city · last contact, in that order', async () => {
    renderCanvas({ personPins: [person({ id: 'p1', name: 'Nora Fischer', city: 'Berlin', lastContact: '3 months ago' })] })
    await waitFor(() => expect(popupInstances.length).toBe(1))
    const content = popupInstances[0].domContent as HTMLElement
    expect(content.querySelector('b')?.textContent).toBe('Nora Fischer')
    expect(content.querySelector('span')?.textContent).toBe('Berlin · last contact 3 months ago')
  })

  it('renders the place popup body as place name, then label · ownerName', async () => {
    renderCanvas({ placePins: [place({ place: 'Bar Luce', label: 'Favourite café', ownerName: 'Lena Marchetti' })] })
    await waitFor(() => expect(popupInstances.length).toBe(1))
    const content = popupInstances[0].domContent as HTMLElement
    expect(content.querySelector('b')?.textContent).toBe('Bar Luce')
    expect(content.querySelector('span')?.textContent).toBe('Favourite café · Lena Marchetti')
  })

  it('opens the focused person\'s popup automatically', async () => {
    renderCanvas({ personPins: [person({ id: 'p1' })], focusedPersonId: 'p1' })
    await waitFor(() => expect(popupInstances.length).toBe(1))
    expect(popupInstances[0].map).toBe(mapInstances[0])
  })

  // T4 review: with ONE pin, "the focused popup opened" and "some popup opened" are the same
  // assertion. Two pins tell them apart — the focused one is on the map, the other is not.
  it('opens ONLY the focused person\'s popup when several pins are rendered', async () => {
    renderCanvas({
      personPins: [person({ id: 'p1' }), person({ id: 'p2', lat: 45.4642, lng: 9.19 })],
      focusedPersonId: 'p1',
    })
    await waitFor(() => expect(popupInstances.length).toBe(2))
    expect(popupInstances[0].map).toBe(mapInstances[0])
    expect(popupInstances[1].map).toBeUndefined()
  })

  it('opens the SECOND pin\'s popup when it is the focused one, not merely the first', async () => {
    renderCanvas({
      personPins: [person({ id: 'p1' }), person({ id: 'p2', lat: 45.4642, lng: 9.19 })],
      focusedPersonId: 'p2',
    })
    await waitFor(() => expect(popupInstances.length).toBe(2))
    expect(popupInstances[0].map).toBeUndefined()
    expect(popupInstances[1].map).toBe(mapInstances[0])
  })

  it('does NOT auto-open a non-focused person\'s popup', async () => {
    renderCanvas({ personPins: [person({ id: 'p1' })], focusedPersonId: null })
    await waitFor(() => expect(popupInstances.length).toBe(1))
    expect(popupInstances[0].map).toBeUndefined()
  })

  it('sizes a focused pin 46px, an unfocused pin 40px', async () => {
    renderCanvas({
      personPins: [person({ id: 'p1' }), person({ id: 'p2' })],
      focusedPersonId: 'p1',
    })
    await waitFor(() => expect(markerInstances.length).toBe(2))
    expect(markerInstances[0].getElement().style.width).toBe('46px')
    expect(markerInstances[0].getElement().style.height).toBe('46px')
    expect(markerInstances[1].getElement().style.width).toBe('40px')
    expect(markerInstances[1].getElement().style.height).toBe('40px')
  })

  // Review N2: the pins were non-focusable <div>s with a click listener, so no keyboard or
  // screen-reader user could reach a pin, its popup, or the "Open profile" button inside it.
  it('renders both pin kinds as named, focusable buttons', async () => {
    renderCanvas({ personPins: [person({ id: 'p1', name: 'Nora Fischer' })], placePins: [place({ place: 'Bar Luce' })] })
    await waitFor(() => expect(markerInstances.length).toBe(2))

    const personEl = markerInstances[0].getElement() as HTMLButtonElement
    expect(personEl.tagName).toBe('BUTTON')
    expect(personEl.type).toBe('button')
    expect(personEl.getAttribute('aria-label')).toBe('Nora Fischer — open pin')

    const placeEl = markerInstances[1].getElement() as HTMLButtonElement
    expect(placeEl.tagName).toBe('BUTTON')
    expect(placeEl.type).toBe('button')
    expect(placeEl.getAttribute('aria-label')).toBe('Bar Luce — open pin')
  })

  it('outlines a focused person indigo, and an unfocused overdue person amber — focus wins when both apply (D-M8-9)', async () => {
    const focusedAndOverdue = person({ id: 'p1', overdue: true })
    const overdueOnly = person({ id: 'p3', overdue: true })
    renderCanvas({ personPins: [focusedAndOverdue, overdueOnly], focusedPersonId: 'p1' })
    await waitFor(() => expect(markerInstances.length).toBe(2))

    const focusedEl = markerInstances[0].getElement()
    const overdueEl = markerInstances[1].getElement()

    expect(focusedEl.style.outlineColor).toBe(normalized('outlineColor', tokens.accent.indigo))
    expect(focusedEl.style.boxShadow).toBe('0 0 16px rgba(143,156,255,.6)')

    expect(overdueEl.style.outlineColor).toBe(normalized('outlineColor', 'rgba(232,167,107,.85)'))
    expect(overdueEl.style.outlineColor).not.toBe(focusedEl.style.outlineColor)
  })

  it('gives a non-focused, non-overdue person no outline color', async () => {
    renderCanvas({ personPins: [person({ id: 'p1', overdue: false })], focusedPersonId: null })
    await waitFor(() => expect(markerInstances.length).toBe(1))
    expect(markerInstances[0].getElement().style.outlineColor).toBe('')
  })

  it('uses the avatar gradient background derived from the pin hue', async () => {
    renderCanvas({ personPins: [person({ id: 'p1', hue: 210 })] })
    await waitFor(() => expect(markerInstances.length).toBe(1))
    expect(markerInstances[0].getElement().style.background).toBe(normalized('background', tokens.avatarGradient(210)))
  })

  it('calls map.remove() on unmount', async () => {
    const { unmount } = renderCanvas()
    await waitFor(() => expect(mapInstances.length).toBe(1))
    unmount()
    expect(mapInstances[0].removed).toBe(true)
  })

  // --- Review I1: the create / markers / camera split -------------------------------------
  // These three are the regression tests for "the wire between MapView and MapCanvas". Before the
  // split, ONE effect over all six props did all three jobs, so any new prop identity destroyed
  // every marker AND restarted an animated fitBounds. MapView now memoises its side; these prove
  // this side does not rebuild or re-aim when nothing it depends on actually changed.

  it('re-rendering with identical props rebuilds no markers and re-issues no camera move', async () => {
    const pins = [person({ id: 'p1' }), person({ id: 'p2', lat: 45.4642, lng: 9.19 })]
    const places = [place()]
    const { rerenderWith } = renderCanvas({ personPins: pins, placePins: places, fit: centerFit })
    await waitFor(() => expect(markerInstances.length).toBe(3))
    expect(mapInstances[0].jumpToCalls).toHaveLength(1)

    rerenderWith()
    rerenderWith()

    expect(markerInstances.length).toBe(3)
    expect(mapInstances[0].jumpToCalls).toHaveLength(1)
    expect(mapInstances.length).toBe(1)
  })

  it('an equal-but-newly-constructed fit does not re-aim the camera (a user zoom survives)', async () => {
    // fitBounds is ANIMATED. MapView recreates its descriptor object on every render, so keying
    // the camera on the object's identity threw the viewport away on every keystroke.
    const bounds: FitDescriptor = { kind: 'bounds', sw: [9.19, 45.4642], ne: [13.405, 52.52] }
    const { rerenderWith } = renderCanvas({ fit: bounds })
    await waitFor(() => expect(mapInstances[0]?.fitBoundsCalls.length).toBe(1))

    rerenderWith({ fit: { kind: 'bounds', sw: [9.19, 45.4642], ne: [13.405, 52.52] } })
    expect(mapInstances[0].fitBoundsCalls).toHaveLength(1)

    // A genuinely different fit still moves the camera — the guard is by value, not "once ever".
    rerenderWith({ fit: { kind: 'bounds', sw: [9.19, 45.4642], ne: [16.37, 48.2] } })
    expect(mapInstances[0].fitBoundsCalls).toHaveLength(2)
    expect(mapInstances[0].fitBoundsCalls[1].bounds).toEqual([
      [9.19, 45.4642],
      [16.37, 48.2],
    ])
  })

  it('a pin change rebuilds the markers without touching the camera', async () => {
    const { rerenderWith } = renderCanvas({ personPins: [person({ id: 'p1' })], fit: centerFit })
    await waitFor(() => expect(markerInstances.length).toBe(1))
    expect(mapInstances[0].jumpToCalls).toHaveLength(1)

    rerenderWith({ personPins: [person({ id: 'p1' }), person({ id: 'p2', lat: 45.4642, lng: 9.19 })] })

    expect(markerInstances).toHaveLength(3) // 1 stale (removed) + 2 fresh
    expect(markerInstances[0].removed).toBe(true)
    expect(markerInstances[1].lngLat).toEqual([13.405, 52.52])
    expect(markerInstances[2].lngLat).toEqual([9.19, 45.4642])
    expect(mapInstances[0].jumpToCalls).toHaveLength(1)
    expect(mapInstances[0].fitBoundsCalls).toHaveLength(0)
  })

  // Review N3: a chunk-load failure after a redeploy, or a browser without WebGL (MapLibre reports
  // that by THROWING from the constructor), used to be an unhandled rejection and a blank 560px
  // box with no explanation.
  it('renders a fallback line instead of a silent blank panel when the map cannot be constructed', async () => {
    ctorBehaviour.mapThrows = true
    const { container } = renderCanvas({ personPins: [person({ id: 'p1' })] })
    await waitFor(() =>
      expect(container.textContent).toBe('The map couldn’t load. Switch to List to see everyone.'),
    )
    expect(mapInstances).toHaveLength(0)
    expect(markerInstances).toHaveLength(0)
  })

  it('does not throw and does not add markers when the lazy import resolves after unmount', async () => {
    const { unmount } = renderCanvas({ personPins: [person({ id: 'p1' })] })
    // Unmount synchronously, before the pending `import('maplibre-gl')` microtask has a chance
    // to resolve — this is the race the mount effect's `cancelled` guard exists to close.
    unmount()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mapInstances.length).toBe(0)
    expect(markerInstances.length).toBe(0)
  })
})
