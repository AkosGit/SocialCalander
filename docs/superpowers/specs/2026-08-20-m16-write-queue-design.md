# M16 sub-project 2 — the offline write queue

Date: 2026-08-20. Status: design, approved to plan.
Roadmap deliverable: `docs/superpowers/plans/2026-07-23-social-calendar-v1.md` §M16 —
"IndexedDB read cache + offline write queue (LWW on `updatedAt`)", tasks line
`data/cache::enqueue/replay`.

Sibling specs: `2026-08-19-m16.1-offline-cache-design.md` (the read cache this mirrors),
`2026-08-20-m16-pwa-shell-design.md` (the service worker and its shell caches).

## 1. Goal

An update a user makes while offline is not lost. It is held on the device, replayed against
Appwrite when connectivity returns, and — while it waits — the UI says exactly what is true: the
change exists on this device only.

Anything the queue cannot honestly deliver is named in §7 rather than implied.

## 2. What is measured, and what follows from it

**[M]** at `4a703e8`:

1. Mutations are Next.js server actions imported directly into client components, and callers
   consume the returned document. `src/profile/ThreadsCard.tsx:63` replaces its optimistic row with
   `res.task`. A write that has not reached the server cannot produce a real `$id`, so an action
   whose return value carries a new document cannot be queued without inventing that identity.
2. `updatedAt` is stamped server-side by the repository at write time, from the server clock —
   `src/data/repositories/tasksRepo.ts:88`, `const data = { ...patch, updatedAt: now() }`. Every
   repository follows this shape and takes an injectable `Clock` defaulting to ISO output from the
   system clock.
3. Offline already reaches the UI as a **rejected** promise, and every mutation call site already
   catches it and rolls the optimistic update back (`ThreadsCard.tsx:64`). The queue changes what
   that catch does; it does not have to invent the signal.
4. Exactly fifteen exported actions in `app/(app)/actions.ts` return
   `Promise<{ ok: true } | { error: string }>`: eight patch-shaped updates, six deletes, and
   `hardDeletePerson`.

Consequence of (2), stated plainly because it decides §7: a replayed write is stamped with the
time of the **replay**, not the time of the edit, by construction.

## 3. Scope

### D-Q-1 — Only patch-shaped updates to documents that already exist on the server

Queueable, all eight of them:

| Action | Signature |
| --- | --- |
| `updateTask` | `(id, TaskPatch)` |
| `updateEvent` | `(id, EventPatch)` |
| `updateSection` | `(id, SectionPatch)` |
| `updateGift` | `(id, GiftPatch)` |
| `renameCircleAction` | `(id, name)` |
| `renameTaskList` | `(id, name)` |
| `setCaptureNoteState` | `(id, 'processed' \| 'dismissed')` |
| `assignCaptureNote` | `(id, personId)` |

Not queueable, and why:

- **Every create.** The caller needs the server's `$id` back. Minting identity on the client is a
  materially larger change (the `tmp-` optimistic scheme at `ThreadsCard.tsx:37` would have to go,
  and offline-created documents that reference each other would need ordered replay). Deferred, not
  refused — see R-Q-3.
- **Every delete, including `hardDeletePerson`.** Irreversible, and `hardDeletePerson` cascades. A
  cascade replayed against a server state that moved underneath it is the worst thing in this
  design space; it stays online-only.
- **`saveLog`.** Compound: it creates an interaction *and* patches `people.lastContactAt` +
  `snoozedUntil`. It also returns the created entry.
- **Actions that update an existing document but return it** — `snoozePerson`,
  `setPersonArchived`, `setPersonAddress`, `setDigestConfig`, `setPrivacySettings`, `setAiEnabled`.
  Their callers render from the server's resulting value on purpose (`setAiEnabled`'s docblock says
  so outright). Queuing them would mean fabricating a document to hand back. Deferred; R-Q-4.
- **`applyImportAction`, `applyAiProposal`, `loadDemoDataAction`, `resetDemoAction`, auth.**
  Bulk, network-dependent, or session-shaped.

### D-Q-2 — The registry is hand-written, and a drift oracle forces it to stay complete

`src/domain/queuePolicy.ts` holds two frozen lists: the eight queueable action names, and the
seven `{ ok: true }` actions explicitly excluded, each with a one-line reason.

A test reads the text of `app/(app)/actions.ts`, extracts every exported action whose declared
return type is `Promise<{ ok: true } | { error: string }>`, and asserts each appears in exactly one
list. Adding a new `{ ok: true }` action therefore turns the suite red until someone adjudicates it.

This is the answer to the R2 objection inherited from the sanitizer: the knowledge is
hand-maintained, but it cannot silently drift. It is enforced on file *text*, exactly like
`app/routeInvariant.test.ts` — a guard against the plausible mistake, not a proof (R-Q-5).

## 4. Architecture

Three new modules, matching the layering the read cache and the PWA shell already established:
decisions live in `src/domain/`, I/O lives in `src/data/`, UI state lives in `src/state/`.

### `src/domain/queuePolicy.ts` — pure, no I/O

- `QUEUEABLE_ACTIONS`, `EXCLUDED_OK_ACTIONS` (the D-Q-2 registry).
- `QueuedOp`: `{ action, docId, args, authoredAt, attempts }`.
- `coalesce(existing, incoming)` — the merge rule of D-Q-4.
- The pending/blocked copy strings, exported as constants so they are single-sourced and
  assertable, following `OFFLINE_COLD_MISS` in `src/data/cache.ts`.

### `src/data/queue.ts` — IndexedDB and replay

Adds a second object store, `writes`, to the **existing** `social-calendar-cache` database,
version 1 → 2. The upgrade handler already creates stores conditionally, so the `views` store and
its contents survive the bump. Records are keyed by an auto-incrementing `id`, which is what makes
replay order FIFO and stable.

```ts
export type WriteOutcome = { ok: true } | { error: string } | { queued: true }

export async function cacheWrite(
  op: Omit<QueuedOp, 'attempts'>,
  invoke: () => Promise<{ ok: true } | { error: string }>,
): Promise<WriteOutcome>
```

### D-Q-3 — `cacheWrite` mirrors `cacheRead`'s ruling, with one deliberate asymmetry

- A **resolved** `{ error }` passes straight through and is never queued. Server actions return
  `{ error }` for "not logged in" and for a refused write; replaying either is wrong. This is
  `cacheRead`'s rule verbatim (`src/data/cache.ts:153-156`).
- A **rejected** promise means transport failure, i.e. offline. The op is enqueued and
  `{ queued: true }` is returned.
- A resolved `{ ok: true }` returns unchanged.

**The asymmetry:** the read cache degrades silently to a no-op when IndexedDB is missing or refuses
the write, because "a cache failure must never break a load the network satisfied." The write path
does the opposite. If `enqueue` fails, the user's edit exists nowhere, and returning
`{ queued: true }` would be a lie of exactly the kind M16.0 exists to prevent. `cacheWrite`
therefore returns `{ error: WRITE_LOST }` in that case.

### D-Q-4 — Coalescing is the last-write-wins this system can actually produce

On enqueue, if a queued record already exists for the same `(action, docId)`:

- **Patch-shaped actions** (`update*`): merge shallowly, incoming over existing, keeping the
  existing record's key so FIFO position is preserved, and taking the incoming `authoredAt`.
  Editing a task title and then toggling `done` while offline replays as one write carrying both.
- **Scalar-argument actions** (`rename*`, `set*`, `assign*`): the newer argument replaces the older
  outright.

`authoredAt` is recorded per op and is used for ordering and for what the UI displays. It is
**not** sent to the server — see §7.

### D-Q-5 — Replay drains serially and never discards a user's edit

`replayQueue(dispatch)` reads records in key order and applies them one at a time:

- resolved `{ ok: true }` → delete the record, continue;
- **rejected** → stop immediately, leave this and every later record queued (still offline);
- resolved `{ error }` → increment `attempts`, leave the record in place, and stop the drain. At
  `attempts >= 3` the record is marked blocked and surfaced in the UI.

Serial, because parallel replay would break FIFO ordering between two patches to the same document
that failed to coalesce. Nothing is auto-deleted on failure: dropping a write the user made, to
tidy a queue, is the one outcome worse than a stuck queue.

### D-Q-6 — Two triggers, single-flight

A shell-level client component (`QueueDrainer`, sibling of `ServiceWorkerRegistrar`) drains once on
mount and on every `online` event. No polling. A module-level in-flight flag makes concurrent
triggers a no-op, so a mount that races an `online` event cannot double-apply a record.

### `src/state/queueStore.ts`

Publishes `pending` and `blocked` counts. `src/data/queue.ts` reaches it through a listener exactly
as `cache.ts` reaches `offlineStore` — the data layer keeps no dependency on UI state.

## 5. UI contract

### D-Q-7 — A queued write is never described as saved

Opted-in call sites treat a queued write as: keep the optimistic row, clear the error, do **not**
roll back. `src/data/queuedActions.ts` wraps `cacheWrite` once so the contract lives in one place,
and maps `{ queued: true }` to `{ ok: true }` for the caller — which is the answer to "do I roll
back?", not a claim the write reached the server. What the *user* is told comes from the banner.

**Only views that already hold optimistic state are wired.** Two do: the thread toggle
(`ThreadsCard.tsx`) and the tasks board (`TasksBoard.tsx`'s `withRollback`). The calendar page
reloads on success rather than rendering an optimistic edit, and `CaptureView.tsx`'s `runNoteWrite`
patches only after the server confirms — its own comment says "nothing on this path is optimistic"
(D-M10-7). Queuing a write in either would leave the pre-edit value on screen while the banner
announced a pending change: two surfaces contradicting each other. Making those views optimistic is
a per-view change with its own design. Residual R-Q-8.

A new `PendingWritesBanner` mounts beside `OfflineBanner` in `app/(app)/layout.tsx:31`:

- pending, singular: "1 change is saved on this device only — it'll sync when you're back online."
- pending, plural: "N changes are saved on this device only — they'll sync when you're back online."
- blocked: "N change(s) couldn't be saved. Reload to see the current data."

Neither string says "saved" unqualified and neither says "synced", "secure", or "backed up". The
device copy is plaintext IndexedDB, and M16.0's discipline governs this wording as it governs the
rest.

### D-Q-8 — Logout clears the queue, and that discards unreplayed edits

`ScopeBar.tsx:113` already fires `clearCache()` and `clearShellCaches()` on logout; `clearQueue()`
joins them. Leaving one user's pending writes in a browser profile the next user will sign into is
the worse failure (residual R1, inherited). The pending count is visible in the banner while the
queue is non-empty, so the discard is not invisible — but it is not confirmed either. R-Q-2.

## 6. Testing

Unit tests per path, `fake-indexeddb` as `src/data/cache.test.ts` already uses. Required oracles:

- `cacheWrite`: resolved-error passes through and enqueues nothing; rejection enqueues and returns
  `{ queued: true }`; success enqueues nothing; a failing enqueue returns `{ error }`, never
  `{ queued: true }`.
- Coalescing: two patches to one document become one merged record at the *earlier* key; two
  patches to different documents stay two; a scalar action's newer argument wins.
- Replay: FIFO order; a mid-drain rejection stops the drain and preserves the remainder; a resolved
  `{ error }` increments `attempts` without deleting; three failures mark blocked.
- Single-flight: a second `replayQueue` while one is in flight dispatches nothing.
- The D-Q-2 drift oracle.
- The version 1 → 2 upgrade preserves existing `views` records.
- Copy assertions on the banner strings.

**Mutation testing is required before this is called done**, per the standing rule: break each
guard, run the suite, name the test that goes red, and adjudicate in writing every mutation that
stays green.

## 7. Deviation from roadmap D3, stated rather than buried

D3 says the queue replays "last-write-wins on `updatedAt`". **Server-side LWW is not delivered by
this sub-project.**

Why:

1. Repositories stamp `updatedAt` from the server clock at write time (§2 measurement 2), so a
   replayed op is stamped at replay time by construction. Making the authored time authoritative
   means threading an authored timestamp through all eight actions and into every repository's
   `Clock` seam.
2. Honouring it *safely* additionally requires a read-before-write comparison — one extra round
   trip per replayed op — because writing `updatedAt` backwards without comparing is strictly worse
   than not writing it at all.
3. The conflict that guard defends against cannot be produced today. Nothing is deployed, there is
   no second device, and no second writer exists. A branch that cannot be exercised is a dead
   branch, and this repo has twice removed exactly that (the `seed.ts` band term; the
   `typeof caches` guard in `shellCache.ts`).

What *is* delivered is client-side last-write-wins: D-Q-4's coalescing, where the later-authored
patch merges over the earlier one. That is a real LWW over the only conflict this system currently
generates. The server-side rule is deferred to whichever milestone first makes a second writer
real — realistically M17, alongside deployment.

## 8. Residuals

- **R-Q-1** Cross-writer conflicts resolve last-replayed-wins, not last-authored-wins. §7.
- **R-Q-2** Logout silently discards unreplayed writes (D-Q-8). Visible as a count beforehand; not
  confirmed.
- **R-Q-3** Offline creates are not supported; a create attempted offline fails exactly as it does
  today.
- **R-Q-4** Six update-shaped actions that return their document are excluded (D-Q-1), so some
  edits a user would reasonably expect to queue do not — notably `snoozePerson` and
  `setPersonAddress`.
- **R-Q-5** The drift oracle matches on file text, so an action declared through a type alias would
  slip past it.
- **R-Q-6** The queue is unbounded. Nothing evicts, and a long offline session with many edits
  accumulates records until reconnect or logout. The read cache has the same unfixed property.
- **R-Q-7** A blocked record has no UI to inspect or dismiss it; the banner reports a count only.
- **R-Q-8** Only the two optimistic views are wired (§5). Offline edits on the calendar page and in
  capture triage still fail exactly as they do today. Wiring them requires making each view
  optimistic first.
