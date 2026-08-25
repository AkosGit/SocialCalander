# M16 — PWA shell (manifest, icons, service worker)

**Date:** 2026-08-20
**Branch:** `build/social-calendar-pwa-shell`
**Base:** `main` @ `cf0a0c1`
**Roadmap:** `docs/superpowers/plans/2026-07-23-social-calendar-v1.md`, `### Milestone 16`, the
"M16.2 onward" bucket. The label **M16.2 stays reserved for app-lock**, as the roadmap and the
2026-08-16 handoff both use it that way; this sub-project takes no number.

## Where this sits

The 2026-08-16 handoff (§4) says "M16.2 onward — the rest of M16 as the roadmap specifies", which is
five independent subsystems: the PWA shell, the offline write queue, app-lock, Web Push + cron, and
the webcal feed. They were decomposed on 2026-08-20 into six sub-projects, each with its own
spec → plan → TDD cycle, in this order:

1. **PWA shell — this spec.**
2. Offline write queue with last-write-wins on `updatedAt`.
3. App-lock (the roadmap's M16.2).
4. **M17.0, pulled forward** — the `scripts/setup-appwrite.ts` provisioning fix.
5. Web Push + the timezone-aware cron.
6. The webcal feed behind an unguessable, revocable token.

**Why M17.0 moves ahead of 5 and 6.** Both need new persisted schema — push subscriptions, and a
per-user revocable token. Every un-run schema addition accumulates in `scripts/setup-appwrite.ts`,
which is a live-deploy write hazard with no test; M11 and M14 each added to it without running it,
which is how the hazard reached its present state. Building push and webcal before M17.0 would make
the exact thing M17.0 exists to fix strictly worse. Sub-projects 1–3 need no new schema and are
unaffected: `SettingsDoc.appLock` already exists (`src/data/schema.ts:59`), and both the read cache
and the write queue are client-side IndexedDB.

## Goal

The app becomes installable, and opens offline. Today M16.1's IndexedDB read cache only helps a
session that is already loaded: a cold start or hard reload while offline gets the browser's error
page and the read cache underneath is never reached. A service worker that serves the app shell is
what makes that cache reachable.

## Non-goals

Web Push, app-lock, the offline **write** queue, background sync, and periodic sync. Each is a
later sub-project. This one ships the shell they all sit on.

## Components

| File | Responsibility |
| --- | --- |
| `app/manifest.ts` | Pure function returning `MetadataRoute.Manifest`. Next serves it at `/manifest.webmanifest`, which is the path `middleware.ts` already excludes. |
| `src/domain/swPolicy.ts` | The entire caching decision. Under the 100% coverage gate. |
| `src/sw/entry.ts` | The worker's event wiring. Holds no decisions; delegates all of them to `swPolicy`. |
| `scripts/generate-sw.ts` | Bundles `src/sw/entry.ts` into `public/sw.js` via esbuild. |
| `public/sw.js` | Generated and committed. No hand-authored logic. |
| `scripts/generate-icons.ts` | Emits `icon.svg` from `src/design/tokens.ts` and rasterizes the PNG set. |
| `public/icons/*` | Generated and committed: `icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`. |
| `src/shell/ServiceWorkerRegistrar.tsx` | Client component; registers `/sw.js`. |
| `app/offline/page.tsx` | Static cold-miss fallback. |
| `middleware.ts` | Matcher gains `sw.js` and `offline`. |
| `next.config.ts` | Response headers for `/sw.js`. |

## Decisions

**D-PWA-1 — `public/sw.js` is generated, never hand-written.** Next 16 has no bundled
service-worker file convention (`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/`
lists none), and the PWA guide directs you to a plain `public/sw.js`. An unbundled file cannot be
imported by vitest, so hand-writing it would put the app's only untested logic in the one place that
decides what lands on disk. Instead the worker is written as TypeScript in
`src/sw/entry.ts`, which imports the policy from `src/domain/swPolicy.ts` under the 100% gate, and
`scripts/generate-sw.ts` bundles that entry into `public/sw.js` with **esbuild** (`format: 'iife'`,
`target: 'es2022'`, no external imports — a worker cannot use bare specifiers).

Bundling rather than string-inlining the policy source: inlining would mean stripping TypeScript
syntax by hand, which is a small compiler nobody asked for. esbuild already resolves in this project
at v0.28.1, transitively through tsx — so, exactly as with `sharp`, it becomes an **explicit
devDependency**, because a generator that depends on an undeclared transitive edge breaks the day
that edge moves.

`src/sw/entry.ts` stays deliberately thin: it wires fetch/install/activate to the policy and holds no
decisions of its own. It is not under the coverage gate and is not unit-tested — see R-PWA-1. Every
decision it makes is `swPolicy`'s, and that is gated at 100%.

A **drift oracle** asserts the committed `public/sw.js` equals what the generator emits from current
source, so a hand-edit or a stale regeneration fails the suite rather than shipping. An esbuild
version bump changes the output and turns that oracle red until the file is regenerated, which is the
intended contract for a generated artifact, not a defect. Rejected alternative: mirroring the policy in a tested module and
hand-writing the worker — that is a hand-maintained duplicate, the exact residual class this repo
already carries twice (R2, R2b).

**D-PWA-2 — three cache classes, and non-GET is never one of them.** The policy also takes the
worker's own `scopeOrigin` and returns `never` for any cross-origin request. The worker intercepts
every fetch in its scope, which includes the map's third-party tile requests
(`maplibre-gl`); nothing from another origin belongs in this app's cache.


- `never` — every non-GET request, anything under `/api/`, and `_rsc` payload requests. Server
  actions are POSTs to route paths, so the non-GET rule is what keeps mutations and their responses
  off disk. `_rsc` is excluded deliberately: when one fails offline Next falls back to a hard
  navigation, which the worker then serves from the navigation cache, so caching them buys nothing
  and risks serving a payload mismatched to a cached shell.
- `cache-first` — `/_next/static/**`, `/icons/**`, `/manifest.webmanifest`, `/favicon.ico`. Every
  member is content-hashed or immutable.
- `network-first` — navigations. Cache on success; serve the cached copy when the network fails;
  fall back to `/offline` when nothing is cached for that URL.

**D-PWA-3 — navigation HTML may be cached ONLY because no routed file renders user data, and that
becomes an enforced invariant.** [M] at `cf0a0c1`: all twelve real `(app)` routes declare
`'use client'`, `app/(app)/page.tsx` is a bare `redirect`, `app/(auth)/login/page.tsx` renders a
static form, and `SeedNotice` — the one thing the server layout mounts — is a client component
reading `useSearchParams`. So every route's server HTML is a data-free shell and caching it stores
nothing about the user.

That is currently an accident of style. This spec makes it a rule with a test: **every `page.tsx`
and `layout.tsx` under `app/` either declares `'use client'` or imports nothing from
`@/app/(app)/actions` or `@/src/data/**`.** Without the rule, a future server-rendered page that
reads user data would write that user's content — possibly sensitive — into Cache Storage in
plaintext, silently defeating M16.1's entire ruling, and no existing test would notice. This is the
sub-project's highest-value oracle.

**D-PWA-4 — logout clears both on-disk surfaces.** M16.1 T6 wired `clearCache()` into the logout
form's `onSubmit` (`src/shell/ScopeBar.tsx:112`); Cache Storage is a second surface and must be
emptied in the same place. Residual R1 — a session ending without an explicit logout — now applies to
both.

**D-PWA-5 — no `skipWaiting()`.** A worker that claims a page still running old JS chunks can serve
assets mismatched to it. The new worker activates on the next cold load. `CACHE_VERSION` is derived
by the generator from a hash of its own **inputs** — the text of `src/domain/swPolicy.ts` plus the
handler template — so it changes exactly when behaviour changes and not on unrelated commits.
Hashing the emitted body instead would be circular, since the body carries the version. `activate`
deletes every cache whose name does not match it.

**D-PWA-6 — icons are generated from the design tokens.** No icon or logo is specified anywhere in
`WORKFLOWS.md` or the repo, and `public/` holds no image assets. `scripts/generate-icons.ts` emits a
deterministic **`public/icons/icon.svg`** from the existing palette and rasterizes it to
`icon-192.png`, `icon-512.png` and `icon-maskable-512.png`. The SVG is the reviewable source; the
PNGs are build output that happens to be committed so the app works without a generation step.

Rasterizing uses **`sharp`, added as an explicit devDependency**. It already resolves today, but only
transitively through Next, and a test that depends on a package nobody declared breaks the day that
transitive edge moves.

The drift oracle pins the **SVG text**, not the PNG bytes. `sharp` is a native binary, so its output
can differ byte-for-byte across platforms and versions; a byte-comparison oracle on it would be
flaky in exactly the way this project refuses to tolerate. The PNGs are instead asserted to exist and
to carry the declared dimensions, read from each file's IHDR header — deterministic, dependency-free,
and enough to catch a missing or mis-sized icon.

**The result is placeholder quality and is recorded for the M17.2 QA pass** — shipping it to
production must be a decision, not an oversight.

**D-PWA-7 — the middleware matcher gains `sw.js` and `offline`.** `middleware.ts:13` already excludes
`manifest.webmanifest` and `icons`, but not `sw.js`: as it stands an unauthenticated request for the
worker script is redirected to `/login`, which breaks registration. `/offline` is excluded so it
stays fetchable for precaching and reachable as a fallback regardless of session state.

**D-PWA-8 — `/offline` is static and claims nothing about security.** M16.0's copy discipline
applies: the cache is plaintext on disk, so the page says what happened and nothing more. Pinned by
a test in the same shape as `OfflineBanner`'s.

**D-PWA-9 — `/sw.js` response headers.** `Content-Type: application/javascript; charset=utf-8`,
`Cache-Control: no-cache, no-store, must-revalidate` so the worker itself is never stale, and
`Content-Security-Policy: default-src 'self'; script-src 'self'`, per the Next PWA guide's §8.

**D-PWA-10 — registration is a client component in the root layout.** It guards on
`'serviceWorker' in navigator`, so jsdom and any browser without support get a no-op rather than a
throw.

## Testing

| Oracle | What it pins |
| --- | --- |
| `app/manifest.test.ts` | name, short_name, display, start_url, theme/background colour, and that every declared icon exists on disk. |
| `src/domain/swPolicy.test.ts` | Table-driven over every URL class, both directions. Mutation-proven. 100% gated. |
| `public/sw.js` drift oracle | The committed worker equals the generator's current output. |
| `public/icons/icon.svg` drift oracle | The committed SVG equals the generator's current output. |
| `public/icons/*.png` | Each declared PNG exists and its IHDR header carries the declared dimensions. |
| Route invariant | D-PWA-3, across every `page.tsx` and `layout.tsx` under `app/`. |
| Middleware matcher | `sw.js`, `offline`, `icons` and `manifest.webmanifest` are excluded. |
| `ServiceWorkerRegistrar` | Registers when `navigator.serviceWorker` exists; no-ops when it does not. |
| `/offline` copy | Claims nothing about encryption, security or privacy. |

## Residuals

**R-PWA-1 — unit tests reach the policy, not the runtime.** No test in this suite executes a real
service worker; jsdom has none, and `src/sw/entry.ts` runs only inside a worker global scope that the
suite cannot construct. Install and
offline behaviour are verified by hand in the User Test below, and by M17's Playwright smoke. What
is proven here is that the decision function is correct and that the shipped file matches it.

**R-PWA-2 — the icons are placeholder quality.** Generated from the palette, not designed. Recorded
for M17.2.

**R-PWA-3 — Cache Storage is a second plaintext on-disk surface.** It holds no user data as long as
D-PWA-3 holds, and logout empties it (D-PWA-4), but R1's shared-device gap applies to it exactly as
it applies to IndexedDB.

**R-PWA-4 — the D-PWA-3 invariant is enforced at the level of file text, not types.** It reads route
files and checks for `'use client'` and for data-layer imports. A sufficiently indirect server-side
read — a server route file importing a helper that itself imports the data layer — would pass. The
check is a guard against the plausible mistake, not a proof.

## User Test

```bash
npm run build && npm run start
```

Open `http://localhost:3000` — localhost is a secure context, so the worker registers without HTTPS.
Install the app from the address-bar icon; it opens standalone with its own icon. Then in DevTools
go offline and **hard reload**: the shell loads, and each view shows either M16.1's cached data or
its cold-miss message, instead of the browser's error page. Log out, and confirm both Cache Storage
and IndexedDB are empty in the Application panel.
