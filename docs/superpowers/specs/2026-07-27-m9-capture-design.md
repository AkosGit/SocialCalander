# Milestone 9 — Capture inbox — Design

**Date:** 2026-07-27
**Roadmap:** `docs/superpowers/plans/2026-07-23-social-calendar-v1.md` §"Milestone 9"
**Spec:** `WORKFLOWS.md` §10 (Capture View), §21 D9 / D13 / D15, Appendix B (demo dataset)
**Prototype:** `Social Calendar.dc.html` L801-870 (the capture view + its state)
**Branch:** `build/social-calendar-m9` — base `a0eb00e` (main HEAD after M8 merge)

---

## Goal

`/capture`, today a `<ViewShell title="Capture" />` stub, becomes the real capture inbox: a single
input that recognises a person by first name, a voice-recorder placeholder, and an inbox whose notes
can be marked processed or dismissed — all scope-aware, with the AI banner in its off state.

M9's point is **capture upstream of structure**: a thought gets recorded in one keystroke without
first choosing a person, and filing happens later. That is why the note, not the person, is the
entity, and why an unmatched note is a first-class citizen rather than an error.

## What M9 builds on (existing interfaces — do NOT re-create)

- `src/data/schema.ts`: `COLLECTIONS.captureNotes = 'captureNotes'` is already declared (L5), and
  `scripts/setup-appwrite.ts:83`'s loop over `Object.values(COLLECTIONS)` already **creates** the
  collection — with **zero attributes**. Exactly the state `tasks`/`gifts` were in before M6-T0 /
  M7-T0. `SettingsDoc.ai` is a provisioned boolean (setup script L100).
- `src/domain/scope.ts`: `Scope`, `scopeIds`, `firstName(name)` — **`firstName` already exists** and
  is what `matchPerson` must use; do not write a second name splitter.
- `src/domain/people.ts`: `initials`, `avatarHue`.
- `src/data/repositories/`: `tasksRepo` / `giftsRepo` are the repo template (`listToExhaustion` with
  base queries on every page, `ownerPermissions`, injected `Clock`). M8's T3.5 paginated the last
  three unpaginated reads, so **every** repo read in this codebase now pages — match that.
- `app/(app)/actions.ts`: `withSession` (Rule #8). `getMapData`/`setPersonAddress` (M8) are the
  loader and mutation shapes.
- `app/(app)/map/page.tsx` (M8 T7) is the structural template for `app/(app)/capture/page.tsx`: a
  client component, mount-load behind an `active` ref, `useScopeStore` subscription, **no** `started`
  latch (that exists only for `getTasksData`'s write side effect).
- `src/ui/`: `Avatar`, `EmptyState`, `NeuButton`, `Chip`, `SegmentedControl`.

---

## KEY CONTRACT DECISIONS

### D-M9-1 — `CaptureNoteDoc`

```ts
type CaptureNoteState = 'pending' | 'processed' | 'dismissed' | 'filed'
type CaptureNoteSource = 'text' | 'voice'

interface CaptureNoteDoc {
  $id: string
  text: string              // the captured thought, or the voice placeholder transcript
  personId: string          // '' = unmatched (D-M9-3)
  state: CaptureNoteState
  source: CaptureNoteSource
  durationSec: number       // 0 for text notes; the recorded length for voice (§10.2)
  capturedAt: string        // ISO datetime — the inbox orders on this, newest first
  updatedAt: string
}
type CaptureNoteCreate = Omit<CaptureNoteDoc, '$id' | 'updatedAt'>
```

**`'filed'` is included although M9 can never produce it.** §10.4 defines three terminal displays
(Filed / Processed / Dismissed) and only AI filing (M10) reaches `'filed'`. Including it now costs
one unreachable union member and a rendering branch; omitting it would force M10 to widen a stored
enum after rows already exist. The renderer handles it, and a test asserts the display copy, but
**no M9 code path writes it** — that is deliberate and must not be "fixed" by inventing a writer.

**M9's `'filed'` display omits §10.4's section half (added 2026-07-28, M9-T6 wave).** §10.4's copy is
`✓ Filed to {Person} · {Section}`, but the shape above carries **no section field**: `{Person}` is
derivable from `personId` against the `people` list, and `{Section}` is not derivable from the note
at all. M9's `NoteCard` therefore renders **`✓ Filed to {Person}`** — and **`✓ Filed`** alone when
`personId` resolves to nobody — and "a test asserts the display copy" above means exactly those two
strings. The alternative, a hard-coded or placeholder section, would make the card claim a section
that does not exist; saying less is better than saying something false, and it leaves no landmine for
M10 to defuse. M10 adds a section reference to the schema when it builds real AI filing and widens
the copy to §10.4's full form in that same wave.

`personId` is `''` for unmatched, following `TaskDoc`'s D-M6-4 precedent rather than M7's
"never `''`" — an unmatched note is the whole point of capture-before-structure.

Provisioned attributes (T0), mirroring M7's block: `text` (string 2048, req), `personId` (string 36,
opt), `state` (string 16, opt), `source` (string 16, opt), `durationSec` (integer, opt),
`capturedAt` (string 32, opt), `updatedAt` (string 32, opt). **No index** — unlike M7's per-person
reads, the inbox is a single unfiltered `listAll` and scope is applied in memory, so a `personId`
index would serve no query. The comment must say so, or a later reader will "fix" its absence.

### D-M9-2 — `matchPerson` matches on first name, case-insensitively, on word boundaries

`matchPerson(text, people)` returns one of three results:

```ts
type MatchResult =
  | { kind: 'matched'; personId: string }
  | { kind: 'ambiguous'; personIds: string[] }   // D15 — nothing pre-selected
  | { kind: 'unmatched' }
```

It compares each non-archived person's `firstName(name)` against the note's words, case-insensitively
and on **word boundaries** — so "Sam" matches "Sam said hi" but not "Samantha called" and not
"flotsam". Punctuation adjacent to a word does not defeat the match ("Priya, call her" matches).
Ties are resolved by D15, never by guessing: two or more distinct people matching **any** first name
in the text yields `ambiguous` with every candidate id and **no pre-selection**.

Deliberately **not** built: last-name matching, nickname resolution, fuzzy/edit-distance matching.
§10.1 says "recognize a person by **first name**", and every additional matcher is a new way to
guess wrong at exactly the moment D15 says never to guess.

**A person whose first name contains no letter and no digit never matches anything (added 2026-07-30,
whole-branch review, finding I2).** The guard is `!/[\p{L}\p{N}]/u.test(first)`, not `first === ''`.
The narrower form was a live D15 violation, because such names are creatable through the product's own
UI: `NewPersonModal` gates Create on `name.trim() !== ''` and `createPersonAction` adds no validation,
so a person named `-` — a plausible placeholder for someone whose name you don't have yet — passes
`firstName()`, survives `escapeRegExp` untouched, and builds `/\b-\b/i`, which matches **any**
hyphenated word in ordinary English. `Tomas is training for the half-marathon` then returned
`{ kind: 'matched' }` for the placeholder, and `CaptureView` **wrote** that `personId` — a note
auto-filed to somebody the user never named. `...` (matching `wait...what`), a lone U+200B (which
JS's `\s` does not trim) and `'` (matching `don't`) all reached the same write. Where two candidates
existed the harm inverted into a spurious `ambiguous`, burying the real candidate — including a third
bogus option in D-M9-6's headline two-Priya picker.

The guard is about *matchable content*, not emptiness: `Jo+Ann Rivera` has letters and must keep
matching (`escapeRegExp` is what makes its `+` safe). Both governed call sites (D-M9-5) inherit the
fix from this one predicate.

### D-M9-3 — Scope: unmatched notes appear only under Everyone

`inboxScopeFilter(notes, scope, people)`:
- `everyone` → every non-dismissed note, matched or not.
- `circle` / `person` → only notes whose `personId` is in scope. **Unmatched notes are hidden**,
  because §10.4 says so and because an unmatched note belongs to nobody, so no person scope can
  legitimately claim it.

This is the inverse of M8's list mode (which deliberately *included* people the map excluded), and
the difference is intentional: there, the extra rows were still in scope; here they are not.

**Capture-under-scope consequence (added 2026-07-27, M9-T5 wave).** This rule collides with §10.1's
"the note lands at the top of the inbox instantly": a capture made under a `person`/`circle` scope
that is *unmatched* or *ambiguous* (D15 → written `personId: ''`) is hidden by this very filter, so
it never appears in the view that just created it. The resolution keeps both rules intact rather than
weakening either — nothing is auto-assigned (D15's "never guess" holds; D-M9-3's scope rule holds),
and `CaptureView` (T7) surfaces a brief confirmation naming where the note went and how to reach it
(e.g. "switch to Everyone to file it"). `CaptureBar` (T5) never guesses a person and renders no such
confirmation — it reports only the raw capture and surfaces write *failures*; both `matchPerson` and
this message live in T7, which holds the `people` list and the current scope. This is why T5's
callbacks carry raw text / elapsed seconds, not a resolved `personId`.

**Broadened — the confirmation is owed for EVERY way a capture can vanish, and it is decided by the
filter, not by `personId` (added 2026-07-30, whole-branch review, finding I1).** The paragraph above
enumerated only the `personId: ''` routes, and that enumeration was the bug: a capture that *matches*
a person **outside the current scope** disappears identically. Scoped to Lena, typing
`Tomas is training for the marathon` writes the row successfully, `scopeIds` yields `Set(['lena'])`,
the note is filtered out, and — because the old condition was `input.personId === ''` — no
confirmation appeared, no card appeared, and no error appeared. The input cleared, which is this
app's only "it worked" signal, so the honest reading of the screen was "nothing happened"; the natural
recovery is to retype and produce a duplicate row. Same harm, same view, unenumerated route.

The rule is therefore restated so it cannot be enumerated wrong again: **`CaptureView` asks
`inboxScopeFilter` whether the saved note landed in the current view, and shows a confirmation
whenever it did not.** The filter is already the single owner of the scope rule (see
`getCaptureData`'s seam comment), so the confirmation now derives from the same predicate that hid the
note instead of re-deriving "would this be hidden?" from `personId`. Any future scope rule change
updates one function and the message follows.

Two messages, both verbatim, both U+2014 em dash:

- `personId === ''` (unmatched / ambiguous — nothing to file it under yet):
  **`Saved to the inbox without a person — switch to Everyone to file it.`**
- `personId !== ''` (matched, but that person is out of scope):
  **`Saved to {Person} — switch to Everyone to see it.`**

The second says *see*, not *file*: the note is already filed to somebody, so the only thing the user
lacks is visibility. Both name Everyone rather than the matched person's own scope because Everyone is
always a correct answer and the user does not have to already know where the note went.

The confirmation is also **suppressed if the user has changed scope while the write was in flight** —
gated on the scope key captured at submit time still matching the current one. Advice to "switch to
Everyone" is false once they are already in Everyone and the note is visibly listed. This closes
residual M9-T7-N1 in the same condition; there is deliberately **one** mechanism, not two.

### D-M9-4 — Dismissed notes disappear; processed notes stay and dim

§10.4 gives Dismiss "removes the note" and Mark as processed "✓ Marked as processed (card dims)".
So `dismissed` is a **soft delete** — the row persists (an accidental dismiss is otherwise
unrecoverable and the collection is the user's own thinking) but no surface lists it. `processed`
stays visible and dimmed. The header count "Inbox · {n} to file" counts **pending only**.

### D-M9-5 — The voice recorder records nothing (D13)

The 🎙 button starts a **timer only**. No `MediaRecorder`, no `getUserMedia`, no audio blob, no
STT — D13 defers all of it, and asking for microphone permission to then discard the audio would be
a privacy cost with zero user benefit. Stopping writes a note with `source: 'voice'`, the elapsed
`durationSec`, and the placeholder text **`Voice note — transcript will land here.`** Recording
state is view-local; a live timer updates each second and stops on unmount.

**`matchPerson` must NEVER run on a voice note — at write time or at render time (added 2026-07-28,
M9-T7 wave).** The placeholder above is *system-authored*: it contains no user content, so there is
no name in it to recognise. But it does contain the word **"will"**, so on an account with a person
named **Will**, `matchPerson` (D-M9-2) matches `\bWill\b` and returns `matched` for **every** voice
note ever recorded. Two code paths reach the placeholder and both are governed by this rule:

- **The write path (`CaptureView`, T7):** a voice note is created with `personId: ''`
  unconditionally. It never consults the matcher.
- **The render path (`NoteCard`, T6):** the card re-runs `matchPerson` for any note with
  `personId === ''` to choose its picker's candidates. For `source: 'voice'` it must **not** — a
  voice note with no person always gets the general "assign to anyone" picker, never the D15
  "which one?" candidate picker.

The render path was the live half: it was found by the T7 review, after T6 had already shipped and
been approved. Left unfixed, a voice note would render a one-option "Which one?" picker naming Will
— falsely implying the system had recognised someone in an empty transcript (the M7-I1 "never claim
more than you know" class), and, because the candidate picker *replaces* the general one, leaving the
note assignable to **nobody but Will**. Nothing was ever auto-written, so D15's core invariant held
throughout; the defect was in what the card claimed and what it took away.

The rule generalises past M9: `matchPerson` is for text the **user** wrote. Any future system-authored
note body (an import, a template, an M10 AI summary) must be excluded from matching the same way.

**D13 must revisit the key this exclusion uses (added 2026-07-30, whole-branch review, residual
M9-T7-N3).** The render path keys on `source === 'voice'`, not on the placeholder string, which is
correct while the placeholder is the *only* thing a voice note's `text` can be. When D13 ships real
transcription, a spoken "Priya got a raise" becomes genuinely user-authored text and will still be
denied D15's two-candidate picker, falling back to the general one. That is the conservative direction
(a less specific picker, never a false claim), so it stays as shipped — but D13 owns re-keying this
from `source` to "is this body system-authored?" once a voice note's text can be the user's own words.

**Rejected callbacks: the composition point owns the `catch`; the leaves rely on their prop contract
(added 2026-07-30, whole-branch review, residual M9-T6-N6 — a `src/capture/**`-wide ruling, decided
once for the directory).** `NoteCard.run`, `CaptureBar.submitText` and `CaptureBar.stopRecording` all
`await` an injected callback with no `try`/`catch`, so a callback that *rejects* would leave
`pending` stuck `true` and wedge the affordance. This has **no reachable trigger in M9**: every
callback those leaves receive is one of `CaptureView`'s `submitCapture`, `runNoteWrite` or
`handleToggleAi`, and each wraps its own await in `try`/`catch` and cannot reject. Adding
`try`/`finally` to the leaves now would be untestable dead code — the thing this milestone's own
lessons warn against shipping. The contract is stated in both prop docs (`Promise<{ error: string } |
void>`) and is recorded here so it survives the ledger: **a new caller must not let a rejection
escape into a `src/capture/**` leaf.** M10's proposal-apply and "Fill out with AI" paths are the next
callers this binds.

### D-M9-6 — The demo seed gains a ninth person so D15 is reachable (human-approved 2026-07-27)

All eight demo people have unique first names, and the roadmap's own User Test concedes the point —
"**If** two demo people shared a first name, you'd get a picker." As written, M9's headline D15
behaviour would ship with no way for a human to exercise it: the same "surface with no reachable
path" shape as M7's D-M7-4 and M8's D-M8-5, and a Rule #2 miss.

The seed therefore gains **Priya Raman** (Work, Vienna), so `Priya got a raise` yields a real
two-candidate picker. Appendix B and the roadmap's User Test are amended in the same wave.
`seed.test.ts`'s count assertions (8 people; Family 2 / Close Friends 3 / Work 2 / New People 1)
become 9 and Work 3 — a disclosed, mechanical change, exactly like M8-T0's Lena address edit.

### D-M9-7 — Appendix B's two seeded capture notes are honoured

Unlike events (M5), tasks (M6) and gifts (M7) — all of which deliberately seeded nothing — Appendix
B **explicitly specifies** "two seeded capture notes (Priya new job, Tomas half-marathon)". M9
seeds them: one matched to Priya Nair, one to Tomas Rehak, both `pending`, both `source: 'text'`.

**Correction — the seed does not demonstrate D15 (added 2026-07-28, M9-T6 wave).** This paragraph
originally closed "the Priya note now matches **two** people, so on a fresh seed the inbox already
demonstrates D15." That overstates what ships. The seeded Priya note's *text* names a first name two
people now share, but `seed.ts` writes the row with `personId` already resolved to Priya Nair's `$id`
— deliberately, because a seeded note is a record of a decision already made (the demo narrative is
about Priya Nair's new job), and `seed.ts`'s own comment forbids routing it through `matchPerson`.
So the inbox renders it as **assigned to Priya Nair, with no picker**.

That is the correct behaviour, and it fixes the rule `NoteCard` (T6) follows: **the D15 picker is
keyed on `personId === ''`, never on `matchPerson(text)` alone.** An already-assigned note — seeded
or user-assigned — must never be dragged back into a "which one?" question, which would re-open a
filing the user (or the seed) already decided.

D15 is still reachable, through a **fresh capture** rather than the seed: capturing "Priya got a
raise" makes T7 write the note unmatched (`personId: ''`, per D15's never-guess rule), and *that*
note is the one whose card offers the two-candidate picker. D-M9-6's ninth person is what makes that
fresh capture ambiguous in the first place, so its purpose is unchanged — only the claim about the
seed is corrected. The M9-T3 residual ("the D15 fixture test asserts the two Priyas *differ*, not
that the picker *fires*") is the same gap seen from the test side; T6's `NoteCard` tests are where
the picker is actually exercised.

### D-M9-8 — The AI banner's button really toggles `settings.ai` (human-approved 2026-07-27)

§10.3 specifies a banner **and** a "Turn on AI autofilling" button, but no action anywhere updates
settings, so the button would have had nothing to call. M9 adds `setAiEnabled(on: boolean)` plus the
`settingsRepo` update behind it, so both §10.3 states are real and reachable.

M9 ships the **banner only** — no proposal strip, no "Fill out with AI", no Gemini. Turning AI on in
M9 flips the copy to "AI auto-filing is on — proposals are never applied without your approval.
Sensitive sections are excluded." and nothing more happens, because M10 builds what it turns on.
That is honest (the copy promises approval, not proposals) and it means M10 inherits a working
switch instead of building one.

---

## Task breakdown

| Task | Deliverable |
|---|---|
| **T0** | `CaptureNoteDoc` + types in `schema.ts`; `captureNotes` attributes in `setup-appwrite.ts` (D-M9-1) |
| **T1** | `src/domain/capture.ts` — `matchPerson`, `inboxScopeFilter`, `pendingCount`, state transitions (D-M9-2/3/4) |
| **T2** | `captureNotesRepo` (`listAll` paged, `create`, `update`, `remove`) |
| **T3** | Seed: Priya Raman + the two capture notes; Appendix B + User Test amendments (D-M9-6/7) |
| **T4** | Actions: `getCaptureData`, `createCaptureNote`, `setCaptureNoteState`, `assignCaptureNote`, `setAiEnabled` (D-M9-8) |
| **T5** | `src/capture/CaptureBar.tsx` — quick capture + the voice recorder placeholder (D-M9-5) |
| **T6** | `src/capture/NoteCard.tsx` — the note card, its states, and the D15 picker |
| **T7** | `src/capture/CaptureView.tsx` — AI banner, inbox, triage, scope, header count |
| **T8** | `app/(app)/capture/page.tsx` wire + the Rule #7 composition test |

## Risks this design is deliberately guarding

- **Guessing at an ambiguous match.** D15 exists because auto-filing the wrong person is worse than
  filing nothing. `matchPerson` returns candidates, never a winner, and no UI pre-selects one.
- **A word-boundary bug that silently over-matches.** "Sam" inside "Samantha" is the canonical case;
  T1's tests must cover substring, prefix, suffix and punctuation-adjacent forms.
- **The unreachable-state trap, twice.** `'filed'` (D-M9-1) and the AI "on" banner (D-M9-8) are both
  deliberately reachable-but-inert in M9. Each is documented here so a reviewer can distinguish
  "intended and recorded" from "shipped by accident" — the distinction M7 and M8 each had to make.
- **Five decorative tests in M8.** 100 % branch coverage does not prove a predicate right. Every
  guard in M9 must be broken, watched to fail, and restored — and reported.
