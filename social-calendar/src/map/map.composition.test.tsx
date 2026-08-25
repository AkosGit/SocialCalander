import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MapCanvasProps } from './MapCanvas'
import type { PersonDoc, SettingsDoc } from '@/src/data/schema'
import { EVERYONE, type Scope } from '@/src/domain/scope'

// M8 T7 — the milestone's one required cross-task-boundary composition test (Rule #7), mirroring
// the house pattern set by src/profile/gifts.composition.test.tsx and
// src/shell/logInteraction.composition.test.tsx. Every PIECE of the map feature (T1-T6) is correct
// in isolation — src/domain/map.ts's own tests already prove personPins/missingAddress partition
// the in-scope set with no gap, and MapView.test.tsx already proves MapView wires that domain
// output into MapCanvas's props correctly. What NEITHER of those isolation suites can prove is the
// WIRE across all three consumers AT ONCE, in the shape the brief specifies: a real save, through
// the real MapView + real MapList + real src/domain/map.ts, moving one person across the pins,
// the list and the missing-address note in a single interaction — with no reload and no
// intermediate mock standing in for any of the three surfaces that are supposed to move together.
//
// Only MapCanvas is mocked (jsdom has no WebGL — see MapCanvas.tsx's own header) and only the
// server action (`onSetPersonAddress`) is stubbed, exactly as MapView.test.tsx already does.
// MapList and every src/domain/map.ts function run for real; mocking either would defeat the
// entire point of this test (the brief's own words).
const { canvasCalls } = vi.hoisted(() => ({ canvasCalls: [] as MapCanvasProps[] }))
vi.mock('./MapCanvas', () => ({
  MapCanvas: (props: MapCanvasProps) => {
    canvasCalls.push(props)
    return <div data-testid="map-canvas" />
  },
}))

import { MapView, type MapViewProps } from './MapView'

function lastCanvasPersonIds(): string[] {
  const props = canvasCalls[canvasCalls.length - 1]
  if (!props) throw new Error('MapCanvas was never rendered')
  return props.personPins.map((p) => p.id)
}

function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person', circleId: 'circle-a', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '2026-01-01T00:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false,
    snoozedUntil: '', updatedAt: '2026-01-01T00:00:00.000Z', ...overrides,
  }
}

const NOW = new Date('2026-01-10T00:00:00.000Z')

// M17.1: MapView now threads settings into placePins.
const SHOWING: SettingsDoc = {
  $id: 's', appLock: false, e2eSync: false, hideSensitive: false, ai: false, userTimezone: '',
  digestDay: '', digestTime: '', digestDates: true, digestOverdue: true, digestLife: true,
  digestThreads: true,
}


// Sam's shape from the demo seed (D-M8-3/4): no coordinates, empty addr — the person the note
// exists to name. Alice and Bob both carry real, DISTINCT-halved coordinate pairs (never [n, n])
// so a lat/lng transposition would be visible in a failing assertion (D-M8-7's own stated risk).
const sam = person({ $id: 'sam', name: 'Sam Whitaker', lat: null, lng: null, addr: '' })
const alice = person({ $id: 'alice', name: 'Alice Adler', lat: 51.5, lng: -0.12 })
const bob = person({ $id: 'bob', name: 'Bob Baker', lat: 41.9, lng: 12.5 })

function renderView(props: Partial<MapViewProps> = {}) {
  const merged: MapViewProps = {
    people: [sam, alice, bob],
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

// T7 review: the rendered List rows, in order, as an exact set. Every MapList row is a <button>
// whose first <span> is the person's name (the avatar is an aria-hidden <div>); the only other
// buttons in List mode are the Map/List toggle itself.
function listRowNames(): string[] {
  return screen
    .getAllByRole('button')
    .filter((b) => b.textContent !== 'Map' && b.textContent !== 'List')
    .map((b) => b.querySelector('span')?.textContent ?? '')
}

beforeEach(() => {
  canvasCalls.length = 0
})

describe('Map view — end-to-end wire (Rule #7 composition)', () => {
  it('saving a missing address moves the person across the pins, the list and the note in one interaction, with no reload', async () => {
    const user = userEvent.setup()
    const onSetPersonAddress = vi.fn().mockResolvedValue({
      person: { ...sam, addr: '221B Baker St', lat: 51.51, lng: -0.1 },
      placed: true,
    })
    renderView({ onSetPersonAddress })

    // --- Starting state, asserted across all three surfaces ---
    // 1. Absent from the pins MapCanvas was handed.
    expect(lastCanvasPersonIds()).toEqual(['alice', 'bob'])
    // 2. Named in the missing-address note (Map mode).
    expect(screen.getByText(/1 person without an address isn.t shown \(Sam Whitaker\)/)).toBeInTheDocument()
    // 3. Present in the list.
    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByText('Sam Whitaker')).toBeInTheDocument()
    expect(screen.getByText('Alice Adler')).toBeInTheDocument()
    expect(screen.getByText('Bob Baker')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Map' }))

    // --- The one interaction: Add address, through the note's own control ---
    await user.click(screen.getByRole('button', { name: 'Add address for Sam Whitaker' }))
    await user.type(screen.getByRole('textbox', { name: 'Address for Sam Whitaker' }), '221B Baker St')
    await user.click(screen.getByRole('button', { name: 'Save address for Sam Whitaker' }))
    expect(onSetPersonAddress).toHaveBeenCalledWith('sam', '221B Baker St')

    // --- Moved state, asserted across all three surfaces, no reload ---
    // 1. Now present in the pins.
    await waitFor(() => expect(lastCanvasPersonIds().sort()).toEqual(['alice', 'bob', 'sam']))
    // 2. Gone from the note (Sam was the only person missing).
    expect(screen.queryByText(/without an address/)).not.toBeInTheDocument()
    // 3. Still in the list — as an EXACT set, not three independent "is present" probes (T7
    //    review: those three cannot distinguish "still there" from "was never removed from
    //    anything", and would pass just as happily if the list had gained a row).
    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(listRowNames()).toEqual(['Sam Whitaker', 'Alice Adler', 'Bob Baker'])
  })

  it('narrowing scope from everyone to a single person narrows the pins, the list rows and the note together', async () => {
    const user = userEvent.setup()
    const personScope: Scope = { kind: 'person', id: 'alice', name: 'Alice Adler' }
    const { rerenderWith } = renderView({ scope: EVERYONE })

    expect(lastCanvasPersonIds()).toEqual(['alice', 'bob'])
    expect(screen.getByText(/without an address/)).toBeInTheDocument()

    rerenderWith({ scope: personScope })

    // Pins: only Alice.
    expect(lastCanvasPersonIds()).toEqual(['alice'])
    // Note: Sam is out of scope now, so nothing is missing within scope — the note disappears.
    expect(screen.queryByText(/without an address/)).not.toBeInTheDocument()
    // List: only Alice's row.
    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByText('Alice Adler')).toBeInTheDocument()
    expect(screen.queryByText('Bob Baker')).not.toBeInTheDocument()
    expect(screen.queryByText('Sam Whitaker')).not.toBeInTheDocument()
  })
})
