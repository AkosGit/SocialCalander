# Milestone 7 — Gift ideas + Given history — Design

**Date:** 2026-07-26
**Roadmap:** `docs/superpowers/plans/2026-07-23-social-calendar-v1.md` §"Milestone 7"
**Spec:** `WORKFLOWS.md` §5.6 (Threads & gifts tab), §2 ("Gift idea / gift history"), §17 (demo dataset), §21 D10
**Prototype:** `neumorphism-design-spec-pages/project/Social Calendar.dc.html` L388–412 (gift card), L1557–1569 (its state)
**Branch:** `build/social-calendar-m7` — base `ccbe6be` (main HEAD after M6 merge)

---

## Goal

The **right-hand half** of the profile's *Threads & gifts* tab: a per-person list of gift ideas
(add, toggle "sorted?", set an optional occasion, remove) plus the **Given** history below it,
grouped by year descending. M6 built the left-hand half (`ThreadsCard`); M7 completes the tab and
therefore the profile.

## What M7 builds on (existing interfaces — do NOT re-create)

- `src/data/schema.ts`: `COLLECTIONS.gifts = 'gifts'` and `COLLECTIONS.giftHistory = 'giftHistory'`
  are already declared (L5); both collections are created by the setup loop with **zero attributes**
  provisioned — exactly the state `tasks`/`taskLists` were in before M6-T0. No `GiftDoc` /
  `GiftHistoryDoc` type exists yet; **T0 adds them.**
- `src/profile/ThreadsCard.tsx` (M6 T8) is M7's closest template and should be read before writing
  `GiftsCard`: same tab, same card chrome (`tokens.surface.base`, `radius.card`,
  `shadow('raised','cardL')`, `padding: '24px 26px'`, a 14.5px Sora `<h3>`), same add-input +
  **+ Add** button, same optimistic-write-then-rollback shape including the `catch` arm for a
  genuinely rejected promise. Do **not** modify `ThreadsCard`.
- `src/profile/ProfileView.tsx` L194-199: the *Threads & gifts* tab is already a two-column
  `auto-fit minmax(320px, 1fr)` grid whose left cell is the real `ThreadsCard` and whose right cell
  is `<EmptyState>Gift ideas will show up here.</EmptyState>`. **M7 replaces only that right cell.**
- `app/(app)/actions.ts`: `withSession` (Rule #8 never-throw → `{error}`); `getProfileData` (L171)
  already returns `{ person, sections, tasks }` — M7 adds `gifts` and `giftHistory` alongside,
  exactly as M6-T8 added `tasks`. `createTask`/`updateTask`/`deleteTask` (L476-521) are the mutation
  shape the gift actions mirror.
- `src/data/repositories/tasksRepo.ts`: the repo pattern both new repos mirror — `ID.unique()`,
  `ownerPermissions(userId)` (from `../seed`), an injected `Clock`, `Create = Omit<Doc,'$id'|'updatedAt'>`,
  a `toXDoc` mapper, a `Patch = Partial<Pick<Doc, …>>`, and **`listToExhaustion`** cursor paging
  (PAGE_SIZE=100, `Query.cursorAfter`, terminate on the first short page) with `baseQueries` carried
  on **every** page.
- `src/ui/`: `NeuButton`, `EmptyState`. `src/design/tokens.ts`: `accent.pink` (#E284B3, the sorted
  check), `accent.pinkText` (#E9A6C6, the occasion chip), `accent.coral` (errors + the ✕ hover),
  `text.placeholder` (#6A7288), `text.label` (#7C8399, the "GIVEN" micro-heading).
- `app/(app)/profile/[id]/page.tsx`: the `Loaded` type + mount-load that threads loader output into
  `ProfileView`. M7 widens it the same way M6-T8 did with `tasks`.

---

## KEY CONTRACT DECISIONS

### D-M7-1 — `GiftDoc` / `GiftHistoryDoc`

```ts
interface GiftDoc {
  $id: string
  personId: string   // ALWAYS a real person — unlike TaskDoc, '' is never valid (see below)
  title: string
  occasion: string   // '' = no chip; otherwise rendered as "✦ {occasion}"
  sorted: boolean    // §5.6's "sorted?" — handled/bought, NOT given (D-M7-3)
  order: number      // append-only position within that person's list
  updatedAt: string
}
type GiftCreate = Omit<GiftDoc, '$id' | 'updatedAt'>

interface GiftHistoryDoc {
  $id: string
  personId: string
  title: string
  givenAt: string    // 'YYYY-MM-DD' — the Given list groups on its YEAR (D-M7-5)
  updatedAt: string
}
type GiftHistoryCreate = Omit<GiftHistoryDoc, '$id' | 'updatedAt'>
```

**`personId` is never `''`.** M6's D-M6-4 allowed unassigned tasks because the board is a
global surface where a card can exist before it has an owner. A gift idea has exactly one
creation site — a person's own profile card — so there is no moment at which it lacks a person.
No unassigned branch is written, and none is tested, because none can occur.

Provisioned attributes (T0), mirroring the M6 `tasks` block: `gifts` — `personId` (string 36,
req), `title` (string 256, req), `occasion` (string 128, opt), `sorted` (boolean, opt), `order`
(integer, opt), `updatedAt` (string 32, opt). `giftHistory` — `personId` (string 36, req),
`title` (string 256, req), `givenAt` (string 16, opt), `updatedAt` (string 32, opt). Indexes:
`gifts.personId_idx` and `giftHistory.personId_idx` (both Key) — unlike the board, **both** reads
are per-person filtered, so both collections get the index. Attribute waits before index creation
follow the M6 `waitForAttributeAvailable` precedent (F2).

### D-M7-2 — The occasion is free text, not a picker over the person's real dates

§5.6 shows "✦ Birthday · Mar 14" and the prototype stores it as one opaque string (`occ`). A
picker driven by the person's actual key dates would be prettier, but the prototype's own second
example ("✦ Ceramics fair · Jul 28") is a section date while a real user's occasion is just as
often something the app has never stored ("Housewarming"). A picker would therefore need a
free-text escape hatch anyway, and would drag the profile's derived date set into a card that
otherwise needs nothing but its own two collections. M7 stores and renders the string the user
typed. **Recorded as an upgrade candidate, not a defect.**

### D-M7-3 — "sorted?" means handled, not given; it is not a strike-through

The prototype (L1558-1562) makes this precise and M7 matches it exactly: a sorted idea renders a
**pink ✓** (`accent.pink`) in an *inset* box and its title dims to `text.placeholder` — it does
**not** get a strike-through. That is the visible difference from `ThreadsCard`, whose done
threads *do* strike through, and it is deliberate on both sides: a done thread is finished, a
sorted gift idea is still an idea you are about to act on. Toggling is reversible and the idea
stays listed either way.

### D-M7-4 — The Given history is written by an explicit "Mark as given" action

WORKFLOWS §5.6 describes the Given list only as something you *see*, and the prototype hardcodes
it (`giftHistAll`, L1568) — so the spec as written leaves `giftHistory` a collection with no
reachable write path. That would violate Rule #2 ("no milestone may end in a state only verifiable
by the automated tests"): the User Test's "see the Given history below with years" would show an
empty list forever.

M7 therefore gives each idea a **"Mark as given"** control alongside the remove ✕. It writes one
`giftHistory` row (`givenAt` = today, `title` = the idea's title) and removes the idea, which is
also what makes the history "guard against repeats" (§5.6) — a given gift stops occupying the
ideas list. The demo seed is **not** extended (M5 and M6 did not seed events or tasks either;
consistency beats a one-off).

**Ordering inside the action: create the history row first, then delete the idea.** If the delete
fails the user keeps both rows — visible, correctable, nothing lost. The reverse order would lose
the idea outright when the history write fails. The action returns an `{ error }` on either failure
(Rule #8); the create-then-delete residue is the accepted, documented trade-off.

**Amended at the whole-branch review (finding I1) — the residue must be visible, not merely
present.** As first shipped, the delete-failure path returned a bare `{ error }` and the client
rolled its *whole* optimistic state back, deleting the already-committed history row from local
state: the alert said "Recorded it under Given" while the Given list visibly did not contain it, and
the user's natural retry (idea still there, Given empty) created a second, unremovable history row.
The action therefore returns **`{ entry, error }`** on that one path — history committed, delete
failed — and the client restores the idea while KEEPING the committed entry, swapped to its real
`$id`. The ordering above is unchanged; only the reporting of the residue is. The two failure modes
keep their two distinct messages. See the D-M7-7 exception below.

The roadmap's M7 User Test is amended in the same commit as this spec (Rule #4) to exercise the
new control instead of expecting pre-seeded history.

### D-M7-5 — `givenAt` is a full date; the Given list groups by its year, descending

The prototype stores a bare year (`y: '2025'`). Storing `'YYYY-MM-DD'` costs nothing, matches
`EventDoc.date` / `TaskDoc.date`, gives a stable within-year ordering for free, and still renders
exactly the prototype's year column because `givenHistory` derives the year with a slice. Years
descend; within a year, the more recent gift is listed first. A malformed or empty `givenAt`
groups under `'—'`, sorted last — the loader is not allowed to crash a profile over one bad row.

### D-M7-6 — The card filters per person itself (the §18.2 stance, carried forward)

`getProfileData` returns that person's gifts and history already scoped by the repo query, and
`GiftsCard` **still** calls `personGifts(gifts, personId)` / `givenHistory(history, personId)`
itself. This is not redundancy — it is the same defence M6-T8 built into `ThreadsCard` after
§18.2's shared-list bug, and it is what makes the per-person isolation test a real proof rather
than a test of the mock.

### D-M7-7 — Optimistic writes with rollback, including the rejected-promise arm

Every mutation (add, toggle sorted, set occasion, remove, mark given) updates local state
immediately and writes in the background; on `{ error }` **or** a rejected promise the previous
state is restored and the message is shown with `role="alert"`. M6 shipped the `catch` arm only
after the whole-branch review (its Minor 8); M7 writes both arms from the first commit rather
than re-learning it.

**The one deliberate exception (whole-branch review, finding I1):** `markGiftGiven`'s
`{ entry, error }` return — history row committed, idea delete failed — does **not** restore the
previous history state. Restoring it would hide a row the database really holds, which is the
opposite of D-M7-4's "visible, correctable" promise. On that path the idea is restored and the
committed entry is kept. A rejected promise still restores both, because nothing is known to have
been committed.

**Also amended at the review (finding m1):** a rollback reverts only while the row still holds
exactly what that call wrote. Two overlapping writes to the SAME row would otherwise let the
earlier call's late failure revert the later call's already-confirmed value. Known residual (Minor
N1): if two writes to one row BOTH fail, the screen can settle diverged from the database until a
reload — the closing fix is to extend the `pendingIds` in-flight guard to cover row writes, not
just pending creates, and is deliberately left to a future task.

---

## Architecture

```
src/data/schema.ts                     GiftDoc / GiftHistoryDoc + Create aliases (T0)
scripts/setup-appwrite.ts              gifts + giftHistory attributes and indexes (T0)
src/domain/gifts.ts                    pure core — the primary test surface (T1)
src/data/repositories/giftsRepo.ts     CRUD + listByPerson, paged to exhaustion (T2)
src/data/repositories/giftHistoryRepo.ts  create + listByPerson, paged to exhaustion (T2)
app/(app)/actions.ts                   getProfileData extension + 5 mutations (T3)
src/profile/GiftRow.tsx                one idea: sorted box, title, occasion chip + editor, given, ✕ (T4)
src/profile/GiftsCard.tsx              the card: ideas, add input, Given history (T5)
src/profile/ProfileView.tsx            the right grid cell + page/loader wiring + composition test (T6)
```

### Pure core (`src/domain/gifts.ts`)

```ts
personGifts(gifts, personId): GiftDoc[]        // that person only, sorted by order then $id
nextGiftOrder(gifts): number                   // max+1 over the given list, 0 when empty
toggleSorted(gifts, id): GiftDoc[]             // flips `sorted`; no-op on unknown id
setOccasion(gifts, id, occasion): GiftDoc[]    // trims; '' clears the chip; no-op on unknown id
removeGift(gifts, id): GiftDoc[]               // no-op on unknown id
givenEntry(gift, today): GiftHistoryCreate     // D-M7-4's promotion shape (no persistence here)
givenHistory(history, personId): GivenYear[]   // GivenYear = { year: string; items: GiftHistoryDoc[] }
                                               // that person only; years descending; within a year
                                               // newest first; bad/empty givenAt → year '—', last
```

All total, synchronous, side-effect-free; documents in, documents out, inputs never mutated.
`src/domain/**` is coverage-gated at 100% branch, so every negative branch above needs its own
named test.

### Data flow

`app/(app)/profile/[id]/page.tsx` mount-loads `getProfileData(id)` → `{ person, sections, tasks,
gifts, giftHistory }` → `ProfileView` passes `gifts` / `giftHistory` / `person.$id` into
`GiftsCard` → the card seeds local state once (same rationale as `ThreadsCard`: the page keys
`ProfileView` by `loaded.person.$id`, so person→person navigation remounts) → a user action
mutates local state and fires the matching server action → `{ error }` or a rejection restores the
previous state and renders the message.

### Error handling

Loader `{ error }` stays the page's existing fatal branch. A mutation `{ error }` is non-fatal:
roll back, render `role="alert"`, keep the card usable.

### Testing

- **Unit** (`src/domain/gifts.test.ts`): every branch, including the negative ones — `toggleSorted`
  / `setOccasion` / `removeGift` with an unknown id, `setOccasion` with whitespace-only input
  (clears), `nextGiftOrder` on an empty list, `personGifts` returning nothing for a person with
  none *and* excluding another person's ideas, `givenHistory` with two years (descending), two
  entries in one year (newest first), a malformed `givenAt`, and an empty history.
- **Repo** (`giftsRepo.test.ts`, `giftHistoryRepo.test.ts`): create/update/remove/listByPerson with
  mocked Appwrite, including the paging-to-exhaustion loop and the `personId` filter riding every page.
- **Action** (`actions.test.ts` additions): each new action's happy path, its no-cookie `{error}`
  branch, and `markGiftGiven`'s failure ordering — a failed delete leaves the history row created
  and returns `{ entry, error }` (the committed entry rides along with the error so the client can
  keep it — see the I1 amendment under D-M7-4), while a failed history write returns a bare
  `{ error }` with the idea untouched and `deleteDocument` never called.
- **Component**: `GiftRow` (unsorted vs sorted rendering, occasion chip present vs absent, opening
  and committing the occasion editor, clearing it, remove, mark given), `GiftsCard` (add via Enter
  and via + Add, empty-state copy verbatim, per-person isolation, Given list grouped by year
  descending, rollback on `{error}` and on a rejected promise).
- **Composition** (Rule #7): render the real `ProfileView` on the *Threads & gifts* tab with both
  cards mounted, add a gift idea, and assert it appears **only** in the gifts card while the
  threads card is unaffected — the wire between `ProfileView`, `GiftsCard`, `GiftRow` and the
  pure core, across the T4/T5/T6 boundary.

---

## Task plan

| Task | Deliverable |
|------|-------------|
| **T0** | `GiftDoc`/`GiftHistoryDoc` (+ `Create` aliases) in `schema.ts`; `gifts` + `giftHistory` attributes and both `personId_idx` indexes in `scripts/setup-appwrite.ts` |
| **T1** | `src/domain/gifts.ts` — the whole pure core + unit tests |
| **T2** | `giftsRepo` + `giftHistoryRepo` (paged to exhaustion) + tests |
| **T3** | `getProfileData` returns `gifts`/`giftHistory`; `createGift`, `updateGift`, `deleteGift`, `markGiftGiven` actions + tests |
| **T4** | `src/profile/GiftRow.tsx` + tests |
| **T5** | `src/profile/GiftsCard.tsx` (ideas + add input + Given history) + tests |
| **T6** | Wire into `ProfileView`'s right grid cell + `app/(app)/profile/[id]/page.tsx` + composition test (Rule #7) |

One commit per task (test → red → impl → green → commit), a per-task review, then a whole-branch
review before merging to `main`.

## Out of scope

- **Extending the demo seed with gifts** (D-M7-4) — M5 and M6 seeded neither events nor tasks.
- **An occasion picker over the person's stored dates** (D-M7-2) — recorded upgrade candidate.
- **Editing a Given entry, or un-giving one** — §5.6 describes Given as a read-only history.
- **Gift occasions on the calendar** — §7's pink profile dates come from section date inputs; a
  free-text occasion string (D-M7-2) is not a date and does not enter `collect`.
- **Hard-delete cascade of a person's gifts** — D10 lists gifts in the cascade, but the cascade
  itself is M14 (Settings → delete a person).
- **The known repo pagination follow-up** (`peopleRepo.list`, `circlesRepo.list`,
  `sectionsRepo.listByPerson` still take a single 25-row page) — carried from M5/M6, tracked
  separately as `task_d1934ffd`, not widened here. Both new repos page to exhaustion.
- **M6's four recorded, unfixed carry-overs** (optimistic-column temp `$id`, the two-tab bootstrap
  race, the untrimmed-rename cosmetic, the stale `ThreadsCard` comment) — M7 does not touch the
  board. The stale comment at `src/profile/ThreadsCard.tsx:65` is the only one inside a file M7
  reads; leave it, or a "drive-by" edit lands in a diff no reviewer expected it in.
