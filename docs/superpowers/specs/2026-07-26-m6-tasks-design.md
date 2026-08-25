# Milestone 6 — Tasks (kanban) + threads-as-tasks — Design

**Date:** 2026-07-26
**Roadmap:** `docs/superpowers/plans/2026-07-23-social-calendar-v1.md` §"Milestone 6"
**Spec:** `WORKFLOWS.md` §8 (Tasks view), §5.6 (Threads & gifts tab), §2 ("Open thread"), §21 D12
**Prototype:** `neumorphism-design-spec-pages/project/Social Calendar.dc.html` L712–767 (board), L376–388 (threads card)
**Branch:** `build/social-calendar-m6` — base `4d564d5` (main HEAD after M5 merge)

---

## Goal

A person-linked kanban board whose **dated** cards feed the M5 calendar as teal events, plus
**open threads** implemented as dateless tasks (D12) surfaced per-person on the profile's
*Threads & gifts* tab. No `threads` collection ever exists.

## What M6 builds on (existing interfaces — do NOT re-create)

- `src/data/schema.ts`: `COLLECTIONS.tasks = 'tasks'` and `COLLECTIONS.taskLists = 'taskLists'`
  are already declared; both collections are created by the setup loop with **zero attributes**
  provisioned — exactly the state `events` was in before M5-T0. No `TaskDoc` type exists yet.
- `src/domain/events.ts`: `CalTask { $id, personId, title, date }` and
  `collect({ userEvents, people, sections, tasks? }, scope)` **already accept an injected task
  list** (M5 wrote the seam deliberately — roadmap §"Sequencing": "extension, not rewrite").
  `collect` filters tasks by `scopeIds`, and `evDisplay` already returns the bare title when a
  `personId` matches no person — so an unassigned task is safe on both paths.
  `colorFor('task')` → `tokens.accent.teal`.
- `src/data/repositories/eventsRepo.ts`: the repo pattern — `ID.unique()`,
  `ownerPermissions(userId)`, injected `Clock`, `Create = Omit<Doc,'$id'|'updatedAt'>`, `toXDoc`
  mapper, and `listToExhaustion` cursor paging (PAGE_SIZE=100). Tasks are unbounded-growth, so
  both new repos page to exhaustion.
- `app/(app)/actions.ts`: `withSession` (Rule #8 never-throw → `{error}`); `getCalendarData` is
  the loader shape `getTasksData` mirrors; `saveEvent`/`updateEvent`/`deleteEvent` are the
  mutation shape the task actions mirror.
- `src/state/scopeStore.ts` + `src/domain/scope.ts`: `Scope`, `EVERYONE`, `scopeIds`,
  `firstName`. The board subscribes to the store and re-filters without a refetch (Timeline /
  Calendar pattern).
- `src/profile/ProfileView.tsx` L188: `{tab === 'Threads & gifts' && <EmptyState>…</EmptyState>}`
  — T8 replaces the threads half of that placeholder. Gift ideas stay an M7 placeholder.
- `src/ui/`: `NeuButton`, `NeuSurface`, `Chip`, `EmptyState`, `Avatar`, `Modal`,
  `SegmentedControl`. `src/design/tokens.ts`: `accent.teal` (#5FC6C0), `accent.indigo` (#8F9CFF),
  `text.muted`, `accent.coral`.

---

## KEY CONTRACT DECISIONS

### D-M6-1 — Tasks reference lists by `listId`, never by name

The prototype stores `list: 'To do'` (a name). §8.1 requires that renaming a list **keeps its
tasks**, which under name-keying is a cascade write across every card. Keying on the list's
`$id` makes rename a single-document write and makes duplicate-name validation a pure UI
concern rather than a data-integrity one.

### D-M6-2 — `TaskDoc` / `TaskListDoc`

```ts
interface TaskListDoc { $id: string; name: string; order: number; updatedAt: string }

interface TaskDoc {
  $id: string
  personId: string   // '' = unassigned (D-M6-4)
  listId: string     // '' = a thread — D12: "no board list"
  title: string
  desc: string       // '' when unset
  date: string       // 'YYYY-MM-DD' or '' — a non-empty date ⇒ teal calendar event
  looseEnd: boolean  // true = thread (D12's "loose end" flag)
  done: boolean      // threads only; the board expresses doneness via list membership
  order: number      // position within its list
  updatedAt: string
}
type TaskCreate = Omit<TaskDoc, '$id' | 'updatedAt'>
type TaskListCreate = Omit<TaskListDoc, '$id' | 'updatedAt'>
```

Provisioned attributes (T0), mirroring `events`: `tasks` — `personId` (string 36, req),
`listId` (string 36, opt), `title` (string 256, req), `desc` (string 2000, opt), `date`
(string 16, opt), `looseEnd` (boolean, opt), `done` (boolean, opt), `order` (integer, opt),
`updatedAt` (string 32, opt). `taskLists` — `name` (string 64, req), `order` (integer, opt),
`updatedAt` (string 32, opt). Index: `tasks.personId_idx` (Key) — the per-person threads query
is the one real filtered read. No `listId` index: the board loads every task and groups them in
pure functions, exactly as the calendar does with events.

### D-M6-3 — A thread is `looseEnd: true`, `listId: ''`, `date: ''`; created on the profile

D12 says a thread has *no board list*, so it cannot be created on the kanban. The
*Open threads* card owns creation: an input ("New thread — e.g. send Lena the book link",
Enter or **+ Add**) mirroring M7's gift-idea input. Threads never render on the board, and
board cards never render on the threads card — the two surfaces partition `tasks` on
`looseEnd`. §5.6's "clicking an item toggles it done" flips `done`, which is reversible;
strike-through + a pink check render from `done`, and done threads stay listed (they are not
deleted and do not disappear).

### D-M6-4 — Unassigned tasks are legal; the person chip is the assign affordance

§8.2's "assigned to the scoped person" only defines person scope. Under Everyone / circle
scope, **+ Add task** creates `personId: ''` and the card's person chip renders as a
"Assign a person" picker instead of a name. Nothing is blocked and nothing is guessed
(D15's stance). An unassigned dated task produces no calendar event, because `collect`
filters on `scopeIds` and `''` matches no person — that is correct, not a bug: an event with
no person has nothing to title itself with. The chip is hidden entirely under person scope
(§8.2), where ownership is implied.

**Unassigned cards are visible under group scope and hidden under person scope.** `scopeIds`
never yields `''`, so a naive scope filter would make a just-created unassigned card vanish the
instant it appeared. `boardFor` therefore admits `personId === ''` whenever
`scope.kind !== 'person'`. Under person scope the board is "Tasks for Lena" and unassigned
cards are correctly not hers; no unassigned card can be *created* there anyway, since + Add
task assigns the scoped person.

### D-M6-5 — No intra-list reordering in M6

§8 asks only for moves *between* lists (drag-drop, and ‹ › as the click alternative). `order`
is append-only: a new or incoming card takes `max(order in target list) + 1`. Drop position
within a column is ignored. Reordering within a list is not in the spec and is not built.

### D-M6-5b — Deleting the leftmost list

§8.1 sends a deleted list's tasks "to the neighboring list to the left", which the leftmost list does
not have. `neighborLeft` returns `''` there and `deleteList` falls back to the **first remaining
list** — for the leftmost, the one immediately to its right. §8.1 only offers ✕ while more than one
list exists, so a remaining list is always available and no card is ever orphaned.

### D-M6-6 — Default lists are created lazily by the loader, not at signup

A fresh board needs **To do / Doing / Done** (§8.1). Seeding them in `seedNewUser` would never
reach accounts that already signed up. `getTasksData` therefore creates the three defaults
(orders 0/1/2) when the user has zero lists, then returns them. Idempotent by construction —
it only fires on an empty list set.

The 6 mutations are `createTask`, `updateTask` (the single write behind title, description,
date, list moves and a thread's `done`), `deleteTask`, `createTaskList`, `renameTaskList`, and
`deleteTaskList` (which reassigns its tasks to the left neighbour server-side before removing
the list, so a failed reassignment never orphans a card).

### D-M6-7 — Inline edits commit on blur; structural changes write immediately and optimistically

The board has no Save button (§8.2 is all live inline editing). Title and description are
controlled locally and persisted **on blur, only when changed** — the prototype's `onChange`
is commit semantics, not keystroke semantics. Structural mutations (add, delete, drag, ‹ ›,
date set, date clear, list rename/add/delete) apply to local state immediately and write in
the background; a failed write rolls the local state back and surfaces the error with
`role="alert"`. The board never refetches on a drag — a full reload per move would be
unusable.

### D-M6-8 — The calendar gains tasks through its existing seam

`getCalendarData` additionally returns `tasks: TaskDoc[]`; the calendar page maps dated,
non-thread tasks through `datedTasksToEvents` and passes them to `collect`'s existing `tasks`
argument. No change to `collect`, `evDate`, `monthGrid`, `upcoming`, `agenda`, `eventList` or
`toICS` — M5 wrote them source-agnostic. The teal pill's existing click handler already routes
to `/tasks`; M6 only makes teal pills actually appear.

---

## Architecture

```
src/domain/tasks.ts        pure core — the primary test surface
src/data/repositories/tasksRepo.ts, taskListsRepo.ts
app/(app)/actions.ts       getTasksData + 6 mutations (extended, not replaced)
src/tasks/TaskCard.tsx     one card: collapse, title, chip, desc, date, ‹ ›, delete, drag handle
src/tasks/TaskList.tsx     one column: header (rename/count/delete), cards, + Add task, drop target
src/tasks/NewListPanel.tsx the trailing "New list" panel
src/tasks/TasksBoard.tsx   composition — scope, optimistic state, mutation wiring
app/(app)/tasks/page.tsx   route: mount-load, {error} branch, scope subscription
src/profile/ThreadsCard.tsx  per-person threads (add, toggle done)
```

### Pure core (`src/domain/tasks.ts`)

```ts
interface Board { lists: TaskListDoc[]; tasks: TaskDoc[] }

boardFor(tasks, lists, scope, people): Board   // drops threads; scope-filters cards,
                                               // keeping unassigned under group scope (D-M6-4)
moveTask(board, taskId, toListId): Board       // no-op if same list or unknown id
neighborLeft(lists, listId): string            // '' when the list is leftmost
deleteList(board, listId): Board               // its tasks fall to the neighbor on the LEFT,
                                               // or the first remaining list when leftmost
renameList(board, listId, name): Board         // keeps tasks (free under D-M6-1)
addList(lists, name): { lists } | { error }    // rejects empty + case-insensitive duplicate
datedTasksToEvents(tasks): CalTask[]           // non-thread, date !== '' → CalTask
openThreads(tasks, personId): TaskDoc[]        // looseEnd && personId match, that person only
nextOrder(tasks, listId): number               // max+1 within the list (D-M6-5)
```

All of these are total, synchronous, and side-effect-free; they take documents and return
documents. Persistence is the caller's job, which keeps every branch unit-testable without a
mock Appwrite.

### Data flow

`page.tsx` mount-loads `getTasksData()` → `{ tasks, lists, people }` → `TasksBoard` holds them
in state → `boardFor(…, scope)` derives what renders → a user action mutates local state
through a pure function **and** fires the matching server action → on `{error}` the previous
state is restored and the message shown.

### Error handling

Every action returns `{ error }` (Rule #8) and every surface renders it with `role="alert"`.
The loader's `{error}` is a fatal branch on the page (Timeline/Calendar precedent); a mutation
error is non-fatal — it rolls back and keeps the board usable.

### Testing

- **Unit** (`src/domain/tasks.test.ts`): every branch of the pure core, including the negative
  ones — `deleteList` on the leftmost list, `addList` empty / duplicate / case-differing
  duplicate, `moveTask` with an unknown id, `openThreads` returning nothing for a person with
  none, `datedTasksToEvents` excluding dateless and thread tasks.
- **Repo** (`*Repo.test.ts`): create/update/remove/list with mocked Appwrite, plus the
  paging-to-exhaustion loop.
- **Component**: `TaskCard` (collapse summary vs expanded, chip hidden under person scope,
  arrows hidden at the board edges, "On the calendar · {date}" appearing only when dated),
  `TaskList` (rename, delete shown only while >1 list exists, drop ring), `NewListPanel`
  (disabled until non-empty, duplicate rejected), `ThreadsCard` (add, toggle strikethrough,
  per-person isolation, empty state).
- **Composition** (Rule #7): render `TasksBoard` and move a card across a list boundary via the
  ‹ › arrows, asserting the card leaves one column and lands in the other with the right
  `listId` — the wire between `TaskCard`, `TaskList` and the pure `moveTask`.
- **Extension** (roadmap M6): a dated task reaches the calendar — feed `datedTasksToEvents`
  output through `collect` and assert a teal event on the right day.

---

## Task plan

| Task | Deliverable |
|------|-------------|
| **T0** | `TaskDoc`/`TaskListDoc` in `schema.ts`; `tasks` + `taskLists` attributes and `personId_idx` in `scripts/setup-appwrite.ts` |
| **T1** | `src/domain/tasks.ts` — the whole pure core + unit tests |
| **T2** | `tasksRepo` + `taskListsRepo` (paged to exhaustion) + tests |
| **T3** | `getTasksData` (incl. D-M6-6 default-list bootstrap) + the 6 mutation actions + tests |
| **T4** | `TaskCard` + tests |
| **T5** | `TaskList` + `NewListPanel` + tests |
| **T6** | `TasksBoard` + `app/(app)/tasks/page.tsx` + composition test (Rule #7) |
| **T7** | Calendar extension — `getCalendarData` returns tasks, teal pills appear + extension test |
| **T8** | `getProfileData` also returns that person's `tasks`; `ThreadsCard` + wire into `ProfileView`'s Threads & gifts tab + tests |

One commit per task (test → red → impl → green → commit), per-task review, then a whole-branch
review before merging to `main`.

## Out of scope

- **Gift ideas / Given history** — M7 owns the other half of the Threads & gifts tab.
- **The digest's "Still open" card** — M11; it will reuse `openThreads` unchanged.
- **Intra-list card reordering** (D-M6-5) and drag-to-reorder lists.
- **Hard-delete cascade of a person's tasks** — D10 lists tasks in the cascade, but the cascade
  itself is M14 (Settings → delete a person).
- **The known repo pagination follow-up** (`peopleRepo.list`, `circlesRepo.list`,
  `sectionsRepo.listByPerson` still take a single 25-row page) — carried from M5, tracked
  separately, not widened here.
