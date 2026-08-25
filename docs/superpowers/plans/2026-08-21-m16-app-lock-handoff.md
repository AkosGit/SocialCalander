# Handoff — Social Calendar, after the M16 offline write queue

Written 2026-08-21. Everything marked **[M]** was measured at the commit named. **[J]** is
judgement — argue with it. Re-verify before relying on anything: this project's most expensive
lesson, re-earned in four separate sessions now, is that a confident claim is not a measurement.

Supersedes `docs/superpowers/plans/2026-08-20-m16-remaining-handoff.md`. That document's §4
ordering still holds; its §1 status is stale (sub-project 2 is now done).

---

## 1. State

Nested repo. Git root `/Users/akos/Desktop/Social calander`; the Next.js app is `social-calendar/`.
**Run every `npm`/`npx` command from `social-calendar/`.**

- Branch: **`main`**. HEAD **`cbb97cb`**. Tree clean. **No git remote** — completion is a local merge.
- M15 (encryption) remains **CANCELLED**. Tag `archive/m15-encryption-abandoned-2026-08-16` → `b8dc759`.
- Merged in M16 so far: **M16.0** (honest copy), **M16.0a** (rescued fixtures), **M16.1** (offline
  read cache) at `cf0a0c1`, the **PWA shell** at `6792f15`, and the **offline write queue** at
  **`14f71d9`**.

### Where sub-project 3 actually is

**The app-lock SPEC is written and committed (`cbb97cb`). There is no plan and no code.** Do not
assume otherwise from any summary, including this one — check:

```bash
for f in src/domain/appLock.ts src/data/appLockDevice.ts src/data/webauthn.ts \
         src/state/appLockStore.ts src/shell/AppLockGate.tsx src/domain/push.ts app/api/calendar; do
  printf "%-30s " "$f"; [ -e "$f" ] && echo PRESENT || echo ABSENT
done
```

**[M]** at `cbb97cb`: all seven ABSENT. Present from sub-project 2: `src/data/idb.ts`,
`src/data/queue.ts`, `src/data/queuedActions.ts`, `src/data/queueDispatch.ts`,
`src/domain/queuePolicy.ts`, `src/state/queueStore.ts`, `src/shell/QueueDrainer.tsx`,
`src/shell/PendingWritesBanner.tsx`.

### Standing consequence, unchanged

Sensitive-section content is stored in Appwrite **plaintext**. Three on-disk surfaces are now
plaintext on the device: the IndexedDB read cache, the IndexedDB write queue, and Cache Storage.
**App-lock does not change any of that** — it gates the screen while all three sit underneath it.
Say so in every piece of copy. **Nothing is deployed.**

---

## 2. Verify first (from `social-calendar/`)

```bash
npx vitest run
```
```bash
npx tsc --noEmit
```
```bash
npx eslint .
```
```bash
npx vitest run --coverage
```
```bash
npm run build
```

**[M]** at `cbb97cb`: **164 files / 11435 tests**, exit 0. `tsc` and `eslint` exit 0 with zero
output lines. Coverage exit 0, zero `ERROR` lines, `src/domain/**` 100% s/f/b across **24** files.
`npm run build` exit 0, prerendering `○ /manifest.webmanifest` and `○ /offline` alongside
`ƒ Proxy (Middleware)`. **Treat the counts as floors.**

**Capture suite output to a file, every time.** See §9 open item 1 for why this rule exists.

**Coverage rule — this project has got it wrong repeatedly.** `coverage-final.json` has no lines
map. Read `s`/`f`/`b` programmatically. Lines are proven only by the coverage run exiting 0 with
zero `ERROR` lines. **Never** read the terminal coverage table. **Never** pipe vitest through
`head` (SIGPIPE → phantom failures). Run suites serially. **Do not edit `vitest.config.ts`.**

**Generated files have drift oracles.** If you change `src/sw/entry.ts`, `src/domain/swPolicy.ts`,
or the icon generator, regenerate or the suite goes red — by design:

```bash
npm run generate:sw
```
```bash
npm run generate:icons
```

---

## 3. Framework

`AGENTS.md`: **this is NOT the Next.js you know.** Read `node_modules/next/dist/docs/` before
writing anything framework-shaped. Do not write Next.js from memory. It has been right every time.

---

## 4. Do next

| # | Sub-project | New persisted schema? |
| --- | --- | --- |
| 1 | PWA shell — **DONE** (`6792f15`) | no |
| 2 | Offline write queue — **DONE** (`14f71d9`) | no |
| 3 | **App-lock ← START HERE. Spec done, plan next.** | **no — and this was verified, not assumed** |
| 4 | **M17.0, pulled forward** — the `setup:appwrite` provisioning fix | it *is* the schema fix |
| 5 | Web Push + timezone-aware cron | **yes** |
| 6 | The webcal feed, unguessable + revocable token | **yes** |

**Sub-project 3 is not blocked. [M]** `appLock` is already provisioned — it is in the boolean loop
at `scripts/setup-appwrite.ts:101` and has been since M0. The only thing standing in the way of a
live toggle is `SettingsPatch`, which excludes `appLock` on purpose so that a live switch is a
compile error (`src/data/repositories/settingsRepo.ts:16-17`); that exclusion's own note says
"ships in M16". Widening it is this sub-project's job.

**Start from the spec, which is already written:**
`docs/superpowers/specs/2026-08-21-m16-app-lock-design.md` (D-AL-1 … D-AL-5, R-AL-1 … R-AL-6).
Run `superpowers:writing-plans` against it, then TDD per task, then merge locally.

**Why 4 still precedes 5 and 6 [J, unchanged and still grounded]:** both add persisted schema, and
every un-run schema addition accumulates in `scripts/setup-appwrite.ts` — a live-deploy write
hazard with no test. M11 and M14 each added to it without running it; that is how the hazard
reached its current state. Neither push nor webcal is verifiable end-to-end without a deployment
(push needs VAPID keys, a push service and a scheduler), so both should deliver their pure units —
`cron::dueUsers(now)`, `push.buildPayload(digest)` — and defer live verification to M17.

---

## 5. Read this before calling anything a flake

**[M]** A real regression was nearly dismissed as an environmental flake during M16.1 — by the
controller, three times in a row.

"Green in isolation, red under full-suite load" is **the signature of a load-sensitive timing
regression**, not a flake. Establish a baseline by running the suite at the actual pre-change
commit in a detached worktree — never by stashing part of the change. The first agent to
investigate "confirmed pre-existing" via a stash that left 13 wrappings and 6 test edits in the
tree. The proper experiment gave 5/5 RED at `066e71d` vs 6/6 GREEN at `1fe6daf`.

**New, and the same disease in a different organ [M, this session]:** two mutation tests appeared
GREEN and were nearly adjudicated as "the code is unreachable". They were not green — a
shell-quoting failure meant the edit never reached the file. **A mutation that appears green must
be proven to have been applied before it is adjudicated.** Every mutation edit now asserts its
anchor (`assert old in s`) before writing.

---

## 6. Rulings not to relitigate

### From the write queue (sub-project 2)

- **`cacheWrite` mirrors `cacheRead`.** A RESOLVED `{ error }` passes straight through and is never
  queued; only a REJECTED promise means offline. Server actions resolve `{ error }` for "not logged
  in", and replaying that on reconnect would apply a write the server already refused.
- **The write path does NOT degrade silently, and that asymmetry is deliberate.** The read cache
  no-ops when IndexedDB is missing, because "a cache failure must never break a load the network
  satisfied". A write queue that cannot store loses the user's edit, so `enqueue` returns `false`
  and `cacheWrite` reports an error — never `{ queued: true }`.
- **Roadmap D3's server-side last-write-wins on `updatedAt` is NOT delivered, on purpose.**
  Repositories stamp `updatedAt` from the server clock at write time (`tasksRepo.ts:88`), so a
  replayed op is stamped at replay time by construction. Honouring authored time safely needs a
  read-before-write compare per replayed op, and no second writer exists to exercise it. Client-side
  coalescing IS delivered. Spec §7, residual R-Q-1. Re-read that section before "fixing" it.
- **Only views that already hold optimistic state are wired to the queue** (R-Q-8). The calendar
  page and capture triage render server-confirmed state only; queuing there would leave the pre-edit
  value on screen while the banner announced a pending change.
- **`src/data/idb.ts` owns the database's name, version and store names.** Two modules opening one
  database at two versions is a runtime `VersionError`, not a type error. Do not re-inline it.

### From the app-lock spec (sub-project 3, not yet built)

- **D-AL-1: app-lock is a client-side SCREEN gate, not an authentication boundary.** The real
  boundary is the `sc_session` cookie in `middleware.ts`. That is why there is no server challenge,
  no attestation verification and no server-side credential: server verification would make the code
  read like an auth boundary without being one, which is worse than not having it.
- **D-AL-2: it fails OPEN, always.** No platform authenticator, or a credential that is gone, opens
  the app and says so. Fail-closed strands a user outside their own data on a gate that provides no
  real protection anyway. Nothing overrides this.
- **D-AL-3: the gate keys on THIS DEVICE's credential, not on the stored flag** — a deviation from
  the roadmap's `appLock.gate(settings)`, argued in the spec. A settings-driven gate needs a loader
  before it can decide, has no answer on a cold cache offline, and would let one device's
  `appLock: true` lock out a device that never enrolled.

### Older, still binding

- **`cacheRead` keeps the `await` on its write.** That is what makes the stored-payload oracle
  deterministic.
- **`NewPersonModal`'s Create `disabled` is the exact complement of `handleSubmit`'s guard.**
  Enabled-and-inert is unreachable by construction. Do not refactor that apart.
- **All caching decisions live in `src/domain/swPolicy.ts`.** `public/sw.js` is generated — never
  hand-edit it.
- **D-PWA-3:** the worker caches navigation HTML, safe only because no routed file renders user
  data. `app/routeInvariant.test.ts` enforces it on file text. **A new server-rendered page that
  reads user data writes that user's content into Cache Storage in plaintext.**
- **No `skipWaiting()`** in the worker (D-PWA-5).

---

## 7. Process rules that earned their place

- **Mutation testing is the only real evidence a test works.** Break the code, run the suite, name
  the test that goes red. **[M]** In the write queue it caught a live gap: `enqueue` returning
  `true` unconditionally passed the entire 11 000-test suite, because the only failure path under
  test was `openDb` resolving `null` — which returns before a transaction is ever attempted. A
  quota-refused transaction is the other way the device fails to hold a write. **A coverage
  percentage is not evidence.**
- **When a mutation stays green, adjudicate it in writing** — strengthen the test, delete the dead
  code, or state plainly that it is known-green and why. And first prove the mutation was applied
  (§5).
- **A dead defensive branch is worse than no branch.** Repo precedent: the `seed.ts` band term and
  the `typeof caches` guard in `shellCache.ts` were both removed once measured dead. The write
  queue's call sites carry no `try`/`catch` around `queuedUpdateTask` for the same reason — it
  never rejects, so a catch would be dead.
- **When you sweep, paste raw output and adjudicate every hit.** A count is not an adjudication.
- **A test edited to pass and a test edited to track real behaviour look identical in a stat
  summary.** Classify each one. **[M]** Sub-project 2 edited exactly one pre-existing test
  (`ThreadsCard.test.tsx`'s rejecting-updateTask case) and the ledger records why.

---

## 8. Environment traps

**Newly measured this session:**

- **A file-text oracle over `app/(app)/actions.ts` must SPLIT before it reads return types.** The
  obvious single regex — matching the name, then spanning the parameter list with `[\s\S]*?`, then
  the return type — pairs one function's NAME with a LATER function's return type. It produced a
  list containing `getScopeData` and `createPersonAction` while still returning a plausible count of
  exactly 15. See `app/(app)/queueRegistry.test.ts` for the correct shape.
- **`fake-indexeddb` state is shared across a test file's cases.** Any suite that asserts on queue
  contents must `await clearQueue()` in `beforeEach`, or one test's offline write becomes another's
  oracle. `ThreadsCard.test.tsx` and `app/(app)/tasks/page.test.tsx` both do this now.
- **`vi.spyOn(idbModule, 'openDb')` DOES work** under this repo's transform — the ES binding is
  live. No `vi.mock` factory needed for that case.

**Inherited, still true:**

- **esbuild cannot run under jsdom** (jsdom's `TextEncoder` is from a different realm). Use a
  per-file `// @vitest-environment node` docblock. Do not edit `vitest.config.ts`.
- **Vite statically rewrites `new URL(x, import.meta.url)`**; with a dynamic argument it evaluates
  to the string `"undefined"`. Use `node:path` in any test that builds a path from data.
- **`tsx` transforms scripts to CJS**, where top-level `await` is a hard error. Use an async IIFE.
- **`ls` and `cat >` in the same command is not a check.** Check before you overwrite, in a
  separate call.
- `grep -r` is a ripgrep shim honouring ignore files → returns nothing over gitignored
  `.superpowers/`. Use `command grep`.
- zsh eats unquoted glob args: quote `--include='*.tsx'` and `git show "$rev:path"`.
- `JSON.parse(JSON.stringify(-0))` is `0`; `expect(0).toBe(-0)` FAILS under `Object.is`.
- `vi.clearAllMocks()` does not drain a `mockResolvedValueOnce` queue.
- `userEvent.upload` filters files against the input's `accept`.
- A second `vi.spyOn` on the same method → infinite recursion; use `Object.defineProperty` to
  replace a global. (This is why the WebAuthn tests in the app-lock spec say to replace
  `navigator.credentials` that way.)
- `next start` serves `public/` from the **build snapshot** — a file added after the build 404s.
- **Node ships a broken global `localStorage`** that shadows jsdom's working one. Any test touching
  it must import `src/test/localStorage.ts` per file — it is deliberately NOT global. App-lock's
  device module will need this.
- Repo has **0** coverage-suppression comments and 4 justified `eslint-disable`. Do not add to
  either.

---

## 9. Open items

1. **An unidentified single-test failure, evidence lost.** One full-suite run during the PWA shell
   work failed exactly ONE of 11362 tests and the output was not captured, so the failing test is
   **unknown**. **Do not attribute it to the known `settings/page.test.tsx` intermittent — that is a
   guess, not a measurement.** Every run since has been captured and green, including all of
   sub-project 2's. If it recurs, the capture names it; instrument from there.
2. **Service worker registration is unverified (R-PWA-1).** **[M]** Against a real
   `npm run build && npm run start`: `/sw.js` returns 200 with the specified headers, `/offline`
   returns 200 without a session, the manifest serves correct JSON, and `/icons/icon-192.png` is a
   5107-byte PNG. But `navigator.serviceWorker.register` failed in the in-app browser pane. The
   headers were exonerated (a rebuild with both suspects removed failed identically); the pane is
   the likely cause, unproven. **Confirm by hand in a normal browser (DevTools → Application →
   Service Workers), or in M17's Playwright smoke.** App-lock adds R-AL-6 to the same list: WebAuthn
   is mocked in every test, so whether a browser actually prompts is hand-verifiable only.
3. **`settings/page.test.tsx` intermittent (~20% pre-fix)** was fixed on a mechanism argument, not a
   reproduction. Now well past 25 consecutive full-suite greens — corroboration, not proof. If it
   returns: instrument it, do not retime it.
4. **`src/shell/LogModal.tsx:47`** carries the same seed-once defect class fixed in
   `NewPersonModal` (`people[0]?.$id`). Less harmful — Save is disabled, not enabled-and-inert.
   Out of scope, unfixed.
5. **`src/state/**` is absent from `vitest.config.ts`'s `coverage.include`** — all five stores
   (`scopeStore`, `logModalStore`, `refreshStore`, `offlineStore`) plus the new `queueStore` — five
   in total — get zero coverage collection. Pre-existing. Owner decision; three sub-projects running have all been
   barred from touching that file.
6. **M17.1's map-pin leak is still open** — `placePins` plus `map.ts:101`'s strict-null guard that
   `undefined` walks past. The demo deliberately still shows a map pin for a sensitive location.
7. **Two standing pre-deploy warnings, both still open.** `GEMINI_API_KEY` in `social-calendar/.env`
   is not rotated — a real key was pasted into a transcript; `.env` is gitignored so nothing reached
   git, but it is compromised at the provider until rotated. **This is the owner's action, not an
   agent's.** And `npm run setup:appwrite` is a live-deploy write hazard with no test: M14 made
   `saveLog` a second `people.snoozedUntil` writer, so on an un-re-provisioned instance, logging an
   interaction fails. **Sub-project 4 fixes this and blocks 5 and 6.**

8. **`src/search/search.composition.test.tsx` failed 2 of 11504 tests on ONE `--coverage` run,
   and the evidence was CAPTURED this time.** [M, app-lock session] Unlike open item 1, this
   failure has a name, a mechanism and a saved transcript.

   What failed: `drives the roadmap User Test end to end (jazz -> Prague -> ...)` — **timed out at
   5000ms**; and `with hideSensitive:false, a Triggers-only word ("Ferro") returns at least one
   result` — `expected 0 to be greater than 0`.

   **[M] Reproduction attempts, all serial, same machine:**

   | Commit | Coverage runs | Failures | Durations |
   | --- | --- | --- | --- |
   | `2fba3be` (pre-app-lock) | 4 | **0** | 70.90s, 116.86s, 84.77s (+1 at session start) |
   | `3021cf1` (app-lock merged) | 5 | **1** | **148.66s (the failure)**, 71.32s, 71.39s, 81.07s, 83.81s |

   **It did not reproduce in four further attempts on the same commit.** The one failing run is
   also the only run outside the 70-117s band, and the baseline reached 116.86s while still
   passing. Raw output: `.superpowers/sdd/app-lock-search-composition-failure.txt`; the experiment
   log: `.superpowers/sdd/app-lock-search-composition-experiment.txt`.

   **Mechanism, as far as it is measured.** The file has no configured `testTimeout`, so it runs
   on vitest's 5000ms default. The end-to-end test drives **13 interactions and 37 keystrokes**,
   each a re-render plus a search over the demo seed, and the whole file measured **6892ms** on
   the failing run. Coverage instrumentation roughly doubles wall-clock. So the test's budget is
   too small for the work it does under `--coverage` on a loaded machine.

   **NOT attributed to app-lock, and not attributed to a flake either.** The file imports
   `SearchView` and the seed only — no layout, no `AppLockGate`, nothing this sub-project touched
   (verified by reading its imports). But four passes are not proof of innocence, and the baseline
   was never observed at 148s, so the comparison is not like-for-like at the tail.

   **Unproven hypothesis for the SECOND failure**, offered as a lead rather than a finding: a
   vitest test that times out is not cleanly unwound, so the aborted `userEvent` typing may bleed
   into the next test in the file. That would make "Ferro" collateral from the timeout rather than
   an independent defect. Nobody has instrumented this.

   **Do not "fix" this by retiming on a guess.** If it recurs, the saved transcript names the
   tests; instrument from there. A per-file `testTimeout` docblock on
   `search.composition.test.tsx` is the obvious candidate once the mechanism is confirmed — and it
   would NOT require editing `vitest.config.ts`, which stays off-limits.

### Residuals, recorded and unfixed

**From the write queue (spec §8):** **R-Q-1** cross-writer conflicts resolve last-replayed-wins, not
last-authored-wins. **R-Q-2** logout discards unreplayed writes (deliberate; the count is visible
beforehand but the discard is not confirmed). **R-Q-3** offline creates are unsupported. **R-Q-4**
six update-shaped actions that return their document are excluded — notably `snoozePerson` and
`setPersonAddress`. **R-Q-5** the drift oracle matches file text, so an action declared through a
type alias slips past it. **R-Q-6** the queue is unbounded; nothing evicts. **R-Q-7** a blocked
record has no UI to inspect or dismiss it. **R-Q-8** only the two optimistic views are wired.

**From app-lock's spec, before a line is written (spec §7):** **R-AL-1** the gate is client-side;
devtools bypasses it. **R-AL-2** all three plaintext on-disk surfaces stay plaintext underneath it.
**R-AL-3** no inactivity re-lock. **R-AL-4** clearing site data silently disables the gate on that
device. **R-AL-5** enabling on one device does not protect another. **R-AL-6** WebAuthn is mocked in
every test.

**From M16.1:** **R1** a session ending without an explicit logout leaves the caches — now applying
to IndexedDB (both stores) and Cache Storage. **R2** the sanitizer's "exactly two types carry
`sensitive`" knowledge is hand-maintained. **R2b** `sanitizeForCache`'s top-level-only walk is
unpinned. **R4** the offline banner reports the load batch, not the view.

**From the PWA shell:** **R-PWA-1** the worker runtime is not unit-tested, only its policy is.
**R-PWA-2** the icons are placeholder quality — shipping them must be a decision, not an oversight.
**R-PWA-3** Cache Storage is a plaintext on-disk surface. **R-PWA-4** the D-PWA-3 invariant is
enforced on file text, not types.

Also unfixed: no cache eviction, and `offlineStore` registers its stale listener as a module-init
side effect (`queueStore` now does the same, by the same deliberate pattern).

---

## 10. Artefacts

- **Roadmap (authoritative):** `docs/superpowers/plans/2026-07-23-social-calendar-v1.md`
- **App-lock (NEXT):** spec `docs/superpowers/specs/2026-08-21-m16-app-lock-design.md`. No plan yet.
- **Write queue:** spec `docs/superpowers/specs/2026-08-20-m16-write-queue-design.md`; plan
  `docs/superpowers/plans/2026-08-20-m16-write-queue.md` — **read its "Execution corrections"
  tail**, which records the six things running the plan corrected in it.
- **PWA shell:** spec `docs/superpowers/specs/2026-08-20-m16-pwa-shell-design.md`; plan
  `docs/superpowers/plans/2026-08-20-m16-pwa-shell.md` (also has an execution-corrections tail).
- **M16.1:** spec `docs/superpowers/specs/2026-08-19-m16.1-offline-cache-design.md`; plan
  `docs/superpowers/plans/2026-08-19-m16.1-offline-cache.md`.
- **Prior handoffs:** `2026-08-20-m16-remaining-handoff.md` (this one supersedes it),
  `2026-08-19-m16-m17-handoff.md`, `2026-08-16-m16-m17-handoff.md`.
- **Ledgers (gitignored, local only, invisible to `grep -r`):** `.superpowers/sdd/` at the GIT ROOT,
  not inside `social-calendar/`. Sub-project 2's is `write-queue-progress.md` — it carries the
  full gate table, the 12-mutation adjudication, and the test-edit classification.
