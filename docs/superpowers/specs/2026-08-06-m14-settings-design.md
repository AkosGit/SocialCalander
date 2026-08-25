# M14 — Settings, privacy & data portability — design spec

**Date:** 2026-08-06 · **Branch:** `build/social-calendar-m14` · **Base:** `main` @ `f97d36c` (the M13
FF-merge head).

**Authoritative for every contract decision below (D-M14-0 … D-M14-28).** Where this file and any
brief, handoff, comment or report disagree, this file wins — and any contract change is amended HERE,
in the same wave, before the dispatch that depends on it, with a dated entry in the Correction Log.

## Sources

- Roadmap: `docs/superpowers/plans/2026-07-23-social-calendar-v1.md` §"Milestone 14" + the
  "Milestone Rules (apply to EVERY milestone)" block.
- Spec source: `WORKFLOWS.md` §15 (§15.1 toggles, §15.2 portability, §15.3 delete a person), §16
  (the sensitivity model), §21 **D2, D4, D8, D10, D11** (+ the carried §18.9 reset recommendation).
- Prior contracts reused: M11 `2026-07-31-m11-digest-design.md` (**D-M11-7** — one form, one row, one
  narrowed patch; the action returns the SERVER's doc, never the optimistic patch), M12
  `2026-08-01-m12-insights-design.md` (**D-M12-13** introGraph fail-closed), M13
  `2026-08-03-m13-search-design.md` (**D-M13-1** the `'search'` sensitivity arm, **D-M13-2** the
  write path M14 owes, **D-M13-16** the three-shape FIXTURE rule).
- Prototype: `neumorphism-design-spec-pages/project/Social Calendar.dc.html` L1117–1150 (the Privacy
  page body) and L2281–2292 (`settingDefs`, the four toggle rows).

## Controller-verified baseline (re-run this session on `main` @ `f97d36c`, not taken from any report)

`npx vitest run` → **2193 passed / 125 files**, exit 0 · `npx tsc --noEmit` → exit 0, **0 output
lines** · `npx eslint .` → exit 0, **0 output lines** · `npx vitest run --coverage` → exit 0, **0
ERROR lines** · `npm run build` → exit 0, "✓ Compiled successfully", `○ /settings`, `○ /search`,
`○ /insights` all present, `ƒ /api/ai/propose` + `ƒ Proxy (Middleware)` intact. Tree clean.

---

## WHAT EXISTS TODAY (each verified against source at spec time, 2026-08-06)

- `app/(app)/settings/page.tsx` is a **3-line stub**: `ViewShell title="Privacy"` wrapping
  `<LoadDemoDataButton />`. The h1 reads **"Privacy"** (matches the prototype's L1119), not "Settings".
- `src/data/repositories/settingsRepo.ts` — `SettingsPatch` is narrowed to `'ai' | 'digestDay' |
  'digestTime' | 'digestDates' | 'digestOverdue' | 'digestLife' | 'digestThreads'`. `appLock`,
  `e2eSync`, `hideSensitive`, `userTimezone` are unrepresentable in every write path today.
- `setAiEnabled` (`actions.ts:898`) and `setDigestConfig` (`actions.ts:958`) are the two settings-write
  precedents; both refuse over a missing settings row with their own copy, both return the server doc.
- `src/data/sensitivity.ts` — all four arms settled; `'search'` is the conditional one (D-M13-1).
- `src/domain/events.ts::toICS(events, people, now)` (M5) + `src/calendar/downloadICS.ts` (the one
  Blob/anchor dance) already exist. `CalendarView.tsx:113` is their only caller.
- `peopleRepo` has `archived: boolean`, `viaId?`, `met?` on `PersonDoc`. **No `remove` method exists
  on `peopleRepo`, `interactionsRepo` or `giftHistoryRepo`**; `sections`/`events`/`tasks`/`gifts`/
  `captureNotes`/`circles`/`taskLists` all have one.
- `introGraph` (`src/domain/insights.ts:172`) **fail-closes** on an unresolved or archived `viaId`.
- `collect` (`src/domain/events.ts:38`) filters through `scopeIds`, which excludes archived people —
  so the digest 🎂 card and the whole calendar are already archive-correct. `lifeEvents` and
  `stillOpen` (`src/domain/digest.ts:92,111`) are **not** (see D-M14-14).
- `saveLog` (`actions.ts:320`) writes `lastContactAt` only — it never clears `snoozedUntil`
  (D-M12-9).
- The only existing import UI (M3's section library, `importTemplatesAction`) is a **paste**, not a
  file picker. M14's file picker is new code, not a variation on something already tested.

---

## REACHABILITY (Rule #2) — traced against the real seed BEFORE the first dispatch

Every step of the roadmap's M14 User Test, checked against `src/data/seed.ts` at spec time:

| User-Test step | Reachable? |
|---|---|
| Hide sensitive **off** → Triggers shows without a tap + becomes searchable | ⚠ **needs BOTH the write path (T1) and D-M14-25 (T9)** — corrected 2026-08-06 after the T1 review. Lena Marchetti's `Triggers` (`sensitive: true`) and Priya Nair's `Health` are seeded, and search's half genuinely works off the toggle. But the **profile half does not read settings at all**: `app/(app)/profile/[id]/page.tsx:110` passes a hard-coded `settings={{ hideSensitive: true }}` and `getProfileData` never touches `settingsRepo`. Turning the toggle off would change search and leave Lena's Triggers still needing a tap. **T9 owns this.** |
| **Export everything (.md)** | ✅ — 9 people, **11** seeded sections across 4 people, **6** templates, 31 interactions. |
| **Import a small `.vcf`** | ❌ **EMPTY BY CONSTRUCTION** — `find . -name '*.vcf' -o -name '*.ics'` (excluding `node_modules`) returns nothing. **This is T0.** |
| **Archive** a demo person | ✅ |
| **Hard delete** another → "introduced by a removed contact" | ✅ — re-verified in `seed.ts`: Priya Nair `via` Lena Marchetti (`:114`), Felix Brandt `via` Nadia Osei (`:119`), Sam Whitaker `via` Priya Nair (`:124`). Hard-deleting Lena, Nadia **or** Priya Nair exercises the tombstone; **Priya Nair is both an introducee and an introducer**, so she is the sharpest single case. |
| **Reset demo data** | ✅ |

### D-M14-0 — the T0 fixture IS the User Test

The committed sample files are designed to exercise every D11 outcome against the **real seed**, not
to be plausible filler. Deliberate contents (see D-M14-9/D-M14-10 for the predicate they exercise):

| Sample contact | Against the seed | Outcome it proves |
|---|---|---|
| `Sam Whitaker` (BDAY 1991-05-02, EMAIL, TEL, ORG, ADR city) | seeded with `bday: ''`, `city: ''`, `country: ''`, **`addr: ''`** (`seed.ts:121-125`) | **merge** — fill-empty-only fills `bday`/`city`/`country`/**`addr`**, and EMAIL/TEL/ORG generate the **Contact** section |
| `Lena Marchetti` (BDAY 1994-03-14 — exact match; ADR `Via Nazionale 12` / `Rome` / `Italy`) | seeded `bday: '1994-03-14'`, `city: 'Milan'`, `country: 'Italy'`, `addr: 'Viale Corsica 12, Milan'` | **merge with TWO flagged CONFLICTS** — `city` (`Milan` vs `Rome`) **and `addr`** (`Viale Corsica 12, Milan` vs `Via Nazionale 12, Rome`); `country` is equal, so it is silence, not a conflict. Nothing is overwritten. (Corrected 2026-08-08, wave 32 — this row named `city` alone, which is the **same defect wave 21 fixed in the row directly above it**, one row lower and undetected for eleven waves.) |
| `Mira Kovan` (BDAY 1961-07-18, no EMAIL/TEL/ORG, city `Graz`) | seeded identically | **skip** — matched, nothing empty to fill, no conflict |
| `Johan Reyes` (BDAY 1987-10-05, EMAIL, TEL, ORG) | no such person | **create** + Contact section |

A fifth entry, `Priya` (given name only, no BDAY), is **deliberately excluded** — a bare first name is
not a `FN` a real exporter emits, and D-M14-10's ambiguity rule is proven by unit test, not by the
fixture. Do not add it to make a point the fixture cannot carry.

---

## DECISIONS

### D-M14-1 — `SettingsPatch` widens by exactly one field: `hideSensitive`

The patch type becomes `'ai' | 'hideSensitive' | 'digestDay' | 'digestTime' | 'digestDates' |
'digestOverdue' | 'digestLife' | 'digestThreads'`. `appLock`, `e2eSync` and `userTimezone` stay
**unrepresentable** (D-M14-2/D-M14-3 say why), so D-M11-7's "the digest form cannot touch unrelated
fields" property survives: it is a wider type, still not an open one. **One patch type, not a second
narrowed one per form** — a second type would have to be a subset of the same seven-plus-one keys and
buys nothing that a compile error over `appLock` does not already buy.

### D-M14-2 — App lock is NOT writable in M14; it is a disclosed, non-interactive row

`appLock` is WebAuthn / device passcode (D2), and D2's mechanism ships in **M16**. A live switch that
persists a flag nothing enforces is a false security claim on the one page whose whole purpose is
being trustworthy (§15's framing copy). M14 renders the row with §15.1's label and description plus a
**"Coming with the installable app"** note and **no toggle control** — an honest disabled state, not a
dead switch. `appLock` stays out of `SettingsPatch` so writing it is a compile error.

### D-M14-3 — E2E sync is NOT writable in M14; the row carries D4's corrected copy

§15.1's E2E copy ("the vendor cannot read your content") is flagged **factually false** under the
server-authoritative model (D3) by §15.1 itself and corrected by D4 to content-only tiered E2E, which
ships in **M15**. Same treatment as D-M14-2: non-interactive row, no toggle, and the description is
**D4's corrected sentence, not §15.1's original** — *"Sensitive-section content will be encrypted on
this device; dates stay readable so your calendar, reminders and digest keep working."* — plus the
same "Coming with encryption" note. Shipping §15.1's original copy verbatim would ship a false claim.

### D-M14-4 — the two writable toggles are `hideSensitive` and `ai`, through ONE action

`setPrivacySettings(patch: SettingsPatch)` in `app/(app)/actions.ts`, modelled line-for-line on
`setDigestConfig` (D-M11-7): reads the row, refuses over `settings === null` with its own copy
(*"Your account settings are missing, so this setting could not be changed."*), writes through
`settingsRepo.update`, and **returns the SERVER's `updated` doc**, never the patch. The AI row calls
this same action, not `setAiEnabled` — but **`setAiEnabled` is NOT deleted**: `CaptureView` is its
caller and is not in M14's diff. Two callers, one row, no shared state — accepted duplication, ruled
here so a reviewer does not churn on it.

### D-M14-5 — the settings page load: `getSettingsData()` returns `{ settings, people, circles, sections, events, interactions }`

**Widened 2026-08-08, wave 45, after the T7 implementer found the gap and flagged it rather than
inventing an answer.** D-M14-19 requires the hard-delete confirm to name **the counts being
destroyed** (*"Delete Priya Nair, 2 sections, 4 logged interactions and 1 event?"*), and the original
`{ settings, people, circles }` contains none of those collections — so the requirement had **no data
source**. The implementer built `SettingsView` to take `sections`, `events` and `interactions` as
plain data props and proposed T8 source them from the existing `getCalendarData` and
`getInsightsData`. **The seam is right and T7's delivered code stands unchanged; the sourcing is
ruled here instead**, because those two loaders would re-fetch `people` twice and `circles` twice on
top of `getSettingsData`.

**Ruled: `getSettingsData` gains `sections`, `events` and `interactions` in its existing
`Promise.all`** — one loader, one round of reads, no duplicate fetches, and the page keeps owning its
load. **T8's file set widens to include `app/(app)/actions.ts`.** The cost is recorded rather than
hidden: the settings page now reads three more collections at load. That is the same shape every other
page in this app already has (`getCalendarData` reads four, `getInsightsData` three), and the
alternative — a per-person on-demand counts action — buys less than it costs, since the panel needs
the numbers the moment a person is selected and the app has no other on-demand count anywhere.

Read-only, one `Promise.all`, no `account.get()` — the `getMapData`/`getDigestData`/`getSearchData`
precedent. `settings: null` passes through as-is (the `SeedNotice` state); the view falls back to a
read-only literal exactly as `DigestView`'s `FALLBACK_SETTINGS` does, and a write against it surfaces
the action's own missing-row error. `people`+`circles` feed the archive / hard-delete picker (§15.3).
The **vault is NOT loaded here** — export is on-demand (D-M14-6), because shipping every section of
every person to the client on every Settings visit is a cost the page does not need to pay.

### D-M14-6 — export runs on the SERVER, on demand, and returns a string

`exportVaultAction()` reads, in one `Promise.all`, exactly what the Markdown snapshot renders —
**people, circles, sections, templates** — and returns `{ markdown: string }` from
`exportMarkdown(vault)`. (Corrected 2026-08-06, before the T2 dispatch: the first draft of this
decision said "the whole vault … interactions, events, tasks, taskLists, captureNotes, gifts,
giftHistory". Nothing in §15.2 or the roadmap's task line — *"every person/section/input + embedded
templates JSON"* — renders any of those, and D-M14-8's frozen shape has no place to put them, so
reading them would be six unused round-trips. `circles` is in because a person's line prints its
circle NAME. If a later milestone wants interactions in the export, that is a D-M14-8 shape change
first.) `exportCalendarAction()` returns
`{ ics: string }` from `collect(…, EVERYONE)` + `toICS`. Both are pure-domain calls over a
server-side read; the client only ever holds the finished string. Same shape for both buttons, so the
modal and the download path are one mechanism.

**The export modal is a T7 OBLIGATION, spelled out here (added 2026-08-09, wave 46, after the T7
review).** The requirement existed — the TASK PLAN's T7 row says *"portability panel + **export modal**
+ import preview modal"*, D-M14-7 fixes the modal's copy verbatim, and the paragraph above calls it
"one mechanism" — but it was reachable only from a decision about `exportMarkdown`'s **content**, so
the T7 brief omitted D-M14-7 entirely and T7 shipped two buttons that download on the first click.
Stated as an obligation where the export mechanism lives:

- **Both export buttons route through ONE modal component**, and `downloadFile` is called **only from
  the modal's confirm** — never from the button's own click. That is what "one mechanism" means.
- **The `.md` modal carries D-M14-7's sentence VERBATIM**: *"This file contains everything, including
  sections you marked sensitive. Treat it like the notebook it is."* This is the whole point: the
  export deliberately includes sensitive content (D-M14-7), on the one page whose subject is
  trustworthiness, so the user is told before the bytes leave.
- **The `.ics` modal carries its own sentence**, because the `.md`'s would be false of it — an iCal
  export carries events, not section content: *"Every person's events — their titles and dates — go
  into this file."* The two copies **differ**, which is also the oracle: a single hard-coded string
  cannot satisfy both assertions (D-M13-16 shape 2, at the copy level).
- Oracles: the `.md` copy renders verbatim; the `.ics` copy renders and is **different**; and
  `downloadFile` is **not called** while the modal is open and unconfirmed — a mutant that fires the
  download from the button must die.
- **The modal's OPEN STATE is itself a pinned property** (added 2026-08-09, wave 47, after the fix
  wave's re-review): it is **closed before the first click**, and **closed again after a successful
  confirm**. Both were measured surviving the whole suite — a mutant that renders the modal
  unconditionally puts a permanently-open disclosure over the whole Privacy page from first paint, and
  a mutant that drops the close-on-success leaves it up over the page after the file has downloaded.
  The oracle list above was complete for the three things it named and silent on the surface's
  lifecycle; **a disclosure whose open state is unpinned is not a disclosure.** Note the shape that
  hides this: the modal component's own `if (!open) return null` **is** tested, but `open` is a
  literal `true` at its only call site, so the tested guard can never fire in production and the guard
  that actually runs is the caller's.
- **The backdrop is a live close affordance on every modal M14 ships, and it is pinned** (added
  2026-08-09, wave 48, after the closing review). `src/ui/Modal.tsx:7` wires the backdrop's `onClick`
  to the `onClose` prop, so that prop is the affordance's **only** consumer: passing `() => {}` makes
  clicking outside the modal do nothing, and it was measured surviving the whole suite on **both** the
  export modal and the import preview modal. Wave 47 pinned the modal's open state before the first
  click and after a successful confirm, and the button-`Cancel` path was already pinned — the backdrop
  is a **third** close affordance this document had been silent on, which is why nothing caught it.
  Ruled rather than left implicit: it works, and one assertion per modal says so.
- **The in-flight state is pinned at the WIRING, not only in the component.** `pending` disables both
  the modal's buttons; a unit test that renders the modal with `pending` directly pins the component
  and **cannot see whether the panel ever passes a `true`**. The oracle must hold the export action's
  promise open and observe the disabled buttons through the panel.
  **Corrected 2026-08-09, wave 49, after the twelfth dissent.** This bullet originally also said
  *"`confirmExport`'s `if (pending) return` prevents a double submit"* and implied the same oracle
  pins it. **It does not, and the guard is not reachable by any click.** The implementer built the
  oracle exactly as specified, measured the guard's removal **surviving** all 11 168 tests, and
  reported it rather than contorting a fixture: both `Export` and `Cancel` are `disabled={pending}`,
  `NeuButton` renders a genuine native `<button disabled>`, and a disabled button's click never reaches
  the handler.

  **Sharpened 2026-08-09, wave 50, by the final review's two-sided probe — the guard is not defence in
  depth, it is INERT.** React here is **19.2.4**, whose sync-lane updates flush in a *microtask*, so the
  double-click race wave 49 did not name **is real in principle**: two dispatches inside one task both
  enter `confirmExport` before the re-render. Measured — and this is the part no one had checked —
  **the guard does not help there either.** It reads `exportPending` out of the **stale render
  closure**, evaluates `false` both times, and `onExportVault` is called **twice, byte-identically to
  when the guard is deleted**. So in the only window where a double submit is physically possible the
  guard does nothing, and in every other case the click never arrives. **Ruled: it stays, unpinned, as
  a recorded residual** — but as *unreachable **and** inert*, so no future reader treats it as a
  double-submit protection that exists. A test that forced a click through a disabled control would be
  pinning a state the UI cannot produce.
  **Two corrections to wave 49's own reasoning, both from the same probe.** (a) The filter that drops
  the click is **React DOM's disabled-interactive-element filter, not jsdom's**: a raw
  `new MouseEvent('click', { bubbles: true })` dispatched at the disabled button *is* dispatched by
  jsdom and *does* bubble to React's delegated root listener, and `onClick` still does not run — so the
  behaviour is **more** robust than wave 49 claimed, and its "a real-browser divergence from jsdom"
  falsifier is the wrong one and is retired in favour of *"React DOM changing its disabled-element
  event filter"*. (b) The same dead guard exists in **four more panels** — house-wide, not a T7 fact. **The pattern, for the third time in four waves: a sentence in this document
  asserted what an oracle would pin without anyone having measured it.**

### D-M14-7 — `exportMarkdown` INCLUDES sensitive content, explicitly marked

§15.2 promises a **complete, re-importable, human-readable** snapshot; an export that silently drops
Lena's Triggers is neither complete nor honest, and "no lock-in" is the section's entire claim. So:
sensitive sections are exported **with their content**, preceded by a `> ⚠ Sensitive — this section's
content is included below.` blockquote line, and the export modal's own copy states it up front
(*"This file contains everything, including sections you marked sensitive. Treat it like the
notebook it is."*). No `SensitiveContentGateway` call on this path: export is not a surface with a
policy, it is the user taking their own data out — the gateway's four surfaces stay four.

**M15 inherits this**: once content is client-encrypted (D4), the export must be produced
client-side, post-decryption, or it will emit ciphertext. Recorded here so M15 does not discover it.

### D-M14-8 — the export's Markdown shape (frozen — T2 owns it, T3/T4 read it back)

```
# Social Calendar export
_Exported 2026-08-06T12:00:00.000Z · 9 people · 11 sections · 6 templates_

## Mira Kovan
- Circle: Family
- City: Graz, Austria
- Birthday: 1961-07-18
- Cadence: every 1 week
- Last contact: 2026-07-09T12:00:00.000Z
- Introduced by: Lena Marchetti (Ceramics class · 2021)     ← omitted entirely when absent

### Likes
_Tags_ **Likes**: jazz vinyl, negronis

### Triggers
> ⚠ Sensitive — this section's content is included below.
_Bullets_ **Triggers**: Being rushed / Loud restaurants

## Section templates
```json
[ … the full SectionTemplate[] … ]
```
```

Rules: a person with no sections emits its header and its fields and nothing else; an input renders
as ``_{Type}_ **{label}**: {value}`` with a per-type value formatter (tags/bullets join, fields as
`k=v`, location as its `place`, link as `text (url)`, toggle as `Yes`/`No`, rating as `n/max`, empty
string values render as `—`); **archived people are included** and marked `- Archived: yes` (an
export that loses archived people is not an export). Person order = input order; section order =
`order` then `$id` (the D-M13-7 tiebreak shape, so the file is byte-stable across two exports of the
same vault).

### D-M14-9 — the import matching predicate (D11)

An incoming contact matches an existing person when **`normName(incoming) === normName(existing)`**
(trim + collapse inner whitespace + case-fold) **AND** their birthdays are *compatible*: equal, or
**either side empty**. Birthday is a confirmer, never a requirement — `Sam Whitaker` has no seeded
birthday and must still match. Where the vCard carries EMAIL/TEL, an incoming contact ALSO matches an
existing person whose generated Contact section already holds that exact email or phone, even if the
names differ (D11's "plus vCard email/phone").

### D-M14-10 — ambiguity is a SKIP, never a guess (D15's house rule)

Two or more existing people matching one incoming contact → outcome `skip` with reason
`ambiguous`, listing the candidate names in the preview. Nothing is written. Equally: two incoming
contacts matching the SAME existing person → the first (file order) is planned, the second is
`skip`/`ambiguous`. Never merge both into one person, never pick "the better match".

### D-M14-11 — the plan is data, and the write path re-derives nothing

`applyImportAction(plan)` writes **exactly what the plan says** — it does not re-match, re-parse or
re-decide. The preview the user approved and the writes that happen are the same object. A row whose
`personId` no longer resolves at write time is reported as failed, not silently re-matched.

**The plan shape below REPLACES the one this decision froze originally** (rewritten 2026-08-08, wave
21, before the T4 dispatch — the original did not survive contact with the repo, and the four defects
are recorded in the Correction Log). It is not an extension: `SectionTemplateShape` **never existed in
this repo** and is deleted from this spec; `contactSection: X | null` could express only one of the
two branches D-M14-13 requires; and the iCal arm had **no representation in the plan at all**, which
made D-M14-27's own T3/T4 boundary sentence unimplementable.

```ts
export interface ImportInput { contacts: IncomingContact[]; events: IncomingEvent[] }

// NOT T2's VaultSnapshot: this needs `events` (for the duplicate rule below) and needs neither
// `templates` nor `exportedAt`. Widening VaultSnapshot to serve both would make the export's input
// carry fields it never reads.
export interface ImportVault {
  people: PersonDoc[]; circles: CircleDoc[]; sections: SectionDoc[]; events: EventDoc[]
}

// A closed vocabulary, because T7 RENDERS these. Free text is not a contract.
export type SkipReason =
  | 'ambiguous' | 'nothing to import' | 'no separator' | 'no match'
  | 'ambiguous first name' | 'duplicate'

export type FillableField = 'bday' | 'city' | 'country' | 'addr'
export interface FieldFill { field: FillableField; value: string }
export interface FieldConflict { field: FillableField; mine: string; theirs: string }
// The Contact section's conflicts are keyed by PAIR KEY, not by a person field, and T7 renders the
// two in different places — so they get their own type rather than widening FieldConflict['field']
// into a union of a closed set and an open string.
export interface PairConflict { k: string; mine: string; theirs: string }

// D-M14-13 has TWO branches and the plan must carry both, as data the write path replays verbatim.
// `FieldPair` is `src/data/schema.ts:75` — `{ k: string; v: string }`, the same type `SectionInput`'s
// 'fields' variant already carries. (Citation added wave 31; this decision used the name unqualified.)
export type ContactSectionPlan =
  | { op: 'create'; title: 'Contact'; description: string; sensitive: false; order: number; pairs: FieldPair[] }
  | { op: 'fill'; sectionId: string; inputIndex: number; pairs: FieldPair[]; conflicts: PairConflict[] }
  | null

export interface ContactRow {
  kind: 'create' | 'merge' | 'skip'
  sourceName: string
  personId: string          // '' for create and for skip
  circleId: string          // create only; '' otherwise — D-M14-12's New-People-else-first rule
  fills: FieldFill[]
  conflicts: FieldConflict[]
  contactSection: ContactSectionPlan
  reason: SkipReason | ''   // '' when kind !== 'skip'
  candidates: string[]      // D-M14-10 requires the ambiguous candidates be SHOWN; [] otherwise
}

export interface EventRow {
  kind: 'create' | 'skip'
  sourceSummary: string     // `${firstName} — ${title}` as reconstructed, for the preview
  personId: string          // '' for skip
  title: string
  date: string
  reason: SkipReason | ''
}

export interface ImportPlan {
  rows: ContactRow[]
  events: EventRow[]
  counts: { create: number; merge: number; skip: number }  // over rows AND events, combined
  // NO `warnings` field — removed 2026-08-08, wave 31. See below.
}

export function planImport(incoming: ImportInput, vault: ImportVault): ImportPlan
```

`planImport` is **pure** and lives in `src/domain/portability.ts`. Its signature is
`(incoming, vault)` — **never `(files, vault)`**, which this decision's own prose said until wave 21
even though D-M14-27 settled it before the T3 dispatch. It takes already-parsed data so a parse
failure cannot masquerade as a merge outcome.

**It covers contacts and events, and NOT templates.** The JSON arm has no vault-relative decision to
make: D-M14-24/D-M14-28 route section templates straight to `importTemplatesAction` /
`sectionTemplatesRepo.createMany`. Stated so T4 does not build it and T7 does not look for it.

**`counts` spans rows AND events**, because it is the preview's summary of the whole import; T7 must
never re-derive it. Event rows have no `merge`.

**`ImportPlan` has NO `warnings` field** (removed 2026-08-08, wave 31, after the T4 implementer
reported that nothing in D-M14-9…13 ever populates it). It had **no producer**: parse warnings belong
to T3's `ParseResult` per arm, which T7 renders separately, and no rule here generates a plan-level
warning. Leaving it would be worse than cosmetic — a field that is `[]` in every test is untestable by
construction (D-M13-16 shape 3), and it is an active trap for T7, whose author could render
`plan.warnings`, believe warnings were covered, and silently drop every parse warning the file
produced. **T7 renders `ParseResult.warnings` from each arm AND the plan's rows; there is no third
place.**

**What "T7 renders the plan's rows" MEANS, spelled out (added 2026-08-09, wave 46, after the T7
review).** The `PairConflict` comment above says *"T7 renders the two in different places"* — but it
says it as a **justification for a type**, inside a code block, and nothing restated it as an
obligation. T7 shipped a `ContactRowLine` that reads `fills`, `conflicts`, `reason` and `candidates`
and **never reads `contactSection` or `kind`**. Two consequences, both live:

- A matched person whose four `FillableField`s already agree but whose vCard carries a new
  EMAIL/TEL/ORG plans `{ kind: 'merge', fills: [], conflicts: [], contactSection: {…} }` — exactly the
  row wave 31 added the `contactSection === null` term to `'nothing to import'` in order to **preserve**
  — and renders as a **bare name**. The user approves a section create-or-fill they were never shown.
  Reachable from the shipped `public/samples/contacts-sample.vcf` (Sam Whitaker).
- `create` and `merge` rows render **identically**, so the counts line says "2 to create, 1 to merge"
  and nothing says which row is which — the one thing D-M14-9…12's entire matching apparatus decides.

Ruled, as T7 obligations: **every field of `ContactRow` that carries a decision is rendered.**
`kind` per contact row and per event row; `contactSection` in **both** its `op` arms (`'create'` → the
section being added and its pairs; `'fill'` → the pairs being filled into the existing section); and
`PairConflict[]` on the Contact-section line, **separately from** the person-field `FieldConflict[]`
line — which is the "two different places" the type comment always meant. `personId` and `circleId`
are internal wiring and need no rendering.

**But "needs no rendering" is not "needs no oracle" (added 2026-08-09, wave 47, after the fix wave's
re-review).** Wave 46 exempted `circleId` from the preview in one clause and never assigned it an
oracle anywhere else, so the exemption silently made it unobservable **end to end**: `circleId` is the
entire output of D-M14-12's "New People, else the first circle" rule, nothing renders it, and emptying
`circles` at the composition point was measured surviving all 11 152 tests — every created person
would land in no circle at all, with a green suite. **Twenty-sixth instance of this milestone's
signature shape, and it arrived inside the correction written for the twenty-fifth.**

**Ruled: the rendering exemption stands and the oracle moves, rather than the preview gaining a
circle line.** `circleId`'s oracle lives on **`onApplyImport`'s argument** — the plan handed to the
apply action is asserted to carry the expected `circleId`, over a `circles` fixture with **≥2 members
in which `New People` is NOT first**, so "picked the rule's circle" and "picked `circles[0]`" are
distinguishable. (The alternative — naming the destination circle on every `create` row — was
considered and rejected: it is a new user-facing copy contract with no source in §15, and the
observability hole is fully closed by an assertion on data the view already hands over.) **The general
rule: when a decision is exempted from rendering, the same wave names where its oracle lives.**

Fixtures: a non-null `contactSection` in **each** arm, a non-empty `conflicts: PairConflict[]`, and a
plan carrying one `create` row and one `merge` row whose other detail is **identical**, so the kind
label is the only discriminator that can satisfy the assertion.

**`'nothing to import'` accounts for the Contact section too** (ruled 2026-08-08, wave 31 — the T4
implementer found this and flagged it rather than silently choosing, and it is right). D-M14-12's
sentence is scoped to the four person `FillableField`s, so read literally a matched person whose
`bday`/`city`/`country`/`addr` all already agree, but whose vCard carries a **new email, phone or
org**, is marked `'nothing to import'` — and the Contact-section plan computed for them is **silently
discarded**. That is real data loss on the arm this milestone exists to ship, and it contradicts
§15.2's no-lock-in claim. **A row is `'nothing to import'` only when it has zero fills, zero conflicts,
AND no Contact-section contribution.** Sixteenth instance of the milestone's signature shape: a clause
scoped to the fields in front of the author while its reason — *"there is nothing to do for this
person"* — covered the whole row.

**The second matching arm is PAIR-KEY-SPECIFIC** (ruled 2026-08-08, wave 31; D-M14-9 said "that exact
email or phone" without saying whether the stored pair's key matters). An incoming **email** matches
only a stored `'Email'` pair, and an incoming **phone** only a stored `'Phone'` pair — never each
other. D-M14-13 labels every generated pair by its field, so cross-key matching would mean treating a
phone number found in an email slot as identity evidence, which is precisely the guess D15 forbids.

**`'duplicate'` covers INTRA-FILE duplicates too** (corrected 2026-08-08, wave 32 — wave 21 scoped this
rule to `vault.events` while its stated rationale, *"picking the same file twice is an ordinary user
action and silently doubling a calendar is worse than a skip line"*, applies identically to one file
listing the same event twice. **Seventeenth instance of the signature shape, and it is inside the
wave-21 correction itself.**) A planned event is `skip` / `'duplicate'` when its exact
`(personId, title, date)` matches **either** an existing `vault.events` entry **or** an event already
planned as `create` earlier in the same run — first in file order wins, exactly as D-M14-10 resolves
two incoming contacts matching one person.

**A `Contact`-titled section that this app did not generate** (added wave 32; D-M14-13 had no arm for
it, and section titles are free text — a user can name a section `Contact` from the section editor, and
`instantiateOnPerson` can create one from a template). D-M14-13's fill branch targets "the person's
`Contact` section" and then reads its `fields` input.

**The identifying predicate is `title === 'Contact'` AND *has a `fields` input* — both, in one
`find`** (corrected 2026-08-08, wave 34, after the T4 re-review; **wave 32's own wording caused the
defect it is replacing**, and this is the eighteenth instance of the milestone's signature shape,
landing inside the correction written for the seventeenth). Wave 32 said the fill branch "requires a
`Contact` section that actually has a `fields` input", which reads as *find the `Contact` section, then
check it* — two steps. Implemented that way, `.find` returns **the first `Contact`-titled section**,
so once our create branch has run, the person owns **two** `Contact` sections and `.find` keeps
returning the user's shapeless one. Measured consequences, both proven by transient test rather than
argued:
- **Unbounded growth.** Every subsequent import appends another `Contact` section (`order: 2`, then 3,
  …), re-storing an email already held — the direct opposite of D-M14-13's *"rather than a second
  Contact section being created"*.
- **D-M14-9's second matching arm dies.** An incoming contact whose only identity evidence is that
  stored email no longer matches, so it plans `kind: 'create'` — **a duplicate person**, which is the
  precise failure D11's email/phone arm exists to prevent.

So the predicate is a single conjunction, applied identically at **every** site that resolves a
person's Contact section. A shapeless `Contact`-titled section is then simply not a candidate: our own
is found on the next import, filled rather than duplicated, and growth stops at one.

**TWO sections can each satisfy the full conjunction, and the wave-34 text was wrong to assume
otherwise** (corrected 2026-08-08, wave 35, after the T4 second re-review **tested the premise instead
of accepting it** — the previous wording said two sections may share the title "exactly once", stated
as an invariant **the app does not enforce**). The reachable route was also mis-stated: this decision
claimed *"a user can name a section `Contact` from the section editor"*, which is **false** —
`ProfileView.tsx:105` patches `{ inputs }` only and `SectionCard` renders the title as a plain span.
The real route is the **template builder / JSON import → `createSection`** (`actions.ts:292`), which
reads existing sections only for `order` and has **no uniqueness guard**; `TEMPLATE_INPUT_TYPES`
includes `fields`, so a template titled `Contact` carrying a `fields` input, added twice, yields two
sections that each satisfy the conjunction. That matters because the template builder deliberately
excludes `'fields'` while the **import** path allows it — *the dangerous case exists only on the route
this decision failed to name.* Measured consequence: the fill silently targets the first such section,
and a contact identified by the email stored in the **second** plans `kind: 'create'` — **a duplicate
person**, the same failure B1 produced, one level further out.

**Ruled — matching and filling are separated, because they want different answers:**
- **Matching (D-M14-9's second arm) scans EVERY section that satisfies the conjunction**, not one. An
  email or phone stored in any of them is identity evidence, and missing it creates a duplicate person
  — the precise failure that arm exists to prevent.
- **Filling targets exactly ONE, chosen deterministically**: the first by the same `(order, $id)`
  ordering `sectionsFor` already uses, so the choice is stable across runs and independent of array
  order and engine sort. We cannot tell "ours" from a user's — nothing marks it — so the rule must be
  deterministic rather than clever, and adding a marker attribute is forbidden by D-M14-16's
  no-new-attribute stance.

This is the arm D-M14-13 lacked. The invariant that actually holds is **at most one Contact section is
ever CREATED per person per import**, which the plan enforces; "the person has at most one Contact
section" is not an invariant of this app and must not be written as one.

**What the `title === 'Contact'` half is FOR, and why it needs its own fixture** (added 2026-08-08,
wave 36, after the T4 third re-review found it had **no discriminating fixture in 11 028 tests**). The
conjunction has three terms and this decision only ever justified two: `personId` scopes to the right
person, and `fields` distinguishes a section this app generated from a shapeless one. The **title**
term is what stops the import writing into **an unrelated section that merely happens to carry a
`fields` input** — and that is not hypothetical, it is the shipped seed. **TWO** demo people ship one
(citation corrected 2026-08-08, wave 37, and controller-verified against `seed.ts` directly this time:
wave 36 attributed both line numbers to Felix, inheriting an error from the review it was recording —
`:255` is **Priya Nair's** `Personal Info` and `:283` is **Felix Brandt's**. The correction
**strengthens** the clause): `Felix Brandt`'s only section is `Personal Info` with a `fields` input
holding `Employer: 'Loop Studio'`, and `Priya Nair`'s `Personal Info` carries a `fields` input whose
**`Employer` pair is EMPTY** — which is exactly the fillable shape, so on her the mis-scoped fill would
not merely target the wrong section, it would **succeed and write**. With the title term
dropped, the plan changes from `{op:'create', title:'Contact', order:1}` to
`{op:'fill', sectionId:'felix-sec-0', inputIndex:0}` — **a write into the user's own Personal Info
section**, which D-M14-11 obliges T5 to replay verbatim. Measured, not argued.

**Its oracle must therefore use a person who owns a `fields`-bearing section NOT titled `Contact`.** A
decoy titled `Contact info` with no inputs cannot do it — that fails the *fields* term, so it proves
nothing about the *title* term. Each of the three terms needs a fixture that isolates it, and the
mechanical criterion is that **dropping any single term fails the suite alone**.

**And matching must be pinned as scanning EVERY qualifying section, not merely "past the first"** — a
fixture that puts the identity-bearing section **last** dies to `.slice(0,1)` and `.slice(1)` while
surviving `.slice(-1)`, which is the same one-sided-decoy defect this document has now recorded twenty
times. The oracle needs the identity-bearing section in **both** positions.

**A planned event that already exists is `skip` / `'duplicate'`** (ruled wave 21), on exact
`(personId, title, date)` identity against `vault.events`. Nothing previously ruled this, so a user
picking the same `.ics` twice would silently double their calendar — and leaving it unruled would push
the decision into the write path that the paragraph above forbids from deciding anything. Contacts
need no equivalent: fill-empty-only already makes a second import a `'nothing to import'` skip.

### D-M14-12 — fill-empty-only, and what "empty" means per field

Fillable person fields are **exactly `bday`, `city`, `country`, `addr`** — all strings, **empty** =
`''`. (Narrowed 2026-08-08, wave 21. This list previously also carried `tz` and `lat`/`lng` "as a
pair", and **all three are unreachable by construction**: D-M14-22's vCard table maps no property to
`tz`, and the same decision rules "**No geocoding** — `lat`/`lng` stay untouched by an import". The
vCard arm is the only import source that yields person fields, so code written for those three could
never run — and under the `src/domain/**` 100% gate unreachable code is a **gate failure**, not merely
waste. They join the never-written list below, for that reason rather than a stylistic one.)
A non-empty existing value
that differs from the incoming value is a **conflict**: reported, never written. A non-empty existing
value that equals the incoming one is neither a fill nor a conflict — it is silence. **A matched row
with zero fills AND zero conflicts is `skip` / `'nothing to import'`** (ruled 2026-08-08, wave 21):
D-M14-0's table already called Mira Kovan a `skip`, but D-M14-10 — the only decision that defined
`skip` — defined it solely for ambiguity, so the reason string was left for an implementer to invent
and T7 to render. `name`, `circleId`, `hue`, `cadence`, `lastContactAt`, `archived`, `snoozedUntil`,
`viaId`, `met`, **`tz`, `lat` and `lng`** are **never** written by an import: the first nine are
relationship state rather than contact data, and the last three because nothing supplies them (see
above). A created person is created
through `peopleRepo.createPerson` (name + circle) and then filled — so every new-person default
(D9's cadence, `avatarHue`) comes from the one existing owner of those defaults. The circle for a
created person is **the circle named "New People" if it exists, else the first circle by `order`** —
ruled, not guessed, and stated in the preview row.

### D-M14-13 — vCard EMAIL/TEL/ORG land in a generated "Contact" section

Title `Contact`, `description: 'Imported from vCard'`, `sensitive: false`, one `fields` input
labelled `Contact` whose pairs are, in this fixed order and only when present:
`Email`, `Phone`, `Organisation`. Appended after the person's existing sections (`order = count`).
If the person **already has** a `Contact` section, its `fields` input is filled pair-by-pair under
D-M14-12's rules (empty `v` fills, differing non-empty `v` conflicts) rather than a second Contact
section being created. The person schema is never widened — D11 says so explicitly.

### D-M14-22 — the vCard field mapping (the only vCard properties M14 reads)

| vCard property | Lands as |
|---|---|
| `FN` | the incoming name (`N` is read only when `FN` is absent, joined `given family`) |
| `BDAY` | `bday`, normalised to `YYYY-MM-DD`; anything else (a `--MMDD` floating birthday, a datetime) is **dropped with a warning**, not guessed |
| `ADR` | `city` = locality (4th component), `country` = country (7th), `addr` = `street, locality` when both are non-empty, else whichever is non-empty, else `''` |
| `EMAIL` / `TEL` / `ORG` | the generated **Contact** section (D-M14-13) — first occurrence of each wins, later ones warn and are dropped |

**Property parameters are parsed and ignored** (added 2026-08-06 after the T0 review): every real
exporter — Apple Contacts, Google Contacts, iOS — writes `EMAIL;TYPE=INTERNET:`, `TEL;TYPE=CELL:`,
`ADR;TYPE=HOME:`, so a parser that only recognises the paramless `NAME:value` form would pass this
project's own fixture and fail on every file a user actually picks. A property line is matched on its
**name up to the first `:` or `;`**; parameters are discarded. Line folding (a continuation line
beginning with a space or tab, RFC 6350 §3.2) is unfolded before matching.

Everything else in the file is ignored silently (a vCard carries dozens of properties this app has no
home for; warning about each would bury the warnings that matter). **No geocoding**: `lat`/`lng` stay
untouched by an import — geocoding is `setPersonAddress`'s job (M8) and is a network call, which a
pure domain function cannot and must not make.

### D-M14-23 — the iCal arm imports events, and attaches them by our OWN export format

A `VEVENT` becomes an `EventDoc` (`title`, `date` from `DTSTART`'s date part) attached to the person
named by a `SUMMARY` of the form `{FirstName} — {Title}` — the exact shape `evDisplay` emits and
`toICS` writes, so an export/import round-trip is closed. A `SUMMARY` with no ` — ` separator, or one
whose first-name half matches zero or 2+ non-archived people, is **skipped with a warning** (D15
again: never guess whose event it is). `RRULE` is ignored on import — a recurring profile date is a
section input, not an `EventDoc`, and inventing a section from a calendar line is exactly the kind of
guess D9/D11 forbid. `DTSTART` with a datetime value uses its date part.

**What "matches" MEANS is ruled here** (added 2026-08-08, wave 21 — this decision used the word and
never defined it, and the repo already ships a rival answer). **It is EXACT first-name equality**,
trimmed, inner-whitespace-collapsed and case-folded, against non-archived people. **It is deliberately
NOT `matchPerson`** (`src/domain/capture.ts:29`, M9 T1), even though that function returns
`matched`/`ambiguous`/`unmatched` over non-archived people under this very same D15 never-guess rule
and is already 100%-covered. `matchPerson` scans **free prose** for a first name on word boundaries —
its regex escaping and its no-letter guard exist only because its input is a sentence. This arm's
input is an isolated token from **our own export format**, and the divergence is reachable rather than
theoretical: a `SUMMARY` of `Jo Ann — Studio visit` gives a first-name half of `Jo Ann`, which
`matchPerson` matches against a person called `Jo Smith` **and** one called `Ann Lee` — two
candidates, reported as ambiguous, when the honest answer is that nobody is called `Jo Ann`. T4 does
not import `matchPerson` or `MatchResult`; `SkipReason` is the contract. It **does** use `firstName`
(`src/domain/scope.ts:10`) to derive each person's first name rather than writing a fourth
`split(/\s+/)[0]`. Ruled here rather than left to the implementer, because leaving it open is exactly
how D-M14-24 cost this milestone a whole extra task: **grep for the operation, not just for its
destination.**

### D-M14-24 — the JSON arm is D14's section-template import, not a new vault schema

The file picker's JSON arm accepts **`SectionTemplate[]`** — the vocabulary M3 already froze (D14:
all **twelve** `TemplateInputType` strings — the template vocabulary, which includes `rdate`, NOT
`InputType`'s eleven render types — unknown type coerced to Text with a warning, malformed definition skipped
per-item while valid ones import). Imported templates go to the template library through
`sectionTemplatesRepo.createMany`, the path `importTemplatesAction` already uses. M14 does **not**
invent a whole-vault JSON schema: §15.2's re-importable artifact is the Markdown export, and a second
serialization format would be a second thing to keep in sync with the schema forever.

### D-M14-28 — the JSON arm has ONE owner, and it is the shipped `importTemplates` (found by the T3 review)

**`src/domain/sectionTemplates.ts:232` already exports `importTemplates(jsonText): ImportResult`** —
M3 T2, shipped, unit-tested, and wired live to the UI at `src/sections/SectionShareModal.tsx:102`,
whose persist step is the very `importTemplatesAction` D-M14-24 names as this arm's destination. This
decision never checked whether the PARSING already existed; it checked only that the write path did.
T3 therefore built `parseVaultJson` as a second implementation of the same user operation — "import
section templates from JSON" — with materially different answers on **eight** inputs: a bare object,
an absent/blank title (`'Untitled'` vs skip), a `desc` key, a truthy non-boolean `sensitive`, an
absent/blank label (`'Input'` vs drop), a non-array `inputs` (`[]` vs skip the template), a template
with zero valid inputs (skip vs keep), and a `choice` whose options contain a non-string (filter vs
discard the whole array).

**This table is a FLOOR, not a census** (corrected 2026-08-08, wave 26, after the T3b review, E2 — the
fourth consecutive count on this branch that was reported low). At least two more divergences exist and
were therefore never weighed when this decision was made:
9. **A `choice` with an ABSENT `options` key** — T3 gave `options: []` plus a warning;
   `importTemplates` returns no `options` key at all, silently. Distinct from row 8, which covers only
   options *containing* a non-string. This is the divergence that retires C4's rationale (see the
   struck JSON paragraph in D-M14-27).
10. **Warning ordinals** — T3 numbered the offending entry; `importTemplates` does not. Ruled fixed in
    the wave-26 sweep above, rather than accepted, because it is a user-facing regression of the arm
    this milestone exists to ship.

**Ruled: `importTemplates` is the owner.** It is the shipped behaviour, it is what users of the M3
paste flow already get, and M14's file picker is the same operation from a different input surface —
so the picker adapts to it, not the reverse. `parseVaultJson` survives **only as a thin adapter** that
maps `ImportResult` into `ParseResult<SectionTemplate>` for the uniform shape T4/T7 consume, and adds
no validation of its own. Every divergence above is resolved by deletion, not by reconciliation, which
is why this is cheap: the paste flow's behaviour stays byte-identical and there is one parser.

**And `KNOWN_INPUT_TYPES` (`sectionTemplates.ts:162-165`) is the hand-typed twelve-string list
D-M14-27 forbids** — it was already in `src/domain/` when that clause was written telling T3 not to
create one, which the clause failed to notice (C3). It is derived from T3's compile-checked
`Record<TemplateInputType, true>` table in the same task, so a thirteenth union member is a compile
error in both places rather than a silent gap in the older one.

**The adapter's `message` mapping is ruled here, not left to the implementer.** `ImportResult`
(`sectionTemplates.ts:155-160`) is `{ ok, message, templates, warnings }`, so `items` ← `templates` and
`warnings` ← `warnings` are total already. For `message`: when `ok === false` it is the **only** signal
the user gets, so it is **prepended to `warnings`**; when `ok === true` it is a success line
("✓ Imported 1 section…"), not a warning, so it is **dropped** — T7 renders success from the item
count, and a ✓ sentence sitting in a warnings list is a false alarm.

**"Byte-identical" holds EXCEPT where the shipped parser throws** (corrected 2026-08-07 after the T3
re-review, C9). `importTemplates` — the owner this decision rules for — **throws today** on an ordinary
JSON file: `[{"title":"T","inputs":[{"label":"L","type":{"toString":1}}]}]` gives
`TypeError: Cannot convert object to primitive value`, because `String(x.type)` in its unknown-type
warning meets an object whose own `toString` is not callable. Verified directly by the controller
against both parsers. A pure adapter would therefore hand the file picker a live violation of
D-M14-27's no-throw invariant on the very wave that fixes it on the T3 side. So **T3b also owns the
`safeString` sweep across `sectionTemplates.ts`'s `String(...)` sites **ON THE PARSE PATH**` (narrowed
2026-08-08, wave 30, after the T3b closing review recorded it a **fourth** time — the code has been
right since the first fix wave and this sentence has been broader than the code ever since. The two
`String(_exhaustive)` calls at `sectionTemplates.ts:62` and `:110` sit inside unconditional `throw`s on
the *render* path, unreachable except through a type-system bypass, and are deliberately NOT swept:
D-M14-28's sweep exists to close a parse-path throw, and widening it to unrelated exhaustiveness guards
would be an unruled behaviour change with no failing test behind it), and the behaviour change that
sweep causes in the paste flow — a warning that previously crashed now renders as text — is
**intended and ruled**, not a regression. Everything else stays byte-identical.

**This is T3b**, a task of its own rather than part of T3's fix wave: it crosses into
`sectionTemplates.ts` and its suite, which are outside T3's file set, and it changes a live UI path's
dependency — that deserves its own review, not a widened fix commit.

**SECOND exception, ruled 2026-08-08 (wave 25) after the T3b implementer flagged it rather than
resolving it silently — the same shape as the throw, one invariant over.** D-M14-27 requires that
**no warning embeds unbounded file content**: any file-derived fragment is trimmed to at most 60
characters and its CR/LF replaced by the two characters `\n`, because a warning is a sentence rendered
to a human in T7's import preview, and a parser that interpolates a raw line turns a 1 MB junk line
into a 1 MB warning and a control character into a rendering problem in the view.
**`importTemplates` does not do this.** Its warnings embed the raw, un-truncated, un-escaped
file-derived `title` verbatim (`Unknown input type "…" in "<title>"`, `Skipped "<title>" — it has no
inputs.`). So delegating the JSON arm to it means D-M14-27's invariant silently stops holding for that
arm — and the adapter cannot fix it, because D-M14-28 forbids the adapter from adding validation of
its own, correctly.

**Ruled: the truncation-and-escaping sweep lands in `importTemplates`, and the resulting paste-flow
warning-text change is intended**, exactly as the `safeString` change was. The reasoning is identical
and so is the reachability: a JSON file a user picks in T7 may carry a 200 000-character title, and
`sections-sample.json` is a file the User Test tells a human to open. The alternative — carving the
JSON arm out of D-M14-27's invariant — would scope a rule to the two arms T3 happened to write while
its stated rationale covers *every warning shown in T7's preview*. **That is this milestone's signature
defect, recorded twelve times, and it is not being committed a thirteenth time by choice.**

**Scope, rewritten 2026-08-08 in wave 26 after the T3b review, because wave 25 stated this as an
enumeration and the enumeration was short — the thirteenth instance of the milestone's signature shape,
this time inside the correction written for the twelfth.** Wave 25's prose named `title` as "the"
file-derived fragment and quoted two templates showing only `<title>`; a fixer working from that
enumeration fixes two sites and ships a third.

**The scope is the invariant, and the list below is descriptive:** *every user-facing string
`importTemplates` emits is bounded and CR/LF-escaped at every point where it interpolates
file-derived content.* Known sites at HEAD, measured by the reviewer, none of them the scope:
- **`title`** — a 200 000-character title yields a **200 030-character** warning.
- **`x.type`** — a 200 000-character `type` yields a **200 048-character** warning, and
  `type: 'a\r\nb'` puts a **raw CR/LF** into the sentence. This is precisely what the deleted B2/B8
  tests used to pin.
- **`ImportResult.message`** — **in scope for ESCAPING, and explicitly NOT for TRUNCATION**
  (in scope at all since wave 26, reversing wave 25's exclusion; the truncation half ruled 2026-08-08
  in wave 27 after the T3b re-review found the code and this text disagreeing). D-M14-28's adapter rule
  turns `message` into **`warnings[0]`** whenever `ok === false`, so it *is* a warning T7 renders, and
  it carried raw file bytes — `parseVaultJson('[1,\r\n\r\nzz]').warnings[0]` had a raw CR/LF from the
  file. **Ruled: the escaping lands in `importTemplates`, not in the adapter** — an adapter that
  escapes what it prepends would be defensible on the "no validation" rule, but it would give one
  invariant two owners, which is the exact failure D-M14-28 exists to end.

  **Why no truncation, and the correction that forced the question.** Wave 26 justified excluding
  `message` from the bound with "V8 truncates its own parse-error snippet to ~10 characters, so the
  unbounded half does not bite here". **That parenthetical is false about the runtime** — V8's messages
  measure 67, 74, 79 and **84** characters on ordinary malformed files — and the fix wave, reading the
  invariant rather than the parenthetical, bounded `message` anyway. The result is a live loss of real
  information: `⚠ Invalid JSON — Expected double-quoted property name in JSON at position 300…` has the
  position number chopped off, which is the single most useful thing the sentence carries.
  So: **`message` is escaped but not truncated.** The invariant's purpose is to stop a megabyte of
  *file* content becoming a megabyte of warning; V8's message is V8's own bounded prose about the file,
  not a fragment of it, and cutting it at 60 destroys diagnosis to solve a problem that does not exist.
  **This ruling carries a required canary**, because "V8 bounds it" is a claim about a runtime and this
  spec has now been wrong about that once: a test must feed a large malformed payload and assert
  `warnings[0].length` stays under a stated ceiling. If a future V8 stops bounding its snippet, the
  canary fires and this is revisited — rather than the hole opening silently.
  `.ok` and `.templates` stay untouched; `message`'s wording and semantics are unchanged.

**Also ruled in wave 26 — per-item identification is restored** (D3, found by the T3b review and in
neither the table of eight nor either exception). T3's JSON warnings carried an ordinal; the shipped
owner has none, so `parseVaultJson('["bad","bad","bad"]')` returns **three identical unnumbered
sentences**, and a 50-entry file returns fifty. A user cannot tell which entry failed. That is a real
user-facing regression of the file-picker arm against what T3 shipped, and it is the same discipline
the T3 review already imposed on the vCard and iCal arms (A3). It is fixed **in the same wave**,
because the warning sentences are being edited anyway and touching them twice is worse.

**Both invariants take OUTPUT-LEVEL oracles, not per-site fixtures** (added 2026-08-08, wave 28, after
the T3b second fix wave flagged its own gap — the fifth implementer dissent on this milestone and the
fifth upheld). Per-site fixtures are what shipped twice: they were complete against the sites that
existed at the time and generalised to nothing, so each new construction site or interpolation costs a
fixture nobody will remember to add. That is the milestone's signature shape with a delay fuse. The
same lesson D-M14-26 paid four waves for applies here, and the construction is available:
- **Extra properties:** iterate the twelve `TemplateInputType` values **derived from the
  compile-checked table** (never a literal list), build an input of each type carrying a sentinel key,
  plus a template carrying one, run `importTemplates`, and assert the sentinel appears **nowhere** in
  the output by walking it. This covers every per-type branch, including a thirteenth type's branch on
  the day it exists, rather than the branches someone remembered.
- **Warning bounding and escaping:** build a payload whose every file-derived slot carries a hostile
  fragment (over-long **and** CR/LF-bearing), run `importTemplates`, and assert the property over
  **every string it emits** — every entry of `warnings`, plus `message` — rather than over the
  sentences someone listed. A sentence added tomorrow is then covered the day it exists.
Each needs a stated **mechanical acceptance criterion**: removing any single `truncateForWarning` or
any single construction site's key-picking must fail the output-level oracle **alone**.

**And the criterion must reach the shared helper's BODY, not only its call sites** (added 2026-08-08,
wave 29, after the T3b final review — the fifteenth instance of the signature shape, and this time it
is in the *acceptance criteria themselves*, written one wave earlier to prevent exactly this). Both
criteria above were phrased about *calls* and *key-picking*; the review then deleted the CR/LF
`.replace(...)` from inside `truncateForWarning` — the **single shared point** through which all four
warning sites get their escaping — and the suite stayed **10960/10960 green**. D-M14-27's escaping
invariant had no oracle at all. A criterion that only perturbs call sites cannot see a helper that
stops doing half its job. Add: **removing the escaping from the helper's body, and changing the
replacement text it substitutes, must each fail the output-level oracle alone.**

**A fixture that carries TWO hostile properties at once must prove each is INDEPENDENTLY detectable.**
This is the general lesson and it is worth more than the specific bug. The fixture was
`'Q'.repeat(10000) + '\r\n' + 'R'.repeat(10000)` — over-long *and* CR/LF-bearing, with a comment
claiming the two halves were "each independently detectable from one fixture". They were **mutually
masking**: the CR/LF sits at index 10 000, roughly 9 940 characters past the 60-char bound the same
fixture tests, so truncation eats the control characters before the escaping assertion can look. Two
properties combined into one fixture can hide each other, and the combination reads *stronger* than
either alone, which is what makes it dangerous. Put the second property inside the surviving prefix,
and demonstrate each half fails on its own.

What stays unchanged: the warnings' count, their order, and every non-file-derived part of their
wording other than the added ordinal. Existing `importTemplates` assertions may be edited **only**
where a fixture's own content exceeds the bound, contains a CR/LF, or gains an ordinal — any other
edited assertion is a STOP-and-report. **This is a T3b fix wave**, not a new task: same four files,
same review cycle.

### D-M14-14 — "hidden everywhere active" is an enumerated list, and two surfaces are missing it

Already archive-correct (verified): `scopeIds`/`scopeLabel`/`personSearch` (`src/domain/scope.ts`),
`personPins`/`missingAddress`/`locationPins` (`map.ts`), `matchPeople` (`capture.ts`), `collect`'s
scope filter and `targetPerson` (`events.ts`), every Insights derivation (`insights.ts`),
`fallingBehind` (`digest.ts`), `search`'s people filter (`search.ts`), and the three view-level
`people.filter(p => !p.archived)` call sites (`NoteCard`, `TaskCard`, `ManageCirclesModal`).

**Not archive-correct, and M14's archive write path is what makes them live (F-NEW-1):**
`lifeEvents(notes, people, now)` and `stillOpen(tasks)` in `src/domain/digest.ts`. M14 fixes both:
`lifeEvents` drops a note whose resolved person is archived (its `people.find` already resolves the
person — the change is one predicate); `stillOpen` gains a `people: PersonDoc[]` parameter and drops
a task whose `personId` resolves to an archived person, while **keeping every task whose `personId`
does not resolve to an archived person — unassigned OR dangling** (widened 2026-08-08, wave 42, after
the T6 review: this clause said "keeping unassigned tasks (`personId === ''`, which resolves to nobody
and is not an archived person)", which gives a **class-level reason for a case-level carve-out**. The
implementer followed the reason and was right to; the decision now says what it meant).

**And the two surfaces deliberately DISAGREE about an unresolvable id: `lifeEvents` fails closed,
`stillOpen` keeps.** That asymmetry is a ruling, not an oversight, and the reason is asymmetric too:
*"{who} — {what}"* has no honest rendering without the who, whereas a thread's card renders
`thread.title` alone and needs no person at all. Decisively, **`stillOpen` is the only surface in this
app that can render an orphaned thread** — `boardFor` drops every `looseEnd` task and `openThreads` is
per-person — so failing closed there would make such a task **permanently invisible** rather than
merely unattributed.

**It is reachable, and permanently so** (established by the T6 review, and worth recording because it
is a property of T5's cascade rather than of this decision): a task created **between**
`hardDeletePerson`'s `listByPerson` read and its final `peopleRepo.remove` survives the cascade and
dangles forever. That is a narrow race and this milestone does not close it — but it is exactly why
the dangling case must render rather than vanish.

**Its oracle must include a dangling NON-EMPTY `personId`**, not only `''`: a fixture carrying just
the empty-id case is satisfied by the spec-literal reading, which is a different behaviour. Both are `src/domain/**`
— 100%-gated, so both new branches need their own oracles. `DigestView`'s `stillOpen(tasks)` call
site updates in the same task.

### D-M14-15 — archive is a toggle, and it is reversible

`setPersonArchived(personId, archived: boolean)` — one action, both directions (§15.3 promotes
archive precisely because it is *not* destructive; an archive with no un-archive is a soft delete
pretending to be reversible). Writes `{ archived }` through `peopleRepo.update` and returns the
committed `PersonDoc`.

### D-M14-16 — the hard-delete cascade, in a fixed order, and the tombstone shape

`hardDeletePerson(personId)`:
1. read the person (so a missing id fails before anything is deleted),
2. delete `sections` (listByPerson), `interactions` (listByPerson), `tasks` (listByPerson),
   `events` (listAll filtered on `personId`), `gifts` (listByPerson), `giftHistory` (listByPerson),
   and **matched capture notes** (`listAll` filtered on `personId === id` — an unmatched note,
   `personId === ''`, is never touched),
3. **tombstone every inbound edge**: for each person with `viaId === id`, write
   `{ viaId: REMOVED_VIA_ID }` and **leave `met` untouched** — the story of how they met survives
   the person,
4. delete the person.

`REMOVED_VIA_ID = '__removed__'` is a new exported constant in `src/data/schema.ts`. **A sentinel
string, not a new attribute**: `viaId` is already a provisioned optional string, so nothing here
touches `scripts/setup-appwrite.ts` — which is a live-deploy WRITE hazard with no test (M11-T0-N3,
standing warning 2). A boolean `viaRemoved` attribute would have been cleaner data and would have
landed straight on that unfixed script. Ruled: sentinel.

Order matters and is asserted across **all three** adjacencies — **children, then tombstones, then the
person** (tightened 2026-08-08, wave 39, after the T5 review: this sentence said "children before the
parent, tombstones before the delete", which names two of the three transitions and leaves
**tombstones-before-children** unconstrained. The code was right and the oracle followed the sentence,
so lifting the tombstone loop above the child deletes survived. It matters: a tombstone written while
the person still exists is a **false** tombstone — live rows claiming *"introduced by a removed
contact"* about somebody who is still there — which is strictly **less** recoverable than an orphan,
because an orphan is visibly missing a parent while a false tombstone reads as correct data.) A
failure part-way then leaves orphaned children (recoverable, visible) rather than dangling edges or
false tombstones (invisible).
`__removed__` cannot collide with a real `$id`: every person document in this app is created with
`ID.unique()` (`peopleRepo.create`, the single creation site), which yields a generated hex-ish id,
never a literal underscore-prefixed word. The collision argument rests on **this codebase's own
single creation site**, not on Appwrite's id-charset rules — do not restate it as a platform
guarantee. The double-underscore prefix additionally makes it unmistakable in a document dump.

### D-M14-17 — `introGraph` renders the tombstone instead of fail-closing on it

Today an unresolved `viaId` is skipped (D-M12-13). M14 adds exactly one branch **above** the
fail-closed one: `p.viaId === REMOVED_VIA_ID` → emit a pair with
`introducerId: ''`, `introducerName: 'a removed contact'`, `introducerHue: 0`, `met` preserved. The
existing fail-closed branch stays for a genuinely dangling id (a state nothing writes, kept because
it is the honest reading of unresolvable data). `IntroCard` renders `introducerId === ''` with a
neutral placeholder avatar (a `—` glyph, no initial) and the full name string un-abbreviated:
`firstName('a removed contact')` would print **"a"**, which is the exact class of defect M13's
fixture rule exists to catch. The card's `key` uses `introducerId`-`introducedId`, which stays unique
because `introducedId` is.

### D-M14-18 — `resetDemo` clears the real store, and its copy is honest about what "everywhere" means

`resetDemoAction()` deletes **every document the session can see** in all twelve collections (that is
exactly the user's own rows — `documentSecurity` + `ownerPermissions` guarantee it), then re-runs the
existing `applySeed` **and then** `applyDemoSeed`, **in that order**.

**Corrected 2026-08-08, wave 38, after the T5 implementer flagged it — this decision said "the
existing `applySeed` + `applyDemoSeed` path `loadDemoDataAction` already owns", and no such combined
path exists.** Controller-verified directly: `loadDemoDataAction` (`app/(app)/actions.ts:169-178`)
calls `circlesRepo.list` and then **`applyDemoSeed` alone**; `applySeed` has exactly one pre-M14 call
site, the **signup** action at `app/(auth)/actions.ts:46`. So this decision attributed to
`loadDemoDataAction` a combination it never owned.

**And the order is load-bearing, not stylistic. There are FOUR ordered steps, and one of them is a
READ** (enumerated 2026-08-08, wave 40, after the T5 re-review — the previous wording named the two
seeders and left the read implicit, and an oracle built only from writes was structurally blind to it):

1. wipe all twelve collections,
2. `applySeed` — recreates settings, circles and templates,
3. **`circlesRepo.list`** — a pure read, emitting no `deleteDocument` and no `createDocument`,
4. `applyDemoSeed(…, circles)` — resolves its people against circle **names**.

Step 3 is where this breaks silently. Lifting `circlesRepo.list` above `applySeed` reads the
**emptied** collection, so `applyDemoSeed([])` reaches `demoPeopleInputs` and throws
`Demo seed needs the "Family" circle` — **every reset hard-fails and leaves an account with no demo
people.** Both functions are still reused verbatim and no second seeding path is written, which was
this decision's actual intent; only its description of where that pairing already lived was wrong.

**The oracle must cover the READ step, which means the fixture must be a STORE, not a call counter**
(ruled in the same wave). A call-counter mock returns the same circles on the third circles-read
regardless of what ran before it, so no assertion built on write ordering can see step 3 move. This is
the second wave in which that mock shape has hidden a defect, and the first diagnosis — *"a
call-counter mock cannot express state, therefore cannot express order"* — was exactly right; a
state-free workaround closes only the sub-case in which **every** ordered step is a write. Replace the
counter with a real store: it kills the step-3 reordering **in the assertion slot that already exists**
— no new test and no new `expect` — though that assertion's expected *values* necessarily change,
since canned document ids cannot survive a real store. (Phrasing corrected 2026-08-08, wave 41: this
said "through the assertions that already exist", one notch stronger than what happened. "Same
assertion slot, retargeted" is the honest description.)

**A reset must PRESERVE the user's timezone** (ruled 2026-08-08, wave 39, after the T5 review — and
wave 38's phrase *"exactly as a brand-new signup does"* was wrong in a way that hid a live defect, so
it is struck). `seedNewUser(_userId, timezone = 'UTC')` defaults to UTC; the **signup** action passes
the browser's `tz` (`app/(auth)/actions.ts:46`) and a reset that calls `seedNewUser(userId)` with no
argument does not. The value lands in `settings.userTimezone` (`seed.ts:36`), which M11's digest
schedules against — so **a reset silently relocates the user to UTC and the digest then fires at the
wrong local hour.** Controller-verified against all four sites. A reset is *"reload the demo data"*,
**not** *"re-onboard me"*: the timezone is a setting the user may have changed deliberately, and
nothing about clearing demo rows implies discarding it.

**Ruled:** read the existing settings row's `userTimezone` **before** the wipe and pass it into
`seedNewUser`; when no settings row exists, fall back to `'UTC'` — the existing default, unchanged.
**Its oracle must pin that a NON-UTC timezone survives a reset**, because a fixture whose stored
timezone is already `'UTC'` cannot tell the two behaviours apart — the coinciding-values defect this
document has now recorded twenty times. The §18.9 carried
recommendation ("reset the real store, not a stale key") is satisfied for the store that exists.
**IndexedDB does not exist until M16**, so the button's copy is *"Deletes everything in your account
and reloads the demo data."* — NOT §15.2's prototype copy *"Clears everything saved on this
device"*, which describes a local store this build does not have. Confirmed behind a two-step
confirm (D-M14-19). M16 owns adding the IndexedDB clear and restoring the "device" wording.

### D-M14-19 — destructive confirmation: two-step, in-place, no `window.confirm`

Hard delete and reset both use an in-place confirm: the button swaps to
`{action} — this cannot be undone` + `Confirm` / `Cancel`, matching the app's existing feedback
discipline (§16: every mutating action responds in place). No `window.confirm` — it is unstyled,
untestable in jsdom without stubbing a global, and the codebase has no precedent for it. Hard delete
additionally names the person and the counts being destroyed (*"Delete Priya Nair, 2 sections, 4
logged interactions and 1 event?"*), because §15.3's whole contract is that the user knows the
cascade is a cascade.

### D-M14-20 — one owner for the browser download

`src/calendar/downloadICS.ts` is generalised and MOVED to `src/shell/downloadFile.ts` as
`downloadFile(filename, content, mime)`; `CalendarView.tsx:113` calls it with
`'text/calendar;charset=utf-8'`, and the settings view calls it with `'text/markdown;charset=utf-8'`
and the same iCal mime. The existing `downloadICS.test.ts` moves with it and gains the mime
assertion. **T7 adds no second copy of the Blob/anchor dance.**

**Corrected 2026-08-08, wave 45, after the T7 implementer checked the claim instead of accepting it:**
this decision asserted *"No second copy of the Blob/anchor dance — the M5 module's own doc comment says
it exists so that dance is unit-tested exactly once, and a second copy would falsify it."* **A second
copy already existed when that sentence was written.** `src/sections/SectionShareModal.tsx:51`
(`ExportPane.handleDownload`, M3-era) runs its own independent `Blob` → anchor → click → revoke for the
section-library JSON export — **controller-verified by grep**. So the M5 doc comment's claim was
already falsified, by M3, and M14 did not introduce it.

**Ruled: T7 does NOT fix it.** `SectionShareModal.tsx` is outside every M14 task's file set, it is a
live UI path, and unifying it is a behaviour-touching refactor with no failing test behind it — the
same reasoning that kept T3b's `safeString` sweep to the parse path. **Recorded as a carried
residual** for a later milestone: fold `SectionShareModal`'s dance into `downloadFile` and correct the
M5 doc comment, which currently asserts something untrue about the repo.

### D-M14-21 — the two inherited residuals M14 closes in passing

- **M13-N7** — `sensitivity.test.ts` pins all four *sensitive* quadrants for the `'ai'` arm but runs
  its non-sensitive assertion only at `revealed: false`, so `section.sensitive || revealed` survives.
  Fixed the way M13 fixed the identical `'digest'` hole (M13-N4): one `it.each([true, false])` on the
  non-sensitive assertion. Test-only — `sensitivity.ts` is byte-unchanged.
- **D-M12-9** — `saveLog` leaves a stale `snoozedUntil` behind after "Mark contacted". Fixed by
  writing `{ lastContactAt: at, snoozedUntil: '' }` in the one existing `peopleRepo.update` call
  (`actions.ts:327`). Logging contact IS the thing a snooze was deferring; a snooze that outlives it
  suppresses a nag the user has already earned the right not to see. One line, one owner, no new
  write path.

### D-M14-25 — the profile must read the REAL `hideSensitive` (found by the T1 review)

`app/(app)/profile/[id]/page.tsx:110` hard-codes `settings={{ hideSensitive: true }}`, and its own
comment says so: *"no settings store exists in M2 (that's M14) … M14 replaces this with the real
settings store."* `getProfileData` (`actions.ts:185`) reads person/sections/circleName/interactions/
tasks/gifts/giftHistory and **no settings row**. Consequence: without this task, M14's own User Test
step 1 half-works — the toggle changes search and does nothing on the profile, which is the surface
§5.4 and §15.1 both name first.

**T9** (build gate — it touches a `page.tsx`): `getProfileData` gains `settingsRepo.get` in its
existing `Promise.all` and returns `settings: SettingsDoc | null`; the page threads it into
`ProfileView` as `settings={loaded.settings ?? { hideSensitive: true }}` — the fallback keeps the
fail-closed default (hide) when the row is missing, matching the SeedNotice stance every other loader
takes. The fixture must carry `hideSensitive: false` on at least one case, or the whole point of the
task is unpinned: a page that keeps passing the literal `true` would still pass a `true`-only test.

**T9 also owns the blanked-`$id` residual, recorded here because `.superpowers/sdd/**` is untracked
and a residual that lives only in an untracked file is a residual that will be lost** (added
2026-08-10, wave 55, before the T9 dispatch). `resetDemoAction`'s test asserts the circles handed to
`applyDemoSeed` by **name only**, so `circles.map(c => ({ ...c, $id: '' }))` at the
`applyDemoSeed(databases, userId, circles)` call inside `resetDemoAction` (`actions.ts:1546` at
`33162ab`; wave 55 cited `1522`, which was a **doc-comment** line even when written — corrected in
wave 57 after the T9 review measured it. Cite the **call**, since line numbers move and the call does
not)
survives the whole suite — and `applyDemoSeed` matches circles on **name** while **writing `$id`**,
so blanked ids produce an account whose every demo person is attached to no circle. Note the pair:
`loadDemoDataAction`'s own test **does** pin `$id` (`expect.objectContaining({ $id: 'c-fam', … })`),
which is *a property pinned on one member of a pair is not pinned*, in the same file. Two constraints
on closing it: the reset fixture is a **real store** (D-M14-18, wave 40), so canned ids cannot survive
it and a hard-coded `$id` expectation is the wrong instrument — pin the property that the ids reaching
`applyDemoSeed` are the ones the store assigned; and run the mutant at **both** members' lines, before
and after.

### D-M14-26 — `exportMarkdown`'s signature and its line grammar (added before the T2 dispatch)

D-M14-8 froze the export's *example*; it did not spell out the function's signature or the
line-by-line grammar that produces it, and the T2 brief did — which makes the brief a contract
source, which is exactly the failure this spec exists to prevent. Ruled here instead.

```ts
export interface VaultSnapshot {
  people: PersonDoc[]
  circles: CircleDoc[]
  sections: SectionDoc[]
  templates: SectionTemplate[]
  exportedAt: string   // ISO datetime — INJECTED by the caller, never read from the clock inside
}

export function exportMarkdown(vault: VaultSnapshot): string
```

Pure, synchronous, no I/O, no clock — the `demoSections(now)` / `weekDates(…, now)` precedent. T5's
`exportVaultAction` stamps `exportedAt`. `templates` is `SectionTemplate[]`, **not**
`SectionTemplateDoc[]`: an `$id` from one account means nothing in another.

**Header.** `# Social Calendar export`, then
`_Exported {exportedAt} · {people.length} people · {sections.length} sections · {templates.length} templates_`
— the counts of what is IN the snapshot, not of what was rendered.

**Person block.** `## {name}`, then these field lines in this order, each omitted where stated:

| Line | Rule |
|---|---|
| `- Circle: {name}` | the circle NAME resolved from `circleId`; an unresolvable `circleId` prints `- Circle: —` (the line is never dropped — a person always has a circle field) |
| `- City: {city}, {country}` | whichever of the two is non-empty when only one is; the line is **omitted entirely** when both are `''` |
| `- Birthday: {bday}` | omitted when `bday` is `''` |
| `- Cadence: every {formatCadenceInterval(cadence)}` | the EXISTING formatter (`src/domain/cadence.ts`) — no second singularization rule |
| `- Last contact: {lastContactAt}` | the stored ISO string, unformatted |
| `- Archived: yes` | present **only** for `archived: true`; a non-archived person carries no `Archived` line |
| `- Introduced by: {viaName}` + ` ({met})` | omitted entirely when `viaId` is absent or unresolvable — **except `REMOVED_VIA_ID`, see the tombstone paragraph below**; the `({met})` suffix only when `met` is non-empty |

**Section block.** `### {title}`; then the `> ⚠ Sensitive — this section's content is included below.`
line when `sensitive` (D-M14-7), and only then; then `description` on its own line when non-empty;
then the inputs. A person with no sections emits its header and field lines and nothing else; a
section with no inputs emits its heading (plus marker/description) and nothing else.

**Input line.** `` _{Type}_ **{label}**: {value} `` where `{Type}` is the input's `type` with an
initial capital (`tags` → `Tags`). `SectionInput` is an **eleven-member discriminated union** — switch
on `type` with the exhaustiveness shape this repo already uses **twice in the same 100%-gated
directory**, `src/domain/sectionTemplates.ts:59-62` and `:107-110` (corrected 2026-08-06 after the T2
review):

**The rule, which outranks the sketch below:** the arm binds `never` (the compile guard), references
that binding so eslint stays silent, and returns a JSON serialization of **every field of the input
except `type` and `label`** — those two are already printed by the line itself. The result must be a
`string` for every possible input, including one carrying no `value` key at all.

```ts
// ILLUSTRATIVE, not a block to paste: it has not been run against this repo's gates, and the two
// waves in the Correction Log that shipped an unrunnable block both came from pasting one.
default: {
  const _exhaustive: never = input
  void _exhaustive   // a real reference, not a suppression — see below
  const unknown = input as unknown as Record<string, unknown>
  const rest: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(unknown)) if (k !== 'type' && k !== 'label') rest[k] = v
  return JSON.stringify(rest)
}
```

**Why every field, not just `value`** (ruled 2026-08-06 after the T2 third review, C8): seven of the
eleven real union members carry data beyond `value` — `date.recurring`, `choice.options`, `rating.max`,
`link.text`, `location`'s composite — so a twelfth almost certainly would too, and serializing `value`
alone would have dropped it while the spec claimed the arm was lossless. **`JSON.stringify(value)` on
its own is also unsafe**: `JSON.stringify(undefined)` returns the *value* `undefined`, not a string,
and TypeScript's `stringify(value: any): string` signature hides that from `tsc` — so a stored row with
no `value` key (the ordinary absent shape, since `JSON.stringify` omits undefined-valued properties on
the way in) rendered the literal token `undefined` into the export: the same placeholder-as-data defect
as `[object Object]`, one wave later. Serializing an object is total — `JSON.stringify({})` is `"{}"` —
which is why the rule is written as "every field except `type`/`label`" rather than as a value cast.

The `void _exhaustive` line is load-bearing and was missing from this block until 2026-08-06 (found by
the T2 second fix wave): without it the binding is assigned-but-never-used, `@typescript-eslint/no-unused-vars`
warns, and the gate demands **zero eslint output lines**, not merely exit 0 — so the block as first
written could not clear this repo's own gates. `void` is a reference, so the `never` assignment above it
still fails the build the moment a twelfth union member exists. An `eslint-disable` comment would NOT
be acceptable here for the same reason `/* v8 ignore */` is not: it turns a gate off instead of
satisfying it.

A twelfth union member is a **compile** error on the `never` binding, and the arm is **covered by its
own oracle**: build a deliberately invalid input with `as unknown as SectionInput` and assert the
rendered line, exactly as `sectionTemplates.test.ts:150-153` does for its own guard. `search.ts`'s
type-only guard (M13-N8) is the *other* precedent and does not apply here: that switch has no
`default:` at all.

**Returning the `never` value itself is not acceptable** — `sectionsRepo.ts:35` parses `inputs` out of
a JSON string with an unchecked `as SectionInput[]`, so an unknown type is reachable from stored data,
and returning the object emits `[object Object]` into the artifact §15.2 calls complete.

**Nor does the arm throw** (ruled 2026-08-06 after the T2 re-review, which asked the question the
first amendment left open — see C6 in the Correction Log). A throw makes one unrecognised stored row
un-export the **entire vault**, which is the lock-in §15.2's no-lock-in claim exists to prevent, and
it contradicts D-M14-24's ruled forgiving stance on the import side (unknown entries warn and skip,
valid ones survive). The export is the user's escape hatch; a hatch that refuses to open because one
row is strange is the failure mode, not the safeguard. So the arm **degrades instead of failing**: it
renders the input's data as JSON under the input's own raw `type` (initial-capitalised like any
other), nothing is silently `[object Object]` or `undefined`, and the rest of the vault still leaves
the building. `String(...)` is not enough — it is what produced `[object Object]`.

**The export degrades silently, and that asymmetry with D-M14-24 is accepted, not overlooked** (C9,
ruled 2026-08-06). The import warns on an unknown entry; the export cannot, because `exportMarkdown`
returns a bare `string` and D-M14-6 fixes `exportVaultAction`'s shape at `{ markdown: string }`. A
warnings channel would be a signature change in both, and it would buy little: the rendered line
already names the unrecognised type and carries the row's whole payload, so the artifact is
self-describing to the human reading it. If a later milestone wants a warnings channel, that is a
D-M14-6 change, not a T2 one.

**A coverage-suppression comment (`/* v8 ignore */`, `istanbul ignore`, `c8 ignore`) is never an
acceptable way to satisfy the `src/domain/**: 100` gate** — see NON-NEGOTIABLES.

Per-type value formatting:

| type | value |
|---|---|
| `text` | the string |
| `tags` | joined `, ` |
| `bullets` | joined ` / ` |
| `fields` | pairs as `k=v`, joined `, ` |
| `number` | the number, or `—` when `null` |
| `date` | the `YYYY-MM-DD` string, with ` (recurring)` appended when `recurring` — but a `value` of `''` renders as bare `—` with **no** ` (recurring)` suffix |
| `choice` | the selected option |
| `toggle` | `Yes` / `No` |
| `rating` | `{value}/{max}` |
| `link` | `{text} ({value})`, or just `{value}` when `text` is `''` — but a `value` (the URL) of `''` renders as bare `—` **whatever `text` holds** |
| `location` | the `place`, or `—` when `place` is `''` |

**NOTHING PREVENTS THE EXPORT FROM BEING PRODUCED** (ruled 2026-08-07 after the T2 sixth review,
C16). `exportMarkdown` does not throw. Not for an unknown input type, not for a malformed value, not
for a missing or `null` attribute — **no input, however broken, may stop the file being written**. The
no-throw stance was first ruled for the unknown-input arm alone (C6), and the escaping waves then
breached it through a different door: ten `escapeNewlines(s: string)` call sites over data this same
decision insists is unvalidated, so a single `null` attribute crashed the whole export where it had
previously rendered `- Birthday: null` — ugly, but the file opened. That is live, not theoretical:
`toPersonDoc` (`peopleRepo.ts:41-49`) copies raw attributes through a generic type assertion over
network data, and **standing warning 2** records that `scripts/setup-appwrite.ts` is broken, so
attributes are genuinely absent on existing instances and read back `null`/`undefined`. Therefore
**every helper on a rendering path must be total** — the escape helper takes `unknown` and coerces,
it does not take `string` and trust. State the stance as a property of the function, not of one arm.

**"Total" means against ANY value, not against `null`/`undefined`** (corrected 2026-08-08 after the T3
final review, A6 — and this is the ninth instance of the milestone's signature shape, this time inside
a test *named* for the invariant). `String(s)` is **not** a total coercion: `String({toString: 1})`
throws `TypeError: Cannot convert object to primitive value`, because `ToPrimitive` finds neither
`toString` nor `valueOf` callable. `JSON.parse` produces such objects from ordinary text, and
`sectionsRepo.ts:35` parses `inputs` with an unchecked cast — the same reachability argument this
decision already makes for `input.type` and `[null]`.

**Stated as a property, because the list form has now failed twice** (rewritten 2026-08-08 after the
T2b review, D2 — the first version of this paragraph said "twelve slots" and enumerated them, and the
enumeration was short by two): **every coercion, concatenation, interpolation, `join` and ARITHMETIC
operation on `exportMarkdown`'s rendering path must be total.** `ToPrimitive` is the hazard, and it is
reached by `String(x)`, by a template literal, by `+`, by `Array.prototype.join`, **and by `-`** — an
arithmetic operator is `ToNumber`, which is `ToPrimitive`, which is the identical hazard. The fix is
the one T3 already proved on the import side — a `safeString` that wraps the coercion in `try`/`catch`
— applied at every one of them, plus a total numeric equivalent wherever the operation is arithmetic
rather than string-producing (see the comparator bullet below).

The following list is **descriptive, not the scope** — the sentence above is the scope: every
`escapeNewlines` caller; `String(input.value)` for `number`; the `date` concatenation; the `fields`
`` `${k}=${v}` `` template; `Array.join` for `tags`/`bullets`; the `link` and `rating` interpolations;
`formatCadenceInterval`'s **catch-block** fallback (found by the T2b implementer, not by this
decision, and sharp: a second throw inside a `catch` propagates uncaught); and `sectionsFor`'s
comparator, **both** its `$id` tiebreak and its `order` primary key. Note that `location` was listed
here in error and is **not** an interpolation site: that arm hands `place` to `orDash` unconverted and
is made total downstream by `inputLine`'s `escapeNewlines`.

**And its oracle must be derived, exactly as D-M14-27's is.** The existing test
`exportMarkdown — the escape helper is TOTAL, never throws` enumerates `null` and `undefined`, which is
why twelve live throws sat underneath it. Replace the enumeration with a generated sweep: every slot ×
a hostile-value set that includes at minimum `null`, `undefined`, `{toString: 1}`, `Object.create(null)`,
a `Symbol`, and a getter that throws. **Mechanical acceptance criterion:** reverting any single total
coercion **on `exportMarkdown`'s rendering path** back to its raw form must fail that sweep alone.
(Rescoped 2026-08-08 after the T2b review, D4: the criterion said "any single `safeString`", and T2b
correctly made `safeString` **shared** with T3's parse path rather than writing a second helper — so
four `safeString` sites now exist that the export sweep cannot and should not touch, and the sentence
was literally unsatisfiable.)

**The sweep's derivation must cover NUMBER leaves over the whole vault graph, not only string leaves**
(added 2026-08-08 after the T2b review, B7 — the eleventh instance of this milestone's signature
shape, and the second time the *derivation axis* rather than the fixture was the thing scoped to
cases). T2b walked string leaves across the entire graph and scoped its number leaves to
`sections[i].inputs`, on the argument that `order`/`hue`/`sensitive` are DB-typed Appwrite attributes
that cannot hold an object. **That argument is refuted by this decision's own `$id` ruling:**
`sectionsRepo.ts:27-38` reads `$id` and `order` off the *same* `raw` object through the *same*
unchecked generic assertion, in the same expression — there is no reachability story that admits one
and excludes the other. It is also empirically unnecessary: widening the walk to the whole graph was
measured at **zero** false failures and two real ones.

**Three further oracle properties the sweep must hold** (added in the same wave, each from a mutant
that survived all 10859 tests):
- **Presence, not only absence.** A sweep that asserts "this did not throw" is satisfied by a
  path-application helper that silently returns the *unmutated* fixture — neutering T2b's `withAt` left
  all 468 cases passing while nothing was being tested. The sweep must assert that the mutation was
  actually applied.
- **The hostile set's required SHAPES are pinned BY BEHAVIOUR** (sharpened 2026-08-08 after the T2b
  re-review, S2 — this clause first said "MEMBERSHIP is pinned, not its size", and read literally an
  assertion over the set's **labels** is a membership assertion, which is exactly what shipped. A
  label is inert data no coercion ever touches: replacing the three `ToPrimitive`-hostile *values*
  with benign strings while leaving their labels alone passed the membership test **and silently
  retired SIXTEEN of the eighteen acceptance sites** against the sweep alone — fifteen against the
  whole file — with the full suite green. (Corrected 2026-08-08 after the second re-review, S-count:
  this said "six", the fourth consecutive under-reported count on this branch. Under-reporting is the
  safe direction, but treat every count in this document as a **floor**, per M14-N3.) Guarding the set with a
  case-count threshold has the same hole by a different door. The oracle must assert **what each value
  is for** — every value that is supposed to throw under `ToPrimitive` is asserted to actually throw,
  and the benign ones are asserted to be what they claim. That is the difference between an oracle and
  a spelling test.
- **The fixture's per-area coverage is asserted per area.** A test *named* for "at least one leaf per
  structural area" that *asserts* two aggregate counts is this milestone's signature defect occurring
  inside the test written to prevent it; under it, deleting the second section — which exists solely so
  the comparator is invoked at all — stays green and silently retires the comparator's guards.

**Where the boundary sits** (ruled 2026-08-07, so the two cases left open by the seventh fix wave are
decisions rather than omissions):

- **A malformed ELEMENT inside `section.inputs` is in scope and must not throw.** `sectionsRepo.ts:35`
  is `JSON.parse(raw.payload) as SectionInput[]`, so a stored payload of `[null]` is exactly as
  reachable as the unknown `type` string this decision already escapes for — and `inputLine` reads
  `input.type` *before* any per-type arm runs, so a null element crashes the export before the
  switch's fallback can help it. Guard at the **top of `inputLine`**, before the switch: an element
  that is not a non-null object renders a total placeholder line carrying its JSON. Placing the guard
  there rather than inside `formatInputValue` leaves the `never` exhaustiveness arm — hardened across
  four review waves — untouched. **An ARRAY element takes the same guard** (added 2026-08-07, C-A13):
  an array is `typeof 'object'`, so letting it fall through to the unknown-type arm prints the literal
  token `undefined` twice — in the type slot and the label slot — which is the exact thing that arm's
  own rule forbids, and `Object.entries` → rebuilt object → `JSON.stringify` turns `[1,2]` into
  `{"0":1,"1":2}`, destroying the fact that it was an array. The guard's predicate is therefore
  `typeof input !== 'object' || input === null || Array.isArray(input)`.
- **The boundary, stated properly** (rewritten 2026-08-07 after the T2 eighth review, C17 — the first
  wording drew the line at "the caller's own construction", which is about *arrayness* and left the
  array's ELEMENTS ambiguous under an absolute no-throw rule; and **rewritten again 2026-08-08 after
  the T2b review, D3, because as worded it deleted its own justification** — `toPersonDoc` and
  `toSectionDoc` *both* construct field-by-field, and this decision's reachability argument for the
  entire A11 `escapeNewlines` fix **is** `toPersonDoc`'s field-by-field copy, so the second clause read
  literally cancelled the first. The distinction is about the **source of a VALUE**, not the shape of
  the copying code): **a VALUE that reaches this module through an unchecked parse or cast —
  `JSON.parse`, or a generic type assertion over network JSON — is in scope, however it was
  subsequently copied. A DOCUMENT's own structure is out of scope, because the repo validates it by
  dereferencing it, so a malformed one throws inside the repo before this module is called.**
  Individual attribute values are in scope: nothing validates them. This ambiguity was load-bearing
  rather than cosmetic — the T2b implementer's argument for excluding `section.order` rested entirely
  on it. The
  `inputs` case is in scope because `sectionsRepo.ts:35` is `JSON.parse(raw.payload) as SectionInput[]`
  and a stored `[null]` survives that untouched. A `null` top-level array — or a `null` **element** of
  `people`/`circles`/`sections` — is out of scope for a concrete reason, not a stylistic one:
  `peopleRepo.toPersonDoc` and the sections mapper dereference fields per document, so a malformed
  document throws **inside the repo**, before `exportMarkdown` is ever called. Guarding here would be
  guarding a state this module cannot receive. A future caller that can produce one is a change to
  D-M14-6 and is fixed at that caller.
- **Everything on the rendering path must be total, including the comparators.** `sectionsFor`'s
  tiebreak is the subtle one: `a.$id.localeCompare(b.$id)` throws on a non-string **receiver** while
  coercing its argument, so whether a bad `$id` crashes depends on which comparator position it lands
  in — engine- and array-length-dependent, which is the worst way for a bug to behave. Use
  `safeString(a.$id).localeCompare(safeString(b.$id))`.
  **`a.order - b.order` is NOT total** (corrected 2026-08-08 after the T2b review, D1 — this sentence
  previously read "`a.order - b.order` is already total (a `NaN` difference falls through to the
  tiebreak)", which was true under the OLD meaning of total and false under the definition four
  bullets above, which the same wave introduced and did not carry down to here. Tenth instance of the
  milestone's signature shape, and the shortest possible travel distance for one: the correction and
  the sentence it invalidated shipped in the same edit). `-` is `ToNumber`, hence `ToPrimitive`, hence
  the identical hazard: `{toString: 1}`, `Object.create(null)`, a `Symbol` and a throwing getter all
  throw out of `exportMarkdown` through this operator — **verified directly against the built module,
  not inferred.** Note that `Number(x)` does **not** fix it (`Number(Symbol())` throws too): the
  coercion must be wrapped, e.g. a `safeNumber` that returns `0` for anything non-finite or throwing.

  **What that does to ordering, stated correctly** (corrected 2026-08-08 after the T2b re-review, S1 —
  this bullet previously claimed mapping non-finite to `0` *preserves* the accepted behaviour "because
  `NaN || x` and `0 || x` both fall through to the tiebreak". **That is false whenever the other
  operand is finite**, and it was demonstrated against the built module rather than argued: `NaN - 5`
  is `NaN`, which is falsy, so `$id` decides; `0 - 5` is `-5`, which is **truthy**, so `order` decides.
  A `NaN`-order section renders BEFORE an `order: 5` sibling under the fix and AFTER it under the old
  comparator. The claim was true only for the all-non-finite configuration — the only one the fixture
  built. **Twelfth** instance of this milestone's signature shape, the second consecutive one in this
  same bullet, and the wording was copied verbatim into two code comments, so spec prose was doing
  damage downstream):

  **The rule is: a non-finite or hostile `order` sorts as `0`, and that CHANGES its position relative
  to finite-`order` siblings.** This is accepted, not merely tolerated — sorting a malformed row
  deterministically at `0` is better than having `$id` reorder it arbitrarily. It must be **pinned by
  an oracle using a MIXED pair** (one non-finite `order` against one finite `order`); a fixture that
  puts `NaN` on both elements is the single configuration in which the guard, the fallback value and
  the catch return are all indistinguishable from each other.

  **And `safeNumber`'s degraded VALUE is pinned, exactly as `safeString`'s is.** The `try`/`catch`
  alone provides totality; `Number.isFinite(n) ? n : 0` exists *purely* to fix the ordering of
  malformed rows, which is the degraded-value class the presence rule already covers. Left unoracled,
  dropping the finite guard, changing `0` to any other number, and returning `NaN` from the catch all
  survive the entire suite.
  **And the fixture that proves it must not depend on comparator call order** (C18, added 2026-08-07;
  **generalised 2026-08-08 after the T2b second re-review, S-C18**): ECMAScript leaves the order of
  comparator calls unspecified, so a fixture built around "V8 compares `arr[1]` against `arr[0]` first"
  is correct today and degrades to **vacuous** on a Node upgrade — passing while the bug is back, which
  is the silent-coverage-loss class C15 exists to prevent.

  The original remedy — *"give every tied element the malformed key"* — was written for the `$id`
  tiebreak and is **wrong as a general rule, and directly contradicts the MIXED-pair requirement four
  lines above it**: a mixed pair has one *finite* element by definition, so it cannot give every
  element the malformed key, and following the sentence literally rebuilds the both-`NaN` fixture this
  same bullet condemns. Its "receiver position" is also `localeCompare`'s vocabulary — `-` is
  `ToNumber` and has no receiver. This is the **third consecutive wave** in which an amendment to this
  one bullet invalidated a neighbouring sentence in it (D1 tenth instance, S1 twelfth, this one
  thirteenth); the bullet is now the milestone's most-corrected paragraph and should be read with that
  in mind.

  **The general property, which is what both cases actually need:** the fixture must be small and
  simple enough that the comparator is **antisymmetric and transitive over it under HEAD and under
  every mutant the fixture is written to kill** — verified by evaluating the comparator over every
  input permutation, **not** by reasoning about a particular engine's sort. A consistent comparator
  makes the sorted result algorithm-independent, so engine order stops mattering by construction
  rather than by luck. For the `$id` tiebreak that is achieved by giving every tied element a
  malformed `$id`. For `safeNumber`'s degraded value it is achieved by **isolating each mutant in its
  own two-element MIXED pair**, because a three-element mixed fixture becomes **cyclic** under the
  catch-returns-`NaN` mutant (measured: 6 permutations, 3 distinct results) and is therefore
  engine-dependent — which is the real reason, not "V8 never compared that pair".

**THE INVARIANT — this sentence is the contract, and nothing below it narrows the sentence:** *no
rendered line contains a CR/LF except the ones this grammar emits itself.* Every CR/LF inside **every
string this document interpolates, without exception**, is replaced by the two characters `\n` before
its line is emitted — and that includes strings a future edit adds. (Ruled 2026-08-06 after the T2
third review as a value-only rule, C10; widened to a list of ten after the fourth review, C11; and
**rewritten as an invariant after the fifth, C13, because the list of ten was itself incomplete —
it omitted `input.type`, which is arbitrary stored data on the unknown-input path, and
`vault.exportedAt`, which D-M14-26 deliberately makes a caller-injected parameter precisely so the
module cannot assume its shape**.)

As of this writing the interpolated strings are `person.name`, the resolved circle name, the
city/country pair, `person.bday`, `person.lastContactAt`, the resolved introducer's name, `person.met`,
`section.title`, `section.description`, `input.label`, `input.type` (via `capitalize`),
`vault.exportedAt`, **the formatted cadence interval — `cadence.unit` and `cadence.every` both reach
the document through `formatCadenceInterval`** — and the input value. **That list is descriptive, not
normative** — an enumeration is a scope, and this one has now failed three times. A new interpolation
is covered by the invariant on the day it is written, not on the day someone remembers to amend this
paragraph. Escape at the interpolation site, never inside a shared helper: `formatCadenceInterval`
lives in `cadence.ts` and is shared with the digest and the profile UI, and THE INVARIANT is a property
of **this document**, not of that formatter.

**The invariant needs an invariant-shaped oracle, and its FIXTURE must be derived, not enumerated**
(B13, corrected 2026-08-07 by B14). Per-slot tests localise a failure and are worth keeping, but a
suite of them grows only when someone remembers to grow it — which is how `input.type` and
`exportedAt` were missed. So: one test emits the forgery payload through every slot and asserts, over
the output's LINES, that none equals `## Fake Person` or `- Circle: Nope` — no expected string, so the
assertion survives a fifteenth slot.

That is necessary and **not sufficient**, which the T2 fifth review proved by experiment: with a
line-based assertion already in place, adding a raw `- Address: ${person.addr}` interpolation to the
implementation left the whole suite green, because the fixture named fourteen fields and `addr` was
not among them. **A generalized assertion over an enumerated fixture is still an enumeration.** So the
invariant fixture is built by **replacing every string-valued field of the standard fixture objects
programmatically** — walk the fixture recursively (into arrays and nested objects) and overwrite every
string leaf with the payload — never by hand-listing slots. A field added to `PersonDoc` or
`SectionDoc` tomorrow is then carried into the oracle the day it exists.

**The restore list is where the enumeration went, and it needs its own two rules** (C15, added
2026-08-07). Forging every string breaks the object graph — a forged `circleId`/`viaId`/`personId`
resolves to nothing — so a few identity keys must be restored for the forged *content* to render at
all. That restore list is a hand-maintained enumeration inside a mechanism built to end
hand-maintained enumerations, and the T2 sixth review demonstrated the hole in two steps: with the
`via.name` escape removed **and** the `viaId` restore removed, the invariant test **passed**, because
the via lookup no longer resolved and the slot simply stopped rendering. Coverage vanished silently
while the suite stayed green. So:

1. **Only keys that are never interpolated may be restored** (`$id`, `circleId`, `viaId`, `personId`
   qualify — they are used for lookup and sorting, never printed). Restoring an *interpolated* key —
   `type` is the live case, restored so the eleven known arms still render — requires a separate
   forged instance of that slot in the same fixture, exactly as the unknown-`type` input already
   provides.
2. **The invariant oracle asserts PRESENCE as well as absence.** A test that only checks "no forged
   line appears" is satisfied by a document that rendered nothing. It must also assert the escaped
   payload appears — at least once per structural line type, or a counted number of occurrences — so
   that a restore-list omission fails loudly instead of quietly reducing coverage. The self-proof test
   that walks the forged object must likewise assert **every** string leaf is the payload, not three
   named ones; three named ones is an enumeration one level down.

Escaping the value alone left six forgeable slots, and the cheapest of them is not the value:
**`section.description` is emitted on its own line with no prefix**, so a description beginning with a
newline produces a person block that is not merely indistinguishable from a real one — it is
byte-identical.

This is reachable inside M14, not hypothetically: D-M14-24's JSON arm accepts a user-supplied
`SectionTemplate[]` with arbitrary `title`/`description` strings, `importTemplatesAction` →
`sectionTemplatesRepo.createMany` → `instantiateOnPerson` writes them onto `SectionDoc.title` and
`.description`, and `sections-sample.json` is a file the User Test tells a human to pick. `person.name`
is reachable the same way through T3's vCard `FN`.

Note what this is and is not: **no M14 import arm parses the Markdown export back** — D-M14-24's JSON
arm takes `SectionTemplate[]`, and the vCard/iCal arms take contacts and events — so §15.2's
"re-importable" describes a property of the format, not a shipped round-trip. That lowers the stakes
from correctness to format integrity; it does not make a forgeable document acceptable. **The
transform is deliberately not injective** (C12): a string containing the two literal characters `\`
`n` and a string containing a real newline both render as `\n`. That is acceptable precisely because
no importer exists — and the milestone that writes one must introduce backslash-escaping (`\` → `\\`)
*before* relying on this, or it will read forged newlines back out of literal text.

An empty string or empty array value renders as `—`. The `date` and `link` rows spell their empty
cases out because the row and that sentence would otherwise contradict each other (corrected
2026-08-06 after the T2 review): the dash wins, and it wins alone — `— (recurring)` and `Site ()` are
both wrong. This is not a hypothetical state: `instantiateOnPerson` (`sectionTemplates.ts:104`)
creates `{ type: 'link', label, value: '', text: '' }` for every link input dropped from a template.

**Ordering (byte-stability — two exports of the same vault are identical).** People in `people` array
order; a person's sections by `order` then `$id` (`a.order - b.order || a.$id.localeCompare(b.$id)`,
the house shape at `digest.ts:112`, `gifts.ts:23`, `search.ts:62`); inputs in array order; templates in
array order. **The sort fixture must make `$id` order FIGHT `order`** (added 2026-08-06 after the T2
re-review, which found that dropping the `order` key entirely left the whole suite green): every
fixture up to that point happened to be in `$id`-lexical order already, so the primary key was
unpinned while the tiebreak looked proven. At least one pair must have the lexically-earlier `$id`
carrying the **higher** `order`, alongside an equal-`order` pair for the tiebreak. `$id`s are
`ID.unique()` in production, so an ignored `order` means arbitrary section order in every real export.

**Purity is a contract, not a description.** `exportMarkdown` must not mutate its input: sort on a copy
(`[...vault.sections]`), and pin it with an oracle that snapshots `vault.sections`/`vault.people` ids
before the call and `toEqual`s them after. Output-identical variants — `.sort().filter()` instead of
`.filter().sort()` — sort the caller's array **in place**, and T5 hands these arrays straight off the
repos, so only a purity assertion can see the difference.

**Templates block.** `## Section templates` followed by `JSON.stringify(vault.templates, null, 2)`
inside a ```` ```json ```` fence.

**Block separation (added 2026-08-06 after the T2 review — T3/T4 parse this back, so it cannot live
only in D-M14-8's example).** The header, each person block, each section block and the templates
block are joined by exactly one blank line (`\n\n`). The returned string ends with exactly one
trailing newline.

**The `__removed__` tombstone is NOT T2's to render.** D-M14-16 writes `viaId = REMOVED_VIA_ID` and
deliberately preserves `met`; D-M14-17 renders that as *a removed contact*. Under the `Introduced by`
rule above the sentinel is merely "unresolvable", so T2's export drops both the introduction and the
preserved `met` — inconsistent with D-M14-17 and with §15.2's "complete". **Ruled: the export renders
the sentinel as `- Introduced by: a removed contact` (plus ` ({met})` when `met` is non-empty), and
T5 owns that branch**, because `REMOVED_VIA_ID` is born in T5 (`src/data/schema.ts`) and T2 hard-coding
the literal `'__removed__'` ahead of it would create exactly the second hand-maintained copy M13-N8
exists to warn about. T5's brief must carry this, and T5 must add the branch and its oracle to
`portability.ts` / `portability.test.ts`. **The branch sits ABOVE the resolve-or-omit check** — the
sentinel is unresolvable by construction, so a branch placed after it can never run. That is the same
"one branch above the fail-closed one" shape D-M14-17 spells out for `introGraph`, and it is stated
here because the table row above is what a T5 implementer reads while writing it.

### D-M14-27 — the three parse functions: signatures, result shapes, and the T3/T4 boundary (added before the T3 dispatch)

The task plan's T3 row says "`parseVCard` / `parseICal` / `parseVaultJson` → `IncomingContact[]`". That
is wrong for two of the three — the iCal arm yields events and the JSON arm yields section templates,
neither of which is a contact — and no decision anywhere defined `IncomingContact`, the warning
discipline, or where parsing stops and merging begins. Ruled here, before T3, so T4 does not inherit
a boundary drawn by an implementer.

```ts
export interface IncomingContact {
  name: string      // FN, else `${given} ${family}` from N; a card with neither is skipped
  bday: string      // 'YYYY-MM-DD', or '' when absent or unparseable (D-M14-22)
  city: string      // ADR component 4 (locality), '' when absent
  country: string   // ADR component 7, '' when absent
  addr: string      // 'street, locality' when both non-empty, else whichever is, else ''
  email: string     // first EMAIL, '' when absent
  phone: string     // first TEL, '' when absent
  org: string       // first ORG, '' when absent
}

export interface IncomingEvent {
  firstName: string // the half BEFORE ' — ' in SUMMARY, trimmed
  title: string     // the half AFTER, trimmed
  date: string      // 'YYYY-MM-DD', from DTSTART's date part
}

export interface ParseResult<T> { items: T[]; warnings: string[] }

export function parseVCard(text: string): ParseResult<IncomingContact>
export function parseICal(text: string): ParseResult<IncomingEvent>
export function parseVaultJson(text: string): ParseResult<SectionTemplate>
```

All three are **pure, synchronous, and take the file's TEXT** — reading a `File` into a string is the
view's job (T7), so nothing in `src/domain/**` touches a browser API. All three are **forgiving per
item** (D14): one malformed entry warns and is skipped, and every valid entry in the same file still
lands. A file that yields nothing returns `{ items: [], warnings: [...] }` — never a throw. Warnings
are user-facing sentences, and they are shown in T7's import preview.

**The T3/T4 boundary.** T3 knows nothing about the vault: no matching, no ambiguity, no fill-vs-conflict,
no person ids. Every vault-relative decision — D-M14-9's predicate, D-M14-10's ambiguity skip,
D-M14-12's fill-empty-only, D-M14-13's Contact section, and D-M14-23's "which person is this event's"
— is **T4's**. This also settled D-M14-11's own inconsistency: its text *used to say*
`planImport(files, vault)` while the task plan said `planImport(incoming, vault)`. **The task plan was
right** — `planImport` takes already-parsed data, never raw text, so parse failures cannot masquerade
as merge outcomes. (D-M14-11's own prose was not actually rewritten to match until wave 21; it is
correct there now, and D-M14-11 is the place to read the signature.)

**vCard lexing (D-M14-22's mechanics, made explicit).** Unfold first: a line beginning with a space or
tab continues the previous one (RFC 6350 §3.2), and the single leading whitespace character is
dropped. Then split cards on `BEGIN:VCARD` / `END:VCARD`; a `BEGIN` with no matching `END` warns and
is skipped, and lines outside any card are ignored silently. A property line matches on its **name up
to the first `:` or `;`**, upper-cased for comparison; parameters between the name and the `:` are
discarded (`EMAIL;TYPE=INTERNET:` is an `EMAIL`). The value is everything after the first unescaped
`:`. Unescape `\\`, `\;`, `\,` and `\n` (→ newline) in values, and split structured values (`ADR`,
`N`) on **unescaped `;`** only — an exporter writes `ADR:;;Main St\, Apt 4;Vienna;;;Austria`, and a
naive split would shear the street.

**`BDAY` normalisation.** Accept `YYYY-MM-DD` and the basic form `YYYYMMDD` (both are the same
information and every real exporter emits one of them), with month `01`–`12` and day `01`–`31`;
normalise to `YYYY-MM-DD`. Everything else — a `--MMDD` floating birthday, a datetime, a partial
date — is dropped to `''` **with a warning naming the contact**, never guessed (D-M14-22).

**Duplicate properties.** First occurrence of `EMAIL`, `TEL`, `ORG` and `BDAY` wins; each later one
warns and is dropped. First `ADR` wins on the same terms. **Duplicate `FN` and `N` are
first-NON-EMPTY-wins, and silently** (added 2026-08-07, C5): they are not warned because every real
exporter emits exactly one, and the non-empty qualifier matters — locking in a leading `FN:` with an
empty value would discard a real name on the next line and fall back to `N`.

**iCal.** Unfold as above — `toICS`'s own `foldLine` (`events.ts:209`) folds any property line over 75
octets, so our own exports need unfolding before matching. Values are unescaped with the same set
`icsEscape` (`events.ts:197`) writes — `\\`, `\;`, `\,`, `\n` — so an export/import round-trip through
a title containing a comma is closed. Split on `BEGIN:VEVENT` / `END:VEVENT`; a `BEGIN` with no `END`
warns. `SUMMARY` must contain the separator ` — ` (space, **EM DASH U+2014**, space — verified against
`evDisplay` at `events.ts:74`, whose separator is codepoint `0x2014`); one without it warns and is
skipped, and so does one whose half either side of the separator is empty. A `SUMMARY` containing the
separator more than once splits on the **first** occurrence.
`DTSTART` accepts `YYYYMMDD` and `YYYYMMDDTHHMMSS[Z]` (the date part is taken; D-M14-23) — anything
else, or a missing `DTSTART`, warns and skips the event. `RRULE` and every other property are ignored
silently. Note that "which person" is NOT decided here (see the boundary above): T3 returns
`firstName`, T4 resolves it and owns the 0-or-2+ skip.

**JSON — ⚠ SUPERSEDED BY D-M14-28. READ THAT FIRST.** (Struck 2026-08-08, wave 26, after the T3b
review, E1. D-M14-28 rules that `importTemplates` **owns** the JSON arm and that every divergence is
resolved by **deleting T3's version**. This paragraph described T3's deleted parser; it was never
annotated, so it kept reading as normative while being **false on nearly every clause at HEAD** — and
T4 and T7 are told to read D-M14-27 for the JSON arm's contract, so they would have built against a
parser that no longer exists.)

**What is still true of the JSON arm** — and the only clauses of the paragraph below that bind:
`JSON.parse` inside a `try` so a parse failure warns rather than throws; an unknown `type` is coerced
to `'text'` with a warning, never dropped; the twelve `TemplateInputType` strings are validated through
a compile-checked table; **extra properties are dropped, so the result is a `SectionTemplate` and never
the caller's object with extra keys riding along**; and the NO-INPUT-MAY-THROW invariant in the next
paragraph. Everything else — the non-array payload, blank titles, absent/blank `label`, absent
`inputs`, and the `options` rule below — **is `importTemplates`' behaviour now, not this text's.**

Note in particular that **C4's rescue of the `options` clause no longer stands**: its surviving
justification was "it makes `options` total on the `TemplateInput` this function constructs", and
`importTemplates` returns `{ label, type }` with no `options` key and no warning for a `choice` with no
options. The clause is not re-ruled here — it is **retired**, because D-M14-28 chose the shipped owner
with its behaviour, and re-imposing this rule on it would be reconciliation, which that decision
forbids.

The original text is retained below **for history only**. It is not the contract.

**JSON (HISTORICAL — T3's deleted parser).** `JSON.parse` inside a `try`; a parse failure returns `{ items: [], warnings: ['…'] }` rather
than throwing. A payload that is not an array is the same case. Then per element: an element that is
not an object, or whose `title` is absent or not a non-empty string, warns and is skipped;
`description` defaults to `''` and `sensitive` to `false` when absent or of the wrong type; `inputs`
defaults to `[]` when absent, and a non-array `inputs` warns and skips the template. Per input: `label`
must be a non-empty string or the input is dropped with a warning; `type` must be one of the **twelve**
`TemplateInputType` strings — an unknown one is **coerced to `'text'` with a warning** (D-M14-24), not
dropped; `options` is carried through only for `'choice'`, and only when it is an array of strings —
**otherwise `[]` with a warning, and "otherwise" includes the key being ABSENT**, not only malformed.
(Corrected 2026-08-07 after the T3 review, C4: the original clause justified this with "since M3's
editor reads it unguarded", which is **false about the repo** — every read is guarded, at
`sectionTemplates.ts:24-25`, `:97`, `:129`, `:203` and seven sites in `SectionBuilder.tsx`. The rule
survives on a different ground: it makes `options` total on the `TemplateInput` this function
constructs. It is deliberately asymmetric with an absent `inputs`, which defaults to `[]` silently —
a template with no inputs is an ordinary thing a user may write, while a `choice` with no options is
a broken input that the user should be told about.) Extra properties are dropped:
the result is a `SectionTemplate`, never the caller's object with extra keys riding along.

**NO INPUT MAY THROW — the mirror of D-M14-26's export rule.** These three functions take arbitrary
user-supplied file bytes: the whole point of a file picker is that the app does not control what
arrives. So the same invariant D-M14-26 states for the export holds here in the other direction —
**no input, however malformed, truncated, enormous, or wrongly-typed, may throw**; a file that makes
no sense yields `{ items: [], warnings: [...] }`. Every helper on a parse path must be total, and
`String(x)`-style coercion at the boundary is preferred to a type annotation that only *claims* the
value is a string (M14-N2: an annotation erases at runtime and buys no protection). This is stated as
an invariant, not as a list of malformed shapes to handle — that framing failed six times on T2.
**Its oracle is a derived fixture, not an enumerated one** (the C15/B14 lesson) — **and the derivation
axis must cross into the class it protects** (corrected 2026-08-07 after the T3 review, C1, which
proved the first recipe here was structurally incapable of that). Truncation ALONE does not work, and
the reason is this decision's own dangling-`BEGIN` rule: every prefix of a `.vcf`/`.ics` ends in an
unterminated block, which the parser is required to discard, so no truncation ever feeds a truncated
*property line* to the builders. Measured on T3's delivered fixture: 320 derived inputs × 3 parsers
produced **four distinct warnings**, all of them "dangling BEGIN" or "not JSON", and exactly ONE of
the 320 ever reached the JSON per-element validation at all. 960 assertions that a well-formed file
parses.

So the corpus must be **block-structure-preserving mutation**, not truncation. **The acceptance
criterion is mechanical and it is the gate — corpus SIZE is not**: remove a `?? ''` guard from
`decomposeAdr` (so a short `ADR` throws) and the derived corpus **alone**, with no other test running,
must kill it. A corpus that cannot do that is an enumeration wearing an invariant's clothes, whatever
its size; a corpus that can is done, however small.

Mutate along these axes, keeping the envelope intact:

- **Landmark offsets, not every offset** (corrected 2026-08-07 after the T3 re-review, C8 — the first
  version of this clause said "for each offset", and that instruction was **measured**: it produced
  92% of the corpus and bought **7 of 52** marginal parse-path signatures, about 2 750 tests per
  marginal signature, because replacing byte *i* with the same character at hundreds of offsets inside
  a name is behaviourally one case). Per line, mutate at `{0, colonIdx−1, colonIdx, colonIdx+1, each
  ';', each '\', last char}` × delete / duplicate / replace, and **vary the replacement character**
  over `{'#', '\', '"', ';', ':', '\n'}` rather than using one. Fewer cases, strictly more lethality
  per case.
- **Structural mutations**: drop one property line, empty one value, swap a `;` for a `:`, insert a
  stray `\`, drop a closing `]`/`}` *inside* a JSON element rather than at the tail.
- **A TYPE-substitution axis for JSON payloads** (C-B10, same wave). Byte-level edits cannot synthesise
  a wrong *JSON type* — no single-character change turns `sections-sample.json` into
  `"inputs": 5` or `"type": {"toString": 1}` — and the entire malformed-value space of the JSON arm is
  type-shaped. That blind spot is not theoretical: 21 289 green tests coexisted with a live
  `TypeError`. So re-serialize the parsed sample with each slot in turn (each template, each of its
  keys, each input, each of its keys) replaced by each of `null, true, 0, "", [], {}, {"toString":1}`.
- Keep the truncation and cross-feeding cases; they cost little. Note for calibration that truncation
  contributed **zero** kills to the acceptance criterion.

**Warnings never embed unbounded file content.** A warning is a sentence shown to a human in T7's
import preview. It may name a contact or quote a short offending token, but a parser that interpolates
a raw line into a warning turns a 1 MB junk line into a 1 MB warning, and a line containing markup or
control characters into a rendering problem in the view. Rule: any file-derived fragment inside a
warning is trimmed and truncated to at most 60 characters with an ellipsis, and its CR/LF are replaced
by the two characters `\n` — the same escaping D-M14-26 requires of the export, for the same reason.

**The twelve `TemplateInputType` strings are validated against a COMPILE-CHECKED table, never a
hand-typed list.** M13-N8 is the standing example of what a hand-maintained parallel list costs, and
the T0 review already caught this exact vocabulary being stated as eleven when it is twelve. So T3
does not write `['text', 'tags', …]` as a bare literal: it derives the runtime set from a
`Record<TemplateInputType, true>` object literal, so that adding a thirteenth member to the union is a
**compile error** (a missing key) rather than a silently-unvalidated type. If that shape cannot be
made to clear the gates, that is a STOP-and-report, not a fallback to a bare array.

### D-M14-29 — the settings PAGE (T8): what it loads, what it injects, and what "refreshed" means (added 2026-08-10, wave 51, before the T8 dispatch)

T7 delivered `SettingsView` with three bubbling callbacks — `onImported`, `onTemplatesImported`,
`onReloaded` — and its own comment says the page decides what each means. That decision does not
exist anywhere in this document, and `ResetPanel.tsx`'s comment says the same thing ("a full reload,
a refetch, etc. — this component has no opinion"). Writing it in the brief would make the brief a
contract source. Ruled here instead, ahead of the dispatch.

**(a) Shape.** `app/(app)/settings/page.tsx` becomes a Client Component (Rule #9 / D6), mirroring
`app/(app)/insights/page.tsx` and `app/(app)/search/page.tsx`: it loads its own data in a mount
effect through `getSettingsData()`, renders `Loading…` before the first resolve, renders the
loader's `{ error }` in a `role="alert"` (Rule #8 — the action returns failure as state, it does not
throw), and otherwise renders `SettingsView`. The per-effect `let active = true` closure with a
cleanup that clears it is **mandatory, not optional** — this page refetches (see (d)), so the M12
whole-branch F1 defect (a shared `useRef` cannot tell an old in-flight load from a new one) applies
here exactly as it does on Insights and Search.

**The stub's `ViewShell` and `LoadDemoDataButton` both go.** `SettingsView` renders the page's own
`data-screen-label="Privacy"` container and its own `<h1>Privacy</h1>`, so a `ViewShell` wrapper
would produce a second heading; no other view page in this repo wraps its view in one.
`app/(app)/settings/page.tsx` is `LoadDemoDataButton`'s **only** call site, so removing it leaves
`src/shell/LoadDemoDataButton.tsx` + its green test orphaned in the tree — **recorded as a residual
for the post-T9 sweep, not deleted by T8** (deleting a component and its tests is a scope T8 has no
review coverage for). The capability survives: `ResetPanel` → `resetDemoAction` wipes and re-seeds
the demo data (D-M14-18), which is M14's ruled surface for it.

**(b) The load.** `getSettingsData` gains `sections`, `events` and `interactions` (D-M14-5, wave 45)
— `sectionsRepo.listAll`, `eventsRepo.listAll`, `interactionsRepo.listAll`, the same three calls
`getCalendarData`/`getInsightsData` already make — **in the existing `Promise.all`**, returning
`{ settings, people, circles, sections, events, interactions }`. Unfiltered and unsorted, exactly as
the existing three are: the archive/hard-delete picker needs the archived people, and no filtering
or ordering rule is invented in a loader. **Its doc comment is corrected in the same commit** — the
current one says the loader "Deliberately does NOT load the vault (sections/interactions/events/…)",
which this widening makes false, and a comment that contradicts its function is how the next reader
is misled. `settings: null` still passes through as the `SeedNotice` state.

**(c) The injection table.** Exactly these props, exactly these actions, no wrapper closures except
where noted:

| `SettingsView` prop | Action |
|---|---|
| `onSetPrivacy` | `setPrivacySettings` |
| `onExportVault` | `exportVaultAction` |
| `onExportCalendar` | `exportCalendarAction` |
| `onApplyImport` | `applyImportAction` |
| `onImportTemplates` | `importTemplatesAction` |
| `onArchivePerson` | `setPersonArchived` |
| `onHardDeletePerson` | `hardDeletePerson` |
| `onResetDemo` | `resetDemoAction` |

**(d) What "refreshed" means — one rule per callback, and they are NOT the same rule.**

1. **`onTemplatesImported` does NOTHING.** The JSON arm imports **section templates** (D-M14-24 /
   D-M14-28), and this page loads no templates — none of its six collections changes. It is a
   deliberate no-op with a comment saying why, and it is **load-bearing that it stays one**: the JSON
   arm sets `PortabilityPanel`'s own `✓ Imported N sections.` feedback *after* calling this callback,
   so a page that refetched-and-remounted here would destroy the only confirmation the user gets.
   **Oracle: after a `.json` import the panel's `✓` line is still on screen and `getSettingsData` has
   been called exactly once.**
2. **`onImported` (the vCard/iCal arm) refetches AND surfaces the summary.** `ImportPreviewModal`
   closes itself on success and `PortabilityPanel` clears the preview, so **nothing anywhere tells
   the user what the import did** unless the page does — the summary is bubbled precisely because it
   has no other home. The page renders it as a `role="status"` line **above** `SettingsView`
   (`role="status"`, not `alert`: this is a success confirmation, and the panels' shared use of
   `alert` for both arms is pre-existing and not T8's to change), with this shape and these five
   counts, each printed separately:

   `✓ Import finished — created {peopleCreated}, merged {peopleMerged}, events added {eventsCreated}, people failed {peopleFailed}, events failed {eventsFailed}.`

   Five numbers because `ApplyImportSummary` carries five and collapsing any two (e.g. summing the
   two failure counts) makes a swap between them invisible. **Its fixture must give all five
   DISTINCT values** — a summary fixture whose counts coincide is not a fixture (rule 4).
3. **`onReloaded` (reset) refetches and CLEARS any import status line.** The account was wiped and
   re-seeded; a stale "✓ Import finished" over a fresh demo vault is a false statement about the data
   on screen.
   **Corrected 2026-08-10, wave 52, by the T8 review's measurement.** This clause was written as
   "clears immediately", and the delivered code's own comment says *"IMMEDIATELY … not only once the
   following refetch happens to land"*. **The strongest property any oracle here actually pins is
   "the clear is NOT gated on the refetch it issued"** — a clear deferred by one macrotask
   (`setTimeout(…, 0)`) survives, because `waitFor` and `user.click` already flush a macrotask. The
   reviewer measured this against its own proposed oracle and reported the failure rather than
   claiming the stronger property. **So: the contract is "not gated on the refetch". The
   same-tick property is UNPINNED and is recorded as such** — thirty-first instance of a claim of the
   form "and this pins X" outrunning its measurement, and the first one caught by the reviewer
   against their own fix.
   **Extended 2026-08-10, wave 53 (re-review R11): the same limit holds on `onImported`'s arm**, and
   wave 52 wrote it as if it were a property of the reset side alone. A one-macrotask delay on
   *setting* the summary survives exactly as a one-macrotask delay on *clearing* it does, for the same
   reason — `waitFor`/`user.click` flush a macrotask. **The pinned property, on BOTH arms, is
   "not gated on the refetch"; neither arm pins same-tick.** A claim corrected in one file of a pair
   is not corrected, and this one was corrected on one arm of a pair.

**(e) The remount, and the exact defect it exists to avoid.** `SettingsView` seeds `settings` and
`people` into local state **once per mount** (D-M11-13's stance, one level down), so fresh props
alone do not reach it: a refetch without a remount changes nothing the user can see. The page
therefore renders `<SettingsView key={…} />` over a counter — **and that counter is incremented in
the same state update that stores the fresh data, NEVER when the refetch is issued.** Keying on the
request instead of the applied result remounts the view against the *old* props, re-seeds it from
stale data, and then the arriving fresh props hit an already-seeded component and are ignored — the
refresh silently does nothing, which is exactly the "component A is correct, component B is correct,
the wire between them isn't" shape Rule #7 exists for.

**Oracle (the crux of this task):** with `getSettingsData` resolving a second time with a roster the
first result did not contain, a person present only in the **second** result is on screen in the
delete-person picker after an import. The second resolve must be genuinely deferred in the test, so
that a key bumped at request time is measurably different from a key bumped at apply time.

**The obligation is TWO-SIDED, and only one side was written (added 2026-08-10, wave 52, after the
T8 review found three surviving mutants on the missing side).** This clause pinned *when the remount
must happen* and was silent on *that it must not happen otherwise* — so a page that also remounts on
a dropped stale resolve, on the summary appearing, or on **every render** (`key={Math.random()}`)
satisfied every word of it and survived the whole suite. **The harm is the one (f) below names in
its own rationale**: a spurious remount wipes an open import preview, an in-flight export modal or a
half-completed two-step delete confirm out from under the user — which is the reason this page
refuses a `logNonce` subscription, so a page that remounts spuriously for its own reasons has the
defect (f) exists to avoid, by another route. **Ruled: the view remounts when fresh data is applied
and at no other time**, and both directions carry an oracle.

**(f) No `logNonce` subscription.** Unlike Insights and Search, this page does **not** subscribe to
`useRefreshStore` (the digest's stance, D-M11-13). The signal means "an interaction was logged"; the
only thing on this page it could change is the interaction count inside D-M14-19's delete confirm
sentence, and a bump remounts `SettingsView` through (e) — which would wipe an open import preview,
an in-flight export modal, or a half-completed two-step delete confirm out from under the user.
Losing a count that is re-read from props the moment a person is selected is the smaller harm.
**Recorded, not fixed here:** (i) the interaction/section/event counts in the delete confirm can be
stale against a write made elsewhere in the same session while this page stays mounted, and (ii) the
`ScopeBar` in the `(app)` layout subscribes only to `logNonce`, so after an archive, a hard delete,
an import or a reset its person picker is stale until the next navigation or reload. Both are
post-T9 sweep material and neither is a T8 regression — (ii) shipped with T7's write paths.

**(g) A refetch that fails follows the existing precedent**: `setError(res.error)` + `setLoaded(null)`,
exactly as Insights and Search do, so the surface is replaced by the `role="alert"` rather than left
showing data the server just failed to confirm. Recorded as the deliberate choice it is.


### D-M14-30 — the whole-branch fix sweep's contract (added 2026-08-10, wave 59, after the whole-branch review)

The whole-branch reviewer found four must-fix and three should-fix items, **every one of them in a
seam no single-task reviewer was positioned to see**. Ruled here, in one decision, because exactly ONE
fix sweep follows.

**(a) The `Load demo data` affordance is RESTORED, and D-M14-29(a)'s ruling on it is REVERSED.**
`main`'s `/settings` was literally `<ViewShell title="Privacy"><LoadDemoDataButton /></ViewShell>`.
T8 replaced that page, and `loadDemoDataAction` now has **zero UI callers repo-wide** — so the branch
**deletes the app's only non-destructive route to demo data**, leaving `ResetPanel` (*"Deletes
everything in your account"*, behind *"this cannot be undone"*) as the only path. Every step of the
User Test after step 1 depends on demo data existing.
**Wave 51 saw the orphaning and filed it as DEAD CODE. That framing is the defect** — the question was
never "is this component still referenced", it was "does the user still have this affordance", and the
two have opposite answers. A component with no render site reads as tidy-up; a removed affordance
reads as a regression. **Ruled: `SettingsView` renders `<LoadDemoDataButton onLoaded={props.onReloaded} />`
at the end of its Reset section**, below `ResetPanel` — additive next to destructive, which is also
the honest ordering. `onReloaded` is the page's existing refetch-and-remount path, so the newly seeded
people appear without the component's `window.location.reload()` default. **Accepted exception, ruled
rather than churned on:** this component calls `loadDemoDataAction` itself instead of taking it as a
prop, which departs from "actions injected as props". It is pre-existing, self-contained and has its
own tests; rewriting it to prop-injection is a later refactor, not this sweep's business. Its doc
comment calls it a *"Temporary Settings dev button"* — **correct that comment**: it is the app's only
additive demo-data affordance. Oracle: the button renders on the composed page, and a click reaches
`loadDemoDataAction` and then refetches.

**(b) A Contact-section `fill` with EMPTY `pairs` is valid output, and both consumers must handle it.**
`buildContactSectionPlan` collapses to `null` only when pairs **and** conflicts are empty, so
`{ op: 'fill', pairs: [], conflicts: [≥1] }` is ordinary output — an incoming contact whose every
Contact field conflicts with what is stored. `portability.test.ts` already builds exactly that shape
while asserting only `conflicts`. Two mutants survive on it:
- `ImportPreviewModal` renders a dangling `Fills Contact: ` with nothing after it, **unlike its two
  length-gated siblings three lines above**. Ruled: length-gate it, the same way.
- `applyImportAction`'s `applyContactSectionFill` issues a byte-identical `sectionsRepo.update`,
  bumping `updatedAt` over a no-op write. Ruled: return before the write when `pairs` is empty.
**Every `op: 'fill'` fixture in the repo has non-empty `pairs`; `pairs: []` appears in zero** — rule 4
again, in a shape no fixture had.

**(c) The empty-`circles` throw is CLOSED, not carried.** `resolveNewPeopleCircleId` does
`[...circles].sort(…)[0].$id`, which throws on an empty array, and `PortabilityPanel.handleFile`
wraps only its `.json` arm — one member of a set of three guarded. The unreachability premise fails
twice: signup lands the user in the app after a failed seed (`SeedNotice`: *"You can keep using the
app in the meantime"*) and `applySeed` writes settings before any circle; and `resetDemoAction` wipes
all twelve collections before reseeding. Ruled: the `.vcf` and `.ics` arms get the same `try`/`catch`
the `.json` arm has, **plus an explicit empty-`circles` check** ahead of the parse **on the `.vcf`
arm only** (corrected 2026-08-10, wave 60, after the seventeenth dissent — this clause read as "both
arms", and the implementer measured that `resolveNewPeopleCircleId` is reachable **only** through
`planContactRow`'s create branch, which only `planImport({ contacts })` can trigger. `planEventRow`
never touches `circles` at all, so pre-checking the `.ics` arm would block a perfectly valid event
import for a condition that cannot affect it. Both arms still get the `try`/`catch`, and a test pins
that an `.ics` import with zero circles is **not** blocked), because a generic
catch would tell the user "something went wrong" when the actual, fixable cause is known:
*"Your account has no circles yet, so imported contacts have nowhere to go. Load the demo data or add
a circle first."* The generic arm keeps its own copy for everything else.

**(d) A successful JSON import must not silently discard its warnings.** `PortabilityPanel` reads
`result.warnings` at exactly one place — `[0]`, inside the zero-items early return — so a file with
one unknown input type reports *"✓ Imported 3 sections."* with no hint that anything was downgraded,
defeating the per-input `ordinal` traceability D-M14-28's wave-26 work exists to provide. Ruled: the
success feedback carries the warnings with it, rendered as a list under the message, in the same
shape `ImportPreviewModal` already uses for its `Warnings` block.

**(e) `candidatesFor` deliberately INCLUDES archived people, and that is now pinned.** Adding an
archived filter to it survives the whole suite, while removing the archived filter from `planEventRow`
dies — a real asymmetry, and the unpinned half is the one that matters: archiving is a **reversible
display state**, so excluding archived people from contact matching would silently create a duplicate
person for someone the user archived last week. `planEventRow` keeps excluding them, which is
consistent with `collect`'s own archived exclusion and means an imported event is never attached to a
person the calendar will not show. **The asymmetry is deliberate; only its unpinned half is the
defect.**

**(f) D-M14-0's fixture table gets a real composition oracle.** The table's four merge/conflict/skip/
create claims are the milestone's headline contract and are joined only in **prose**: nothing anywhere
runs `parseVCard(committed fixture) → planImport(real-seed vault)` end to end. The reviewer hand-traced
all four and they hold today — which is exactly the state in which a change to `fillEmptyOnly` or the
skip guard falsifies the spec's headline table with the suite green. Test-only.

**(g) Residuals that close in this sweep, in the same files:** `row.fills.length >= 0` in
`applyImportAction` (always true — measured surviving), and the unpinned `catch` copies across the
settings panels.
**Two corrections, both from the eighteenth dissent, both measured.** (i) The
**`qualifyingContactSections` endpoints-only scan mutant is ALREADY CLOSED** — the implementer applied
the exact mutation this clause describes and it **dies today**, against a pre-existing
`portability.test.ts` case (*"THREE qualifying Contact sections: matching scans ALL of them"*) which
`git diff` confirms this session did not write. The residual has been carried as open since the T7
handoff and was copied forward — by the whole-branch review, and then by me into this decision —
**without anyone running it.** Thirty-third instance of the branch's signature shape, and the first
where the stale claim survived three separate documents. (ii) **Only three of the five `catch` copies
were unpinned**: `confirmExport` and the JSON arm already had `mockRejectedValue` tests in the repo.
"Five" was a count nobody re-measured either. **Both corrections point the same way: a residual list
is a set of claims, and a claim is a measurement.**

**(h) Carried past the merge, deliberately, each with its reason.** The **`.ics` round trip is
semantically lossy**: `exportCalendarAction` exports all three `collect` sources, while
`planEventRow`'s duplicate guard sees only stored `added` events, so re-importing your own export
duplicates every profile date and dated task. The mechanics are exact inverses (separator bytes,
escaping, folding, `DTSTART` all verified); only the semantics are lossy. Closing it means deciding
what "our own export" means for de-duplication — a `UID` design question that widens `ImportVault`
across the T4/T7/T8 seam — so it is **M15's**, recorded here rather than discovered there. The
**four frozen-refetch-blind `Loaded` members** (wave 58) are M15's, and three of the four are profile
tabs. The **five dead re-entrancy guards** are M16's, with their falsifier named. **Escape / focus
trap** on both modals is a house-wide accessibility pass. `insights.composition.test.tsx`'s missing
tombstone reference carries, because both ends of that seam are independently pinned — though the
`''` sentinel duplicated across two modules with no shared constant is the thing worth tightening
when someone is next in there.

**(i) A residual-list correction.** *"`data-screen-label` is unpinned across all ten views"* is
**false for the one view M14 added** — mutating `"Privacy"` to `"Prvacy"` dies, because a T8 test uses
it as a selector. It holds for the nine pre-existing views, and the honest reason to carry those is
not "post-T9 sweep" but that **the attribute has zero production consumers repo-wide**, so pinning
them would be dead-code false confidence.

---

## TASK PLAN

Every task: fresh **sonnet** implementer on `superpowers:test-driven-development`, ONE commit, then a
fresh **opus** reviewer, fix loop to Approved, then the controller verifies EVERY gate at the task's
commit from captured output.

| # | Task | Touches | Build gate? |
|---|---|---|---|
| **T0** | Portability fixtures — `public/samples/contacts-sample.vcf` (D-M14-0's four contacts), `public/samples/events-sample.ics` (D-M14-23), `public/samples/sections-sample.json` (D-M14-24); a test that asserts each fixture's contents against the REAL seed (the merge/conflict/skip/create claims are assertions, not comments) | `public/samples/**`, one new test file | no |
| **T1** | `SettingsPatch` widening (D-M14-1) + `setPrivacySettings` (D-M14-4) + `getSettingsData` (D-M14-5) + **M13-N7** + **D-M12-9** (D-M14-21) | `settingsRepo.ts`, `actions.ts`, `sensitivity.test.ts` | no |
| **T2** | `src/domain/portability.ts::exportMarkdown(vault)` (D-M14-7, D-M14-8, **D-M14-26**) | new domain module | no |
| **T3** | Import parsing: `parseVCard` / `parseICal` / `parseVaultJson` — see **D-M14-27** for the three signatures and result shapes (the arrow to `IncomingContact[]` in this row's original text was wrong for two of the three arms) + D14's forgiving stance: unknown/malformed entries warn and skip, valid ones survive | `portability.ts` | no |
| **T2b** | **D-M14-26's totality gap (A6)** — `escapeNewlines` and eleven sibling interpolations in `exportMarkdown` use `String(...)`, which throws on `{toString: 1}`; sweep them to `safeString` and replace the enumerated totality oracle with a derived one. Plus **B14**: the corpus's replacement characters come from a module-scoped mutable cursor, so its content depends on the evaluation order of three array spreads — derive the character positionally instead | `portability.ts`, `portability.test.ts` | no |
| **T3b** | **D-M14-28** — `parseVaultJson` becomes a thin adapter over the shipped `importTemplates`; `KNOWN_INPUT_TYPES` is derived from the compile-checked table. Removes a second, divergent implementation of a live user operation | `portability.ts`, `sectionTemplates.ts` | no |
| **T4** | `planImport(incoming, vault)` — the whole D11 merge (D-M14-9 … D-M14-13) | `portability.ts` | no |
| **T5** | Write paths: `peopleRepo.remove` / `interactionsRepo.remove` / `giftHistoryRepo.remove`, `setPersonArchived`, `hardDeletePerson` (+ `REMOVED_VIA_ID`), `applyImportAction`, `resetDemoAction`, `exportVaultAction`, `exportCalendarAction` — **plus D-M14-26's `REMOVED_VIA_ID` branch in `exportMarkdown` (`- Introduced by: a removed contact`), which is T5's because the constant is born here** | repos, `schema.ts`, `actions.ts`, `portability.ts` | no |
| **T6** | Archive consistency + tombstone rendering: `lifeEvents`/`stillOpen` (D-M14-14), `introGraph` (D-M14-17), `IntroCard` placeholder, `DigestView` call-site | `digest.ts`, `insights.ts`, `IntroCard.tsx`, `DigestView.tsx` | no |
| **T7** | `SettingsView` + its parts: toggle rows (2 live, 2 disclosed-inert), portability panel + export modal + import preview modal, delete-a-person panel with archive / hard-delete and D-M14-19's confirms, `downloadFile` move (D-M14-20), **and a "sample files" line under the Import button linking `/samples/contacts-sample.vcf`, `/samples/events-sample.ics`, `/samples/sections-sample.json`** (T0 review finding 15: `public/**` is served at `/<path>`, but nothing links these, so a human running the User Test would have to know the path) | `src/settings/**`, `src/shell/downloadFile.ts`, `CalendarView.tsx` | no |
| **T8** | `app/(app)/settings/page.tsx` composition + Rule #7 composition test + **D-M14-5's widening of `getSettingsData` to six collections** (wave 45) — see **D-M14-29** for the page's shape, the injection table, and what each of T7's three bubbled callbacks means | `settings/page.tsx`, `settings/page.test.tsx` (new), `actions.ts`, `actions.test.ts`, `src/settings/settings.composition.test.tsx` (new) | **YES** |
| **T9** | D-M14-25 — `getProfileData` reads `settingsRepo`; the profile page threads the real `settings` into `ProfileView` instead of the hard-coded `{ hideSensitive: true }`. **Also owns the blanked-`$id` residual below** | `actions.ts`, `actions.test.ts`, `profile/[id]/page.tsx`, `profile/[id]/page.test.tsx`, **`src/shell/logInteraction.composition.test.tsx`** (wave 56 — a `getProfileData` mock literal that the widened return type makes a `tsc` error) | **YES** |

T3 and T4 are separate on purpose: parsing and merging fail differently, and M13 proved that a task
big enough to hide a seam will hide one.

---

## THE FIXTURE RULE (D-M13-16, restated because it binds every task here)

*A fixture must be able to BREAK if the code is wrong.* Three shapes, all in force:

1. **Keyed lookup** — ≥2 members, and the assertion matches the **non-first** one.
2. **Differing members** — ≥2 is necessary but not sufficient; they must **differ in the field being
   asserted**.
3. **Pass-through / ordering** — order-sensitive fixtures, at **every** layer including a prop
   forwarded to a child component. A prop that is `[]`/`null` in every test is untestable by
   construction.
   **The element under test must be NON-TERMINAL — neither first nor last** (added 2026-08-08, wave
   43, measured twice on T6). A target at the **end** cannot distinguish "in place" from "appended";
   moving it to the **start** merely swaps which mutant hides — it then cannot distinguish "in place"
   from "prepended", which was measured surviving all 11 086 tests. Only a target with a real element
   on **both** sides pins position rather than coincidence. Note the structural consequence: this
   often needs a **fourth** fixture member, because in a three-element fixture the middle slot may not
   be occupied by the kind of element that produces the output row.
   **And record the PROPERTY, not the symptom.** Wave 42 wrote down "the fixture puts the tombstoned
   person LAST" — the symptom — where the property is *terminal / order-degenerate*. The fix
   faithfully addressed the symptom and reproduced the defect at the other end. **The signature shape,
   arriving through the write-up rather than through the code.**
   **THE NON-TERMINAL RULE IS FOR KEYED / POSITIONAL ORACLES ONLY — a filter+count oracle needs the
   OPPOSITE arrangement** (added 2026-08-10, wave 53, after the T8 fix wave dissented and the
   re-review measured both sides). A count oracle — `rows.filter(r => r.personId === selected).length`,
   as in D-M14-19's cascade sentence — is **order-independent**, so a `.slice()` truncation is visible
   only when the elements it drops **include a target**. A decoy sitting at the cut boundary **absorbs
   the cut**: measured, the decoy-target-target-decoy shape let `events.slice(1)` and
   `interactions.slice(1)` survive the whole suite. **For a filter+count oracle the targets go at BOTH
   array boundaries with the decoys strictly inside.** Wave 43's rationale — distinguishing "in place"
   from "appended" — has no analogue in a count, which is why the rule as written pointed this oracle
   at exactly the wrong arrangement. Both shapes are now in force; **pick by what the oracle reads,
   not by habit.**
   **When a fixture-rule instance is found, SWEEP THE FIELD — do not fix the handed instance**
   (added 2026-08-10, wave 54, after the T8 closing review). Rule 4 (*a fixture that is
   `[]`/`null`/`false` in every test is untestable by construction*) landed **three separate times on
   this one task**: `archived` (first review, F1), `sensitive` (re-review, RR-F2), and then `ai` plus
   the error string (closing review, CR-F2/CR-F3). **Each wave fixed exactly the field it was handed
   and never asked which other fields of the same fixture were degenerate the same way** — so the
   next reviewer found the next one, three rounds running. The obligation: when a degenerate-fixture
   finding is raised, enumerate **every** boolean, enum, nullable and copy-string field on that
   fixture type at that layer, and report which are invariant across the whole suite. The sweep is
   cheap; the round trip that finds them one at a time is not.
   **And a decoy pins the OVER-count, never the filter.** The same investigation found three mutants
   nobody had run: `sections`/`events`/`interactions` each pre-filtered to one hard-coded person all
   survived, so every *other* person's delete confirm would read "0 sections, 0 logged interactions
   and 0 events" over a real destructive cascade, with the suite green. A decoy row for a second
   person makes an **over**-count (counting everybody) visible; it cannot make a **filter-by-person**
   bug visible, because the target's own count is invariant under it. **Only asserting a SECOND
   subject's counts pins the filter.** The test's own comment had claimed the decoy made exactly this
   "distinguishable" — false when written, and repeated in the fix wave's restatement of it before the
   re-review measured it.

M14-specific traps this predicts, named now so the tests exist before the reviewer finds them: an
export fixture with one person per section type (shape 2); an import fixture where every incoming
contact has the same outcome (shape 2 — the plan could hard-code `'merge'`); a `planImport` fixture
whose vault has one person (shape 1 — the matcher could return `people[0]`); an `introGraph` fixture
with one tombstoned edge and no live edge beside it (shape 2 — the branch could swallow both).

## GATES (run from `social-calendar/`, capture to a file, quote the file)

```
npx vitest run                 # all green
npx tsc --noEmit               # exit 0, ZERO output lines
npx eslint .                   # exit 0, ZERO output lines
npx vitest run --coverage      # exit 0, ZERO threshold ERROR lines; src/domain/** = 100%
npm run build                  # FIFTH gate for any task touching a route.ts / page.tsx — T8
```

`src/domain/**` coverage is read from `coverage/coverage-final.json`, never the terminal table (the
text reporter omits fully-covered files, so "absent" and "100%" look identical to "misread").

## NON-NEGOTIABLES

- The controller verifies every gate himself at every task commit, from captured output. Never from a
  report.
- Gates never run while a subagent is working in the same tree (two `vitest --coverage` runs clobber
  `coverage/.tmp`). Serial, after the agent reports and the tree is clean.
- Never tell a reviewer what not to flag; never pre-rate a finding's severity in a dispatch.
- Any contract change — **including the controller's own brief text** — is amended in this file, in
  the same wave, before the dependent dispatch, with a Correction Log entry.
- `app/**` and the view dirs are NOT coverage-gated (N9): every UI/action oracle is a real assertion
  proven by a guard-breaking mutation captured to a file. **Do NOT edit `vitest.config.ts`.**
- **No coverage-suppression comments, anywhere** (added 2026-08-06 after the T2 review):
  `/* v8 ignore */`, `/* istanbul ignore */`, `/* c8 ignore */` and their variants are forbidden. The
  `src/domain/**: 100` gate is satisfied by writing the missing oracle, never by hiding the line from
  the reporter — a suppression is `vitest.config.ts` editing by another name. Before T2's fix wave the
  repo contained exactly zero of them; that number is the standard.
- Return type is spelled `React.JSX.Element`.
- Render-from-server; actions injected as props; the page owns the load. Per-effect `let active`
  guards on any refetching page, never a shared `useRef`.
- Every implementer/reviewer/fixer prompt forbids working-tree mutation and every git-branch
  operation. Review mutations are restored by **RE-EDITING**, never `git checkout`; the restore
  string is asserted **unique before mutating**, and `git status --porcelain` is asserted **empty
  after every restore**.
- Fixtures pin timestamps at midday UTC (`T12:00:00.000Z`) — N4, no `TZ` in `vitest.config.ts`.
- **M13-N8**: `src/domain/search.ts` has a hand-maintained `HandledSectionInputType` exhaustiveness
  list. M14 adds no `SectionInput` type — if a task finds itself wanting one, that is a spec change,
  not an edit.

## STANDING WARNINGS (both open, restated)

1. **`GEMINI_API_KEY` in `social-calendar/.env` is NOT rotated** — a real key was pasted into a
   transcript. `.env` is gitignored, so nothing reached git, but the key is compromised until
   rotated. Nothing in M14 calls Gemini; non-blocking for this branch.
2. **`npm run setup:appwrite` is a live-deploy WRITE hazard** (M11: `people.snoozedUntil` breaks
   adding a person and Load demo data; the four `settings.digest*` booleans break SIGNUP). **M14
   adds NOTHING to it** — D-M14-16 deliberately chose a sentinel `viaId` over a new attribute, and
   D-M14-13 puts vCard email/phone/org in a section rather than in new person attributes, precisely
   so this branch does not extend an untested, already-broken provisioning script. **But the
   EXPOSURE widened** (T1 review finding 5): D-M14-21's D-M12-9 fix makes `saveLog` a
   `people.snoozedUntil` writer, so on an instance whose `setup:appwrite` has not been re-run,
   logging an interaction now fails where it previously succeeded — `snoozePerson` used to be the
   only writer of that attribute. Do not deploy to an existing instance before that script is
   fixed.

## SYSTEMIC RESIDUALS CARRIED (not M14 regressions)

**N4** (no `TZ` pinned) · **N9** (`app/**` + view dirs not coverage-gated) · **M11-T0-N3**
(`scripts/setup-appwrite.ts` has no test anywhere) · **M13-N5** (the shared `appwrite.listDocuments`
mock ignores its `queries` argument, so query-level narrowing is invisible to loader suites — the
repos own their own query tests) · **M13-N6** (`account.get()` unpinned in every loader suite except
`getSearchData`'s) · **M14-N1** (no loader suite anywhere pins that its `Promise.all` is
CONCURRENT — replacing it with sequential `await`s passes the whole suite; house-wide, found by the
T1 review, not a T1 regression) · **M14-N3** (new, T3 second fix wave, reported by the fixer: the "parse-path
signature" metric used to judge a no-throw corpus's power has **no checked-in tooling**, so each wave
builds its own ad-hoc measurement script and absolute counts are not comparable across waves — the
T3 reviewer measured 52 signatures where the fixer's independent methodology measured 65→82 for the
same before/after pair. The *required property* — strictly more signatures after a reshape, never
fewer — is robust to the methodology; the absolute numbers are not, and should not be quoted across
waves as if they were) · **M14-N2** (new, T2 eighth fix wave, reported by the fixer rather
than papered over: **`escapeNewlines`'s `unknown` parameter type has no oracle**. Narrowing it back to
`(s: string)` produces zero `tsc` errors and zero test failures, because TS types erase at runtime and
every call site's argument is already statically string-typed — so neither gate can see the change.
The *behavioural* contract is pinned: the null/undefined totality tests prove `exportMarkdown` does
not throw. What is unpinned is the guardrail against a future call site passing a non-string. Same
class as T1's `SettingsPatch` finding — a type-level property needs a type-level oracle, and there is
no clean one here without exporting the helper solely for a test) · **D-M12-10** (the ✦ "you met N days ago" digest row, deferred indefinitely).

## CORRECTION LOG

*(Every entry: date, what was wrong, what it is now, and which dispatch it preceded.)*

- **2026-08-06, before the T0 dispatch.** The first draft ruled the import's three file arms only by
  naming them ("JSON, iCal, vCard") and left the actual mappings to the implementer — which would
  have made T0's fixture contents a guess and T3's parse contract unreviewable. Added **D-M14-22**
  (the vCard property mapping, including `ADR` decomposition and the explicit no-geocoding rule),
  **D-M14-23** (the iCal arm attaches by our own `{FirstName} — {Title}` SUMMARY shape, skips
  otherwise), and **D-M14-24** (the JSON arm is D14's `SectionTemplate[]`, NOT a new whole-vault
  schema). The T0 fixture filename changed with it: `vault-sample.json` → `sections-sample.json`.
- **2026-08-06, after the T0 commit (`f9ad0ff`), reported by the T0 implementer.** The controller's
  own text said the seed ships **five** starter templates and named them `Likes`, `Dislikes`,
  `Triggers`, `Personal Info`, `Health`. The seed ships **six** — `Hobbies` is the sixth
  (`seed.ts:33`, independently pinned by `seed.test.ts`'s `toEqual([… 'Hobbies'])`). The wrong count
  reached D-M14-8's example export header (now `6 templates`) and the T0 brief's collision list. Not
  load-bearing: the brief told T0 to verify the list against `seed.ts` rather than trust the
  sentence, and the delivered test derives the titles from `seedNewUser(...).templates` instead of
  retyping them — which is exactly why that instruction is in every brief.
- **2026-08-06, T0 review (`f9ad0ff`), four more controller-text defects — three of them numbers this
  spec asserts and one a contract gap.**
  1. The reachability table still said **5 templates** (the same wrong count the entry above
     corrected in D-M14-8 only) and **12 seeded sections**. `demoSections` yields **11** (Lena 7 +
     Nadia 1 + Priya Nair 2 + Felix 1 — re-derived by the controller by importing the real module,
     not read off a test). Both lines and D-M14-8's example header now read `11 sections · 6
     templates`.
  2. D-M14-24 said the JSON arm accepts "all eleven input types". Eleven is `InputType` (the render
     union); the template vocabulary is **`TemplateInputType`, which has twelve** and includes the
     distinct `rdate`. A T3 implementer following the old sentence literally would have validated
     against 11 and silently coerced `rdate` to Text — and `sections-sample.json` uses no `rdate`, so
     the fixture would not have caught it. Corrected, and the T0 fix wave adds an `rdate` input to
     the sample.
  3. D-M14-22 was silent on **property parameters**. Every real exporter emits
     `EMAIL;TYPE=INTERNET:`; a parser matching only `EMAIL:` would pass this repo's fixture and fail
     on real files. Now ruled explicitly (match on the property name up to `:` or `;`, unfold folded
     lines, discard parameters), and the fix wave puts a `TYPE=` parameter on the Johan Reyes entry
     so the fixture can catch it.
  4. Sam Whitaker's seed citation was `seed.ts:120-125`; his row starts at **121**.
  Recorded, not just fixed: three of the four are the controller asserting a number instead of
  deriving one, which is the failure mode this log exists to make visible.
- **2026-08-06, T1 review (`445bfe6`), the reachability table's first row was HALF WRONG — and the
  half it got wrong is the User Test's opening step.** The table said the profile's read half
  "already works" and only the write path was missing. It does not: the profile page passes a
  hard-coded `settings={{ hideSensitive: true }}` (`profile/[id]/page.tsx:110`) and `getProfileData`
  never reads `settingsRepo`, so after T1 the toggle changes **search only**. New **D-M14-25** and a
  new **T9** now own it, and the reachability row is rewritten. This is the M11/M12/M13/M14 pattern
  exactly — every milestone so far has had one User-Test step that was empty by construction, and
  this one hid behind a plausible sentence in the controller's own table.
  Two smaller items from the same review: the spec header said its decisions ran to D-M14-20 when
  they run to D-M14-25, and standing warning 2's "M14 adds NOTHING to it" needed narrowing to "adds
  no ATTRIBUTE" — D-M12-9's one-line fix makes `saveLog` a second `people.snoozedUntil` writer, so
  the live-deploy exposure is strictly wider than before even though no attribute was added. Also
  recorded: **M14-N1**, no loader suite anywhere pins that its `Promise.all` is concurrent.
- **2026-08-06, before the T2 dispatch — the brief had become a second contract source.** D-M14-8
  froze an *example* export plus a one-paragraph rules sentence; the T2 brief then specified the
  function signature (`VaultSnapshot`, the injected `exportedAt`), the `Circle: —` fallback for an
  unresolvable `circleId`, the section-`description` line, the per-type value formatter table, the
  exhaustiveness-by-`never` requirement and the single trailing newline — none of which were in this
  file. T3 and T4 read this format back, so a contract that lives only in T2's brief is one the tasks
  consuming it cannot check. All of it is now **D-M14-26**, written as line grammar rather than as an
  example to imitate. No behaviour changed; what changed is where the behaviour is written down.
  Fifth wave, and the third in which the controller's own prose was the defect.
- **2026-08-06, same wave.** The decision range was stated as D-M14-21 in the ledger and D-M14-25 in
  this file's header; it is now **D-M14-0 … D-M14-26** in both.
- **2026-08-06, T2 review (`e88b7ec`), four defects in D-M14-26 — the decision written one wave
  earlier to stop the brief being a second contract source.** Sixth wave.
  1. **The exhaustiveness clause was unimplementable as written.** It demanded a `never` default arm
     "rather than a runtime fallback", under a 100% branch gate that charges for every runtime path,
     and pointed at `search.ts`'s type-only guard — which works there only because that switch has
     **no `default:` at all**. Neither this file nor the T2 brief mentioned
     `src/domain/sectionTemplates.ts`, which has solved this exact problem **twice, in the same
     coverage-gated directory, since M3**: runtime `default` + `throw` + an `as unknown as` /
     `toThrow` oracle. The implementer, given an impossible instruction, invented a third route —
     `/* v8 ignore start */` around the arm — which was the repo's **only** coverage-suppression
     comment and turned the gate off for the one path that had no oracle. The clause now names the
     `sectionTemplates.ts` shape, and NON-NEGOTIABLES forbids suppression comments outright. **A
     spec that asks for something the gates forbid gets a workaround, not a question** — the defect
     was in the instruction.
  2. **The per-type table contradicted the sentence beneath it.** `link` with `value: ''` gave
     `Site ()` by the row and `—` by the sentence; `date` with `value: ''` + `recurring` gave
     `— (recurring)`. `instantiateOnPerson` emits precisely the empty-link state, so this is a
     shipped-data case, not a hypothetical. Both rows now rule their empty case explicitly: the dash
     wins, alone.
  3. **The block separator existed only in D-M14-8's example** — the exact example-imitation
     D-M14-26 was written to replace, in a format T3/T4 parse back. Now stated: blocks joined by one
     blank line, file ends with one newline.
  4. **D-M14-26 contradicted D-M14-16/D-M14-17 on the `__removed__` tombstone.** The sentinel is
     "unresolvable", so the export silently dropped both the introduction and the `met` string
     D-M14-16 goes out of its way to preserve, while Insights renders it as *a removed contact*.
     Ruled: the export renders it too, and **T5 owns the branch** (the constant is born in T5;
     T2 hard-coding `'__removed__'` would be a second copy of a value with one owner).
- **2026-08-06, T2 RE-review (`25f0b05`), three more D-M14-26 defects — two of them created by the
  wave-six amendment itself.** Seventh wave. The re-review independently re-applied all six earlier
  survivors and confirmed they now die, then found:
  1. **The throw the wave-six amendment introduced was never thought through as a product decision
     (C6).** It made the export **fail-closed**: one unrecognised stored input type and the whole
     vault becomes un-exportable — the exact lock-in §15.2's no-lock-in claim exists to prevent, and
     the opposite of D-M14-24's ruled forgiving stance on the import side. The wave-six text also
     specified `const _exhaustive: never = input` while the `sectionTemplates.ts` precedent it cites
     writes `= input.type`, so the message it produced was `Unhandled SectionInput type: [object
     Object]` — the same `[object Object]` the clause was added to prevent, relocated into the error.
     **Ruled: the arm does not throw.** It renders the raw `value` as JSON under the raw `type`,
     losslessly, and the `never` binding still gives the compile error. An export that refuses to
     open is worse than an export with one strange-looking line.
  2. **The ordering clause was unprovable as fixtured (B8).** Deleting the `order` key outright —
     `sort((a,b) => a.$id.localeCompare(b.$id))` — left all 68 tests green, because every fixture's
     intended order happened to equal its `$id`-lexical order. The clause now requires a fixture
     where `$id` order FIGHTS `order`. In production `$id`s are `ID.unique()`, so this was a live
     byte-stability hole, not a test-hygiene nit.
  3. **"Pure" was asserted and never pinned (B10).** `.sort().filter()` in place of
     `.filter().sort()` is output-identical and mutates the caller's array; T5 hands these arrays
     straight off the repos. Purity is now stated as a contract with a required oracle.
  Also ruled: the `Introduced by` row now carries the `REMOVED_VIA_ID` carve-out inline, and the
  tombstone paragraph states that T5's branch sits ABOVE the resolve-or-omit check (C7) — the
  sentinel is unresolvable by construction, so a branch placed after it can never run.
- **2026-08-06, T2 THIRD review (`920e65f`), three more.** Ninth wave. The reviewer re-verified all
  eleven prior mutants die, hand-re-derived the whole golden document after the B8 fixture change
  (no wrong rule frozen in), proved the `never` guard still breaks the build by transiently deleting
  `case 'location'` (`TS2322`), and reversed its own C6 position — fail-closed was wrong, and the
  compile guard was never what the throw provided. Then:
  1. **The "lossless" arm could emit the literal token `undefined` (A6)** — `JSON.stringify(undefined)`
     returns the *value* `undefined`, and TypeScript's `stringify(value: any): string` signature hides
     it from `tsc`. A stored row with no `value` key is the ordinary absent shape, not an exotic one.
     Same placeholder-as-data class as the `[object Object]` this arm replaced, introduced by the fix
     for it, one wave later.
  2. **"So nothing is dropped" was false as ruled (C8)** — the block serialized `value` only, while
     seven of the eleven real members carry data beyond it (`recurring`, `options`, `max`, `text`,
     `location`'s composite). The arm now serializes every field except `type`/`label`, which is also
     total: `JSON.stringify({})` is `"{}"`, so the `undefined` hole closes with it.
  3. **The format had no rule for newlines inside values (C10)** — a `text` value containing
     `\n## Fake Person` emits a heading indistinguishable from a real person block, in a document
     whose grammar is its line prefixes. Pre-existing, not opened by any fix wave, and the file was
     inconsistent with itself: the unknown-type arm escaped and all eleven real arms did not. Values
     are now single-line by rule. Recorded with it: **no M14 import arm parses the Markdown export
     back**, so §15.2's "re-importable" is a property of the format, not of a shipped round-trip —
     worth knowing before T3/T4 are written against the phrase.
  Also ruled (C9): the export degrades **silently** where the import warns. Accepted, with the reason
  written down — `exportMarkdown` returns a bare `string`, D-M14-6 fixes `{ markdown: string }`, and
  the rendered line already names the unknown type and carries its whole payload.
- **2026-08-06, T2 FOURTH review (`76123ae`), one finding — and it is the wave-seven pattern for the
  third time.** Tenth wave. The reviewer confirmed all fourteen mutants die, probed the new unknown
  arm clean (`{}` for the absent-value shape, siblings preserved, no double-escape), and agreed that
  no M14 arm parses the export back. Then: **C10 was written as a rule about `value` while every
  reason it gave for existing applied to ten interpolated strings.** The implementation was literally
  conformant and six slots stayed forgeable — the cheapest being `section.description`, which is
  emitted with **no prefix at all**, so a leading newline yields a byte-identical fake person block.
  It is reachable inside M14: the JSON template arm → `instantiateOnPerson` → `SectionDoc.description`,
  and `sections-sample.json` is a file the User Test tells a human to pick. The clause is now written
  as an invariant over the whole line rather than over one slot, with the ten strings enumerated.
  Also recorded (C12): the escaping is not injective — literal `\n` and a real newline both render as
  `\n` — which is acceptable only because no importer exists, and the milestone that writes one must
  add backslash-escaping first.
  **Three of the last four spec defects have the identical shape**: a rule stated over the case in
  front of me while its rationale covered a class. C5 (the `never` binding), C8 ("nothing is dropped"),
  C11 (this one). Worth carrying into T3/T4/T5 as a drafting check — when a clause's *reason* is wider
  than its *scope*, the scope is wrong.
- **2026-08-06, T2 FIFTH review (`5bcae51`), one finding — the same failure, one level up.** Eleventh
  wave. All ten enumerated slots were fixed and all twenty-four mutants died; the reviewer's full
  fourteen-slot sweep then found **two more forgeable interpolations that the enumeration had
  omitted**: `input.type` (interpolated via `capitalize` in `inputLine`, and *arbitrary stored data*
  on the unknown-input path — the eleven real arms are safe only because their `type` values are
  compile-time literals) and `vault.exportedAt` (which this decision deliberately makes a
  caller-injected parameter, so the module may not assume its shape). The fix had implemented the
  **list** faithfully; the list was the defect. That is the class-vs-case failure reproducing one
  level up: I replaced a rule scoped to one slot with a rule scoped to ten, and an enumeration is
  still a scope. The clause is now written as an **invariant**, with the list explicitly demoted to
  descriptive, and it requires an **invariant-shaped oracle** — one test that puts the forgery payload
  in every slot and asserts no forged line appears — because a suite of per-slot tests only grows when
  someone remembers to grow it, which is precisely how these two were missed.
  Recorded from the same review, and not defects: the `met`-guard mutant now fails as a `TypeError`
  because `tsc` refuses `string | undefined` to `escapeNewlines(s: string)` — the type checker now
  enforces what only a runtime assertion covered before, which is strictly stronger; and
  `circleName`/`cityValue` escaping their own returns is a safe asymmetry because `escapeNewlines` is
  idempotent, so a caller that wraps them again double-escapes harmlessly.
- **2026-08-07, T2 SIXTH review (`3195b6a`) — the invariant's fixture was still an enumeration, and
  it was hiding a live breach.** Twelfth wave. A8/A9 closed, composition order confirmed sound, all
  mutants dead. Then the reviewer ran the experiment the invariant oracle exists to survive: it added
  a raw interpolation to the implementation and ran the suite **unedited**. A field the fixture
  populates (`person.name`) was caught by the invariant test alone; a real `PersonDoc` field the
  fixture leaves at its default (`person.addr`) passed **88/88**. So the *assertion* was
  invariant-shaped — line-based, no expected string — while the *fixture* named fourteen slots, and
  it is the fixture that decides coverage.
  That blind spot was not hypothetical: **`formatCadenceInterval(person.cadence)` was interpolated
  raw**, and both `cadence.unit` and `cadence.every` forge lines (A10). Reachability is the *same
  argument the spec itself uses for `input.type`* — `peopleRepo.ts:102` reads through a generic type
  assertion over network data and `toPersonDoc` copies `raw.cadenceUnit` into `cadence.unit`
  unvalidated, exactly as `sectionsRepo.ts:35` does for `SectionInput['type']`. Under the old
  list-shaped wording this would have been arguable; under THE INVARIANT it is unambiguously a breach,
  which is what the wave-eleven inversion bought.
  The clause now requires the invariant fixture to be **derived programmatically** from the standard
  fixtures rather than hand-listed. Fifth instance of the same shape this milestone — and the first
  one where the rule was already right and only its *test* was scoped to cases.
- **2026-08-07, T2 SEVENTH review (`761f4cb`) — the escaping had quietly reintroduced fail-closed
  export, and the derived fixture's restore list was an enumeration in hiding.** Thirteenth wave.
  A10 closed; the seventeen-slot sweep came back fully clean; the derived fixture genuinely catches
  raw interpolations it was never told about (the reviewer re-ran its own `addr`/`tz`/`snoozedUntil`
  experiment unedited and the invariant test fired). Then:
  1. **A11 — `escapeNewlines(s: string)` made ten call sites throw on `null`/`undefined`.** Before the
     escaping waves those rendered `- Birthday: null` — ugly, and the file opened. After them one
     absent attribute killed the whole export. This is precisely what C6 ruled against two paragraphs
     above the call sites, reintroduced through a different door, and it is live rather than
     theoretical: `toPersonDoc` copies raw attributes through a generic assertion over network data,
     and **standing warning 2** says attributes are genuinely missing on instances whose
     `setup:appwrite` was never re-run. The no-throw stance is now stated as a property of
     `exportMarkdown` as a whole and every rendering helper must be **total** — the escape helper
     takes `unknown` and coerces.
  2. **C15 — the restore list.** Forging every string breaks the object graph, so the fix had to
     hand-restore `$id`/`circleId`/`viaId`/`personId`/`type`. The reviewer showed in two steps that
     removing a restore *silently deletes coverage*: with the `via.name` escape removed AND the
     `viaId` restore removed, the invariant test **passed**, because the lookup stopped resolving and
     the slot never rendered. A test that only asserts absence is satisfied by a document that
     rendered nothing. The clause now bounds what may be restored and requires the oracle to assert
     **presence** as well as absence — and requires the self-proof test to walk every string leaf
     rather than name three.
  Sixth instance of the shape this milestone, now two levels deep: the fixture stopped being an
  enumeration and the exception list inside it became one.
- **2026-08-07, T2 seventh fix wave, two edge cases the fixer left open and flagged.** Fourteenth
  wave — and note the shape: the fixer probed beyond the ten slots it was given, found four more throw
  paths (`formatCadenceInterval` on a null `unit` at `every: 1`, `.join`/`.map` on a non-array
  `tags`/`bullets`/`fields`, `.place` on a non-object `location`, `for...of` on a non-array
  `section.inputs`), fixed those, and reported two it judged too risky or out of scope rather than
  silently deciding. Both are now ruled in the paragraph above: **a null ELEMENT inside `inputs` is in
  scope** (`inputLine` reads `input.type` before any arm, so it throws before the switch's fallback
  can help — and the guard belongs at the top of `inputLine`, which leaves the hardened `never` arm
  untouched, so the "too risky" concern does not apply where the guard actually goes), and **a null
  top-level `VaultSnapshot` array is out of scope**, because that is the caller's own construction
  rather than stored data flowing through, and T5 builds each array from a `listAll`.
- **2026-08-07, T2 EIGHTH review (`1eccd04`) — two narrow throws and a better boundary.** Fifteenth
  wave. B15 and B16 confirmed closed by the reviewer's own two-step demonstration (the `via.name`
  escape + `viaId` restore removal now FAILS, where it passed a wave earlier), the totality sweep came
  back clean across 13 person fields, 7 section fields, 5 cadence shapes and 14 malformed-element
  shapes, and M14-N2 was judged a correct residual — with the useful addition that totality is
  enforced by `String(s)` in the **body**, not by the annotation, so narrowing the annotation can only
  turn a future non-string call site into a compile error, never make the export throw. Then, from
  extending the sweep once more:
  1. **A12 — `sectionsFor`'s tiebreak was the last non-total operation in the file.**
     `a.$id.localeCompare(b.$id)` throws on a non-string *receiver* while coercing its *argument*, so
     whether a bad `$id` crashes depends on which comparator position it lands in. Reachability is the
     weakest of anything found on this task — `$id` is Appwrite's system field — but D-M14-26 is now
     written as an absolute, and `sectionsFor` is on the rendering path.
  2. **A13 — the malformed-element guard let ARRAYS through**, printing `undefined` in both the type
     and label slots and converting `[1,2]` to `{"0":1,"1":2}`. The guard's own comment claimed the
     unknown arm "already renders it losslessly"; it does not.
  3. **C17 — the boundary was drawn in the wrong place.** "The caller's own construction" is about
     arrayness and left top-level array *elements* ambiguous under an absolute no-throw rule. The real
     line is **unchecked parse or cast → in scope; repo-constructed field-by-field → out of scope**,
     because a malformed document throws inside `toPersonDoc` before this module is ever called. Same
     conclusion for those three throws, but for a reason that stops the next reviewer re-finding them.
- **2026-08-07, T2 NINTH review (`afaa56e`) — APPROVED, with one hardening note taken.** Sixteenth
  wave, and the last for T2. Zero implementation findings and zero blocking oracle findings: the
  reviewer's sweep, extended from `null`/`undefined` to every wrong primitive and container across 17
  person fields, 8 section fields, 11 cadence shapes, 29 malformed element shapes and **96
  comparator-position combinations**, found no throw; every mutant died; and it re-ran all fourteen
  escaping slots individually rather than accepting the fixer's one-representative spot-check.
  **C18 taken:** the A12 oracle's fixture was pinned to V8 issuing `comparator(arr[1], arr[0])` first —
  true on this runtime (probed for n = 2…6) but unspecified by ECMAScript, so a Node upgrade could
  turn the test **vacuous**: still passing, bug back. That is the same silent-coverage-loss class as
  C15's restore list, arriving through the engine instead of through a fixture list. The rule now
  requires every tied element to carry the malformed key, so the receiver position is occupied
  whichever way the engine walks the array. The reviewer verified that construction kills the same
  mutant before I ruled it.
- **2026-08-07, before the T3 dispatch.** The task plan's T3 row said the three parse functions return
  `IncomingContact[]`. That is wrong for two of the three — the iCal arm yields events, the JSON arm
  yields section templates — and nothing anywhere defined `IncomingContact`, the warning discipline,
  or where parsing stops and merging begins. New **D-M14-27** rules all of it, and settles D-M14-11's
  own inconsistency in passing (`planImport(files, vault)` in its prose vs `planImport(incoming,
  vault)` in the task plan — the task plan is right; `planImport` never takes raw text, so a parse
  failure cannot masquerade as a merge outcome). Three clauses were written **as invariants rather
  than as case lists**, applying T2's most expensive lesson before it costs anything: no input may
  throw (with a *derived* malformed-input fixture, not a hand-listed one); warnings never embed
  unbounded file content and escape it like the export does; and the twelve `TemplateInputType`
  strings are validated through a `Record<TemplateInputType, true>` table so a thirteenth member is a
  compile error rather than a silently-unvalidated type (M13-N8, and the T0 review already caught this
  vocabulary being miscounted once).
- **2026-08-07, T3 review (`94126de`) — the worst spec defect of the milestone, and it is a
  reachability failure of exactly the kind the T1 review taught.** Seventeenth wave. Thirteen mutants
  survived T3's suite; the findings that matter are all mine:
  1. **D-M14-24 sent T3 to build a JSON template parser the repo already had (C2 → new D-M14-28).**
     `importTemplates` (`sectionTemplates.ts:232`) is shipped, tested and wired live to
     `SectionShareModal.tsx:102`. This spec checked that the WRITE path existed
     (`importTemplatesAction`) and never asked whether the PARSE did — so the milestone was one task
     away from shipping two user-facing "import section templates from JSON" behaviours that differ on
     eight inputs. Ruled: `importTemplates` owns it, `parseVaultJson` becomes a thin adapter, and the
     divergences are resolved by deletion. **T3b** owns the change because it crosses into
     `sectionTemplates.ts`. *The T1 review's lesson was "trace the User Test against the real code";
     this is the same lesson for helpers — trace the operation against the real code before ruling
     that a task must build it.*
  2. **D-M14-27 told T3 not to hand-type a twelve-string list while one sat in `src/domain/` already**
     (C3): `KNOWN_INPUT_TYPES` at `sectionTemplates.ts:162-165`. Folded into T3b.
  3. **The derived-fixture recipe I wrote could not reach the class it protects (C1).** Truncation
     always yields a dangling `BEGIN`, which this decision's own rule discards — so 320 derived inputs
     × 3 parsers produced four distinct warnings, and exactly one input ever reached the JSON
     per-element validation. The reviewer proved it: it added a throw path to `decomposeAdr` and the
     "derived" fixture stayed green while a hand-enumerated `it.each` caught it — the invariant and the
     enumeration swapped roles. The recipe is now block-structure-preserving mutation, with a
     mechanical acceptance criterion (the corpus alone must kill a removed `?? ''` guard). Seventh
     instance of the milestone's signature shape, this time in the *recipe* rather than the fixture.
  4. **C4** — the `options` clause's stated rationale ("M3's editor reads it unguarded") is false;
     every read in the repo is guarded. The rule survives on a different ground and the absent-key case
     is now ruled explicitly. **C5** — FN/N duplicates are now ruled (first NON-EMPTY wins, silently),
     which also settles a real defect the reviewer found: a leading empty `FN:` discarded a real name.
     **C6** — the spec said "a 1 MB line" where the fixture used 200 000 characters; the spec now says
     "at least 100 000".
- **2026-08-07, T3 RE-review (`68d9c73`) — the sweep missed the one site that was actually `unknown`,
  and the corpus the previous wave mandated is 92% waste.** Eighteenth wave. All four implementation
  fixes and all thirteen surviving mutants confirmed dead; B1's acceptance criterion met by a wider
  margin than reported (**85** kills, not the 9 the commit message claims — truncation contributed
  **zero**). Then:
  1. **A5 — `truncateForWarning` still called bare `String(raw)`.** The `safeString` fix was applied to
     the three entry points, whose inputs only become non-strings through a cast, and missed
     `truncateForWarning(rec.type)`, the one call site declared `unknown` and fed straight from
     `JSON.parse`. `parseVaultJson('[{"title":"T","inputs":[{"label":"L","type":{"toString":1}}]}]')`
     throws — no cast, no exotic object, a file a user can pick in T7. **Controller-verified.**
  2. **C9 — and `importTemplates`, the owner D-M14-28 had just ruled for, has the identical defect**,
     live in the shipped paste flow. Controller-verified. So "resolved by deletion, paste flow stays
     byte-identical" was unachievable as written: a pure adapter inherits the throw. T3b now owns the
     `safeString` sweep in `sectionTemplates.ts`, and the resulting paste-flow behaviour change is
     ruled intended.
  3. **C8 — the corpus recipe I wrote one wave earlier mandates the redundancy.** Measured by
     parse-path signature: `byteMutations` was **19 287 of 20 964** inputs and bought **7 of 52**
     marginal signatures; deleting it leaves 45 of 52 **and still kills the acceptance mutant**. Cause
     was a replacement-character monoculture — every replacement was `'#'`, so hundreds of offsets
     inside a name are one case. Now: landmark offsets, varied replacement characters, plus a
     **type-substitution axis** for JSON (C-B10) — because byte edits cannot synthesise a wrong JSON
     *type*, which is exactly where A5 was hiding. And the clause now states that the **mechanical
     acceptance criterion, not corpus size, is the gate**.
  Recorded as the pattern's eighth instance, with a twist worth naming: this time the rule was right
  and *over*-specified — "for each offset" prescribed an implementation where it should have
  prescribed an outcome.
- **2026-08-08, T3 FINAL review (`0e52c48`) — APPROVED, and it found T2's invariant is false.**
  Nineteenth wave. Both acceptance demonstrations re-verified independently (A5: 8 corpus-only kills,
  all on the new type axis; `decomposeAdr`: **106**, where the fixer reported 17); the reshaped corpus
  re-measured under the reviewer's own methodology at **52 → 61 signatures with ZERO lost** while
  dropping 7 010 → 2 633 inputs and 2.65 s → 1.58 s; **twenty mutants applied, twenty killed, zero
  survivors**. Then:
  1. **A6 — `exportMarkdown` is not total against the shape `safeString` exists for.** `escapeNewlines`
     is `String(s)`, and eleven sibling interpolations are worse; twelve slots throw on `{toString: 1}`,
     a value `JSON.parse` produces from ordinary text and `sectionsRepo.ts:35` casts through unchecked.
     Controller-verified on six slots directly. **The existing oracle is named
     "the escape helper is TOTAL, never throws" and enumerates `null` and `undefined`** — the ninth
     instance of this milestone's signature shape, and the most pointed: an enumeration wearing an
     invariant's name. D-M14-26 now defines "total" against any value and requires a derived sweep with
     a mechanical acceptance criterion. New task **T2b**.
  2. **B14 — the corpus's replacement characters come from a module-scoped mutable cursor**, so which
     character lands at which offset depends on the evaluation order of three array spreads; reordering
     three lines a maintainer would read as cosmetic silently changes the corpus. Deterministic, so
     nothing is flaky — but it is the same shape as `1b7a15c`'s comparator ruling, and a side effect is
     that no offset ever sees more than 2 of the 6 characters. Folded into T2b: derive positionally.
  3. Calibration, recorded rather than fixed: **reported kill counts have been low twice running**
     (9 vs 85, 17 vs 106). Treat kill counts in briefs and ledgers as floors, not measurements — the
     same caveat M14-N3 gives signature counts. And **"zero signatures lost" is the stronger, equally
     methodology-robust half** of M14-N3's property: it is what rules out a reshape trading coverage
     for size.
- **2026-08-06, T2 second fix wave, reported by the fixer.** D-M14-26's replacement code block, taken
  verbatim, **does not clear this repo's own gates**: `const _exhaustive: never = input` followed only
  by a cast and a return is assigned-but-never-used, `@typescript-eslint/no-unused-vars` warns, and the
  eslint gate is ZERO OUTPUT LINES, not exit 0. The block now carries `void _exhaustive`. Eighth wave,
  and the second in a row where a spec code block was written without being run — the fixer flagged it
  rather than silently deviating, which is the behaviour every brief asks for and the reason it was
  caught here rather than by the reviewer.
  Also from the wave-six review, and not a spec defect: six mutants survived T2's suite, including the
  brief's own required `exportedAt`-literal mutant and a `viaId` keyed lookup that resolved to
  `people[0]` in every fixture — the M13 T2/T4/T5 defect class, caught for `circleId` and missed for
  the second lookup in the same function.
- **2026-08-08, T2b review (`e93b793`) — Changes requested, and the correction that created T2b
  invalidated a sentence four bullets below itself.** Twentieth wave. The reviewer confirmed the two
  halves that are right, empirically rather than by reading comments: B14's order-dependence is
  genuinely gone (**886 of 1772** landmark entries moved under a permuted build order before,
  **0 of 1772** after) with coverage **up**, not down (52 distinct warning signatures vs 48); the
  STRING half of the sweep is genuinely derived (a brand-new raw interpolation at a slot the fixture
  was never told about was killed by the sweep alone); and the implementer's claim to have found more
  non-total coercions than the T3 review listed is **true**, its `cadenceInterval` catch-block finding
  and its "a second throw inside a `catch` propagates uncaught" reasoning both correct. Then:
  1. **D1 — `a.order - b.order` is a LIVE throw at HEAD, and this spec said it was "already total".**
     That sentence was true under the OLD meaning of total and false under the definition introduced
     **in the same edit, four bullets above it**, which was never carried down. `-` is `ToNumber`,
     hence `ToPrimitive`, hence the identical hazard; four hostile shapes throw straight out of
     `exportMarkdown`, verified against the built module. Tenth instance of the milestone's signature
     shape and the shortest travel distance yet for one: the correction and the sentence it invalidated
     shipped together. Recorded with it: `Number(x)` does not fix it either.
  2. **D2 — "twelve slots" was another short enumeration**, missing `formatCadenceInterval`'s catch
     and `order`, and wrongly listing `location` (which is not an interpolation site — that arm is made
     total downstream). Restated as a property over *every coercion, concatenation, interpolation,
     `join` and arithmetic operation on the rendering path*, list demoted to descriptive.
  3. **D3 — the boundary sentence deleted its own justification.** "Data the repos construct
     field-by-field is not [in scope]" — but `toPersonDoc` *is* a field-by-field copy, and it is this
     decision's stated reachability argument for the whole A11 fix. Rewritten around the **source of a
     VALUE** (unchecked parse or cast → in scope, however later copied) versus a **DOCUMENT's
     structure** (out of scope, because the repo validates it by dereferencing it). Load-bearing, not
     cosmetic: the implementer's `order` exclusion rested entirely on the ambiguity.
  4. **D4 — the mechanical acceptance criterion had become unsatisfiable.** T2b correctly made
     `safeString` **shared** with T3's parse path rather than writing a second helper, so four sites
     now exist that the export sweep cannot touch. Rescoped to the rendering path.
  5. **B7 → new contract clause: the sweep's derivation must cover NUMBER leaves over the whole vault
     graph.** T2b walked strings across the graph and scoped numbers to `sections[i].inputs`, arguing
     that `order`/`hue`/`sensitive` are DB-typed attributes. **Self-refuting against its own `$id`
     fix** — `sectionsRepo.ts:27-38` reads `$id` and `order` off the same `raw` through the same
     unchecked assertion in the same expression — and empirically unnecessary: the reviewer measured
     the widened walk at **zero** false failures and two real ones. Eleventh instance of the shape,
     and the second where the *derivation axis* rather than the fixture was scoped to cases.
  6. Three further oracle properties now required, each from a mutant that survived all 10859 tests:
     **presence** (neutering the path-application helper left all 468 cases green while nothing was
     tested); **membership** of the hostile set (a count threshold let `{toString: 1}` — the value the
     entire correction exists for — be deleted silently); and **per-area** fixture assertions (a test
     *named* for "one leaf per structural area" *asserting* two aggregate counts — the signature defect
     inside the test written to prevent it; under it, deleting the second section silently retires the
     comparator's guards, which the reviewer demonstrated compounds with a reverted `$id` guard to a
     fully green file).
  Two survivors of the acceptance criterion at 14/16, both green against the entire suite:
  `cadence.every` (a number leaf outside the walked scope) and the `link` arm's `text === ''` branch
  (never taken, because `ALL_INPUTS` carries exactly one `link` and it has a non-empty `text`) — the
  latter yielding a fixture rule worth carrying: **one input per type per short-circuit branch**, not
  one input per type. **Note the denominator: the site population is 18, not 16** (corrected
  2026-08-08 after the re-review, S3 — the two `safeNumber` sites the fix wave itself created were
  never counted, and "14/16" above should be read as 14 of an 18-site population). Anyone re-running
  this table must re-derive the population from the file rather than trusting a count — under-counting
  it is precisely how the two `formatCadenceInterval` sites were missed in the first place.
- **2026-08-08, T2b RE-review (`ceeebe7`) — the guards were written against the symptom the reviewer
  described rather than the property this spec states, three times.** Twenty-second wave. The
  correctness half is confirmed closed and independently re-measured: `safeNumber` closes the live
  throw (4/4/8 failures under the *minimal* mutation `safeNumber(x)` → `Number(x)`, which is harder to
  kill than a full revert); the number leaf-walk is genuinely graph-wide (verified two ways — a dump of
  `leafPaths` from inside the module showing 12 number leaves across the whole graph, and re-running
  the derivedness experiment, where new raw interpolations at `person.hue`, `section.order` and
  `cadence.every` are now killed 8× each having SURVIVED at `e93b793`); the presence assertion bites
  (**564** failures when the path helper is neutered) and cannot itself go vacuous; the per-area
  assertions bite, including two deletions the reviewer invented beyond the three it was given; and
  **all eighteen** acceptance sites die on the sweep alone. Then:
  1. **B4 was not closed — the "membership" pin asserts LABELS.** Replace the three
     `ToPrimitive`-hostile *values* with benign strings, leave the labels untouched, and the membership
     test passes while **six of eighteen acceptance sites silently stop being killable**: full suite
     **127 files / 10961, green**. Only one thing stood between that compound and total silence — the
     B5 test happens to build `{toString: 1}` inline rather than through the set. → **S2**, which
     rewrites the clause to require the shapes be pinned **by behaviour**.
  2. **`safeNumber`'s `0` was entirely unoracled.** Dropping the `Number.isFinite` guard, changing `0`
     to `999`, and returning `NaN` from the catch each survive **all 10961 tests**. The presence rule
     was applied to `safeString`'s `''` and not to the total helper the same commit introduced — and
     the one test that touches it puts `NaN` on **both** elements, the single configuration in which
     all three mutants are indistinguishable from HEAD.
  3. **The fixture entry that closes B2 is itself unpinned.** Deleting the `link` input with
     `text: ''` — which exists solely to make that site killable — is silent, and deleting it *together
     with* reverting the site is fully green. That is the previous wave's own `section2` finding
     verbatim, one wave later and one level down; the same holds for the `tags`/`bullets`/`fields`
     value arrays, each of which takes its acceptance site with it when emptied. The fix wave's comment
     **states** the rule ("one input per type per short-circuit branch") and nothing **asserts** it.
  4. **S1 — this spec's own NaN-preservation sentence is false**, and the fixer had copied it verbatim
     into two code comments. Recorded above in D-M14-26; twelfth instance of the signature shape and
     the second consecutive one inside the same bullet.
  5. **N4** — the per-area list is hand-enumerated and omits `templates`, so a sixth `VaultSnapshot`
     key is covered "the day someone remembers to name it here" — the exact property the sweep's own
     comment claims to have eliminated. Derive it from `Object.keys(base)` and record the `templates`
     exclusion explicitly rather than by omission.
  **Ruling on the fixer's dissent: upheld, and it was understated.** The fix brief claimed the
  `number` and `date` arms carried the same latent hazard as `link`'s branch; they do not — both
  uncovered branches return the literal `'—'` with no coercion behind them. Worse than the fixer said:
  `{ value: null }` is not a leaf under the sweep's `string ∪ number` predicate at all, so that entry
  **cannot** exercise the branch it was added for even in principle, and the `date` entry's `''`
  leaf enters the same branch an existing entry already covers the moment it is mutated. Both are
  silent to delete. The fixer flagging this rather than silently complying is the behaviour every
  brief asks for, and it was right; what must not stand is a comment claiming a rule, two entries that
  do not implement it, and one that does and is unpinned.
- **2026-08-08, T2b SECOND re-review (`b239c7a`) — everything assigned is closed; the new finding is a
  guard whose stated rationale covers a class it does not check.** Twenty-third wave. Every assigned
  item was re-measured rather than read: **B4 closed by behaviour** (the benign-value swap now fails,
  and the reviewer measured what that guard is worth — with the swap applied, **16 of 18** acceptance
  sites stop being killable); **N1 closed** (C-link, C1, C2, C4 all fully green before, all four now
  fail); **N2/N3 closed** (I1, I2, I4 all die, plus an unnamed `catch { return 999 }` the reviewer
  invented); **N4 closed and genuinely derived** — proved by adding a real sixth `VaultSnapshot` key
  and watching FIXTURE-SANITY fail. 18 of 18 sites die on the sweep alone, on a population the
  reviewer re-derived rather than trusting. Item 8 was verified more strongly than the controller's
  diff filter: a comment-stripped token comparison of both `portability.ts` versions returns identical.
  1. **N5 — `expect(cases.length % hostileValues().length).toBe(0)` is a divisibility test wearing a
     derivation's clothes.** `n % 6 === 0` does not assert `n === leaves × 6`; with 12 number leaves it
     admits subsets of size 1, 2, 3 and 6. Two mutants leave the **whole suite green** while retiring
     **4 of 18** sites: filtering the number sweep down to `null`/`undefined` only (12 × 2 = 24, and
     24 % 6 = 0), and dropping `numberCases` from `allCases` entirely — after which the sweep covers
     **zero** number leaves while B7's clause, added one wave earlier precisely because that coverage
     was missing, is violated in silence. The string half survives the same attack only by arithmetic
     luck (82 × 2 = 164). Fix: equality assertions plus a pinned `allCases` length.
  2. **S-C18** and **S-count**, both recorded in D-M14-26 above.
  **Ruling on the fixer's mid-work correction: accepted, conclusion right, mechanism wrong.** The
  reviewer *proved* order-independence instead of observing it — both two-element pairs are strictly
  antisymmetric under HEAD and under every mutant, so the result is engine-independent by
  construction. The three-element fixture genuinely is engine-dependent, but because the comparator
  becomes **cyclic** under the catch-returns-`NaN` mutant, not because "V8 never compared the pair" —
  with a consistent comparator the sorted result is algorithm-independent, so the fixer's stated reason
  cannot be the cause. Worth carrying: *a fixture is engine-independent when the comparator is
  consistent over it, and that is checkable by permutation rather than by belief about an engine.*
- **2026-08-08, T2b FINAL review (`7180f65`) — APPROVED, with two residuals assigned to the next task
  that touches the file.** Twenty-fourth wave, and the last for T2b. N5 confirmed closed by
  measurement (both mutants were fully green at `b239c7a` and now fail on the intended assertion with
  the intended arithmetic); nothing regressed across six re-measured prior findings; the 18-site
  population re-derived independently and six sites spot-checked across six different arms at
  identical failure counts. Wave 23's rewrite of the comparator bullet is accurate about the repo —
  the reviewer traced both fixtures it names rather than reading them.
  The reviewer then ran the obvious next probe — *can the new equality assertions themselves go
  vacuous?* — and reported the answer honestly rather than either escalating it or omitting it. They
  are a **relative** pin: they catch any divergence in the mapping stage or a one-sided predicate
  change, and are blind to the three terms both sides share (`base`, `leafPaths`,
  `hostileValues()`'s size). Two of those three are pinned elsewhere; the regress bottoms out at one
  unguarded link, **`leafPaths`**. The *plausible* drift there — dropping the array index from the
  path, which would neuter all 564 cases — **is** caught (39 failures). Two contrived mutants survive
  and each compounds with a real coercion revert to leave the file green: `leafPaths` truncating via
  `.slice(0, 5)`, and `allCases = [...stringCases, ...stringCases.slice(0, numberCases.length)]` —
  because the `allCases` pin asserts **length** while its comment says "contains both halves".
  **Ruled: non-blocking, and carried to T3b**, which is the next task to touch `portability.ts`. The
  discriminator this milestone actually uses is *"does the assertion's stated claim hold?"* — N5's
  predecessor failed that flatly and independently of any mutant, whereas this is a mild over-claim in
  one clause that still catches every drift with an author's intent behind it. The fix is one token
  (`expect(allCases).toEqual([...stringCases, ...numberCases])`) plus a two-line direct pin on
  `leafPaths` — the guard its sibling `withAt` already has. **T3b's brief carries both as required
  work**, which is why this is recorded here rather than left in a review file.
  Also recorded, not requested as a change: wave 23's "antisymmetric and transitive under every
  mutant" property is claimed to cover both the `$id` and `safeNumber` cases, but it is **vacuous for
  the `$id` case**, whose mutant *throws* — that case is carried by a different mechanism (a throw
  reachable from every comparator position). The bullet still names the correct construction for each
  case separately, so a fixer following it builds the right fixtures. Fourth consecutive wave in which
  something in this one paragraph over-reached; it is the most-corrected paragraph in the document and
  should be read as such.
- **2026-08-08, T3b implemented (`5904959`) — the implementer found the ruling's second hole and
  flagged it instead of choosing.** Twenty-fifth wave. D-M14-28 said the JSON arm's behaviour stays
  byte-identical "EXCEPT where the shipped parser throws", naming exactly one exception. There is a
  second: `importTemplates`'s warnings embed the raw file-derived `title` with no truncation and no
  CR/LF escaping, so delegating to it silently retires **D-M14-27's "warnings never embed unbounded
  file content"** invariant for that arm — and the adapter cannot fix it without adding the validation
  D-M14-28 forbids it from having. Ruled above as a **second explicit exception**, on the same
  reasoning and the same reachability as the throw; carving the JSON arm out instead would scope a
  rule to the two arms T3 happened to write while its rationale covers every warning T7 renders, which
  is the milestone's signature defect. Assigned to a T3b fix wave with the sweep's scope bounded.
  Two further judgment calls the implementer made and reported rather than burying, both accepted:
  1. **The compile-checked type table went to `sectionTemplates.ts`, which is neither option the brief
     offered** — and for a reason the brief missed. `schema.ts` was outside the file set, and
     "import it from `portability.ts`" is **undoable**: `parseVaultJson` now imports `importTemplates`
     *from* `sectionTemplates.ts`, so importing the table back the other way is a cycle. Keeping the
     table where the validation that consumes it now lives keeps the dependency one-directional. The
     controller's brief had offered a choice between two options, one of which the refactor it was
     mandating made impossible.
  2. **The `safeString` sweep was scoped to the two sites inside `importTemplates`** — the parse
     boundary the ruling is about — and deliberately left the two `String(_exhaustive)` calls in
     `previewModel`/`instantiateOnPerson`, which are outside it and unreachable except via a
     type-system bypass. Correct: D-M14-28's sweep exists to close a parse-path throw, and widening it
     to unrelated exhaustiveness guards would be an unruled behaviour change with no failing test
     behind it.
- **2026-08-08, T3b review (`5904959`) — Changes requested; a shipped invariant lost its only oracle,
  and wave 25's own correction reproduced the defect it was correcting.** Twenty-sixth wave.
  1. **The blocking defect: D-M14-27's "extra properties are dropped — never the caller's object with
     extra keys riding along" has no oracle anywhere.** The pin that enforced it was deleted with T3's
     parser and never retargeted, and `sectionTemplates.test.ts` never had one. **This is not one of
     D-M14-28's eight divergences** — the two parsers *agreed* on it, so it had to survive the
     delegation and instead fell through the gap between them. Two mutants prove it, both fully green
     across all 10941 tests: `importCandidate` returning `{ ...c, title, description, sensitive, inputs }`,
     and `importInput` rest-spreading unknown keys. The clause is still normative; it is now unguarded.
  2. **D1/D2 — wave 25's ruling was an enumeration.** It named `title` as *the* file-derived fragment;
     there are three, and the one it missed (`x.type`) yields a **200 048-character** warning and
     passes **raw CR/LF** through. Worse, wave 25's scope sentence explicitly *excluded* `.message` —
     the one field the adapter turns into `warnings[0]` — which carries raw CR/LF from the file today.
     Both corrected above, restated as an invariant with the list demoted to descriptive.
     **Thirteenth instance of the signature shape, and the second time running it has appeared inside
     the correction written for the previous instance.**
  3. **D3 — the delegation silently retired per-item identification.** `parseVaultJson('["bad","bad","bad"]')`
     returns three identical unnumbered sentences where T3 numbered them; a 50-entry file returns
     fifty. Not in the table of eight, so never weighed. Ruled fixed in the same sweep.
  4. **E1 — D-M14-27's whole "JSON." paragraph was dead prose still reading as normative**, false on
     nearly every clause at HEAD, and T4/T7 are pointed at it for this arm's contract. Struck and
     re-pointed above, with the clauses that DO still bind listed explicitly — including the
     extra-properties clause from finding 1, which survives precisely because both parsers agreed.
  5. **E4 — a claim in wave 24 was false about the repo.** T2b residual 2 was justified by "a
     `.slice(0, 5)` truncation of `leafPaths` is not caught". It **is** — by the pre-existing
     FIXTURE-SANITY test, in both mutation forms, and it already was at `7180f65`. The new direct pin
     is a correct and independent second guard that does bite on its own, so nothing is wrong with the
     code; the *reason* given for asking for it was wrong, in the paragraph the log itself had just
     called the most-corrected in the document. Recorded rather than reverted.
  Confirmed sound, and worth recording because the accounting was the risk: **the 23-test drop ties out
  exactly** (44 → 14 in the deleted block, +1 sweep pin, +6 in `sectionTemplates.test.ts`), the
  coverage-counter drop is genuinely dead-code deletion, the prototype-pollution `it.each` **moved**
  rather than vanished and is the only thing killing the `in` mutant, and the "parses the real sample
  file" test was **not** deleted — it survives rewritten, so the review brief's premise about it was
  wrong. Twelve other mutants all died, including both compile-check directions (`TS2741` missing
  `rdate`, `TS2353` stray key) and both message-mapping directions — prepend-vs-append being killed
  **only** by the four-warning decoy fixture, which is the D-M13-16 refinement earning its keep.
  **Item 7 accepted independently:** the two `String(_exhaustive)` calls sit inside unconditional
  `throw`s, off every parse path, and `instantiateOnPerson` has zero production callers — though
  D-M14-28's sentence "across `sectionTemplates.ts`'s `String(...)` sites" is broader than what shipped
  and should be read as bounded by the parse path.
- **2026-08-08, T3b RE-review (`323572a`) — every finding closed in the CODE, every oracle written
  against the named mutants rather than the rule.** Twenty-seventh wave. All prior findings confirmed
  closed at the code level by re-applied mutation: both extra-property mutants die; `x.type` bounded
  (200 000 chars → 119) and escaped; `.message` free of raw control characters; **ordinals are source
  positions**, with both naive-pass shapes killed (survivor-count instead of source position dies 3
  ways at candidate level, 1 at input level). Item 5 verified line by line — 17 edited assertions, every
  one ordinal-only, none for the bound or CR/LF. Every wave-25/26 regression check re-fired.
  Then four survivors, all green against the full 10952:
  1. **N1 (blocking) — `importInput` has THREE construction sites, not two.** The `choice` branch's
     `return { ...x, label, type, options: … }` **survives**: the new input-level pin uses
     `type: 'text'` and never enters that branch. Reachable — `sections-sample.json` carries a `choice`
     input, and leaked keys flow to `sectionTemplatesRepo.createMany`.
  2. **N2 (blocking) — `title` is interpolated in THREE sentences and only one is fixtured.** Both
     bounding tests use `inputs: []`, so removing `truncateForWarning(title)` from the unknown-type
     warning survives, and from the malformed-input warning survives. The *prose* was corrected from an
     enumeration to an invariant in wave 26; **the tests shipped as an enumeration anyway.**
  3. **N3 — the code bounds `.message` and this spec said it would not**, and the spec's stated reason
     was false about the runtime. Ruled in D-M14-26/28 above: escape, do **not** truncate, plus a
     required length canary. The controller's parenthetical ("V8 truncates to ~10 characters") is
     corrected to the measured 67–84.
  4. **N4 (cosmetic) — the A2 comment repoint replaced a stale claim with a FALSE one**: it cites "the
     vCard arm's own `hasOwnProperty.call` guard", and `portability.ts` contains **zero** occurrences
     of `hasOwnProperty`.
  **Fourteenth instance of the signature shape**, and the third consecutive time it has landed inside
  the correction written for the previous instance — this time with the sharpest possible framing: the
  prose was fixed from list to invariant, and the oracles were then written against the list.
  **Item 6 ruled a residual, not a hole, and handed to T7:** `SectionShareModal`'s suite passes only
  because `toHaveTextContent` is a substring match, so the changed warning text slips through — but the
  text is exactly pinned one layer down, the only unpinned thing is the modal's faithfulness in
  relaying `warnings` (already unpinned before this task; `.message` has a derived oracle there,
  `.warnings` never did), and closing it means editing a file D-M14-28's own scope sentence excludes.
- **2026-08-08, T3b second fix wave (`bde6d9f`) — all four survivors dead, and the implementer
  reported the gap its own fix left rather than claiming the class.** Twenty-eighth wave. N1's
  `choice`-branch leak, both unguarded `title` interpolations, and N4's false comment are closed; N3
  was a genuine RED→GREEN (the un-truncation needed a code change, so it was written as a failing test
  against the truncating code, not as a reverted mutant), with `.message` going from **78** chars with
  the position chopped to **96** with the full diagnosis, and a canary at a **200**-character ceiling
  on a 1 000 000-character payload — chosen against measured V8 message lengths of 67–84 plus the
  17-character prefix, so it fires long before an actually-unbounded echo. **Zero existing assertions
  edited** — every hunk a pure addition apart from one reworded comment.
  The implementer's own sweep found **3** construction sites and **5** file-derived interpolations
  (`title` ×3, `x.type`, the `.message` reason), matching the re-review exactly, and then said the
  thing worth recording: *"Would my oracles catch a fifth site added later? No, honestly — these are
  still per-site fixtures, complete against the sites that exist today. Nothing here generalises to
  'any object built from raw JSON' or 'any future template literal.' I'm flagging this rather than
  overclaiming, since overclaiming coverage-of-a-class is exactly this milestone's recurring defect."*
  **That is the correct diagnosis and it is now ruled in D-M14-28 above as output-level oracles.** The
  construction is available in both cases — walk the output for a sentinel key across all twelve types
  derived from the compile-checked table; assert the bound-and-escape property over every string
  emitted rather than over listed sentences — so the class is reachable rather than aspirational. Fifth
  dissent on this milestone, fifth upheld, and the first to identify the milestone's signature defect
  *in the author's own work, unprompted, before any reviewer saw it.*
- **2026-08-08, T3b FINAL review (`1cb6362`) — the output-level oracles are genuinely derived, and a
  two-property fixture hid a whole invariant.** Twenty-ninth wave.
  **What the wave got right, verified by the experiment previous reviewers used to expose "derived in
  form only":** the reviewer invented a `toggle` construction site no fixture had been told about and
  the extra-property oracle fired **on exactly that case, alone**; a new warning sentence interpolating
  raw `title` also fired. Both acceptance tables re-measured and hold — all four `truncateForWarning`
  sites fail the bounding oracle alone, all three construction sites fail the extra-property oracle
  alone. Nine of thirteen removals confirmed genuinely subsumed by re-mutation. Nothing previously
  closed regressed.
  1. **BLOCKING — four of the thirteen removals were LOST, not subsumed, and the escaping invariant now
     has no oracle.** Deleting the CR/LF `.replace(...)` from inside `truncateForWarning` — the single
     shared point through which all four warning sites escape — leaves the suite **10960/10960 green**.
     At `323572a` that same mutation killed three tests. **Cause: the `HOSTILE` fixture's two
     properties mutually mask** (see D-M14-28 above). One token fixes it, with no code change; a second
     hole rides along, in that the *replacement text* survives being changed from `\n` to a space.
  2. **The acceptance criteria I wrote in wave 28 could not have caught it**, because both were phrased
     about *calls* and *key-picking* while the hole is in the helper's **body**. Fifteenth instance of
     the signature shape and the fourth consecutive one inside the correction written for the previous
     instance — this time inside the *mechanical acceptance criteria*, which exist for precisely this.
     Both criteria widened above.
  **Item 4 ruled (the two compile-checked tables):** the safety argument holds — both drift directions
  are `TS2741`/`TS2353` — and **M13-N8's failure mode is structurally absent**, because appending to
  the test table *is* the behaviour (it becomes a thirteenth `it.each` case), so there is no second
  edit to forget. But the implementer's reason for not exporting the real one — "restricted to test
  files" — was **self-imposed**, not the spec's: D-M14-28 scopes a T3b fix wave to the same four files,
  which includes `sectionTemplates.ts`. Not worth a wave alone; it costs two lines inside the wave
  finding 1 now forces, so it is done there.
  **Item 5 ruled (one helper carrying two invariants):** the implementer's report was right that the
  naive unwrap fires ten tests, but the reviewer measured the *factored* form —
  `truncateForWarning(x.type)` → `safeString(x.type)` — and it is **killed, one test, alone**. The
  invariants are layered, not entangled. Accepted as shipped, nothing carried.
- **2026-08-08, T3b CLOSING review (`d9b99a2`) — APPROVED.** Thirtieth wave, and the last for T3b.
  The blocking mutant is dead: deleting the CR/LF `.replace(...)` from `truncateForWarning`'s body now
  kills the bounding oracle **alone**, where it left the suite fully green one commit earlier. The two
  hostile properties are **provably independent, proved both ways** — escape-only removal fails the
  regex assertion, truncation-only removal fails the length assertion, replacement-text substitution
  fails the new pin: three mutations, three kills, three *different* assertions. The widened acceptance
  table is **10/10 alone** (helper body ×3, four call sites, three construction sites). The derived
  oracles survived the widening: an invented `toggle` construction branch fires its own oracle case
  alone — now driven off the **production** table — and invented sentences over raw `x.label`, raw
  `description` and raw `options[0]` all fire, closing the previous review's E4 gap. The compile-check
  now proves *runtime* derivation as well as type-level: deleting `rdate` yields `TS2741` **and** the
  file runs 99 cases instead of 100.
  **One residual accepted rather than opening a sixth wave**, with the reasoning recorded because it is
  the right kind of judgment: a warning sentence living **only** in the `choice` branch that
  interpolated a raw `title` or `label` would be invisible, because that fixture entry's own title and
  label are benign. It is a **slot × branch** gap, not a slot gap — the spec's rule is per-slot and is
  met — **no shipped interpolation is unguarded**, and, decisively, this wave *added* fixture coverage
  and deleted none, which is the clean break from the four waves before it. One-line close for whoever
  next touches the file: make the `choice` entry's `title` and `label` hostile too. **Carried to the
  post-T9 whole-branch fix sweep**, since no remaining task's file set includes
  `sectionTemplates.test.ts`.
  **S3 closed above** — the module-wide `String(...)` sentence is narrowed to the parse path, its
  fourth recording and the first time it was actually fixed rather than noted. S2 is moot: the repo now
  has exactly one type table.
- **2026-08-08, T4 implemented (`3416cf1`) — the implementer found a silent-data-loss reading of
  D-M14-12 and flagged it instead of choosing.** Thirty-first wave. Four items, all ruled in D-M14-11
  above; the second is the one that mattered.
  1. **`ImportPlan.warnings` had no producer** — nothing in D-M14-9…13 populates it. **Removed.** A
     field that is `[]` in every test is untestable by construction (D-M13-16 shape 3), and it is an
     active trap for T7, whose author could render `plan.warnings`, believe warnings were handled, and
     silently drop every parse warning the file produced.
  2. **`'nothing to import'` was scoped to the four person fields while its reason covered the row.**
     Read literally, a matched person whose `bday`/`city`/`country`/`addr` all already agree but whose
     vCard carries a **new email, phone or org** is `'nothing to import'`, and the Contact-section plan
     computed for them is **silently discarded** — real data loss on the arm this milestone exists to
     ship, against §15.2's own no-lock-in claim. The implementer extended the check, wrote a test and a
     comment for it, and **said so rather than burying it**. Ruled into the spec. **Sixteenth instance
     of the signature shape**, and the seventh implementer dissent on this milestone — seventh upheld.
  3. **D-M14-9's second matching arm never said whether the stored pair's KEY matters.** Ruled
     **pair-key-specific**: an incoming email matches only an `'Email'` pair. Cross-key matching would
     treat a phone number in an email slot as identity evidence, which is the guess D15 forbids.
  4. **`FieldPair` was used unqualified** and is never defined in this document. Citation added; the
     type is real and correct at `src/data/schema.ts:75`.
  ~~Recorded as sound: the implementer re-derived all four T0 outcomes and found no disagreement with
  D-M14-0's table, the first time this milestone's fixture table has survived an independent
  re-derivation.~~ **STRUCK 2026-08-08, wave 32 — that clearance was FALSE and the controller should
  not have recorded it.** The implementer's own derivation, in the same report, listed Lena Marchetti
  as *"two conflicts (city, addr)"* while D-M14-0's table named `city` alone; its summary sentence
  contradicted its own detail four lines above, and the controller propagated the summary instead of
  checking the detail against the table. Both were wrong; only the controller's job was to catch it.
  The row is corrected in D-M14-0 above. **Nothing about a fixture table has yet survived an
  independent re-derivation on this milestone.** It also confirmed `'no separator'` is **unreachable** from
  `planImport` (T3 filters those events out before they can be typed), pinned that with an
  output-level invariant, and left the reason string reachable only through `ParseResult.warnings`.
- **2026-08-08, T4 review (`3416cf1`) — 17 surviving mutants, a live throw, and a false clearance in
  the controller's own log entry from one wave earlier.** Thirty-second wave.
  1. **The controller recorded a clearance that was false.** Wave 31 said the T0 outcomes had been
     independently re-derived with no disagreement. The reviewer ran the **real seed through the real
     `.vcf`** and Lena Marchetti produces **two** conflicts — `city` *and* `addr` — where D-M14-0's
     table names `city` alone. The T4 implementer's own report had listed "two conflicts (city, addr)"
     four lines above its own "no disagreement found" summary; the controller propagated the summary
     without checking it against the table. Row corrected, clearance struck. **This is wave 21's
     defect 8 recurring in the row immediately below the one it fixed.** `src/data/samples.test.ts:143`
     carries the same shortfall.
  2. **Blocking implementation defect: two `!` non-null assertions are a live throw.** They claim a
     `Contact`-titled section always has a `fields` input. `SectionBuilder.tsx:166` and
     `instantiateOnPerson` (wired at `app/(app)/actions.ts:299`) both disprove it, and `planImport`
     throws `TypeError: Cannot read properties of undefined (reading 'value')`. Proven by transient
     test, not argued. Ruled in D-M14-13 above.
  3. **Six of the eight keyed lookups have no decoy ahead of the target**, which is the D-M13-16
     refinement this milestone has now paid for three times. The sharpest: dropping the `personId`
     clause from the Contact-section lookup survives, so a matched person with no Contact section
     gets `op: 'fill'` aimed at **a stranger's `sectionId`** — which D-M14-11 obliges T5 to replay
     verbatim. Same shape for the fields-input person scoping and for the `order` computation.
  4. **Wave 31's ruling (c) has no test at all** — deleting both `p.k === 'Email'` / `'Phone'` checks
     leaves the suite green. The code satisfies the ruling; nothing holds it there.
  5. **Three plan fields are read by no oracle**, including `ContactRow.sourceName`, which appears
     **zero times** in the test file; `inputIndex` is hard-codable to `0`; and the `'fields'` type
     predicate is deletable — every fill-branch fixture has exactly one input.
  6. **The purity oracle's fixture has no Contact section**, so the fill branch — the only path
     holding a live reference into a vault object — is never exercised, and
     `existingInput.value.push(...)` survives.
  7. **Dropping `&& conflicts.length === 0` from the Contact-fill collapse survives**: a conflict-only
     fill silently vanishes and the row re-enters `'nothing to import'`. That is **wave 31's
     data-loss finding reproduced one level down**, in the code written to fix it.
  8. **The event-duplicate rule was scoped to `vault.events`** while its rationale covers intra-file
     duplicates identically — the seventeenth instance of the signature shape, inside the wave-21
     correction. Ruled in D-M14-11 above.
  Recorded as correct: the `>` vs `>=` and `||`-split mutations the implementer flagged as untried are
  **all killed** — the gap was not where it expected, which is the ordinary case and the reason the
  reviewer re-derives rather than reads.
- **2026-08-08, T4 fix wave (`d3b863d`) — and a residual ruled with evidence rather than left open.**
  Thirty-third wave. The implementer reported all 17 mutants dead (plus the symmetric email/phone
  halves it tested separately), enumerated **ten** keyed lookups where the review named eight, and —
  the part that matters — **re-derived the four T0 outcomes by running the real `seedNewUser` and the
  real `contacts-sample.vcf` through the real `parseVCard` → `planImport`**, with no hand-typed
  literals standing in for seed or sample data, rather than trusting the review's summary. It
  reproduced Lena's **two** conflicts independently, confirming wave 32's correction. That is the
  discipline both the previous implementer and the controller failed at one wave earlier, and it is
  worth naming as the thing that should have happened the first time.
  **Residual ruled (`resolveNewPeopleCircleId` throws on an empty `circles` array):** the implementer
  flagged it as having no ruling and correctly left it alone. `src/domain/circles.ts:12` gates deletion
  on `circles.length > 1` and `:19` throws `'cannot delete the last remaining circle'`, so **the stored
  circle list can never be emptied** — controller-verified by reading both lines, and the citations
  re-verified as exact by the T4 re-review. The throw stays: defensive code for a state the product
  prevents, it is covered, and a silent fallback would invent a circle assignment — a guess D15 forbids.
  **Reworded 2026-08-08, wave 34 (T4 re-review):** this was recorded as "unreachable", which is more
  than the evidence supports. It proves only that *deletion* cannot empty the list. `planImport` has no
  caller yet, so what actually guarantees a non-empty array is **T7 passing the real loaded circles** —
  an **obligation T7 inherits**, not a settled fact. Stated as an obligation so T7's brief carries it
  rather than T7's author assuming it.
  Also recorded as accepted: `'no separator'` remains in the `SkipReason` union while unreachable from
  `planImport`, because T3 filters those events out before one can be typed. T7 renders that reason
  from `ParseResult.warnings`, which is where it is actually produced.
- **2026-08-08, T4 RE-review (`d3b863d`) — the wave-32 fix reproduced the defect it was fixing, one
  level down.** Thirty-fourth wave.
  **Confirmed by independent measurement, and this is the first fix wave on this branch whose reported
  table was accurate:** all 17 prior mutants dead, re-applied as **22** sub-mutations (the reviewer split
  four of them), every one failing. Both `!` assertions gone, fuzzed across **8 user-producible section
  shapes × 3 incoming shapes** plus an empty-name person — **zero throws**. Intra-file dedup correct
  including an `A,B,A` pattern no fixture tests. `ImportPlan.warnings` gone, verified by probing the
  real pipeline's plan keys. **T0 re-derived a third time, independently**, matching corrected D-M14-0
  on all four rows with `counts {create: 3, merge: 2, skip: 1}`. Wave 33's `circles.ts` citations exact.
  1. **B1, blocking — the Contact lookup finds the FIRST `Contact`-titled section and only then checks
     for a `fields` input.** Wave 32's own wording ("requires a `Contact` section that actually has a
     `fields` input") reads as two steps and was implemented as two steps. Once the create branch has
     run, the person has **two** `Contact` sections and `.find` keeps returning the user's shapeless
     one — so every later import appends another (`order: 2`, 3, …) re-storing an email already held,
     **and D-M14-9's second matching arm dies**, planning `kind: 'create'` for a contact whose only
     identity evidence is that stored email: a **duplicate person**, the exact failure the email/phone
     arm exists to prevent. Ruled in D-M14-13 above as a single conjunction applied at every site.
     **Eighteenth instance of the signature shape, inside the correction written for the seventeenth.**
  2. **Eleven new surviving mutants**, three re-confirmed against the full 11 009-test suite. The
     instructive ones: **the assertion added for `sourceName` is degenerate** — incoming and both
     candidates are all `'Alex Doe'`, so `sourceName: candidates[0].name` survives, and the new
     `candidates` assertion has the identical degeneracy; `sourceSummary`/`title`/`date` are blankable
     on the `'ambiguous first name'` and `'duplicate'` event rows because the previous wave answered
     that finding on `'no match'` **only**; **the duplicate accumulator can be defeated** — both scans
     die to `slice(0,1)` but survive `slice(-1)`, because every fixture puts the target **last**;
     `contactSectionMatches` has **no decoy pair**, so `input.value.slice(0,1)` survives; and
     `normName`'s `/g` flag is deletable, every fixture having exactly one inner whitespace run.
  3. **There are 14 keyed lookups, not ten**, and three still have no discriminating decoy — so the
     fix wave's "decoys ahead of every lookup" claim is materially wrong. Third consecutive wave in
     which the lookup population was under-counted (8 → 10 → 14).
  4. **Wave 33's clearance was stronger than its evidence** and is reworded above: `circles.ts` proves
     deletion cannot empty the list, not that `planImport` is always handed a non-empty one. With no
     caller yet, that is an obligation **T7 inherits**.
- **2026-08-08, T4 SECOND re-review (`e65da18`) — the reviewer tested a premise the controller and the
  fixer had both accepted, and it was false.** Thirty-fifth wave.
  **Closed, verified independently:** B1 is genuinely closed for the shapeless case — one
  `findContactSection` conjunction, both call sites routed through it, **no third resolver** (the
  reviewer enumerated), reverting the `fields` conjunct kills 2 tests, and replaying the plan across
  **three successive imports** shows growth stops at one. **All 11 named mutants dead**, re-applied by
  the reviewer rather than read. **T0 re-derived a fourth time** from the real seed and real fixtures:
  Lena shows **two** conflicts, all four rows match corrected D-M14-0, `counts {create: 3, merge: 2,
  skip: 1}`, plan keys `[rows, events, counts]`, purity holds.
  1. **P6's premise was FALSE, and the residual is real.** The previous wave reported
     `[...sections].reverse().find(...)` as surviving and argued search order was unobservable because
     at most one section per person can satisfy the conjunction. The controller accepted that. The
     reviewer **tested it**: `instantiateOnPerson` copies titles verbatim, `TEMPLATE_INPUT_TYPES`
     includes `fields`, and `createSection` reads existing sections only for `order` with **no
     uniqueness guard** — so two conjunction-satisfying sections are reachable by importing a
     `Contact` template with a `fields` input and adding it twice. Measured: the fill targets the
     first, and a contact identified by the email in the **second** plans `kind: 'create'` — **a
     duplicate person**. Ruled in D-M14-13 above by splitting matching (scan **all**) from filling
     (pick **one**, deterministically by `(order, $id)`).
  2. **The signature defect survives in five more places — 14 new surviving mutants**, six confirmed
     against the full 11 017. The controller's own `candidates[1].name` measurement was the tip:
     `sourceName: person.name` survives on the **merge** row and the **`'nothing to import'`** row
     (name-arm merges force the two names equal, and neither email-arm fixture asserts `sourceName`);
     `sectionId → sections[len-1].$id` and `inputIndex → inputs.length - 1` both survive because
     **every fill fixture puts the target last** — and those two are exactly what T5 replays verbatim;
     `counts.skip` survives `slice(-1)` in **both** terms; and four lookups have a decoy ahead but
     **none behind**. Decoys were added ahead of targets in the previous wave and the class was
     "a decoy on **both** sides".
  3. **The lookup population is 15 call sites / 14 predicates, plus five never-counted scans inside
     `counts`** where two of the survivors live. The sequence across waves is **8 → 10 → 14 → 20**.
     Nobody has yet counted this population correctly on the first attempt.
  4. **Two spec errors**, both corrected in D-M14-13 above: the section editor cannot rename a section
     (`ProfileView.tsx:105` patches `{ inputs }` only), so the reachable route is the template
     builder / JSON import — **and the dangerous case exists only on the route this decision failed to
     name**, since the builder excludes `'fields'` while the import path allows it. And "two sections
     may share the title exactly once" was written as an invariant the app does not enforce.
- **2026-08-08, T4 THIRD re-review (`2386db5`) — no behavioural defect, and two mutants at the central
  predicate.** Thirty-sixth wave. **78 distinct mutations applied, 72 killed.** The wave-35 split is
  confirmed real, ruled, implemented and pinned; the reviewer found **no behavioural defect** in
  `planImport`. Also confirmed: the refactor's removals were genuinely dead (branch 281→280 was the
  `existingInput === undefined` operand, now unreachable by type; functions 84→83 nets out exactly),
  T0 reproduces from the real seed with Lena's **two** conflicts and `counts {create: 3, merge: 2,
  skip: 1}`, growth stops across **four** passes, every `SkipReason` is pinned by exact string, and
  purity holds through the fill branch.
  1. **N1 (blocking) — the `title === 'Contact'` conjunct has NO discriminating fixture in 11 028
     tests.** The `fields` term kills 2, `personId` kills 3, the title term **nothing**: of the 34
     `fields`-bearing section fixtures, 33 are titled `Contact` and the one exception is an
     `exportMarkdown` fixture `planImport` never sees. The existing `Contact info` decoy cannot catch
     it — it has no inputs, so it fails the *fields* term. **Demonstrated against the shipped seed:**
     with the term dropped, `Felix Brandt` — whose only section is `Personal Info` **carrying a
     `fields` input** — gets `{op:'fill', sectionId:'felix-sec-0'}` instead of a create. A write into
     the user's own section, replayed verbatim by T5. Ruled in D-M14-13 above, with the term's purpose
     finally written down.
  2. **N2 (blocking) — the fixture written to close the PREVIOUS re-review's blocker is one-sided.**
     `qualifyingContactSections(…).slice(-1).some(…)` survives, while `.slice(0,1)` and `.slice(1)`
     die: the identity-bearing section sits **last**, so the test proves "reads past the first", not
     "reads every one". The survivor reproduces the duplicate-person failure with the sections in the
     other order. **Twentieth instance of the signature shape, again inside the correction written for
     the previous instance.**
  3. **L10a — the reviewer tested an inherited "harmless" premise and it was FALSE.** The claim was
     that two circles named `New People` is unreachable. `ManageCirclesModal.handleDone` persists
     **renames with no uniqueness check** (`validateNewCircleName` guards only ADD), there is no unique
     index on `circles.name`, and the `'Circle name already exists'` string in `actions.test.ts:400`
     is a **mocked rejection, not a constraint**. So it is reachable. **The conclusion survives on
     different grounds** — both branches return a circle actually named `New People`, so D-M14-12 is
     satisfied either way — and the residual is accepted with its rationale corrected from
     "unreachable" to "reachable, unruled tie". *This is the second consecutive wave in which an
     inherited harmlessness argument failed testing; the reviewer's own conclusion here is the pattern
     working as intended.* Recorded for a later milestone, out of M14's scope: **circle renames can
     create duplicate names**, and nothing in the product prevents it.
  4. **The scan population is 20 and the fixer's count was right for the first time** — but **18 of
     20**, not 19, are discriminated on both sides.
- **2026-08-08, T4 CLOSING review (`a1a0260`) — APPROVED.** Thirty-seventh wave, and the last for T4.
  Both blockers closed and, importantly, **closed with disjoint kill-sets** — no fixture doing double
  duty: dropping the `title` term kills 2 (both wave-36 fixtures and nothing else), `personId` kills 3,
  `fields` kills 2, and the reviewer confirmed the title fixture *negatively* by checking it appears in
  neither of the other two kill-sets. Its person owns a `Personal Info` section with a **real** `fields`
  input carrying a real pair, so it passes the other two terms and only the title rejects it; the second
  fixture gives the wrong section `order: 0` so the right `sectionId` cannot win by coincidence.
  `.slice(-1)`, `.slice(0,1)` and `.slice(1)` on the matching scan **all** die, the mirror fixture
  moving only array position while holding `$id`/`order` fixed. T0 re-derived a **fifth** time from the
  real seed, purity holds through the fill branch, and both T5-replayed fields (`sectionId`,
  `inputIndex`) remain pinned.
  1. **The eighth implementer dissent, and the first aimed at a REVIEWER rather than the controller —
     upheld.** The previous review's section (c) listed two `.slice(1)` mutants as "deliberately do NOT
     report as defects" while its own N3 paragraph recommended closing them. The fixer tested both
     rather than picking a side, found **both survived**, and closed them. The closing reviewer agrees
     the dismissal was self-undermining: *"target in the middle" is a property of the FIXTURES, not the
     code — that is the definition of an oracle gap*, and `.slice(1)` is a real off-by-one on a scan
     deciding skip-vs-create.
  2. **The reverse-loop residual's rationale was FALSE; the conclusion survives on other grounds.**
     Third harmlessness premise tested and broken on this task. The comparator is a strict **weak**, not
     total, order (it returns 0 when `order`s tie and `$id`s collate equal) and `Array.prototype.sort`
     is spec-stable, so input order decides: with the reversal applied, a duplicate `$id` flips
     `conflicts[0].mine`, and two `$id`s differing only by a zero-width space flip **both** `sectionId`
     and `conflicts` — including the `sectionId` T5 replays. **Accepted as a residual with the reason
     corrected**: it is unobservable because **`$id` is unique at the data source**, not because the
     comparator is total. Recorded with it: the code comment at `portability.ts:1066-1069` claiming
     "independent of array order" **overstates** what holds.
  3. **One contrived survivor, not blocking:** an endpoints-only scan
     (`filter(i === 0 || i === last)`) survives because no fixture gives a person **three** qualifying
     sections. Every realistic scan mutant dies to the new pair, and nothing writes "skip the middle"
     by accident. **Carried:** one three-section fixture closes it, for whoever is next in this file.
  4. **A citation error in wave 36's own text**, corrected in D-M14-13 above and verified by the
     controller directly against `seed.ts` rather than taken from the review — the failure mode that
     produced the false clearance in wave 31.
- **2026-08-08, T5 implemented (`c662e52`) — the ninth dissent, and a false claim in the controller's
  own brief that no reviewer had seen yet.** Thirty-eighth wave.
  1. **D-M14-18 attributed a seeding path to `loadDemoDataAction` that it does not own.** Flagged by
     the implementer, **controller-verified directly** rather than taken on report:
     `loadDemoDataAction` calls `applyDemoSeed` alone, and `applySeed`'s only pre-M14 call site is the
     signup action. The implementer resolved it toward the decision's *intent* (reuse both existing
     functions, write no second seeding path) rather than its literal wording, and said so. Correct —
     and the **order is load-bearing**: after the wipe there are no circles for `applyDemoSeed` to
     resolve names against, so `applySeed` must run first. Ruled in D-M14-18 above. **Ninth
     implementer dissent on this milestone; ninth upheld.**
  2. **The controller's T5 brief claimed `src/data/**` is threshold-gated at 100%. It is not.**
     `vitest.config.ts:15` gates **`src/domain/**` only**. `src/data/browserClient.ts` (0%, untouched
     since M0) and `src/data/gemini.ts` (98.1% statements, 94.7% branches, untouched since M10) have
     been below 100% for many milestones, and the coverage gate passes with zero threshold ERROR lines
     because it never asserted otherwise. **The error made T5 stricter rather than wrong** — its four
     new/changed `src/data/**` files all came back at 100% on all four metrics — but it is recorded
     because the reverse reading is dangerous: a future implementer told the same thing would see a
     pre-existing sub-100% `src/data/**` file and conclude it had caused a regression. The spec's own
     GATES section was correct throughout; only the brief overstated it.
  Recorded as sound, and the reason this task was cheap: the implementer proved the cascade **order**
  rather than its end state, using a single shared `invocationCallOrder` counter across
  `deleteDocument` and `updateDocument`, so a mutant that reorders the writes while leaving the final
  documents identical still fails. All eight required mutants killed, **none dismissed as harmless** —
  the first task on this branch to report no harmlessness argument at all. It also read `saveLog`
  rather than trusting the brief's "check first, it may already be done" hedge, and found D-M12-9's
  one-liner already present.
- **2026-08-08, T5 review (`c662e52`) — the implementation is correct and eight oracles are not, and
  one gap hides a live user-facing defect.** Thirty-ninth wave. **22 mutations, 8 survivors.** The
  reviewer found **no wrong-write, no wrong-delete and no blast-radius defect in the code**; it
  verified the blast radius exactly (the unmatched capture note survives, decoys in all seven child
  collections survive, the tombstone hits exactly one person, and the fixture parses the real
  `Query.equal` JSON so a `listAll`-for-`listByPerson` swap dies), confirmed `met` absent from the
  tombstone payload, `REMOVED_VIA_ID` a plain constant with `setup-appwrite.ts` untouched, archive
  working both directions, exports server-side strings with no Blob, and **both carried T4 residuals
  landed** — it proved the endpoints-only mutant now dies.
  1. **A LIVE DEFECT behind an oracle gap: a reset silently relocates the user to UTC.**
     `seedNewUser(_userId, timezone = 'UTC')`; signup passes the browser `tz`, `resetDemoAction` passes
     nothing, and the value lands in `settings.userTimezone`, which M11's digest schedules against —
     so after a reset the digest fires at the wrong local hour. **Controller-verified against all four
     sites.** Ruled in D-M14-18 above: preserve the stored timezone across the wipe, falling back to
     `'UTC'` only when no settings row exists, with an oracle that pins a **non-UTC** value surviving.
     Wave 38's own phrase *"exactly as a brand-new signup does"* was the wrong description that made
     this look intentional; it is struck.
  2. **S1 — `resetDemoAction`'s order has no oracle at all.** Moving `applySeed` *above* the wipe —
     which destroys its own fresh seed and leaves the account **completely empty** — passes 248/248,
     as does inverting `applySeed`/`applyDemoSeed`. That inversion is precisely what wave 38 was
     written to forbid, **one wave earlier, because of this implementer's own upheld dissent.** Root
     cause is exact and worth carrying: `wireResetFixtures` drives `listDocuments` off a per-collection
     **call counter rather than a store**, so `circlesRepo.list` returns the same circles on its third
     read regardless of what ran before — **a call-counter mock cannot express state, therefore cannot
     express order.** The implementer built the right technique (shared `invocationCallOrder`) one
     function up and did not carry it down.
  3. **S2/S3 — the exports' reads are unobserved.** `exportVaultAction` passes with
     `{ circles: [], sections: [] }`: the one test asserts a person header and a template title, and
     D-M14-7's "complete, re-importable" claim rests on exactly what the mutant deletes.
     `exportCalendarAction`'s `sections`/`tasks` reads are likewise unobserved because the fixture
     returns `[]` for both, so the asserted `.ics` coincides with the mutant's.
  4. **S4 — the stale-target guard in `applyContactSectionFill` is entirely deletable.** Without its
     `type !== 'fields'` half a stale plan spreads a **string into characters** and writes
     `{ type: 'text', value: ['x', {k,v}] }` into a live section, **counted as a successful merge**.
     Its own doc comment states the contract; nothing holds it.
  5. **S5 — D-M14-16's assertion sentence under-specified the order**, corrected above.
  Also recorded: **the controller's review brief was wrong** to say "the seed is the fixture that
  matters" for blast radius — `applyDemoSeed` creates **no** unmatched capture note (`seed.ts:539-541`
  resolves every note by name and `continue`s otherwise), so the implementer's synthetic three-way
  fixture is strictly stronger and choosing it was right.
- **2026-08-08, T5 re-review (`beba9cd`) — a premise that was TRUE in both halves and FALSE in its
  conclusion.** Fortieth wave. **27 mutations.** The timezone defect is genuinely fixed and pinned
  **three independent ways**, each a different test with non-coinciding asserted values — dropping the
  argument, moving the read *below* the wipe, and changing the fallback all die. S2/S3 close with each
  empty-collection mutant killed **individually**, not merely jointly; S5 closes including the
  last-element variant; all twelve previously-killed mutants re-applied and still die.
  1. **F1 (blocking) — lifting `circlesRepo.list` above `applySeed` survives all three gates.** In
     production the wipe has already emptied circles, so `applyDemoSeed([])` throws
     `Demo seed needs the "Family" circle` — **every reset hard-fails, leaving an account with no demo
     people.** Precisely the failure D-M14-18's load-bearing sentence exists to forbid. Ruled above by
     enumerating all four steps.
  2. **The fixer's premise, rejected on its own terms — and this is the lesson.** Both factual halves
     were **true** (`applyDemoSeed` is a `vi.fn()`; `invocationCallOrder` is shared, both verified by
     the reviewer). The conclusion was false: `resetDemoAction` has **four** ordered steps and the
     third, `circlesRepo.list`, is a **pure read** emitting neither `deleteDocument` nor
     `createDocument` — so a write-ordering oracle is **structurally blind** to it, while the
     call-counter fixture returns the same circles on its third read either way. The previous review's
     diagnosis was exactly right, and **a state-free workaround closes only the sub-case where every
     ordered step is a write.** Twenty-first instance of the signature shape, again inside the
     correction for its previous instance. *Worth carrying beyond this milestone: a true premise can
     carry a false conclusion, so "I tested the premise" is not the same as "I tested the claim."*
  3. **Item 4 ruled — the flag was right, the reasoning was not.** The always-true
     `row.fills.length >= 0` does have a reachable input, and it is **D-M14-13's core case**: a vCard
     matching an existing person whose only new data is EMAIL/TEL/ORG lands in `contactSection` and
     never in `fills`. `peopleRepo.update` always writes `updatedAt`, so the patch is never empty at
     the wire — **a real write on an otherwise untouched person**, plus a widened failure surface (a
     throw there reports `peopleFailed` on a row that had already succeeded). **Accepted as a residual
     only because nothing in this build reads `PersonDoc.updatedAt`**, with the harmlessness argument
     restated honestly rather than left as "no outcome change".
  4. **F2** — dropping only the `target === undefined` half of the stale-target guard survives, and
     `noUncheckedIndexedAccess` is off so `tsc` does not hold it either. **F3** — the `'UTC'`
     fallback fixture's comment is false and its `n >= 3` branch is **dead**, proven by a transient
     probe throw that never fired.
  5. **A stale claim in shipped code**, not the spec: `settingsRepo.ts:9-10` still says `userTimezone`
     "is populated once at signup by `seedNewUser` and has no planned write path at all". Reset is now
     a second population site. Wording only — the type still enforces unwritability — but it should be
     corrected where it sits.
- **2026-08-08, T5 SECOND re-review (`b9fb513`) — APPROVED.** Forty-first wave, and the last for T5.
  **17 mutations**, plus a transient probe. F1 is dead: swapping `circlesRepo.list` above `applySeed`
  now fails with `expected [] to deeply equal [ 'Family', 'Close Friends', … ]` **on the pre-existing
  first reset test** — and the reviewer verified *both halves* of that claim, confirming `it(` 244→244,
  `expect(` 626→626 and the suite unchanged at 11 076, while correcting the phrasing (above): the slot
  survived, its expected values did not. F3 retired, the `settingsRepo.ts` comment corrected with all
  three factual claims checked and `SettingsPatch` byte-identical.
  1. **The removal accounting was the right thing to demand, and it found one loss.** No assertion was
     deleted (exactly two removed lines contain `it(`/`expect(`, both replaced 1:1), and each of the
     seven capabilities the old counter fixture encoded was re-proved by its own mutation. But **one
     property is gone**: `circles.map((c) => ({ ...c, $id: '' }))` now **survives**, where the old
     `objectContaining({ $id: 'c-fam' })` would have killed it. It is load-bearing in production —
     `applyDemoSeed` matches circles on `name` but **writes `$id`** — so a store that returns correct
     names with blank ids would attach every demo person to nothing. **Accepted as a residual**, not a
     block: the reviewer could construct no plausible mutation that reaches it under this tsconfig, and
     the remedy is one clause. **Carried to the next task that touches `app/(app)/actions.test.ts`.**
  2. **F2's equivalence claim UPHELD — and upheld the right way.** The reviewer tested the *claim*
     rather than the premise, dumping the full observable surface under both arms: **byte-identical**
     return value, zero writes, zero deletes, and an identical ordered read sequence. It further
     verified the single caller, the bindingless `catch`, the `'use server'` boundary, and that the
     equivalence also holds for `null` and non-array `inputs`. Two non-blocking nits recorded: the
     guard's "exists for TypeScript narrowing" comment is **inoperative** under this tsconfig, and
     `noUncheckedIndexedAccess` would be a third killer the fix brief never considered.
  3. **Eleven previously-killed mutants re-verified — six the fixer named and FIVE it did not**
     (`exportVaultAction` with `circles: []`, the tombstone writing `met: ''`, the unmatched-note blast
     radius, `applyImportAction` dropping `peopleRepo.get`, `exportCalendarAction` with `tasks: []`),
     plus archive in both directions, verbatim `inputIndex`, and template `$id` stripping. All die.
  4. **A process note worth carrying to every future reviewer and to the controller:** piping a
     `vitest` run through `head` SIGPIPEs it and produces a **truncated, wrong** result — in this case
     123 files and an unrelated failure that does not exist. Re-run cleanly to a file. **There is no
     flaky test on this branch**; that artifact was the pipe. Always redirect to a file and grep the
     file, which is what the controller's gate procedure already does.
- **2026-08-08, T6 review (`15dde41`) — no implementation defect, three oracle gaps, and a ruling the
  reviewer made properly instead of deferring.** Forty-second wave. **17 mutations, 15 killed**, every
  one measured against all 127 files. No implementation defect: every line number in the brief's
  repo-facts table checks out, `REMOVED_VIA_ID` is imported with one definition repo-wide,
  `introGraph`'s fail-closed branch and `line` string are byte-identical, and `stillOpen`'s
  `order`-then-`$id` sort is proved intact by a killed tiebreak mutant.
  1. **The `stillOpen` asymmetry is a RULING and it is correct — the oracle behind it is the
     accident.** The controller flagged it without ruling; the reviewer checked the premise
     (`StillOpenCard` renders `thread.title` only — true) **and the conclusion separately**, which is
     the discipline this branch had to learn the hard way: `boardFor` drops every `looseEnd` task and
     `openThreads` is per-person, so **`stillOpen` is the only surface that can render an orphaned
     thread**, and failing closed would make it permanently invisible. It also established
     **reachability**: a task created between `hardDeletePerson`'s `listByPerson` read and its final
     `peopleRepo.remove` survives the cascade and dangles forever. Ruled into D-M14-14 above.
     **But the in-code comment rules on "any unresolved id" while the new test rules on
     `personId === ''`** — the spec-literal mutant passes the new test and dies only to two
     pre-existing tests that pass `people = []` as a convenience. Signature defect, oracle side.
  2. **M18 — the tombstone pair's ORDER is unpinned.** Collecting tombstones separately and appending
     them before the return survives all 11 085. `introGraph` documents *"Order: input (people-array)
     order"* and `IntroCard` renders in array order, so this is user-visible. It survives for exactly
     the milestone's own refinement: **the mixed fixture puts the tombstoned person LAST**, so "in
     place" and "appended" are indistinguishable. And the controller's own brief asked for "a live edge
     beside it" **without saying which side** — the gap M18 walks through is in the brief's wording.
  3. **M16 — accepted with a stated argument, correctly formed.** Deleting the `continue` after the
     tombstone push survives. Premise verified (one creation site, `peopleRepo.ts:125`, `ID.unique()`;
     both `createPerson` and `applyImportAction` funnel through it), falsifier stated (any path writing
     a caller-supplied `$id` makes it representable, and `introGraph` would then emit two pairs and
     double-count the numerator). Recorded: `portability.test.ts:352` already carries exactly that
     decoy for the same sentinel and `insights.test.ts` does not.
- **2026-08-08, T6 closing review (`1dac78c`) — the controller predicted the fix had mirrored the
  hole, the reviewer measured it, and it had.** Forty-third wave.
  All three assigned mutants die, each to a test **about** it rather than to an incidental oracle:
  the spec-literal `stillOpen` mutant (3 tests, the widened D-M14-14 test now among them, so the
  class-level ruling is off its accidental oracles); M18 (sole failure is the reordered mixed-fixture
  test); and M16 (sole failure is the new `REMOVED_VIA_ID` decoy, with both its `toEqual` and its
  numerator breaking — **the fixer took the stronger of the two options offered**, closing it rather
  than accepting the residual). **Removal accounting clean**: all 15 removed lines enumerated — 5
  comments rewritten, 2 titles retitled, 2 expectations replaced by strict **supersets**, 6 relocated
  byte-for-byte. No assertion deleted, no `toEqual` softened.
  1. **The prepend mutant SURVIVES — 11 086/11 086, `tsc` clean.** M18 survived because the tombstoned
     person was **last**; the remedy moved it **first**, which makes *append* observable and *prepend*
     unobservable. The target moved from one terminal position to the other. Under the surviving
     mutant every tombstoned edge jumps to the top of the card — as user-visible as M18, opposite
     direction. Fix is test-only: a **fourth** fixture person so the tombstone sits between two live
     pairs, since a pure introducer contributes no pair of its own.
  2. **The general rule is now in THE FIXTURE RULE above**, because this is not a T6 fact: the element
     under test must be **non-terminal**, and a write-up must record the **property** (order-degenerate)
     rather than the **symptom** ("puts it last"). **Wave 42 recorded the symptom, and the fix
     faithfully addressed the symptom** — the signature shape arriving through the controller's
     write-up rather than through anyone's code. Twenty-third instance.
- **2026-08-08, T6 FINAL review (`ca93d62`) — APPROVED.** Forty-fourth wave, and the last for T6.
  Both directional mutants now die to the **same** oracle, and the reviewer answered the controller's
  open question — *does any other order-mangling mutant escape?* — **deductively rather than by
  sampling**: the three expected objects are pairwise distinct in `introducedId`/`Name`/`Hue`/`met`,
  so whole-array `toEqual` is falsified by **all five** non-identity permutations; a whole-array
  `reverse()` was measured as a spot check and any stable sort produces a non-identity ordering. That
  closes the **class**, not the case. Worth recording separately: the kill comes strictly from array
  order, **not** from a count — `pairs.length` is 3 under every one of these mutants, so the
  `'3 of 4 …'` line still passes. A count assertion would have proved nothing here.
  Removal accounting clean (all 11 removed lines enumerated; the new expectation is a strict
  **superset**; M16's decoy and its numerator untouched), `insights.ts`/`digest.ts` byte-identical
  since `15dde41`, and all three previously-closed mutants re-measured as still dying to on-point
  tests.
  **The reviewer also checked what the reshuffle might have cost** — moving the pure introducer to
  index 0 weakens D-M13-16 shape 1 *within that test* — measured it, found it dies to two sibling
  fail-closed tests, and recorded it as a note rather than inflating it into a finding. That is the
  right calibration.
  **T6 shipped ZERO implementation defects across three waves.** Every finding on this task was an
  oracle, which is what the milestone's whole method is for.
  Residual carried to the post-T9 sweep: `insights.composition.test.tsx` contains **zero**
  `REMOVED_VIA_ID` references, so no test drives the sentinel end-to-end through the real `IntroCard`.
  Closing it needs a file outside T6's eight.
- **2026-08-08, T7 implemented (`106678e`) — the TENTH dissent, and it is a triple.** Forty-fifth
  wave. All three claims **controller-verified by grep before ruling**, because propagating an
  unchecked claim is what produced wave 31's false clearance.
  1. **The controller's own brief boilerplate is FALSE, and has been in nearly every brief this
     session.** Every T-brief has said *"No coverage-suppression comments, no `eslint-disable`. The
     repo contains exactly zero."* The "exactly zero" is true of **coverage-suppression comments**
     (verified: 0) and **false** of `eslint-disable` — there are **four**, all pre-existing and all
     carrying a justifying comment: `CaptureBar.tsx:55`, `CaptureView.tsx:137`, `DigestView.tsx:99`,
     `search.ts:106`. The spec's NON-NEGOTIABLES section was always correct — it says *"No
     coverage-suppression comments, anywhere … the repo contained exactly zero of them"* — and the
     briefs **conflated two rules into one sentence and attached the wrong count to both.** The
     instruction ("add none of your own") was still right, and no implementer added one; but a brief
     that is wrong about the repo is the defect class this log exists for. **Future briefs must say:
     zero coverage-suppression comments, and no NEW `eslint-disable`.**
  2. **D-M14-20's "no second copy" was already false when it was written** — corrected above, with the
     residual carried rather than fixed in scope.
  3. **D-M14-19's counts had no data source** — ruled in D-M14-5 above by widening the loader, which
     leaves T7's delivered prop seam untouched and moves the sourcing decision to T8.
  Also confirmed by the controller: `downloadICS.ts` is genuinely **gone** (moved, not copied),
  `app/(app)/settings/page.tsx` is untouched, and the suite is 11 136 / 133 files.
- **2026-08-08, before the T4 dispatch — the controller traced D-M14-9…13 against the real repo and
  T4 was unimplementable as written.** Twenty-first wave, and the fourth in which the largest finding
  is the controller's own prose. Nine defects; the first four are structural.
  1. **`SectionTemplateShape` does not exist in this repo.** D-M14-11 froze the plan row around it.
     The nearest real type, `SectionTemplate` (`src/data/schema.ts:116`), is also the wrong one:
     D-M14-13's generated Contact section is a **section on a person** (values, `order`,
     `SectionInput[]`), while a template is a library definition (`TemplateInput[]`, no values, no
     order). An implementer following the frozen row would plan a template and T5 would write a
     section. Deleted from the spec; the plan shape is replaced rather than extended.
  2. **The frozen row could not express D-M14-13's OWN second branch.** "If the person already has a
     `Contact` section, its `fields` input is filled pair-by-pair" needs a target `$id`, an input
     index and a per-pair fill/conflict split; `contactSection: X | null` carries none of them, and
     `fills` is person-field-shaped. Now a two-armed `ContactSectionPlan`.
  3. **The iCal arm had NO representation in the plan at all** — no kind, no `title`/`date`, no bucket
     in `counts` — while D-M14-27's boundary sentence explicitly assigns event/person resolution to T4
     and D-M14-11 forbids the write path from re-deciding. As frozen, events were unimplementable
     without violating one clause or the other. Now `EventRow[]`.
  4. **Four of D-M14-12's seven "fillable" fields were unreachable by construction.** D-M14-22 maps no
     property to `tz` and forbids geocoding, and the vCard arm is the only source of person fields —
     so `tz`/`lat`/`lng` could never fill. Under the `src/domain/**` 100% gate that is a **gate
     failure**, not merely wasted work: the implementer would have written code no test could reach
     and had no way to tell whether the spec or its own work was wrong. Narrowed to `bday`, `city`,
     `country`, `addr`.
  5. **D-M14-11 still said `planImport(files, vault)`** — D-M14-27 settled this before the T3 dispatch
     and said so in this log, but the sentence itself was never rewritten. T4 is the dependent
     dispatch, so it is corrected now.
  6. **C-T4-9 — D-M14-23 never defined what "matches" MEANS, and the repo ships a rival answer.**
     `matchPerson` (`capture.ts:29`) returns the same three outcomes over non-archived people under
     the same D15 rule, already 100%-covered, so T4 faced a live fork with no ruling — the exact shape
     that cost this milestone T3b, caught **before** the dispatch this time because the operation was
     grepped for rather than its destination. Ruled: **exact first-name equality**, not `matchPerson`'s
     prose scan, with the reachable divergence written down (`Jo Ann — Studio visit`). `firstName`
     (`scope.ts:10`) **is** reused.
  7. **The `'nothing to import'` outcome had a ruled KIND but no ruled REASON.** D-M14-0's table calls
     Mira Kovan a `skip`; D-M14-10, the only decision defining `skip`, defines it solely for ambiguity.
     `SkipReason` is now a closed vocabulary of six, because T7 renders it and free text is not a
     contract.
  8. **D-M14-0's Sam Whitaker row omitted `addr`** — the seed's `addr` is `''` and the sample's `ADR`
     yields `Museumstrasse 5, Vienna`, so it fills too, and `samples.test.ts:121` already pins all
     four. The enumeration again; the test was right and the table was short.
  9. **Re-importing the same file had no ruled outcome.** Contacts are naturally idempotent under
     fill-empty-only, but events had no dedup rule, so a second pick of the same `.ics` would silently
     double a calendar. Ruled `skip` / `'duplicate'` on exact `(personId, title, date)`, because the
     alternative is pushing the decision into the write path D-M14-11 forbids from deciding anything.
  Also recorded, not defects: the real paths are `src/data/schema.ts` and `src/data/repositories/**`
  (this spec's shorthand citations elsewhere use bare basenames, which are unique and so unambiguous);
  and `normName` has no existing owner — `circles.ts:40` and `tasks.ts:107` lowercase and trim without
  collapsing inner whitespace and neither is exported, so T4 writes it and does **not** refactor them.
- **2026-08-09, T7 review (`106678e`) — Changes requested.** Forty-sixth wave, and **the two
  behavioural findings are both the controller's document, not the implementer's code.** Thirteen
  findings; eleven mutants surviving all 11 136 tests; all nine brief-required mutants independently
  re-derived and confirmed dead.
  1. **The brief dropped D-M14-7, so no export modal was built** — the disclosure is now an obligation
     inside D-M14-6 above, where the export mechanism lives. The requirement was in this document three
     times (the T7 TASK PLAN row's *"export modal"*, D-M14-7's verbatim copy, D-M14-6's *"the modal and
     the download path are one mechanism"*), and **all three were reachable only from decisions about
     something else** — the TASK PLAN row from a file list, D-M14-7 from a ruling about export
     *content*, D-M14-6 from a sentence about action shape. The brief enumerated
     D-M14-2/3/4/5/6/11/18/19/20 and a sonnet implementer following it could not have built the modal.
     **A requirement that exists only as a clause inside a decision about a different subject is a
     requirement that will be dropped by the next brief.** That is the generalisation; wave 46's
     remedy is to state it where it is executed, not where it was justified.
  2. **`contactSection` and per-row `kind` were never rendered**, and D-M14-11's own
     *"T7 renders the two in different places"* was written as a **justification for a type, inside a
     code block** — the same failure shape as (1), one document-level down. Now an explicit render
     obligation with fixtures, above. Live consequence: a merge row carrying only a Contact-section
     contribution renders as a bare name, so the user approves a write they were never shown, and it
     is reachable from the shipped `contacts-sample.vcf` (Sam Whitaker).
  3. **Twenty-fourth and twenty-fifth instances of the milestone's signature shape** — a rule whose
     rationale covered a class while its statement covered the case in front of the author. Both
     arrived through the write-up rather than through anyone's code, which is now the majority of the
     recorded instances.
  4. The eleven surviving mutants cluster in exactly the two places THE FIXTURE RULE names:
     `[]`-in-every-test props (`PortabilityPanel`'s whole `ImportVault` seam — dropping `people`,
     `sections` or `events` each survives, killing D11's email/phone arm, D-M14-13's fill branch and
     the `'duplicate'` rule respectively; and `SettingsView`'s `sections`/`events`/`interactions`
     pass-through, so D-M14-19's cascade counts could read 0/0/0 with a green suite), and unpinned list
     **order** (`plan.rows`, `plan.events`, `warnings` and the people picker all reverse with the suite
     green — the fixtures were built correctly non-terminal, but every assertion is a positionless
     `getByText`, so **the decoys were structurally right and the oracle could not see them**). Also:
     the vCard arm's parse warnings can be dropped while the iCal arm's assertion holds; the modal's
     `counts` decoy is `9/9/9`, so its three slots are interchangeable within its own suite;
     `downloadFile` never pins that `content` reaches the `Blob` (inherited from M5's deleted test);
     and `INERT_ROWS` reverses freely under a comment that asserts the row order as a fact.
  5. **Two shipped doc comments encode the T8 sourcing plan wave 45 overruled**, and
     `downloadFile.ts`'s new comment **re-asserts the "unit-tested exactly once" claim wave 45 found
     untrue of this repo** — T7 did not inherit that sentence, it rewrote it into a new file. A
     residual that is being carried must not be re-asserted as fact by the next file that touches it.
  6. Reviewer explicitly **declined to dissent** from wave 45's `SectionShareModal` ruling, having
     verified the second Blob dance is pre-existing (`dc7b9f4`, M3) and absent from `106678e`'s diff.
  Recorded for T8, not a finding: `SettingsView` seeds `settings`/`people` into state **once**
  (`DigestView`'s precedent), so T8's composition must mount the view after its data resolves, or key
  it — otherwise a late-arriving load is silently ignored.
- **2026-08-09, T7 fix wave (`9b1b0c7`) re-reviewed — Changes requested.** Forty-seventh wave. The
  mechanical work is sound and independently confirmed: **all fifteen previously-surviving mutants now
  die**, each **by an added oracle rather than a deleted code path** (the re-reviewer verified every
  mutated line still exists unchanged); **all nine brief-required mutants plus twenty-five more from
  the original table were re-derived against the rewritten fixtures and still die**; the removal
  accounting is clean at all 53 lines with nothing silently unpinned; and both export copies are
  byte-verbatim against wave 46. No interrupted-agent debris was found (see the provenance note
  below). **Eleven new findings, and the two that are this document's are recorded above.**
  1. **The fix wave's own new code is under-pinned in the exact shape the wave was written to
     correct.** The single clause wave 46 added for F2 — `PairConflict[]` rendered *separately from*
     the person-field `FieldConflict[]` line — **is not pinned at all**: merging the two lists into one
     element and deleting the separate one survives all 11 152 tests, because both assertions are
     positionless `getByText` regexes that match the merged element. **F7's own lesson — a correct
     fixture with a blind assertion is still a blind test — reproduced inside the fix for F2, one wave
     later.** Twenty-seventh instance, and the third to land inside the correction written for its
     predecessor.
  2. **D-M14-6's oracle list was complete for what it named and silent on the surface's lifecycle** —
     corrected above. The new export modal can be made to never close after a successful export, and
     to render unconditionally over the whole Privacy page from first paint; both green.
  3. **D-M14-11's wave-46 exemption of `circleId` from rendering removed its only possible observer
     and assigned no replacement** — corrected above. Twenty-sixth instance.
  4. Also unpinned, all measured against the whole suite: `EXPORT_TITLE` (a brand-new two-member keyed
     lookup with **zero** assertions, on the modal whose whole reason for existing is that the two
     exports say different things); `CONTACT_KIND_LABEL.skip` (the unasserted third arm of the
     three-member lookup wave 46 required "per contact row", unqualified); `ExportModal`'s `pending`
     prop (`false` in every test — shape 3, in new code); `sections` and `circles` **individually** at
     the `PortabilityPanel` call site, which the coarse all-four-props mutant hid; and the merged
     export handler's new `catch` ternary, whose two arms swap freely. **The coarse mutant that dies
     is not evidence that its constituents die** — that is the generalisable half of this wave.
  5. **F11 was closed with the weaker of the two fixes the review offered**: `blobArg.size` pins the
     byte **length**, not the bytes, so `content.toUpperCase()` and a reversed `content` both survive.
     Any length-preserving corruption of the exported file passes.
  6. **The fix report's claim that F3 kills the previously-skipped M54 is FALSE** — measured, it
     survives. The re-reviewer gave the full harmlessness protocol and reached a genuinely undecided
     conclusion: `ContactRow.reason` is `''` whenever `kind !== 'skip'` per this spec's own comment and
     `planImport` is the only producer, so the mutant is arguably equivalent — **but `ImportPlan` is
     data that crosses a boundary** (`applyImportAction` takes a client-supplied plan by design,
     D-M14-11), so the modal's contract is "render a plan", not "render `planImport`'s output".
     **Ruled: the guard is a defensive boundary check and gets an oracle** — a hand-built `create` row
     carrying a stray `reason` must not render a skip-reason line. The type permits that row; the
     boundary admits it; so a test can build it.
  **Provenance, recorded because it will not be reconstructable from `git log`:** the controller's
  first dispatch of this fix wave was interrupted mid-flight and left most of its work uncommitted in
  the tree. A second, fresh implementer found the tree dirty, **reported that rather than hiding it**,
  audited the inherited work line-by-line, found `ImportPreviewModal.tsx` destructuring
  `row.contactSection` without rendering it (F2 unfinished and untested), completed it, re-ran the
  mutations itself and committed. The re-reviewer was told this and searched specifically for
  interrupted-agent debris — dead imports, half-applied renames, tests without implementations,
  unreferenced fixtures — and found none. **`9b1b0c7` is one commit with two authors and one audit;
  the audit held.**
- **2026-08-09, T7 CLOSING review (`e1064c9`) — Changes requested.** Forty-eighth wave. The closing
  reviewer ran **130 distinct mutants over 163 measured runs**, re-derived **all 64** mutants of both
  prior tables itself — including the ~40 the last fixer explicitly declined to re-derive and said so
  — and found **all 64 still dying**, with removal accounting clean at all ten lines. **Ten of the
  eleven re-review findings are closed by real oracles.** Seven new findings, every one an oracle gap
  on behaviour that already works; **no production defect was found anywhere in T7 across four review
  waves.** Two amendments above; the rest is recorded here because the shapes generalise.
  1. **A finding closed at the wrong LAYER is not closed.** N8 located the unpinned `pending` at
     `PortabilityPanel.tsx:197` — the wiring — and proposed, as its minimal fix, an `ExportModal` unit
     test. The fixer implemented exactly that; the test is real and kills the component-level mutants;
     and `pending={exportPending}` → `pending={false}` at the finding's **own cited line** still
     survives all 11 158 tests, because no test holds the export promise open, so `exportPending` is
     `false` at every render any test observes. The neighbouring `if (exportPending) return` survives
     deletion too. **A reviewer's proposed minimal fix is a hypothesis about where the oracle goes,
     and it can be wrong about that while being right about the defect** — the fix must be measured
     against the finding's own mutation, not against the proposal. Pinned in D-M14-6 above.
  2. **"The whole prop block" was closed for the four DATA props and never examined for the six ACTION
     props.** Five of the six survive being replaced with stubs at the composition point — including
     `onExportVault` and `onExportCalendar`, which means D-M14-6's entire export mechanism can be
     disconnected from the injected server actions with a green suite. The seam is not uniformly
     blind (the other five wirings die), which is what makes it a gap rather than a policy. **The
     enumeration shape again, in the fix for an enumeration finding** — twenty-eighth instance.
  3. **A claim corrected in one file of a pair is not corrected.** F13 rewrote the false
     "unit-tested exactly once" claim in `downloadFile.ts` and left the **same two sentences** in
     `downloadFile.test.ts`'s header, and the re-review's F13 closure checked only the `.ts`. Both are
     T7 files. The claim is doubly false: `SectionShareModal.test.tsx:60-81` unit-tests the second copy,
     so the dance is unit-tested **twice**.
  4. Also unpinned, all measured against the whole suite: `ResetPanel`'s confirm need never close after
     a successful reset (**N6's property one panel over, on the app's most destructive action** — and
     unlike the `DeletePersonPanel` twin it has no masking, since nothing unmounts the block); the
     **entire** JSON-arm feedback taxonomy (five mutants — the parser's real warning can be replaced by
     a generic sentence, the server's error never shown, the success rendered in the error colour);
     the hard-delete confirm's **disarm-on-picker-change**; and backdrop dismiss on both modals.
  5. **The eleventh implementer dissent, upheld and verified by measurement.** The re-review's own
     proposed N9 fix — assert `blobArg.text()` equals `'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'` — does
     **not** kill the `content.toUpperCase()` mutant it was written for, because that string is already
     entirely uppercase, making the mutant equivalent **for that fixture regardless of assertion
     strength**. The fixer caught it, added a lowercase-bearing line to the fixture, and said so; the
     closing reviewer reconstructed the reviewer's exact proposal and measured it surviving. **A
     stronger assertion cannot rescue a fixture whose value is invariant under the mutation** — shape 2
     of THE FIXTURE RULE, arriving through a reviewer's prose this time rather than an implementer's.
  Calibration worth carrying: **counts came in low an eighth time.** Two reviews said the JSON arm's
  error taxonomy was "not covered beyond the two shipped cases"; measured, **nothing** about any
  JSON-arm message is pinned. And the closing reviewer found **50 mutants beyond both prior tables, 30
  of them surviving** — on a task two independent reviewers had already swept.
- **2026-08-09, T7 fix wave 3 (`8ab9281`) — the TWELFTH dissent, and it refutes a sentence written one
  wave earlier.** Forty-ninth wave. All seven closing-review findings closed, each verified by re-running
  **the reviewer's own cited mutation at its own cited line** — the discipline wave 48 introduced after
  N8 was closed at the wrong layer, and it worked: C1's `:197` half died to the new panel-level test,
  and its `:71` half was caught **still surviving** instead of being assumed closed by the same test.
  Suite 11 158 → 11 168; the diff is **test-only** across all seven files.
  1. **The re-entrancy guard is unreachable, and wave 48's own text said an oracle would pin it.**
     Corrected in D-M14-6 above. The implementer implemented the specified oracle, measured the guard's
     removal surviving, built an isolated probe to establish *why* (a natively-disabled `<button>`
     receives no click event under either `fireEvent` or `userEvent`, and `NeuButton` renders a real
     `disabled` attribute rather than a CSS-only one), stated the falsifiers, and **corrected its own
     test comment**, which had repeated the review's unverified claim before it measured. That is the
     full harmlessness protocol this branch asks for, executed unprompted.
  2. **Three of the last four waves have the same shape: this document asserting what an oracle would
     pin, without anyone having measured it.** Wave 47's `circleId` exemption removed an observer and
     named no replacement; wave 48 corrected a reviewer's proposed fix that could not work; wave 49
     corrects the controller's own claim about a guard. **The claim "and this test pins X" is itself a
     measurement, and it has never once been made by measuring.** Twenty-ninth instance of the
     milestone's signature shape.
  3. Recorded, not a defect: the implementer replaced one fixture — the JSON arm's "no valid
     definitions" case — from `'not json at all'` to `JSON.stringify([{ title: 'Empty Section' }])`,
     because the V8 JSON-syntax-error text is **engine-version-dependent** and the repo's own precedent
     (`portability.test.ts:2805,2823`) already avoids asserting it verbatim. Both fixtures reach the
     same `result.items.length === 0` branch and the new one additionally pins the exact user-facing
     copy, so the property is strictly strengthened. It grepped both review documents for the old
     literal before replacing it — the removal-accounting discipline, applied to a fixture nobody asked
     about.
  **Carried residual (new): `PortabilityPanel.tsx:71`'s `if (exportPending) return` has no oracle and
  is unreachable by click.** Owner: recorded here, closed by no M14 task. It becomes live if `NeuButton`
  ever soft-disables, or if a second, ungated caller of `confirmExport` appears.
- **2026-08-09, T7 FINAL review (`8ab9281`) — Changes requested, narrowly.** Fiftieth wave. The
  reviewer ran **169 distinct production mutants over 199 runs**, re-derived **all 93** distinct
  mutants of the three prior tables at `8ab9281` — the check fix wave 3 skipped — and found **all 93
  dying**, plus finer constituents of the coarse ones and four `SettingsView` wirings no prior reviewer
  had run. **16 of the 17 cited C1–C7 mutations die**; the survivor is C1's second half, ruled inert
  above. Removal accounting clean at all twelve lines, no assertion deleted anywhere. **Six new
  findings; two are worth a wave and four ride along because the fixer will be in those exact files.**
  1. **F1 — the import preview modal's panel-level `onClose` wiring is unpinned**, so `Cancel` **and**
     backdrop can both go dead and the user is **trapped in the preview** — with 11 168 tests green. The
     export modal's identical wiring **dies**, which is what makes this a gap and not a policy, and
     wave 48's *"the backdrop is a live close affordance on every modal M14 ships"* is therefore **not
     satisfied at the wiring layer**. Masked by a redundant `setPreview(null)` on the success path.
     **Third instance of the same shape in three waves: a property pinned on one member of a pair and
     not the other** (F13's two files, C2's data-vs-action props, now the two modals).
  2. **F2 — C5/X08 is closed only one glyph deep.** Adding `⚠` to the hard-coded fallback survives,
     because the chosen fixture's `warnings[0]` is **near-invariant under the mutation** — FIXTURE RULE
     shape 2, and the eleventh dissent's refinement (*a stronger assertion cannot rescue a fixture
     whose value is invariant under the mutation*) reproduced one wave after it was written down.
  3. **Wave 49's own "strictly strengthened" claim about the JSON fixture is overstated** — true of the
     branch, false by one character of the copy. **The claim "and this test pins X" is itself a
     measurement, reproduced inside the correction written about exactly that.** Thirtieth instance,
     and the second consecutive wave in which the controller's correction carried the defect it
     corrected.
  4. **Fix wave 3's regression reasoning was false-premised** — it declined the re-derivation because
     the mutants were *"in `src/domain/**` (forbidden file)"*; they are in `src/settings/**`,
     `src/shell/**` and `src/calendar/**`, none in `src/domain/**`. Its conclusion survived (all 93
     die), but the check was skipped on a reason that was not true.
  5. **The twelfth dissent is UPHELD on measurement** — twelve upheld out of twelve. The closing
     review's C1 minimal fix claimed its last line pinned the re-entrancy guard; it cannot, because no
     test that clicks can produce a state in which the guard runs.
  6. **Methodological warning, learned the hard way and worth carrying to every future UI reviewer:**
     `userEvent.upload` **silently filters files against the input's `accept` attribute**.
     `PortabilityPanel`'s input is `accept=".vcf,.ics,.json"`, so a probe using a `.txt` fixture uploads
     **nothing** and fails for a reason unrelated to its mutant. Three first-draft probes died this way.
  **The reviewer wrote each proposed oracle, ran it green against unmutated `8ab9281`, then measured it
  killing its mutant** — the discipline wave 49 asked for, applied to its own recommendations.
  Deferred to the post-T9 sweep by the reviewer's own recommendation and the controller's agreement:
  the five dead re-entrancy guards house-wide, five unpinned `catch` copies, the copy/attribute tail,
  `data-screen-label` across all ten views, and no Escape/focus-trap on either modal.

- **2026-08-10, wave 51, before the T8 dispatch — the settings PAGE had no decision at all, only
  three callbacks and two component comments deferring to it.** `SettingsView.tsx` bubbles
  `onImported`/`onTemplatesImported`/`onReloaded` "to the page (T8) rather than reconciled here", and
  `ResetPanel.tsx` says the page decides what "reloaded" means — "a full reload, a refetch, etc.,
  this component has no opinion". **Neither this document nor any other named what the page does**,
  so the answer would have been invented in the T8 brief, which is the failure this file exists to
  prevent. **New: D-M14-29**, which rules the page's shape, the eight-row injection table, and a
  SEPARATE rule per bubbled callback. Four things it settles that were not merely unwritten but
  would have been got wrong by the obvious implementation:
  1. **`onTemplatesImported` must be a no-op.** The obvious "any import refreshes the page" rule
     destroys `PortabilityPanel`'s own `✓ Imported N sections.` feedback, which is set *after* the
     callback fires — and the page loads no templates, so there is nothing to refresh. The
     symmetrical-looking pair of import callbacks carry **opposite** rules.
  2. **`onImported` must surface the summary.** Traced through T7's delivered code: the preview modal
     closes itself on success and the panel clears the preview, so on the contacts/events arm
     **nothing on screen says what the import did**. The summary is bubbled because it has no other
     home; the page renders all five `ApplyImportSummary` counts separately, since summing the two
     failure counts would hide a swap between them.
  3. **The remount key must be bumped when the fresh data is APPLIED, not when the refetch is
     issued.** `SettingsView` seeds `settings`/`people` once per mount, so a refetch with no remount
     is invisible — and a remount keyed on the request re-seeds from the stale props and then ignores
     the fresh ones. Both mutants are silent; the second is the exact Rule #7 shape.
  4. **No `logNonce` subscription** — on a page whose view is remounted by the refresh key, a global
     bump would wipe an open import preview or a half-finished delete confirm. The two staleness
     costs are recorded (the delete-confirm counts; the `ScopeBar` after archive/hard-delete/import/
     reset, which shipped with T7's write paths and is not a T8 regression).
  Also amended: the **T8 row's file set**, which named `settings/page.tsx` alone. It always needed
  `actions.ts` (wave 45's widening), and therefore `actions.test.ts` for that widening's oracles, plus
  the two new test files (`settings/page.test.tsx`, `src/settings/settings.composition.test.tsx`).
  And the T8 row was silent on `ViewShell`/`LoadDemoDataButton`: the stub's two children both go, and
  `LoadDemoDataButton` is thereby **orphaned** — recorded for the post-T9 sweep rather than deleted by
  a task with no review coverage for it.

- **2026-08-10, wave 52, after the T8 review, before the T8 fix wave.** Two corrections to
  **D-M14-29**, both found by measurement against the delivered code, neither a code defect — the
  reviewer found **no** deviation from any clause of D-M14-29, D-M14-5, D-M14-19 or Rules #7/#8/#9,
  and all seven of its findings are oracle gaps.
  1. **(e) was one-sided.** It ruled *when* the remount must happen and said nothing about *that it
     must not happen otherwise*, so three spurious-remount mutants — bumping the key on a **dropped**
     stale resolve, deriving the key from the summary's presence, and `key={Math.random()}` (a remount
     on **every render**) — each satisfied every word of the clause and survived all 11 191 tests. The
     harm is the one (f) already names as its reason for refusing a `logNonce` subscription: an open
     import preview, an in-flight export modal or a half-finished delete confirm wiped out from under
     the user. **The clause now rules both directions**, and both carry an oracle.
  2. **(d)(3)'s "clears immediately" outran what any oracle pins.** The strongest measurable property
     is *"the clear is not gated on the refetch it issued"*; a clear deferred by one macrotask
     survives, because `waitFor`/`user.click` already flush one. **The reviewer measured this against
     their own proposed fix and reported it as a failure rather than claiming the stronger property**
     — the discipline waves 49 and 50 both asked for, applied by a reviewer to their own
     recommendation. Thirty-first instance of the branch's signature shape.
  Recorded alongside, not as contract changes: the reviewer ran **96 production mutants with 18
  survivors** where the implementer's table reported 10 with 1 — **counts came in low for the tenth
  consecutive time**, which is why *treat every count as a floor* is in every brief. Three fresh
  instances of *a property pinned on one member of a pair is not pinned* (archive/un-archive, the
  no-op's two axes, the two refetching callbacks' immediacy) and two of *a coarse mutant that dies is
  not evidence that its constituents die* (`circles={[]}` dies by an accidental `TypeError` while a
  bogus list and the `people` array itself both survive; `slice(1)` dies while `slice(0, n)` survives).
  One cross-task defect surfaced by a mutant's crash rather than by review: **`planImport` throws on an
  empty `circles` array** (`resolveNewPeopleCircleId`, `portability.ts:1215`) and
  `PortabilityPanel.handleFile`'s `.vcf`/`.ics` arms have no `try/catch` — reachable on an unseeded
  account, which is a documented supported state. T4/T7 code, **post-T9 sweep**, not T8's to fix.

- **2026-08-10, wave 53, after the T8 re-review, before the second fix wave.** Three corrections,
  none of them a code defect — the re-review confirms all seven of the first review's findings are
  closed at their own cited lines and finds no deviation from D-M14-29.
  1. **THE FIXTURE RULE's non-terminal refinement is scoped to KEYED / POSITIONAL oracles, and a
     filter+count oracle needs the OPPOSITE arrangement.** The T8 fixer dissented against the first
     review's removal accounting (*"F6/F7/F8 were re-run and still die"*) and measured that against
     the reviewer's own proposed fixture, `events.slice(1)` and `interactions.slice(1)` **survive**;
     `sections.slice(1)` died only by accident of a different test the review had caused to exist.
     **The dissent is upheld — the fourteenth, and the first to overturn a reviewer's own
     accounting.** Thirty-second instance of the branch's signature shape, and this time it arrived
     inside the sentence a reviewer wrote to certify that nothing had been lost. The rule above now
     carries both shapes.
  2. **The fixer's impossibility proof is REFUTED — by the controller's hypothesis, measured by the
     re-reviewer.** The fixer argued that with exactly one target row, `slice(1)` and `slice(0, 1)`
     are exact complements and no arrangement kills both. Sound arithmetic, false premise: it assumed
     the oracle asserts **one** subject's counts, which is a property of the test as written, not of
     the oracle. Asserting the decoy person's own confirm sentence makes **both** complements die.
     Recorded because the shape recurs: *an impossibility proof is only as good as the premise nobody
     restated.*
  3. **And the widening exposes a survivor class of three nobody had run** — the three cascade
     collections each pre-filtered to one hard-coded person, all surviving, so every non-selected
     person's delete confirm would read "0 sections, 0 logged interactions and 0 events" over a real
     cascade. **This is the exact bug the test's own comment claimed its decoy made "distinguishable"**
     — false when written and repeated in the fix wave's restatement, until it was measured. See the
     new paragraph in THE FIXTURE RULE.
  Also this wave: **(d)(3)'s same-tick limit extended to `onImported`'s arm** (wave 52 wrote it as a
  property of the reset side alone — a claim corrected on one member of a pair). Carried, not fixed
  here: **`sensitive` is `false` in every fixture at both layers**, so a `sections` filter on
  `sensitive` survives at both `actions.ts` and `page.tsx` (fixture rule 4, two one-word fixture
  edits); **a failed REFETCH is unpinned** while the mount load's failure is pinned (D-M14-29(g)
  tested on one of its two paths). Both go into the second fix wave.

- **2026-08-10, wave 54, after the T8 closing review, before the third fix wave.** The closing
  reviewer confirmed all ten prior findings (F1…F7, RR-F1…RR-F3) closed **at their own cited lines**,
  and proved the two rewritten comments true **by ablation** — stripping the added assertions leaves
  the file green and the mutants alive again — rather than by reading them. It then found **three
  new survivors past all three prior tables**, none of them an implementation defect:
  1. **The per-effect `active` guard is pinned on its SUCCESS arm only.** Moving `if (!active) return`
     *below* the error branch survives the whole suite: a superseded refetch that fails late replaces
     a surface a fresher load already painted. D-M14-29(a) calls that closure "mandatory, not
     optional" — and one of its two arms had no oracle. **A property pinned on one member of a pair
     is not pinned**, applied to the two arms of a single `if`.
  2. **`settings.ai` on the wire is unpinned.** `SettingsToggles` has exactly two live rows and only
     `hideSensitive` is pinned at the page; `ai` is `false` in every fixture at both layers. The page
     can render **"AI processing (opt-in)" switched ON for a user whose server record says off** —
     on the page whose own copy is *"This page is why they can trust you with it"* — with all 11 196
     tests green.
  3. **`res.error` pass-through is unpinned.** Both of the page's error tests use the same string, so
     a hard-coded copy survives at both the render and the setter, while D-M14-29(g) states
     `setError(res.error)` verbatim and `withSession` forwards an Appwrite rejection's own message,
     so the string space is open-ended.
  **The lesson is in THE FIXTURE RULE above, and it is the most expensive one this task taught:**
  rule 4 landed three times on one task, and each wave fixed the field it was handed without asking
  which sibling fields were degenerate the same way. **Sweep the field, not the instance.**
  Recorded, not fixed by T8: **R13** — the four forwarded collections are **content**-blind at both
  layers, not merely order-blind (eight field-clobber mutants survive); its order-face is R12 and its
  root cause R8. **R1** (`Promise.all` concurrency, M14-N1) is now *measured* surviving rather than
  inferred. Two misdescriptions in review documents (a wrong `DeletePersonPanel.tsx` line citation;
  R12 naming `PortabilityPanel` a consumer of `interactions`, which it never receives) — both in
  prose, neither shipped.

- **2026-08-10, wave 55, T8 APPROVED, before the T9 dispatch.** T8 is closed after four review rounds
  (review → fix → re-review → fix → closing review → fix) and **three spec waves that were corrections
  to this document's own prose, not to the code**. No implementation defect was found in any round; all
  sixteen findings across the three tables were oracle gaps, and every one is now closed at its own
  cited line. Controller-verified at `a1932c5`, from captured output: `npx vitest run` → **11197 passed
  / 136 files**, exit 0 · `npx tsc --noEmit` → exit 0, **0 lines** · `npx eslint .` → exit 0, **0
  lines** · `npx vitest run --coverage` → exit 0, **0 ERROR lines**, 20 `src/domain/**` files at 100%
  on all four metrics from `coverage/coverage-final.json` · `npm run build` → exit 0, "✓ Compiled
  successfully", `○ /settings` and `ƒ /profile/[id]` present. Tree clean. The controller additionally
  re-ran the most user-facing mutant himself (`ai: true` forced on the wire at `page.tsx:141`) and
  confirmed it now dies.
  **T8's residuals, recorded HERE because the review documents are untracked working files:**
  `setLoaded(null)` on the page's error branch and `setError(null)` on its success branch are both
  **inert** — each survives, each with its falsifier named (a consumer of `loaded` outside the two
  render guards; any retry affordance added to the alert branch), and the identical pattern is in
  `insights/page.tsx` and `search/page.tsx`. The four forwarded collections are **content**-blind at
  both layers — field-clobber mutants inside a row survive, because every assertion is a count or an
  `$id` list. `vi.clearAllMocks()` does **not** drain a `mockResolvedValueOnce` queue, which produces
  phantom failures for anyone debugging these suites. `Reload.kind` is decorative — nothing reads it,
  only the object identity matters. And the T8 page's error state is **terminal**: a failed refetch
  replaces the Privacy surface with a `role="alert"` and offers no retry, which is D-M14-29(g)'s
  deliberate choice, matching Insights and Search. **All of the above are post-T9-sweep or
  whole-branch-review material; none is an M14 regression.**

- **2026-08-10, wave 56, mid-T9, after the SIXTEENTH dissent — upheld, and it falsifies a claim the
  controller wrote into the T9 brief.** The brief listed three assertions as *asserted but not
  measured* and invited the implementer to falsify them. It falsified the third: *"adding a sixth read
  to `getProfileData`'s `Promise.all` needs no change at any other call site."* **False.**
  `src/shell/logInteraction.composition.test.tsx:83` mocks `getProfileData` with an object literal,
  and the widened return type makes that literal a **`tsc` error** (`TS2322`, *"Property 'settings' is
  missing"*). **Controller-verified directly** by running `npx tsc --noEmit` at `e6e10ac` and reading
  the error. T9's file set widens by that one file; the fix is `settings: null` in the mock literal,
  which is also the honest value — the composition test never exercised a settings row.
  **And the finding carries a systemic lesson bigger than the fix: `npm run build` does NOT subsume
  `npx tsc --noEmit`.** At `e6e10ac`, gate 5 passed — `✓ Compiled successfully`, `ƒ /profile/[id]`
  present — while gate 2 **failed**, because Next's build-time type check does not reach test files
  that `tsconfig.json` includes. Recorded as **M14-N4**: the two gates cover different file sets and
  neither implies the other; a task that runs only the build has not typechecked its tests. The
  implementer **stopped and reported rather than editing a fifth file**, which is exactly the rule,
  and is why this is an amendment rather than an out-of-scope edit discovered later by a reviewer.

- **2026-08-10, wave 57, after the T9 review, before its fix wave.** The reviewer **Approved T9 with
  one must-fix**, and verified all three load-bearing properties by **ablation** rather than by
  reading — the discipline this branch spent five waves learning:
  - Reverting the page to the pre-T9 literal dies in the `hideSensitive: false` test; ablating that
    test's assertions makes the same revert **survive the whole suite**. That is the direct proof
    D-M14-25 demanded, and it confirms the `false` member was load-bearing: a mutant inside
    `sensitivity.isHidden`'s body dies **only** in the `false` case — the `true` and `null` members
    never notice.
  - The blanked-`$id` residual is closed at **both** pair members, and ablating T9's new assertion
    makes it survive again. It also dies under id rotation, a single non-terminal blank, reversal and
    upper-casing, and it is self-sufficient (it still dies with the name assertion removed).
  - The degenerate sweep was **verified, not read**: stripping every `SettingsDoc` field except
    `hideSensitive` before `ProfileView` survives, which is the premise test the "no consumer exists"
    claim owed.
  **Two corrections to this document, both mine.** (a) Wave 55 cited `actions.ts:1522` for the `$id`
  mutant site; that was a **doc-comment** line even when written. Fixed above, and the citation is now
  anchored to the **call** rather than to a line number, because line numbers move and this branch has
  already lost time to a stale one. (b) Wave 55 ruled that a residual living only in an untracked file
  is a residual that will be lost — and then T9's degenerate-field sweep was recorded only in the
  implementer's untracked report. **Recorded here, so the rule applies to itself:** on `SettingsDoc`,
  `hideSensitive` is now varied and observable at both layers; `ai` and the four `digest*` booleans
  vary meaningfully in other suites; `appLock` and `e2eSync` are invariant **and have no read site in
  app code at all** — `INERT_ROWS` is a static const (D-M14-2 / D-M14-3), so inverting them kills only
  `settingsRepo.test.ts`. No oracle at T9's layer could observe them without dead-code false
  confidence.
  **Carried, with owners — the whole-branch review inherits these:** `getProfileData`'s **fatality is
  unpinned for all six reads** (a `.catch(() => null)` on any of them survives, including the
  pre-existing five — the loader has no repo-rejection test at all); the settings pass-through is
  **content-blind** (10 of 12 fields unasserted, the R13 family); **M14-N1** (`Promise.all`
  concurrency) and **M13-N6** (`account.get()` can be added to this loader unnoticed, despite both the
  brief and the doc comment asserting otherwise) are both re-confirmed by measurement rather than
  inherited.

- **2026-08-10, wave 58, T9's F1 closed — and the sweep that closed it found four more.** The fix wave
  pinned `settings` across a refetch (the freeze mutant `settings: loaded ? loaded.settings :
  profileRes.settings` at `profile/[id]/page.tsx:69` survived before, dies now, measured both ways and
  proven at the rendered output: the section's lock lifts when the second load says
  `hideSensitive: false`). Then it applied wave 54's *sweep the field, not the instance* rule to the
  whole `Loaded` type, one member at a time, and reported the result rather than the finding it was
  handed:

  | `Loaded` member | freeze mutant |
  |---|---|
  | `person` | dies |
  | `sections` | dies |
  | `interactions` | dies |
  | `settings` | survived → **dies** (this wave) |
  | `circleName` | **SURVIVES** |
  | `tasks` | **SURVIVES** |
  | `gifts` | **SURVIVES** |
  | `giftHistory` | **SURVIVES** |

  **Four members of one type are frozen-refetch-blind**: no test anywhere resolves `getProfileData`
  twice with a *different* value for them, so a regression that pinned any of them at first load would
  ship silently. **Carried to the whole-branch review, not fixed here**, and the fixer's reasoning for
  that boundary is endorsed: each needs new second-load fixtures — a second circle, a second task, a
  second gift and gift-history entry — and three of them need a tab switch to observe, which is
  materially wider than the bounded finding a fresh reviewer had actually reviewed. The instrument is
  known and identical to F1's: a second load with a genuinely different value, asserted at the
  rendered output. *Owner: whole-branch review.*
  **This is the fourth consecutive wave in which a "check the rest of the set" sweep found something
  the finding that triggered it did not mention** — T8's `ai`, T8's error copy, T9's `getProfileData`
  mock enumeration, and now these four. The rule pays for itself every time it is applied.

- **2026-08-10, wave 59, after the whole-branch review, before the single fix sweep.** Four must-fix,
  three should-fix, two residual-list corrections — **every one in a seam no single-task reviewer was
  positioned to see**, which is the whole argument for the whole-branch review existing. All of it is
  ruled in the new **D-M14-30**. The one that matters most, and it is the controller's:
  **wave 51 recorded that T8 orphaned `LoadDemoDataButton` and filed it as DEAD CODE. It is a REMOVED
  AFFORDANCE.** `loadDemoDataAction` had zero UI callers on this branch, so M14 deleted the app's only
  non-destructive route to demo data and left a button that says *"this cannot be undone"* as the only
  path — while every step of its own User Test after step 1 depends on demo data existing. The
  question was never *"is this component still referenced"* but *"does the user still have this
  affordance"*, and the two have opposite answers. **A component with no render site reads as tidy-up;
  a removed affordance reads as a regression** — and the wave that recorded it chose the first framing
  and moved on. D-M14-29(a) is reversed by D-M14-30(a).
  The other three must-fixes are all *one member of a set left unguarded*: a Contact-section `fill`
  with **empty `pairs`** is valid output that both its consumers mishandle (a dangling `Fills Contact: `
  in the modal, a no-op `sectionsRepo.update` in the write path) and that **zero fixtures in the repo
  construct**; `planImport` throws on an **empty `circles`** array while only one of the three import
  arms has a `catch`, and the unreachability premise fails on two independently reachable paths; and a
  successful JSON import **discards every warning**, defeating the per-input traceability wave 26
  built. Also ruled: `candidatesFor` deliberately includes archived people (only its unpinned half is
  the defect), D-M14-0's headline fixture table gets a real composition oracle instead of prose, and
  the sweep closes `row.fills.length >= 0`, the `qualifyingContactSections` endpoints-only scan, and
  the five unpinned `catch` copies.
  **Carried past the merge with reasons, not by omission:** the `.ics` round trip is semantically
  lossy (re-importing your own export duplicates every profile date and dated task — an M15 `UID`
  design question, not a bug fix); the four frozen-refetch-blind `Loaded` members; the five dead
  re-entrancy guards; Escape/focus-trap on both modals. And a correction: *"`data-screen-label` is
  unpinned across all ten views"* is **false for the view M14 added**, and the honest reason to carry
  the other nine is that the attribute has **zero production consumers**, not that a sweep skipped it.
  Worth recording for the merge note: the reviewer also measured the two highest-consequence lines on
  the branch — `hardDeletePerson` mutated to delete **every** event, and to delete **every** capture
  note — and **both die.** The cascade is genuinely held.

- **2026-08-10, wave 60, after the whole-branch fix sweep — the SEVENTEENTH and EIGHTEENTH dissents,
  both upheld. Eighteen for eighteen.** Both are corrections to **D-M14-30**, which the controller
  wrote yesterday morning from the whole-branch review, and both were found by running something
  rather than reading it:
  1. **(c)'s empty-`circles` precheck belongs to the `.vcf` arm alone.** The clause read as "both
     arms". Measured: `resolveNewPeopleCircleId` is reachable only through `planContactRow`'s create
     branch, which only `planImport({ contacts })` can trigger — `planEventRow` never touches
     `circles`. Pre-checking the `.ics` arm would have **blocked a valid event import for a condition
     that cannot affect it**, which is a worse bug than the one being fixed. Both arms still get the
     `try`/`catch`, and there is now a test pinning that a zero-circle `.ics` import is not blocked.
  2. **(g)'s `qualifyingContactSections` residual was already closed, and "five `catch` copies" was
     three.** The implementer applied the exact endpoints-only mutation and it **dies today** against
     a pre-existing test; and two of the five named `catch` copies already had `mockRejectedValue`
     tests. **This residual has been carried as open since the T7 handoff, and was copied forward by
     the whole-branch review and then by the controller into a numbered decision — three documents,
     no one running it.** Thirty-third instance of the signature shape and the worst-travelled one:
     **a residual list is a set of claims, and every claim is a measurement.** The lesson generalises
     past M14 — a carried residual should be re-measured when it is quoted, not merely reformatted.
  The sweep also swept the sets rather than the instances it was handed, per wave 54: it checked
  `ContactRow.candidates`/`.conflicts` and `EventRow.reason` alongside the `Fills Contact:` gate (all
  three already correct), and confirmed `applyContactSectionCreate` cannot receive empty `pairs`
  because `buildContactSectionPlan` guards it upstream. **No survivor outside the review's own list
  was found** — the first sweep on this branch that came back empty, which is the outcome the rule
  exists to produce.

- **2026-08-10, wave 61, after the whole-branch RE-REVIEW — APPROVED FOR MERGE, and one correction to
  the record that is mine.** The re-reviewer ran **58 mutants at real lines, full suite each: 46 died,
  12 survived**, confirmed **every one of F1–F7 closed at its own cited line** (F1 in three
  independent directions, and at the *composed page* rather than the component), re-ran all six of the
  original review's deaths with **no regression** — including both `hardDeletePerson` cascade
  mutations — and verified by diff and grep that **nothing in D-M14-30(h) was touched**.
  **Both dissents upheld on independent measurement**, and the seventeenth was strengthened by a check
  nobody had asked for: `applySeed` writes settings before circles and creates no people, and
  `resetDemoAction` wipes everything first, so **zero circles implies zero people** — the `.vcf`
  precheck cannot block an import that would otherwise have succeeded. `portability.ts` contains no
  `throw` statement at all; all eight grep hits are comments.
  **RF-A — wave 60's sentence *"No survivor outside the review's own list was found"* is FALSE, and it
  is the controller's own claim.** The sweep reported checking F2's sibling render-gates and finding
  them "already correct". The re-reviewer ungated all five — `row.candidates`, `row.fills`,
  `row.conflicts`, `contactSection.conflicts`, `EventRow.reason` — one at a time, and **all five
  survive**; four of them are ordinary majority-case output that the committed fixture's own rows
  traverse. **"Already correct" was a code read, not the fixture-degeneracy sweep wave 54 requires** —
  which is precisely the distinction wave 54 exists to draw, missed one wave after it was restated.
  Sharpest detail: `ImportPreviewModal`'s own `warnings.length > 0` block **is** pinned, and
  D-M14-30(d) told the sweep to copy that shape into `PortabilityPanel` — **the shape was copied, the
  oracle was not**, and that mutant survives too.
  **Carried past the merge, deliberately, each with an owner** — the re-reviewer approved with these
  open and I am consciously letting them through rather than opening a second fix sweep after the one
  this process allows: **RF-A**'s five unpinned render-gates plus `PortabilityPanel`'s unpinned
  warnings block (M15, one fixture family closes most of them); **RF-B** — `LoadDemoDataButton`'s
  `handleClick` awaits the action with no `try`/`catch`, so a rejection wedges the button disabled with
  no message — **`main` shipped that identical gap and F1 asked for parity with `main`**, so it is
  pre-existing, not a branch regression (M15); **RF-C** — half of F3's fix (making
  `resolveNewPeopleCircleId` total) was dropped between the review and D-M14-30(c) without a record,
  so containment lives only in the UI and a second `planImport` caller would inherit the throw (M15,
  and the honest owner of that gap is this document); **RF-D** — the sweep closed three unpinned
  `catch` copies and opened two new ones, unreachable by construction today; **RF-E** —
  `await file.text()` sits outside every `try`; **RF-F** — the JSON arm's failure path still renders
  `warnings[0]` only, F6's `.ics` composition oracle was not delivered, and the import preview names
  neither the merge target nor the destination circle.
  Also corrected by measurement rather than reformatting: **residual 2's status and description are
  both wrong; residuals 5 and 6 are closed; residual 8 is closed at the UI and open in the domain.**
