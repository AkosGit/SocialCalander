# Milestone 10 — AI auto-filing (Gemini, server route) — Design

**Date:** 2026-07-30
**Roadmap:** `docs/superpowers/plans/2026-07-23-social-calendar-v1.md` §"Milestone 10"
**Spec:** `WORKFLOWS.md` §10.3 / §10.4, §15.1 (AI processing toggle), §16 (sensitivity model),
§20.4 (Gemini), §21 **D9** (fill existing fields only) / **D15** (never guess)
**Prototype:** `Social Calendar.dc.html` L801-870 (the capture view + its proposal strip)
**Branch:** `build/social-calendar-m10` — base `2edca3b` (main HEAD after M9 merge)

---

## Goal

Turn on what M9's banner already promises. With `settings.ai` on, a captured note that matched a
person gets **one** Gemini round-trip that proposes filling **one existing, empty, non-sensitive
field** on that person. The proposal is shown, never applied. A click applies it; nothing else does.

M10's point is **the proposal is inert until a click**. Everything else in this design — the server
gate, the server-side loading, the validation at apply time — exists so that sentence stays true even
when the model, the client, or the data misbehaves.

## What M10 builds on (existing interfaces — do NOT re-create)

- `src/domain/capture.ts` — `matchPerson`, `inboxScopeFilter` (**THE SEAM**: ordering + scope +
  dismissed, never add a second sort/filter/count), `pendingCount`, `inboxHeader`, `formatDuration`.
- `src/data/sensitivity.ts` — `SensitiveContentGateway.readableContentFor('ai', …)` is **already the
  named `'ai'` surface** and is gated at 100 %. Do not write a second sensitivity predicate.
- `src/data/repositories/captureNotesRepo.ts` — paged `listAll`, `create`, `update`, `remove`.
- `src/data/repositories/sectionsRepo.ts` — `listByPerson`, `update`; `SectionPatch`; the
  `inputs ⟷ payload` JSON-string boundary this milestone copies for `proposal`.
- `app/(app)/actions.ts` — `withSession` (Rule #8), `getCaptureData`, `createCaptureNote`,
  `setCaptureNoteState`, `assignCaptureNote`, `setAiEnabled`.
- `src/capture/` — `CaptureBar`, `NoteCard` (`stateDisplay` is the ONE decision site for the state
  union), `CaptureView` (the composition point; `runNoteWrite` is the one place a gesture's
  try/catch lives).
- `src/ui/` — `Avatar`, `NeuButton`, `NeuSurface`, `Chip`, `EmptyState`.

---

## KEY CONTRACT DECISIONS

### D-M10-1 — The proposal is stored on the note; one Gemini call per note, ever

`CaptureNoteDoc` gains **one** attribute, `proposal`, stored as a JSON string and parsed by the repo
— the exact `inputs ⟷ payload` boundary `sectionsRepo` already uses. Parsed shape:

```ts
interface AiProposal {
  sectionId: string      // the EXISTING section the value goes into
  sectionTitle: string   // resolved server-side at proposal time (see the residual below)
  label: string          // the EXISTING input's label within that section
  key: string            // for a 'fields' input, the EXISTING pair's k; '' for every other type
  value: string          // the proposed value — always a string; see D-M10-5's type rule
  summary: string        // §10.3's "short parse summary", e.g. "New job → Loop Studio"
}
```

`CaptureNoteDoc.proposal: AiProposal | null` — `null` = no proposal. Provisioned attribute:
`proposal` (string 2048, optional), mirroring `text`'s sizing. Stored as `''` for `null`.

**Why stored rather than recomputed.** §10.3 reads "recognized notes show a proposal strip", which
literally means a call per render. The inbox re-renders on every page load and every scope change, so
that reading bills a Gemini call — and re-sends the note's text to Google — every time the user looks
at their inbox, and lets an unstable response make the strip flicker between different proposals.
Storing it makes the call happen **exactly once per note per lifetime** and makes the strip a stable
record. This is a Rule #4 amendment to §10.3's timing, not to its behaviour: a recognized note still
shows a strip.

`CaptureNotePatch` widens to `Partial<Pick<CaptureNoteDoc, 'personId' | 'state' | 'proposal'>>`.
`text`, `source`, `durationSec` and `capturedAt` stay immutable for M9's stated reason.

### D-M10-2 — `'filed'` gets its one writer, and its copy widens to §10.4's full form

This discharges **both** of M9's schema-facing obligations in one wave, as D-M9-1's amendment
requires.

- **The writer.** `applyAiProposal` (D-M10-7) is the **only** thing in the codebase that writes
  `state: 'filed'`. `setCaptureNoteState`'s parameter type stays the two-member union
  `'processed' | 'dismissed'` — it must **not** be widened. M9 residual **M9-T4-N3** (the create path
  can still *represent* `'filed'`) is resolved by **narrowing**: `createCaptureNote` takes
  `state: 'pending'`, not `CaptureNoteState`, so the only two write paths for `'filed'` are closed and
  the one intended writer is explicit.
- **The copy.** `NoteCard`'s `stateDisplay` gains a third parameter, `sectionTitle`, and `'filed'`
  renders §10.4's full **`✓ Filed to {Person} · {Section}`**. The M9 half-copy comment comes out.

**The invariant, and it is testable: `state === 'filed'` ⟺ the note has an applied proposal.**
Manual triage stays `'processed'` — §10.4 gives "Mark as processed" to the user transferring content
themselves, and "Fill out with AI" to the AI path. So a `'filed'` note always has a non-null
`proposal`, and `sectionTitle` is always available.

Degenerate branches, both required and both tested: a `'filed'` note whose `personId` resolves to
nobody renders `✓ Filed · {Section}`; a `'filed'` note with a `null` proposal (not reachable through
M10's own writer, but representable in a stored row) falls back to M9's `✓ Filed to {Person}` rather
than printing a `·` with nothing after it.

This also closes M9 residual **M9-T6-N7** — the filed line no longer duplicates the person's name
alongside the person chip, because the line now carries information the chip does not.

### D-M10-3 — The client never tells the server what to send Gemini

The route's request body is **`{ noteId: string }` and nothing else.** The note's text, its person,
and that person's sections are all loaded **server-side** from the session's own database.

This is not ceremony. If the client posted the note text, any authenticated caller could send
arbitrary content to Gemini on the user's key. If it posted the sections, a caller could describe a
sensitive section as non-sensitive and read back its field labels through the proposal. Loading
server-side makes both unrepresentable rather than forbidden.

The `sections` the client already holds are **not** loaded for this purpose — `getCaptureData` is
**unchanged** and gains no `sections` read. The client's only knowledge of a section is the
`sectionTitle` inside a proposal the server itself produced.

### D-M10-4 — Two gates, and the client one is a courtesy

- **Client:** `CaptureView` makes no propose call when `ai` is false.
- **Server:** the route re-reads `settings.ai` from the database on every request and returns
  **403** when it is false.

The roadmap requires both. A client-only gate is a bypass, and the server gate is the real one: it
must be tested with `ai: false` and a well-formed body, asserting **the Gemini client was never
called** — not merely that the response was 403.

A missing settings row is `ai: false` (the `getCaptureData` precedent) → 403, not 500.

### D-M10-5 — The model is not the safety boundary; `src/domain/aiFiling.ts` is

Pure, no I/O, no React, under the 100 % `src/domain/**` gate. Three exported functions:

```ts
// Eligible = non-sensitive AND the input is currently EMPTY AND its type is fillable.
// Returns null when the person has nothing fillable — the caller then makes NO Gemini call.
buildProposalRequest(note, person, sections, settings): ProposalRequest | null

// Does the model's reply name a real, eligible target on THIS person? Pure, total.
validateProposal(raw, sections, settings): AiProposal | null

// The enforcement point. Re-checked against freshly loaded data at APPLY time.
applyProposal(proposal, section, settings): ApplyResult
type ApplyResult =
  | { ok: true; inputs: SectionInput[] }
  | { ok: false; reason: 'missing-section' | 'sensitive' | 'missing-field' | 'not-empty'
                       | 'unsupported-type' | 'invalid-value' }   // 'invalid-value' added by D-M10-12
```

**Fillable types and what "empty" means.** M10 fills **`text`, `tags`, `bullets`, `number` and
`fields`**. Empty is: `text` → `''`; `tags` / `bullets` → `[]`; `number` → `null`; `fields` → an
**existing pair whose `v === ''`**.

`fields` is the most important of the five and the reason `AiProposal` carries `key`: a `FieldPair`
of `{ k: 'Employer', v: '' }` *is* D9's "existing empty field", named and typed, and it is what the
starter **Personal Info** template is made of. The rule is therefore sharp: a proposal may fill an
existing pair's empty `v`, and may **never append a pair** — appending would be creating a field,
which D9 forbids. `validateProposal` rejects a `key` that names no existing pair.

`date` is excluded (D8 makes dates a server-derived pipeline with its own format rules — a
free-text-derived date is the wrong place to start), and `choice`, `toggle`, `rating`, `link` and
`location` are excluded because each carries structure a single proposed string cannot honestly fill.
The `unsupported-type` refusal exists so a stored proposal that names a now-changed input type fails
closed.

**Never creates.** `applyProposal` returns `{ ok: true, inputs }` — a rewrite of an **existing**
section's `inputs` array with **one** existing input's value replaced. It cannot add an input, add a
section, or touch a person. D9's "never create sections or people" is therefore structural.

**The re-check is the point.** A section can be renamed, deleted, filled by hand, or flagged
sensitive between the proposal and the click. `applyProposal` runs against data loaded at apply time,
so every one of those refuses. I probed the live API while designing this: all four reachable models
did respect "only empty fields" on both a positive and a negative case. This rule exists because that
is an observation, not a guarantee.

### D-M10-6 — `GeminiClient` is an injected interface; the key lives in exactly one file

```ts
// src/data/gemini.ts — server-only. Imported by the route and by nothing else.
export interface GeminiClient {
  proposeFiling(request: ProposalRequest): Promise<RawProposal | null>
}
```

- The real adapter uses **plain `fetch`** against
  `https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent`, with the key in
  the **`x-goog-api-key` header** — never a query string. No SDK dependency: the REST call is a dozen
  lines, and a `fetch` seam is trivially fakeable without a module mock.
- `process.env.GEMINI_API_KEY` is read **inside this file only**. Nothing under `src/` other than
  this module, and no `'use client'` file anywhere, may import it or receive its value.
- **Model pinned in one exported constant: `gemini-3.1-flash-lite`.** Chosen from a live probe of the
  project's own key: it is the only reachable model with **zero** thinking-token overhead (fastest and
  cheapest for a structured extraction), and it returned the correct proposal on the positive case and
  a correct `filed: false` on the negative case. Pinned rather than `gemini-flash-latest` so the app's
  behaviour cannot change under it without a commit. Recorded for whoever revisits this:
  `gemini-2.5-flash` is **retired for new keys** (404), and `gemini-2.0-flash` / `gemini-pro-latest`
  are quota-blocked on this key — do not "fix" the constant to any of those.
- The call uses `responseMimeType: 'application/json'` + a `responseSchema`, and `temperature: 0`.
  A non-200, a timeout, a malformed body, or a reply failing `validateProposal` all resolve the same
  way: **no proposal**, note unchanged, capture still succeeded.

**A failed proposal is never a failed capture.** The note is already committed before the propose
call is made. The strip simply does not appear.

**Amendment (2026-07-30, found while writing the T3 brief): `proposeFiling` returns `unknown`, not
`RawProposal | null`.**

The signature above names a `RawProposal` type. To *return* that type the adapter would have to
shape-check the model's reply — which puts a trust assertion in the vendor adapter and duplicates
`aiFiling.ts`'s `isRawProposalShape`. `validateProposal(raw: unknown, …)` takes `unknown` **on
purpose**: the reply is untrusted, and D-M10-5's whole claim is that the one place that decides
whether a reply is real is the 100 %-gated domain module. An adapter that hands back a typed value
quietly contradicts the milestone's title sentence.

```ts
export interface GeminiClient {
  /** Never throws. Resolves to the parsed reply, or `null` for every failure mode. */
  proposeFiling(request: ProposalRequest): Promise<unknown>
}
```

`null` is already inhabited by `unknown`, so the signature needs no union; the *contract* — never
throws, `null` means "no usable reply" — is what matters and is what T4 depends on.

**Where the prompt lives.** `aiFiling.ts` owns *what is eligible*; `gemini.ts` owns *how to ask
Gemini*. The prompt wording, the `responseSchema`, and the request URL are vendor shape and belong
in `gemini.ts`, built by small pure exported functions so they are testable without a `fetch` — the
same split `src/domain/geocode.ts` + its action already use for Nominatim.

**A missing `GEMINI_API_KEY` is a failure mode like any other**: `proposeFiling` resolves `null`. It
is not a throw, not a 500, and not a special case T4 has to branch on.

### D-M10-7 — Approval-required, and the apply path re-validates server-side (D9)

`applyAiProposal(noteId)` is a **Server Action**, not a route — it is a mutation of the user's own
data, and every other mutation in this app is an action.

1. Load the note. No proposal → `{ error }`, nothing written.
2. Load the section named by the proposal, and `settings`.
3. `applyProposal(proposal, section, settings)`. `{ ok: false }` → a reason-specific `{ error }`,
   **nothing written**.
4. `sectionsRepo.update(sectionId, { inputs })`.
5. **Only then** `captureNotesRepo.update(noteId, { state: 'filed' })`.

Order matters and is the **M7-I1 lesson** restated: the section write is the real work, and the note
must not claim `'filed'` before it lands. If step 4 throws, the note stays `'pending'` with its
proposal intact and the user can retry. If step 5 throws, the value **is** filed and the action
returns an error that says so rather than implying nothing happened.

The action returns `{ note, section }` so `CaptureView` re-renders from what the server committed —
never from the optimistic guess. **Nothing is optimistic on this path.**

### D-M10-8 — The trigger is "the note just acquired a person", not "the note was just captured"

`CaptureView` requests a proposal when a note **gains a `personId` it did not have**, and only when
`ai === true`. There are exactly **two** such moments, and both must fire:

1. **After `submitCapture`** resolves with a committed note whose `personId !== ''` (a first-name
   match at capture time).
2. **After `handleAssign`** succeeds — the D15 picker giving an unmatched or ambiguous note a person.

**Moment 2 is not an extra; without it the milestone's own User Test cannot run.** The demo account
has two people named Priya (D-M9-6 added Priya Raman precisely so D15 is reachable), so
`Priya moved to Loop Studio` resolves to `ambiguous` → `personId: ''` → *no proposal*. The user
disambiguates through the picker, and the proposal must follow that choice. This is also where the
roadmap's "duplicate-name disambiguation reused (D15)" deliverable actually lands: D15 and D9 compose
— never guess who, then never file without approval.

Stating the trigger as one condition rather than two call sites keeps it single-owned: **`ai === true`
&& `personId !== ''` && `proposal === null`.** The third clause is what makes it idempotent — a note
that already has a proposal never calls again, so re-assigning a note between people does not re-bill
a call, and D-M10-1's "one call per note per lifetime" holds across both moments.

An unmatched note gets no proposal — the roadmap's "unknown person → unmatched, no proposal" — and a
voice note is always `personId: ''`, so it is excluded by the same condition rather than a second
rule.

**`matchPerson` is never run on the AI summary.** D-M9-5 generalised its rule to "any future
system-authored note body (an import, a template, **an M10 AI summary**)". The summary lives in
`proposal.summary` and is rendered; it never enters `note.text` and never reaches the matcher.

**M9 obligation 3 (D-M9-5's `src/capture/**` ruling) binds here.** `NoteCard.run` awaits an injected
callback with no `try`/`catch`, safe only because every callback it receives wraps its own await. The
new "Fill out with AI" callback is the next such caller, so it is routed through **`CaptureView`'s
existing `runNoteWrite`** — which already owns the temp-id guard, the error passthrough and the
catch — rather than a fourth hand-written copy of that protocol.

The strip renders only for a note that is `pending` with a non-null proposal; a terminal note never
shows it, reusing `stateDisplay`'s `actions` flag as the single decision site (M9's F3 ruling).

### D-M10-9 — `getSessionClient()` is extracted so the route can authenticate

Forced by the framework, not chosen: `withSession` is module-private inside `app/(app)/actions.ts`,
which is a `'use server'` file — such a module may only export async server actions, so a route
handler **cannot** import it.

The narrow extraction: `src/data/session.ts` exports the `sc_session` cookie name and
`getSessionClient(): Promise<{ databases, account } | null>`. `withSession` keeps its exact
`{ error }` contract and simply calls it; the route maps `null` → **401**. This is a pure move — no
action's behaviour, message or signature changes, and all 1500 existing tests must still pass
untouched.

**Amendment (2026-07-30, found while writing the T2 brief): the extraction moves a `try` boundary,
and the spec must say which side it lands on.**

Today `withSession` reads the cookie *outside* its `try` and calls `createSessionClient(secret)`
*inside* it. Those two statements become one `getSessionClient()` call, so they can no longer sit on
opposite sides of the boundary. The two candidate shapes are not equivalent:

- Call outside the `try` → a `createSessionClient` throw (node-appwrite's `setEndpoint` rejects a
  malformed endpoint) stops being `{ error: fail }` and **propagates out of a server action**.
- Call inside the `try` → a `cookies()` throw stops propagating and becomes `{ error: fail }`.

**Ruling: `getSessionClient()` is called INSIDE the `try`.** Rule #8 is "an action never throws", and
the first shape breaks it for a reachable case; the second only makes one more case comply. `null`
must still map to `messages.auth`, not `messages.fail`, so the null check lives inside the `try` too
and returns before `run` is reached. This is the one behavioural difference T2 is permitted, it is a
strict improvement, and it is named here rather than discovered in review.

**`middleware.ts` keeps its `'sc_session'` literal.** It runs in the **Edge runtime**; importing
`src/data/session.ts` would pull `node-appwrite` into the middleware bundle. T2 re-points
`app/(auth)/actions.ts`'s private `COOKIE` at the exported constant (same runtime, removes a real
duplicate) and leaves middleware alone with a comment saying why. Two call sites, one constant, one
documented exception — not three literals, and not a broken build.

### D-M10-10 — Rule #4 amendment: the User Test turns AI on from the Capture banner

The roadmap's M10 User Test opens "**Settings → AI processing → On**". That path does not exist:
`app/(app)/settings/page.tsx` is a three-line `ViewShell` stub, and **Settings is Milestone 14**.
D-M9-8 shipped a working switch in the Capture banner for exactly this reason ("M10 inherits a
working switch instead of building one").

The User Test is amended in this wave to turn AI on from the **Capture banner's "Turn on AI
autofilling"** button. M14 may re-point it at Settings when Settings exists. Building a Settings
toggle in M10 would be M14's work done early and a second write path to the same flag.

**Two further amendments to the same User Test, both found by tracing it against the real seed:**

- Its step "add `Priya moved to Loop Studio` → a strip shows" is wrong as written — `Priya` is
  ambiguous on the demo account, so the note is captured *unmatched* and the strip appears only after
  the D15 picker resolves it (D-M10-8). The amended test walks through the picker.
- It says "the field fills on Priya's profile", but the seed gives Priya Nair **no sections at all**.
  T0 seeds them (see Reachability above).

This is the **Rule #2 reachability** check the last three milestones each failed: every M10 behaviour
is reachable by a named click sequence from a fresh `npm run dev`.

### D-M10-11 — The `'ai'` surface's sensitivity exclusion is UNCONDITIONAL (added 2026-07-30, T1 review, finding C1)

`SensitiveContentGateway.readableContentFor`'s non-profile branch is
`section.sensitive && settings.hideSensitive ? null : content`. So **every** sensitivity check in
`aiFiling.ts` becomes a no-op when the user turns "Hide sensitive sections" **off** — a setting whose
documented meaning (§15.1) is reveal-*friction*: "Triggers and flagged sections need an extra tap."

With that toggle off and AI on, T1 as first written would send a sensitive section's **title and input
labels** to Gemini, accept it as a valid target, and **write the model's value into it** — while the
Capture banner still reads "Sensitive sections are excluded" and Settings still reads "Sensitive
sections are never sent." Three contracts break at once: **D9** ("never target sensitive sections",
stated unconditionally), **D4** ("the server … never sends it to Gemini"), and the §10.3 / §15.1 copy
the user actually reads.

**Ruling: for `surface === 'ai'`, sensitivity alone decides. `hideSensitive` is not consulted.**

```ts
if (surface === 'profile') return SensitiveContentGateway.isHidden(section, settings, revealed) ? null : content
if (surface === 'ai') return section.sensitive ? null : content   // D9/D4 — never conditional
return section.sensitive && settings.hideSensitive ? null : content
```

This keeps the gateway as the single chokepoint (the reason the brief said not to write a second
predicate) and leaves M15's signatures untouched. **D4 makes it decisive independently:** under the
tiered-E2E end state sensitive content is client-encrypted, so `hideSensitive: false` *cannot* make it
server-readable — a conditional `'ai'` exclusion is inconsistent with the encryption model regardless
of what the display toggle says.

§16's "one master toggle … enforces or relaxes the whole model" is the only text supporting the old
behaviour, and **§21 D1 makes §21 win on conflict.**

**Scope.** M10 changes the `'ai'` arm only. `'search'` and `'digest'` have the same conditional shape
and deserve the same scrutiny under D4 — that is **M11's and M13's** call, not M10's, and is recorded
as a residual rather than fixed here.

**Test consequence.** `aiFiling.test.ts` used a single `SETTINGS = { hideSensitive: true }` for all
51 tests, so three assertions naming an *unconditional* behaviour ("**never** a valid target", "a
sensitive section's title **never** appears") could only ever observe it under one settings value.
Every sensitivity test must now run **both** settings values. This is the project's dominant defect —
an assertion that names a behaviour it cannot detect — landing on the single most important rule in
the milestone.

### D-M10-12 — A vacuous fill is refused on EVERY fillable type, and `'invalid-value'` names it (added 2026-07-30, T1 re-review)

T1's first review found (**I2**) that a blank model `value` validated into a stored proposal and
applied to an `ok: true` — filling nothing, marking the note `'filed'` forever, and (because
re-proposal is gated on `proposal === null`) leaving it permanently un-re-proposable. The fix wave
closed that on the **non-`fields`** path only. `fields` — the input type the whole milestone demo
targets, and the one D-M10-5 calls "the most important of the five" — was left open in **both**
`validateProposal` and `applyProposal`.

**Ruling, in three parts.**

1. **The blank-value rule is type-independent.** `raw.value.trim() === ''` is refused before the
   type branch in `validateProposal`, and a blank `proposal.value` is refused on `applyProposal`'s
   `fields` arm. A value that is non-blank but splits to nothing (`tags`' `' , ,  '`) is refused
   too. `bullets` needs no split-specific check because its separator `'\n'` is itself whitespace —
   the trim guard subsumes it. `tags`' `','` is not whitespace, so its check is independent and
   stays.

2. **`'invalid-value'` is added to the `ApplyResult` reason union.** D-M10-5's promise is "a named
   refusal reason **per rule**". A blank or split-to-nothing value violates *this* rule, not the
   fillable-type rule, so reporting it as `'unsupported-type'` names the wrong rule to T5's action
   and to whatever copy T6 eventually renders. `'unsupported-type'` keeps its one honest meaning:
   the named input's type is not fillable. The union has no consumer outside `aiFiling.ts` yet, so
   this is free now and expensive after T5.

3. **A stored `value` is trimmed at its one construction site.** `validateProposal` builds
   `value: clamp(raw.value.trim(), …)`, and `applyProposal` trims at the two fill sites that write
   a raw string (`text`, `fields`). `splitList` already trims every `tags`/`bullets` element, so
   before this the same model reply filled `['Coffee','Tea']` through one type and
   `'  Loop Studio  '` — padding intact — through another. The proposal strip and the filled field
   must show the same string.

**Coverage trap, recorded because it already cost one wave.** `applyProposal`'s non-`fields` path
must **not** gain an upstream blank guard: `fillSimpleInput` already refuses blank for all four
simple types, and an upstream guard would make its `bullets` split branch unreachable — dead code
under the 100 % `src/domain/**` gate, which is exactly what forced the previous wave to delete a
guard mid-DoD. The new guard belongs on the `fields` arm, which has no `fillSimpleInput` to fall
through to.

### D-M10-13 — A label that does not uniquely name one input is not a target (added 2026-07-30, T1 re-review round 2)

`AiProposal` names its target by `label` (D-M10-1), and all three functions resolve it with
`inputs.find((i) => i.label === …)` — **first match wins.** Two inputs in one section may share a
label; nothing forbids it, and the starter templates do not prevent it.

The failure that makes this more than a style note: `buildProposalRequest` offers **both** to the
model, as two entries differing only in `type`. Take
`[{type:'tags',label:'Notes',value:[]}, {type:'text',label:'Notes',value:''}]`. The model picks the
`text` one and replies `label:'Notes'`, `value:'Met at Loop Studio, likes flat whites'`. `.find`
resolves the **`tags`** input, every check passes, and `applyProposal` writes two tag chips —
`['Met at Loop Studio', 'likes flat whites']` — while the `text` input the model actually meant
stays empty. Both duplicates were equally *eligible*; they were not equally *correct*, because what
a fill means is type-dependent.

**Ruling: a label that matches more than one input in its section is not a valid target, at all
three layers.**

- `buildProposalRequest` omits every input whose label is not unique within its section — the model
  is never shown a target it cannot unambiguously name. A section left with no eligible inputs is
  omitted; a person left with no eligible sections yields `null` and no Gemini call, by the existing
  rule.
- `validateProposal` refuses a `label` matching more than one input (`null`).
- `applyProposal` refuses it too (`{ ok: false, reason: 'missing-field' }`) — apply-time re-check is
  the point, and a section can acquire a colliding label between propose and apply.

This is the module's own three-layer pattern, and it follows the milestone's governing preference:
**make the hazard unrepresentable rather than documented.** The alternative considered and rejected
was adding `type` to `AiProposal` to disambiguate — that widens a stored schema and its 2048-byte
budget (D-M10-1) to preserve a target that is ambiguous by construction.

`'missing-field'` is the honest reason: after this rule, the label names no *single* field.

### D-M10-14 — The propose route's gate ladder, its one success shape, and who enforces the trigger (added 2026-07-31, while writing the T4 brief)

D-M10-3 fixes the route's *input* and D-M10-4 its *two gates*. Writing T4's brief surfaced five things
neither settles, each of which two tasks (T4 and T7, and in one case T5) would otherwise have to
agree on by accident.

**1. The gate ladder is ordered, and the order is part of the contract.**

**401** (no session) → **400** (malformed body) → **403** (`ai` off) → **404** (note not readable) →
**200**. Each check runs before the next, so an earlier failure wins even when a later one would also
hold. Two consequences are named here because they are testable and would otherwise be arbitrary: an
unauthenticated request with a malformed body is **401**, not 400; and with `ai: false`, a request
naming a note that does not exist is **403**, not 404 — the AI gate must never become an existence
oracle for rows the caller cannot read. Ordering 403 ahead of 404 also fixes the read order: settings
before the note.

**2. The body is exactly `{ noteId: string }` — an extra key is a 400, not something to ignore.**

D-M10-3's "and nothing else" is enforced structurally: the route refuses a body that is not a plain
object, that carries any own key other than `noteId`, or whose `noteId` is not a non-empty string. A
route that merely *does not read* `body.text` still lets a later edit read it; a route that refuses
the key outright cannot. This is the milestone's governing preference — make the hazard
unrepresentable rather than documented — applied to its own request surface.

*Clarified 2026-07-31 (T4 review, M2): "non-empty" means non-empty **after trimming**, and the
trimmed string is the id the route then uses.* Checking the trimmed form while passing the raw one on
is the one shape to avoid — `'  cn1  '` would pass validation and then 404 against a note that
exists. Whitespace around an id is repaired rather than refused, unlike an extra key: the strictness
in this rule exists to keep client-supplied *content* out of the request, and padding on an id is not
content.

**3. One success shape: `200 { note: CaptureNoteDoc }`, the note as the server now holds it.**

Every request that clears the ladder returns the note, whether or not a proposal was made. The five
no-proposal outcomes — the note is not `'pending'`, has no person, already has a proposal, has
nothing eligible to fill (`buildProposalRequest` → `null`), or the model's reply failed
`validateProposal` — all return the note **unchanged**, and in the first four **no Gemini call is made
at all**. Only the last of the five costs a call.

This is D-M10-7's "re-renders from what the server committed, never from the optimistic guess" applied
to the propose path: T7 replaces its local row with the returned note through the same reconcile
`submitCapture` already performs, instead of merging a proposal into a copy it holds. Every failure is
`{ error: string }`, carrying the same human-readable copy the actions use.

*Clarified 2026-07-31 (T4 review, I3): "one success shape" is a **closed** shape — the response body's
key set is exactly `{ note }`.* The prompt, the assembled `ProposalRequest` and the model's raw reply
are server-side artifacts and must never be returned; adding either to the body would hand the client
every offered section title and input label — the thing D-M10-3 loads server-side precisely so the
client never holds it. This needs its own oracle: reading `body.note` and stopping cannot detect an
extra key.

**4. The server enforces the propose trigger's own three clauses; it does not trust the client to.**

D-M10-8 states the trigger as `ai === true && personId !== '' && proposal === null` and calls the
third clause what makes it idempotent. That clause is worth nothing if only the client checks it: any
authenticated caller could re-post the same `noteId` and bill a Gemini call per request. The route
re-derives all three from its own freshly loaded rows, and adds `state === 'pending'` — a terminal
note never shows the strip (D-M10-8), so a proposal stored on one is dead data that cost a real API
call. An already-proposed note returns its stored proposal with no call, which is what makes D-M10-1's
"one Gemini call per note per lifetime" structural rather than client-enforced.

Deliberately **not** closed: a note the model *declined* for keeps `proposal: null` and can be
proposed for again if it is later re-assigned. That is correct rather than a leak — a different person
has different eligible sections — and it is the behaviour D-M10-8 already describes.

**5. `captureNotesRepo.get(databases, id)` is added, and T5 uses the same one.**

The repo has `listAll` but no by-id read; both T4 (the note to propose on) and T5 (D-M10-7 step 1,
"Load the note") need one. It mirrors `sectionsRepo.get` / `peopleRepo.get` and throws when the row is
absent. The route catches **that one call** and answers 404. Because the session client can read only
its own rows, "no such note" and "another user's note" are the same 404 — no cross-user existence
oracle. Accepted trade-off: a transient database failure during that single read is also reported as
404 rather than 500. Everything else the handler does runs inside one try/catch that answers
**500 `{ error }`**, so the route never throws — Rule #8's guarantee restated at the HTTP boundary.

**Two smaller facts, recorded so they are not re-derived:**

- `/api/*` is excluded from `middleware.ts`'s matcher, so the route's own 401 is reachable: an
  unauthenticated request is not redirected to `/login` before the handler runs.
- `route.ts` exports `POST` and nothing but standard route-segment config. `tsconfig.json` includes
  `.next/types/**/*.ts`, so an unexpected export from a `route.ts` is a build-time type error. Tests
  therefore substitute the Gemini client with `vi.mock('@/src/data/gemini', …)` — the `@/src/data/seed`
  mock in `app/(app)/actions.test.ts` is the house pattern — rather than by exporting a second,
  injectable handler.

**Concurrency, accepted.** Two simultaneous requests for the same note can both observe
`proposal === null` and both call Gemini. The client is the only caller and it fires on two discrete
gestures; the cost of the race is one extra call, not a wrong write — both replies validate against
the same data and the second write simply wins.

### D-M10-15 — The apply path's AI gate, its missing-section route, its partial-failure shape, and the exact reach of the `createCaptureNote` narrowing (added 2026-07-31, while writing the T5 brief)

**1. `applyAiProposal` re-reads `settings.ai` and refuses when it is off — and the strip is hidden
when it is off.**

D-M10-4 gives the *propose* route a server gate; D-M10-7 gives the apply action none. The toggle
would then be half a switch: with AI turned **off**, a note that already carries a proposal would
still render "AI proposes … → **Fill out with AI**", and the click would still write into the user's
profile, while the banner directly above it reads "AI auto-filing is off". Three readings of one
screen contradicting each other is exactly the failure D-M10-11 was written about.

**Ruling:** `applyAiProposal` loads `settings` — which it needs anyway, for `applyProposal` — and
refuses with a named error when `settings === null` or `settings.ai === false`, the same "a missing
row means off" precedent `getCaptureData` and the propose route already use. **And the strip's render
condition gains `ai === true`** (T6/T7): refusing a click the UI still offers is worse than not
offering it. The stored proposal is *not* deleted — turning AI back on brings the strip back, and no
Gemini call is re-billed because `proposal !== null`.

**2. A section deleted between propose and apply reaches `applyProposal` as `null`, not as a throw.**

`applyProposal(proposal, section: SectionDoc | null, settings)` has a `'missing-section'` arm exactly
for this, but `sectionsRepo.get` **throws** on a missing row. An action that lets that throw reach
`withSession`'s catch makes the arm unreachable in production, and hands the user the generic failure
copy for a case the domain module has a specific answer to. So the section load gets its own narrow
catch yielding `null` — the same shape as T4's note load getting its own narrow catch yielding 404
(D-M10-14 §5), and with the same accepted trade-off: a transient database failure during that one
read is reported as "that section no longer exists".

**3. Every `ApplyResult` reason gets its own copy, and exhaustiveness is a compile error.**

D-M10-5 promises "a named refusal reason **per rule**" and D-M10-7 requires "a reason-specific
`{ error }`". The mapping is keyed by the reason union itself, so a seventh reason cannot be added
without the compiler demanding copy for it. Nothing in the action re-derives *why* a proposal was
refused — `applyProposal` already decided; the action only names it.

**4. Step 5's failure returns `{ error }`, and its copy says the field WAS filled.**

D-M10-7 already fixes the order and states that "if step 5 throws, the value **is** filed and the
action returns an error that says so rather than implying nothing happened". Concretely: the
note-state write gets its own catch and its own message. The action does **not** return the section on
that path — `CaptureView` holds notes and people, never sections, so a `{ section, error }` member
would be a union shape with no consumer, and this project has already paid for one of those (M7's
residual N3). The consequence is recorded here so it is not re-derived as a defect: the note stays
`pending` with its proposal, and a retry gets `'not-empty'` ("that field has already been filled")
because the field genuinely is. That is honest, it never writes twice, and Mark as processed is still
available.

The action also does **not** gate on `note.state`.

*Corrected 2026-07-31 (T5 re-review, M2) — this clause first read "a terminal note fails closed on its
own, through `applyProposal`'s own re-check", and that is **false** as a general claim.* It holds only
when the target is no longer empty: a `'filed'` note whose field was filled by its own proposal does
hit `'not-empty'`, but a `'processed'` or `'dismissed'` note — or a `'filed'` one whose field was
later cleared by hand — still resolves to an empty, non-sensitive target, and the action applies it
and marks it `'filed'`. That is the actual behaviour, and it is fine: it is unreachable through the
UI, because the strip renders only for a `pending` note with `ai === true` (D-M10-8, §1 above), and a
state gate would buy nothing — there is no Gemini call to avoid, unlike the propose route's
`state === 'pending'` clause (D-M10-14 §4). The reason to state it correctly is that the *justification*
matters: this path is safe because the UI never offers it and because applying a still-valid proposal
is harmless, **not** because a re-check refuses it.

**5. The apply path re-checks that the section still belongs to the note's person (added 2026-07-31,
T5 re-review, M3).**

`applyProposal` checks `section.$id === proposal.sectionId` (T1's I1) but knows nothing about the
*note* — it never sees one. So nothing in the chain re-derives that the section being written to still
belongs to the person the note is now assigned to. Today that cannot diverge: a note acquires a person
exactly once, through a D15 picker keyed on `personId === ''`, so there is no re-assignment gesture in
the app. The check is added anyway, in the action, because the property it protects is the milestone's
sharpest failure mode: the starter **Personal Info** template is instantiated **identically on every
person**, so a wrong-person write is invisible in the data and would render `✓ Filed to {the right
person} · Personal Info` over a value that landed on somebody else. T1's I1 made exactly this
defensive check inside `buildProposalRequest` for the propose side; the apply side — the one that
actually writes — deserves the same.

`section.personId !== note.personId` refuses with `'missing-section'`: after this rule the proposal's
section is not a section *of this note's person*, which is the honest reading, and it needs no seventh
reason. This is a re-check against freshly loaded data, which is what D-M10-5 says apply time is for.

**6. The `createCaptureNote` narrowing reaches into `src/capture/CaptureView.tsx`, and it is exactly
three type edits.**

D-M10-2 resolves M9's residual **M9-T4-N3** by narrowing `createCaptureNote` to `state: 'pending'`.
Traced against the real type graph — probed, not guessed, which is the T0 lesson ("write later briefs'
*do NOT touch* lists against the type graph, not just the directory") — under `strictFunctionTypes`
`app/(app)/capture/page.tsx`'s `onCreateNote={createCaptureNote}` stops type-checking the moment the
action narrows, because `CaptureViewProps.onCreateNote` still advertises the wide parameter. The
narrowing is therefore three edits, all type-only:

1. `app/(app)/actions.ts` — `createCaptureNote`'s parameter.
2. `src/capture/CaptureView.tsx` — `CaptureViewProps.onCreateNote`'s parameter.
3. `src/capture/CaptureView.tsx` — `submitCapture`'s parameter.

`page.tsx` itself needs no edit, both capture call sites already pass the literal `'pending'`, and no
existing test breaks (a fake accepting the *wider* parameter stays assignable). **T5 owns all three**;
T6/T7 own every other line of `src/capture/**`.

### D-M10-16 — The strip's render condition, the widened `'filed'` copy's four cases, and where T6 ends and T7 begins (added 2026-07-31, while writing the T6 brief)

**1. The strip and its button share ONE condition, computed once.**

`ai === true && note.proposal !== null && display.actions` — `display.actions` being `stateDisplay`'s
existing "is this note re-triageable" flag, which is how the terminal-state half stays single-owned
(M9's F3 ruling: `NoteCard` has exactly one decision site for the state union, and every affordance
keyed on state reuses it). The `ai` clause is D-M10-15 §1's other half: with AI off the apply action
refuses, so the UI must not offer the click.

**The proposal strip and the "Fill out with AI" button are the same affordance and must be gated by
the same computed value, not by two copies of one expression.** M9-T6's own lesson was "when an
affordance is state-gated, gate every control it implies" — there, a processed note stayed dimmed and
triage-less while still offering a live assign picker. A strip without its button, or a button without
its strip, is that defect again.

`NoteCard` therefore takes `ai: boolean` rather than having its caller pre-blank the proposal: a
caller passing `proposal={ai ? note.proposal : null}` would be a second decision site, and the card
would no longer be able to say why it rendered nothing.

**2. `stateDisplay(state, personName, sectionTitle)` — the `'filed'` copy has four cases, not three.**

D-M10-2 names three; the fourth follows from them and must be rendered rather than discovered:

| `personName` | `sectionTitle` | line |
|---|---|---|
| known | known | `✓ Filed to {Person} · {Section}` |
| `''` | known | `✓ Filed · {Section}` |
| known | `''` | `✓ Filed to {Person}` (M9's copy — a `'filed'` row with a `null` proposal) |
| `''` | `''` | `✓ Filed` |

`sectionTitle` comes from `note.proposal?.sectionTitle ?? ''`. No case may print a `·` with nothing
after it, and none may print a section the note does not name.

**3. The strip's own degenerate person case follows the same shape.**

The strip reads `AI proposes {Person} → {Section}`, plus the parse summary. When the person does not
resolve — Case B, reachable today because `peopleRepo.list` still caps at 25 documents (deferred
follow-up `task_d1934ffd`) — it reads `AI proposes {Section}`, with no dangling arrow. One rule,
matching the `'filed'` line's own handling, rather than a second convention.

**4. Where T6 ends and T7 begins.**

The task table gives T6 "`NoteCard`" and T7 "`CaptureView` wiring (both propose triggers) +
`page.tsx` + the Rule #7 composition test". That split leaves the *apply* wiring unassigned — and a
new **required** prop with no real caller cannot be committed, because every task commit must keep all
gates green and a placeholder no-op would be a lie that leaves the button dead.

**Ruling: T6 owns `NoteCard` *and* `CaptureView`'s apply wiring** — the `ai` pass-through, the
`onApplyProposal` prop and its handler. **T7 owns the two propose triggers** (D-M10-8's two moments,
the call to `/api/ai/propose`) and the composition test. T6's `CaptureView` change ends where the
propose call begins.

**Amendment (2026-07-31, found by the T6 implementer — the eighth brief-was-wrong, and this one was
the controller's): the same reasoning reaches one line further, into `page.tsx`.**

The T6 brief required `onApplyNote` on `CaptureViewProps` while forbidding any edit to
`app/(app)/capture/page.tsx` — which is that prop's only production caller. Those two instructions are
not jointly satisfiable: a **required** prop fails `tsc` at `page.tsx`, so the implementer correctly
made it **optional**, with a named fallback message for the absent-handler branch.

That workaround is the exact hazard this clause was written to forbid, one level down. An optional
prop with a silent fallback means a T7 that forgets to wire it produces **no compile error** — the
button renders, the click resolves an error string, and nothing anywhere fails. "A required prop with
no real caller cannot be committed" and "an optional prop with a placeholder fallback may be" are the
same claim wearing different clothes.

**Ruling: `onApplyNote` is REQUIRED, and T6 wires `page.tsx`'s one line
(`onApplyNote={applyAiProposal}`) in the same commit.** The fallback constant and its test come out.
T7's scope loses exactly that line and keeps everything else. The general rule, since this is the
second time a "do NOT touch" list has been contradicted by the type graph (T0 was the first):
**a task that adds a required prop owns every call site of that prop, wherever it lives.**

**5. `runNoteWrite` is widened generically — there is no fourth copy of the protocol.**

D-M10-8 already requires the new callback to route through `CaptureView`'s existing `runNoteWrite`,
"which already owns the temp-id guard, the error passthrough and the catch — rather than a fourth
hand-written copy of that protocol". But `applyAiProposal` resolves `{ note, section } | { error }`,
not `{ ok: true } | { error }`, and its success must replace the local row with **the server's own
note** (D-M10-7: nothing on this path is optimistic). So the `write`/`patch` pair becomes generic over
the success value, and `patch` receives it:

```ts
runNoteWrite<T>(
  id: string,
  write: () => Promise<T | { error: string }>,
  patch: (n: CaptureNoteDoc, result: T) => CaptureNoteDoc,
  fallbackMessage: string,
)
```

`handleSetState` and `handleAssign` keep their existing patches and ignore the second argument; apply
passes `(_, res) => res.note`. One protocol, three gestures — the same fold M3's review made, and the
one `NoteCard.run` repeated a layer down.

### D-M10-17 — The propose trigger does not block the gesture that causes it (added 2026-07-31, while writing the T7 brief)

D-M10-8 fixes *when* a proposal is requested — `ai === true && personId !== '' && proposal === null`,
at two moments. Writing T7's brief surfaced four things it does not fix.

**1. The call is fired, not awaited — traced against `CaptureBar`, not assumed.**

`CaptureBar` awaits `onCaptureText` and clears its input **only after that promise resolves**
(`CaptureBar.tsx:61-68`), with its button `disabled` for the same window. So a `submitCapture` that
awaited the propose call would leave the user's typed text sitting in a disabled capture bar for up to
`GEMINI_TIMEOUT_MS` — **10 seconds** — on the app's primary gesture. D-M10-6 already says "the note is
already committed before the propose call is made"; this makes the consequence explicit: the gesture
resolves as soon as the note is committed and the local row updated, and the proposal arrives later,
on its own.

The strip therefore appears **after** the card does. That is the intended behaviour, not a glitch.

**2. One helper owns the condition; both moments call it; an in-flight ref makes a double-call
impossible.**

D-M10-8 says the trigger is "one condition rather than two call sites". Concretely that is one
`maybeProposeFor(note)` helper holding all three clauses, called from the two moments — never two
copies of the condition. A ref of in-flight note ids guards against a second invocation for the same
note (a fast re-assign, a re-render). The server is idempotent anyway (D-M10-14 §4), so the ref is
belt-and-braces rather than the only defence — but the client must not *rely* on the server to avoid
billing a call it can simply not make.

**Corrected 2026-07-31 (T7 review, I1): the propose reconcile takes ONLY `proposal` from the
response. It does not replace the row.**

This clause first said "replace the local row with the returned note — the same reconcile
`submitCapture` already performs". That analogy is wrong, and it produced a real, user-visible
regression. `submitCapture`'s reconcile lands on a **temp-id** row the user *cannot* have touched —
`pendingIdsRef` refuses every gesture on a temp id. The propose reconcile lands on a **real,
interactive** row, up to ten seconds after the server read it, with the triage buttons live the whole
time. So a `Mark as processed` or `Dismiss` performed inside that window is committed on the server
and then **undone on screen** by the reconcile: the card un-dims, the `✓ Marked as processed` line
disappears, the buttons come back and the header count reverts — while the state write has already
landed. The honest reading of that screen is "my triage didn't take", and the natural recovery is to
click again.

**Ruling: `(n) => ({ ...n, proposal: res.note.proposal })`.** The propose call's only authority is
over the field it wrote; every other field belongs to whatever the local row now holds. This is not
inconsistent with D-M10-7's "nothing is optimistic" — the *proposal itself* still comes from the
server, and nothing is invented client-side.

The apply path keeps the **full** replace, and the difference is principled rather than incidental:
that gesture is synchronous with the click, and `NoteCard.run` disables every control while it is in
flight, so its response cannot be stale. **A response is safe to apply wholesale only when the user
could not have changed the thing in between.** Fire-and-forget responses never satisfy that.

A consequence worth naming, so it is not re-derived: because only `proposal` is taken, a user who
toggles AI **off** while a call is in flight is unaffected. The proposal is stored server-side either
way, the strip's own live `ai` clause (D-M10-15 §1) hides it, and toggling back on shows it with no
second call.

**3. A failed propose is silent.**

D-M10-6: "a failed proposal is never a failed capture … the strip simply does not appear." So a
non-2xx, a rejected promise, or a returned `{ error }` from the propose call **must not** surface an
error line, must not roll anything back, and must not affect the capture's own success signal. The
note is committed; the user's thought is safe; the strip is absent exactly as it is when the model
declines. This is the one place in M10 where swallowing an error is correct, and it is why T4's live
probe mattered: silent failure and silent decline are indistinguishable on screen.

**4. The transport is an injected callback, not a `fetch` inside `CaptureView`.**

`CaptureView` takes injected async callbacks for every other write and imports no action itself;
`page.tsx` is the injection point. The propose call follows that convention —
`onProposeFiling: (noteId: string) => Promise<{ note: CaptureNoteDoc } | { error: string }>` — with
the `fetch` to `/api/ai/propose` living in a small client module that `page.tsx` wires in. `CaptureView`'s
tests then need no `fetch` stub, and the transport gets its own tests without rendering anything.

*Added 2026-07-31 (T7 review, I2): "never throws" must be **total**, and the shape check belongs at
the wire.* A 200 whose body is `null`, or whose body carries no `note`, is not a success — the first
throws inside the transport and the second resolves `{ note: undefined }`, which reaches a `setNotes`
updater and blanks the Capture screen from **inside** React, past the `.catch` meant to swallow
transport failures. T4's route cannot produce either today, but "the response is untrusted until it is
checked" is the same rule `validateProposal` embodies on the other side of the same wire, and the
transport is where it belongs: anything that is not a 200 carrying an object `note` resolves
`{ error }`.

**5. Turning AI off and on again must not cost a second call** (closes T6 residual **M10-T6-N2**).

The strip is hidden when `ai === false` (D-M10-15 §1) but the stored proposal is **not** cleared.
Turning AI back on re-renders the strip from the stored row, and the trigger does **not** fire, because
`proposal !== null`. Nothing in the branch pins this today: an edit that cleared proposals on
toggle-off would pass every gate and then re-bill a Gemini call per note, against D-M10-1's "one call
per note per lifetime". T7 owns that oracle.

---

## Reachability — the exact clicks (Rule #2)

0. **`npm run setup:appwrite` — and this step is new with M10, not boilerplate** (added 2026-07-31,
   whole-branch review N16). T0 makes `captureNotesRepo.create` send `proposal: ''` on **every**
   capture, and a live Appwrite rejects a write to an attribute it does not have. The standing
   never-run-live `setup:appwrite` debt (M3/M4/M5/M7/M9 each deferred it) has therefore changed
   character here, one-directionally: it used to mean *a feature silently misses data* — a missing
   attribute reads back `undefined`, `JSON.parse` throws, `parseProposal` catches, the proposal is
   `null` — and it now means **capture itself fails**. Reads still degrade gracefully; this write does
   not. **Do not deploy this milestone to an existing instance before the script runs.**
1. `npm run dev`, log in, load demo data if needed.
2. **Capture** → banner reads "AI auto-filing is off…" → click **Turn on AI autofilling** → copy flips
   to "…is on — proposals are never applied without your approval. Sensitive sections are excluded."
3. Type `Priya moved to Loop Studio` → **Capture**. The note appears with a **"Which one?"** picker
   (D15 — two Priyas) and **no** proposal strip: nothing has been guessed, so nothing was proposed.
4. Pick **Priya Nair**. The strip now appears: **AI proposes Priya Nair → Personal Info** with the
   parse summary.
5. Click **Fill out with AI** → the card dims and reads **✓ Filed to Priya Nair · Personal Info**.
   Open Priya Nair's profile → **Employer** holds "Loop Studio".
6. Note that **Home city** was *not* touched — it was already filled, and D9 fills empty fields only.
7. Priya Nair's **Health** section (sensitive) is never proposed, in this or any note.
8. Click **Turn off AI autofilling** → banner returns to the manual-only copy; capture again → no
   strip, and no request is made.

### The seed must be extended for this to be reachable at all (T0)

Verified against the current `seed.ts` while writing this design — **both** of these are blockers, and
both are disclosed, mechanical seed edits of exactly the kind M8-T0 and M9-T3 each made:

- **`DEMO_SECTIONS` has entries for Lena Marchetti and Nadia Osei only.** Priya Nair has **zero**
  sections, so there is nothing on her to fill. T0 adds her two: **Personal Info** (non-sensitive,
  one `fields` input seeded `[{ k: 'Employer', v: '' }, { k: 'Home city', v: 'Vienna' }]` — one empty
  pair to fill and one filled pair that must be left alone, so steps 5 and 6 are both demonstrable)
  and **Health** (sensitive, `bullets`) so step 7 has something to exclude.
- **`seed.test.ts`'s section-count assertions change** — a disclosed, mechanical update, the same
  shape as M9-T3's 8→9 people edit. T0 owns it.

A step that cannot propose is exactly the unreachable surface this section exists to prevent; M7, M8
and M9 each shipped one.

---

## Task breakdown

| Task | Deliverable |
|---|---|
| **T0** | `AiProposal` + `proposal` on `CaptureNoteDoc`; **`captureNotesRepo`'s JSON boundary + `CaptureNotePatch`**; `captureNotes.proposal` attribute in `setup-appwrite.ts`; `.env.example`; **Priya Nair's two seeded sections + every fixture/count update** (D-M10-1, D-M10-10, Reachability) |
| **T1** | `src/domain/aiFiling.ts` — `buildProposalRequest`, `validateProposal`, `applyProposal` (D-M10-5). 100 % gated |
| **T2** | `src/data/session.ts` extraction + `actions.ts` rewire (D-M10-9). Pure move, zero behaviour change |
| **T3** | `src/data/gemini.ts` — `GeminiClient`, the pinned model, the `fetch` adapter, the fake (D-M10-6) |
| **T4** | `app/api/ai/propose/route.ts` — auth, the server `ai` gate, server-side loading, validate, persist (D-M10-3, D-M10-4) |
| **T5** | `applyAiProposal` action + `createCaptureNote` narrowing (D-M10-2, D-M10-7) |
| **T6** | `NoteCard` — the proposal strip, "Fill out with AI", the widened `'filed'` copy (D-M10-2, D-M10-8) |
| **T7** | `CaptureView` wiring (both propose triggers) + `app/(app)/capture/page.tsx` + the Rule #7 composition test (D-M10-8) |

**Why the schema and the repo are one task.** `proposal` is a **required** field on `CaptureNoteDoc`
(every other field on that type is), so adding it makes `toCaptureNoteDoc` and every `CaptureNoteDoc`
fixture in the suite a type error until the repo maps it. This project verifies all four gates at
**every** task commit, so a task that leaves `tsc` red is not a valid stopping point. They land
together.

## Risks this design is deliberately guarding

- **A key that leaks client-side.** One file reads `process.env.GEMINI_API_KEY`, and a test asserts no
  `'use client'` module imports `src/data/gemini.ts`.
- **A client-only gate.** D-M10-4 requires a server test proving the Gemini client is never called
  with `ai: false` — asserting the 403 alone would pass even if the call were made first.
- **An optimistic "filed".** D-M10-7 orders the two writes and returns the server's own values. M7's
  I1 was exactly this defect; M9 was built on avoiding it.
- **Trusting the model.** Every invariant D9 states is enforced in `applyProposal`, re-checked against
  live data, with a named refusal reason per rule. The probe showing the model complying is evidence,
  not a guarantee.
- **The ungated surfaces.** `vitest.config.ts` covers neither `app/**` nor `src/capture/**`, so T5's
  route and T7/T8's UI have **no coverage gate at all** (systemic residual N9 — do not edit the
  config). Every implementer on those tasks must break each guard, watch a **named** test fail,
  restore, and report the exact output.
- **Assertions that name a behaviour they cannot detect.** This project's dominant defect: M8 shipped
  five, M9 found three more inside code that had already passed a mutation round. Hand-trace the
  load-bearing oracles; a passing suite is not evidence.

## Known residual, accepted

**`proposal.sectionTitle` is a snapshot.** Rename a section after filing and the `✓ Filed to … · …`
line still shows the title as it was when the proposal was made. The alternative — resolving titles
live — means adding a `sectionsRepo.listAll` read to `getCaptureData`, widening a loader that
deliberately reads three collections and adding a pagination surface, to keep a *historical record*
current. The snapshot is the honest record of where the note was filed at the time. Revisit if M14's
section-rename flow makes stale titles visible enough to matter.
