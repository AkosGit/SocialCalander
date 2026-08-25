# M16 Offline Write Queue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An update made while offline is held on the device, replayed against Appwrite on reconnect, and described to the user as existing on this device only until it lands.

**Architecture:** A second IndexedDB object store, `writes`, joins the existing read cache in the
`social-calendar-cache` database. `cacheWrite` mirrors `cacheRead` on the mutation path — a
resolved `{ error }` passes through untouched, a rejected promise means offline and enqueues. All
decisions (which actions are queueable, how two queued writes merge, every user-facing string) live
in a pure `src/domain/queuePolicy.ts`; `src/data/queue.ts` holds only I/O; `src/state/queueStore.ts`
publishes counts to the shell through a listener, so the data layer never imports UI state.

**Tech Stack:** TypeScript, Next.js App Router (see AGENTS.md — read `node_modules/next/dist/docs/`
before writing anything framework-shaped, do not write Next.js from memory), IndexedDB via
`fake-indexeddb/auto` in tests, zustand, vitest.

**Spec:** `docs/superpowers/specs/2026-08-20-m16-write-queue-design.md`. Decision IDs (D-Q-1 …
D-Q-8) and residual IDs (R-Q-1 … R-Q-7) below refer to it.

## Global Constraints

- **Run every command from `social-calendar/`.** The git root is one level up.
- **Do not edit `vitest.config.ts`.** If a test needs the node environment, use a per-file
  `// @vitest-environment node` docblock.
- **`src/domain/**` carries a 100% branches/functions/lines/statements coverage threshold**
  (`vitest.config.ts:16`). `src/domain/queuePolicy.ts` must reach it or the coverage run fails.
- **Never pipe vitest through `head`** (SIGPIPE produces phantom failures). Run suites serially.
  **Capture full-suite output to a file every time** — an uncaptured single-test failure is
  already an open unidentified item on this project.
- **Never read the terminal coverage table.** Lines are proven only by the coverage run exiting 0
  with zero `ERROR` lines; read `s`/`f`/`b` out of `coverage-final.json` programmatically.
- **Copy discipline (M16.0).** No user-facing string may say "saved" unqualified, "synced",
  "secure", "encrypted", or "backed up". Every string lives in `queuePolicy.ts` and is asserted.
- **`command grep`, not `grep`** — the bare name is a ripgrep shim that honours ignore files.
  Quote glob arguments in zsh (`--include='*.tsx'`).
- Baseline at `4a703e8`: **152 files / 11367 tests, exit 0**. Treat as a floor.

---

### Task 1: Extract the IndexedDB open into `src/data/idb.ts`

Pure refactor, no behaviour change. It exists because Task 2 bumps the database version, and two
modules opening the same database at two different versions is a `VersionError` at runtime — the
version and the store names have to be single-sourced before a second store can exist.

**Files:**
- Create: `src/data/idb.ts`
- Modify: `src/data/cache.ts` (delete `openDb`, `CACHE_DB_NAME`, `CACHE_STORE`, `CACHE_DB_VERSION`; import them instead)
- Modify: `src/data/cache.test.ts` (import `CACHE_DB_NAME` / `CACHE_STORE` from `./idb`)
- Test: `src/data/idb.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `CACHE_DB_NAME: string`, `CACHE_DB_VERSION: number`, `VIEWS_STORE: string`,
  `openDb(): Promise<IDBDatabase | null>`.

- [ ] **Step 1: Write the failing test**

```ts
// src/data/idb.test.ts
import { describe, it, expect } from 'vitest'
import { openDb, CACHE_DB_NAME, VIEWS_STORE } from './idb'

describe('openDb', () => {
  it('opens the cache database and creates the views store', async () => {
    const db = await openDb()
    expect(db).not.toBeNull()
    expect(db?.name).toBe(CACHE_DB_NAME)
    expect(db?.objectStoreNames.contains(VIEWS_STORE)).toBe(true)
    db?.close()
  })

  it('resolves null rather than throwing when IndexedDB refuses the open', async () => {
    const original = indexedDB.open
    Object.defineProperty(indexedDB, 'open', {
      configurable: true,
      value: () => { throw new Error('refused') },
    })
    try {
      expect(await openDb()).toBeNull()
    } finally {
      Object.defineProperty(indexedDB, 'open', { configurable: true, value: original })
    }
  })
})
```

Note the `Object.defineProperty` replacement rather than a second `vi.spyOn` on the same method —
a second spy on one method recurses infinitely in this repo's setup.

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run src/data/idb.test.ts`
Expected: FAIL — `Failed to resolve import "./idb"`.

- [ ] **Step 3: Create `src/data/idb.ts` by moving code out of `cache.ts` verbatim**

```ts
/**
 * The single owner of the offline database's identity: its name, its version, and the names of
 * its object stores.
 *
 * Single-sourced because two modules opening one database at two different versions is a runtime
 * `VersionError`, not a type error — `src/data/cache.ts` (the M16.1 read cache) and
 * `src/data/queue.ts` (the write queue) share this database and must agree about it by
 * construction rather than by discipline. Same reasoning as `SHELL_CACHE_PREFIX` in
 * `src/domain/swPolicy.ts`, which the worker and `shellCache.ts` import rather than restate.
 */
export const CACHE_DB_NAME = 'social-calendar-cache'
export const VIEWS_STORE = 'views'
export const CACHE_DB_VERSION = 1

/**
 * Resolves `null` instead of rejecting whenever IndexedDB is unavailable (private browsing) or
 * refuses the request (quota). Callers decide what an absent database means for them; on the read
 * path it is a silent no-op, on the write path it is a reported error (spec D-Q-3).
 */
export function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(CACHE_DB_NAME, CACHE_DB_VERSION)
    } catch {
      resolve(null)
      return
    }
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(VIEWS_STORE)) {
        db.createObjectStore(VIEWS_STORE, { keyPath: 'key' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
    request.onblocked = () => resolve(null)
  })
}
```

- [ ] **Step 4: Point `cache.ts` at it**

In `src/data/cache.ts`, delete the `CACHE_DB_NAME` / `CACHE_STORE` / `CACHE_DB_VERSION` constants
and the whole `openDb` function, and add at the top of the imports:

```ts
import { openDb, VIEWS_STORE } from './idb'
```

Then replace every remaining `CACHE_STORE` reference in that file with `VIEWS_STORE`. There are
five: in `runWrite` (twice: `db.transaction` and `tx.objectStore`) and in `readCached` (twice) —
confirm with `command grep -n 'CACHE_STORE' src/data/cache.ts` and change them all.

In `src/data/cache.test.ts` and `src/data/cache.payload.test.ts`, change any import of
`CACHE_DB_NAME` or `CACHE_STORE` from `./cache` to import `CACHE_DB_NAME` / `VIEWS_STORE` from
`./idb`. Find them with:

```bash
command grep -n 'CACHE_DB_NAME\|CACHE_STORE' src/data/*.test.ts
```

- [ ] **Step 5: Run the affected suites, then the whole suite**

```bash
npx vitest run src/data/idb.test.ts src/data/cache.test.ts src/data/cache.payload.test.ts
```
Expected: PASS, all files.

```bash
npx vitest run > /tmp/queue-t1.txt 2>&1; echo "EXIT=$?"; tail -6 /tmp/queue-t1.txt
```
Expected: EXIT=0, test count at or above the 11367 floor. This is a pure move — a changed count
other than the two new `idb` tests means something was altered, not moved.

- [ ] **Step 6: Typecheck, lint, commit**

```bash
npx tsc --noEmit && npx eslint .
```
Expected: both exit 0 with zero output.

```bash
git add -A && git commit -m "refactor(cache): single-source the offline database's identity in idb.ts

The write queue needs a second object store in the same database. Two modules
opening one database at two versions is a runtime VersionError, so the name,
the version and the store names move to one owner before that happens."
```

---

### Task 2: Add the `writes` object store at database version 2

**Files:**
- Modify: `src/data/idb.ts`
- Test: `src/data/idb.test.ts`

**Interfaces:**
- Consumes: Task 1's `openDb`, `CACHE_DB_NAME`, `VIEWS_STORE`, `CACHE_DB_VERSION`.
- Produces: `WRITES_STORE: string` (value `'writes'`); `CACHE_DB_VERSION` becomes `2`.

- [ ] **Step 1: Write the failing tests**

Append to `src/data/idb.test.ts`:

```ts
import { WRITES_STORE, CACHE_DB_VERSION } from './idb'

describe('the writes store (spec D-Q-3)', () => {
  it('exists alongside the views store', async () => {
    const db = await openDb()
    expect(db?.objectStoreNames.contains(WRITES_STORE)).toBe(true)
    expect(db?.objectStoreNames.contains(VIEWS_STORE)).toBe(true)
    db?.close()
  })

  it('auto-increments its keys, which is what makes replay order FIFO', async () => {
    const db = await openDb()
    const keys = await new Promise<IDBValidKey[]>((resolve) => {
      const tx = db!.transaction(WRITES_STORE, 'readwrite')
      const store = tx.objectStore(WRITES_STORE)
      const first = store.add({ action: 'updateTask' })
      const second = store.add({ action: 'updateEvent' })
      tx.oncomplete = () => resolve([first.result, second.result])
    })
    expect(keys[0]).toBe(1)
    expect(keys[1]).toBe(2)
    db?.close()
  })

  it('preserves existing views records across the version 1 to 2 upgrade', async () => {
    // Open the database AT VERSION 1 with only the views store, write a record, close, then let
    // openDb perform the upgrade. This is the oracle for "the bump does not wipe the read cache".
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(CACHE_DB_NAME)
      req.onsuccess = () => resolve()
      req.onerror = () => resolve()
      req.onblocked = () => resolve()
    })
    await new Promise<void>((resolve) => {
      const req = indexedDB.open(CACHE_DB_NAME, 1)
      req.onupgradeneeded = () => { req.result.createObjectStore(VIEWS_STORE, { keyPath: 'key' }) }
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction(VIEWS_STORE, 'readwrite')
        tx.objectStore(VIEWS_STORE).put({ key: 'scope', payload: { people: [] }, cachedAt: 'x' })
        tx.oncomplete = () => { db.close(); resolve() }
      }
    })

    const upgraded = await openDb()
    expect(upgraded?.version).toBe(2)
    const survivor = await new Promise<unknown>((resolve) => {
      const tx = upgraded!.transaction(VIEWS_STORE, 'readonly')
      const get = tx.objectStore(VIEWS_STORE).get('scope')
      get.onsuccess = () => resolve(get.result)
    })
    expect(survivor).toEqual({ key: 'scope', payload: { people: [] }, cachedAt: 'x' })
    expect(upgraded?.objectStoreNames.contains(WRITES_STORE)).toBe(true)
    upgraded?.close()
  })

  it('declares version 2', () => {
    expect(CACHE_DB_VERSION).toBe(2)
  })
})
```

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/data/idb.test.ts`
Expected: FAIL — `WRITES_STORE` is not exported.

- [ ] **Step 3: Implement**

In `src/data/idb.ts`, change the version and add the store:

```ts
export const VIEWS_STORE = 'views'
/** The offline write queue (spec D-Q-3). Auto-incrementing keys ARE the FIFO replay order. */
export const WRITES_STORE = 'writes'
// 1 -> 2 adds WRITES_STORE. The upgrade handler creates each store only if absent, so an existing
// database keeps every record already in `views`; `src/data/idb.test.ts` pins that.
export const CACHE_DB_VERSION = 2
```

and inside `onupgradeneeded`, after the existing `VIEWS_STORE` block:

```ts
      if (!db.objectStoreNames.contains(WRITES_STORE)) {
        db.createObjectStore(WRITES_STORE, { keyPath: 'id', autoIncrement: true })
      }
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/data/idb.test.ts src/data/cache.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx tsc --noEmit && npx eslint . && git add -A && git commit -m "feat(queue): add the writes object store at database version 2

Auto-incrementing keys are the FIFO replay order. The upgrade is additive and
the test pins that existing views records survive it."
```

---

### Task 3: `src/domain/queuePolicy.ts` — the registry, the merge rule, the copy

**Files:**
- Create: `src/domain/queuePolicy.ts`
- Test: `src/domain/queuePolicy.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `type QueueableAction = 'updateTask' | 'updateEvent' | 'updateSection' | 'updateGift' | 'renameCircleAction' | 'renameTaskList' | 'setCaptureNoteState' | 'assignCaptureNote'`
  - `QUEUEABLE_ACTIONS: readonly QueueableAction[]`
  - `EXCLUDED_OK_ACTIONS: readonly { action: string; reason: string }[]`
  - `interface QueuedOp { action: QueueableAction; docId: string; arg: Record<string, unknown> | string; authoredAt: string }`
  - `interface QueuedRecord extends QueuedOp { id?: number; attempts: number }`
  - `coalesce(existing: QueuedOp, incoming: QueuedOp): QueuedOp`
  - `MAX_ATTEMPTS: number`
  - `pendingCopy(n: number): string`, `blockedCopy(n: number): string`, `WRITE_LOST: string`

- [ ] **Step 1: Write the failing test**

```ts
// src/domain/queuePolicy.test.ts
import { describe, it, expect } from 'vitest'
import {
  QUEUEABLE_ACTIONS, EXCLUDED_OK_ACTIONS, coalesce, MAX_ATTEMPTS,
  pendingCopy, blockedCopy, WRITE_LOST, type QueuedOp,
} from './queuePolicy'

const patchOp = (over: Partial<QueuedOp> = {}): QueuedOp => ({
  action: 'updateTask', docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:00:00.000Z',
  ...over,
})

describe('the registry (spec D-Q-1)', () => {
  it('lists exactly the eight queueable actions', () => {
    expect([...QUEUEABLE_ACTIONS].sort()).toEqual([
      'assignCaptureNote', 'renameCircleAction', 'renameTaskList', 'setCaptureNoteState',
      'updateEvent', 'updateGift', 'updateSection', 'updateTask',
    ])
  })

  it('excludes the six deletes and hardDeletePerson, each with a stated reason', () => {
    expect(EXCLUDED_OK_ACTIONS.map((e) => e.action).sort()).toEqual([
      'deleteCircleAction', 'deleteEvent', 'deleteGift', 'deleteSection', 'deleteTask',
      'deleteTaskList', 'hardDeletePerson',
    ])
    for (const entry of EXCLUDED_OK_ACTIONS) expect(entry.reason.length).toBeGreaterThan(0)
  })

  it('never lists one action in both', () => {
    const excluded = new Set(EXCLUDED_OK_ACTIONS.map((e) => e.action))
    for (const action of QUEUEABLE_ACTIONS) expect(excluded.has(action)).toBe(false)
  })
})

describe('coalesce (spec D-Q-4)', () => {
  it('merges two patches, incoming over existing', () => {
    const existing = patchOp({ arg: { title: 'Call Sam' }, authoredAt: '2026-08-20T10:00:00.000Z' })
    const incoming = patchOp({ arg: { done: true }, authoredAt: '2026-08-20T10:05:00.000Z' })
    expect(coalesce(existing, incoming)).toEqual({
      action: 'updateTask', docId: 't1',
      arg: { title: 'Call Sam', done: true },
      authoredAt: '2026-08-20T10:05:00.000Z',
    })
  })

  it('lets the incoming value win field-by-field', () => {
    const existing = patchOp({ arg: { title: 'first' } })
    const incoming = patchOp({ arg: { title: 'second' }, authoredAt: '2026-08-20T11:00:00.000Z' })
    expect(coalesce(existing, incoming).arg).toEqual({ title: 'second' })
  })

  it('replaces a scalar argument outright rather than merging it', () => {
    const existing: QueuedOp = {
      action: 'renameTaskList', docId: 'l1', arg: 'Errands',
      authoredAt: '2026-08-20T10:00:00.000Z',
    }
    const incoming: QueuedOp = { ...existing, arg: 'Chores', authoredAt: '2026-08-20T10:09:00.000Z' }
    expect(coalesce(existing, incoming)).toEqual({
      action: 'renameTaskList', docId: 'l1', arg: 'Chores',
      authoredAt: '2026-08-20T10:09:00.000Z',
    })
  })

  it('takes the incoming authoredAt — the later edit is what the user last meant', () => {
    const merged = coalesce(patchOp(), patchOp({ authoredAt: '2026-08-20T23:00:00.000Z' }))
    expect(merged.authoredAt).toBe('2026-08-20T23:00:00.000Z')
  })
})

describe('copy (spec D-Q-7, M16.0 discipline)', () => {
  it('says a pending change exists on this device only, and never says synced or secure', () => {
    expect(pendingCopy(1)).toBe(
      "1 change is saved on this device only — it'll sync when you're back online.",
    )
    expect(pendingCopy(3)).toBe(
      "3 changes are saved on this device only — they'll sync when you're back online.",
    )
    for (const copy of [pendingCopy(1), pendingCopy(2), blockedCopy(1), WRITE_LOST]) {
      expect(copy).not.toMatch(/synced|secure|encrypted|backed up|safe/i)
    }
  })

  it('reports blocked writes as not saved', () => {
    expect(blockedCopy(1)).toBe("1 change couldn't be saved. Reload to see the current data.")
    expect(blockedCopy(2)).toBe("2 changes couldn't be saved. Reload to see the current data.")
  })

  it('gives up after three attempts', () => {
    expect(MAX_ATTEMPTS).toBe(3)
  })
})
```

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/domain/queuePolicy.test.ts`
Expected: FAIL — cannot resolve `./queuePolicy`.

- [ ] **Step 3: Implement**

```ts
// src/domain/queuePolicy.ts
/**
 * Every decision the offline write queue makes. `src/data/queue.ts` holds the IndexedDB I/O and
 * no policy, the way `src/sw/entry.ts` holds worker wiring and `src/domain/swPolicy.ts` holds the
 * caching rules.
 */

/** The eight actions in `app/(app)/actions.ts` that patch a document which already exists on the
 *  server (spec D-Q-1). `app/(app)/queueRegistry.test.ts` is the drift oracle over this list. */
export type QueueableAction =
  | 'updateTask' | 'updateEvent' | 'updateSection' | 'updateGift'
  | 'renameCircleAction' | 'renameTaskList' | 'setCaptureNoteState' | 'assignCaptureNote'

export const QUEUEABLE_ACTIONS: readonly QueueableAction[] = [
  'updateTask', 'updateEvent', 'updateSection', 'updateGift',
  'renameCircleAction', 'renameTaskList', 'setCaptureNoteState', 'assignCaptureNote',
] as const

/**
 * The other `{ ok: true }` actions, excluded on purpose. The reason is stored, not commented, so
 * the drift oracle can require one for every new entry.
 */
export const EXCLUDED_OK_ACTIONS: readonly { action: string; reason: string }[] = [
  { action: 'deleteCircleAction', reason: 'Irreversible; a delete replayed against moved server state is the worst case in this design space.' },
  { action: 'deleteSection', reason: 'Irreversible, as above.' },
  { action: 'deleteEvent', reason: 'Irreversible, as above.' },
  { action: 'deleteTask', reason: 'Irreversible, as above.' },
  { action: 'deleteTaskList', reason: 'Irreversible, as above.' },
  { action: 'deleteGift', reason: 'Irreversible, as above.' },
  { action: 'hardDeletePerson', reason: 'Irreversible AND cascading; stays online-only.' },
] as const

/**
 * One queued write. `arg` is an object for the patch-shaped actions and a string for the scalar
 * ones; nothing else is reachable, because those are the only two argument shapes the eight
 * queueable actions have.
 *
 * `authoredAt` is when the USER made the edit. It orders coalescing and is what the UI can show.
 * It is deliberately NOT sent to the server: repositories stamp `updatedAt` from the server clock
 * at write time, so a replayed op is stamped at replay time by construction (spec §7, R-Q-1).
 */
export interface QueuedOp {
  action: QueueableAction
  docId: string
  arg: Record<string, unknown> | string
  authoredAt: string
}

/** A `QueuedOp` as it sits in IndexedDB. `id` is absent until the store assigns one. */
export interface QueuedRecord extends QueuedOp {
  id?: number
  attempts: number
}

/** Replays stop counting against a record after this many refusals (spec D-Q-5). */
export const MAX_ATTEMPTS = 3

/**
 * Client-side last-write-wins for two queued writes to the same document (spec D-Q-4). This is
 * the only conflict this system can currently produce, and §7 explains why the server-side rule
 * D3 asks for is not delivered here.
 *
 * Patches merge shallowly so a title edit followed by a done-toggle replays as one write carrying
 * both. Scalars replace, because there is nothing to merge. The branch is taken on the SHAPE of
 * the argument rather than on a second registry of which actions are patch-shaped: the shape is
 * the fact, and a second list would be a second thing to keep in step.
 */
export function coalesce(existing: QueuedOp, incoming: QueuedOp): QueuedOp {
  if (typeof existing.arg === 'object' && typeof incoming.arg === 'object') {
    return { ...incoming, arg: { ...existing.arg, ...incoming.arg } }
  }
  return { ...incoming }
}

/**
 * Copy. M16.0's discipline: never claim a queued change is saved, synced, secure or backed up —
 * it is plaintext in IndexedDB on this device and nowhere else.
 */
export function pendingCopy(n: number): string {
  return n === 1
    ? "1 change is saved on this device only — it'll sync when you're back online."
    : `${n} changes are saved on this device only — they'll sync when you're back online.`
}

export function blockedCopy(n: number): string {
  return n === 1
    ? "1 change couldn't be saved. Reload to see the current data."
    : `${n} changes couldn't be saved. Reload to see the current data.`
}

/** Returned when the device itself could not hold the write — the edit exists nowhere (D-Q-3). */
export const WRITE_LOST = 'Could not keep this change on your device. Please try again.'
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/domain/queuePolicy.test.ts`
Expected: PASS.

- [ ] **Step 5: Prove the 100% domain threshold still holds**

```bash
npx vitest run --coverage > /tmp/queue-t3-cov.txt 2>&1; echo "EXIT=$?"; command grep -c ERROR /tmp/queue-t3-cov.txt
node -e "const c=require('./coverage/coverage-final.json');const k=Object.keys(c).find(p=>p.endsWith('queuePolicy.ts'));const f=c[k];const pct=o=>{const v=Object.values(o);return v.length?v.filter(x=>Array.isArray(x)?x.every(y=>y>0):x>0).length/v.length:1};console.log('s',pct(f.s),'f',pct(f.f),'b',pct(f.b))"
```
Expected: EXIT=0, `0` ERROR lines, and `s 1 f 1 b 1`.

- [ ] **Step 6: Commit**

```bash
npx tsc --noEmit && npx eslint . && git add -A && git commit -m "feat(queue): the queue's policy module — registry, merge rule, copy"
```

---

### Task 4: The drift oracle over `app/(app)/actions.ts`

**Files:**
- Create: `app/(app)/queueRegistry.test.ts`

**Interfaces:**
- Consumes: Task 3's `QUEUEABLE_ACTIONS`, `EXCLUDED_OK_ACTIONS`.
- Produces: nothing consumed by later tasks.

- [ ] **Step 1: Write the test**

```ts
// app/(app)/queueRegistry.test.ts
// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { QUEUEABLE_ACTIONS, EXCLUDED_OK_ACTIONS } from '@/src/domain/queuePolicy'

// node:path, never `new URL(x, import.meta.url)` — Vite statically rewrites that form as an asset
// reference and a dynamic argument evaluates to the string "undefined".
const SOURCE = readFileSync(join(process.cwd(), 'app', '(app)', 'actions.ts'), 'utf8')

/**
 * Every exported action declared to return `Promise<{ ok: true } | { error: string }>` — the
 * signature of a write that reports success without handing back a document.
 */
function okActions(): string[] {
  const names: string[] = []
  const pattern = /export async function (\w+)\(([\s\S]*?)\): (Promise<\{ ok: true \} \| \{ error: string \}>)/g
  for (const match of SOURCE.matchAll(pattern)) names.push(match[1])
  return names
}

describe('the queue registry cannot silently drift (spec D-Q-2)', () => {
  it('finds the fifteen ok-shaped actions the spec measured', () => {
    expect(okActions()).toHaveLength(15)
  })

  it('adjudicates every one of them exactly once', () => {
    const queueable = new Set<string>(QUEUEABLE_ACTIONS)
    const excluded = new Set(EXCLUDED_OK_ACTIONS.map((e) => e.action))
    const unadjudicated = okActions().filter((n) => !queueable.has(n) && !excluded.has(n))
    expect(unadjudicated).toEqual([])
  })

  it('names no action that does not exist in actions.ts', () => {
    const found = new Set(okActions())
    const phantom = [...QUEUEABLE_ACTIONS, ...EXCLUDED_OK_ACTIONS.map((e) => e.action)]
      .filter((n) => !found.has(n))
    expect(phantom).toEqual([])
  })
})
```

- [ ] **Step 2: Run it**

Run: `npx vitest run "app/(app)/queueRegistry.test.ts"`
Expected: PASS. If the first assertion fails with a count other than 15, the regex missed a
declaration style — print `okActions()` and widen the pattern rather than lowering the number.

- [ ] **Step 3: Prove the oracle actually bites**

Temporarily append a decoy to `app/(app)/actions.ts`:

```ts
export async function decoyAction(id: string): Promise<{ ok: true } | { error: string }> {
  return { ok: true }
}
```

Run: `npx vitest run "app/(app)/queueRegistry.test.ts"`
Expected: FAIL on both `toHaveLength(15)` and `unadjudicated`. **Then delete the decoy** and
re-run to confirm green. Record the observed failure text in the ledger — this is the mutation
evidence for this task.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "test(queue): drift oracle forcing every ok-shaped action to be adjudicated"
```

---

### Task 5: `enqueue`, `listQueued`, `clearQueue` with coalescing

**Files:**
- Create: `src/data/queue.ts`
- Test: `src/data/queue.test.ts`

**Interfaces:**
- Consumes: Task 2's `openDb` / `WRITES_STORE`; Task 3's `QueuedOp`, `QueuedRecord`, `coalesce`.
- Produces: `enqueue(op: QueuedOp): Promise<boolean>` (false when the device could not hold it),
  `listQueued(): Promise<QueuedRecord[]>` (key order), `clearQueue(): Promise<void>`,
  `removeQueued(id: number): Promise<void>`, `bumpAttempts(record: QueuedRecord): Promise<void>`.

- [ ] **Step 1: Write the failing test**

```ts
// src/data/queue.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { enqueue, listQueued, clearQueue, removeQueued, bumpAttempts } from './queue'
import type { QueuedOp } from '@/src/domain/queuePolicy'

const op = (over: Partial<QueuedOp> = {}): QueuedOp => ({
  action: 'updateTask', docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:00:00.000Z',
  ...over,
})

beforeEach(async () => { await clearQueue() })

describe('enqueue', () => {
  it('stores one record and reports success', async () => {
    expect(await enqueue(op())).toBe(true)
    const queued = await listQueued()
    expect(queued).toHaveLength(1)
    expect(queued[0]).toMatchObject({ action: 'updateTask', docId: 't1', attempts: 0 })
  })

  it('keeps writes to different documents separate', async () => {
    await enqueue(op({ docId: 't1' }))
    await enqueue(op({ docId: 't2' }))
    expect(await listQueued()).toHaveLength(2)
  })

  it('keeps different actions on one document separate', async () => {
    await enqueue(op({ action: 'updateTask', docId: 'x' }))
    await enqueue(op({ action: 'updateSection', docId: 'x' }))
    expect(await listQueued()).toHaveLength(2)
  })

  it('coalesces a second write to the same action and document, keeping FIFO position', async () => {
    await enqueue(op({ docId: 't1', arg: { title: 'Call Sam' } }))
    await enqueue(op({ docId: 't2', arg: { done: true } }))
    await enqueue(op({ docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:30:00.000Z' }))

    const queued = await listQueued()
    expect(queued).toHaveLength(2)
    expect(queued[0]).toMatchObject({
      docId: 't1', arg: { title: 'Call Sam', done: true },
      authoredAt: '2026-08-20T10:30:00.000Z',
    })
    expect(queued[1].docId).toBe('t2')
  })

  it('resets attempts when a coalesced write replaces a failed one', async () => {
    await enqueue(op())
    const [record] = await listQueued()
    await bumpAttempts(record)
    await enqueue(op({ arg: { done: false } }))
    expect((await listQueued())[0].attempts).toBe(0)
  })
})

describe('listQueued', () => {
  it('returns records in key order, which is the order they were made', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    await enqueue(op({ docId: 'c' }))
    expect((await listQueued()).map((r) => r.docId)).toEqual(['a', 'b', 'c'])
  })

  it('is empty on a fresh queue', async () => {
    expect(await listQueued()).toEqual([])
  })
})

describe('removeQueued / bumpAttempts / clearQueue', () => {
  it('removes exactly the identified record', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    const [first] = await listQueued()
    await removeQueued(first.id!)
    expect((await listQueued()).map((r) => r.docId)).toEqual(['b'])
  })

  it('counts a refusal without deleting the write', async () => {
    await enqueue(op())
    const [record] = await listQueued()
    await bumpAttempts(record)
    const [after] = await listQueued()
    expect(after.attempts).toBe(1)
    expect(after.arg).toEqual({ done: true })
  })

  it('empties the queue', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    await clearQueue()
    expect(await listQueued()).toEqual([])
  })
})
```

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/data/queue.test.ts`
Expected: FAIL — cannot resolve `./queue`.

- [ ] **Step 3: Implement**

```ts
// src/data/queue.ts
import { openDb, WRITES_STORE } from './idb'
import { coalesce, type QueuedOp, type QueuedRecord } from '@/src/domain/queuePolicy'

/**
 * The offline write queue's IndexedDB I/O. Every decision lives in
 * `src/domain/queuePolicy.ts`; this file holds none.
 *
 * Unlike the read cache next door, this module does NOT degrade silently. A read cache that
 * cannot store anything costs a cache hit; a write queue that cannot store anything loses the
 * user's edit, and reporting that as queued is exactly the kind of untrue statement M16.0 exists
 * to prevent (spec D-Q-3). `enqueue` therefore returns false rather than swallowing a failure.
 */

function readAll(db: IDBDatabase): Promise<QueuedRecord[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WRITES_STORE, 'readonly')
      // getAll returns records in ascending key order, and the keys auto-increment — so this IS
      // the order the writes were made (spec D-Q-5's FIFO requirement).
      const request = tx.objectStore(WRITES_STORE).getAll()
      request.onsuccess = () => resolve((request.result ?? []) as QueuedRecord[])
      request.onerror = () => resolve([])
    } catch {
      resolve([])
    }
  })
}

function runWrite(db: IDBDatabase, work: (store: IDBObjectStore) => void): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WRITES_STORE, 'readwrite')
      work(tx.objectStore(WRITES_STORE))
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
      tx.onabort = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

/**
 * Adds a write, or merges it into the one already queued for the same action and document.
 *
 * A coalesced record keeps the earlier record's key — its FIFO position — because the user's
 * first edit to that document is when the change entered the queue. `attempts` resets to 0: the
 * argument has changed, so a previous refusal says nothing about the merged write.
 *
 * Returns false when the device could not hold the write.
 */
export async function enqueue(op: QueuedOp): Promise<boolean> {
  const db = await openDb()
  if (db === null) return false
  const existing = (await readAll(db)).find(
    (record) => record.action === op.action && record.docId === op.docId,
  )
  const merged: QueuedRecord = existing === undefined
    ? { ...op, attempts: 0 }
    : { ...coalesce(existing, op), id: existing.id, attempts: 0 }
  const stored = await runWrite(db, (store) => { store.put(merged) })
  db.close()
  return stored
}

export async function listQueued(): Promise<QueuedRecord[]> {
  const db = await openDb()
  if (db === null) return []
  const records = await readAll(db)
  db.close()
  return records
}

export async function removeQueued(id: number): Promise<void> {
  const db = await openDb()
  if (db === null) return
  await runWrite(db, (store) => { store.delete(id) })
  db.close()
}

/** Records one refusal WITHOUT deleting the write (spec D-Q-5). */
export async function bumpAttempts(record: QueuedRecord): Promise<void> {
  const db = await openDb()
  if (db === null) return
  await runWrite(db, (store) => { store.put({ ...record, attempts: record.attempts + 1 }) })
  db.close()
}

/** Emptied on logout beside the read cache and the shell caches (spec D-Q-8, residual R-Q-2). */
export async function clearQueue(): Promise<void> {
  const db = await openDb()
  if (db === null) return
  await runWrite(db, (store) => { store.clear() })
  db.close()
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/data/queue.test.ts`
Expected: PASS, 11 tests.

- [ ] **Step 5: Commit**

```bash
npx tsc --noEmit && npx eslint . && git add -A && git commit -m "feat(queue): enqueue with coalescing, list in FIFO order, clear

enqueue returns false rather than degrading silently: a read cache that cannot
store costs a cache hit, a write queue that cannot store loses the edit."
```

---

### Task 6: `cacheWrite` — the mutation mirror of `cacheRead`

**Files:**
- Modify: `src/data/queue.ts`
- Test: `src/data/queue.write.test.ts`

**Interfaces:**
- Consumes: Task 5's `enqueue`; Task 3's `WRITE_LOST`.
- Produces: `type WriteOutcome = { ok: true } | { error: string } | { queued: true }` and
  `cacheWrite(op: QueuedOp, invoke: () => Promise<{ ok: true } | { error: string }>): Promise<WriteOutcome>`.

- [ ] **Step 1: Write the failing test**

```ts
// src/data/queue.write.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { cacheWrite, listQueued, clearQueue } from './queue'
import { WRITE_LOST, type QueuedOp } from '@/src/domain/queuePolicy'
import * as idb from './idb'

const op: QueuedOp = {
  action: 'updateTask', docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:00:00.000Z',
}

beforeEach(async () => { await clearQueue(); vi.restoreAllMocks() })

describe('cacheWrite (spec D-Q-3)', () => {
  it('returns a successful write unchanged and queues nothing', async () => {
    const result = await cacheWrite(op, async () => ({ ok: true }))
    expect(result).toEqual({ ok: true })
    expect(await listQueued()).toEqual([])
  })

  it('passes a RESOLVED error straight through and queues nothing', async () => {
    // Server actions resolve `{ error }` for "not logged in" and for a refused write. Replaying
    // either is wrong — cacheRead rules identically at src/data/cache.ts:153-156.
    const result = await cacheWrite(op, async () => ({ error: 'You need to be logged in.' }))
    expect(result).toEqual({ error: 'You need to be logged in.' })
    expect(await listQueued()).toEqual([])
  })

  it('queues a REJECTED call — a transport failure is what offline looks like', async () => {
    const result = await cacheWrite(op, async () => { throw new TypeError('Failed to fetch') })
    expect(result).toEqual({ queued: true })
    const queued = await listQueued()
    expect(queued).toHaveLength(1)
    expect(queued[0]).toMatchObject({ action: 'updateTask', docId: 't1', arg: { done: true } })
  })

  it('reports an error, never queued, when the device cannot hold the write', async () => {
    vi.spyOn(idb, 'openDb').mockResolvedValue(null)
    const result = await cacheWrite(op, async () => { throw new TypeError('Failed to fetch') })
    expect(result).toEqual({ error: WRITE_LOST })
    expect(result).not.toHaveProperty('queued')
  })
})
```

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/data/queue.write.test.ts`
Expected: FAIL — `cacheWrite` is not exported.

If the `vi.spyOn(idb, 'openDb')` mock does not take effect (ES module bindings are read-only under
some transforms), replace that test's mechanism with `vi.mock('./idb', ...)` at the top of the
file — declare the whole module and re-export the real constants. Do not change the assertion.

- [ ] **Step 3: Implement — append to `src/data/queue.ts`**

```ts
/** The three things a queueable write can turn into. */
export type WriteOutcome = { ok: true } | { error: string } | { queued: true }

/**
 * The mutation-path mirror of `cacheRead` (spec D-Q-3).
 *
 * A RESOLVED `{ error }` passes straight through and is never queued, for cacheRead's reason
 * verbatim: server actions resolve `{ error }` for conditions like "not logged in", and replaying
 * one of those on reconnect would apply a write the server already refused. Only a REJECTED
 * promise — a transport failure, i.e. offline — enqueues.
 *
 * When the device cannot hold the write, this returns an ERROR rather than `{ queued: true }`.
 * The read cache degrades silently in the same position; this must not, because the difference
 * between the two cases is whether the user's edit still exists anywhere.
 */
export async function cacheWrite(
  op: QueuedOp,
  invoke: () => Promise<{ ok: true } | { error: string }>,
): Promise<WriteOutcome> {
  try {
    return await invoke()
  } catch {
    const stored = await enqueue(op)
    return stored ? { queued: true } : { error: WRITE_LOST }
  }
}
```

and extend the import at the top of the file:

```ts
import { coalesce, WRITE_LOST, type QueuedOp, type QueuedRecord } from '@/src/domain/queuePolicy'
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/data/queue.write.test.ts src/data/queue.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx tsc --noEmit && npx eslint . && git add -A && git commit -m "feat(queue): cacheWrite mirrors cacheRead's resolved-error ruling

A resolved { error } passes through unqueued; only a rejected promise means
offline. A device that cannot hold the write reports an error, never queued."
```

---

### Task 7: `replayQueue` — serial drain, single-flight, no silent data loss

**Files:**
- Modify: `src/data/queue.ts`
- Test: `src/data/queue.replay.test.ts`

**Interfaces:**
- Consumes: Task 5's `listQueued` / `removeQueued` / `bumpAttempts`; Task 3's `MAX_ATTEMPTS`.
- Produces: `type Dispatch = (record: QueuedRecord) => Promise<{ ok: true } | { error: string }>`
  and `replayQueue(dispatch: Dispatch): Promise<{ replayed: number; blocked: number }>`.

- [ ] **Step 1: Write the failing test**

```ts
// src/data/queue.replay.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { enqueue, listQueued, clearQueue, replayQueue, bumpAttempts } from './queue'
import type { QueuedOp } from '@/src/domain/queuePolicy'

const op = (over: Partial<QueuedOp> = {}): QueuedOp => ({
  action: 'updateTask', docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:00:00.000Z',
  ...over,
})

beforeEach(async () => { await clearQueue() })

describe('replayQueue (spec D-Q-5)', () => {
  it('dispatches every queued write in FIFO order and empties the queue', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    await enqueue(op({ docId: 'c' }))
    const seen: string[] = []
    const result = await replayQueue(async (record) => { seen.push(record.docId); return { ok: true } })
    expect(seen).toEqual(['a', 'b', 'c'])
    expect(result).toEqual({ replayed: 3, blocked: 0 })
    expect(await listQueued()).toEqual([])
  })

  it('stops at a REJECTED dispatch and leaves that write and every later one queued', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    await enqueue(op({ docId: 'c' }))
    const result = await replayQueue(async (record) => {
      if (record.docId === 'b') throw new TypeError('Failed to fetch')
      return { ok: true }
    })
    expect(result).toEqual({ replayed: 1, blocked: 0 })
    expect((await listQueued()).map((r) => r.docId)).toEqual(['b', 'c'])
  })

  it('counts a RESOLVED error without deleting the write, and stops the drain', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    const result = await replayQueue(async () => ({ error: 'Could not update this task.' }))
    expect(result).toEqual({ replayed: 0, blocked: 0 })
    const queued = await listQueued()
    expect(queued.map((r) => r.docId)).toEqual(['a', 'b'])
    expect(queued[0].attempts).toBe(1)
    expect(queued[1].attempts).toBe(0)
  })

  it('reports a write blocked once it has been refused MAX_ATTEMPTS times', async () => {
    await enqueue(op({ docId: 'a' }))
    const [record] = await listQueued()
    await bumpAttempts(record)
    await bumpAttempts({ ...record, attempts: 1 })
    // attempts is now 2; one more refusal reaches MAX_ATTEMPTS.
    const result = await replayQueue(async () => ({ error: 'refused' }))
    expect(result).toEqual({ replayed: 0, blocked: 1 })
    expect((await listQueued())[0].attempts).toBe(3)
  })

  it('does not dispatch a write already at MAX_ATTEMPTS', async () => {
    await enqueue(op({ docId: 'a' }))
    const [record] = await listQueued()
    await bumpAttempts(record)
    await bumpAttempts({ ...record, attempts: 1 })
    await bumpAttempts({ ...record, attempts: 2 })
    const dispatch = vi.fn(async () => ({ ok: true }) as { ok: true })
    const result = await replayQueue(dispatch)
    expect(dispatch).not.toHaveBeenCalled()
    expect(result).toEqual({ replayed: 0, blocked: 1 })
  })

  it('is single-flight — a second drain during one in progress dispatches nothing', async () => {
    await enqueue(op({ docId: 'a' }))
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => { release = resolve })
    const dispatch = vi.fn(async () => { await gate; return { ok: true } as { ok: true } })

    const first = replayQueue(dispatch)
    const second = await replayQueue(dispatch)
    expect(second).toEqual({ replayed: 0, blocked: 0 })
    release()
    expect(await first).toEqual({ replayed: 1, blocked: 0 })
    expect(dispatch).toHaveBeenCalledTimes(1)
  })

  it('releases the single-flight guard even when a dispatch rejects', async () => {
    await enqueue(op({ docId: 'a' }))
    await replayQueue(async () => { throw new TypeError('Failed to fetch') })
    const seen: string[] = []
    await replayQueue(async (r) => { seen.push(r.docId); return { ok: true } })
    expect(seen).toEqual(['a'])
  })
})
```

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/data/queue.replay.test.ts`
Expected: FAIL — `replayQueue` is not exported.

- [ ] **Step 3: Implement — append to `src/data/queue.ts`**

```ts
export type Dispatch = (record: QueuedRecord) => Promise<{ ok: true } | { error: string }>

// Module-level, so a drain triggered by mount and a drain triggered by an `online` event cannot
// both walk the queue and apply one record twice (spec D-Q-6).
let draining = false

/**
 * Drains the queue one write at a time, oldest first (spec D-Q-5).
 *
 * Serial, because two patches to one document that failed to coalesce must still land in the
 * order the user made them, and parallel dispatch would not guarantee that.
 *
 * - resolved `{ ok: true }` — the write landed; delete it and continue.
 * - REJECTED — still offline; stop, and leave this write and every later one queued.
 * - resolved `{ error }` — the server refused; count the attempt, KEEP the write, and stop rather
 *   than spinning through a queue that is going to be refused the same way. At `MAX_ATTEMPTS` the
 *   write is reported blocked, and is not dispatched again.
 *
 * Nothing is ever auto-deleted on failure. Discarding an edit the user made, to tidy a queue, is
 * the one outcome worse than a stuck queue.
 */
export async function replayQueue(dispatch: Dispatch): Promise<{ replayed: number; blocked: number }> {
  if (draining) return { replayed: 0, blocked: 0 }
  draining = true
  let replayed = 0
  let blocked = 0
  try {
    for (const record of await listQueued()) {
      if (record.attempts >= MAX_ATTEMPTS) { blocked += 1; continue }
      let outcome: { ok: true } | { error: string }
      try {
        outcome = await dispatch(record)
      } catch {
        break
      }
      if ('error' in outcome) {
        await bumpAttempts(record)
        if (record.attempts + 1 >= MAX_ATTEMPTS) blocked += 1
        break
      }
      if (record.id !== undefined) await removeQueued(record.id)
      replayed += 1
    }
  } finally {
    draining = false
  }
  return { replayed, blocked }
}
```

and extend the policy import once more:

```ts
import {
  coalesce, MAX_ATTEMPTS, WRITE_LOST, type QueuedOp, type QueuedRecord,
} from '@/src/domain/queuePolicy'
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/data/queue.replay.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Mutation-test the three guards**

Coverage cannot tell you whether these tests bite. Break each of the following, run
`npx vitest run src/data/queue.replay.test.ts`, and record which test goes red:

1. Change `if (draining) return ...` to `if (false) return ...`.
2. Change `break` in the rejection catch to `continue`.
3. Change `await bumpAttempts(record)` to a no-op.

Each must turn at least one test red. If any stays green, strengthen the test or delete the code,
and write the adjudication into the ledger. Restore the file afterwards and re-run to confirm
green.

- [ ] **Step 6: Commit**

```bash
npx tsc --noEmit && npx eslint . && git add -A && git commit -m "feat(queue): serial single-flight replay that never discards an edit"
```

---

### Task 8: `src/state/queueStore.ts` and the listener that feeds it

**Files:**
- Create: `src/state/queueStore.ts`
- Modify: `src/data/queue.ts` (publish counts after every mutation of the queue)
- Test: `src/state/queueStore.test.ts`, `src/data/queue.counts.test.ts`

**Interfaces:**
- Consumes: Task 5 and Task 7's queue functions; `MAX_ATTEMPTS`.
- Produces: `setQueueListener(listener: (counts: QueueCounts) => void): void` and
  `interface QueueCounts { pending: number; blocked: number }` from `src/data/queue.ts`;
  `useQueueStore` from `src/state/queueStore.ts` with `{ pending, blocked, setCounts }`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/data/queue.counts.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  enqueue, clearQueue, listQueued, bumpAttempts, replayQueue, setQueueListener,
  type QueueCounts,
} from './queue'
import type { QueuedOp } from '@/src/domain/queuePolicy'

const op = (over: Partial<QueuedOp> = {}): QueuedOp => ({
  action: 'updateTask', docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:00:00.000Z',
  ...over,
})

beforeEach(async () => { setQueueListener(() => {}); await clearQueue() })

describe('count publication', () => {
  it('publishes the pending count after an enqueue', async () => {
    const seen: QueueCounts[] = []
    setQueueListener((counts) => seen.push(counts))
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    expect(seen.at(-1)).toEqual({ pending: 2, blocked: 0 })
  })

  it('publishes zero after the queue drains', async () => {
    await enqueue(op({ docId: 'a' }))
    const seen: QueueCounts[] = []
    setQueueListener((counts) => seen.push(counts))
    await replayQueue(async () => ({ ok: true }))
    expect(seen.at(-1)).toEqual({ pending: 0, blocked: 0 })
  })

  it('counts a write at MAX_ATTEMPTS as blocked, not pending', async () => {
    await enqueue(op({ docId: 'a' }))
    const [record] = await listQueued()
    await bumpAttempts(record)
    await bumpAttempts({ ...record, attempts: 1 })
    const seen: QueueCounts[] = []
    setQueueListener((counts) => seen.push(counts))
    await bumpAttempts({ ...record, attempts: 2 })
    expect(seen.at(-1)).toEqual({ pending: 0, blocked: 1 })
  })

  it('publishes zero after clearQueue', async () => {
    await enqueue(op({ docId: 'a' }))
    const seen: QueueCounts[] = []
    setQueueListener((counts) => seen.push(counts))
    await clearQueue()
    expect(seen.at(-1)).toEqual({ pending: 0, blocked: 0 })
  })

  it('a listener that throws does not break the write path', async () => {
    setQueueListener(() => { throw new Error('listener exploded') })
    await expect(enqueue(op())).resolves.toBe(true)
  })
})
```

```ts
// src/state/queueStore.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { useQueueStore } from './queueStore'
import { enqueue, clearQueue } from '@/src/data/queue'

beforeEach(async () => { await clearQueue() })

describe('useQueueStore', () => {
  it('starts empty', () => {
    useQueueStore.getState().setCounts({ pending: 0, blocked: 0 })
    expect(useQueueStore.getState().pending).toBe(0)
    expect(useQueueStore.getState().blocked).toBe(0)
  })

  it('receives counts the data layer publishes, without the data layer importing it', async () => {
    await enqueue({
      action: 'updateTask', docId: 't1', arg: { done: true },
      authoredAt: '2026-08-20T10:00:00.000Z',
    })
    expect(useQueueStore.getState().pending).toBe(1)
  })
})
```

- [ ] **Step 2: Run and confirm they fail**

Run: `npx vitest run src/data/queue.counts.test.ts src/state/queueStore.test.ts`
Expected: FAIL — `setQueueListener` is not exported; `./queueStore` does not resolve.

- [ ] **Step 3: Implement the publication side in `src/data/queue.ts`**

Add near the top, under the imports:

```ts
export interface QueueCounts { pending: number; blocked: number }

type QueueListener = (counts: QueueCounts) => void
let queueListener: QueueListener = () => {}

/**
 * Lets `src/state/queueStore.ts` learn the counts without this module importing UI state — the
 * same arrangement `setStaleListener` uses in `src/data/cache.ts`, and for the same reason.
 */
export function setQueueListener(listener: QueueListener): void {
  queueListener = listener
}

/**
 * Publishes after every operation that can change the queue. Never throws: a listener that
 * explodes must not break the write path, exactly as `endLoad` in cache.ts must not break a load
 * the cache satisfied.
 */
async function publishCounts(): Promise<void> {
  const records = await listQueued()
  const blocked = records.filter((r) => r.attempts >= MAX_ATTEMPTS).length
  try {
    queueListener({ pending: records.length - blocked, blocked })
  } catch {
    // See above.
  }
}
```

Then call `await publishCounts()` at the end of `enqueue` (after `db.close()`, before the
`return stored`), of `removeQueued`, of `bumpAttempts`, of `clearQueue`, and once at the end of
`replayQueue` inside the `finally` block after `draining = false`.

`enqueue` becomes:

```ts
  const stored = await runWrite(db, (store) => { store.put(merged) })
  db.close()
  await publishCounts()
  return stored
```

- [ ] **Step 4: Implement the store**

```ts
// src/state/queueStore.ts
import { create } from 'zustand'
import { setQueueListener, type QueueCounts } from '@/src/data/queue'

interface QueueStore {
  /** Writes made on this device that have not reached the server yet. */
  pending: number
  /** Writes the server refused MAX_ATTEMPTS times. They are still on the device, unsent. */
  blocked: number
  setCounts: (counts: QueueCounts) => void
}

export const useQueueStore = create<QueueStore>((set) => ({
  pending: 0,
  blocked: 0,
  setCounts: ({ pending, blocked }) => set({ pending, blocked }),
}))

// Registered at module init, once — mirrors `src/state/offlineStore.ts`. The data layer
// deliberately does not import this store.
setQueueListener((counts) => {
  useQueueStore.getState().setCounts(counts)
})
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/data/queue.counts.test.ts src/state/queueStore.test.ts src/data/queue.test.ts src/data/queue.replay.test.ts`
Expected: PASS.

Note the ordering hazard these two files have with each other: `queueStore.ts` registers the
listener at module init, and `queue.counts.test.ts` re-registers its own in `beforeEach`. That is
why every count test sets its listener *inside* the test, and why `beforeEach` resets it.

- [ ] **Step 6: Commit**

```bash
npx tsc --noEmit && npx eslint . && git add -A && git commit -m "feat(queue): publish pending and blocked counts through a listener"
```

---

### Task 9: `PendingWritesBanner`

**Files:**
- Create: `src/shell/PendingWritesBanner.tsx`
- Modify: `app/(app)/layout.tsx` (mount it beside `OfflineBanner`, line 31)
- Test: `src/shell/PendingWritesBanner.test.tsx`

**Interfaces:**
- Consumes: Task 8's `useQueueStore`; Task 3's `pendingCopy` / `blockedCopy`.
- Produces: `PendingWritesBanner(): React.JSX.Element | null`.

- [ ] **Step 1: Write the failing test**

```tsx
// src/shell/PendingWritesBanner.test.tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PendingWritesBanner } from './PendingWritesBanner'
import { useQueueStore } from '@/src/state/queueStore'

beforeEach(() => { useQueueStore.getState().setCounts({ pending: 0, blocked: 0 }) })

describe('PendingWritesBanner (spec D-Q-7)', () => {
  it('renders nothing when the queue is empty', () => {
    const { container } = render(<PendingWritesBanner />)
    expect(container).toBeEmptyDOMElement()
  })

  it('says a pending change lives on this device only', () => {
    useQueueStore.getState().setCounts({ pending: 1, blocked: 0 })
    render(<PendingWritesBanner />)
    expect(screen.getByRole('status')).toHaveTextContent(
      "1 change is saved on this device only — it'll sync when you're back online.",
    )
  })

  it('pluralises', () => {
    useQueueStore.getState().setCounts({ pending: 4, blocked: 0 })
    render(<PendingWritesBanner />)
    expect(screen.getByRole('status')).toHaveTextContent('4 changes are saved on this device only')
  })

  it('reports blocked writes as not saved', () => {
    useQueueStore.getState().setCounts({ pending: 0, blocked: 2 })
    render(<PendingWritesBanner />)
    expect(screen.getByRole('status')).toHaveTextContent(
      "2 changes couldn't be saved. Reload to see the current data.",
    )
  })

  it('shows both sentences when both counts are non-zero', () => {
    useQueueStore.getState().setCounts({ pending: 1, blocked: 1 })
    render(<PendingWritesBanner />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('1 change is saved on this device only')
    expect(status).toHaveTextContent("1 change couldn't be saved")
  })

  it('never claims a queued change is synced, secure or backed up (M16.0)', () => {
    useQueueStore.getState().setCounts({ pending: 2, blocked: 2 })
    render(<PendingWritesBanner />)
    expect(screen.getByRole('status').textContent).not.toMatch(/synced|secure|encrypted|backed up/i)
  })
})
```

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/shell/PendingWritesBanner.test.tsx`
Expected: FAIL — cannot resolve `./PendingWritesBanner`.

- [ ] **Step 3: Implement**

```tsx
// src/shell/PendingWritesBanner.tsx
'use client'

import { useQueueStore } from '@/src/state/queueStore'
import { pendingCopy, blockedCopy } from '@/src/domain/queuePolicy'
import { tokens } from '@/src/design/tokens'

/**
 * Shown while writes are waiting on the device (spec D-Q-7). Sibling of `OfflineBanner`, and
 * governed by the same M16.0 copy discipline: a queued change is plaintext in IndexedDB on this
 * device and nowhere else, so the wording never says synced, secure or backed up. Every string
 * lives in `queuePolicy.ts`.
 */
export function PendingWritesBanner(): React.JSX.Element | null {
  const pending = useQueueStore((s) => s.pending)
  const blocked = useQueueStore((s) => s.blocked)
  if (pending === 0 && blocked === 0) return null
  return (
    <div
      role="status"
      style={{
        fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.muted,
        background: tokens.surface.inset, borderRadius: tokens.radius.chip,
        padding: '6px 12px', margin: '0 0 12px',
      }}
    >
      {pending > 0 ? pendingCopy(pending) : null}
      {pending > 0 && blocked > 0 ? ' ' : null}
      {blocked > 0 ? blockedCopy(blocked) : null}
    </div>
  )
}
```

- [ ] **Step 4: Mount it**

In `app/(app)/layout.tsx`, add the import beside the existing `OfflineBanner` import (line 7) and
render it directly after `<OfflineBanner />` (line 31):

```tsx
import { PendingWritesBanner } from '@/src/shell/PendingWritesBanner'
```
```tsx
        <OfflineBanner />
        <PendingWritesBanner />
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/shell/PendingWritesBanner.test.tsx`
Expected: PASS, 6 tests.

- [ ] **Step 6: Commit**

```bash
npx tsc --noEmit && npx eslint . && git add -A && git commit -m "feat(queue): a banner that says pending writes live on this device only"
```

---

### Task 10: The dispatcher and `QueueDrainer`

**Files:**
- Create: `src/data/queueDispatch.ts`
- Create: `src/shell/QueueDrainer.tsx`
- Modify: `app/(app)/layout.tsx`
- Test: `src/data/queueDispatch.test.ts`, `src/shell/QueueDrainer.test.tsx`

**Interfaces:**
- Consumes: Task 7's `replayQueue` / `Dispatch`; the eight server actions.
- Produces: `queueDispatch: Dispatch` from `src/data/queueDispatch.ts`;
  `QueueDrainer(): null` from `src/shell/QueueDrainer.tsx`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/data/queueDispatch.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

const actions = {
  updateTask: vi.fn(async () => ({ ok: true }) as const),
  updateEvent: vi.fn(async () => ({ ok: true }) as const),
  updateSection: vi.fn(async () => ({ ok: true }) as const),
  updateGift: vi.fn(async () => ({ ok: true }) as const),
  renameCircleAction: vi.fn(async () => ({ ok: true }) as const),
  renameTaskList: vi.fn(async () => ({ ok: true }) as const),
  setCaptureNoteState: vi.fn(async () => ({ ok: true }) as const),
  assignCaptureNote: vi.fn(async () => ({ ok: true }) as const),
}
vi.mock('@/app/(app)/actions', () => actions)

const { queueDispatch } = await import('./queueDispatch')

beforeEach(() => { for (const fn of Object.values(actions)) fn.mockClear() })

const record = (over: Record<string, unknown>) => ({
  action: 'updateTask', docId: 'd1', arg: { done: true },
  authoredAt: '2026-08-20T10:00:00.000Z', attempts: 0, id: 1, ...over,
}) as Parameters<typeof queueDispatch>[0]

describe('queueDispatch', () => {
  it('routes a patch-shaped write to its action with the document id and the patch', async () => {
    await queueDispatch(record({ action: 'updateTask', docId: 't7', arg: { done: true } }))
    expect(actions.updateTask).toHaveBeenCalledWith('t7', { done: true })
  })

  it('routes each of the four patch-shaped actions', async () => {
    await queueDispatch(record({ action: 'updateEvent', docId: 'e1', arg: { title: 'x' } }))
    await queueDispatch(record({ action: 'updateSection', docId: 's1', arg: { inputs: [] } }))
    await queueDispatch(record({ action: 'updateGift', docId: 'g1', arg: { sorted: true } }))
    expect(actions.updateEvent).toHaveBeenCalledWith('e1', { title: 'x' })
    expect(actions.updateSection).toHaveBeenCalledWith('s1', { inputs: [] })
    expect(actions.updateGift).toHaveBeenCalledWith('g1', { sorted: true })
  })

  it('routes each of the four scalar actions with its single argument', async () => {
    await queueDispatch(record({ action: 'renameCircleAction', docId: 'c1', arg: 'Family' }))
    await queueDispatch(record({ action: 'renameTaskList', docId: 'l1', arg: 'Errands' }))
    await queueDispatch(record({ action: 'setCaptureNoteState', docId: 'n1', arg: 'processed' }))
    await queueDispatch(record({ action: 'assignCaptureNote', docId: 'n2', arg: 'p9' }))
    expect(actions.renameCircleAction).toHaveBeenCalledWith('c1', 'Family')
    expect(actions.renameTaskList).toHaveBeenCalledWith('l1', 'Errands')
    expect(actions.setCaptureNoteState).toHaveBeenCalledWith('n1', 'processed')
    expect(actions.assignCaptureNote).toHaveBeenCalledWith('n2', 'p9')
  })

  it('returns whatever the action returned', async () => {
    actions.updateTask.mockResolvedValueOnce({ error: 'nope' } as never)
    expect(await queueDispatch(record({}))).toEqual({ error: 'nope' })
  })
})
```

```tsx
// src/shell/QueueDrainer.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'

const replayQueue = vi.fn(async () => ({ replayed: 0, blocked: 0 }))
vi.mock('@/src/data/queue', () => ({ replayQueue }))
vi.mock('@/src/data/queueDispatch', () => ({ queueDispatch: vi.fn() }))

const { QueueDrainer } = await import('./QueueDrainer')

beforeEach(() => { replayQueue.mockClear() })

describe('QueueDrainer (spec D-Q-6)', () => {
  it('drains once on mount', async () => {
    render(<QueueDrainer />)
    await waitFor(() => expect(replayQueue).toHaveBeenCalledTimes(1))
  })

  it('drains again when the browser comes back online', async () => {
    render(<QueueDrainer />)
    await waitFor(() => expect(replayQueue).toHaveBeenCalledTimes(1))
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(replayQueue).toHaveBeenCalledTimes(2))
  })

  it('stops listening once unmounted', async () => {
    const { unmount } = render(<QueueDrainer />)
    await waitFor(() => expect(replayQueue).toHaveBeenCalledTimes(1))
    unmount()
    window.dispatchEvent(new Event('online'))
    expect(replayQueue).toHaveBeenCalledTimes(1)
  })

  it('renders nothing', () => {
    const { container } = render(<QueueDrainer />)
    expect(container).toBeEmptyDOMElement()
  })
})
```

- [ ] **Step 2: Run and confirm they fail**

Run: `npx vitest run src/data/queueDispatch.test.ts src/shell/QueueDrainer.test.tsx`
Expected: FAIL — neither module resolves.

- [ ] **Step 3: Implement the dispatcher**

```ts
// src/data/queueDispatch.ts
import {
  updateTask, updateEvent, updateSection, updateGift,
  renameCircleAction, renameTaskList, setCaptureNoteState, assignCaptureNote,
} from '@/app/(app)/actions'
import type { Dispatch } from './queue'
import type { TaskPatch } from './repositories/tasksRepo'
import type { EventPatch } from './repositories/eventsRepo'
import type { SectionPatch } from './repositories/sectionsRepo'
import type { GiftPatch } from './repositories/giftsRepo'

/**
 * Turns a queued record back into the server action that made it (spec D-Q-1's eight).
 *
 * The casts are where the untyped-at-rest boundary is paid for: IndexedDB hands back structured
 * clones, so the argument's type is a claim this file makes and `enqueue`'s callers honour. It is
 * the same boundary `readCached<T>` crosses on the read side.
 */
export const queueDispatch: Dispatch = async (record) => {
  switch (record.action) {
    case 'updateTask': return updateTask(record.docId, record.arg as TaskPatch)
    case 'updateEvent': return updateEvent(record.docId, record.arg as EventPatch)
    case 'updateSection': return updateSection(record.docId, record.arg as SectionPatch)
    case 'updateGift': return updateGift(record.docId, record.arg as GiftPatch)
    case 'renameCircleAction': return renameCircleAction(record.docId, record.arg as string)
    case 'renameTaskList': return renameTaskList(record.docId, record.arg as string)
    case 'setCaptureNoteState':
      return setCaptureNoteState(record.docId, record.arg as 'processed' | 'dismissed')
    case 'assignCaptureNote': return assignCaptureNote(record.docId, record.arg as string)
  }
}
```

Confirm the four patch type names before writing the imports:

```bash
command grep -n 'export type \(Task\|Event\|Section\|Gift\)Patch' src/data/repositories/*.ts
```

- [ ] **Step 4: Implement the drainer**

```tsx
// src/shell/QueueDrainer.tsx
'use client'

import { useEffect } from 'react'
import { replayQueue } from '@/src/data/queue'
import { queueDispatch } from '@/src/data/queueDispatch'

/**
 * Drains the offline write queue on mount and whenever the browser reports it is online again
 * (spec D-Q-6). Renders nothing — a sibling of `ServiceWorkerRegistrar` in that respect.
 *
 * No polling and no retry timer: `replayQueue` is single-flight, so the two triggers cannot
 * double-apply a record, and a drain that stops because the network is still down will be
 * retried by the next `online` event.
 */
export function QueueDrainer(): null {
  useEffect(() => {
    void replayQueue(queueDispatch)
    const drain = (): void => { void replayQueue(queueDispatch) }
    window.addEventListener('online', drain)
    return () => { window.removeEventListener('online', drain) }
  }, [])
  return null
}
```

- [ ] **Step 5: Mount it in `app/(app)/layout.tsx`**

```tsx
import { QueueDrainer } from '@/src/shell/QueueDrainer'
```

Render it beside the other shell-level effect components (next to `ServiceWorkerRegistrar` — find
it with `command grep -n 'ServiceWorkerRegistrar' "app/(app)/layout.tsx"`; if it is mounted in
`app/layout.tsx` instead, mount `QueueDrainer` in `app/(app)/layout.tsx` regardless, because the
queue only exists for a signed-in session).

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run src/data/queueDispatch.test.ts src/shell/QueueDrainer.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
npx tsc --noEmit && npx eslint . && git add -A && git commit -m "feat(queue): dispatch queued writes back to their actions, drained on reconnect"
```

---

### Task 11: Wire the four opted-in call sites

**Files:**
- Modify: `src/profile/ThreadsCard.tsx` (the `toggle` handler, around line 71-87)
- Modify: `app/(app)/calendar/page.tsx` (around line 109)
- Modify: `app/(app)/tasks/page.tsx` (its `updateTask` handler)
- Modify: `app/(app)/capture/page.tsx` (its `setCaptureNoteState` handler)
- Test: `src/profile/ThreadsCard.test.tsx` (extend), plus the existing tests of the three pages

**Interfaces:**
- Consumes: Task 6's `cacheWrite`, Task 3's `QueuedOp`.
- Produces: nothing consumed by later tasks.

- [ ] **Step 1: Write the failing test for the thread toggle**

Append to `src/profile/ThreadsCard.test.tsx`:

```tsx
it('keeps the toggled row and does not roll back when the write is queued offline', async () => {
  // A rejected action is what offline looks like (src/data/cache.ts's ruling). Before the queue,
  // this test's oracle was a rollback; the queue turns it into "the row stays, and no error".
  const user = userEvent.setup()
  vi.mocked(updateTask).mockRejectedValueOnce(new TypeError('Failed to fetch'))
  render(<ThreadsCard personId="p1" threads={[thread({ $id: 't1', title: 'Call Sam', done: false })]} />)

  await user.click(screen.getByRole('checkbox', { name: /call sam/i }))

  await waitFor(() => expect(screen.getByRole('checkbox', { name: /call sam/i })).toBeChecked())
  expect(screen.queryByText(/could not update this task/i)).not.toBeInTheDocument()
})
```

Adjust the render props and the row query to whatever the existing tests in that file already use —
read the file first and copy its own helpers rather than inventing new ones.

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/profile/ThreadsCard.test.tsx`
Expected: FAIL — the row rolls back and the error appears, because the current `catch` restores
the snapshot.

- [ ] **Step 3: Route the toggle through `cacheWrite`**

In `src/profile/ThreadsCard.tsx`, replace the body of `toggle`:

```tsx
  async function toggle(thread: TaskDoc) {
    const next = !thread.done
    const snapshot = threads
    setThreads((prev) => prev.map((t) => (t.$id === thread.$id ? { ...t, done: next } : t)))
    // Offline, this write is held on the device and replayed on reconnect (spec D-Q-7): the row
    // stays toggled, the banner says the change is on this device only, and NOTHING here claims
    // it is saved. A resolved `{ error }` still rolls back — the server refused it.
    const res = await cacheWrite(
      {
        action: 'updateTask',
        docId: thread.$id,
        arg: { done: next },
        authoredAt: new Date().toISOString(),
      },
      () => updateTask(thread.$id, { done: next }),
    )
    if ('error' in res) {
      setThreads(snapshot)
      setError(res.error)
      return
    }
    setError(null)
  }
```

and add the import:

```tsx
import { cacheWrite } from '@/src/data/queue'
```

Note what disappears: the `try`/`catch`. `cacheWrite` never rejects, so a `catch` around it would
be a dead branch — and this repo removes those rather than keeping them (`shellCache.ts`'s
`typeof caches` guard, `seed.ts`'s band term).

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/profile/ThreadsCard.test.tsx`
Expected: PASS, including every pre-existing test in the file. If a pre-existing test that
asserted a rollback on rejection now fails, that test's oracle described the OLD contract —
update it deliberately and classify it in the ledger as "edited to track real behaviour", never
as "edited to pass".

- [ ] **Step 5: Repeat for the other three sites, one at a time, test first**

For each of `app/(app)/calendar/page.tsx` (`updateEvent`), `app/(app)/tasks/page.tsx`
(`updateTask`), and `app/(app)/capture/page.tsx` (`setCaptureNoteState`): read the handler, write
the equivalent "queued offline keeps the optimistic state and shows no error" test in that page's
existing test file, watch it fail, then wrap the call in `cacheWrite` with the matching
`action` / `docId` / `arg`, and watch it pass. Commit after each one.

The `arg` for each:

```ts
{ action: 'updateEvent',          docId: eventId, arg: patch,   authoredAt: new Date().toISOString() }
{ action: 'updateTask',           docId: taskId,  arg: patch,   authoredAt: new Date().toISOString() }
{ action: 'setCaptureNoteState',  docId: noteId,  arg: state,   authoredAt: new Date().toISOString() }
```

- [ ] **Step 6: Full suite, captured**

```bash
npx vitest run > /tmp/queue-t11.txt 2>&1; echo "EXIT=$?"; tail -6 /tmp/queue-t11.txt
```
Expected: EXIT=0.

- [ ] **Step 7: Commit**

```bash
npx tsc --noEmit && npx eslint . && git add -A && git commit -m "feat(queue): route four update call sites through cacheWrite"
```

---

### Task 12: Logout empties the queue

**Files:**
- Modify: `src/shell/ScopeBar.tsx:113`
- Test: `src/shell/ScopeBar.test.tsx` (extend)

**Interfaces:**
- Consumes: Task 5's `clearQueue`.
- Produces: nothing.

- [ ] **Step 1: Write the failing test**

Append to `src/shell/ScopeBar.test.tsx`, following whatever mocking that file already uses for
`clearCache` / `clearShellCaches`:

```tsx
it('empties the write queue on logout, alongside both caches', async () => {
  const user = userEvent.setup()
  render(<ScopeBar />)
  await user.click(screen.getByRole('button', { name: /log out/i }))
  expect(clearQueue).toHaveBeenCalled()
})
```

- [ ] **Step 2: Run and confirm it fails**

Run: `npx vitest run src/shell/ScopeBar.test.tsx`
Expected: FAIL — `clearQueue` was not called.

- [ ] **Step 3: Implement**

```tsx
import { clearQueue } from '@/src/data/queue'
```
```tsx
        <form action={logOut} onSubmit={() => { void clearCache(); void clearShellCaches(); void clearQueue() }}>
```

Extend the comment above that form to record the consequence, because it is a real one (R-Q-2):
unreplayed writes are DISCARDED at logout. Leaving one user's pending writes in a browser profile
the next user signs into is the worse failure, and the banner has been showing the count.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/shell/ScopeBar.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx tsc --noEmit && npx eslint . && git add -A && git commit -m "feat(queue): empty the write queue on logout

Discards unreplayed writes on purpose (R-Q-2): leaving them in a browser
profile the next user signs into is the worse failure."
```

---

### Task 13: Whole-branch verification, mutation pass, ledger

**Files:**
- Create: `.superpowers/sdd/write-queue-progress.md` (gitignored; local ledger)
- Modify: `docs/superpowers/plans/2026-08-20-m16-write-queue.md` (append an "Execution corrections" tail)

- [ ] **Step 1: Run every gate, capturing output**

```bash
npx vitest run > /tmp/queue-final-suite.txt 2>&1; echo "SUITE=$?"; tail -6 /tmp/queue-final-suite.txt
npx tsc --noEmit; echo "TSC=$?"
npx eslint .; echo "LINT=$?"
npx vitest run --coverage > /tmp/queue-final-cov.txt 2>&1; echo "COV=$?"; command grep -c ERROR /tmp/queue-final-cov.txt
npm run build > /tmp/queue-final-build.txt 2>&1; echo "BUILD=$?"; tail -20 /tmp/queue-final-build.txt
```

Expected: `SUITE=0`, `TSC=0`, `LINT=0`, `COV=0` with `0` ERROR lines, `BUILD=0`. Test count at or
above 11367 plus everything this plan added.

- [ ] **Step 2: Prove the domain coverage threshold**

```bash
node -e "const c=require('./coverage/coverage-final.json');const bad=Object.entries(c).filter(([p])=>p.includes('/src/domain/')).map(([p,f])=>{const pct=o=>{const v=Object.values(o);return v.length?v.filter(x=>Array.isArray(x)?x.every(y=>y>0):x>0).length/v.length:1};return [p.split('/src/domain/')[1],pct(f.s),pct(f.f),pct(f.b)]}).filter(r=>r[1]<1||r[2]<1||r[3]<1);console.log(bad.length?bad:'all 100%')"
```
Expected: `all 100%`.

- [ ] **Step 3: Mutation-test every guard this branch added**

For each mutation: apply it, run the named suite, record which test goes red, then revert.

| # | File | Mutation |
| --- | --- | --- |
| 1 | `queuePolicy.ts` | `coalesce` always returns `{ ...incoming }` |
| 2 | `queuePolicy.ts` | `pendingCopy` drops the "on this device only" clause |
| 3 | `queue.ts` | `enqueue` ignores `existing` and always inserts a new record |
| 4 | `queue.ts` | `enqueue` returns `true` unconditionally |
| 5 | `queue.ts` | `cacheWrite` enqueues on a resolved `{ error }` too |
| 6 | `queue.ts` | `cacheWrite` returns `{ queued: true }` when `enqueue` returned false |
| 7 | `queue.ts` | `replayQueue` drops the `draining` guard |
| 8 | `queue.ts` | `replayQueue` deletes the record on a resolved `{ error }` |
| 9 | `queue.ts` | `replayQueue` continues instead of breaking on rejection |
| 10 | `queue.ts` | `publishCounts` counts blocked records as pending |
| 11 | `QueueDrainer.tsx` | the cleanup function is removed |
| 12 | `PendingWritesBanner.tsx` | the `pending === 0 && blocked === 0` early return is removed |

Every one must turn a named test red. **Where a mutation stays green, adjudicate it in writing** —
strengthen the test, or delete the dead code, or state plainly that it is known-green and why. A
count is not an adjudication.

- [ ] **Step 4: Write the ledger**

`.superpowers/sdd/write-queue-progress.md` records: the measured gate output from Step 1, the
mutation table with the test that went red for each row, every test edited during Task 11
classified as "edited to track real behaviour" or "edited to pass", and any residual discovered
while executing that is not already R-Q-1 … R-Q-7.

- [ ] **Step 5: Append the "Execution corrections" tail to this plan**

Record everything running the plan corrected in it — wrong line numbers, a test whose oracle did
not hold, an interface that had to change. The PWA shell plan carries the same tail and the
handoff points readers at it.

- [ ] **Step 6: Merge**

Use `superpowers:finishing-a-development-branch`. There is no remote; completion is a local merge
to `main`.

---

## Self-review

**Spec coverage.** D-Q-1 → Task 3 (registry) + Task 11 (the four wired sites). D-Q-2 → Task 4.
D-Q-3 → Tasks 2, 5, 6. D-Q-4 → Task 3's `coalesce` + Task 5's `enqueue`. D-Q-5 → Task 7.
D-Q-6 → Task 10. D-Q-7 → Tasks 9 and 11. D-Q-8 → Task 12. §6's testing list → the tests in
Tasks 2-10 plus Task 13's mutation pass. §7's deviation → recorded in `queuePolicy.ts`'s
`QueuedOp` docblock, which is where an implementer will actually meet it.

**Residual coverage.** R-Q-1 documented in code (Task 3). R-Q-2 documented at the call site
(Task 12). R-Q-3 … R-Q-7 are deliberate non-deliverables and need no task; Task 13 records any
new ones.

**Type consistency.** `QueuedOp` / `QueuedRecord` / `QueueableAction` / `QueueCounts` / `Dispatch`
/ `WriteOutcome` are each defined once and imported thereafter. `arg` is the field name
everywhere (never `args`, never `patch`). `VIEWS_STORE` replaces `CACHE_STORE` in Task 1 and no
later task refers to the old name.

**Known gap the implementer must close, not paper over.** Task 11 Steps 1 and 5 name test files
and handlers without quoting their existing helpers, because those files were not read while
writing this plan. Read each one before writing its test and reuse its own fixtures — do not
invent a parallel set.

---

## Execution corrections

Recorded after running the plan, in the same spirit as the PWA shell plan's tail. Each entry is
something the plan got wrong or under-specified, corrected in the branch.

1. **Task 4's regex was wrong in a way that looked right.** The plan's single pattern spanned the
   parameter list with `[\s\S]*?`, which pairs one function's NAME with a LATER function's return
   type — and still returned exactly 15 names, so the count assertion passed while the list was
   nonsense (it contained `getScopeData` and `createPersonAction`). The oracle now splits on
   `export async function ` first and reads each declaration's own return type. Any future
   file-text oracle over this file should do the same.

2. **Task 11 shipped two of its four call sites, on purpose.** The calendar page and capture
   triage render server-confirmed state only, so a queued write there would leave the pre-edit
   value on screen while the banner announced a pending change. Wired: `ThreadsCard` and the tasks
   board, both already optimistic. Recorded as R-Q-8 in the spec.

3. **`src/data/queuedActions.ts` was not in the plan and should have been.** Wrapping `cacheWrite`
   at each call site duplicates the `{ queued: true }` → "don't roll back" decision once per site.
   One wrapper module holds it instead. `ThreadsCard` was written the direct way first and then
   refactored onto it, so the branch carries one pattern rather than two.

4. **Task 13's mutation #4 was a real gap, not a formality.** `enqueue` returning `true`
   unconditionally passed the entire suite: the only failure path under test was `openDb` resolving
   `null`, which returns before a transaction is attempted. Closed with a test that mocks `openDb`
   to a database whose `transaction` throws.

5. **A mutation that appears green must be proven applied.** Mutations #1 and #2 first appeared
   green because a shell-quoting failure meant the edit never reached the file. Every mutation edit
   in this branch asserts its anchor (`assert old in s`) before writing.

6. **The plan's `QueueStore` interface extended `QueueCounts` and then redeclared both fields.**
   Corrected to a plain interface before implementation.
