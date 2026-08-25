# Milestone 12 — Insights (relationship health) — Design

**Date:** 2026-08-01 · **Branch:** `build/social-calendar-m12` (cut from `main` @ `dc249c1`).
**Authoritative for every M12 contract decision (D-M12-1 … D-M12-13). Read it before dispatching any task.**

Roadmap: `docs/superpowers/plans/2026-07-23-social-calendar-v1.md` §"Milestone 12" + the "Milestone
Rules" block. Spec source: `WORKFLOWS.md` §13 (Insights View), §16 (cadence loop / sensitivity
model), §3.3 (scope effects), §19 (demo dataset). M11 design (the shared-action contracts M12
reuses): `docs/superpowers/specs/2026-07-31-m11-digest-design.md` (D-M11-1/5/6/7/9/13/14). Prototype:
`neumorphism-design-spec-pages/project/Social Calendar.dc.html` (Insights view = template L993-1080,
logic L1904-1942; shared `markContacted`/`snoozeP` = L1876-1882).

> **Every interface claim in this spec was verified against source while writing it**, per the
> project rule that "the existing code already does X" is a claim to verify, not a fact. Line
> anchors are given so a reviewer can re-verify.

---

## Goal

An Insights dashboard computed **entirely from logs + people + circles** (§13): a stat row, a
cadence actual-vs-goal list carrying the SAME ✓ Contacted / Snooze actions as the digest and kept in
sync with it, a circle-balance bar chart over 90 days with a narrative takeaway, and the
introductions graph. Replaces the current `ViewShell title="Insights"` stub
(`app/(app)/insights/page.tsx`) with a real load-once page.

---

## What M12 builds on (existing interfaces — import, do NOT re-create)

Each was read against source (path:line) before this spec leaned on it.

- **`src/domain/cadence.ts`** — the ONE owner of every cadence computation. Already exported and
  used by M11's digest: `intervalToDays(cadence)` (L13), `isOverdue(lastContactAt, cadence, now)`
  (L17), `formatCadenceInterval(cadence)` (L25, `'2 weeks'` / `'1 month'`), `daysSinceContact(lastContactAt, now)`
  (L40, whole-local-day diff, tz-portable), `actualCadence(dates)` (L61, `'~ every N weeks'` / `'not
  enough data'` for <2 points), `status(overdue)` (L77). **`status` returns only `'On track' |
  'Drifting'` and its own comment (L74-78) DEFERS the three-tier 'Slipping' status to M12** — M12
  builds the three-tier status in `insights.ts`, it does NOT widen `status`. Extract, never
  re-derive beside it (D-M11-11).
- **`src/domain/digest.ts`** — `isSnoozed(person, now)` (L62, active while
  `isoLocalDate(now) < person.snoozedUntil`), `snoozeTarget(now)` (L117), `snoozeLabel(snoozedUntil)`
  (L122). Insights' cadence rows share the digest's snoozed state; reuse `isSnoozed`, don't invent a
  parallel predicate. `fallingBehind` (L71) is the digest's OVERDUE-only list; Insights' cadence
  list is a superset (all people), so it does NOT call `fallingBehind` — but its status/ordering
  logic must not contradict it (see D-M12-6).
- **`src/domain/scope.ts`** — `firstName(name)` (L10), `EVERYONE` (L8), `scopeIds` (L19). Insights is
  scope-independent (D-M12-1), so `scopeIds` is NOT used; `firstName` is (row + intro labels).
- **`src/data/repositories/interactionsRepo.ts`** — `listAll(databases)` (L60, EVERY interaction
  newest-first, paged to exhaustion) is the insights log source; `listByPerson` (L55) is not needed
  (the loader reads all logs once, D-M12-2).
- **`peopleRepo.list`** (L104, paged to exhaustion since M8's `20fed7f`) / **`circlesRepo.list`**
  (L39, `orderAsc('order')`, paged). Both confirmed exhaustive.
- **`src/state/refreshStore.ts`** — `bumpLog` / `logNonce` (M4's cross-surface refresh signal). The
  established consumer pattern: a page subscribes (`const logNonce = useRefreshStore(s => s.logNonce)`)
  and lists it in its loader effect's dep array (`}, [logNonce])`); `bumpLog()` after a successful
  `saveLog` re-runs it. Precedents: `ScopeBar.tsx:24,50`, `profile/[id]/page.tsx:38,74`,
  `timeline/page.tsx:33,54`.
- **`app/(app)/actions.ts`** — `withSession` (L50, Rule #8), `saveLog(personId,type,note)` (L320,
  the markContacted path — creates the interaction + bumps `lastContactAt`, does NOT clear
  `snoozedUntil`), `snoozePerson(personId)` (L987, stamps `snoozeTarget(new Date())`, returns
  `{ person }`, no `bumpLog`), and `getMapData`/`getTasksData`/`getDigestData` as the
  multi-collection load-once loader precedent (L694/L455/L926, each one `Promise.all` in
  `withSession`, `settings: null` passed through, no `account.get()` for the read-only ones).

**New surfaces M12 builds:** `src/domain/insights.ts` (7 pure derivations, 100%-gated),
`getInsightsData` (loader), `app/(app)/insights/page.tsx` (replaces the stub), and the Insights UI
(`src/insights/` — StatRow, BalanceCard, IntroCard, CadenceCard, InsightsView) + the Rule #7
composition test. UI components live in a new `src/insights/` dir, one component per file + a
co-located `*.test.tsx`, mirroring `src/digest/`.

---

## KEY CONTRACT DECISIONS

### D-M12-1 — Insights is SCOPE-INDEPENDENT (whole-vault), exactly like the digest (D-M11-3)

The ScopeBar's selection does NOT filter Insights.

- **§3.3's scope-effects list names Events/calendar, Tasks, Map, Capture inbox, Timeline, Nav rail —
  and NOT Insights (nor Digest).** Ruling an unspecified point in favour of the spec's explicit list
  is not a Rule #4 contradiction.
- **Two of the four surfaces are inherently whole-vault.** "Balance **across circles**" degenerates
  under a single-circle scope, and the introductions graph is a whole-graph statement ("N of M
  people"). A scope filter would make them lie.
- **The prototype computes Insights over the whole vault** — `intros` maps `D.people` (all people,
  L1905), and `drift`/`balance` are whole-vault (L1915-1942). No `scopeSel` read anywhere in the
  Insights logic.
- **The digest precedent (D-M11-3)** made exactly this call for the same "computed dashboard"
  reason.

So `insights/page.tsx` has **no `useScopeStore` subscription and no `scope` prop** — it mirrors
`digest/page.tsx` in that respect (and departs from it on `logNonce`, D-M12-8).

Archived people are excluded from every Insights derivation (`!p.archived`), matching `fallingBehind`
(digest.ts:73) / `scopeIds` / the whole cadence-loop population. No demo person is archived and no
archive write path exists until M14, so this is a defensive filter today (see D-M12-13, F-NEW-1).

### D-M12-2 — `getInsightsData` is ONE loader over THREE collections: people + interactions + circles

```ts
export async function getInsightsData(): Promise<
  { people: PersonDoc[]; interactions: InteractionDoc[]; circles: CircleDoc[] }
  | { error: string }
>
```

One `Promise.all` inside `withSession`, read-only, no `account.get()` — the `getMapData` shape (2
collections) with a third. **It loads nothing else, and the omissions are deliberate:**

- **No `sections`.** Insights reads no section content. (The digest needed `sections` for dated
  profile inputs, D-M11-14; Insights has no dated-input surface.)
- **No `settings`.** Insights is scope-independent AND has no sensitivity dimension — cadence,
  balance, streaks and the intro graph derive from interaction rows and people fields (`cadence`,
  `lastContactAt`, `snoozedUntil`, `viaId`, `met`, `createdAt`, `circleId`), none of which is
  sensitivity-gated. There is no digest-style `readableContentFor('insights', …)` arm, and M12 adds
  none. (Contrast M13 Search, which DOES gate on `hideSensitive`.)

`peopleRepo.list` / `interactionsRepo.listAll` / `circlesRepo.list` all page to exhaustion, so the
90-day balance and the streak see the whole log set.

### D-M12-3 — `PersonDoc` gains `createdAt?: string` (OPTIONAL), mapped from Appwrite's SYSTEM field `$createdAt` — no `setup-appwrite` attribute, no seed write

`newThisYear` needs a person-creation date. `peopleRepo` does not map one today (`toPersonDoc`,
peopleRepo.ts:39-65, maps no creation timestamp).

**Ruling: add `createdAt?: string` (OPTIONAL) to `PersonDoc`, mapped in `toPersonDoc` as
`createdAt: raw.$createdAt`.** `$createdAt` is an Appwrite **system field** present on every
`Models.Document` (typed `string`), NOT a user-provisioned attribute — `setup-appwrite.ts:156`
already states this in prose ("`$createdAt`… a system field"). Consequences:

- **No `setup-appwrite.ts` change.** The field is system-managed, so M12 adds **nothing** to the
  live-deploy write-hazard backlog (contrast M11's `snoozedUntil` + four `digest*` booleans). This
  is the decisive reason to prefer mapping the system field over adding a custom `createdAt`
  attribute: the custom-attribute path would be a full required-field ripple *plus* another
  un-provisioned-instance failure.
- **`createdAt` is read-only.** The app never writes it (Appwrite stamps it at insert). So
  `PersonInput = Omit<PersonDoc, '$id' | 'updatedAt' | 'createdAt'>` and
  `PersonPatch = Partial<Omit<PersonDoc, '$id' | 'updatedAt' | 'createdAt'>>` both gain `createdAt`
  in the `Omit` — **required regardless of optionality**, so a caller can never spread `createdAt`
  into `createDocument`/`updateDocument` (Appwrite would reject an unknown attribute). Every existing
  `peopleRepo.create` / `createPerson` / `demoPeopleInputs` call site is therefore unchanged — they
  never supplied `createdAt` and now cannot. **The seed writes nothing new** (createdAt stays out of
  the T1 seed diff entirely).

**OPTIONAL, not required — corrected 2026-08-01 (controller, before the T0 dispatch).** My first
draft of this decision declared `createdAt: string` (required) with a `?? ''` coalesce, on the
D-M11-5 "make the declared type true at runtime" logic. **That was the wrong call here, and the
reason it differs from D-M11-5 is instructive:**

- `snoozedUntil` (D-M11-5) is **written** by the app, so it MUST be in `PersonInput`, so the ripple
  hit every create path *anyway* — required + `?? ''` cost nothing extra there. `createdAt` is
  **read-only** and `Omit`ted from `PersonInput`, so it touches no write path.
- A **required** `createdAt` would break `tsc` on **every typed `PersonDoc` fixture in the suite**
  (~40 test files build inline `PersonDoc` literals; there is no single shared `makePerson` builder
  — verified). That is a ~40-file mechanical ripple whose *only* purpose is to satisfy `tsc` in
  tests, because at **runtime `$createdAt` is always present** (system field) — the value is never
  actually `undefined` in production, only in untyped fixtures.
- **Optional** (`createdAt?: string`) leaves every existing `PersonDoc` fixture compiling untouched
  (an absent optional field is legal), so the ripple collapses to exactly three files: `schema.ts`
  (add the optional field + the two `Omit` updates), `peopleRepo.ts` (`toPersonDoc` maps it +
  `PersonInput`/`PersonPatch`), and `peopleRepo.test.ts` (the mapping oracle). This matches
  `PersonDoc`'s existing optional system-ish fields `viaId?` / `met?` (schema.ts:29-30) and
  `CircleDoc.updatedAt?`.

**`toPersonDoc` maps `createdAt: raw.$createdAt`** — from a typed `Models.Document & PersonRow`,
`raw.$createdAt` is `string`; from an untyped fixture missing `$createdAt`, it is `undefined`, which
the optional type accepts and `newThisYear` treats as "creation year unknown → not counted"
(D-M12-5). Give it the two-direction oracle: **a present `$createdAt` is preserved unchanged** on the
returned `PersonDoc`, and **a raw doc without `$createdAt` yields `createdAt: undefined`** (not a
throw, not a wrong value) — the pair catches `raw.$createdAt` being dropped or replaced.

**T0 owns this ripple, and ONLY this ripple** (schema.ts + peopleRepo.ts + peopleRepo.test.ts). It
touches no `setup-appwrite`, no seed, no domain, no UI. It is far smaller than M11-T0 (read-only,
optional, no write-path, no `setup-appwrite`), and the optionality is what keeps it small — but the
completeness discipline still applies: enumerate every path `createdAt` reaches (here, only the repo
mapping and the two `Omit`s), break each, watch a NAMED test fail.

### D-M12-4 — CORRECTION of the kickoff: the introductions "N of M" line does NOT need a creation date; only `newThisYear` does

*Controller correction, 2026-08-01, same-wave discipline (before the T0 dispatch).* The M12 kickoff
prompt states: "'New people this year' **and the introductions 'N of M' line** both need a person
CREATION date." **The second half is wrong, verified against the prototype and the schema.** The
prototype's intro statistic is `intros.length + ' of ' + D.people.length + ' people came through
someone you already know.'` (L1912) — pure counts (people whose `via` resolves ÷ total people) and
the intro rows render `viaId` + `met` (free text, `PersonDoc.met`, L1073), **never a creation
date.** `createdAt` (= when the row was inserted) is not a meeting date and is not used anywhere in
the intro graph.

So `createdAt` (D-M12-3) is needed by **`newThisYear` only**. The intro graph reads `viaId` + `met`,
both already on `PersonDoc` (schema.ts:29-30, confirmed). Recorded because a wrong justification
propagates (M10 lesson 3), and this one was in the kickoff I was handed — it is struck here before
it reaches an implementer as an instruction to thread `createdAt` into `introGraph`.

### D-M12-5 — `src/domain/insights.ts` owns the seven derivations; each reuses `cadence.ts`, never re-derives

Pure, synchronous, side-effect-free, no I/O, no React — under the 100% `src/domain/**` gate. Every
derivation takes the FULL collection (D-M12-1: whole-vault) and an injected `now: Date`.
Archived-people exclusion (`!p.archived`) applies to every people-derived function.

The exact string/threshold formats below are **contracts** where quoted verbatim; where a format is
delegated to the task brief it says so. Signatures:

```ts
monthlyInteractions(logs: InteractionDoc[], now: Date): number
loggingStreak(logs: InteractionDoc[], now: Date): number
overdueCount(people: PersonDoc[], now: Date): number
newThisYear(people: PersonDoc[], now: Date): number
cadenceRows(people: PersonDoc[], logs: InteractionDoc[], now: Date): CadenceRow[]
balance(logs: InteractionDoc[], people: PersonDoc[], circles: CircleDoc[], now: Date): BalanceResult
introGraph(people: PersonDoc[]): IntroGraph
```

- **`monthlyInteractions`** — count of `logs` whose `at` falls in `now`'s **calendar month**
  (same local year AND month). The stat tile labels this "Interactions · {Month}" (dynamic month
  name), matching the prototype's "Interactions · July" (L1001).
- **`loggingStreak`** — the number of consecutive **7-day windows counting back from `now`** (window
  0 = `(now−7d, now]`, window 1 = `(now−14d, now−7d]`, …) each containing ≥1 log, stopping at the
  first empty window; `0` if window 0 is empty. Unit rendered "{n} weeks" / "{n} week". A rolling
  7-day window (not a calendar week) keeps it tz-portable and free of week-boundary/day-of-week
  fragility (the N4 concern). *(Exact window arithmetic pinned in the T2 brief: window membership is
  the ELAPSED-DURATION bucket `7·j·DAY ≤ (now.getTime() − at.getTime()) < 7·(j+1)·DAY`. **Correction,
  2026-08-01, controller — after the whole-branch review's F2 note:** an earlier draft of this
  parenthetical said the window "must reuse whole-day math consistent with `daysSinceContact`, not
  raw-millisecond diffs." That was wrong and self-contradictory with "rolling 7-day window keeps it
  tz-portable" one line up. `daysSinceContact` normalizes both sides to LOCAL midnight because it
  answers a calendar-day question; `loggingStreak` answers a pure ELAPSED-DURATION question
  ("was there a log within the last 7 days · within the 7 before that · …"), and an elapsed duration
  in absolute-UTC millis is tz-INVARIANT — normalizing to local midnight would ADD the boundary
  fragility this window is designed to avoid. The T2 code's raw-ms duration is the correct, robust
  choice; the spec text is corrected to match it, not the reverse.)*
- **`overdueCount`** — count of non-archived people with `isOverdue(lastContactAt, cadence, now)`,
  **snooze-independent**. This equals the amber-picker-dot population (§16: snooze suppresses a nag
  without clearing overdue, D-M11-5), NOT the digest ⏳ card population (which subtracts snoozed).
  On the seed: Tomas/Lena/Dario = 3 (matches the prototype's "Overdue now: 3", L1010).
- **`newThisYear`** — count of non-archived people whose `createdAt` (D-M12-3) parses to a year equal
  to `now`'s year; an absent/empty `createdAt` (`undefined` or `''` — unknown) is skipped. Labelled
  "New people · {Year}". *(Inherits
  N4: a person created within hours of a year boundary could be miscounted under an extreme `TZ`;
  the fix is the standing N4, forbidden to touch here.)*
- **`cadenceRows`** — one row per non-archived person (see D-M12-6 for the full row contract).
- **`balance`** — see D-M12-12.
- **`introGraph`** — see D-M12-13.

**Reuse, not re-derivation (D-M11-11):** `cadenceRows`/`overdueCount` call `isOverdue` +
`intervalToDays` + `daysSinceContact`; the cadence detail line calls `actualCadence` +
`formatCadenceInterval`; the snooze state calls `isSnoozed`. `insights.ts` computes no cadence rule
of its own. If a numeric actual-cadence value is needed that `actualCadence` (a string) cannot
provide, extract a shared numeric helper in `cadence.ts` rather than re-deriving the mean-gap in
`insights.ts` — decide this in the T2 brief.

### D-M12-6 — Cadence status is three tiers derived from `isOverdue` + a 2× threshold; one health-ratio bar; the acted-on / snoozed overrides

`CadenceRow` renders: avatar (hue + 2-letter initials from the FULL name), the `firstName` label, a **status word**, a **color-coded bar**, a
**detail line**, and — only when it needs attention — the shared ✓ Contacted / Snooze actions.

**Base status (from `lastContactAt` + `cadence` + `now`, no logs needed):**

| Status | Condition | Colour (token) |
|---|---|---|
| **On track** | `!isOverdue(lastContactAt, cadence, now)` | teal |
| **Slipping** | `isOverdue` AND `daysSinceContact ≤ 2 × intervalToDays(cadence)` | amber |
| **Drifting** | `isOverdue` AND `daysSinceContact > 2 × intervalToDays(cadence)` | red |

Anchoring "On track" to the existing `isOverdue` predicate is what keeps Insights consistent with
the rest of the cadence loop: a person is overdue ⟺ amber picker dot ⟺ (if not snoozed) in the
digest ⏳ card ⟺ Slipping-or-Drifting here. The three-tier split is the M12 refinement `status`
(cadence.ts:77) explicitly deferred. **This DERIVES the tiers (roadmap: "from logs, no
hard-coding") — it does not reproduce the prototype's hand-set `status`/`pct` demo values (L1915-1921),
which are documented as demo fictions; e.g. the prototype calls Tomas "Drifting" where the derived
model calls him Slipping (35d / 30d = 1.17× < 2×). The User Test requires a colored bar per person
and a working ✓ Contacted, not specific per-person tiers.**

**Overrides (checked before the base status):**

- **Snoozed** (`isSnoozed(person, now)` durable OR snoozed by THIS session, D-M12-8) → status
  "Snoozed 1w", grey, **no action buttons**. A durable snooze reflects a snooze taken in the Digest
  ("stays in sync", §13); the session pin reflects one taken here before any refetch.
- **Contacted this session** (D-M12-8) → status "✓ Contacted", teal, detail "Logged today — cadence
  reset", **no action buttons**, bar 100%. This is the confirmation `bumpLog`+refetch must not erase
  (D-M12-8's pin).

**Bar width — ONE formula for every non-contacted row:**
`barPct = clamp(round(100 × intervalToDays(cadence) / max(daysSinceContact, 1)), 0, 100)`.
A health ratio (goal ÷ time-since): freshly-contacted or on-track people cap at 100 (full bar);
overdue people fall as they drift (Slipping ~50-100, Drifting <50). `max(…,1)` guards the
contacted-today divide-by-zero. Contacted-this-session overrides to 100. Colour follows the status
above (grey when snoozed, keeping the computed width — the prototype's L1926 behaviour).

**Detail line** — `Actual {actualCadence(personLogs)} · goal every {formatCadenceInterval(cadence)}`,
reusing both `cadence.ts` owners. `personLogs` = this person's `logs` (`at` values). When
`actualCadence` returns "not enough data" (<2 logs) the detail must still read honestly — pin the
exact <2-log rendering in the T2 brief (both branches need an oracle under the 100% gate).

**showActions** = overdue AND not snoozed AND not contacted-this-session — i.e. the ✓ Contacted /
Snooze buttons appear on exactly the Slipping/Drifting rows, which is the SAME population as the
digest ⏳ card (`fallingBehind`), so "the same two actions on the same people" (kickoff #2) holds by
construction. On-track rows show no buttons (prototype L1931: `d.status !== 'On track'`).

### D-M12-7 — The shared Contacted / Snooze actions reuse the digest's exact paths; NO new write action, NO `saveLog` widening

Insights renders the same two actions on the same people as the digest (§13, §16). It writes through
the **existing** actions, verbatim:

- **✓ Contacted** = `saveLog(personId, 'Message', 'Quick check-in — logged from the digest.')` then
  `bumpLog()` — the digest's D-M11-6 path, the prototype's shared `markContacted` (L1876-1882, one
  function called from BOTH the digest and Insights). **The note literal is reused unchanged**,
  including the word "digest": the prototype shares one `markContacted` with that one note string,
  and forking an "insights" variant would create a second contact-note convention for the same
  action. Provenance-precision on the note is out of M12's scope. The literal lives at the ONE call
  site (the page, D-M12-8), exactly as the digest keeps it at `digest/page.tsx:74`.
- **Snooze 1w** = `snoozePerson(personId)` — M11's one write action (D-M11-7). Returns the updated
  person; the "Snoozed 1w" label is a fixed string (not date-formatted here — the row shows the
  status word "Snoozed 1w" per the prototype L1929, not `snoozeLabel`; `snoozeLabel`'s "Snoozed
  until {date}" is the digest card's confirmation, a different surface).

**M12 adds NO new server action and does NOT widen `saveLog`** (D-M11-6/7). "Checking Contacted here
syncs with the Digest" is true because both surfaces reset the same person's `lastContactAt` through
the same `saveLog`, and both bump the same `logNonce`.

### D-M12-8 — The Insights page SUBSCRIBES to `logNonce` (unlike the digest); the cadence list RE-DERIVES from refetched data; a session `acted` map pins rows acted-on here

This is the deliberate departure from the digest (D-M11-13). The digest loads once and never
refetches so an acted-on row's confirmation is never clobbered; Insights instead **re-syncs when a
contact is logged anywhere** (the Log modal, the ScopeBar, the Digest), re-adding the "Insights half"
of the overdue refresh the M11 Rule #4 roadmap amendment removed.

The reconciliation — how a page can BOTH re-sync on external logs AND pin its own confirmations — is
the profile-page precedent (`profile/[id]/page.tsx`, which subscribes to `logNonce` at L38/L74 AND
hosts interactive cards), adapted:

- **The page** (`insights/page.tsx`) subscribes to `logNonce` and re-runs `getInsightsData()` on
  `[logNonce]` (the ScopeBar/profile/timeline `}, [logNonce])` shape), passing fresh
  `people`/`interactions`/`circles` + a `now` into `InsightsView`.
- **`InsightsView` DERIVES its display from props** (stats/cadence base rows/balance/intros via
  `useMemo` over props), so a refetch re-syncs the numbers. This is "render-from-server" — it is NOT
  the seed-once-into-state pattern `ThreadsCard` uses (that card *ignores* refetches because logging
  never touches threads; Insights *must* reflect them). There is **no resync `useEffect` inside the
  view** — the resync is the page's sanctioned loader effect.
- **The one piece of card state is a session `acted` map** keyed by personId
  (`'contacted' | 'snoozed'`), seeded empty via `useState`, never re-derived from props. *(Component
  boundary, pinned for T6/T7: the `acted` map lives in `CadenceCard` — the component that owns the
  rows and the two actions, exactly as `FallingBehindCard` owns its row-action state — NOT in
  `InsightsView`. `CadenceCard` renders from its CURRENT `rows` prop each render, i.e. it does NOT
  seed-once like `FallingBehindCard`; the re-derivation happens at the page loader and flows down as
  fresh `rows`.)* A cadence row whose personId is in `acted` renders the pinned override (D-M12-6);
  every other row renders the derived status. On a `logNonce` refetch (own action OR external), the
  derived rows re-sync while `acted` persists (`CadenceCard` is not remounted — Insights has no
  person-nav `key` churn), so a just-shown "✓ Contacted" survives its own action's `bumpLog`→refetch.

**Consequences, ruled so a reviewer does not re-derive them:**
- ✓ Contacted calls `saveLog` → on success adds `personId → 'contacted'` to `acted` AND calls
  `bumpLog()` (D-M12-7). The `bumpLog` refetch re-derives that person to On-track, but the `acted`
  pin shows "✓ Contacted" over it — no erased confirmation.
- Snooze calls `snoozePerson` → on success adds `personId → 'snoozed'` to `acted`, and does **NOT**
  call `bumpLog` (D-M11-5: snooze never touches `isOverdue`, so no sibling surface has anything to
  refresh, and the picker dot must stay amber). No refetch happens; the pin renders "Snoozed 1w"
  immediately. On a later external `logNonce` refetch, the durable `isSnoozed(person, now)` (the
  server committed `snoozedUntil`) ALSO yields "Snoozed 1w", so the row is stable with or without
  the pin.
- A **per-row in-flight guard** disables BOTH buttons on a row while either write is pending
  (D-M11-13's "guard covers every affordance" — the M9-T5 lesson; a guard on one control and not the
  other is the defect).
- Reload clears `acted`; the person then renders from durable data (On-track after a contact, or
  "Snoozed 1w" while `snoozedUntil` is future) — matching the digest's reload semantics.

### D-M12-9 — The stale-snooze residual (D-M11-5): RECORD, do not fix — the only honest fix violates M12's own hard constraints, and it is unreachable on the seed

D-M11-5's accepted residual: `markContacted` (= `saveLog`) does not clear `snoozedUntil`, so a
person snoozed then contacted keeps a future `snoozedUntil`; if a **sub-7-day** cadence made them
overdue again before it expired, they would stay suppressed from the digest ⏳ card for the remainder
of the week. D-M11-5 nominated M12 to revisit it because "the honest fix is a single owner for the
snooze write and the contact write."

**Ruling: M12 RECORDS it, and does not fix it.** The single-owner fix means the contact write also
clears the snooze, which requires either **widening `saveLog`** or **adding a new
`clearSnooze`/combined write path** — and D-M12-7 (inheriting D-M11-6/7) forbids **both**. The two
constraints the kickoff hands M12 (design-problem #2: "add NO new write path, do NOT widen saveLog"
and design-problem #3: "the honest fix is a single owner") are in direct tension, and #2's hard
constraint wins: a milestone whose remit is the read-side Insights view is not the place to
re-architect M4's write path.

It is also **unreachable on the demo seed**: the trigger needs a cadence interval `< 7 days` and a
contact within the snooze week, and the seed's shortest cadence is weekly (Mira, `every 1 week` = 7d;
the new-person default is `every 2 weeks` = 14d). No seed person can produce it, and no human User
Test walks it. Carried as a known residual to whichever milestone owns a `saveLog` change (its most
natural home is M14 alongside the archive/delete write-path work, or a dedicated cadence-write
refactor). The digest and Insights both continue to leave a stale future snooze in place after a
contact.

### D-M12-10 — The ✦ "you met N days ago at {met}" life-events row (deferred from D-M11-9) is NOT delivered by M12

D-M11-9 deferred the digest's second life-events row (prototype "Sam — you met 5 days ago at the
design meetup — follow up while it's warm", L967-970) to M12 "which owns the introduction graph and
'New people this year' and will already be reading `viaId`/`met`", on the theory that a
person-creation timestamp would unlock it.

**Ruling: M12 does NOT ship it, and the deferral reason has hardened into a decision.** Now that
M12 actually maps a creation date (D-M12-3), the row is provably still not honestly derivable:

- `createdAt` is **when you added the person to the app, not when you met them.** On a fresh seed
  every person is created "now", so "you met 0 days ago" for all nine — nonsensical. `createdAt`
  tracks vault entry, and the demo entry moment is uniform.
- `met` is **free text** (`'Design meetup · Jul 2026'`, `'Ceramics class · 2021'`,
  schema.ts:30/§19), not a date. Rendering "you met 5 days ago at {met}" yields "you met 5 days ago
  at Design meetup · Jul 2026" — a doubled, contradictory date phrase.

Delivering the row honestly needs a real **meeting-date** field the schema does not carry, added to
satisfy a hard-coded prototype string — worse than not shipping (the exact judgement D-M11-9 made).
The ✦ Life-events card stays as M11 built it (FILED capture notes only, `digest.ts:lifeEvents`).
Recorded so a reviewer does not re-derive the deferral as an M12 gap.

### D-M12-11 — The demo seed is EMPTY-BY-CONSTRUCTION for four Insights surfaces; a dedicated seed task adds interactions computed from `now`

**Traced against the real `seed.ts` while writing this design** (the same class of blocker M11 found
in 3 of 4 digest cards and M7/M8/M9 each shipped once). `applySeed`/`applyDemoSeed` write `settings`,
`circles`, `sectionTemplates`, `people`, `sections`, `captureNotes`, `tasks` — and **zero
interactions** (`grep` of `seed.ts` for `interactions`/`interactionsRepo`/`COLLECTIONS.interactions`
→ no match; the collection writes are seed.ts:58/60/63/406/417/445/457, none to `interactions`).
Consequences on a fresh seed:

| Insights surface | On a fresh seed today | Source it needs |
|---|---|---|
| Stat: Interactions this month | **0** | `monthlyInteractions(logs)` |
| Stat: Logging streak | **0** | `loggingStreak(logs)` |
| Stat: Overdue now | **3** ✅ | `people.lastContactAt` (no interactions needed) |
| Stat: New people this year | **9** ✅ | `people.createdAt` (all seeded "now" → all this year) |
| Cadence rows: status + bar | **9 rows** ✅ | `people.lastContactAt`/`cadence` |
| Cadence rows: "Actual …" detail | **"not enough data"** for all | `actualCadence(personLogs)` (≥2 logs) |
| Balance across circles (90d) | **empty (all 0)** | `balance(logs, …)` |
| Introductions graph | **3 of 9 rows** ✅ | `people.viaId`/`met` |

Four surfaces are empty/degraded by construction: **Interactions-this-month, Logging-streak, Balance,
and the cadence "Actual" detail.**

**Ruling: T1 adds demo interaction logs**, computed from the injected `now` (never hard-coded
absolutes — M11 T1's rule, so they cannot silently expire), satisfying this contract:

1. **Coherent with each person's `lastContactAt`.** A person's most-recent interaction `at` equals
   their seeded `lastContactAt` (= `now − daysAgo`), so the timeline, the cadence detail, and the
   overdue math agree.
2. **≥2 logs for every tracked (non-archived) person**, spaced ≈ their `cadence` apart, going back
   ~90 days — so `actualCadence` returns a real value (not "not enough data") for every cadence row.
3. **Several land in `now`'s calendar month** → `monthlyInteractions > 0` (aim for a demonstrable
   count in the prototype's ballpark, ~10-15).
4. **≥1 log in each of the last several 7-day windows** → `loggingStreak ≥ ~4` weeks.
5. **A circle imbalance** so the balance narrative is meaningful: Close Friends / Work busier than
   Family / New People over 90 days (matching the prototype's Work>Family framing, L1937-1941).

The exact generation algorithm (per-person back-history from `now` and `cadence`) is pinned in the
T1 brief with these five targets as its oracles. **This is its own task, kept OUT of the T0
createdAt-ripple diff** (the M11-T0/T1 split lesson: a schema ripple and a seed-content addition are
separate tasks). It owns `seed.ts` + `seed.test.ts` and must not regress any existing timeline /
profile-`actualCadence` / digest test — seeding interactions newly populates surfaces those tests
may assume empty, so the implementer verifies the whole suite, not just new tests.

### D-M12-12 — `balance` counts 90-day interactions per circle with a health-relative bar and a DERIVED takeaway; the prototype's "birthday rebalance" clause is dropped

```ts
interface BalanceRow { circleId: string; name: string; count: number; pct: number }
interface BalanceResult { rows: BalanceRow[]; takeaway: string }
balance(logs, people, circles, now): BalanceResult
```

**`balance` needs `people` in its signature** even though the roadmap task line writes
`balance(logs, circles, 90d)`: an `InteractionDoc` carries only `personId` (schema.ts:132-139), not
a circle, so attributing a log to a circle requires the `personId → person.circleId` join. A
signature without `people` is one `tsc` accepts but that cannot produce the output — the exact
D-M11-8 completeness defect (`weekDates` needing `people`). *Amendment recorded here so the roadmap's
shorthand is not mistaken for the contract.*

- **rows** — one per circle (`circlesRepo.list` order or count-descending; pin in the T2 brief),
  `count` = interactions with `at` within the last 90 days (`at > isoLocalDate(now − 90d)`; pin the
  boundary in the brief) whose person (non-archived) is in that circle. `pct` = `maxCount === 0 ? 0
  : round(100 × count / maxCount)` (busiest circle = full bar), the relative-bar shape the prototype
  uses.
- **takeaway** — a DERIVED sentence comparing the busiest and least-busy circles:
  "{Busiest} contacts got {N}× more of your time than {Least} over the last 90 days." where
  `N = round(busiest.count / least.count)` when `least.count > 0`. When there is no meaningful spread
  (all circles equal, or the least is 0, or <2 circles have interactions) it renders a graceful
  alternative — pin both the primary and the fallback string in the T2 brief; both branches need an
  oracle under the 100% gate.
- **The prototype's "— Mira's birthday Saturday is a good rebalance." clause is DROPPED.** It has no
  clean v1 derivation (it would need to join the least-busy circle to an upcoming profile date), and
  inventing one to satisfy a hard-coded demo string is the D-M11-9 anti-pattern. Dropping a
  prototype tail that the derivation cannot honestly produce is the D-M11-12 precedent (which dropped
  `ThreadsCard`'s "— add one when you promise something.").

### D-M12-13 — `introGraph` over non-archived people; fail-closed on an unresolved `viaId`; a pair click routes to the introduced person

```ts
interface IntroPair { introducerId: string; introducerName: string; introducedId: string; introducedName: string; met: string; introducerHue: number; introducedHue: number }
interface IntroGraph { line: string; pairs: IntroPair[] }
introGraph(people: PersonDoc[]): IntroGraph
```

- **pairs** — for each non-archived person `p` with `p.viaId` set, resolve the introducer
  `people.find(x => x.$id === p.viaId && !x.archived)`. If it resolves, emit a pair
  (`introducerName`/`introducedName` = the FULL `person.name` — the card derives `firstName` for the
  label and needs the full name for the avatar's 2-letter initials; `met` = `p.met ?? ''`, hues for
  the two avatars). **Fail closed: an unresolved or archived `viaId` skips the pair** (the same rule
  `weekDates`/`lifeEvents` use — "introducer → introduced" has no honest rendering without the
  introducer). Order: people-array order (stable; `peopleRepo.list` returns creation order). Pin the
  tiebreak in the T2 brief if needed.
- **line** — `` `${n} of ${m} people came through someone you already know.` `` where `m` =
  non-archived people count and `n` = `pairs.length` (people whose `viaId` resolved). Prototype
  L1912 verbatim shape. On the seed: **3 of 9** (Priya Nair←Lena, Felix←Nadia, Sam←Priya Nair; total
  9 incl. Priya Raman).
- **The unresolved-`viaId` branch is unreachable today** — no archive path (M14) and every seed
  `via` resolves — so it is a defensive branch with a unit oracle, the F-NEW-1 class. **M14's
  archive/hard-delete cascade (§21 D10, which tombstones introduced-by edges) is what makes it
  live**; recorded so a reviewer does not re-derive it as dead code.

**Routing (the User Test's "click it → opens Priya"):** clicking a pair opens the **introduced**
person's profile. The nav is **injected as a prop** `onOpenPerson(personId: string)` (no
`next/navigation` import in the leaf component — the "actions injected as props" rule); the page
supplies `onOpenPerson = (id) => router.push(\`/profile/${id}\`)`. Ruling route-only (not also
setting person scope): the profile page renders from its `[id]` route param
(`profile/[id]/page.tsx:32`), so a route is sufficient to "open Priya"; the prototype's extra
`scopeSel: 'person'` (L1910) is a prototype-store detail, not a requirement, and Insights is
scope-independent (D-M12-1) so it should not reach into the scope store.

---

## Reachability — the exact clicks (Rule #2)

**Traced against the real seed.** With T0 (createdAt) + T1 (seed interactions) landed, open
**Insights** on a fresh demo account:

1. **Stat row — four real counts.** Interactions · {month} shows the seeded month's count (~10-15);
   Logging streak shows ~4-6 weeks; Overdue now shows **3** (Tomas/Lena/Dario, from `lastContactAt`);
   New people · {year} shows **9** (every seeded person's `$createdAt` is this year — honest for a
   fresh vault). Log an interaction via the M4 modal on anyone → `logNonce` bumps → the page
   refetches → "Interactions this month" rises (D-M12-8) — the User Test's live check.
2. **Cadence list — 9 rows, colored bars.** Tomas/Lena/Dario render Slipping (amber) with ✓ Contacted
   / Snooze buttons; the other six render On track (teal) with no buttons; every "Actual …" detail
   shows a real value (T1's ≥2-logs-per-person). Click **✓ Contacted** on Lena → her row flips to
   "✓ Contacted / Logged today — cadence reset" (teal, buttons gone), `bumpLog` fires, the ScopeBar's
   amber dot on Lena clears, and the row stays flipped (the `acted` pin). Navigate to the **Digest** →
   Lena is gone from ⏳ Falling behind (same `lastContactAt`, "in sync"). Back on Insights, **Snooze**
   Dario → his row shows "Snoozed 1w" (grey, buttons gone); reload → Dario is On-track-suppressed…
   no: reload → Dario shows "Snoozed 1w" while `snoozedUntil` is future (durable `isSnoozed`), and his
   picker dot stays amber (D-M11-5).
3. **Balance — a bar per circle over 90 days + a takeaway.** Close Friends / Work bars lead, Family /
   New People trail (T1's imbalance); the takeaway sentence names the busiest vs least-busy circle.
4. **Introductions — "3 of 9 …" + three rows.** Lena → Priya, Nadia → Felix, Priya → Sam, each with
   its `met` text; click **Lena → Priya** → the Priya Nair profile opens (`/profile/{priyaId}`).

**What T1 must seed for 1's live-rise, the streak, the balance spread, and every cadence "Actual"
line to be non-empty** is D-M12-11's five-point contract. Everything else (overdue, new-this-year,
cadence status/bar, intro graph) is already reachable from `people` after T0.

---

## Task breakdown

The loop is unchanged: design spec (committed) → per-task brief (committed) → fresh **sonnet**
implementer on `superpowers:test-driven-development` (ONE commit) → fresh **opus** reviewer, fix loop
to Approved → controller verifies EVERY gate at the task commit (from captured files, never a report)
→ after T7, whole-branch **opus** review → ONE fix sweep → re-review → controller re-verifies →
FF-merge.

| Task | Scope | Gates owed |
|---|---|---|
| **T0** | `PersonDoc.createdAt` mapped from system `$createdAt` (`?? ''`); `PersonInput`/`PersonPatch` omit it; the full type ripple + fixtures (D-M12-3/4). NO `setup-appwrite`, NO seed. | vitest, tsc, eslint, coverage |
| **T1** | Demo interaction logs computed from `now`, per D-M12-11's five-point contract. `seed.ts` + `seed.test.ts` only. | vitest, tsc, eslint, coverage |
| **T2** | `src/domain/insights.ts` — the seven derivations (D-M12-5/6/12/13); any shared numeric helper extracted into `cadence.ts` (D-M11-11). **100% gated.** | vitest, tsc, eslint, coverage (insights.ts = 100%) |
| **T3** | `getInsightsData` loader (D-M12-2). No new write action. | vitest, tsc, eslint, coverage |
| **T4** | `src/insights/StatRow.tsx` (4 tiles, dynamic month/year labels) + `src/insights/BalanceCard.tsx` (bars + takeaway). Read-only; data injected. | vitest, tsc, eslint, coverage |
| **T5** | `src/insights/IntroCard.tsx` (N-of-M line + pairs; `onOpenPerson` injected; click → introduced profile, D-M12-13). | vitest, tsc, eslint, coverage |
| **T6** | `src/insights/CadenceCard.tsx` (the interactive list: status/bar/detail, shared Contacted/Snooze, session pins, per-row in-flight guard, D-M12-6/7/8). Actions injected. | vitest, tsc, eslint, coverage |
| **T7** | `src/insights/InsightsView.tsx` (compose T4-T6 + derive-from-props + `acted` map, D-M12-8) + `app/(app)/insights/page.tsx` (replace stub, `logNonce` subscription) + page-wire test + Rule #7 `insights.composition.test.tsx`. | vitest, tsc, eslint, coverage, **build** |

`src/insights/**` is **not** coverage-gated (N9), so every UI/action oracle must be a real assertion
proven by a guard-breaking mutation captured to a file — not by coverage. Do NOT edit
`vitest.config.ts`. Return type is spelled `React.JSX.Element`. Every implementer/reviewer/fixer
prompt forbids working-tree mutation and any git-branch op; the controller does the ONE FF-merge.

---

## Risks this design is deliberately guarding

- **A signature `tsc` accepts but that cannot produce the output.** `balance` takes `people`
  (D-M12-12), not just `logs`+`circles`; `cadenceRows` takes `logs` (for `actualCadence`) even though
  the status/bar need only `people`. Both are pinned so an implementer does not build a signature
  that compiles but starves the render.
- **The empty-by-construction seed (D-M12-11).** Four surfaces are dead on a fresh seed until T1;
  the reachability trace is the guard, and T1 is a separate task with its own oracles.
- **A confirmation erased by a refetch (D-M12-8).** Insights subscribes to `logNonce` (unlike the
  digest), so the `acted` pin is what stops an own-action `bumpLog` from clobbering "✓ Contacted".
- **A field the runtime graph doesn't supply in tests (D-M12-3).** `createdAt?` is OPTIONAL and
  mapped from the system `$createdAt`, so an untyped fixture maps to `undefined` (legal, "unknown")
  rather than breaking `tsc` or yielding a wrong value; the two-direction oracle guards the mapping.
- **Re-deriving a cadence rule beside its owner.** Every cadence number comes from `cadence.ts`
  (D-M11-11); `insights.ts` computes none of its own.

---

## Known residuals, accepted (carried to the whole-branch sweep or a later milestone)

- **The stale `snoozedUntil` survives a Mark contacted (D-M12-9).** RECORDED, not fixed — the honest
  fix violates D-M12-7's "no new write path / no `saveLog` widening", and it is unreachable on the
  seed (no sub-7-day cadence). Owned by whichever milestone changes the `saveLog` write path.
- **The ✦ "you met N days ago at {met}" row (D-M12-10)** is NOT delivered — `createdAt` is vault-entry
  not a meeting date, and `met` is free text. Needs a real meeting-date field; deferred indefinitely.
- **`newThisYear` and `loggingStreak` inherit N4** — a `getFullYear()` / 7-day-window boundary is
  zone-fragile at extreme `TZ`. The fix is the standing N4 (pin `TZ` in `vitest.config.ts`),
  forbidden to touch per-task.
- **`introGraph`'s unresolved-`viaId` fail-closed branch (D-M12-13)** is unreachable until M14's
  archive/delete cascade (the F-NEW-1 class). Defensive branch with a unit oracle.
- **N9** — `src/insights/**` and `app/**` are not coverage-gated, so their oracles are mutation-proven,
  not coverage-proven.

## Two standing warnings (unchanged, still open)

1. **`GEMINI_API_KEY` in `social-calendar/.env` is NOT rotated** — compromised (pasted into a
   transcript); `.env` is gitignored so nothing reached git; nothing in M12 calls Gemini. Non-blocking.
2. **`npm run setup:appwrite` is a live-deploy WRITE hazard** after M11 (`people.snoozedUntil` breaks
   adding a person / Load demo data; the four `settings.digest*` booleans break SIGNUP itself). **M12
   adds NOTHING to this backlog** — `createdAt` maps a system field, not a provisioned attribute
   (D-M12-3). Do NOT deploy to an existing instance before the script runs. Non-blocking for branch
   development.
