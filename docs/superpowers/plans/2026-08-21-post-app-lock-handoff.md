# Handoff — Social Calendar, after app-lock

Written 2026-08-21. Everything marked **[M]** was measured at the commit named, in this session.
**[J]** is judgement — argue with it. Re-verify before relying on anything: this project's most
expensive lesson, re-earned in five separate sessions now, is that a confident claim is not a
measurement.

Supersedes `docs/superpowers/plans/2026-08-21-m16-app-lock-handoff.md`. That document's §4 ordering
still holds from row 4 onward; its §1 status is stale (sub-project 3 is now done). Its §9 open items
are carried forward below, **including the new open item 8 it gained after it was written** — read
that one before you touch the coverage gate.

---

## 1. State

Nested repo. Git root `/Users/akos/Desktop/Social calander`; the Next.js app is `social-calendar/`.
**Run every `npm`/`npx` command from `social-calendar/`.**

- Branch: **`main`**. HEAD **`300f79c`**. Tree clean. **No git remote** — completion is a local merge.
- M15 (encryption) remains **CANCELLED**. Tag `archive/m15-encryption-abandoned-2026-08-16` → `b8dc759`.
- Merged in M16: **M16.0** (honest copy), **M16.0a** (rescued fixtures), **M16.1** (offline read
  cache) at `cf0a0c1`, the **PWA shell** at `6792f15`, the **offline write queue** at `14f71d9`,
  and **app-lock** at **`3021cf1`**.
- The app-lock development branch `build/social-calendar-m16-app-lock` was **kept**, matching the 11
  existing `build/*` branches — this repo has never deleted one.

### M16 is now complete. What app-lock actually shipped

**[M]** at `3021cf1`, five new modules plus two widenings:

| File | What it owns |
| --- | --- |
| `src/domain/appLock.ts` | `gate()` — the pure three-boolean decision — and all ten user-facing strings |
| `src/data/appLockDevice.ts` | the device's credential id in `localStorage`, and the platform-authenticator probe |
| `src/data/webauthn.ts` | `enroll` / `verify`, challenges minted on the device |
| `src/state/appLockStore.ts` | `unlocked`, in memory only, never persisted |
| `src/shell/AppLockGate.tsx` | the lock screen, the retry, the fail-open notice |
| `app/(app)/layout.tsx` | **modified** — the gate wraps the whole body, not just `{children}` |
| `settingsRepo.ts` / `SettingsToggles.tsx` | **modified** — `SettingsPatch` admits `appLock`; the row is live |

### Standing consequence, unchanged

Sensitive-section content is stored in Appwrite **plaintext**. Three on-disk surfaces are plaintext
on the device: the IndexedDB read cache, the IndexedDB write queue, and Cache Storage. **App-lock
changes none of that** — it gates the screen while all three sit underneath it, and every string it
shows says exactly that much. **Nothing is deployed.**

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

**[M]** at `300f79c`: **169 files / 11510 tests**, exit 0. `tsc` and `eslint` exit 0 with zero
output lines. Coverage exit 0, zero `ERROR` lines, `src/domain/**` 100% s/f/b across **25** files
(three separate coverage runs agreed). `npm run build` exit 0, prerendering `○ /manifest.webmanifest`
and `○ /offline` alongside `ƒ Proxy (Middleware)`. **Treat the counts as floors.**

**[M] Re-measured on the working tree after M17.0's drift oracle:** all five gates exit 0 at
**170 files / 11600 tests** (+1 file, +90 tests — `scripts/setup-appwrite.test.ts`). Coverage
still zero `ERROR` lines and `src/domain/**` still 100% across 25 files; the new file lives in
`scripts/`, which `coverage.include` does not cover, so the domain figures are untouched by it.
Suppression counts unchanged (4 / 0), `vitest.config.ts` untouched.

**[M]** Suppression counts, unchanged by app-lock: **4** justified `eslint-disable`, **0** coverage
suppressions. **`vitest.config.ts` is NO LONGER byte-identical to `2fba3be`** — the owner
authorised one change on 2026-08-23, adding `src/state/**` to `coverage.include` (open item 5).
That is the only change; the suppression counts are untouched, and do not add to either of those.

**Capture suite output to a file, every time.** See §9 open items 1 and 8 for why this rule exists,
and note that open item 8 is the first time the rule actually paid out.

**Coverage rule — this project has got it wrong repeatedly.** `coverage-final.json` has no lines
map. Read `s`/`f`/`b` programmatically:

```bash
node -e 'const c=require("./coverage/coverage-final.json");let n=0,bad=[];for(const[p,v]of Object.entries(c)){if(!/\/src\/domain\//.test(p))continue;n++;const pct=m=>{const a=Object.values(m||{}).flat();return a.length?a.filter(x=>x>0).length/a.length*100:100};const b=Object.values(v.b||{}).flat();const bp=b.length?b.filter(x=>x>0).length/b.length*100:100;if(pct(v.s)<100||pct(v.f)<100||bp<100)bad.push(p);}console.log("domain files:",n,"below 100:",bad.length,bad.join(","))'
```

Lines are proven only by the coverage run exiting 0 with zero `ERROR` lines. **Never** read the
terminal coverage table. **Never** pipe vitest through `head` (SIGPIPE → phantom failures). Run
suites serially. **Do not edit `vitest.config.ts` without the owner saying so** — one such change
has now been made (open item 5), and it is the only one.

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
writing anything framework-shaped. Do not write Next.js from memory. It has been right every time,
and it was right again this session — `05-server-and-client-components.md` is what settled that a
Client Component may wrap server-rendered `children` without the layout itself becoming a Client
Component. **[M]** The installed version is **16.2.11**.

---

## 4. Do next

| # | Sub-project | New persisted schema? |
| --- | --- | --- |
| 1-3 | M16 PWA shell, write queue, app-lock — **ALL DONE** | no |
| 4 | **M17.0 — the `setup:appwrite` provisioning fix.** Drift oracle **BUILT** (below); the live run remains, and is the owner's | it *is* the schema fix |
| 5 | Web Push + timezone-aware cron | **yes** |
| 6 | The webcal feed, unguessable + revocable token | **yes** |

### What M17.0 actually is — measured, not inherited

The previous handoffs describe this as "a live-deploy write hazard with no test". **[M]** Both
halves check out, but the shape is narrower than "the script is broken":

- **[M] All 12 collections declared in `schema.ts`'s `COLLECTIONS` have attribute provisioning in
  `scripts/setup-appwrite.ts`**: `captureNotes` (8 attrs), `circles` (3), `events` (4),
  `giftHistory` (4), `gifts` (6), `interactions` (5), `people` (18), `sectionTemplates` (2),
  `sections` (7), `settings` (11), `taskLists` (3), `tasks` (9). Nothing is wholly unprovisioned.
- **[M] `people.snoozedUntil` IS provisioned**, at `scripts/setup-appwrite.ts:130`. So the hazard is
  not a missing line in the script — it is that **the script has never been run against the live
  instance**, so a deployed instance provisioned before that line existed still lacks the attribute,
  and M14's `saveLog` (a second `people.snoozedUntil` writer) fails against it.
- **[M] `settings.appLock` has been provisioned since M0**, in the boolean loop at
  `scripts/setup-appwrite.ts:101` — which is why app-lock was never blocked behind this.
- **[M] There WAS no test that references `setup-appwrite.ts`** — `scripts/generate-sw.test.ts`
  and `scripts/generate-icons.test.ts` both exist and both act as drift oracles for their generated
  artefacts, and the provisioning script had no equivalent. **That asymmetry was the gap. It is now
  closed** — see "What the drift oracle does" below.
- **[M] The script is already idempotent in shape**: `ensureAttribute(existingKeys, name, create, label)`
  reads the collection's current attribute keys first and skips what is present, and there is a
  `waitForAttributeAvailable` helper for the index-creation races.

**[J] The deliverable was a drift oracle, not a rewrite** — the house pattern already existed twice
over, in `app/(app)/queueRegistry.test.ts` (file-text oracle over the action list) and
`app/routeInvariant.test.ts` (file-text oracle over routed files).

### What the drift oracle does — and what it deliberately does not

**[M] `scripts/setup-appwrite.test.ts`, 90 tests.** It reads `src/data/schema.ts` and
`scripts/setup-appwrite.ts` as TEXT, strips comments from both first, and asserts:

- every field of each collection's `*Doc` interface has an `ensureAttribute` call, and every
  `ensureAttribute` call has a field — **both directions**, per collection;
- every `ensureAttribute` call names ONE attribute consistently across its four arguments: the
  keys-set variable is the one bound from that call's own collection, the guard key equals the key
  the callback creates, and the log label is `<collection>.<key>`;
- every collection in `COLLECTIONS` maps to exactly one `*Doc` interface and vice versa, so a new
  collection cannot arrive unmapped and silently uncovered;
- **the attribute's KIND matches the field's type** — a `string` field provisioned as a boolean has
  the right key and is still wrong. `number` covers integer and float alike: `hue: number` and
  `lat: number | null` are the same TypeScript type, so the oracle cannot tell which creator is
  correct and does not pretend to. A field type that is neither a stored primitive nor declared in
  `KIND_OF_ALIAS` / `STORED_AS` fails loudly rather than being skipped as unrecognised.

**[M] The exceptions are a declared table, not a waiver.** `STORED_AS` in the test names the seven
fields that are not stored one-to-one, with the kind each is stored as — `people.cadence` flattens
to `cadenceEvery`/`cadenceUnit`, `people.createdAt` is Appwrite's system `$createdAt` and is
provisioned nowhere, `sections.inputs` and `sectionTemplates`' `description`/`sensitive`/`inputs`
ride inside a JSON `payload` string, and `captureNotes.proposal` is the same JSON boundary keeping
its own name. An UNdeclared mismatch fails. Mutation M14 proves the table is a fold and not a
waiver: deleting the `cadenceEvery` provisioning outright is still red against `PersonDoc.cadence`.

**[M] 17 mutations against the FULL suite, 0 survivors** — including the two that matter most for
a file-text oracle: commenting a provisioning line OUT is still seen as absent (the §8 comment
trap), and nesting a brace in an interface body fails loudly rather than silently reporting a short
field list. Three of them (M15/M16/M17) exist only to prove the attribute-kind check bites: right key with
the wrong creator, right creator with a retyped field, and a field type nobody declared.
Adjudication in `.superpowers/sdd/m17.0-setup-appwrite-oracle-progress.md`.

**[M] One mutation was caught by an assertion that did not exist when it was written, and that is
the interesting one.** Renaming ONLY `ensureAttribute`'s guard key (leaving the created attribute
correct) SURVIVED the first version of this oracle: the schema-versus-script comparison read the
key out of the `create*Attribute` callback, so it never saw the guard. The script was broken —
the guard would miss the existing key and re-create a provisioned attribute on every run, which is
the exact 400 `attribute_limit_exceeded` abort `ensureAttribute` exists to prevent — and the oracle
was green. The four-way per-call consistency assertion was added in response, and the survivor is
now red. **A drift oracle can be blind to a defect in the very mechanism it is watching; only a
mutation shows you which.**

**[M] It does NOT close open item 7.** The oracle proves the script against the schema. It cannot
prove the script against a DEPLOYED instance — only running the script can, and it still has not
been run. Those are two different halves and only one of them is now covered.

**[M] Enforced on file text, not types** — the same R-Q-5 / R-PWA-4 limitation the other two
oracles carry. A field introduced through a type alias, a mapped type, or a second-level `extends`
slips past it.

**[M] Three things stay deliberately uncovered, and they are the next increment if anyone wants
one.** Attribute **SIZE** — `snoozedUntil` at 16 against `updatedAt` at 32 — because nothing in
`schema.ts` declares a size to check against. **REQUIREDNESS**, because many TypeScript-required
fields are provisioned optional on purpose (`updatedAt` everywhere), so the exception table would
swamp the rule. And **INDEXES**: `createIndex` calls and their `waitForAttributeAvailable` guards
have no schema-side declaration either. All three need a declaration to exist before a test can
check them.

**[M] §8's first trap bit again, exactly as predicted.** Comments in `setup-appwrite.ts` are dense
with literal attribute names ("omitting it would fail: Unknown attribute: updatedAt"), so a
scan that reads comment text pairs the wrong things while still producing a plausible count. Both
sources are comment-stripped before anything is indexed, and mutation M6 proves it.

**Why 4 still precedes 5 and 6 [J, unchanged and still grounded]:** both add persisted schema, and
every un-run schema addition accumulates in `scripts/setup-appwrite.ts`. M11 and M14 each added to it
without running it; that is how the hazard reached its current state. Neither push nor webcal is
verifiable end-to-end without a deployment (push needs VAPID keys, a push service and a scheduler),
so both should deliver their pure units — `cron::dueUsers(now)`, `push.buildPayload(digest)` — and
defer live verification to M17.

---

## 5. Read this before calling anything a flake

**[M]** A real regression was nearly dismissed as an environmental flake during M16.1 — by the
controller, three times in a row. "Green in isolation, red under full-suite load" is **the signature
of a load-sensitive timing regression**, not a flake. Establish a baseline by running the suite at
the actual pre-change commit **in a detached worktree** — never by stashing part of the change.

**[M, this session] The procedure works, and here is the worked example.** One `--coverage` run on
merged `main` failed 2 of 11504 tests in `src/search/search.composition.test.tsx`. Rather than
guessing, a detached worktree was created at the pre-change commit and coverage was run three times
there, alternating with three runs on merged `main`, **strictly serially** — concurrent runs would
distort the very load-sensitivity under test. Result table is in §9 open item 8. The conclusion was
recorded as "not reproduced, not attributed, not declared a flake", which is a weaker and more
honest claim than any of the three tempting alternatives.

**A mutation that appears green must be proven to have been applied before it is adjudicated.**
Every mutation edit asserts its anchor (`assert old in s`) before writing.

---

## 6. Rulings not to relitigate

### From app-lock (sub-project 3, now built)

- **D-AL-1: app-lock is a client-side SCREEN gate, not an authentication boundary.** The real
  boundary is the `sc_session` cookie in `middleware.ts`. There is no server challenge, no
  attestation verification and no server-side credential, because an attacker who can bypass the
  client can bypass the ceremony regardless — server verification would make the code read like an
  authentication boundary without being one, which is worse than not having it.
- **D-AL-2: it fails OPEN, always.** Both `unavailable` paths open the app. Every function in
  `appLockDevice.ts` and `webauthn.ts` resolves to a value rather than rejecting, for exactly this
  reason: a rejection would have to be caught at every call site to reach the same place.
- **D-AL-3: the gate keys on THIS DEVICE's credential, not the stored flag.** A deliberate deviation
  from the roadmap's `appLock.gate(settings)`. The stored flag records the *preference* only.
- **D-AL-4: `unlocked` never persists.** No inactivity timer, no re-lock on visibility change.
- **D-AL-5: enabling runs the ceremony FIRST** and writes `appLock: true` only if it succeeded.
  Disabling writes `false`, forgets the credential, and requires **no** ceremony.
- **[M] A successful enrolment also sets `unlocked`.** This is not decoration: without it,
  `hasCredential` flips true while `unlocked` is still false, and the next re-render of
  `AppLockGate` slams the lock screen into the face of the person who just switched app lock on.
  Found by inspection during T7, fixed test-first. D-AL-4 is untouched — the flag is still
  memory-only, so a reload still re-locks.
- **The gate reads `localStorage` through `useSyncExternalStore`, not during render and not in a
  mount effect.** See §8 — both alternatives are actively wrong here, for two different reasons.

### From the write queue (sub-project 2)

- **`cacheWrite` mirrors `cacheRead`.** A RESOLVED `{ error }` passes straight through and is never
  queued; only a REJECTED promise means offline.
- **The write path does NOT degrade silently, and that asymmetry is deliberate.** The read cache
  no-ops when IndexedDB is missing; a write queue that cannot store loses the user's edit, so
  `enqueue` returns `false` and `cacheWrite` reports an error — never `{ queued: true }`.
- **Roadmap D3's server-side last-write-wins on `updatedAt` is NOT delivered, on purpose.**
  Repositories stamp `updatedAt` from the server clock at write time, so a replayed op is stamped at
  replay time by construction. Spec §7, residual R-Q-1.
- **Only views that already hold optimistic state are wired to the queue** (R-Q-8).
- **`src/data/idb.ts` owns the database's name, version and store names.** Two modules opening one
  database at two versions is a runtime `VersionError`, not a type error.

### Older, still binding

- **`cacheRead` keeps the `await` on its write.** That is what makes the stored-payload oracle
  deterministic.
- **`NewPersonModal`'s Create `disabled` is the exact complement of `handleSubmit`'s guard.**
- **All caching decisions live in `src/domain/swPolicy.ts`.** `public/sw.js` is generated — never
  hand-edit it.
- **D-PWA-3:** the worker caches navigation HTML, safe only because no routed file renders user
  data. `app/routeInvariant.test.ts` enforces it on file text. **A new server-rendered page that
  reads user data writes that user's content into Cache Storage in plaintext.** App-lock leans on
  this invariant directly — it is what makes the pre-hydration render provably leak-free.
- **No `skipWaiting()`** in the worker (D-PWA-5).

---

## 7. Process rules that earned their place

- **Mutation testing is the only real evidence a test works.** **[M, this session]** 19 mutations
  against app-lock, each with an asserted anchor plus a post-write file-changed assertion, each
  followed by a full captured suite run: **19 RED, 0 survivors**. Two of them (the `hasCredential`
  guard and the throwing-`localStorage` catch) reported *other* files in their first three FAIL
  lines, so the intended target was verified explicitly rather than assumed. **A coverage percentage
  is not evidence.**
- **[M] A mutation script whose cleanup is `git checkout -- <path>` DESTROYS uncommitted work.**
  This is the neighbouring hazard to the killed-script one below, and it bit this project: a
  battery copied from M17.0 — where the mutated files were committed, so checkout was correct —
  was pointed at files carrying uncommitted fixes, and reverting after each mutation restored them
  to HEAD, silently deleting the fix. Two files lost their changes. It surfaced only because the
  NEXT mutation's anchor assertion failed on a line the script had itself wiped; without that
  assertion the run would have continued and reported meaningless results against unfixed code.
  **Restore CAPTURED BYTES — snapshot each file's original text on first mutation and write it
  back — and assert the revert succeeded. Commit before mutating, as belt and braces.**
- **[M, this session] Run the mutation battery in the BACKGROUND.** 19 full-suite runs take ~16
  minutes. A foreground run hit the 10-minute tool timeout, was killed mid-mutation, and **left the
  mutation in the working tree** — caught only because `git status` was checked immediately after.
  Give the script an `atexit` handler that `git checkout --`s every file it touches.
- **When a mutation stays green, adjudicate it in writing** — strengthen the test, delete the dead
  code, or state plainly that it is known-green and why.
- **A dead defensive branch is worse than no branch.** Precedent: the `seed.ts` band term and the
  `typeof caches` guard in `shellCache.ts`, both removed once measured dead.
- **When you sweep, paste raw output and adjudicate every hit.** A count is not an adjudication.
- **A test edited to pass and a test edited to track real behaviour look identical in a stat
  summary.** Classify each one. **[M]** App-lock edited three pre-existing tests, all three
  classified "edited to track real behaviour" in the ledger: the `@ts-expect-error` for `appLock`
  (its removal is *forced* by widening `SettingsPatch` — leaving it is an "unused directive" tsc
  error), the three inert-row assertions (the row genuinely became live), and the panel's blanket
  `not.toMatch(/encrypt/i)` oracle.
- **[M, and read this one twice] A test can pass vacuously, and only a mutation will tell you.**
  `installWorkingLocalStorageIfBroken` may install a `MemoryStorage` polyfill backed by a **private
  `#store` Map**. Its keys are therefore not own properties, so `Object.keys(localStorage)` returns
  `[]` **no matter what is stored**. Two tests written during app-lock asserted exactly that — one
  in `AppLockGate.test.tsx`, one in the new `appLockStore.test.ts` — and a mutation that persisted
  `unlocked` to `localStorage` (verified applied: grep 1, then 0 after revert) sailed through both
  GREEN. Both now record writes by **shadowing `setItem`** via `Object.defineProperty`, which works
  on the polyfill and on jsdom's real Storage alike because on each the method lives on a prototype;
  both were then re-proven RED against the same mutation. Fixed in `300f79c`.
  **The general rule: an assertion that reads a container's shape rather than observing the
  operation can be structurally incapable of failing. Mutate every new oracle before trusting it.**
- **[M] Check the convention before arguing from it.** App-lock's plan justified shipping
  `appLockStore` without a test on the premise that "none of the five existing stores has a
  dedicated test". That premise was false — five of the six had one. The claim was never verified
  with `ls src/state/`, and it was wrong. Verify the convention you are appealing to.
- **[M] That copy edit is the interesting one, and the pattern generalises.** App-lock's copy must
  state that it does **not** encrypt, which a blanket ban on the word forbade. The oracle was
  rewritten so that *every sentence mentioning encryption must be a denial*, with `/\bencrypted\b/i`
  and `/end-to-end/i` still banned outright. That is **strictly harder** to satisfy accidentally
  than the ban it replaced. When a copy rule blocks honest copy, tighten the oracle's shape rather
  than loosening its strength.

---

## 8. Environment traps

**Newly measured this session:**

- **A file-text oracle must strip comments before it scans.** The layout oracle written for app-lock
  matched the layout's own comment — which contains the literal `{children}` while *explaining what
  the gate wraps* — and reported a position 374 characters before the JSX. Same disease as the
  `actions.ts` regex trap below, different organ. Strip `{/* … */}` and `^\s*//.*$` first, then
  index. And prove the corrected oracle still bites: removing the wrapper must turn it red.
- **eslint's `react-hooks/set-state-in-effect` forbids the obvious "read localStorage on mount"
  shape.** Calling `setState` synchronously in an effect body is a cascading render and is rejected.
  **Tests and `tsc` were both green while eslint was red** — which is precisely why eslint is a
  separate gate. The correct shape is
  `useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)`: `localStorage` genuinely *is*
  an external store, and the `() => null` server snapshot is what keeps the hydrating pass identical
  to the prerendered HTML. `getSnapshot` must return a stable primitive — returning a fresh object
  loops forever.
- **A bare `: Uint8Array` return annotation is not what you want near the DOM.** It widens to
  `Uint8Array<ArrayBufferLike>`, which admits `SharedArrayBuffer` and is therefore **not** assignable
  to `BufferSource` — three `TS2322`s in `webauthn.ts`. `new Uint8Array(n)` already produces the
  narrow type; the annotation was throwing it away. Write `Uint8Array<ArrayBuffer>`. Do not cast.
- **[M] jsdom leaves `window.PublicKeyCredential` and `navigator.credentials` UNDEFINED.** So
  `isSupported()` is `false` by default and every WebAuthn test must install both with
  `Object.defineProperty`. **[M]** `crypto.getRandomValues`, `atob` and `TextEncoder` are all present
  and working under this repo's jsdom — no polyfill needed.
- **`git worktree remove --force` on a worktree whose `node_modules` you symlinked is safe** — it
  removes the link, not the target. **[M]** Verified afterwards: link count 384, still a real
  directory, `vitest` resolvable. Verify it anyway; the failure mode is catastrophic and silent.

**Inherited, still true:**

- **A file-text oracle over `app/(app)/actions.ts` must SPLIT before it reads return types.** The
  obvious single regex pairs one function's NAME with a LATER function's return type while still
  returning a plausible count. See `app/(app)/queueRegistry.test.ts` for the correct shape.
- **`fake-indexeddb` state is shared across a test file's cases.** Any suite asserting on queue
  contents must `await clearQueue()` in `beforeEach`.
- **`vi.spyOn(module, 'export')` DOES work** under this repo's transform — the ES binding is live.
  **[M]** Confirmed again this session for `webauthn.enroll` / `webauthn.verify`. No `vi.mock`
  factory needed.
- **A second `vi.spyOn` on the same method → infinite recursion**; use `Object.defineProperty` to
  replace a global.
- **Node ships a broken global `localStorage`** that shadows jsdom's working one. Any test touching
  it must `import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'` and call it
  **once per file, before any render**. It is deliberately NOT global. **[M]** Three app-lock test
  files do this.
- **esbuild cannot run under jsdom.** Use a per-file `// @vitest-environment node` docblock.
- **Vite statically rewrites `new URL(x, import.meta.url)`**; with a dynamic argument it evaluates to
  the string `"undefined"`. Use `node:path` + `process.cwd()` in any test that builds a path from
  data. **[M]** The app-lock layout oracle does this.
- **`tsx` transforms scripts to CJS**, where top-level `await` is a hard error. Use an async IIFE.
- **`ls` and `cat >` in the same command is not a check.** Check before you overwrite, separately.
- `grep -r` is a ripgrep shim honouring ignore files → returns nothing over gitignored
  `.superpowers/`. Use `command grep`.
- zsh eats unquoted glob args: quote `--include='*.tsx'` and `git show "$rev:path"`.
- `JSON.parse(JSON.stringify(-0))` is `0`; `expect(0).toBe(-0)` FAILS under `Object.is`.
- `vi.clearAllMocks()` does not drain a `mockResolvedValueOnce` queue.
- `userEvent.upload` filters files against the input's `accept`.
- `next start` serves `public/` from the **build snapshot** — a file added after the build 404s.

---

## 9. Open items

1. **An unidentified single-test failure from the PWA shell work, evidence lost.** One full-suite run
   failed exactly ONE of 11362 tests and the output was not captured, so the failing test is
   **unknown**. **Do not attribute it to the `settings/page.test.tsx` intermittent, and do not
   attribute it to open item 8 either — both are guesses, not measurements.** Open item 8 is a
   *different* signature (two tests, under `--coverage`).
2. **Service worker registration — RESOLVED. The pane was the cause.** The earlier failure of
   `navigator.serviceWorker.register` was in the in-app browser pane only. **[M] Verified in a real
   browser (Playwright Chromium) against `npm run build && npx next start`:**
   - The app registers the worker ITSELF on load — an active registration at scope
     `http://localhost:3000/` was already present before any manual `register()` call. `scriptURL`
     is `/sw.js`, `navigator.serviceWorker.ready` resolves, state `activated`, `isSecureContext`
     true.
   - The shell cache is real: `social-calendar-shell-a74c08287b36a2a1`, matching
     `SHELL_CACHE_PREFIX`.
   - **Offline behaviour verified with the server actually killed** (process terminated, port 3000
     free, `curl` refused). `/calendar`, never visited online, served the `/offline` page —
     "You're offline / This page is not saved on this device." `/login`, visited online first,
     served the REAL cached page. Both halves of the policy, observed.
   - **[M] D-PWA-3's consequence is now empirically visible, not just argued.** After one
     controlled visit the cache holds `/login` and `/offline` navigation HTML, `/manifest.webmanifest`,
     `/icons/icon-192.png` and 12 `/_next/static/` chunks. **That navigation HTML sits on disk in
     plaintext** — which is exactly why `app/routeInvariant.test.ts` must keep passing.
   - **[M] The FIRST visit is uncontrolled, and that is D-PWA-5 working as designed.** On the very
     first load the manifest fetch failed offline because nothing had cached it yet — no
     `skipWaiting()`, so the worker does not control the page that installed it. The second visit
     is controlled and populates the runtime `CACHE_FIRST_EXACT` entries. Measured, not assumed:
     `navigator.serviceWorker.controller` was non-null on the second load.

   **Still open from this item:** R-PWA-1's residual proper — the worker RUNTIME has no unit tests,
   only its policy does. A hand verification is not a regression test. This belongs in M17's
   Playwright smoke.
3. **`settings/page.test.tsx` intermittent (~20% pre-fix)** was fixed on a mechanism argument, not a
   reproduction. Now well past 30 consecutive full-suite greens — corroboration, not proof.
4. **`src/shell/LogModal.tsx` — FIXED** (`19568d4`). It carried the same seed-once defect class as
   `NewPersonModal`: the selection was stored from `people[0]?.$id` at open time, so a modal opened
   before `people` arrived — the `L` shortcut on a cold page — froze at `undefined` with nothing to
   re-seed it, and Save stayed disabled for as long as it stayed open. Now derived per render from
   the current props. **[M] A mutation found a second, worse case the fix depends on**: dropping
   the pick on reopen. Without it, reopening from a different person's profile while a stale pick
   survives logs the interaction against the WRONG person. Two tests added for it.
5. **`src/state/**` coverage — RESOLVED by owner decision, 2026-08-23.** It is now in
   `coverage.include`. **[M] All six stores measure 100% on statements, functions and branches**
   (`appLockStore`, `logModalStore`, `offlineStore`, `queueStore`, `refreshStore`, `scopeStore` —
   only `scopeStore` has any branches at all, 8 of them, all covered). So the coverage was never
   missing; it was invisible. That confirms what this item always said: zero collection does NOT
   mean zero tests.

   **[M] Correcting how this item was framed for five sub-projects.** `coverage.include` is not a
   list with `src/state` accidentally missing — it is an ALLOWLIST, now 6 directories out of the 19
   under `src/`. Still uncollected: `calendar`, `capture`, `digest`, `insights`, `map`, `profile`,
   `search`, `sections`, `settings`, `sw`, `tasks`, `test`, `timeline`. Whether that list is meant
   to be "everything shipped" or "the threshold surface plus context" has never been written down,
   and that question is still open even though this item is closed.

   **No threshold was attached to `src/state/**`.** Only `src/domain/**` is gated at 100%; the rest
   of the include list is reported, not enforced. Attaching one would now be free — every store
   already measures 100% — but that is a further decision and was not the one taken.
6. **M17.1's map-pin leak — FIXED** (`527cf72`). **[M]** `placePins` had no sensitivity check of
   ANY kind: a sensitive section produced a pin carrying its place string and exact coordinates,
   and `hideSensitive` did not remove it — the only surface where that toggle was never wired.
   Now enforced through `SensitiveContentGateway` (never `section.sensitive && …` in the domain
   module, per D-M13-1), with `'map'` taking the same conditional arm as `'search'`; `null`
   settings mean HIDE per D-M13-6. `settings` reaches the map through `getMapData`, mirroring
   `getSearchData`. The `map.ts:101` strict-null guard is `== null` now — the value arrives via
   `JSON.parse`, so a payload written without the keys yielded `undefined`, which walked straight
   past `=== null`. Ledger: `.superpowers/sdd/m17.1-map-leak-logmodal-notice-progress.md`.
   **Not covered: nobody swept the other map surfaces** for section content — `placePins` was the
   reported defect, and `MapList` renders people rather than section locations.
7. **Two standing pre-deploy warnings, both still open.** `GEMINI_API_KEY` in `social-calendar/.env`
   is not rotated — a real key was pasted into a transcript; `.env` is gitignored so nothing reached
   git, but it is compromised at the provider until rotated. **This is the owner's action, not an
   agent's.** And `npm run setup:appwrite` remains un-run against a live instance — **this is now
   the whole of the second warning.** M17.0's drift oracle
   (`scripts/setup-appwrite.test.ts`) closed the script-versus-schema half; nothing in a test suite
   can close this half, because it is a fact about a deployed instance, not about the source. The
   concrete consequence is unchanged: an instance provisioned before M11 lacks
   `people.snoozedUntil`, so M14's `saveLog` fails against it until the script is run.
8. **`src/search/search.composition.test.tsx` failed 2 of 11504 tests on ONE `--coverage` run, and
   the evidence was CAPTURED this time.** Unlike item 1, this one has a name, a mechanism and a saved
   transcript.

   What failed: `drives the roadmap User Test end to end (jazz -> Prague -> ...)` — **timed out at
   5000ms**; and `with hideSensitive:false, a Triggers-only word ("Ferro") returns at least one
   result` — `expected 0 to be greater than 0`.

   **[M] Reproduction attempts, all serial, same machine:**

   | Commit | Coverage runs | Failures | Durations |
   | --- | --- | --- | --- |
   | `2fba3be` (pre-app-lock) | 4 | **0** | 70.90s, 116.86s, 84.77s (+1 at session start) |
   | `3021cf1` (app-lock merged) | 5 | **1** | **148.66s (the failure)**, 71.32s, 71.39s, 81.07s, 83.81s |

   **It did not reproduce in four further attempts on the same commit.** The one failing run is also
   the only run outside the 70–117s band, and the baseline reached 116.86s while still passing. Raw
   output: `.superpowers/sdd/app-lock-search-composition-failure.txt`; experiment log:
   `.superpowers/sdd/app-lock-search-composition-experiment.txt`.

   **[M] Mechanism, as far as it is measured.** The file has no configured `testTimeout`, so it runs
   on vitest's 5000ms default. The end-to-end test drives **13 interactions and 37 keystrokes**, each
   a re-render plus a search over the demo seed, and the whole file measured **6892ms** on the failing
   run. Coverage instrumentation roughly doubles wall-clock.

   **[J] NOT attributed to app-lock, and not attributed to a flake either.** The file imports
   `SearchView` and the seed only — no layout, no `AppLockGate`, nothing app-lock touched (verified by
   reading its imports). But four passes are not proof of innocence, and the baseline was never
   observed at 148s, so the tails are not compared like-for-like.

   **[J] Unproven hypothesis for the SECOND failure**, offered as a lead rather than a finding: a
   vitest test that times out is not cleanly unwound, so the aborted `userEvent` typing may bleed into
   the next test in the file. That would make "Ferro" collateral from the timeout rather than an
   independent defect. Nobody has instrumented this.

   **Do not "fix" this by retiming on a guess.** If it recurs, the saved transcript names the tests;
   instrument from there. A per-file `testTimeout` docblock is the obvious candidate *once the
   mechanism is confirmed* — and it would not require editing `vitest.config.ts`, which stays
   off-limits.

### Residuals, recorded and unfixed

**From app-lock (spec §7):** **R-AL-1** the gate is client-side; devtools bypasses it. **R-AL-2** all
three plaintext on-disk surfaces stay plaintext underneath it. **R-AL-3** no inactivity re-lock — an
unlocked tab stays unlocked until reloaded. **R-AL-4** clearing site data silently disables the gate
on that device. **R-AL-5** enabling on one device does not protect another. **R-AL-6** WebAuthn is
mocked in every test — **whether a browser actually prompts is hand-verifiable only, and was NOT
verified this session**; it joins R-PWA-1 on M17's Playwright list. **R-AL-7 — ADDRESSED** (`8141bdc`), by making the
notice DISMISSIBLE rather than deleting it. It still renders for anyone whose device holds no
credential — every user who never enabled app-lock — but is now dismissible per device. **[M] The
decisive finding: its one actionable case is already served better elsewhere.**
`SettingsToggles.tsx:171` renders `NOT_ON_THIS_DEVICE` under `settings.appLock && !hasCredential`,
WITH a "Set up on this device" button; a global chip with no button adds nothing to that. This
residual's own "a `localStorage` marker could not narrow it" reasoning is about telling
never-enrolled apart from lost-credential — a DIFFERENT goal from dismissing, which a marker
serves fine. Clearing site data takes the dismissal along with the credential, so the notice
returns: correct rather than a flaw, since R-AL-4 says that clear just silently disabled the gate. **R-AL-8** `storage` does not fire in the tab that
made the write, so same-tab repaints rely on some other state change forcing a re-render.

**From the write queue (spec §8):** **R-Q-1** cross-writer conflicts resolve last-replayed-wins.
**R-Q-2** logout discards unreplayed writes. **R-Q-3** offline creates are unsupported. **R-Q-4** six
update-shaped actions returning their document are excluded — notably `snoozePerson` and
`setPersonAddress`. **R-Q-5** the drift oracle matches file text, so an action declared through a type
alias slips past it. **R-Q-6** the queue is unbounded. **R-Q-7** a blocked record has no UI. **R-Q-8**
only the two optimistic views are wired.

**From M16.1:** **R1** a session ending without an explicit logout leaves the caches. **R2** the
sanitizer's "exactly two types carry `sensitive`" knowledge is hand-maintained. **R2b**
`sanitizeForCache`'s top-level-only walk is unpinned. **R4** the offline banner reports the load
batch, not the view.

**From the PWA shell:** **R-PWA-1** the worker runtime is not unit-tested, only its policy is.
**R-PWA-2** the icons are placeholder quality — shipping them must be a decision, not an oversight.
**R-PWA-3** Cache Storage is a plaintext on-disk surface. **R-PWA-4** the D-PWA-3 invariant is
enforced on file text, not types.

Also unfixed: no cache eviction, and `offlineStore`/`queueStore` register their listeners as
module-init side effects. `appLockStore` deliberately does **not** — nothing in the data layer
publishes lock state.

---

## 10. Artefacts

- **Final-review handoff (2026-08-23):** `docs/superpowers/plans/2026-08-23-final-review-handoff.md`
  — for the session that compares the design against the finished app. It grades against
  **`WORKFLOWS.md` and the Claude Design visual bundle ONLY**, deliberately NOT against the roadmap
  (written by the same process that built the app). Encryption/M15 is out of scope by decision. It
  owns the review method and a §-by-§ checklist; this document stays authoritative for how the repo
  works, the gates, the traps and the open items.
- **Roadmap (authoritative):** `docs/superpowers/plans/2026-07-23-social-calendar-v1.md`
- **App-lock:** spec `docs/superpowers/specs/2026-08-21-m16-app-lock-design.md` (D-AL-1 … D-AL-5,
  R-AL-1 … R-AL-8); plan `docs/superpowers/plans/2026-08-21-m16-app-lock.md` — the plan carries
  **four plan-level decisions (D-AL-6 … D-AL-9)** covering what the spec left implicit: when the gate
  reads storage, what renders while the async probe is in flight, where the WebAuthn user handle
  comes from, and why the `unavailable` notice was taken literally.
- **Write queue:** spec `docs/superpowers/specs/2026-08-20-m16-write-queue-design.md`; plan
  `docs/superpowers/plans/2026-08-20-m16-write-queue.md` — **read its "Execution corrections" tail**.
- **PWA shell:** spec `docs/superpowers/specs/2026-08-20-m16-pwa-shell-design.md`; plan
  `docs/superpowers/plans/2026-08-20-m16-pwa-shell.md`.
- **M16.1:** spec `docs/superpowers/specs/2026-08-19-m16.1-offline-cache-design.md`; plan
  `docs/superpowers/plans/2026-08-19-m16.1-offline-cache.md`.
- **Prior handoffs:** `2026-08-21-m16-app-lock-handoff.md` (this one supersedes it — but its open
  item 8, added after it was written, is carried forward above), `2026-08-20-m16-remaining-handoff.md`,
  `2026-08-19-m16-m17-handoff.md`, `2026-08-16-m16-m17-handoff.md`.
- **Ledgers (gitignored, local only, invisible to `grep -r`):** `.superpowers/sdd/` at the GIT ROOT,
  not inside `social-calendar/`. App-lock's is `app-lock-progress.md` — it carries the gate table, the
  19-mutation adjudication (plus 3 later ones), the test-edit classification, and the
  search-composition experiment.
  Alongside it: `app-lock-search-composition-failure.txt` and
  `app-lock-search-composition-experiment.txt`.
  M17.1's three defect fixes (map-pin leak, LogModal seed, dismissible notice) are in
  `m17.1-map-leak-logmodal-notice-progress.md` — 15 mutations, one survivor, and the
  `git checkout` process failure written up in full.
  M17.0's is `m17.0-setup-appwrite-oracle-progress.md` — the 14-mutation adjudication (including
  the one SURVIVOR and how it was adjudicated), the declared exception table, and a list of what
  the oracle deliberately does not cover. **Its "attribute type, size and requiredness are not
  covered" note is the next increment**, if anyone wants one.
