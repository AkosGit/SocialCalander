# Handoff — Social Calendar, after the M16 PWA shell

Written 2026-08-20. Everything marked **[M]** was measured at the commit named. **[J]** is
judgement — argue with it. Re-verify before relying on anything: this project's most expensive
lesson, re-earned in three separate sessions now, is that a confident claim is not a measurement.

---

## 1. State

Nested repo. Git root `/Users/akos/Desktop/Social calander`; the Next.js app is `social-calendar/`.
**Run every `npm`/`npx` command from `social-calendar/`.**

- Branch: **`main`**. HEAD **`6792f15`**. Tree clean. **No git remote** — completion is a local merge.
- M15 (encryption) remains **CANCELLED**. Tag `archive/m15-encryption-abandoned-2026-08-16` → `b8dc759`.
- Merged so far in M16: **M16.0** (honest copy), **M16.0a** (rescued fixtures), **M16.1** (offline
  read cache) at `cf0a0c1`, and the **PWA shell** at `6792f15`.

### M16 IS NOT FINISHED — verify this yourself before believing any summary

A previous session recorded "M16 COMPLETE" after M16.1 and was wrong. **[M]** at `6792f15`, all
still absent: `src/data/queue.ts`, `src/domain/appLock.ts`, `src/domain/push.ts`,
`app/api/calendar/`. Present: `public/sw.js`, `app/manifest.ts`, `public/icons/icon.svg`,
`src/domain/swPolicy.ts`, `src/data/shellCache.ts`, `app/offline/page.tsx`.

Re-run that check rather than trusting this paragraph:

```bash
for f in src/data/queue.ts src/domain/appLock.ts src/domain/push.ts app/api/calendar; do
  printf "%-28s " "$f"; [ -e "$f" ] && echo PRESENT || echo ABSENT
done
```

### Standing consequence, unchanged

Sensitive-section content is stored in Appwrite **plaintext**. The offline read cache holds no
sensitive content — that is M16.1's whole ruling — and the shell cache holds no user data at all, so
long as the D-PWA-3 invariant below holds. Everything else on disk is plaintext, and app-lock will
not change that: app-lock gates the screen, the caches sit underneath it. **Nothing is deployed.**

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

**[M]** at `6792f15`: **151 files / 11367 tests**, exit 0. `tsc` and `eslint` exit 0 with zero output
lines. Coverage exit 0, zero `ERROR` lines, `src/domain/**` 100% s/f/b across **23** files.
`npm run build` exit 0, prerendering `○ /manifest.webmanifest` and `○ /offline` alongside
`ƒ Proxy (Middleware)`. **Treat the counts as floors.**

**Capture suite output to a file, every time.** See §9 open item 1 for why this rule exists.

**Coverage rule — this project has got it wrong repeatedly.** `coverage-final.json` has no lines map.
Read `s`/`f`/`b` programmatically. Lines are proven only by the coverage run exiting 0 with zero
`ERROR` lines. **Never** read the terminal coverage table. **Never** pipe vitest through `head`
(SIGPIPE → phantom failures). Run suites serially. **Do not edit `vitest.config.ts`.**

**Generated files have drift oracles.** If you change `src/sw/entry.ts`, `src/domain/swPolicy.ts`, or
the icon generator, regenerate or the suite goes red — by design:

```bash
npm run generate:sw
```
```bash
npm run generate:icons
```

---

## 3. Framework

`AGENTS.md`: **this is NOT the Next.js you know.** Read `node_modules/next/dist/docs/` before writing
anything framework-shaped. Do not write Next.js from memory. It has been right every time.

---

## 4. Do next

The rest of M16 was decomposed on 2026-08-20 into six sub-projects, each with its own
spec → plan → TDD cycle. **Sub-project 1 is done.**

| # | Sub-project | New persisted schema? |
| --- | --- | --- |
| 1 | **PWA shell — DONE** (`6792f15`) | no |
| 2 | **Offline WRITE queue, last-write-wins on `updatedAt` ← START HERE** | no |
| 3 | App-lock (the roadmap's M16.2) | no — `SettingsDoc.appLock` already exists, `schema.ts:59` |
| 4 | **M17.0, pulled forward** — the `setup:appwrite` provisioning fix | it *is* the schema fix |
| 5 | Web Push + timezone-aware cron | **yes** |
| 6 | The webcal feed, unguessable + revocable token | **yes** |

**Why M17.0 moves ahead of 5 and 6 [J, but grounded]:** both need new persisted schema, and every
un-run schema addition accumulates in `scripts/setup-appwrite.ts` — a live-deploy write hazard with
no test. M11 and M14 each added to it without running it; that is precisely how the hazard reached
its current state. Building push and webcal first would make the thing M17.0 exists to fix strictly
worse. Sub-projects 2 and 3 need no new schema and are unaffected.

**Second reason to keep 5 and 6 late:** neither is verifiable end-to-end without a deployment —
push needs VAPID keys, a push service and a scheduler. They can deliver their pure units
(`cron::dueUsers(now)`, `push.buildPayload(digest)`) and defer live verification to M17.

**Start sub-project 2 with a design pass**, as this project always does: `superpowers:brainstorming`
→ spec in `docs/superpowers/specs/` → `superpowers:writing-plans` → TDD per task → merge. The
roadmap's own words for it are `data/cache::enqueue/replay` — offline writes queue, replay on
reconnect, LWW resolves by `updatedAt`.

**Two design questions worth settling before writing the spec [J]:** (a) which mutations enter the
queue — every server action, or an explicit allowlist; the sanitizer's R2 lesson argues against a
hand-maintained list, but a queue that replays *auth* or *delete* blindly is worse. (b) What the UI
says while writes are pending, given M16.0's copy discipline forbids implying anything is safe or
synced when it is not.

---

## 5. Read this before calling anything a flake

**[M]** A real regression was nearly dismissed as an environmental flake during M16.1 — by the
controller, three times in a row.

"Green in isolation, red under full-suite load" is **the signature of a load-sensitive timing
regression**, not a flake. M16.1 introduced exactly one by putting an IndexedDB round trip inside
every loader: `cacheRead`'s awaited write turned a 1-microtask gap into 2 macrotasks, and
`NewPersonModal` seeded `circleId` once via `useState` while its chip list rendered live — so under
load it mounted with `circles: []`, froze `circleId` at `undefined`, and `handleSubmit` no-opped
behind an **enabled** Create button.

**Rule: that signature is a diagnosis prompt, never a dismissal.** Establish a baseline by running
the suite at the actual pre-change commit in a detached worktree — never by stashing part of the
change. The first agent to investigate "confirmed pre-existing" via a stash that left 13 wrappings
and 6 test edits in the tree. The proper experiment gave 5/5 RED at `066e71d` vs 6/6 GREEN at
`1fe6daf`.

---

## 6. Rulings not to relitigate

- **`cacheRead` keeps the `await` on its write.** That is what makes `await cacheRead(...)` guarantee
  the record landed, which is what makes the stored-payload oracle deterministic. Do not "optimise"
  it to fire-and-forget without re-reading why.
- **`NewPersonModal`'s Create `disabled` is the exact complement of `handleSubmit`'s guard**,
  evaluated from the same render. Enabled-and-inert is unreachable by construction, not by timing.
  Do not refactor that apart.
- **All caching decisions live in `src/domain/swPolicy.ts`.** `src/sw/entry.ts` wires events and holds
  none. `public/sw.js` is generated — never hand-edit it. `SHELL_CACHE_PREFIX` is defined once in
  `swPolicy.ts` and imported by both the worker and `shellCache.ts`, so they cannot drift.
- **D-PWA-3, and this one is load-bearing for privacy:** the worker caches navigation HTML, which is
  only safe because no routed file renders user data. `app/routeInvariant.test.ts` enforces it. **If
  you add a server-rendered page that reads user data, you are writing that user's content — possibly
  sensitive — into Cache Storage in plaintext.** Make the page a client component, or change the
  caching policy deliberately and update the spec.
- **No `skipWaiting()`** in the worker (D-PWA-5): a worker claiming a page still running old chunks
  can serve mismatched assets.

---

## 7. Process rules that earned their place

- **Mutation testing is the only real evidence a test works.** Break the code, run the suite, name
  the test that goes red. In the PWA shell alone it caught three things coverage could not: a guard
  whose branch *was* covered yet whose deletion passed everything; a test whose name described a
  behaviour its oracle could not detect; and a defensive branch made dead by a `try` that already
  wrapped the same reference. **A coverage percentage is not evidence.**
- **When a mutation stays green, adjudicate it in writing.** Either strengthen the test, or delete
  the dead code, or state plainly that the mutation is known-green and why. Two icon/manifest
  mutations are known-green by design (they pin a token's *value*, not the *reference*); that is
  recorded, not hidden.
- **A dead defensive branch is worse than no branch.** Repo precedent: the `seed.ts` band term was
  removed once both its stated justifications were measured false. The same ruling was applied to the
  `typeof caches` guard in `shellCache.ts`.
- **When you sweep, paste raw output and adjudicate every hit.** A count is not an adjudication.
  Check your own command did not truncate the evidence — a `head -2` in a controller grep loop once
  produced a wrong "2 sites" claim when there were 3.
- **A test edited to pass and a test edited to track real behaviour look identical in a stat
  summary.** Classify each one.

---

## 8. Environment traps

**Newly measured in this session:**

- **esbuild cannot run under jsdom.** jsdom's `TextEncoder` returns a `Uint8Array` from a different
  realm, so esbuild's own startup invariant is false and it throws at import. Fix with a per-file
  `// @vitest-environment node` docblock. Do not edit `vitest.config.ts`.
- **Vite statically rewrites `new URL(x, import.meta.url)` as an asset reference.** With a *dynamic*
  argument it cannot resolve one and the expression evaluates to the string `"undefined"` — so paths
  look wrong and files look missing. A static-string probe passes, which makes this easy to
  misdiagnose as a bad relative path. **Use `node:path` in any test that builds a path from data.**
- **`tsx` transforms scripts to CJS**, where top-level `await` is a hard error. Use an async IIFE.
- **`ls` and `cat >` in the same command is not a check** — the `ls` output arrives too late to stop
  the overwrite. This destroyed an existing `middleware.test.ts` whose matcher oracle (compiled
  through Next's *own* `path-to-regexp`) was better than the replacement. Restored from git.
  **Check before you overwrite, in a separate call.**

**Inherited, still true:**

- `grep -r` is a ripgrep shim honouring ignore files → returns nothing over gitignored
  `.superpowers/`. Use `command grep`.
- zsh eats unquoted glob args: `--include=*.tsx` fails with "no matches found". Quote it. Also quote
  `git show "$rev:path"`.
- `JSON.parse(JSON.stringify(-0))` is `0`; `expect(0).toBe(-0)` FAILS under `Object.is`.
- `vi.clearAllMocks()` does not drain a `mockResolvedValueOnce` queue (the repo sets no `clearMocks`).
- `userEvent.upload` filters files against the input's `accept`.
- A second `vi.spyOn` on the same method → infinite recursion; use `Object.defineProperty` to replace
  a global.
- `next start` serves `public/` from the **build snapshot** — a file added after the build 404s.
- Repo has **0** coverage-suppression comments and 4 justified `eslint-disable`. Do not add to either.

---

## 9. Open items

1. **An unidentified single-test failure, evidence lost.** One full-suite run during the PWA shell
   work failed exactly ONE of 11362 tests, and the output was not captured, so the failing test is
   **unknown**. The same tree then passed four consecutive full runs, and every run since has been
   captured and green. This is the same evidence-loss failure the M16.1 ledger already records once.
   **Do not attribute it to the known `settings/page.test.tsx` intermittent — that is a guess, not a
   measurement.** Capture output to a file; if it recurs, the capture names it, and you instrument
   from there rather than re-running past it.
2. **Service worker registration is unverified (R-PWA-1).** **[M]** Against a real
   `npm run build && npm run start`: `/sw.js` returns 200 with exactly the specified headers,
   `/offline` returns 200 **without a session**, the manifest serves correct JSON, and
   `/icons/icon-192.png` is a 5107-byte PNG — which proves the middleware exclusions hold in the
   *actual server*, not merely against `path-to-regexp`. But `navigator.serviceWorker.register`
   failed in the in-app browser pane with "An unknown error occurred when fetching the script". That
   was investigated, not waved away: the script fetches fine from the page context (200, correct
   MIME), `isSecureContext` is true, and a rebuild with **both** suspect headers removed (the CSP and
   the `Cache-Control: no-store`, both taken from the Next PWA guide §8) failed **identically** — so
   the headers are exonerated and the pane is the likely cause. Not proven: no control worker could
   be served, because `next start` serves `public/` from the build snapshot. **Confirm by hand in a
   normal browser (DevTools → Application → Service Workers), or in M17's Playwright smoke.**
3. **`settings/page.test.tsx` intermittent (~20% pre-fix)** was fixed on a mechanism argument, not a
   reproduction — the confirming instrumentation was lost when its agent died to an API error. It is
   now at ~21 consecutive full-suite greens, which is corroboration, not proof. If it returns:
   instrument it, do not retime it.
4. **`src/shell/LogModal.tsx:47`** carries the same seed-once defect class that was fixed in
   `NewPersonModal` (`people[0]?.$id`). Verified less harmful — Save is disabled, not
   enabled-and-inert. Out of scope, unfixed.
5. **`src/state/**` is absent from `vitest.config.ts`'s `coverage.include`** — all three stores get
   zero coverage collection. Pre-existing. Owner decision; M16.1 and the PWA shell were both barred
   from touching that file.
6. **M17.1's map-pin leak is still open** — `placePins` plus `map.ts:101`'s strict-null guard that
   `undefined` walks past. The `Clinic` fixture rescued in M16.0a makes it demonstrable; the demo
   deliberately still shows a map pin for a sensitive location until M17.1.
7. **Two standing pre-deploy warnings, both still open.** `GEMINI_API_KEY` in `social-calendar/.env`
   is not rotated — a real key was pasted into a transcript; `.env` is gitignored so nothing reached
   git, but it is compromised at the provider until rotated. **This is the owner's action, not an
   agent's.** And `npm run setup:appwrite` is a live-deploy write hazard with no test: M14 made
   `saveLog` a second `people.snoozedUntil` writer, so on an un-re-provisioned instance, logging an
   interaction fails. **Sub-project 4 fixes this and blocks 5 and 6.**

### Residuals, recorded and unfixed

From M16.1: **R1** a session ending without an explicit logout leaves the caches for the next user of
that browser profile — now applying to **both** IndexedDB and Cache Storage. **R2** the sanitizer's
"exactly two types carry `sensitive`" knowledge is hand-maintained. **R2b** `sanitizeForCache`'s
top-level-only walk is unpinned — all 13 loaders were measured flat, but nothing holds them that way.
**R4** the offline banner reports the load batch, not the view, so a mixed batch over-reports
(the safe direction, accepted).

From the PWA shell: **R-PWA-1** the worker runtime is not unit-tested, only its policy is.
**R-PWA-2** the icons are generated from the palette and are placeholder quality — flagged for the
M17.2 QA pass; shipping them must be a decision, not an oversight. **R-PWA-3** Cache Storage is a
second plaintext on-disk surface. **R-PWA-4** the D-PWA-3 invariant is enforced on file *text*, not
types, so a sufficiently indirect server-side read would pass it — a guard against the plausible
mistake, not a proof.

Also unfixed: no cache eviction (`profile:{id}` records accumulate, cleared only at logout), and
`offlineStore` registers its stale listener as a module-init side effect.

---

## 10. Artefacts

- **Roadmap (authoritative):** `docs/superpowers/plans/2026-07-23-social-calendar-v1.md`
- **PWA shell:** spec `docs/superpowers/specs/2026-08-20-m16-pwa-shell-design.md` (D-PWA-1 … D-PWA-10,
  R-PWA-1 … R-PWA-4); plan `docs/superpowers/plans/2026-08-20-m16-pwa-shell.md` — **read its
  "Execution corrections" tail**, which records everything running the plan corrected in it.
- **M16.1:** spec `docs/superpowers/specs/2026-08-19-m16.1-offline-cache-design.md`; plan
  `docs/superpowers/plans/2026-08-19-m16.1-offline-cache.md`.
- **Prior handoffs:** `docs/superpowers/plans/2026-08-16-m16-m17-handoff.md` (its §4 ordering is
  superseded by §4 above), and `.../2026-08-19-m16-m17-handoff.md`.
- **Ledgers (gitignored, local only, invisible to `grep -r`):** `.superpowers/sdd/m16-progress.md`
  and `.superpowers/sdd/pwa-shell-progress.md`. Task briefs and reports sit alongside them.
