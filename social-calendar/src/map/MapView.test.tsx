import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useEffect } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MapCanvasProps } from './MapCanvas'
import type { PersonDoc, SectionDoc, SettingsDoc } from '@/src/data/schema'
import type { Scope } from '@/src/domain/scope'

// M8 T6 (D-M8-9, §9): MapView is the milestone's cross-task seam — it is the ONLY place scope is
// applied, and the only place the three outcomes of `onSetPersonAddress` (placed:true / placed:
// false / {error}) are told apart. MapCanvas is mocked with vi.mock (per the brief: "no test may
// touch WebGL") so every assertion here is against the PROPS the wiring hands it, never against
// real map rendering — MapCanvas's own rendering is MapCanvas.test.tsx's job. MapList is NOT
// mocked: it is plain presentational DOM, and rendering it for real is how the list-mode
// assertions below (rows, names, click → onOpenPerson) stay honest about the wiring.

const { canvasCalls, syncRuns } = vi.hoisted(() => ({
  canvasCalls: [] as MapCanvasProps[],
  syncRuns: { count: 0 },
}))

// The stand-in carries the REAL MapCanvas's marker-sync dependency array (see MapCanvas.tsx effect
// 2, plus `fit`, which effect 3 keys on). Counting its runs is how the I1 regression test below
// measures the churn the whole-branch review found: 23 effect runs for 21 typed characters, each
// one destroying and rebuilding every marker and restarting an animated fitBounds.
vi.mock('./MapCanvas', () => ({
  MapCanvas: (props: MapCanvasProps) => {
    canvasCalls.push(props)
    const { personPins, placePins, fit, focusedPersonId, onSelectPerson, onOpenProfile } = props
    useEffect(() => {
      syncRuns.count += 1
    }, [personPins, placePins, fit, focusedPersonId, onSelectPerson, onOpenProfile])
    return <div data-testid="map-canvas" />
  },
}))

import { MapView, type MapViewProps } from './MapView'

function lastCanvasProps(): MapCanvasProps {
  const props = canvasCalls[canvasCalls.length - 1]
  if (!props) throw new Error('MapCanvas was never rendered')
  return props
}

function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person',
    circleId: 'circle-a',
    city: '',
    country: '',
    hue: 200,
    cadence: { every: 1, unit: 'months' },
    lastContactAt: '2026-01-01T00:00:00.000Z',
    addr: '',
    lat: null,
    lng: null,
    bday: '',
    tz: null,
    archived: false,
    snoozedUntil: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const NOW = new Date('2026-01-10T00:00:00.000Z')

// M17.1: MapView now threads settings into placePins.
const SHOWING: SettingsDoc = {
  $id: 's', appLock: false, e2eSync: false, hideSensitive: false, ai: false, userTimezone: '',
  digestDay: '', digestTime: '', digestDates: true, digestOverdue: true, digestLife: true,
  digestThreads: true,
}
const HIDING: SettingsDoc = { ...SHOWING, hideSensitive: true }

const EVERYONE: Scope = { kind: 'everyone' }

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function renderView(props: Partial<MapViewProps> = {}) {
  const merged: MapViewProps = {
    people: [],
    sections: [],
    // M17.1: sensitive locations are kept off the map when this says so. The default here is
    // `hideSensitive: false` — the behaviour every pre-existing case in this file was written
    // under — so only the cases that opt in exercise the hiding path.
    settings: SHOWING,
    scope: EVERYONE,
    now: NOW,
    onOpenPerson: vi.fn(),
    onSetPersonAddress: vi.fn(),
    ...props,
  }
  const utils = render(<MapView {...merged} />)
  function rerenderWith(next: Partial<MapViewProps>) {
    Object.assign(merged, next)
    utils.rerender(<MapView {...merged} />)
  }
  return { ...utils, rerenderWith }
}

beforeEach(() => {
  canvasCalls.length = 0
  syncRuns.count = 0
})

describe('MapView', () => {
  it('renders map mode by default; the toggle switches to list and back, each mode its own component', async () => {
    const user = userEvent.setup()
    const alice = person({ $id: 'alice', name: 'Alice Adler', lat: 1, lng: 2 })
    renderView({ people: [alice] })

    expect(screen.getByTestId('map-canvas')).toBeInTheDocument()
    expect(screen.queryByText('Alice Adler')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.queryByTestId('map-canvas')).not.toBeInTheDocument()
    expect(screen.getByText('Alice Adler')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Map' }))
    expect(screen.getByTestId('map-canvas')).toBeInTheDocument()
    expect(screen.queryByText('Alice Adler')).not.toBeInTheDocument()
  })

  it("scope narrows the pins, the list rows, and the note together (the milestone's central seam)", async () => {
    const user = userEvent.setup()
    const alice = person({ $id: 'alice', name: 'Alice Adler', circleId: 'circle-a', lat: 10, lng: 20 })
    const bob = person({ $id: 'bob', name: 'Bob Baker', circleId: 'circle-a', lat: null, lng: null })
    const carol = person({ $id: 'carol', name: 'Carol Cole', circleId: 'circle-b', lat: 30, lng: 40 })
    const scopeA: Scope = { kind: 'circle', id: 'circle-a', name: 'Circle A' }
    const scopeB: Scope = { kind: 'circle', id: 'circle-b', name: 'Circle B' }

    const { rerenderWith } = renderView({ people: [alice, bob, carol], scope: scopeA })

    expect(lastCanvasProps().personPins.map((p) => p.id)).toEqual(['alice'])
    expect(screen.getByText(/1 person without an address isn.t shown \(Bob Baker\)/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByText('Alice Adler')).toBeInTheDocument()
    expect(screen.getByText('Bob Baker')).toBeInTheDocument()
    expect(screen.queryByText('Carol Cole')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Map' }))

    rerenderWith({ scope: scopeB })

    expect(lastCanvasProps().personPins.map((p) => p.id)).toEqual(['carol'])
    expect(screen.queryByText(/without an address/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByText('Carol Cole')).toBeInTheDocument()
    expect(screen.queryByText('Alice Adler')).not.toBeInTheDocument()
    expect(screen.queryByText('Bob Baker')).not.toBeInTheDocument()
  })

  it('a person with no coordinates is absent from the pins but present in the list and named in the note', async () => {
    const user = userEvent.setup()
    const sam = person({ $id: 'sam', name: 'Sam Whitaker', lat: null, lng: null })
    renderView({ people: [sam] })

    expect(lastCanvasProps().personPins).toHaveLength(0)
    expect(screen.getByText(/1 person without an address isn.t shown \(Sam Whitaker\)/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByText('Sam Whitaker')).toBeInTheDocument()
  })

  it("scope.kind === 'person' sets focusedPersonId to that person, overriding any selectedId", () => {
    const alice = person({ $id: 'alice', name: 'Alice Adler', lat: 1, lng: 2 })
    const carol = person({ $id: 'carol', name: 'Carol Cole', lat: 3, lng: 4 })
    const { rerenderWith } = renderView({ people: [alice, carol], scope: EVERYONE })

    act(() => lastCanvasProps().onSelectPerson('carol'))
    expect(lastCanvasProps().focusedPersonId).toBe('carol')

    rerenderWith({ scope: { kind: 'person', id: 'alice', name: 'Alice Adler' } })
    expect(lastCanvasProps().focusedPersonId).toBe('alice')
  })

  it('clicking a pin sets focusedPersonId; clicking the same pin again clears it', () => {
    const alice = person({ $id: 'alice', name: 'Alice Adler', lat: 1, lng: 2 })
    renderView({ people: [alice] })

    act(() => lastCanvasProps().onSelectPerson('alice'))
    expect(lastCanvasProps().focusedPersonId).toBe('alice')

    act(() => lastCanvasProps().onSelectPerson('alice'))
    expect(lastCanvasProps().focusedPersonId).toBeNull()
  })

  it('renders no note at all when everyone in scope has coordinates', () => {
    const alice = person({ $id: 'alice', name: 'Alice Adler', lat: 1, lng: 2 })
    renderView({ people: [alice] })
    expect(screen.queryByText(/without an address/)).not.toBeInTheDocument()
  })

  it('Add address, placed:true: applies the server person and moves them from the note into the pins, without guessing first', async () => {
    const user = userEvent.setup()
    const bob = person({ $id: 'bob', name: 'Bob Baker', lat: null, lng: null })
    const { promise, resolve } = deferred<{ person: PersonDoc; placed: boolean }>()
    const onSetPersonAddress = vi.fn().mockReturnValue(promise)
    renderView({ people: [bob], onSetPersonAddress })

    await user.click(screen.getByRole('button', { name: 'Add address for Bob Baker' }))
    await user.type(screen.getByRole('textbox', { name: 'Address for Bob Baker' }), '221B Baker St')
    await user.click(screen.getByRole('button', { name: 'Save address for Bob Baker' }))
    expect(onSetPersonAddress).toHaveBeenCalledWith('bob', '221B Baker St')

    // Still pending: nothing invented locally — bob still missing, no pin for him yet.
    expect(lastCanvasProps().personPins.some((p) => p.id === 'bob')).toBe(false)
    expect(screen.getByText(/without an address/)).toBeInTheDocument()

    resolve({ person: { ...bob, addr: '221B Baker St', lat: 51.5, lng: -0.15 }, placed: true })
    await waitFor(() => expect(lastCanvasProps().personPins.some((p) => p.id === 'bob')).toBe(true))
    expect(screen.queryByText(/without an address/)).not.toBeInTheDocument()
  })

  it("Add address, placed:false: saves the address but keeps the person in the note with the \"couldn't place\" message", async () => {
    const user = userEvent.setup()
    const bob = person({ $id: 'bob', name: 'Bob Baker', lat: null, lng: null })
    const onSetPersonAddress = vi.fn().mockResolvedValue({
      person: { ...bob, addr: 'Nowhereville' },
      placed: false,
    })
    renderView({ people: [bob], onSetPersonAddress })

    await user.click(screen.getByRole('button', { name: 'Add address for Bob Baker' }))
    await user.type(screen.getByRole('textbox', { name: 'Address for Bob Baker' }), 'Nowhereville')
    await user.click(screen.getByRole('button', { name: 'Save address for Bob Baker' }))

    await waitFor(() =>
      expect(screen.getByText("Saved, but we couldn't place that address on the map.")).toBeInTheDocument(),
    )
    // still not placed: no pin, still named in the note.
    expect(lastCanvasProps().personPins.some((p) => p.id === 'bob')).toBe(false)
    expect(screen.getByText(/without an address/)).toBeInTheDocument()
    // input closes.
    expect(screen.queryByRole('textbox', { name: 'Address for Bob Baker' })).not.toBeInTheDocument()
  })

  it('Add address, placed:false: the returned person is still applied to local state, not just message-only (M8 T6 review)', async () => {
    // Companion to the previous test. That test's four assertions (message, no pin, still in the
    // note, input closed) would ALL still pass even if `saveAddress` gated `setPeople` behind
    // `res.placed` and silently dropped the returned address on this branch — none of them inspects
    // `res.person`'s applied `addr`. This test closes that hole directly: it switches to List mode
    // (MapList.tsx:53 renders '—' for an empty addr, the real value otherwise) and asserts the
    // subtitle actually moved off the placeholder to the server-returned address. Before ('') and
    // after ('Nowhereville') are deliberately distinct so this cannot pass on the stale value.
    const user = userEvent.setup()
    const bob = person({ $id: 'bob', name: 'Bob Baker', lat: null, lng: null, addr: '' })
    const onSetPersonAddress = vi.fn().mockResolvedValue({
      person: { ...bob, addr: 'Nowhereville' },
      placed: false,
    })
    renderView({ people: [bob], onSetPersonAddress })

    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.queryByText('Nowhereville')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Map' }))

    await user.click(screen.getByRole('button', { name: 'Add address for Bob Baker' }))
    await user.type(screen.getByRole('textbox', { name: 'Address for Bob Baker' }), 'Nowhereville')
    await user.click(screen.getByRole('button', { name: 'Save address for Bob Baker' }))
    await waitFor(() =>
      expect(screen.getByText("Saved, but we couldn't place that address on the map.")).toBeInTheDocument(),
    )

    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.queryByText('—')).not.toBeInTheDocument()
    expect(screen.getByText('Nowhereville')).toBeInTheDocument()
  })

  it('Add address, {error}: renders an alert, keeps the typed value, and nothing is applied', async () => {
    const user = userEvent.setup()
    const bob = person({ $id: 'bob', name: 'Bob Baker', lat: null, lng: null })
    const onSetPersonAddress = vi.fn().mockResolvedValue({ error: 'Could not save. Please try again.' })
    renderView({ people: [bob], onSetPersonAddress })

    await user.click(screen.getByRole('button', { name: 'Add address for Bob Baker' }))
    const input = screen.getByRole('textbox', { name: 'Address for Bob Baker' })
    await user.type(input, 'Somewhere Ln')
    await user.click(screen.getByRole('button', { name: 'Save address for Bob Baker' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not save. Please try again.'))
    // typed value survives — the input is still open with what the user typed.
    expect(screen.getByRole('textbox', { name: 'Address for Bob Baker' })).toHaveValue('Somewhere Ln')
    // nothing was saved: no pin, still missing, and NOT the placed:false message (the two outcomes
    // must not be conflated).
    expect(lastCanvasProps().personPins.some((p) => p.id === 'bob')).toBe(false)
    expect(screen.getByText(/without an address/)).toBeInTheDocument()
    expect(screen.queryByText("Saved, but we couldn't place that address on the map.")).not.toBeInTheDocument()
  })

  it("the list row click calls onOpenPerson with that person's id", async () => {
    const user = userEvent.setup()
    const onOpenPerson = vi.fn()
    const alice = person({ $id: 'alice', name: 'Alice Adler', lat: 1, lng: 2 })
    renderView({ people: [alice], onOpenPerson })

    await user.click(screen.getByRole('button', { name: 'List' }))
    await user.click(screen.getByText('Alice Adler'))
    expect(onOpenPerson).toHaveBeenCalledWith('alice')
  })

  // --- Review I1: MapCanvas's props must be stable across MapView-local state changes ---------
  it("typing in the address editor does not re-run MapCanvas's marker/camera effect (review I1)", async () => {
    const user = userEvent.setup()
    const sam = person({ $id: 'sam', name: 'Sam Whitaker', lat: null, lng: null })
    const others = Array.from({ length: 7 }, (_, i) =>
      person({ $id: `p${i}`, name: `P${i} Q${i}`, lat: 40 + i, lng: 10 + i }),
    )
    renderView({ people: [sam, ...others] })
    expect(syncRuns.count).toBe(1)

    await user.click(screen.getByRole('button', { name: 'Add address for Sam Whitaker' }))
    const typed = 'Praterstern 1, Vienna'
    await user.type(screen.getByRole('textbox', { name: 'Address for Sam Whitaker' }), typed)

    // MapView really did re-render many times — this is not a test that passes because nothing
    // happened. Before the memoisation this counter read 23 for these same 21 characters.
    expect(canvasCalls.length).toBeGreaterThan(typed.length)
    expect(syncRuns.count).toBe(1)
  })

  it('selecting a pin re-runs the effect once (focus changed) and leaves the fit descriptor identical', () => {
    const alice = person({ $id: 'alice', name: 'Alice Adler', lat: 10, lng: 20 })
    const bob = person({ $id: 'bob', name: 'Bob Baker', lat: 30, lng: 40 })
    renderView({ people: [alice, bob] })
    const fitBefore = lastCanvasProps().fit
    expect(syncRuns.count).toBe(1)

    act(() => lastCanvasProps().onSelectPerson('alice'))

    // Focus genuinely changed, so the markers must be rebuilt — but the camera descriptor is the
    // SAME OBJECT, which is what stops MapCanvas's camera effect re-animating the viewport.
    expect(syncRuns.count).toBe(2)
    expect(lastCanvasProps().fit).toBe(fitBefore)
    expect(lastCanvasProps().personPins).toBe(canvasCalls[0].personPins)
    expect(lastCanvasProps().onSelectPerson).toBe(canvasCalls[0].onSelectPerson)
  })

  // Review N4: MapView used to hand-copy the domain module's in-scope/non-archived predicate, and
  // deleting the copy's `&& !p.archived` left all 1311 tests green. `scopeIds` returns a
  // person-scope id UNFILTERED, so person scope is the only way an archived person can reach any
  // of these three surfaces — and the list is the one surface the domain module does not own.
  it('an archived person under person scope appears in no pin, no note and no list row (review N4)', async () => {
    const user = userEvent.setup()
    const ghost = person({ $id: 'ghost', name: 'Ghost Gone', lat: 10, lng: 20, archived: true })
    const ghostNoCoords = person({ $id: 'ghost2', name: 'Ghost Nowhere', archived: true })
    const { rerenderWith } = renderView({
      people: [ghost, ghostNoCoords],
      scope: { kind: 'person', id: 'ghost', name: 'Ghost Gone' },
    })

    expect(lastCanvasProps().personPins).toHaveLength(0)
    expect(screen.queryByText(/without an address/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.queryByText('Ghost Gone')).not.toBeInTheDocument()

    // ...and the coordinate-less archived person is not smuggled in through the note's set either.
    rerenderWith({ scope: { kind: 'person', id: 'ghost2', name: 'Ghost Nowhere' } })
    expect(screen.queryByText('Ghost Nowhere')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Map' }))
    expect(lastCanvasProps().personPins).toHaveLength(0)
    expect(screen.queryByText(/without an address/)).not.toBeInTheDocument()
  })

  // Review N5: the `placed: false` outcome ("saved, but we couldn't place it") is precisely the
  // case where the next action is fixing a typo — the editor must not start empty.
  it('reopening the editor seeds the input with the stored address, not an empty field', async () => {
    const user = userEvent.setup()
    const bob = person({ $id: 'bob', name: 'Bob Baker', lat: null, lng: null, addr: '' })
    const onSetPersonAddress = vi.fn().mockResolvedValue({
      person: { ...bob, addr: 'Praterstern 1, Vienan' },
      placed: false,
    })
    renderView({ people: [bob], onSetPersonAddress })

    await user.click(screen.getByRole('button', { name: 'Add address for Bob Baker' }))
    // First open: nothing stored yet, so the field is genuinely empty.
    expect(screen.getByRole('textbox', { name: 'Address for Bob Baker' })).toHaveValue('')
    await user.type(screen.getByRole('textbox', { name: 'Address for Bob Baker' }), 'Praterstern 1, Vienan')
    await user.click(screen.getByRole('button', { name: 'Save address for Bob Baker' }))
    await waitFor(() =>
      expect(screen.getByText("Saved, but we couldn't place that address on the map.")).toBeInTheDocument(),
    )

    await user.click(screen.getByRole('button', { name: 'Add address for Bob Baker' }))
    expect(screen.getByRole('textbox', { name: 'Address for Bob Baker' })).toHaveValue('Praterstern 1, Vienan')
  })

  it('passes place pins and a fit descriptor derived from both pin kinds through to MapCanvas', () => {
    const alice = person({ $id: 'alice', name: 'Alice Adler', lat: 10, lng: 20 })
    const section: SectionDoc = {
      $id: 'sec-1',
      personId: 'alice',
      title: 'Basics',
      description: '',
      sensitive: false,
      order: 0,
      inputs: [
        {
          type: 'location',
          label: 'Favourite café',
          value: { place: 'Bar Luce', lat: 45.465, lng: 9.195 },
        },
      ],
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    renderView({ people: [alice], sections: [section] })

    expect(lastCanvasProps().placePins).toHaveLength(1)
    expect(lastCanvasProps().placePins[0].place).toBe('Bar Luce')
    expect(lastCanvasProps().fit).toEqual({ kind: 'bounds', sw: [9.195, 10], ne: [20, 45.465] })
  })

  // M17.1. Asserted at the SEAM rather than on rendered output: MapCanvas is stubbed in this
  // file, so what reaches its props is what would reach MapLibre. A place name and a pair of
  // coordinates are the sharpest thing this app holds about anyone.
  it('keeps a sensitive section\'s place and coordinates out of MapCanvas while hideSensitive is on', () => {
    const priya = person({ $id: 'priya', name: 'Priya Raman', lat: 10, lng: 20 })
    const clinic: SectionDoc = {
      $id: 'sec-2',
      personId: 'priya',
      title: 'Health',
      description: '',
      sensitive: true,
      order: 0,
      inputs: [
        { type: 'location', label: 'Clinic', value: { place: 'Ospedale Niguarda', lat: 45.51, lng: 9.19 } },
      ],
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    renderView({ people: [priya], sections: [clinic], settings: HIDING })

    expect(lastCanvasProps().placePins).toEqual([])
    // The person's OWN pin is untouched — this fix hides sensitive SECTION locations, not people.
    expect(lastCanvasProps().personPins).toHaveLength(1)
  })

  it('lets that same location through when hideSensitive is off', () => {
    const priya = person({ $id: 'priya', name: 'Priya Raman', lat: 10, lng: 20 })
    const clinic: SectionDoc = {
      $id: 'sec-2',
      personId: 'priya',
      title: 'Health',
      description: '',
      sensitive: true,
      order: 0,
      inputs: [
        { type: 'location', label: 'Clinic', value: { place: 'Ospedale Niguarda', lat: 45.51, lng: 9.19 } },
      ],
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    renderView({ people: [priya], sections: [clinic], settings: SHOWING })

    expect(lastCanvasProps().placePins.map((pin) => pin.place)).toEqual(['Ospedale Niguarda'])
  })
})
