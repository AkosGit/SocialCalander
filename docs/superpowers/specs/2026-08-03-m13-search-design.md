# M13 — Search — design spec

**Date:** 2026-08-03 · **Branch:** `build/social-calendar-m13` · **Base:** `main` @ `01c845e` (M12 FF-merge).
**Authoritative for every contract decision (D-M13-1 … D-M13-19).** Read this before dispatching any task.
Where this file and a task brief disagree, THIS FILE wins, and the brief is the thing that gets fixed —
in the same wave, with a dated correction note (the M11/M12 same-wave rule).

**Sources.** Roadmap `docs/superpowers/plans/2026-07-23-social-calendar-v1.md` §"Milestone 13" + the
"Milestone Rules" block. `WORKFLOWS.md` §14 (Search View), §16 (sensitivity model / feedback discipline),
§3.2–3.3 (people search + scope effects), §21 D1/D4/D10. M11 spec `2026-07-31-m11-digest-design.md`
(D-M11-1 and its "Reach"). M12 spec `2026-08-01-m12-insights-design.md` (D-M12-1/8). Prototype
`neumorphism-design-spec-pages/project/Social Calendar.dc.html` — Search template L1082-1110, search
logic L1944-1995, `qCount` L2393.

---

## What M13 builds

| Surface | Path | Coverage gate |
|---|---|---|
| `search`, `chipRow`, `resultCountLabel` | `src/domain/search.ts` | **100% (`src/domain/**`)** |
| `getSearchData` loader | `app/(app)/actions.ts` | not gated (N9 → mutation-proven) |
| `SearchView` (input + chip row + result rows) | `src/search/SearchView.tsx` | not gated (N9) |
| Search page (replaces the `ViewShell title="Search"` stub) | `app/(app)/search/page.tsx` | not gated (N9) |
| Demo meeting-note text (reachability) | `src/data/seed.ts` | seed.ts is measured, currently 100% |

**Imported, never re-created** (each verified against source this session, not assumed):

- `src/data/sensitivity.ts` — `SensitiveContentGateway.readableContentFor('search', section, content,
  settings, revealed?)`. Verified at `sensitivity.ts:82`: the `'search'` arm is
  `section.sensitive && settings.hideSensitive ? null : content`. **D-M13-1 rules this body CORRECT
  and unchanged**; what changes is the comment above it (`sensitivity.ts:39-42`) and the test discipline.
- `src/domain/scope.ts` — `firstName`; `groupByCircle` verified at `scope.ts:44-46` to match a person on
  `name` OR `city` (the §3.2 precedent D-M13-3 follows). `scopeIds` deliberately unused (D-M13-4).
- `src/data/schema.ts` — `SectionInput` (11-member discriminated union, `schema.ts:73-84`), `SectionDoc`
  (`title`/`sensitive`/`order`/`inputs`), `InteractionDoc` (`note`/`at`/`personId`), `PersonDoc`
  (`name`/`city`/`country`/`addr`/`hue`/`archived`/`circleId`), `SettingsDoc.hideSensitive`, `CircleDoc`.
- Repos — `peopleRepo.list`, `sectionsRepo.listAll`, `interactionsRepo.listAll`, `circlesRepo.list`,
  `settingsRepo.get` (may return `null` — the `SeedNotice` state; see D-M13-6).
- `app/(app)/actions.ts` — `withSession` (Rule #8); `getInsightsData` (`actions.ts:1008`) and
  `getMapData` (`actions.ts:694`) as the load-once multi-collection precedent.
- `src/ui/` — `Avatar` (2-letter initials + hue gradient), `Chip` (`aria-pressed`), `NeuSurface`,
  `EmptyState`, `src/design/tokens`.
- `src/state/refreshStore.ts` — `logNonce` (D-M13-15).

---

## KEY CONTRACT DECISIONS

### D-M13-1 — The `'search'` sensitivity arm STAYS CONDITIONAL (discharges the M11 D-M11-1 residual)

**Ruling: for `surface === 'search'`, exclusion is `section.sensitive && settings.hideSensitive`.
`revealed` is NOT consulted. The existing body at `sensitivity.ts:82` is correct and does not change.**

This is the OPPOSITE of what `sensitivity.ts:39-42`'s comment currently implies ("M13 owes 'search' the
same unconditional ruling D-M11-1 makes for 'digest'"). That comment is a forecast written by M11, not a
ruling, and it is wrong. **T1 corrects it.**

**Why the digest's reasoning does not transfer.** D-M11-1 rested on three legs, and search fails all three:

1. **D7 does not apply.** The digest is unconditional because D7 defines it as a *server cron push*
   "computed from server-readable (non-sensitive) data only", and §12's view is a *preview of that push*.
   Search is not a push artifact and has no server-cron twin. Nothing constrains what it may compute
   beyond §14 itself.
2. **D4 points the other way for search — explicitly and by name.** §21 D4: "Consequences: §5.4 'tap to
   reveal' becomes a client-side decryption; **§14 search over revealed sensitive content runs
   client-side**." D4 therefore *contemplates* search reading sensitive content once a section has been
   **individually revealed** — it does not *require* it, and M13's implemented behaviour is a strict
   **subset**: the master toggle only, never per-section `revealed` (the reveal ruling below).
   *(Gloss corrected 2026-08-03 after T1's re-review: it previously read "once the user has unhidden it",
   which conflated per-section reveal with the master toggle. The code comment was already precise and
   the spec was lagging it.)* For `'ai'` and `'digest'`, D4 was decisive in the other direction because the server has
   only ciphertext; search is client-side, where the plaintext is available by design.
3. **D-M11-1 itself names search as the exception** — in its **"The counter-argument that is genuinely
   strong, and why it loses"** paragraph (`2026-07-31-m11-digest-design.md:92-98`), **not** in its
   "Reach" paragraph (`:100`, which is only the forecast this ruling overturns). Corrected 2026-08-03
   after T1's review; see the correction log. Verbatim: "A user who turns off 'Hide sensitive sections'
   is saying 'stop hiding my own notes from me.' That argument would win for a *pull* surface. It loses
   here because the digest is not a pull surface … **The right place to honour that user intent is §14's
   search (M13's call), not here.**" Search *is* the pull surface, on the user's own screen, initiated by
   the user's own keystroke.

**And the positive sources say it directly — this is the durable stop sign, quote it rather than only
arguing from the digest's negative.** §14: "while 'Hide sensitive sections' is on, sensitive content is
invisible to search entirely" — a *while*, i.e. a state. §14 again, on the chip row: "excluded from the
chip row **while hiding is on**." §5.4: "With the setting off, sensitive content is always visible." And
the roadmap's own M13 task line: "sensitive sections excluded **while `hideSensitive`**." **Four
independent statements of the conditional** — three of them phrased as a *while*, §5.4's as its converse
("with the setting off"). *(Was "four independent 'while's" — corrected 2026-08-03 after T1's re-review
pointed out §5.4 does not contain the word; the count of sources is right, the characterisation was
not.)* §15.1's toggle copy ("stay out of search, briefings, and digests") and the
prototype settings row L2284 agree. §16's "One master toggle … enforces or **relaxes** the whole model"
is the general rule; the digest is the D7-forced exception, and search is the ordinary case.

**The source this ruling DELIBERATELY OVERRIDES, named so it is not re-derived as a finding.** The
roadmap's M13 User Test reads "… → **no result**; **reveal that section** / turn hiding off → it appears."
Ignoring `revealed` closes the *first* branch of that "or", and D-M13-2 shows the *second* is an M14
dependency — so **neither branch is performable by hand in M13**, and that is a deliberate ruling, not an
oversight. It is fail-closed (it hides more, never leaks), and honouring the reveal branch would require
a vault-wide revealed-set store that §14 never asks for. Parked at M15 as **M13-N2**.

**Reveal is NOT honoured (`revealed` ignored) — and that is a ruling, not an oversight.** Per-section
reveal state is component-local to the profile view (M2's tap-to-reveal owns a boolean per rendered
section). The Search view is a different mount with no access to it, and there is no vault-wide
revealed-set store anywhere in the codebase. Threading one in would be a new cross-view store that §14
never asks for — §14 names only the master toggle. So under M13, the one tractable path from
"sensitive content is invisible" to "it appears" is **turning the master toggle off**. See D-M13-2.

**Test consequence — the same trap D-M10-11 and D-M11-1 both named, inverted.** A *conditional* rule
cannot be proved by a suite that only ever runs one `hideSensitive` value either: a suite pinned to
`true` would pass identically against an unconditional implementation. Every sensitivity assertion that
reaches search — in `sensitivity.test.ts` **and** `search.test.ts` — must run **both** values and assert
**opposite** outcomes (`it.each([[true, excluded], [false, included]])`). A single shared `SETTINGS`
const is the defect.

**"Every" includes the NON-SENSITIVE assertions — tightened 2026-08-03 after T1's review found a
surviving mutant.** Running only the *sensitive* case at both values is not enough. T1's reviewer showed
that `section.sensitive === settings.hideSensitive ? null : content` — a materially different predicate
that **hides ordinary non-sensitive content from search** whenever the toggle is off — passed the entire
2059-test suite at **100% statement and branch coverage** on this file. It agrees with the correct arm on
three quadrants and differs only on (non-sensitive, `hideSensitive: false`), the one quadrant no
assertion exercised. Two things make that gap real rather than theoretical: `'search'` has **no
production consumer until T2**, so this file is the arm's only oracle; and per D-M13-2 that quadrant is
**unreachable by hand until M14**, so a unit test is the only defence there. **This is the clearest
statement in this milestone of why 100% coverage is not an oracle** (N9's rule, arriving in the one
directory that *is* coverage-gated).

**And the same argument applies to the `revealed` axis — added 2026-08-03 after T1's re-review found a
second surviving mutant family.** `(section.sensitive && settings.hideSensitive) || revealed ? null : content`
also passes the full suite, because "revealed makes no difference" was pinned only at
(sensitive, `hideSensitive: true`) — the one quadrant that returns `null` whatever `revealed` says. That
mutant inverts the documented contract: a caller passing `revealed: true` would get `null` for content
that must be readable. No live defect exists (no production call site passes `revealed` to a non-profile
surface, and D-M13-16's `search.ts` signature will not either) — **but the assertion's title and the
arm's comment both make a universal claim, and a universal claim proven in one quadrant is the same
false comfort as the `hideSensitive` gap above.** The `'search'` sensitivity assertions therefore run the
full **2×2 over `hideSensitive` × `revealed`**.

**Related pin, and it is pre-existing rather than M13's doing:** the `revealed = false` **default** is
unpinned. Flipping the signature default to `true` leaves the entire suite green — *including* the test
named "defaults revealed to false when omitted", which asserts on `'search'`, a surface that ignores
`revealed` by construction and therefore can only ever prove the parameter is optional. The only surface
where the default is observable is `'profile'`. T1 fixes it in place (assert the default via `'profile'`)
because the test is in the file T1 already owns and its name asserts something it structurally cannot
detect.

### D-M13-2 — The User Test's "turn hiding off → it appears" half is an M14 dependency (Rule #4 note)

Verified this session: `SettingsPatch` (`actions.ts` ~L951-953) is narrowed to
`'ai' | 'digestDay' | 'digestTime' | 'digestDates' | 'digestOverdue' | 'digestLife' | 'digestThreads'`,
so `hideSensitive` is **unrepresentable** in every existing write path. **No UI in the app today can flip
`hideSensitive`.** The Settings/Privacy surface that owns that toggle is §15.1 = **M14**.

**Ruling.** M13 delivers and unit-proves BOTH directions of the predicate (hidden → excluded from results
*and* from the chip row; unhidden → included in both). The **exclusion** half of the roadmap User Test is
manually reachable today, because the seed default is `hideSensitive: true` (`seed.ts:36`, verified). The
**"turn hiding off"** half is manually demonstrable only once M14 ships the toggle. This is exactly how
M11 handled its sensitive-date step, and it is recorded here rather than discovered by a reviewer. M13
does **not** invent a throwaway toggle to make the demo work; that would be a write path §15.1 owns.

### D-M13-3 — The `PersonDoc` field match set is `name` + `city`. Country and addr are OUT.

§14's "what matches" names "person names". The roadmap User Test requires `Prague` → **Tomas (city)**.
The prototype matches names only (city appears only in its snippet, L1958) — so the prototype's logic,
copied verbatim, **fails the User Test**. It is not copied verbatim.

**Ruling: a person row matches when the query is a case-insensitive substring of `name` OR `city`.**
This is byte-for-byte the §3.2 people-search predicate already shipped in `groupByCircle`
(`scope.ts:44-46`) — one behaviour, two surfaces, not a second rule.

- **`country` is OUT**: §14 never names it, and on the real seed `Austria` would return four people whose
  connection to the query is invisible in the row.
- **`addr` is OUT**: it is a street address (`'Vinohradská 92, Prague'`). Including it would double every
  city hit and would print a home address into a result snippet — a privacy regression from a search box.

### D-M13-4 — Search is SCOPE-INDEPENDENT (whole vault)

§3.3's scope-effects list enumerates Events, Tasks, Map, Capture, Timeline, Nav rail — Search is absent,
exactly as Digest and Insights are. §14 says "across every person". The prototype searches all of `D.people`
with no scope reference. **Ruling: no `useScopeStore` subscription and no `scope` prop anywhere in M13** —
the D-M11-3 / D-M12-1 stance, third time.

### D-M13-5 — Archived people are excluded, and so is everything hanging off them

D10 makes archive "hides the person everywhere active"; Search is an active surface. The D-M12-1 house
rule is `!archived` on every people-derived list. **Ruling:** compute an active-person set once, then

- person rows come only from active people,
- a section is searchable only when its `personId` is in the active set,
- an interaction note is searchable only when its `personId` is in the active set,
- the chip row is derived only from active people's sections.

Unreachable on today's seed (no archived demo person) — it is a fail-closed consistency rule, and the
tests prove it with an explicit archived fixture.

### D-M13-6 — Query normalization, matching, and `settings: null`

- **Normalize:** `query.trim().toLowerCase()`. **Empty after trim → return `[]`** (whitespace-only is
  empty; the §14 placeholder copy is what the view shows). No results are ever returned for an empty
  query — never "everything".
- **Match:** case-insensitive `String.prototype.includes` on the lowercased candidate. No tokenization,
  no fuzzy matching, no ranking. The `groupByCircle` precedent.
- **`settings: null`** (the `SeedNotice` state `settingsRepo.get` documents) → **treated as
  `{ hideSensitive: true }`**. Fail closed: `true` is `seedNewUser`'s own default (`seed.ts:36`, verified),
  and the one direction a missing-settings row must never accidentally do is reveal sensitive content.
  Contrast `getCaptureData`'s `settings?.ai ?? false` — same "fall back to the seed default" rule, and
  here the seed default happens to be the private one.

### D-M13-7 — Result order is deterministic, and the cap is 12

**Order** (no relevance ranking — deterministic, so the cap is reproducible):

1. people in `people` array order (repo order), and for each person:
2. the **Person** row (if it matches), then
3. that person's sections sorted by `order`, then `$id` as the tie-break — for each section, its `inputs`
   in array order, and within an input its values in array order, then
4. that person's interaction notes, in `logs` array order.

**One result per matching content string** (the prototype's behaviour): a section that matches in two
tags yields two results. This is why the cap exists.

**Cap = 12** — the prototype's `results.slice(0, 12)` (L1990) is the "screenful" the roadmap names.
Applied as a slice of the already-ordered list, after collection.

### D-M13-8 — Snippet truncation: `> 90` → first 90 chars + `…`

Verbatim prototype rule (L1991): `s.length > 90 ? s.slice(0, 90) + '…' : s`. One ellipsis character
(U+2026), not three dots. **Boundary: exactly 90 characters is NOT truncated** — the test pins 90 and 91.

### D-M13-9 — Source badges, and the meeting-note date format

- Person row → `'Person'`
- Section content → the section's `title`, verbatim (not uppercased in the data; the badge's CSS does the
  visual uppercasing, exactly as the prototype does).
- Interaction note → `` `Meeting note · ${MON} ${D}` `` e.g. `'Meeting note · Jul 8'`.

**Date format ruling:** the local calendar month/day of `new Date(at)`, formatted from a module-local
`MONTHS_SHORT` array — `` `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}` `` — which is the **`snoozeLabel`
precedent** (`domain/digest.ts:124`), not `toLocaleDateString`. Verified: no file under `src/domain/`
calls `toLocaleDateString`; the locale-formatted variant lives only in view code
(`TimelineView.tsx:86`, `TaskCard.tsx:23`). `digest.ts`'s `MONTHS_SHORT` is module-private and stays
private — `search.ts` declares its own, exactly as `StatRow.tsx:13` already noted it was doing.

**N4 (systemic, carried):** no `TZ` is pinned in `vitest.config.ts`, so a local-calendar day derived from
an instant is zone-fragile. Mitigation, mandatory in the T2 brief: every `at` fixture is pinned at
**midday UTC** (`T12:00:00.000Z`), which lands on the same calendar day across every plausible runner
zone. Do NOT edit `vitest.config.ts`.

### D-M13-10 — The per-input-type match set (the exhaustive `SectionInput` walk)

`search` walks the 11-member union exhaustively. Every input contributes its `label`. §14: "tags,
bullets, field labels+values, and every composite input's label, text, place, selected choice, and link
text".

| `type` | Searchable strings | Snippet for a hit |
|---|---|---|
| `text` | `label`, `value` | the matched string |
| `tags` | `label`, each tag | the matched string |
| `bullets` | `label`, each bullet | the matched string |
| `fields` | `label`, each pair's `k`, each pair's `v` | `` `${k}: ${v}` `` for a pair hit (prototype L1975); the label for a label hit |
| `number` | `label` only | the label |
| `date` | `label` only | the label |
| `choice` | `label`, `value` (the SELECTED option; `''` = none → contributes nothing). `options` are NOT searchable | the matched string |
| `toggle` | `label` only | the label |
| `rating` | `label` only | the label |
| `link` | `label`, `text` (display text). The URL `value` is NOT searchable | the matched string |
| `location` | `label`, `value.place` | the matched string |

**Rulings inside that table, so they are not re-litigated as findings:**
- **Numbers, dates, ratings and toggles contribute their label only.** §14 names none of their values.
  Searching `2026` must not return every dated input in the vault; searching `5` must not return every
  rating. A label hit is real content ("Birthday", "Closeness") and stays.
- **`choice.options` are out**: an unselected option is not a fact about the person. §14 says "selected
  choice".
- **`link.value` (the URL) is out**: §14 says "link **text**". A URL substring match is noise, and echoing
  a URL into a snippet is the same leak D-M13-3 refuses for `addr`.
- **A `fields` pair hit is snippetted as `k: v`** even when only `v` matched, so the row is legible.
- An input matching in two places (label AND a value) yields two results — D-M13-7's "one result per
  matching content string", applied consistently rather than deduped.

### D-M13-11 — Chip-row derivation

`chipRow(data)` returns `['Everything', ...distinctSectionTitles, 'Notes']` where `distinctSectionTitles`
is, in D-M13-7's deterministic order (active people in array order; each person's sections by `order`
then `$id`), each `section.title` for which

```
SensitiveContentGateway.readableContentFor('search', section, section.title, settings) !== null
```

is true, deduplicated by exact string, first appearance wins. Empty titles (`''`) are skipped.

**The gateway is the predicate — there is no second `section.sensitive && hideSensitive` expression
anywhere in M13.** This is the §16 "enforced centrally by the sensitivity gateway, not re-implemented per
view" rule, and it is what makes "a chip can't leak the existence of a hidden section" true by
construction rather than by a parallel rule that can drift.

**On today's seed (`hideSensitive: true`) the chip row is exactly, in order:**
`Everything · Likes · Dislikes · Habits · Hobbies · Key dates · Details · Personal Info · Notes` — 9 chips.
`Triggers` (Lena, sensitive) and `Health` (Priya Nair, sensitive) are absent; `Key dates` appears once
though both Lena and Nadia have one; `Personal Info` appears once though both Priya Nair and Felix have
one. With `hideSensitive: false` the row gains `Triggers` (after `Dislikes`, Lena's `order: 2`) and
`Health` (after `Personal Info`) → 11 chips.

**Where each of those is pinned — corrected 2026-08-03 after T2's fix wave surfaced the conflict.** The
original text said only "Both rows are pinned as tests", which collided with the T2 fix brief's "do not
import the seed into a domain unit test". Split by what each test is for:

- **The ordering PROPERTY** — per-person sections sorted by `(order, $id)`, people in array order — is
  pinned in `src/domain/search.test.ts` with **synthetic** fixtures (≥2 people, sections deliberately out
  of sequence, an `$id` tie-break pair). A domain unit test should not depend on demo data. **Done in T2.**
- **The two REAL-SEED rows** (the 9-chip `hideSensitive: true` list and the 11-chip `false` list, in the
  exact orders above) are pinned in the **T5 Rule #7 composition test**, which is the test whose job is
  cross-boundary reality and which may legitimately build seed-derived data. **T5 owes this.** Without it
  these rows are asserted nowhere: the controller verified them by hand this session, and a hand check is
  not a regression test.

### D-M13-12 — Chip semantics, including the unknown-chip case

- **`'Everything'`** — person rows + all readable section content + all interaction notes.
- **A section-title chip** — that title's section content ONLY. No person rows, no notes. Matching is
  still gateway-filtered: while hiding is on a sensitive title has no chip *and* its content is
  unreachable; while hiding is off the chip exists *and* its content is matchable. One rule, both states.
- **`'Notes'`** — interaction notes ONLY. No person rows, no section content.
- **Unknown chip string** (a title that has since vanished, or a chip held while `hideSensitive` flips on)
  → falls through the section-title branch and matches nothing → **`[]`**. Defined behaviour, not a
  crash and not a silent fallback to `'Everything'`. Pinned by a test.

`'Everything'` and `'Notes'` are reserved chip labels. A user section literally titled `Notes` would
collide; §14 defines the chip row this way and the collision is accepted (recorded as **M13-N1**, below).

### D-M13-13 — Interaction notes carry no sensitivity dimension

`InteractionDoc` has no `sensitive` flag and no section link (`schema.ts:137-144`, verified). A meeting
note is therefore **never** gateway-filtered — it is excluded only by D-M13-5 (archived person) or by the
chip. This is stated so it is not read as a missing check: there is no per-note sensitivity in the data
model, and inventing one is not M13's call.

### D-M13-14 — The count label discloses truncation (a deliberate, named deviation from the prototype)

The prototype prints `results.length + ' result(s)'` (L2393) — the **uncapped** total — while rendering 12
rows, with nothing said about the other rows. **Ruling:** `resultCountLabel(total, shown)` in
`src/domain/search.ts` returns

- `'1 result'` when `total === 1`
- `` `${total} results` `` when `total === shown`
- `` `${total} results · showing first ${shown}` `` when `total > shown`

§16's feedback discipline ("counts in headers — '{n} results'") is the source for the count; a header that
says 47 while showing 12 with no explanation is the silent-truncation defect §16 exists to prevent. The
prototype is the **visual** reference (Rule #6), not the copy authority, where §16 speaks.

### D-M13-15 — The Search page SUBSCRIBES to `logNonce`, and the keystroke state survives the refetch

**Ruling: subscribe** (the D-M12-8 precedent). A note logged from the Log modal, the ScopeBar, the Digest
or Insights changes what the `Notes` chip can return; a Search view that never refetches would go stale
against a write the user just made in the same session.

Two consequences, both mandatory and both earned by real M12 defects:

1. **Per-effect `let active`, never a shared `useRef`.** Whole-branch F1 (`01c845e`): a refetching page
   with a shared ref cannot distinguish an old in-flight load from a new one, so a stale out-of-order
   resolve can clobber fresh data. The correct pattern is in `app/(app)/insights/page.tsx:50-63` and
   `app/(app)/timeline/page.tsx`. Copy that, not the digest's shared-ref guard.
2. **Split the state by owner.** `query` and `chip` are **user-owned** `useState` — never re-seeded from
   props, never reset by a refetch (a refetch mid-typing that blanked the input would be the defect).
   The **results** are **render-from-props**: derived by `useMemo` from the freshly-loaded data on every
   render, so a refetch re-syncs them without touching what the user typed. This is the M12
   CadenceCard render-from-props / acted-map distinction, applied to a text input.

### D-M13-16 — Public interfaces of `src/domain/search.ts`

```ts
export const SEARCH_RESULT_CAP = 12          // D-M13-7
export const SNIPPET_MAX = 90                // D-M13-8
export const CHIP_EVERYTHING = 'Everything'  // D-M13-12 (reserved)
export const CHIP_NOTES = 'Notes'            // D-M13-12 (reserved)

export interface SearchData {
  people: PersonDoc[]
  sections: SectionDoc[]
  logs: InteractionDoc[]
  circles: CircleDoc[]
  settings: SettingsDoc | null      // null → { hideSensitive: true } (D-M13-6)
}

export interface SearchResult {
  personId: string   // click target -> /profile/{personId}
  name: string       // FULL name (the Avatar derives initials; D-M12-6/13 precedent)
  hue: number        // PersonDoc.hue, so the row's avatar matches every other surface
  badge: string      // 'Person' | section title | 'Meeting note · Jul 8'   (D-M13-9)
  snippet: string    // already truncated to <= 91 chars incl. '…'          (D-M13-8)
}

export function chipRow(data: SearchData): string[]
export function search(query: string, data: SearchData, chip: string): SearchResult[]
export function resultCountLabel(total: number, shown: number): string
```

**Test consequence, added 2026-08-03 after T2's review.** `personId`, `name` and `hue` must be asserted on
**every result kind** — the Person row, a section row, and a note row — not just the Person row. T2's
reviewer set all three to garbage on section and note results and the full 2142-test suite still passed.
`personId` is the click target for the roadmap's "click a result → opens the person" step, and `hue` is
pinned here precisely so the row's avatar matches every other surface. **`src/search/**` is not
coverage-gated (N9), so T4 will not backfill this** — `search.test.ts` is the only oracle these fields
will ever have.

**Fixture rule — binding on EVERY M13 task (added 2026-08-03 after T2's re-review; generalized
2026-08-03 after T3's review found the same trap in a different shape).**

> *Any collection a test relies on needs at least TWO members, chosen so that the property under test
> would actually break if the code got it wrong.* A one-element fixture proves "something happened",
> never "the right thing happened".

Three shapes of this, all three caught in this milestone:

1. **Keyed lookup** (T2) — ≥2 members, and the assertion matches the **non-first** one. Otherwise `xs[0]`
   substitutes for `xs.find(…)` undetected.
2. **Differing members** (T4) — **≥2 members is NECESSARY, NOT SUFFICIENT: they must DIFFER in the field
   being asserted.** Two rows whose `badge`, `snippet` and `hue` are identical make every per-row
   pass-through assertion vacuous — `{r.badge}` → `{results[0].badge}` survives, and so do the `snippet`
   and `hue` equivalents, *even though the fixture has two rows and the test asserts on the second*.
   Build rows that differ in **every field the test claims to check** (e.g. a Person row and a section
   row for the same person — different badge, different snippet), and assert the non-first row against
   **its own** values. A fixture comment explaining why two rows are identical is documenting the
   blindness, not fixing it.
3. **Pass-through / ordering invariants** (T3) — the fixture must be **order-sensitive**. A
   "returns X unfiltered and unsorted" test proves nothing if every member has the same `order` and the
   `$id`s are already ascending: any sort the loader wrongly adds is a **no-op on that fixture**. Give
   members values a plausible wrong sort would actually reorder, and assert `.map(x => x.$id)` on the
   whole array, for **every** collection the contract says is passed through — not just the one or two
   that were convenient to build. **This applies at EVERY layer, not just the loader** (T5): a page that
   forwards `sections`/`circles`/`settings` to a view is a pass-through too, and a fixture that sets any
   of them to `[]`/`null` in *every* test makes that prop untestable by construction — the page could
   stop forwarding it entirely and nothing would notice.

Three live defects hid behind exactly this:

- `circles.find(c => c.$id === person.circleId)?.name` → `circles[0]?.name` **survived the whole suite**,
  because every fixture had ≤1 circle. On the real seed (4 circles, `circles[0] = 'Family'`) that renders
  Tomas Rehak as `Family · Prague` instead of `Close Friends · Prague` — a wrong circle on every person
  row.
- `badge: noteBadge(log.at)` → `noteBadge(data.logs[0].at)` **survived**, because every multi-note fixture
  reused one default `at`. On the real seed all four `move` results would print the same date.
- **T3:** adding `sections.sort((a,b) => a.order - b.order || a.$id.localeCompare(b.$id))` **inside the
  loader** — i.e. the loader duplicating D-M13-7's ordering rule, the exact cross-task seam its own doc
  comment promises it does not create — **survived**, because the one multi-section fixture had both
  sections at `order: 0` with ascending `$id`s. And `interactions`/`circles` never had more than one
  element in any test, so the loader could truncate or reorder either freely.

All are invisible to coverage: the correct line executes either way.

`search` returns the **capped** array. `resultCountLabel` takes the uncapped `total` — so the view needs
both; `search` therefore must NOT be the only thing that knows the total. **Ruling:** `search` returns the
capped list, and the view computes `total` from a companion export:

```ts
export function searchAll(query: string, data: SearchData, chip: string): SearchResult[]  // uncapped
export function search(...)  =>  searchAll(...).slice(0, SEARCH_RESULT_CAP)               // capped
```

Two exports, one traversal implementation, no duplicated matching logic. The view calls `searchAll` once
per keystroke and derives both the label and the capped rows from it.

**`search` is pure: no I/O, no `Date.now()`, no React.** Every date it formats comes from an `at` string
in its inputs. It is under the 100% `src/domain/**` gate.

### D-M13-17 — `getSearchData` loads five collections in one `Promise.all`

```ts
export async function getSearchData(): Promise<
  { people: PersonDoc[]; sections: SectionDoc[]; interactions: InteractionDoc[]
    circles: CircleDoc[]; settings: SettingsDoc | null } | { error: string }
>
```

Mirrors `getInsightsData`/`getMapData`/`getDigestData` exactly: `withSession`, read-only (**no
`account.get()`**), one `Promise.all`, unfiltered and unsorted (every filter/order rule lives in
`domain/search.ts`, D-M13-5/7 — a second filtering rule in the loader is precisely the cross-task seam
that has shipped a defect in M6, M7, M8 and M12). `settings: null` passes through untouched — the domain
layer, not the loader, applies the D-M13-6 fail-closed default.

`circles` is loaded because the **Person** row's snippet is `` `${circleName} · ${city}` `` (the
prototype's `p.cat + ' · ' + p.city`, L1958), with the **no-dangling-separator rule** (D-M10-16 §2):
when `city === ''` the snippet is the circle name alone — otherwise Sam Whitaker, the one seeded person
with no city, gets a row ending in a bare `·`. An unresolvable `circleId` degrades to the city alone,
and to `''` if both are missing (a person row is still legible from the name + badge).

### D-M13-18 — The demo meeting-note contract (T0)

`demoInteractionInputs` selects `note` from a new module-level `DEMO_NOTES` by
`DEMO_NOTES[(personIndex + k) % DEMO_NOTES.length]` — **exactly mirroring how `type` is already selected**
(`INTERACTION_TYPES[(personIndex + k) % INTERACTION_TYPES.length]`, `seed.ts`), so T0 introduces no second
selection mechanism. `DEMO_NOTES` has **7** entries — **corrected from 6 on 2026-08-03, see the
correction log: 6 is `INTERACTION_TYPES.length`, so an identical index expression made `note` and `type`
perfectly correlated forever**, pinning e.g. `Message` to a note narrating an hour-long in-person chat in
the Timeline and in every search result. 7 is coprime with 6, so the two cycles decorrelate. Any length
> 4 preserves invariant 5; the length is `as const`-frozen and pinned by its own assertion. The array
must satisfy, each pinned as a test:

1. Every entry is non-empty and **distinct**.
2. **Exactly one** entry contains `move` (case-insensitive) — the roadmap User-Test word.
3. **Exactly one** entry is longer than **90 characters**, so the D-M13-8 snippet ellipsis is visible in
   the running app and not merely unit-tested.
4. **No entry names a person and no entry contains a date.** The modulo pairs any note with any person,
   so a note saying "Lena" would land on Tomas; and a hard-coded date is the M11-T1 rule this seed
   already lives by.
5. `7 > 4` (the max interactions per person) and `k` increments, so **every interaction of a given person
   carries a distinct note** — a free invariant worth pinning.
6. `DEMO_NOTES.length` is pinned by its own assertion (`toHaveLength(7)`), and the array is `as const`
   (compile-time `readonly`, matching the imported `INTERACTION_TYPES` — which lives in
   `src/data/schema.ts`, not in this file). The `as const` half is pinned at COMPILE time, by a
   `@ts-expect-error` on a mutating call: remove `as const` and the directive becomes unused, which is a
   `tsc` failure. A runtime test cannot see it.
7. **Every phrase is CHANNEL-NEUTRAL — no phrase may assert a communication modality** (no "call",
   "dinner", "ran into", "coffee", "at the office", "wrote", "texted", …). Added 2026-08-03 after T0's
   re-review; see the correction log. `type` is drawn from `INTERACTION_TYPES` **independently** of
   `note`, so any modality a phrase asserts will contradict its row's type sooner or later — the
   re-review measured **18 of 31** seeded rows contradicting themselves (e.g. a `Message` log narrating
   an hour-long face-to-face conversation; an `In person` log whose text says "Short call"). These are
   visible in the Timeline and in every M13 search result. No modulo length can fix this — only neutral
   phrasing can. Pinned by a test asserting no phrase contains any word on a curated modality list.

**T0 changes `note` and NOTHING else** — same per-person emission counts, same `at` arithmetic, same
`type` cycle, same 90-day break. **`seed.test.ts`'s `note: 'Caught up.'` (the partial-re-seed guard, line
`782` before T0 / `842` after) is a *fixture* — an input to `mockedInteractionsList.mockResolvedValue`,
never an assertion about the planner's output. It does NOT change.**

### D-M13-19 — Capture notes are NOT searched

§14's "what matches" lists person names, section content, and **interaction** notes. It does not list
capture-inbox notes, and the prototype searches `D.logs` only. **Ruling: `CaptureNoteDoc` is out of
scope for M13** — `getSearchData` does not load `captureNotesRepo`, and no result is ever sourced from
one. Stated explicitly because `seed.ts:335` seeds the capture note `'Felix moved to Loop Studio —
congratulate him'`, which contains the User-Test word `move`: without this ruling a reviewer could read a
`move` search that omits it as a bug, and an implementer could "helpfully" widen the loader. The `Notes`
chip means **meeting-log notes** (§14's own gloss), not the capture inbox.

---

## REACHABILITY (Rule #2) — traced against the REAL seed, this session

Every claim below was re-verified against `src/data/seed.ts` at `01c845e`; line numbers are from that file.

| User-Test step | Status | Evidence |
|---|---|---|
| type `jazz` → **Lena**, with a snippet | ✅ **REACHABLE** | Lena's `Likes` tags contain `'jazz vinyl'` and her `Hobbies` bullets contain `'Collects 70s spiritual-jazz pressings'` (`demoSections`, both non-sensitive). Yields **2 results**, badges `Likes` and `Hobbies`. |
| type `Prague` → **Tomas (city)** | ✅ **REACHABLE — but only under D-M13-3.** | `Tomas Rehak … city: 'Prague'` (`seed.ts:102`). Under the prototype's name-only logic this step returns **nothing**; D-M13-3 rules `city` in. Exactly **1** person row (his `addr` also contains "Prague" but `addr` is not searchable), badge `Person`, snippet `Close Friends · Prague`. |
| **Hide sensitive** on → a Triggers-only word → **no result** | ✅ **REACHABLE** on the seed default `hideSensitive: true` (`seed.ts:36`) | Lena's `Triggers` (`sensitive: true`) bullets carry `'Studio Ferro'` and `'hospitalized'`; Priya Nair's `Health` (`sensitive: true`) carries `'Vegetarian since 2019 — no fish either'`. `Ferro`, `hospitalized`, `Vegetarian` each return **0** results, and neither `Triggers` nor `Health` appears in the chip row. |
| … → "turn hiding off → it appears" | ⚠️ **M14 dependency** (D-M13-2) | No write path for `hideSensitive` exists (`SettingsPatch` excludes it). Unit-proven both directions in M13; manually demonstrable when M14 ships §15.1's toggle. |
| **Notes** chip + `move` → matches a meeting note | ❌ **EMPTY BY CONSTRUCTION → this is T0** | `demoInteractionInputs` (`seed.ts:393`) writes the single fixed note `'Caught up.'` on **every** seeded interaction. No meeting note in the vault contains `move`, or any other distinctive word. |
| click a result → opens the person | ✅ reachable | `SearchResult.personId` → `router.push('/profile/' + id)`, the IntroCard precedent. |

**Whatever is empty by construction is a seed task; whatever the User Test types must exist in the seed.**
Hence **T0**, kept OUT of every domain/UI diff (the M11-T0/T1 and M12-T1 split lesson).

**T0's hard constraint:** the M12 Insights reachability numbers are derived from the interaction **count**
and **`at`** values, never from `note`. T0 may therefore change `note` text **and nothing else** — same
per-person emission (Mira/Dario/Lena/PriyaNair/Sam 4, Nadia/Felix/PriyaRaman 3, Tomas 2), same `at`
arithmetic, same `type` cycle, same 90-day break. That keeps `monthlyInteractions = 7`,
`loggingStreak = 7`, balance `Close Friends 10 / Work 9 / Family 8 / New People 4`, the "3× more" takeaway
and all 9 cadence "Actual …" rows intact. **No existing test literal moves with it** — see D-M13-18's
last paragraph as corrected 2026-08-03.

---

## TASK SPLIT

| Task | Scope | Files | Gates |
|---|---|---|---|
| **T0** | Distinctive demo meeting-note text (the reachability blocker). `note` only — never `at`, count, `type`, or the window. | `src/data/seed.ts`, `src/data/seed.test.ts` | 4 |
| **T1** | D-M13-1: correct the `'search'` arm's comment to the ruling; both-`hideSensitive`-values tests with **opposite** outcomes. Arm body unchanged. | `src/data/sensitivity.ts`, `src/data/sensitivity.test.ts` | 4 |
| **T2** | `src/domain/search.ts` — `searchAll`/`search`/`chipRow`/`resultCountLabel`. **100% gate.** | `src/domain/search.ts`, `src/domain/search.test.ts` | 4 |
| **T3** | `getSearchData` loader. | `app/(app)/actions.ts`, `app/(app)/actions.test.ts` | 4 |
| **T4** | `SearchView` — input + chip row + result rows + count label + placeholder copy. | `src/search/SearchView.tsx`, `src/search/SearchView.test.tsx` | 4 |
| **T5** | The page (replaces the stub) + the Rule #7 composition test. | `app/(app)/search/page.tsx`, `app/(app)/search/page.test.tsx`, `src/search/search.composition.test.tsx` | **5** (+ `npm run build`) |

Gates, run from `social-calendar/`, captured to a file and quoted: `npx vitest run` · `npx tsc --noEmit`
(exit 0, ZERO lines) · `npx eslint .` (exit 0, ZERO lines) · `npx vitest run --coverage` (exit 0, ZERO
threshold ERROR lines; `src/domain/search.ts` = 100%) · `npm run build` for any task touching a
`route.ts`/`page.tsx` — that is **T5**.

---

## §14 COPY (verbatim — the view renders these exactly)

- h1: `Search`
- subtitle: `Free text across every person and section — “who was it that loves jazz?” · press / anywhere to jump here`
  — **the `/` clause is INCLUDED (controller-verified 2026-08-03, see the correction log): `src/shell/shortcuts.ts:3`
  maps `'/' → '/search'`, so the promise is true today.** `resolveShortcut` also returns `null` while
  `ctx.typing`, so `/` typed INTO the search input is a literal slash and does not re-navigate — T4 must
  not add its own key handler that would break that.
- input placeholder: `Try “jazz”, “Prague”, “cilantro”…`
- before typing: `Start typing — results update as you go. Sensitive sections stay out of results while hidden.`
- count label: D-M13-14.
- Curly quotes (`“ ” …`) are the prototype's, and are the literal characters used.

---

## RESIDUALS

**M13 owns / records:**
- **M13-N1** — `Everything` and `Notes` are reserved chip labels (D-M13-12); a user section titled
  exactly `Notes` collides with the notes chip. §14 defines the row this way; accepted, recorded.
- **M13-N2** — reveal-aware search (`revealed` honoured per section) is deliberately not built
  (D-M13-1). This **overrides the roadmap M13 User Test's "reveal that section /" branch**; combined with
  D-M13-2 (the "turn hiding off" branch is M14's), **neither branch of that "or" is performable by hand
  in M13**. Deliberate, fail-closed, and recorded rather than quoted around. Natural home: **M15**, where
  decryption makes a revealed-set meaningful.
- **M13-N3** — the "turn hiding off" User-Test half needs M14's §15.1 toggle (D-M13-2).
- **M13-N7 — the `'ai'` arm has the SAME unpinned quadrant M13-N4 just closed for `'digest'`. M14's.**
  Found by the whole-branch RE-review, after the sweep: `section.sensitive || revealed` on the `'ai'` arm
  survives all 2193 tests. `sensitivity.test.ts` pins all four *sensitive* quadrants for `'ai'` but runs
  its non-sensitive assertion only at `revealed: false` — exactly the gap M13-N4 named for digest.
  **Not fixed here, deliberately:** it is M10-owned code predating this milestone, it is inert (all three
  production call sites `aiFiling.ts:235/292/387` use the 4-arg form, so `revealed` defaults to `false`),
  and the surviving direction is **fail-closed** — `|| revealed` would send *less* to Gemini, never more.
  The dangerous direction (`&& !revealed`, reveal bypassing AI exclusion) IS pinned. It goes to **M14**
  because the ONE-fix-sweep rule is what bounds this loop: a finding that arrives *after* the sweep does
  not get a second sweep, or there is always one more. Same one-line `it.each` the digest arm just got.
- **M13-N8 — INFO: the exhaustiveness guard binds to a hand-maintained list, not to the switch.** The
  re-review proved it: adding a 12th member to *both* `schema.ts` and `HandledSectionInputType` makes the
  `search.ts` error vanish while the profile-layer `never` binds still fire. So a developer who "fixes"
  the compile error by appending to the list without adding a `case` reintroduces the silent gap. It
  still does its job — it forces a human into this file — but the guard's opening phrase slightly
  overstates ("guard for the switch"). Reword at leisure; no behaviour at stake.
- **M13-N5 — house-wide test-harness gap, recorded not fixed (T3 review).** The shared
  `appwrite.listDocuments` mock **ignores the `queries` argument entirely**, so a query-level narrowing
  (adding a `Query.limit` or `Query.equal` at a repo call site) is invisible to **every** loader suite in
  `actions.test.ts` — not just `getSearchData`'s. The repos own their own query tests, so this is not
  M13's to carry; recorded because it bounds what any loader test can prove.
- **M13-N6 — `account.get()` is unpinned in every loader suite (T3 review).** D-M13-17 states
  "read-only, no `account.get()`" as a contract line, and adding one to the loader body passes the whole
  suite. T3 closes it for `getSearchData` with one assertion; `getMapData`/`getCaptureData`/
  `getDigestData`/`getInsightsData` remain unpinned. Pre-existing and house-wide, not an M13 regression.
- **M13-N4 — RULED BY THE WHOLE-BRANCH SWEEP 2026-08-03: FIXED IN M13, test-only.** *(Original text
  below, kept for the record.)* The sweep confirmed the hole is real (`section.sensitive || revealed` in
  the `'digest'` arm leaves all 2191 tests green) and inert today (no production call site passes
  `revealed` to `'digest'`). It argued M15 is the WRONG home because M15 is the milestone that *rewrites
  this module's body* to perform real decryption — carrying an unpinned quadrant INTO the rewrite that
  makes it live is backwards; the pin must exist BEFORE the rewrite so the rewrite is protected by it.
  The sweep proposed M14. **The controller goes one better and closes it here:** M13 already modified
  `sensitivity.test.ts` (T1), the fix is test-only, the arm's BODY does not change, and every earlier
  "recorded, not fixed" residual in this milestone cost more later than it would have cost then. Scope
  risk is nil — pinning already-correct behaviour. **Original ruling, now superseded:** The `'digest'` arm has
  the identical `revealed`-quadrant hole D-M13-1 closes for `'search'`:
  `section.sensitive || revealed ? null : content` passes the full suite. It is an **M11** contract
  (D-M11-1) and an M11-owned test block, so T1 deliberately did not touch it — the per-task rule is that
  a task fixes its own arm. Unreachable in production today (no caller passes `revealed` to `'digest'`),
  but it becomes live the moment M15 makes `revealed` mean decryption. Recorded rather than silently
  fixed or silently ignored.

**Inherited, NOT M13's to fix:** the stale-`snoozedUntil`-survives-Mark-contacted bug (D-M12-9) and the
archived-people disagreement (F-NEW-1) are **M14** obligations (both need a `saveLog` write-path change;
neither is reachable on the seed). The ✦ "you met N days ago" digest row (D-M12-10) is deferred
indefinitely.

**Systemic (pre-existing, not M13 regressions):** **N4** (no `TZ` in `vitest.config.ts` — D-M13-9's badge
date inherits it; mitigated by midday-UTC fixtures). **N9** (`app/**` and the view dirs are not
coverage-gated → every UI/action oracle must be a real assertion proven by a guard-breaking mutation
captured to a file). **M11-T0-N3** (`scripts/setup-appwrite.ts` has no test, pre-existing since M0) —
**M13 adds nothing to it: search is read-only and provisions no attribute.**

**Standing warnings (still open):** `GEMINI_API_KEY` in `social-calendar/.env` is unrotated and
compromised (`.env` is gitignored; nothing in M13 calls Gemini) · `npm run setup:appwrite` is a
live-deploy WRITE hazard after M11; **M13 adds nothing to that backlog**.

---

## CORRECTION LOG

*(Every change to a decision above lands here, dated, in the same wave as the brief it feeds — including
corrections to the controller's own text. M11 needed ~7, M12 ~5; most were the controller's.)*

- **2026-08-03 — initial spec, D-M13-1 … D-M13-17.** Two rulings deliberately contradict a source: (a)
  `sensitivity.ts:39-42`'s comment predicting an unconditional `'search'` arm is **wrong** and T1
  corrects it (D-M13-1); (b) the prototype's name-only person matching **fails the roadmap User Test**
  and is not copied (D-M13-3). Both are recorded here so neither reads as an oversight.
- **2026-08-03 — controller correction to the controller's own text, before any dispatch (§14 COPY).**
  The first draft deferred the subtitle's `· press / anywhere to jump here` clause to T4 with a
  "verify, don't assume" instruction. That is the controller punting a one-grep question into a brief.
  Verified instead: `src/shell/shortcuts.ts:3` maps `'/' → '/search'`, so the clause is TRUE and is now
  ruled IN, with the `ctx.typing` guard noted so T4 does not add a competing key handler.
- **2026-08-03 — D-M13-18 and D-M13-19 added before the T0 dispatch (same-wave rule).** The first draft
  described T0 only as "distinctive note text", which would have made the implementer invent the
  selection mechanism and the phrase constraints — a contract decided inside a brief instead of the
  spec. D-M13-18 now pins the mechanism (the existing `type` modulo), the array size, and the five
  invariants. D-M13-19 was forced by a fact found while writing T0's brief: `seed.ts:335` already seeds a
  **capture** note containing `moved`, so "is the capture inbox searched?" had to be ruled rather than
  discovered by a reviewer looking at a `move` query. It is not.
- **2026-08-03 — D-M13-18 corrected AFTER T0's review: `DEMO_NOTES` is 7 entries, not 6. Both halves of
  this correction are the controller's own text.** (a) **The length.** I set 6, which is exactly
  `INTERACTION_TYPES.length`, and mandated the *identical* index expression for both — so `note` and
  `type` were perfectly correlated for all time, not just in this seed: `Message` was permanently bound
  to a note narrating an hour-long in-person conversation, `Letter` to "checked in", `Gift` to dinner.
  Those pairs are visible in the Timeline and in every M13 search result, so this is demo quality, not
  cosmetics. 7 is coprime with 6 and decorrelates them; any length > 4 keeps invariant 5. The T0
  reviewer raised this and correctly noted the implementer had no latitude — the brief pinned six exact
  phrases. Fixed by a follow-up commit, not by reopening the contract mid-flight. (b) **The `:782`
  clause.** The REACHABILITY section said the `note: 'Caught up.'` literal at `seed.test.ts:782` "must
  move with" T0, while D-M13-18 said the opposite. D-M13-18 was right — it is an input to
  `mockedInteractionsList.mockResolvedValue` in the partial-re-seed guard, never an assertion about
  planner output. The contradictory clause is deleted, and the line number is now recorded as both
  pre-T0 (`782`) and post-T0 (`842`) so a later brief cannot cite a stale one. Invariant 6 (pin the
  length, `as const`) is added in the same pass.
- **2026-08-03 — invariant 7 added after T0's RE-review: the length fix was the wrong fix, or rather only
  half of one.** Going 6 → 7 broke the permanent `type`↔`note` bijection (distinct pairs 6 → 11), which
  is what I claimed to be fixing. The re-review then measured what actually matters and found the
  *incongruity* had got **worse**, not better: rows whose note contradicts its own `type` went **14/31 →
  18/31**, and my own seventh phrase ("Short call while they were walking home") introduced a new
  contradiction the 6-entry array never had — `In person × "Short call"`, on three rows. The root cause
  is not the modulo at all: `type` and `note` are drawn independently, so **any** modality a phrase
  asserts eventually contradicts its row. Invariant 7 (channel-neutral phrasing, pinned by a curated
  word list) is the actual fix, and it is a property of the phrases, not of the array length. Recorded
  in full because the first correction looked like a fix, passed every gate, and was not one — the
  reviewer explicitly flagged that I was about to close the finding believing otherwise.
- **2026-08-03 — D-M13-1 amended after T1's review (three items; two are the controller's own text).**
  (a) **Test discipline tightened, and this is the substantive one.** D-M13-1's "every sensitivity
  assertion runs both values" was implemented only for the *sensitive* cases. The reviewer produced a
  surviving mutant — `section.sensitive === settings.hideSensitive` — that passes all 2059 tests at 100%
  statement AND branch coverage on `sensitivity.ts` while hiding **non-sensitive** content from search
  whenever the toggle is off. The non-sensitive assertions must run both values too. Written into the
  Test-consequence paragraph, because it is the sharpest available proof that coverage is not an oracle.
  (b) **Citation corrected.** Leg 3 credited D-M11-1's **"Reach"** paragraph with a quote that actually
  lives in its **"counter-argument that is genuinely strong, and why it loses"** paragraph (`:92-98` vs
  `:100`). Verified at source. The substance is untouched — the quote is real and says what leg 3 says
  it says — but the paragraph label was wrong, and it was wrong in the kickoff framing I inherited and
  propagated into both the spec and the code comment. An off-by-one-paragraph citation is exactly what a
  future reader re-derives from scratch. (c) **An unlisted overridden source, now listed.** The roadmap
  User Test's "reveal that section /" branch is closed by ignoring `revealed`, so together with D-M13-2
  neither branch of its "or" is performable in M13. This log names the sources the spec deliberately
  contradicts; this was a third, quoted around rather than named. Now named, in D-M13-1 and M13-N2.
- **2026-08-03 — D-M13-1 amended after T1's RE-review (Approved, three Low/Info findings).** (a) The
  `revealed` axis gets the same 2×2 discipline as `hideSensitive`: a second mutant family
  (`… || revealed`) survived the full suite because "revealed makes no difference" was pinned in only one
  quadrant. No live defect — but the same false comfort. (b) The `revealed = false` **default** is
  unpinned and the test named for it cannot fail (it asserts on `'search'`, which ignores `revealed`);
  pinned via `'profile'`, the only surface where the default is observable. Pre-existing, fixed in place
  because T1 already owns the file. (c) Two of my own overclaims corrected: "four independent 'while's"
  (§5.4 states the converse, not a *while* — the source count is right, the characterisation was not),
  and leg 2's D4 gloss, which still said "once the user has unhidden it" while the code comment had
  already been corrected to "individually revealed". The spec was lagging the code it governs.
  **M13-N4** records the identical `revealed` hole in the M11-owned `'digest'` arm, deliberately not
  fixed here, for the whole-branch sweep to rule on.
- **2026-08-03 — D-M13-16 gains a Test-consequence note after T2's review (Changes requested, 0
  implementation defects, 7 test-oracle gaps).** The reviewer applied **five simultaneous
  contract-violating mutations** to `search.ts` and the full 2142-test suite still passed at 100%
  statement and branch coverage — the third and most emphatic demonstration this milestone that the
  `src/domain/**` gate measures execution, not correctness. The generalizable gap is recorded in
  D-M13-16: identity fields (`personId`/`name`/`hue`) were asserted only on the Person row, so garbage
  on section and note rows went undetected — and since `src/search/**` is not coverage-gated, no later
  task would have caught it either. Also surfaced: `query.trim()` was unpinned (dropping it makes
  `' jazz '` return nothing against the real seed, with the whitespace-only test passing for the wrong
  reason), and `chipRow`'s ordering was unpinned even though **D-M13-11 already required both seed chip
  rows to be pinned** — that one is a defect in the T2 *brief*, which listed fewer tests than the spec
  demands. The spec was right and the brief was thin; the brief is what gets fixed.
- **2026-08-03 — D-M13-11 split after T2's fix wave: which test pins the ordering vs the seed rows.**
  The spec said "Both rows are pinned as tests" (the 9-chip and 11-chip real-seed chip rows); the T2 fix
  brief said "do not import the seed into a domain unit test, build synthetic fixtures". Both are
  reasonable and they conflict, and the fixer flagged it rather than silently choosing — correctly. Ruled:
  the ordering **property** belongs in `search.test.ts` with synthetic fixtures (a domain unit test must
  not depend on demo data), and the two **real-seed rows** belong in the **T5 composition test**, whose
  whole job is cross-boundary reality and which may build seed-derived data. T5 now owes that assertion.
  Recorded because without it those rows would be pinned nowhere — the controller checked them by hand
  this session, and a hand check is not a regression test.
- **2026-08-03 — D-M13-16 gains a FIXTURE rule after T2's re-review.** The re-review confirmed all seven
  original oracle gaps were closed by genuinely discriminating tests, then found the same class again in
  the fixtures themselves: a one-element collection proves "something resolved", never "the RIGHT thing
  resolved". Two live defects hid there — `circles[0]` instead of the `circleId` lookup (renders the
  wrong circle on every person row against the real 4-circle seed), and `logs[0].at` instead of each
  note's own `at` (renders one date on every meeting-note row). Both execute the correct line, so
  coverage cannot see either. The rule — **any keyed lookup needs ≥2 fixture members, and the assertion
  matches the non-first one** — is recorded in D-M13-16 because it binds T4 and T5 as much as T2.
  Also closed: the Person row's `hue`, which the previous wave's own rule named and the previous wave
  did not assert.
- **2026-08-03 — the FIXTURE rule GENERALIZED after T3's review, plus M13-N5/N6.** T3's production code
  was correct, but the reviewer found the T2 fixture trap wearing different clothes: **pass-through and
  ordering invariants**. A loader-side `sections.sort((a,b) => a.order - b.order || …)` — the loader
  duplicating D-M13-7's ordering rule, the exact cross-task seam its own doc comment promises it does
  not create — **survived the whole suite**, because the one multi-section fixture had both sections at
  `order: 0` with ascending `$id`s, making any wrong sort a no-op. `interactions` and `circles` never had
  more than one element anywhere, so two of the five collections had **no unfiltered/unsorted oracle at
  all**. The rule in D-M13-16 is now stated in its general form (a fixture must be able to *break* if the
  code is wrong) with both shapes spelled out, because it binds T4 and T5. Also recorded: **M13-N5** (the
  shared `listDocuments` mock ignores `queries`, so query-level narrowing is invisible to every loader
  suite) and **M13-N6** (`account.get()` unpinned house-wide; T3 closes it for `getSearchData` only).
- **2026-08-03 — the FIXTURE rule gains a THIRD shape after T4's review: "≥2 members" is necessary but
  not sufficient.** T4's production code was correct on every contract item (state split, `searchAll` +
  local cap, byte-exact §14 copy, no `/` handler, nothing re-implemented from the domain) — and nine
  mutants still survived, six of them the same family the rule already named. The new lesson: the T4
  fixture DID have two result rows and DID assert the second, yet `{r.badge}` → `{results[0].badge}`
  survived, because both rows carried the same badge; likewise `snippet` (both people had
  `city: 'Ostrava'`) and `hue` (never asserted at all, though the fixture set two distinguishable
  values). Members must differ in **the field under assertion**, not merely exist. Also caught: `circles`
  was `[]` in every fixture, so the view could stop forwarding the collection entirely and nothing
  noticed — the same defect one layer above the `circles[0]` bug this rule was written for, and the
  removed-because-unused `circleFx` helper was the tell. Recorded as shape 2 in D-M13-16 because it
  binds T5 and every later milestone.
- **2026-08-03 — FIXTURE shape 3 extended to every layer after T5's review.** T5's production code was
  correct on every contract item (per-effect guard, `logNonce`, the `interactions`→`logs` rename, no
  scope, no churning key, Rule #8 error state) and the reviewer independently confirmed the controller's
  five-gate run and the shared-`useRef` kill. Yet four mutants survived the full 2187-test suite, three
  of them live user-visible bugs: `sections={[]}` (every section result vanishes and the chip row
  collapses to `['Everything','Notes']` — the whole `jazz` User Test returns nothing), `circles={[]}`
  (person snippets degrade to a leading `· Prague`), and `settings={null}` (a user with
  `hideSensitive: false` permanently loses the `Triggers`/`Health` chips). All three because every page
  fixture set those props to `[]`/`null`. This is the **third** appearance of the circles-shaped defect
  alone (T2 `circles[0]`, T4 `circles: []`, T5 `circles={[]}`), each one layer higher than the last. The
  rule now says explicitly that a prop forwarded to a child is a pass-through like any other.
- **2026-08-03 — WHOLE-BRANCH SWEEP: Approved for merge, 6 findings, none blocking.** The sweep traced
  the roadmap User Test end-to-end against the real seed through the real composed code, audited
  D-M13-1 / D-M13-2 / D-M13-3 / D-M13-19 against `WORKFLOWS.md` at source (all four upheld — it verified
  every cited line number itself, including that D-M11-1's quote really does live in the
  "counter-argument" paragraph), fired **21 cross-boundary mutants (20 killed)**, and reproduced every
  controller number. Rulings made here:
  - **M13-N4 → fixed in M13, test-only** (see the residual entry). The sweep's ordering argument is
    decisive: the pin must exist BEFORE M15 rewrites the module body that makes `revealed` live.
  - **F4 — exhaustiveness guard added to `sectionMatches`.** D-M13-10 calls it "the exhaustive 11-member
    walk", and it is *today* — but with no `default:` and no `never` assertion, a 12th `SectionInput`
    member added in M14+ would become silently unsearchable with no compile error and no failing test.
    Closed with a **type-level** assertion (zero runtime branch), because a `default:` clause would be
    unreachable code and would break the 100% `src/domain/**` gate.
  - **F5 — the composition test's `move` step tightened** from `rows.length > 0` to the exact count and
    distinct badge dates. Steps 1/2/4 already pinned exact counts; step 3 was the outlier.
  - **F3 / F6 — documented, not changed.** `search()` (the capped export) has no production consumer:
    the view calls `searchAll` and applies the cap itself so `resultCountLabel` sees the true total
    (D-M13-16), which is correct — `search()` is a contract surface, now labelled as one. And a section
    with `title: ''` is skipped by `chipRow` but its content IS searchable under `Everything`; that
    asymmetry is intended (§14 matches "all section content") and is now stated rather than looking
    accidental.
  - **F1 — PROCEDURAL, and it binds every future milestone.** The sweep inherited a working tree with an
    uncommitted leftover mutation in `src/domain/search.ts` (a `fields` k/v fold) — killed by the suite,
    so the *working copy* was red while the *commit* was green. The controller's own five-gate run at
    `674704f` had shown 2191/2191, and re-verification after the sweep confirms the commit is clean and
    the `fields` logic intact, so no committed artefact was ever affected. The lesson stands regardless:
    **every mutation harness must assert `git status --porcelain` is empty after EACH restore, not only
    at the end** — a string-replace restore whose target is not unique fails silently. Added to the
    standing protocol. **Strengthened after the re-review, which hit this failure twice more and caught
    it both times only via that assertion: also assert the restore string is UNIQUE *before* mutating.**
    Uniqueness-first prevents the failure; the per-restore `git status` only detects it.
