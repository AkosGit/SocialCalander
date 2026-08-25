# Milestone 8 — Map — Design

**Date:** 2026-07-26
**Roadmap:** `docs/superpowers/plans/2026-07-23-social-calendar-v1.md` §"Milestone 8" (L337-345)
**Spec:** `WORKFLOWS.md` §9 (Map View), §3.3 (scope narrowing), §5 (Basic Info address copy), §21 open question 4
**Prototype:** `neumorphism-design-spec-pages/project/map.html` (the whole Leaflet page) and
`Social Calendar.dc.html` L768-799 (the view chrome) + L1745-1785 (its computed model)
**Branch:** `build/social-calendar-m8` — base `b670f71` (main HEAD after M7 merge)

---

## Goal

The `/map` route, today a `<ViewShell title="Map" />` stub, becomes the real thing: a dark-tiled
interactive map with one avatar pin per in-scope person who has coordinates, teal place pins from
Location inputs, popups that route into a profile, a List mode, the missing-address note, and
auto-fit bounds — all scope-aware.

M8 is the first milestone that adds **no collection and no repository method**. `PersonDoc` already
carries `addr` / `lat` / `lng` (M1), `people.addr|lat|lng` are already provisioned in
`scripts/setup-appwrite.ts` (L120-122), `LocationValue` already carries `place` / `lat` / `lng`
(M2), and `peopleRepo.update(databases, id, patch)` already accepts all three via `PersonPatch`.
What M8 adds is the view, the pure geometry behind it, and — see D-M8-5 — the first write path that
can ever put coordinates into that existing storage.

## What M8 builds on (existing interfaces — do NOT re-create)

- `src/domain/scope.ts`: `Scope`, `scopeIds(scope, people)`. Every M8 selector takes an already-
  resolved `Scope` and filters through `scopeIds` — no new scope semantics.
- `src/domain/people.ts`: `initials(name)`, `avatarHue(name)`. Pins reuse both; the demo hues live
  on `PersonDoc.hue` and win over `avatarHue` exactly as elsewhere.
- `src/domain/cadence.ts`: `isOverdue(lastContactAt, interval, now)` drives the amber pin outline,
  and `formatLastContact(lastContactAt, now)` is the popup's "last contact …" and the list row's
  right-hand stamp. Neither is re-derived.
- `src/data/repositories/peopleRepo.ts`: `list`, `update`, `PersonPatch`. **No new repo method.**
- `src/data/repositories/sectionsRepo.ts`: `listByPerson`. Place pins read the same section docs the
  profile does.
- `app/(app)/actions.ts`: `withSession` (Rule #8 never-throw → `{error}`). `getTasksData` (L~430) is
  the closest loader template for `getMapData`; `updatePerson`-shaped actions are the mutation shape.
- `app/(app)/tasks/page.tsx` is the structural template for `app/(app)/map/page.tsx`: a Client
  Component (Rule #9) that loads once on mount behind a `started` ref, subscribes to
  `useScopeStore`, and injects server actions straight through. **The map page has no write-bearing
  loader**, so it does *not* need M6's Strict-Mode bootstrap latch for correctness — but it keeps
  the `active` unmount ref for the same reason `CalendarPage` does.
- `src/ui/`: `SegmentedControl` (the Map / List toggle — already built, M0), `Avatar`, `NeuButton`,
  `EmptyState`. `src/design/tokens.ts`: `accent.indigo` (#8F9CFF, focus glow), `accent.amber`
  (#E8A76B, overdue outline), `accent.teal` (#5FC6C0, place pins), `text.placeholder` (#6A7288, the
  missing-address note), `text.label` (#7C8399).

---

## KEY CONTRACT DECISIONS

### D-M8-1 — MapLibre GL with Carto's keyless dark-matter vector style

The roadmap's M8 deliverable line says "MapLibre GL component (dark tiles)". The prototype
(`map.html`) instead uses **Leaflet 1.9.4** with raster `tile.openstreetmap.org` tiles darkened by a
CSS `filter: invert(1) hue-rotate(180deg) brightness(.88) contrast(.86) saturate(.35)` on the tile
pane. Neither library is installed. That is a Rule #4 contradiction and it was resolved by an
explicit human ruling (2026-07-26): **build against MapLibre GL**, styled by
`https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json`.

Rationale, and what was given up:

- The roadmap wording is the tracked contract; the prototype's Leaflet page is a `.dc` template
  internal, and **Rule #6 binds M8 to the prototype's visual output, not its implementation.**
- `dark-matter` is a genuinely dark *street* basemap (WORKFLOWS §9.1's wording), so the invert hack
  disappears — that filter also inverts labels and water, which is why the prototype's map reads
  slightly cyan.
- MapLibre's `Marker({ element })` and `Popup` take arbitrary DOM, so the prototype's `divIcon`
  pin markup (`.sc-pin`, `.sc-place`, `.sc-pop`) ports across essentially unchanged, and
  `map.fitBounds(bounds, { padding })` matches the prototype's own call.
- Given up: ~230 KB gzipped, and a third-party style host. Attribution stays mandatory —
  "© OpenStreetMap contributors © CARTO" — and MapLibre renders it in its own control.

This also resolves the **map-provider half of the roadmap's open question 4** ("Map provider and
geocoding source for address → pin"). D-M8-5 resolves the geocoding half.

### D-M8-2 — Every rule is a pure function; the map component is a thin imperative adapter

MapLibre needs WebGL, which jsdom does not have, so anything expressed *inside* the map component
is untestable in this repo's harness. M8 therefore pushes every decision out of it:

`src/domain/map.ts` (pure, 100 % branch-covered like every `src/domain/**` module) owns
`personPins`, `placePins`, `missingAddress`, `missingAddressNote` and `fitBounds`. It returns plain
data — a `PersonPin` carries `{ id, name, initials, hue, lat, lng, overdue, city, lastContact }`,
never a marker.

`src/map/MapCanvas.tsx` is the only file that imports `maplibre-gl`, and it imports it **lazily
inside the mount effect** — `const { Map, Marker, Popup } = await import('maplibre-gl')` — so the
module never loads at test-collection time.

> **Corrected 2026-07-27 (T4).** This decision originally specified
> `const maplibre = (await import('maplibre-gl')).default`. That is wrong for the installed
> `maplibre-gl@6.0.0`, which is pure ESM (`"type": "module"`) and has **no default export** — only
> named bindings. The T4 implementer caught it before writing any code, verifying both at runtime
> (`'default' in m` is `false`) and at compile time (`TS2339: Property 'default' does not exist`),
> and correctly stopped rather than silently choosing an import shape against a frozen decision. The
> lazy-import requirement itself is unchanged and is the load-bearing part: a top-level import pulls
> WebGL into the module graph at test-collection time and would break the testability of T5–T7.

`MapCanvas`'s whole job is: create the map, build one DOM element per pin from the arrays it was
handed, wire click → `onSelect`, and apply the `fitBounds` descriptor. Its own test mocks
`maplibre-gl` with `vi.mock` and asserts the adapter calls, not the rendering.

> **Amended 2026-07-27 (whole-branch review, I1/I3).** Two clarifications, neither of which changes
> the split above. (a) `MapCanvas` runs **three** effects, not one: create (mount-only), marker-sync
> (on the pin/focus/handler props), and camera (on the *value* of the `fitBounds` descriptor). One
> combined effect made every marker rebuild re-issue an animated `fitBounds`, so no user zoom
> survived a state change, and `MapView` must correspondingly memoise every value it hands down.
> (b) The map is constructed with a `NavigationControl` — WORKFLOWS §9.1 names zoom controls and the
> Leaflet prototype sets `zoomControl: true`; MapLibre adds an attribution control by default but no
> navigation control.

Everything else — the header, the Map/List toggle, the note, the list rows, the address editor —
is ordinary React, tested normally.

### D-M8-3 — "Missing" is keyed on coordinates, not on the address string

WORKFLOWS §9.1 and the prototype (L1760, `!p.addr`) both describe the note as listing people
*without an address*. Taken literally that is wrong twice over:

1. A pin needs **coordinates**. A person can have a perfectly good `addr` string that has never been
   geocoded, and they still cannot be drawn. Keying the note on `addr` would silently omit them from
   both the map and the note — the one outcome §9.1 forbids ("never an error", but also never
   invisible).
2. With today's seed it is factually false: `demoPeopleInputs` sets **`addr: ''` for all eight demo
   people** while seeding real `lat`/`lng` for seven of them. An `addr`-keyed note would name all
   eight people directly underneath seven visible pins, and M8's User Test — "the note below reads
   that **Sam** isn't shown" — would fail on the shipped demo data.

So `missingAddress(people, scope)` returns the in-scope, non-archived people for whom
`lat == null || lng == null`. The user-facing copy still says "without an address", because that is
what the user has to *supply* to fix it, and D-M8-5 makes supplying it geocode immediately. The note
copy is the prototype's verbatim, including its U+2019 apostrophes:

- exactly one: `1 person without an address isn’t shown (Sam Whitaker) — add an address to place them.`
- otherwise: `{n} people without an address aren’t shown — add addresses to place them.`
- zero: the note is not rendered at all.

### D-M8-4 — The demo seed gains the eight real address strings

Because §9.2's list rows show "the full address" and the seed stores `''` for everyone, list mode
would render eight blank subtitles. `DEMO_ROWS` therefore gains the prototype's own strings
(L1293-1300) — `Grillparzergasse 4, Graz`, `Boxhagener Str. 18, Berlin`, `Viale Corsica 12, Milan`,
`Vinohradská 92, Prague`, `Zieglergasse 25, Vienna`, `Praterstraße 40, Vienna`,
`Columbia Rd 7, London` — and Sam Whitaker keeps `''`, which is what makes him the note's single
named person.

This is a seed extension, not a behaviour change: `demoPeopleInputs` already threads `addr` through
to `PersonInput`. Unlike M5/M6/M7 (which deliberately seeded no events, tasks or gifts), M8 *must*
extend the seed, because the addresses are the pre-existing pins' own labels rather than new
content in a new collection.

### D-M8-5 — Addresses are editable, and saving one geocodes it (Nominatim)

**Nothing in the app can currently write `addr`, `lat` or `lng`.** `createPersonAction` takes only
`name` + `circleId`; the profile's Basic Info section is *derived* and structurally read-only (it
has no `$id`, which is precisely how `SectionCard` knows never to offer it an editor — M2 D3); and
`LocationEditor` says so in as many words: *"Only the place text is editable in M2 — lat/lng are
preserved as-is (geocoding is a later milestone)."* M8 is that later milestone.

Shipping M8 without closing this would mean a map that renders pins only for demo-seeded people and
stays permanently empty for a real user's own contacts — the same defect class as M7's D-M7-4, and a
Rule #2 miss. Resolved by human ruling (2026-07-26): **an editable address that geocodes on save.**

Two placement decisions follow:

- **The editor lives on the Map view, not on the profile.** Making the derived Basic Info section
  editable would reopen a frozen M2 contract that four milestones of `SectionCard` logic depend on
  ("no `$id`" ⇒ "no editor, no remove"). Instead the missing-address note — the exact place where
  the absence is visible — gets an inline **Add address** control per unplaced person. A profile-side
  address editor is recorded as an upgrade candidate for whenever the derived-section contract is
  revisited; it is **not** an M8 defect.
- **Geocoding runs server-side**, inside the action, never from the browser: Nominatim's usage policy
  requires an identifying `User-Agent`, which a browser cannot set.

`src/domain/geocode.ts` holds the pure halves — `geocodeUrl(query)` (builds the Nominatim
`/search?format=jsonv2&limit=1` URL with the query encoded) and `parseGeocodeResult(json)` (returns
`{ lat, lng }` from the first hit, or `null` for an empty array, a missing/NaN `lat`/`lon`, or a
non-array payload). The network call itself is a three-line `fetch` in the action with the
`User-Agent` header — one request per user-initiated save, which is inside Nominatim's policy.

### D-M8-6 — A failed geocode still saves the address; it never blocks

`setPersonAddress(personId, addr)` writes `{ addr }` in all cases, and `{ lat, lng }` only when the
geocode produced a pair. A network failure, a rate-limit, or an address Nominatim simply cannot find
therefore leaves the person with a stored address, `lat`/`lng` untouched, and — per D-M8-3 — still
listed in the missing note.

The action returns `{ person, placed: boolean }` (or `{ error }`, Rule #8) rather than swallowing
the distinction, so the view can say *"Saved, but we couldn't place that address on the map."*
without lying in either direction. This is M7's I1 lesson applied preemptively: **the message the
user sees must match what the server actually committed.**

### D-M8-7 — `fitBounds` returns a descriptor, not a map call

So the auto-fit rule is unit-testable, `fitBounds(pins)` returns a discriminated union rather than
touching a map:

- 2+ pins → `{ kind: 'bounds', sw: [lng, lat], ne: [lng, lat] }` — the min/max box over every pin,
  person and place alike. `MapCanvas` applies it with `padding: 70`, the prototype's value.
- exactly 1 pin → `{ kind: 'center', center: [lng, lat], zoom: 11 }` — the prototype's city-level zoom.
- 0 pins → `{ kind: 'center', center: [10, 49], zoom: 4 }` — the prototype's continental overview.

Coordinate order is **`[lng, lat]` throughout**, matching MapLibre (and inverting Leaflet's, which
is why the prototype's literals read `[49, 10]`). This is stated here because a silent lat/lng swap
is the single most likely M8 defect and it is invisible in a diff.

### D-M8-8 — Place pins require coordinates on the input, and carry their owner

`placePins(sections, people, scope)` walks every in-scope person's sections, then every input of
`type === 'location'`, and emits a pin only when **both** `value.lat` and `value.lng` are non-null
(the prototype's `inp.lat != null && inp.lng != null`). Each pin carries `{ place, label, ownerId,
ownerName, lat, lng }`, so the popup can render §9.1's "the place, the input label, and whose
profile it came from" — e.g. **Bar Luce, Milan** over "Favourite café · Lena Marchetti".

A location input with a place string but no coordinates is silently skipped, exactly as a person
without coordinates is. It does **not** appear in the missing-address note: that note is about
people, and §9.1 scopes it to people.

### D-M8-9 — Focus is person-scope or a selected pin, and it is view state

A pin is focused when the global scope is `{ kind: 'person' }` for that person, or when the user has
clicked that pin (or arrived from a List row). Focused ⇒ 46 px instead of 40 px, an indigo
`#8F9CFF` outline plus glow, and its popup opens automatically; an unfocused overdue person keeps
the amber outline instead. Selection is **local view state in `MapView`**, not a store: it dies with
the view, and the only cross-view part of it (§9.2's "marks their pin as selected for when the user
returns") is already carried by the scope change that opening a profile performs.

### D-M8-10 — M8 closes the `peopleRepo.list` pagination follow-up (added 2026-07-27, human-approved)

`peopleRepo.list`, `circlesRepo.list` and `sectionsRepo.listByPerson` issue a single
`listDocuments` with no cursor paging, so they return **at most Appwrite's 25-document default**.
That has been a tracked follow-up since M4 (`task_d1934ffd`) and was tolerable while every surface
it fed merely *showed fewer rows*.

M8 changes its character from a limit into a correctness bug. The map reads people through
`peopleRepo.list`, and D-M8-3's whole design is that `personPins` and `missingAddress` **partition**
the in-scope set. Past person #25 that partition silently fails on both halves at once: the person
is not drawn as a pin *and* is not named in the missing-address note — the exact "invisible and
unaccounted for" outcome T1 was built to prevent and was reviewed twice to protect. An invariant
that holds in the pure layer and is broken by the loader beneath it is worse than no invariant,
because the tests all pass.

M8 therefore paginates all three (task T3.5), mirroring the `listToExhaustion` cursor loop that
`sectionsRepo.listAll`, `tasksRepo` and both M7 repos already use — `PAGE_SIZE = 100`,
`Query.cursorAfter`, terminate on the first short page, base queries carried on **every** page.
This is deliberately a separate task with its own review rather than a widening of T3: it touches
shared repositories that six milestones depend on, and it deserves its own diff.

---

## Task breakdown

| Task | Deliverable |
|---|---|
| **T0** | `maplibre-gl` dependency; `src/map/mapStyle.ts` (style URL + attribution constant); the eight demo `addr` strings in `src/data/seed.ts` (D-M8-4) |
| **T1** | `src/domain/map.ts` — `personPins`, `placePins`, `missingAddress`, `missingAddressNote`, `fitBounds` (D-M8-2/3/7/8) |
| **T2** | `src/domain/geocode.ts` — `geocodeUrl`, `parseGeocodeResult` (D-M8-5), pure and fully branch-covered |
| **T3** | `app/(app)/actions.ts` — `getMapData()` loader; `setPersonAddress(personId, addr)` with the server-side geocode (D-M8-5/6) |
| **T3.5** | Paginate `peopleRepo.list` / `circlesRepo.list` / `sectionsRepo.listByPerson` to exhaustion (D-M8-10) |
| **T4** | `src/map/MapCanvas.tsx` — the MapLibre adapter behind a lazy import, with `vi.mock`ed tests (D-M8-2) |
| **T5** | `src/map/MapList.tsx` — List mode rows (avatar, name, full address, last-contact stamp) → profile |
| **T6** | `src/map/MapView.tsx` — header, Map/List `SegmentedControl`, the note + inline **Add address** editor, focus/selection state (D-M8-9) |
| **T7** | `app/(app)/map/page.tsx` wire + the Rule #7 composition test |

Each task: per-task brief → fresh sonnet implementer on TDD → fresh task reviewer → fix loop →
controller-verified `npx vitest run` at the commit. After T7: whole-branch opus review over
`git diff b670f71..HEAD`, ONE fix sweep, re-review, full verification, FF-merge.

## Risks this design is deliberately guarding

- **A lat/lng swap** (D-M8-7). Every test that asserts a coordinate asserts the *pair*, in
  `[lng, lat]` order, against a value whose two halves differ enough to catch a transposition —
  never `[45, 45]`.
- **A pin the map can't draw.** `personPins` is the only place that decides who is drawable, and
  `missingAddress` is its exact complement over the same scope; T1's tests assert the two partition
  the in-scope set with no overlap and no gap. That invariant is what keeps the note honest.
- **A cross-task seam.** M6 and M7 each escaped exactly one defect of the form "both components are
  right, the wire between them isn't". Here the seam is scope: `MapView`, `MapCanvas`, `MapList` and
  the note must all narrow through the *same* `scopeIds` result. T7's composition test changes scope
  on the rendered surface and asserts pin count, list rows and the note all move together.
