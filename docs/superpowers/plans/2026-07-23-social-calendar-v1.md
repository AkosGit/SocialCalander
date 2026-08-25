# Social Calendar v1 — Implementation Plan (Master Roadmap)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **This is the MASTER ROADMAP.** Each milestone `Mn` has a companion detailed plan file
> `2026-07-23-milestone-<n>-<slug>.md` that expands its tasks into bite-sized TDD steps with
> complete code. **Milestone 0 is fully expanded now** (`2026-07-23-milestone-0-foundation.md`).
> Milestones 1–17 are expanded just-in-time, one at a time, at execution — because each later
> milestone's exact code depends on interfaces settled by earlier ones (see *Milestone Rules #4*).

**Goal:** Build Social Calendar — a private, single-user personal relationship manager (people database + calendar + task board + map + capture inbox + recall surfaces) — as a Next.js PWA on Appwrite, recreating the neumorphic prototype pixel-perfectly and implementing the WORKFLOWS.md build contract.

**Architecture:** One Next.js (App Router) codebase renders the eleven views as route segments and hosts server-only API routes that broker Gemini and server-side Appwrite work. Appwrite is the server-authoritative source of truth (auth + per-user document-scoped collections); an IndexedDB offline cache with a replay queue sits in front of it (added in M16). All data access goes through a typed repository layer so views never touch the Appwrite SDK directly and every logical path is unit-testable in isolation. Derived data (the merged calendar event stream, cadence/overdue, digest, insights) is computed by pure functions that are the primary unit-test surface. Sensitive-section *content* is gated by a stable gateway interface introduced from M2 — **a UI-layer visibility convention, not cryptography: M15 (client-side encryption) was CANCELLED 2026-08-16, so content is stored and served in plaintext.**

**Tech Stack:** Next.js 15 (App Router, React 19) · TypeScript (strict) · Appwrite (DB + Auth, `node-appwrite` server SDK + `appwrite` web SDK) · Gemini API (`@google/genai`, server-route only) · Vitest + @testing-library/react + jsdom (unit/component) · Playwright (optional e2e for User-Test automation) · MapLibre GL JS (map) · `idb` (IndexedDB cache) · Web Push + service worker (PWA) · Deployed on Vercel.

---

## Global Constraints

Every task's requirements implicitly include this section. Values are copied from WORKFLOWS.md; **§21 "Resolved Build Decisions" win on any conflict** with §1–20 behavior.

- **Source of truth:** WORKFLOWS.md (`/WORKFLOWS.md`) is the build contract. The prototype `neumorphism-design-spec-pages/project/Social Calendar.dc.html` is the pixel-perfect visual reference. The PRD (`.../uploads/social-calendar-spec.md`) is intent.
- **Platform (D2):** responsive web + installable PWA. App-lock = WebAuthn platform authenticator / device passcode; digest = Web Push; offline = IndexedDB. iOS delivers Web Push only when installed to home screen.
- **Data source of truth (D3):** server-authoritative Appwrite; IndexedDB is a read cache + offline write queue that replays on reconnect (last-write-wins on `updatedAt`). Never make the device authoritative.
- **Per-user isolation (§20.2):** every document is owned by its user via Appwrite document-level permissions. A user only ever reads/writes their own data.
- **Encryption (D4/D5): ~~tiered, content-only E2E~~ — CANCELLED 2026-08-16, not delivered by any milestone.** Sensitive-section *content* is stored server-side in **plaintext**, readable by the vendor and by anyone with database access. "Sensitive" means the UI hides it behind an extra tap and keeps it out of search, briefings and digests (the M2 gateway) — a convention, not a guarantee. There is no recovery key. Sensitive content is still never sent to Gemini, enforced by that same gateway. See M15 for what was given up and how to revive it.
- **Cadence (D6):** contact goal is a structured interval `{ every: N, unit: 'days'|'weeks'|'months' }`, never free text. `overdue = now − lastContact > interval`; `actualCadence = mean gap between logged interactions`. A one-shot "follow up in 2 weeks" is a dated **task**, not a cadence. New-person default = `{ every: 2, unit: 'weeks' }`.
- **Calendar (D8):** the merged event stream and `.ics`/`webcal` feed are derived (never stored twice). Date + Recurring inputs were never going to be encrypted even inside a sensitive section, so the D4/D5 cancellation does not touch this decision. `.ics` is a subscribable `webcal` feed behind an unguessable, revocable token (not `/calendar/{userId}.ics`).
- **Digest (D7):** server cron + Web Push in the user's own timezone, from non-sensitive data only; the in-app Digest view is the fallback. Requires a `userTimezone` field on the `settings` doc.
- **AI filing (D9/D15):** Gemini may only fill existing, non-sensitive fields on a recognized existing person — never create sections/people, never target sensitive sections. Unknown name → note stays unmatched. Duplicate first-name → disambiguation picker, never guess. Raw note is sent to Gemini only while "AI processing" is on (off by default); the key is server-only.
- **Person removal (D10):** archive-first is the default/promoted path (hides everywhere active, keeps history + edges). Hard delete is a separate, confirmed, irreversible cascade (sections, interactions, tasks, one-off events, gifts, matched capture notes) that tombstones any `introduced-by` edge → "introduced by a removed contact".
- **Threads (D12):** no `threads` collection. An open thread is a `task` with a `looseEnd` flag (no due date, no board list). Profile "Open threads" and digest "Still open" are filtered task queries — per-person for free.
- **Import (D11):** matched non-destructive merge (match by name + birthday, plus vCard email/phone). Create/merge/skip preview; fill only empty fields; never overwrite silently. vCard email/phone/org → an auto-generated "Contact" section (no schema widening).
- **Section-JSON import (D14):** accept all 11 input types. Unknown type → coerce to Text with a warning; malformed definition → skip with a per-item warning while valid ones import (partial success).
- **Voice (D13):** v1 keeps the recorder UI + placeholder transcript. No STT (no Gemini audio, no on-device, no cloud). Audio blob is NOT persisted.
- **Nameday (D16):** manual user-entered recurring date fed by the normal date pipeline. Locale name→date engine deferred to P1.
- **Insights/reset (carried recs):** compute all stats from interaction logs — no hard-coded numbers. Reset clears the real store (Appwrite + IndexedDB), not a stale key.
- **Env/secrets:** Appwrite endpoint/project ID, Appwrite API key, and Gemini API key live only in `.env.local` / Vercel project settings — never committed. `.env*` is git-ignored.
- **Sensitive-content routing rule (cross-cutting):** any surface that reads section content — search (M13), digest (M11), briefings, AI (M10) — MUST exclude sensitive sections while "Hide sensitive sections" is on. This is enforced centrally by the sensitivity gateway, not re-implemented per view.

---

## Design System Reference (pixel-perfect tokens)

Full exact values live in Appendix A. Distilled:

- **Surfaces:** app bg + raised/convex surface `#262932`; inset/recessed surface `#23262c`; active segmented pill `#2b2f3a`; scrollbar thumb `#31353f`; modal scrim `rgba(14,16,20,.66)`.
- **Neumorphic shadows** (light source top-left): **raised** = `-Npx -Npx Mpx rgba(255,255,255,.04–.05), Npx Npx Mpx rgba(0,0,0,.42–.65)` (N grows 3→12 with element size); **inset** = same with `inset` and `rgba(0,0,0,.4–.5)`. Exact recipes per size in Appendix A. Nav-active + segmented-active use the **inset** ("pressed") recipe.
- **Text tiers:** `#EEF0FF` (on-gradient) · `#E8EAF2` (h1/numbers) · `#DCE0EE` (Sora titles) · `#C9CEDE` (body/input) · `#B7BDD1` (secondary) · `#A6ACC0` (root) · `#99A0B5` · `#7C8399` (labels/meta/inactive) · `#6A7288` (placeholders).
- **Accents:** indigo/periwinkle `#8F9CFF`/`#9FA9FF`/`#AEB9FF`, gradient `linear-gradient(145deg,#5a68d8,#7C8CF8)` = primary/added-here; teal `#5FC6C0` = task/cadence/success; amber `#E8A76B` = overdue/sensitive/warning; coral `#E8837F` = destructive/recording; pink `#E284B3`/`#E9A6C6` = profile dates/gift occasions.
- **Avatar:** `linear-gradient(145deg,hsl(H,30%,40%),hsl(H,34%,26%))`, text `#E3E7F7`; new-person hue = `(name.charCodeAt(0)*57 + name.length*31) % 360`. Seed hues: Mira 335, Dario 205, Lena 248, Tomas 178, Priya 28, Felix 130, Nadia 282, Sam 58.
- **Type:** Sora (600/700) for headings/numbers; Outfit (300–600) for body/UI; ui-monospace for export textareas. h1 26/600; panel titles 14–14.5/600; stat numbers 26/700. Uppercase micro-labels `#7C8399` letter-spacing .08–.11em.
- **Radii:** 8–11 chips/dots · 11–16 buttons/inputs · 18–24 cards · 24–26 big containers · 50% avatars/dots. **Screen padding** `34px 40px 48px`; scope bar `13px 40px`.
- **Enter animation:** every view root `animation: rise .35s ease` where `@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}`.
- **Color language (invariant):** indigo=interactive/added-here · pink=profile dates/gift occasions · teal=tasks/cadence/success · amber=overdue/sensitive · coral=destructive/recording.

---

## Module / File Structure

```
social-calendar/                      (Next.js app at repo root of the worktree)
├─ app/
│  ├─ (auth)/login/page.tsx           login + signup + recovery-key onboarding
│  ├─ (app)/layout.tsx                gated shell: nav rail + scope bar + <main>
│  ├─ (app)/calendar/page.tsx         Events view (default route)   [M5]
│  ├─ (app)/profile/[id]/page.tsx     Profile                       [M2]
│  ├─ (app)/sections/page.tsx         Section builder + library     [M3]
│  ├─ (app)/tasks/page.tsx            Kanban                        [M6]
│  ├─ (app)/map/page.tsx              Map                           [M8]
│  ├─ (app)/capture/page.tsx          Capture inbox                 [M9]
│  ├─ (app)/timeline/page.tsx         Global timeline               [M4]
│  ├─ (app)/digest/page.tsx           Weekly digest                 [M11]
│  ├─ (app)/insights/page.tsx         Relationship health           [M12]
│  ├─ (app)/search/page.tsx           Search                        [M13]
│  ├─ (app)/settings/page.tsx         Privacy & data                [M14]
│  ├─ api/ai/propose/route.ts         server-only Gemini proposal   [M10]
│  ├─ api/calendar/[token]/route.ts   webcal feed                   [M16]
│  └─ middleware.ts                   session gate → /login         [M0]
├─ src/
│  ├─ design/tokens.ts                all tokens as typed constants [M0]
│  ├─ ui/                             Neu* primitives + tests       [M0]
│  │  ├─ NeuCard.tsx  NeuButton.tsx  Chip.tsx  Toggle.tsx
│  │  ├─ SegmentedControl.tsx  Modal.tsx  Avatar.tsx
│  │  ├─ StatTile.tsx  ProgressBar.tsx  EmptyState.tsx
│  ├─ shell/                          NavRail, ScopeBar, PersonPicker [M0/M1]
│  ├─ domain/                         PURE logic (primary test surface)
│  │  ├─ people.ts       initials, hue, ageFromBirthday          [M1/M2]
│  │  ├─ circles.ts      rename cascade, delete-move-up, validate[M1]
│  │  ├─ scope.ts        scopeIds, scopeHint, grouping/counts    [M1]
│  │  ├─ cadence.ts      interval math, overdue, actual, status  [M4]
│  │  ├─ events.ts       collect() merge, recurring roll, ics    [M5]
│  │  ├─ sections.ts     open-default, inputs, sensitivity gate  [M2]
│  │  ├─ sectionTemplates.ts  validate, preview, json io (D14)   [M3]
│  │  ├─ tasks.ts        board ops, dated→event, thread query    [M6]
│  │  ├─ map.ts          person/place pins, missing, fitBounds   [M8]
│  │  ├─ geocode.ts      Nominatim url + result parse (D-M8-5)   [M8]
│  │  ├─ capture.ts      name match + disambiguation (D15)       [M9]
│  │  ├─ digest.ts       week/overdue/threads cards, snooze      [M11]
│  │  ├─ insights.ts     stats from logs, balance, intro graph   [M12]
│  │  ├─ search.ts       matching + filters + sensitive excl.    [M13]
│  │  ├─ portability.ts  md export, merge import, vCard→Contact  [M14]
│  │  └─ localtime.ts    localHour, goodTimeToCall (9–21)        [M2]
│  ├─ data/                           repository layer (Appwrite)
│  │  ├─ appwrite.ts     client/server SDK factories             [M0]
│  │  ├─ schema.ts       collection ids + typed doc shapes       [M0]
│  │  ├─ repositories/   peopleRepo, circlesRepo, … (per entity) [M1+]
│  │  ├─ seed.ts         default circles + 6 templates + demo    [M0/M1]
│  │  ├─ sensitivity.ts  SensitiveContentGateway iface           [M2→M15]
│  │  └─ cache/          IndexedDB cache + write queue           [M16]
│  ├─ state/             scope store, settings store (Zustand)   [M1]
│  └─ test/              renderWithProviders, factories, mocks   [M1]
├─ public/               manifest.webmanifest, icons, sw.js      [M16]
├─ scripts/setup-appwrite.ts   idempotent collection bootstrap    [M0]
├─ vitest.config.ts · vitest.setup.ts                            [M0]
├─ playwright.config.ts                                          [M17, if ever]
├─ next.config.ts · tsconfig.json · package.json · .env.example  [M0]
```

> **Map corrections (2026-07-23, M0 final review).** The map claimed `src/state/` (Zustand),
> `public/manifest.webmanifest` + `sw.js`, `playwright.config.ts` and `src/test/` helpers as
> `[M0]`/`[M0/M1]`; none exist. The detailed M0 plan never asked for them — the
> implementation is right and the map was stale, so the milestone tags are corrected above
> rather than the code. `src/test/` currently holds only the toolchain smoke test. Note
> `zustand` and the `appwrite` browser SDK are installed but unused: M1 either uses them
> (scope store, `src/data/browserClient.ts`) or drops both dependencies.
>
> **Files M0 added that this map did not list:** `app/error.tsx` (the server-action error
> boundary), `src/shell/GlobalShortcuts.tsx`, `src/shell/ViewShell.tsx`,
> `src/shell/SeedNotice.tsx`, `src/domain/authGate.ts`.

---

## Milestone Rules (apply to EVERY milestone)

1. **Runnable.** The milestone ends with the app starting cleanly (`npm run dev`) and every previously-built flow still working.
2. **User Test, not a test-suite gate.** Every milestone ends with a **User Test**: the exact command to start the app, exactly what to click, and exactly what to see. **No milestone may end in a state only verifiable by the automated tests.**
3. **All logical paths unit-tested.** Every branch of every pure function and every state transition listed in a task has a named unit test — including the edge/negative branch (empty input, boundary, disabled-until-valid, "not found", sensitive-hidden vs revealed). A task is not done until its listed tests are green.
4. **Revise on contradiction.** If implementing a milestone forces a decision that contradicts a later milestone as written here, STOP and amend this roadmap (and the affected milestone's detailed file) before continuing. The *Sequencing & Non-Contradiction Notes* below pre-empt the known ones.
5. **Frequent commits.** One commit per task (TDD: test → red → impl → green → commit). Commit messages `feat(mN): …` / `test(mN): …` for the task itself, and — *amended 2026-07-23, since M0 needed all three* — `fix(mN): …` for review fixes, `docs(plan): …` for plan amendments, `chore(mN): …` for tooling/config.
6. **Pixel-perfect.** Match the prototype's visual output (Appendix A tokens); do not copy the prototype's `.dc` template internals.
7. **One composition test per milestone** *(added 2026-07-23 after the M0 final review)*. Rule #3 covers units; it does not cover the wire between them. All twelve M0 tasks passed their own review and two cross-task defects still shipped, both of the form "component A is correct, component B is correct, the wire between them isn't". Each milestone adds at least one test that renders the composed surface and exercises a real interaction across task boundaries.
8. **Server actions never throw at the user** *(added 2026-07-23, from M0's I1)*. Every server action returns its failure as state (`{ error }`), the form drives it with `useActionState` and renders the error with `role="alert"`, and `redirect()` — which works by throwing `NEXT_REDIRECT` — is called outside every `try`/`catch`. `app/error.tsx` is the last-resort boundary, not the error path. Full pattern in M0 Task 0.10.
9. **The `(app)` layout may not derive state from the request** *(added 2026-07-23, from M0's C2)*. App Router layouts do not re-render on client-side navigation, so request-derived layout state goes stale while the view changes underneath it. URL-dependent state belongs in a client component (`usePathname`/`useSearchParams`) or in the page. **This binds M1's scope bar**, which lives in that layout.

---

## Sequencing & Non-Contradiction Notes (pre-empting Rule #4)

- **Appwrite + auth are in M0, not retrofitted.** Because auth gates every view (§20.3) and Appwrite is authoritative (D3), building any local-only store first and swapping later would violate Rule #4. The repository layer is Appwrite-backed from M1.
- **Structured cadence from M4.** Cadence is `{every,unit}` the first time it is stored (D6); no free-text-cadence stage exists to contradict.
- **The event stream is additive.** `collect()` merges 3 sources; M5 ships sources 1–2 (user events + profile dates), M6 adds source 3 (dated tasks). `collect()` is written in M5 to accept an injected task list (empty until M6) — extension, not rewrite.
- **Sensitivity behind a gateway from M2.** M2 introduces `SensitiveContentGateway` with `isHidden(section)`, `reveal(section)`, `readableContentFor(surface)`. In M2 `reveal` flips UI state and content is plaintext; in M15 the same interface performs decryption and stores ciphertext. Views call the interface, so M15 swaps the implementation without touching M2–M14 view code.
- **Threads are tasks from M6.** No `threads` entity ever exists (D12); the profile threads card and digest "Still open" are task queries from first build.
- **Digest view (M11) precedes push (M16).** The in-app digest is the always-available fallback (D7); Web Push + cron are layered in M16 without changing digest computation (pure functions in `digest.ts`).
- **Settings doc exists from M0.** Created at signup with defaults incl. `userTimezone` (D7) and privacy flags, so M11/M14/M15 read a field that already exists.

---

## Testing Strategy

- **Unit (Vitest, `src/domain/**` + `src/data/**`):** pure functions and repository logic with mocked Appwrite. This is where *all logical paths* are covered (Rule #3). Fast, no DOM.
- **Component (Vitest + @testing-library/react, `src/ui/**` + view components):** rendering, interaction, state transitions, disabled-until-valid, sensitive reveal.
- **User Test (manual, per milestone):** the acceptance gate. Optional Playwright script may automate it, but the manual steps are the contract.
- **Composition (Vitest, one per milestone — Rule #7):** render the composed surface (layout + shell + a real interaction) and assert across task boundaries. `app/(app)/layout.test.tsx` is M0's.
- **Coverage gate:** `vitest run --coverage`; domain modules must hit 100% branch coverage (they are pure and small). Configured in M0. `src/data/**`, `src/design/**`, `src/ui/**` and `src/shell/**` are measured but not threshold-gated.

---

## Appwrite Setup (one-time prerequisite for M0's User Test)

Do this once before M0's User Test; `scripts/setup-appwrite.ts` (built in M0) automates collection creation.

- [ ] Create a project on **Appwrite Cloud** (`cloud.appwrite.io`) — free tier — or a local self-hosted instance (`docker run` per Appwrite docs). Record the **endpoint** and **project ID**.
- [ ] In *Settings → API keys*, create a server **API key** with `databases.*` and `documents.*` scopes. Record it.
- [ ] Add a **Web platform** with hostname `localhost` (and later your Vercel domain) so the browser SDK is allowed.
- [ ] Copy `.env.example` → `.env.local`; fill `NEXT_PUBLIC_APPWRITE_ENDPOINT`, `NEXT_PUBLIC_APPWRITE_PROJECT`, `APPWRITE_API_KEY`, `APPWRITE_DATABASE_ID=social_calendar`.
- [ ] Run `npx tsx scripts/setup-appwrite.ts` to create the database + collections + attributes + indexes idempotently.

> If you do not want an Appwrite account yet, M0 can still be built and its **component/unit** tests run; the *signup* User Test needs the instance. Everything from M1 on needs it.

---

## Milestone Roadmap

Each entry: **Goal · Deliverables · Tasks (files · interfaces · unit tests) · User Test.** Milestone 0 is fully expanded in its companion file; the rest are expanded to TDD steps at execution.

### Milestone 0 — Foundation, design system, auth & app shell  →  `2026-07-23-milestone-0-foundation.md`

**Goal:** A runnable, auth-gated Next.js PWA skeleton with the neumorphic design system, all eleven routes stubbed, and Appwrite email/password signup that seeds a new user's defaults.

**Deliverables:** project scaffold + tooling; `src/design/tokens.ts`; `Neu*` primitives; Appwrite SDK factories + `schema.ts` + `scripts/setup-appwrite.ts`; email/password auth + `middleware.ts` route gate + recovery-key onboarding stub; signup seeding (4 circles + 6 templates + settings doc); app shell (nav rail with 11 items + conditional Profile, sticky scope bar placeholder, `<main>` with rise animation + pressed-active nav) routing to eleven stub views; keyboard-shortcut scaffold; default view = calendar.

**Representative tasks & unit tests (full code in companion file):**
- `tokens.ts` + `NeuCard/NeuButton/Chip/Toggle/SegmentedControl/Modal/Avatar/StatTile/ProgressBar/EmptyState` — component tests: raised vs inset shadow class applied; `Toggle` on/off knob position + `aria-checked`; `SegmentedControl` active index; `Avatar` renders initials + hue gradient; `Modal` backdrop-click closes, content-click doesn't.
- `domain/people.ts::initials` — tests: `"Lena Marchetti"→"LM"`, `"Sam Whitaker"→"SW"`, single name `"Cher"→"C"`, empty → `""`.
- `domain/people.ts::avatarHue` — tests: deterministic for a name; within 0–359.
- `data/appwrite.ts` factories — tests: server factory throws without `APPWRITE_API_KEY`; web factory uses public env.
- `domain/auth.ts::seedNewUser` (pure plan → calls) — tests: produces exactly 4 circles `[Family, Close Friends, Work, New People]` and 6 templates `[Likes, Dislikes, Triggers(sens), Personal Info, Health(sens), Hobbies]` and one settings doc with defaults `{appLock:true, e2eSync:true, hideSensitive:true, ai:false, userTimezone:<resolved>}`.
- `middleware` gate — tests: no session → redirect `/login`; session → pass; `/login` when logged in → redirect `/calendar`.
- `shell/NavRail` — tests: active route gets pressed (inset) style; Profile item hidden when no person scope, shown with mini avatar when person-scoped; each item routes to the right path (preserve the prototype's mapping: **Events→/calendar, Capture→/capture**).
- Keyboard shortcuts — tests: `l`→open-log intent, `c`→/capture, `e`→/calendar, `t`→/tasks, `m`→/map, `d`→/digest, `i`→/insights, `/`→/search; ignored while typing in input/textarea/select or with a modifier.

**User Test:**
```bash
cd social-calendar && npm run dev
```
Open `http://localhost:3000` → you're redirected to **/login**. Sign up with an email + password. You land in the shell with the **Events (calendar)** view stub showing, the left nav rail rendered in the dark neumorphic style, and the "Sign up — save your recovery key" step shown once. Click each nav item (Sections, Events, Tasks, Map, Capture, Timeline, Digest, Insights, Search, Settings) → the main area swaps to that view's stub heading with the **rise** fade-in and the clicked rail item shows the pressed/inset look. Reload → still logged in, same view. Click **Log out** → back to /login. (Profile item is absent until a person is scoped in M1.)

---

### Milestone 1 — People, circles & the global scope bar

**Goal:** Create/see people and circles backed by Appwrite, with a working scope bar (Everyone / circle / person) that every later view will honor.

**Deliverables:** `people` + `circles` collections & repos; `New person` modal; `Manage circles` modal; scope bar (selector button, grouped person picker with counts + overdue dot, people search, scope hint); scope store; conditional Profile nav item; "Load demo data" action seeding the 8-person §19 dataset for the current user.

**Tasks (files · interfaces · unit tests):**
- **T1 people/circles schema + repos.** Files: `data/schema.ts` (+ people/circles attrs), `data/repositories/peopleRepo.ts`, `circlesRepo.ts`. Interfaces produced: `PersonDoc {id,name,circleId,city,country,hue,cadence:{every,unit},lastContactAt,addr,lat,lng,bday,tz,viaId?,met?,archived:boolean,updatedAt}`; `CircleDoc {id,name,order,updatedAt}` — **M0 left `updatedAt` optional and unprovisioned (final review, I7); M1 provisions the attribute and writes it before making it required.** `peopleRepo.list()/create()/update()/get()`, `circlesRepo.list()/create()/rename()/remove()`. Unit tests (mock Appwrite): create sets owner permissions; list returns only current user's docs; `update` bumps `updatedAt`.
- **T2 circle domain logic.** Files: `domain/circles.ts`. Produces `renameCircle`, `deleteCircle(circles, people, id)`, `validateNewCircleName(name, existing)`, `autoNameBlank(circles)`. Unit tests — **every path:** rename cascades to members + active scope + new-person default; delete moves members to the circle *above* and resets scope to Everyone if the deleted one was active; delete disabled when only one circle remains; new name rejected when empty or duplicate (case-insensitive); blank name on Done → `"Circle N"`.
- **T3 scope logic.** Files: `domain/scope.ts`, `state/scopeStore.ts`. Produces `scopeIds(scope, people)`, `scopeHint(scope, people)`, `groupByCircle(people, circles, query)`, `scopeButtonModel(scope, people)`. Unit tests: person scope → `[id]`; Everyone → all non-archived; circle scope → members; group query widens to everyone; grouping drops empty circles while searching; counts correct; hint strings match spec ("Events, map & capture scoped to Lena", "Showing everyone · N people", "Scoped to Work · N people" — count singularizes to "· 1 person" for a one-member scope, amendment 2026-07-24 to match the Manage-circles count label); archived people excluded.
- **T4 New person modal.** Files: `shell/NewPersonModal.tsx`, extend `peopleRepo`. Produces `createPerson({name, circleId})` → defaults `cadence:{every:2,unit:'weeks'}`, `lastContactAt:now`, Basic Info section with Name filled, others em-dash. Unit/component tests: Create disabled until name non-empty; Enter submits; default circle = Close Friends; on create → routes to `/profile/[id]` with edit mode on (edit mode itself lands in M2).
- **T5 Manage circles modal.** Files: `shell/ManageCirclesModal.tsx`. Component tests wiring T2: inline rename updates count label; delete hidden at one circle; add disabled while empty/duplicate; Done auto-names blanks.
- **T6 Scope bar + person picker.** Files: `shell/ScopeBar.tsx`, `shell/PersonPicker.tsx`. Component tests: picker opens on focus/click; typing filters by name **or** city live; picking a person sets person scope + routes to profile + closes; picking a group while on Profile routes to Map; overdue person shows amber glow-dot; empty → "No people match that search."
- **T7 Demo seed.** Files: `data/seed.ts` (demo dataset), Settings action. Unit tests: seeds exactly 9 people across the 4 circles with the Appendix-B hues/fields — Family 2 / Close Friends 3 / **Work 3** / New People 1, the ninth being Priya Raman, added by M9's D-M9-6 so the D15 no-guess picker is reachable by a human; idempotent (re-seed doesn't duplicate).

**User Test:**
```bash
cd social-calendar && npm run dev
```
Log in. In the scope bar click **+ New person**, add "Test Person" in the *Work* circle → you jump to their profile and the **Profile** nav item now shows their mini-avatar. Open the scope selector: click **Load demo data** (Settings, temporary button) → 9 people appear grouped under Family / Close Friends / Work / New People with per-group counts (M9's D-M9-6 added the ninth, Priya Raman, to Work); Dario, Lena and Tomas show an **amber overdue dot**. Type "Milan" in *Search people…* → the list narrows to Lena. Click **✎ Manage circles**, rename "Work" → "Colleagues" (Lena's/Felix's chips update), add "Neighbours", delete it. Pick "Everyone" → scope hint reads "Showing everyone · 10 people" (the 9 demo people plus the "Test Person" this walkthrough created first). Reload → everything persists (it's in Appwrite).

---

### Milestone 2 — Profile view: sections, layouts, all 11 input renderers & minimal inline edit

**Goal:** The full read view of a person — header, three layout variants, collapsible sections, every input-type renderer, and the sensitive tap-to-reveal (behind the M2 gateway — a visibility convention; M15 would have made it real encryption and was CANCELLED) — plus a **minimal inline edit mode** (edit existing section values + input labels, remove a section) so a real (non-demo) person can gain content before M3's library lands.

> **Rule #4 amendment (2026-07-24, human-approved).** M2 as first written was read-only, but M1 T4's note ("edit mode itself lands in M2") assumed an edit path. Rather than leave the contradiction, the human chose **read + minimal edit mode**: M2 keeps its entire read-view spec below AND adds inline value/label editing, section removal, and section-value persistence. Section *creation from a library* stays in **M3** (add-to-profile); M2's "+ Add section" routes to `/sections` (a stub until M3). No `createSection` action in M2 (YAGNI until M3) — the demo seed writes sections via the repo directly.

**Deliverables:** `sections` collection + repo; Basic Info derivation; header card (chips, cadence, last-contact, **live local-time chip**); Stacked/Card-grid/Tabbed layouts; collapsible sections with per-person open/closed persistence; renderers for text/tags/bullets/fields/number/date/rdate/choice/toggle/rating/link/location; sensitive badge + reveal; `SensitiveContentGateway` (UI impl); **edit toggle + banner; inline per-type value editors + input-label rename; remove-section (confirm); `updateSection`/`deleteSection` server actions; demo section seed (Lena's rich sections + Nadia's nameday).**

**Tasks (unit tests named per path):**
- `domain/people.ts::ageFromBirthday` — birthday set → integer age; "this week" birthday flag; no birthday → em-dash.
- `domain/localtime.ts::localHour/goodTimeToCall` — tz null → no chip; hour 9 and 20 → "good time to call" (teal); hour 8 and 21 → "probably asleep" (gray); boundary exactness.
- `domain/sections.ts::defaultOpen(section, index)` — first section OR composite OR title∈{Likes,Hobbies,Personal Info} → open; else collapsed.
- `data/sensitivity.ts::SensitiveContentGateway` — `isHidden` true when `section.sensitive && settings.hideSensitive && !revealed`; `reveal` flips; `readableContentFor('profile')` returns content when revealed.
- Renderer tests (component): each of the 11 types renders its distinctive markup/color (date chip pink with "· yearly" when recurring; choice highlights selected; rating shows N/5 dots; toggle Yes/No; link opens new tab; location pin).
- Layout tests: segmented control switches Stacked/Card-grid/Tabbed; Tabbed shows About/Timeline/Threads&gifts; open/closed state persists per person across reload.
- Edit-mode tests: edit toggle reveals the banner + inline editors; each input type's editor edits its value; input-label rename; remove-section behind a confirm; "Done editing" persists dirty section values via `updateSection` and reloads intact; sensitive section content is not exposed to an editor while hidden.

**User Test:** `npm run dev`; open **Lena** (richest demo profile). See header with circle · "Milan · Italy" · teal cadence chip · gray/amber last-contact · a live **local-time chip**. Toggle **Stacked → Card grid → Tabbed**. Expand/collapse sections (state sticks on reload). In **Triggers** (sensitive) tap **🔒 Hidden — tap to reveal** → content shows. Open the **Details** section → verify coffee-order *choice* highlights one option, closeness *rating* shows 5 dots + "5 / 5", Instagram *link* chip, favourite-café *location* chip, and a *date* chip in **Key dates** shows "· yearly" for the birthday. Then click **Edit profile** → the edit banner appears; change the coffee-order choice and edit a Likes tag; click **Done editing**; **reload** → the edits persisted. (Edit mode edits existing section values/labels and can remove a section; adding a *new* section routes to Sections, which fills in on M3.)

---

### Milestone 3 — Section builder, library & JSON import/export

**Goal:** Author reusable section templates with a live preview, add them to profiles, and share them as JSON (forgiving importer per D14).

**Deliverables:** `sectionTemplates` collection + repo; builder form (all 11 types, choice-options editor, sensitive toggle, validation); live preview; library grid with the 6 starters; add-to-profile; export selection mode + export modal; import modal with validation.

**Tasks (unit tests per path):**
- `domain/sectionTemplates.ts::validateTemplate` — invalid when no name OR zero named inputs; valid otherwise.
- `::previewModel(draft)` — maps each input type to sample display value; sensitive → lock preview.
- `::instantiateOnPerson(template)` → composite section with tap-to-add placeholders per type.
- `::toJSON/collectionToJSON` — shape `{title,description,sensitive,inputs}` / `{templates:[…]}`.
- `::importTemplates(json)` (**D14, every branch**) — accepts all 11 types; unknown type → coerced to Text **with a warning**; malformed definition → skipped with a per-item warning while valid ones import (partial success); wrapped `{templates:[]}`, bare array, and single object all accepted; invalid JSON → `"⚠ Invalid JSON — {reason}"`; zero valid → `"⚠ No valid section definitions found."`; success → `"✓ Imported N section(s)…"`.

**User Test:** `npm run dev`; go to **Sections → New section**. Name "Coffee order", add a **Choice** input "Order" with options Espresso/Flat white, watch the right-hand **preview** update live. Toggle **Sensitive** → preview shows the lock. **Save to library** → flash "✓ …saved". Switch to **Section library** → your template + 6 starters. On Lena's profile scope, click **+ Add to profile** → it lands on Lena. Back in the library, **Export JSON** → select two → **Export selected** → **Copy to clipboard**. **Import JSON** → paste `{"templates":[{"title":"Pets","inputs":[{"label":"Name","type":"weird"}]}]}` → see "✓ Imported 1 section(s)…" and the imported "Pets" section has its input coerced to **Text** (unknown type) — confirming D14.

---

### Milestone 4 — Interactions, cadence & timelines

**Goal:** The single write-path for contact history, structured cadence with computed overdue/actual, and both timelines (per-person tab + scope-respecting global view).

**Deliverables:** `interactions` collection + repo; global **Log interaction** modal (`L` key, profile button, timeline button); cadence math (D6); overdue/last-contact reset + contacted flag; per-person Timeline tab + 3 stat cards; global Timeline view respecting scope; stat cards recount per scope; shortcuts fully wired.

**Tasks (unit tests per path):**
- `domain/cadence.ts::intervalToDays({every,unit})`; `isOverdue(lastContactAt, interval, now)` — just-under vs just-over boundary; `actualCadence(interactionDates)` — mean gap, "~ every N days/weeks"; needs ≥2 interactions else "not enough data"; `status(overdue)` → Drifting/On track (and Slipping tier used by insights). **`isOverdue(lastContactAt, interval, now)` is seeded early in M1 T6** (the scope-bar overdue amber-dot needs it; Rule #4 amendment 2026-07-24, human-approved: a minimal, fully-branch-tested seed, NOT a rewrite) — M4 EXTENDS this file with `intervalToDays`/`actualCadence`/`status` and must not re-create `isOverdue`.
- `domain/timeline.ts::scopeFilter(interactions, scope, people)` — Everyone/circle/person; `stats(interactions)` → count + distinct people.
- `saveLog` side-effects (repo + store test): person `lastContactAt=now`, `overdue=false`, `contacted[id]=true`; entry prepended.
- Log modal: Save disabled until note non-empty; who pre-selected to scoped person; six types.

**User Test:** `npm run dev`; press **L** anywhere → modal opens pre-set to the scoped person. Pick **Call**, type "Caught up about the move", **Save to timeline**. On that person's **Timeline** tab: the entry is on top, **Status** flips to "On track", the overdue amber dot in the picker clears, and the profile "Last contact" chip goes gray → "today". Open the global **Timeline** (nav) under *Everyone* → the new entry shows with avatar; switch scope to a circle → only that circle's entries; the two stat cards recount.

---

### Milestone 5 — Events / Calendar

**Goal:** The home view — one merged, scope-filtered event stream across four layouts, add/edit, colored sources, and an all-people `.ics` export.

**Deliverables:** `events` collection + repo; `collect()` merging user events + profile date/rdate inputs (task source stubbed empty until M6); Month/Split/Agenda/List; add/edit bar; legend; click behaviors (indigo→edit, pink→profile+expand section, teal→tasks); recurring roll-forward; Monday-first grid + today highlight; month nav; `.ics` (all people, yearly RRULE).

**Tasks (unit tests per path):**
- `domain/events.ts::collect({userEvents, people, sections, tasks=[]}, scope)` — merges 3 sources; each carries `src` + back-link (`secKey`/`taskId`); scope filter; `evDisplay` prefixes first name under group scope only.
- `::evDate(e, now)` — recurring past-this-year rolls to next year; non-recurring stays.
- `::monthGrid(year, month)` — Monday-first `lead=(firstDay+6)%7`; 42 cells; today flagged.
- `::upcoming(events, now, days=31)` sorted; `agenda` groups by day; `eventList` includes past.
- `::toICS(allEvents)` — `RRULE:FREQ=YEARLY` on recurring, `{FirstName} — {label}` titles, valid VCALENDAR.
- `::colorFor(src)` pink/indigo/teal.

**User Test:** `npm run dev`; land on **Events**. Type "Team dinner", click a day cell (it rings indigo), **Add event** → the calendar jumps to that month and shows an **indigo** pill. Click it → bar switches to **Edit event** → change title → **Save changes**. Click a **pink** birthday pill → jumps to that person's profile with the owning section expanded. Switch **Month → Split → Agenda → List**. Click **↧ Sync to calendar (.ics)** → a `.ics` downloads; open it and confirm birthdays carry `RRULE:FREQ=YEARLY`.

---

### Milestone 6 — Tasks (kanban) + threads-as-tasks

**Goal:** A person-linked kanban whose dated cards feed the calendar, plus open-threads implemented as dateless tasks (D12) surfaced on the profile.

**Deliverables:** `tasks` + `taskLists` collections + repos; board (lists rename/delete-move-left/add; cards drag-drop + arrow moves, collapse, person chip, description, due-date→teal event, delete); `looseEnd` task flag; profile **Threads & gifts** → threads card (per-person task query); extend `collect()` to include dated tasks.

**Tasks (unit tests per path):**
- `domain/tasks.ts::moveTask(board, taskId, toList)`; `deleteList(board, id)` moves tasks to the neighbor on the **left**; `renameList` keeps tasks; `addList` rejects empty/duplicate.
- `::datedTasksToEvents(tasks)` → `src:'task'` events (feeds M5 `collect()` — extension test proves calendar now shows teal task events).
- `::openThreads(tasks, personId)` — returns `looseEnd` dateless tasks for that person only (proves per-person, fixing the prototype's shared-list bug).
- Board scope: new task assigned to scoped person; person chip hidden under person scope.

**User Test:** `npm run dev`; open **Tasks**. **+ Add task** in *To do* → set its **due date** → a note "On the calendar · {date}" appears; open **Events** → a **teal** pill shows on that day. Drag the card from *To do* to *Doing* (drop ring shows) — or use the ‹ › arrows. Rename *Done* → "Shipped". On a person's profile **Threads & gifts** tab, check an open thread → it strikes through; confirm a different person's threads differ (per-person).

---

### Milestone 7 — Gifts & the Threads-&-gifts tab completion

**Goal:** Per-person gift ideas + given history, completing the profile's third tab.

**Deliverables:** `gifts` + `giftHistory` collections + repos; gift ideas (add, toggle "sorted", remove, optional occasion chip, empty state); given history year list.

**Tasks (unit tests per path):** `giftsRepo` CRUD; `sortedToggle`; occasion-chip render vs none; empty-state copy; history grouped by year descending.

**User Test:** `npm run dev`; on **Lena → Threads & gifts**, add "that ceramics book" → it lists with an unchecked "sorted?" box; check it → pink check; add an occasion → a pink "✦ …" chip appears; add a second idea and **Mark as given** → it leaves the ideas list and appears under **Given** with this year; remove one with ✕. Empty a person's ideas → "No ideas yet — jot one when they mention something."

> **Rule #4 amendment (2026-07-26, M7 design).** As first written this User Test expected to "see the **Given** history below with years", but nothing in M7 ever *wrote* a `giftHistory` row — the prototype hardcodes that list, so the collection would have shipped with no reachable write path and the step would have shown an empty list forever (a Rule #2 violation). M7 therefore adds a **"Mark as given"** control on each idea, which writes one history row (`givenAt` = today) and removes the idea — also what makes the history "guard against repeats" (§5.6). The demo seed is deliberately *not* extended with gifts, matching M5/M6, which seeded neither events nor tasks. Rationale in full: `docs/superpowers/specs/2026-07-26-m7-gifts-design.md` D-M7-4.

---

### Milestone 8 — Map

**Goal:** A real dark-tiled map with one pin per addressed person, place pins from Location inputs, focus/popups, list mode, and the missing-address note — scope-aware.

**Deliverables:** MapLibre GL component (dark tiles); person pins (avatar, amber overdue outline, indigo focus glow) + popups (Open profile); place pins (teal) from Location inputs; missing-address note; list mode; auto-fit bounds; scope integration; person→profile navigation.

**Tasks (unit tests per path):** `domain/map.ts::personPins(people, scope)` (only coords present, scoped); `placePins(sections, scope)` from Location inputs (label + owner); `missingAddress(people, scope)` list + copy (names the single person when one); `fitBounds(pins)` (all pins; single→city zoom; none→continental). Component: clicking a pin opens popup; Open profile routes; list rows route + mark pin selected.

**User Test:** `npm run dev`; open **Map**. See avatar pins for addressed people; Dario/Tomas show an **amber outline**. Scope to Lena → her pin enlarges/glows and its popup opens; click **Open profile**. See a **teal** place pin for Lena's "Favourite café — Bar Luce, Milan"; click it → shows the label + whose profile. Below the map, the note reads that **Sam** (no address) isn't shown; click its **Add address** control, type `Praterstern 1, Vienna`, save → it geocodes, Sam's pin appears and the note disappears. Then toggle **List** → rows with full addresses, including Sam's new one.

> **Rule #4 amendment (2026-07-26, M8 design, human-approved).** Three contradictions surfaced when M8 was designed against the existing data layer, all resolved by explicit ruling. (a) **Map library** — this milestone's deliverable line says "MapLibre GL" while the prototype (`project/map.html`) is Leaflet 1.9.4 over raster OSM tiles darkened with a CSS invert filter. Ruling: **MapLibre GL**, styled by Carto's keyless `dark-matter` vector style; Rule #6 binds M8 to the prototype's visual output, not its implementation. (b) **Nothing could write coordinates.** `createPersonAction` takes only name + circle, the profile's Basic Info section is derived and structurally read-only (M2 D3), and `LocationEditor` states outright that "geocoding is a later milestone" — so as specified, M8 would ship a map that renders pins only for demo-seeded people and stays permanently empty for a real user's own contacts (a Rule #2 miss of the same class as M7's D-M7-4). Ruling: **an editable address that geocodes on save** (Nominatim, server-side), placed on the Map view's missing-address note rather than on the derived Basic Info section, so the frozen M2 contract is not reopened. The User Test above gains the step that exercises it. (c) **The missing-address note is keyed on coordinates, not on the `addr` string** — the seed sets `addr: ''` for all eight demo people while seeding real `lat`/`lng` for seven, so an `addr`-keyed note would name all eight directly beneath seven visible pins; the seed also gains the eight real address strings so §9.2's list rows are not blank. Rationale in full: `docs/superpowers/specs/2026-07-26-m8-map-design.md` D-M8-1, D-M8-3, D-M8-4, D-M8-5.

> **User Test corrected 2026-07-27 (M8 whole-branch review, N1).** The step added by the amendment above put the missing-address note and its **Add address** control under **List** mode. That is wrong on two counts and the implementation is right: WORKFLOWS §9.1 places the note *below the map* (as does the prototype), and in list mode the note's own claim — that someone "isn't shown" — would be false, since list mode shows everyone in scope including people with no address. The step is reordered above: place Sam from the note in map mode, *then* toggle to List to see his new address in the rows. **This was a defect in the plan, not the code** — no implementation change was made for it.

---

### Milestone 9 — Capture inbox

**Goal:** Frictionless capture upstream of structure, with first-name recognition (+ disambiguation), a voice-recorder placeholder, and inbox triage — scope-aware.

**Deliverables:** `captureNotes` collection + repo; quick capture (Enter/button) with first-name match; voice recorder UI + placeholder note (D13, no STT, blob not persisted); inbox triage (pending → filed/processed/dismiss); AI banner (off state); scope filtering (unmatched → Everyone only).

**Tasks (unit tests per path):** `domain/capture.ts::matchPerson(text, people)` — single first-name match → that person; **two+ matches → needs-disambiguation, none pre-selected (D15)**; no match → unmatched; `inboxScopeFilter(notes, scope)` — unmatched appear only under Everyone; state transitions pending→processed/dismissed; capture prepends.

**User Test:** `npm run dev`; open **Capture**. Type `Priya got a raise` → Enter → the note lands on top and, because the seed now holds **two** Priyas, shows a "which one?" picker with **nothing pre-selected**; pick **Priya Nair** → the note is matched to her. Type `Felix sent the deck` → Enter → recognized to **Felix** with no picker. Add `Alex said hi` (no such person) → stays **unmatched**. **Mark as processed** one; **Dismiss** another → it disappears. Tap **🎙** → timer runs → **⏹** → a voice note lands with a placeholder transcript (no audio saved). Header shows "Inbox · N to file". The banner reads "AI auto-filing is off"; click **Turn on AI autofilling** → the copy flips to the on state (no proposals yet — those are M10).

> **Rule #4 amendment (2026-07-27, M9 design, human-approved).** Two contradictions surfaced in the pre-flight scan. (a) **D15's picker had no reachable trigger.** All eight demo people have unique first names, and this User Test conceded it in its own wording ("*If* two demo people shared a first name, you'd get a picker") — so M9's headline behaviour would have shipped verifiable by unit test only, a Rule #2 miss of the same shape as M7's D-M7-4 and M8's D-M8-5. Ruling: **the seed gains a ninth person, `Priya Raman` (Work, Vienna)**, so the picker is exercised by the very first step of this test; Appendix B and `seed.test.ts`'s count assertions are amended with it. (b) **The §10.3 AI banner's "Turn on AI autofilling" button had nothing to call** — `settings.ai` is a provisioned boolean but no action anywhere updates settings. Ruling: **M9 builds `setAiEnabled`**, so both banner states are real; M9 still ships no proposals, no "Fill out with AI" and no Gemini — M10 builds what the switch turns on. Rationale in full: `docs/superpowers/specs/2026-07-27-m9-capture-design.md` D-M9-6 and D-M9-8.

---

### Milestone 10 — AI auto-filing (Gemini, server route)

**Goal:** Opt-in AI that proposes filing a captured note into *existing non-sensitive* fields, always user-approved, key server-only.

**Deliverables:** `app/api/ai/propose/route.ts` (server-only Gemini call); proposal strip in Capture; AI opt-in gating (settings.ai, off by default); sensitive exclusion; approval-required apply (D9); duplicate-name disambiguation reused (D15).

**Tasks (unit tests per path):** `domain/aiFiling.ts::buildProposalRequest(note, person, sections)` — excludes sensitive sections; `applyProposal(proposal, approve)` — only fills empty existing non-sensitive fields, never creates section/person; gating: no call when `settings.ai` off; route rejects when off; unknown person → unmatched (no proposal). Gemini client mocked in unit tests; route tested with a fake.

**User Test** *(amended 2026-07-30 with the M10 design, Rule #4 — three corrections, each traced against the real code/seed rather than assumed; see `docs/superpowers/specs/2026-07-30-m10-ai-filing-design.md` D-M10-10)*: `npm run dev`; in **Capture**, click **Turn on AI autofilling** — the banner's own button, because `settings/page.tsx` is still a stub and **Settings is M14** (D-M9-8 shipped this switch working for exactly this reason). Add `Priya moved to Loop Studio`. The note is captured **unmatched, with a "Which one?" picker and no strip** — the demo account has two people named Priya (D-M9-6), so D15 refuses to guess. Pick **Priya Nair** → the strip now shows "**AI proposes** Priya Nair → Personal Info" with a parse summary. Click **Fill out with AI** → **Employer** fills with "Loop Studio" on her profile and the card reads **✓ Filed to Priya Nair · Personal Info**; nothing filed without your click. Confirm **Home city** (already filled) was untouched, and that her **Health** section (sensitive) is never proposed. Turn AI **off** → the banner returns to the manual-only message and no request is made.

---

### Milestone 11 — Weekly digest (view + config)

**Goal:** The always-available in-app digest with live config and four computed cards synced to cadence/insights. (Push + cron land in M16.)

**Deliverables:** digest config on `settings` (day/time, section toggles, `userTimezone`); 4 cards — 🎂 dates this week, ⏳ falling behind (mark-contacted + snooze), ✦ life events, ◷ still-open threads; sync with interactions/insights.

**Tasks (unit tests per path):** `domain/digest.ts::weekDates(events, now)` (profile dates within 8 days; empty state); `fallingBehind(people, now)` (overdue, ordered; context line); `markContacted(personId)` side-effects (log + cadence reset + `contacted`); `snooze(personId, now)` → "Snoozed until {date}"; `stillOpen(tasks)` threads; card gating by config toggle; "All caught up" when none.

**User Test:** `npm run dev`; open **Digest**. Toggle **🎂 Dates** off → its card disappears; on → back. In **⏳ Falling behind**, click **✓ Mark contacted** on someone → "✓ Logged just now — cadence reset" and they drop off overdue everywhere (picker dot). **Snooze 1w** another → "Snoozed until {date}"; reload → the snoozed person is gone from the card while their picker dot stays amber. Also confirm a dated **sensitive** section's date is absent from 🎂 This week and present on the **Calendar**. Change **Lands** to Saturday 09:00.

*Rule #4 amendments (2026-07-31, made with the M11 design — see `docs/superpowers/specs/2026-07-31-m11-digest-design.md`):* (a) **"(picker dot, Insights)" → "(picker dot)"** — Insights is **Milestone 12** and `app/(app)/insights/page.tsx` is still a `ViewShell` stub, so the original step names a surface that does not exist. M12 re-adds the Insights half when it subscribes to the same `logNonce`. (b) The **snooze** step gains its reload check, because D-M11-5 rules that a snooze suppresses the digest nag only and deliberately does **not** clear the overdue dot — the visible difference between Snooze and Mark contacted is otherwise untestable by a human. (c) The **sensitive-date** step is new: D-M11-1/D-M11-2 are this milestone's most important rules, and without a dated sensitive section in the seed they would be unit-tested only (the same Rule #2 miss D-M9-6 fixed for D15).

---

### Milestone 12 — Insights (relationship health)

**Goal:** A dashboard computed entirely from logs — stat row, cadence actual-vs-goal, circle balance, and the introductions graph.

**Deliverables:** stat row (interactions this month, streak, overdue now, new people this year) computed from logs; cadence list (progress bars, contacted/snoozed synced with digest); balance across circles (90 days) + narrative; introductions graph (via/met).

**Tasks (unit tests per path):** `domain/insights.ts::monthlyInteractions/loggingStreak/overdueCount/newThisYear` (from logs, no hard-coding); `cadenceRows(people, logs)` (status + bar width + detail; Contacted/Snoozed states); `balance(logs, circles, 90d)` (counts + bar %); `introGraph(people)` ("N of M came through someone you know"; introducer→introduced pairs); clicking a pair routes to the introduced person.

**User Test:** `npm run dev`; open **Insights**. The four stat tiles show real counts (log an interaction in M4 and watch "Interactions this month" rise). The **Cadence** list shows one row per person with a colored bar; click **✓ Contacted** → it flips and stays in sync with the Digest. **Balance** shows a bar per circle over 90 days with a takeaway sentence. **Introductions** draws Lena → Priya etc.; click it → opens Priya.

---

### Milestone 13 — Search

**Goal:** Live free-text search over people, all section content, and meeting notes, with section filters and sensitive exclusion.

**Deliverables:** search view; live results on keystroke; filter chips (Everything + one per section title + Notes); matching across names/tags/bullets/fields/composite-input label+text+place+choice+link + interaction notes; sensitive exclusion while hidden; result cap + snippets.

**Tasks (unit tests per path):** `domain/search.ts::search(query, {people, sections, logs, settings}, chip)` — matches each content kind; a section chip restricts to that section; "Notes" chip → interaction notes; sensitive sections excluded while `hideSensitive`; empty query → empty; cap at a screenful; snippet truncation to ~90 chars; sensitive section titles excluded from the chip row while hiding.

**User Test:** `npm run dev`; open **Search**. Type `jazz` → Lena appears (from Likes) with a snippet; type `Prague` → Tomas (city). Click the **Notes** chip then search `move` → matches a meeting note. With **Hide sensitive** on (Settings), search a word that only exists in a Triggers section → **no result**; reveal that section / turn hiding off → it appears. Click a result → opens the person.

---

### Milestone 14 — Settings, privacy & data portability

**Goal:** The privacy control center with real effects, full export/import, iCal export, and archive-first vs hard-delete.

**Deliverables:** settings view; privacy toggles (app lock, E2E sync, hide sensitive, AI) wired to real effects; export everything (.md snapshot + templates JSON); import everything (JSON/iCal/vCard non-destructive merge, D11); iCal export (reuse M5); archive vs hard-delete person (D10 cascade + introduced-by tombstone); reset (real store).

**Tasks (unit tests per path):** `domain/portability.ts::exportMarkdown(vault)` (every person/section/input + embedded templates JSON; sensitive marked); `importEverything(files)` → **D11 merge**: match by name+birthday(+vCard email/phone); create/merge/skip preview; fill-empty-only; conflicts flagged, never silent overwrite; vCard email/phone/org → generated "Contact" section; `archivePerson` (hidden everywhere active, history kept); `hardDeletePerson` (cascade sections/interactions/tasks/events/gifts/matched notes + **tombstone `viaId` edges** so Insights never dangles); `resetDemo` clears Appwrite + IndexedDB. Toggle effects: hide-sensitive changes profile + search behavior.

**User Test:** `npm run dev`; open **Settings**. Turn **Hide sensitive sections** off → Triggers shows without a tap on the profile and becomes searchable; on → hidden again. **Export everything (.md)** → modal with a full readable snapshot → **Download .md**. **Import everything** → pick a small `.vcf` → "✓ Imported… merged" and the new person carries a generated **Contact** section (email/phone). On a demo person, **Archive** → they leave the tree but their events/history remain; then **hard delete** another (confirm) → they and their events/history are gone and anyone they introduced now reads "introduced by a removed contact". **Reset demo data** → confirms and reloads clean.

---

### Milestone 15 — Encryption (tiered content-only E2E) — **CANCELLED 2026-08-16**

> **CANCELLED by product decision on 2026-08-16. Encryption is not shipping.** The work is preserved,
> not deleted: `git tag archive/m15-encryption-abandoned-2026-08-16` points at `b8dc759` on
> `build/social-calendar-m15` — 57 commits, T0 and T1 Approved, T2 at fix wave 14 with all four gates
> green (139 files / 11313 tests) at every commit. Nothing there is merged.
>
> **What this costs, stated so it is not rediscovered later.** Sensitive-section content is stored in
> Appwrite in **plaintext** and is readable by the vendor, by an administrator, and by anyone who
> compromises the instance. "Sensitive" now means *hidden behind an extra tap, and kept out of search,
> briefings and digests* — a UI-layer convention on a server-authoritative model, with nothing
> cryptographic behind it. There is no recovery key. Exports contain sensitive content in plaintext.
> The AI path still excludes sensitive content via the M2 gateway, but that exclusion is a convention,
> not a guarantee.
>
> **Rescued into M16 and M17, because none of it was encryption work:**
> - `scripts/setup-appwrite.ts` — its first test and the `saveLog` / `people.snoozedUntil` provisioning
>   fix. **[M]** It is a live-deploy WRITE hazard with no test (M11-T0-N3), widened by M14's D-M14-21:
>   on an instance whose provisioning was never re-run, logging an interaction **fails**. Now **M17.0**.
> - The `placePins` sensitivity check — a section the user marked sensitive still drops a map pin at its
>   real location. A UI privacy leak, independent of encryption. Now **M17.1**.
> - T0's eleven-arm `sectionInputFixtures` builder and the seed reachability data (a recurring date and
>   a location inside a sensitive section). Reusable test scaffolding; the seed data is what makes the
>   map-pin leak demonstrable. Now **M16.0a**.
>
> **Reviving it later is more expensive than doing it now [J].** Encryption widens `schema.ts`'s value
> union and inserts a client-side encrypt/decrypt boundary; M16's read cache and replay queue sit
> exactly on that boundary and would need reworking. And once M17 deploys, it becomes a migration of
> real user data rather than the lazy pass-through designed for an empty system. **[M] RE-5 — no live
> instance has ever been provisioned** — is what keeps that cost at "rework" today.

**Original goal (not delivered):** Make the sensitivity model real — sensitive-section content encrypted client-side, dates exempt, recovery-key flow — by swapping the M2 gateway implementation.

**Deliverables (NOT DELIVERED — retained only as the record of what was cancelled):** `domain/crypto.ts` (Argon2id KDF, key wrap/unwrap, AES-GCM encrypt/decrypt via WebCrypto); recovery-key onboarding (shown at signup, re-wrap on password reset); gateway impl swap so `reveal` decrypts and writes store ciphertext; date/recurring inputs exempt (D8); client-side search over revealed sensitive content.

**Tasks (NOT DELIVERED):** `crypto.ts::deriveKey(password, salt)` deterministic; `wrapKey/unwrapKey` round-trip via recovery key; `encryptField/decryptField` round-trip; tamper → fail; **date exemption** — a sensitive section's Date/Recurring inputs remain plaintext (server-readable) while text/tags/fields are ciphertext; recovery flow re-wraps; losing both password+recovery → unrecoverable (documented, tested as "no decrypt path").

**User Test (NOT APPLICABLE — no recovery key is ever shown):** `npm run dev`; **sign up a fresh account** → the "save your recovery key" step shows a key (copy it). Add a person, add a **Triggers** (sensitive) section with a note. In the Appwrite console, open that section doc → its content field is **ciphertext** (dates, if any, are readable). Back in the app, **tap to reveal** → it decrypts and shows. Log out, do **password reset** using the recovery key → reveal still works. Confirm a sensitive section's birthday still appears on the **calendar** (dates exempt).

---

### Milestone 16 — PWA, offline cache, app-lock & push

> **Revised 2026-08-16 for the M15 cancellation.** Two changes and two new tasks. Without encryption,
> **app-lock is the only device-level protection the product has**, and the offline cache becomes the
> largest privacy surface in the app — it writes plaintext sensitive content to disk, which app-lock
> does **not** protect, because app-lock gates the screen while IndexedDB sits underneath it.

**Goal:** Installable PWA with an offline cache + replay queue (D3), WebAuthn/passcode app-lock (D2), and Web Push digest via a server cron (D7) — and an app whose security copy matches what it actually does.

**Deliverables:** `manifest.webmanifest` + icons + service worker; IndexedDB read cache + offline write queue (LWW on `updatedAt`); WebAuthn/passcode app-lock gate; Web Push subscription + `app/api/calendar/[token]/route.ts` webcal feed + a scheduled function that evaluates each user's digest day/time in their timezone and pushes; **truthful security copy throughout**.

**M16.0 — honest security posture (FIRST; everything after it inherits the copy).** **[M]** measured at
`b8dc759`: nothing in the app lies *today* — `app/(auth)/login/AuthForm.tsx:29` reads *"After signup
you'll be shown a recovery key to save. (Encryption arrives in M15.)"*, and
`src/settings/SettingsToggles.tsx:38-40` is a **preview** row in future tense with `note: 'Coming with
encryption'`. Both become false the moment M15 is cancelled, because neither ever arrives. So:
- Delete the recovery-key sentence at `AuthForm.tsx:29`.
- Resolve the *"End-to-end encrypted sync"* preview row — delete it, or restate it truthfully. Starting
  point [J]: *"Sensitive sections are hidden behind an extra tap and kept out of search, briefings and
  digests. Content is stored on our server and is not end-to-end encrypted."*
- Amend `src/data/sensitivity.ts`'s header, which **[M]** states *"M15 swaps this module's
  implementation to perform real decryption"*. The gateway is now permanent, not a placeholder.
- Sweep for every other place the app implies encryption — **by grep, pasted raw, every hit adjudicated
  line by line**, never by a summarised count.
- **Acceptance:** a test asserting the settings row's text. A false security claim is precisely the kind
  of defect no existing test catches.
- Leave the **"App lock"** preview row (`note: 'Coming with the installable app'`) alone — M16 fulfils it.

**M16.0a — rescue T0's test scaffolding.** Bring `src/test/sectionInputFixtures.ts` (an eleven-arm
`SectionInput` fixture builder) and its tests, plus the seed reachability data, across from
`archive/m15-encryption-abandoned-2026-08-16`. Already reviewed and Approved as M15's T0; re-run all
four gates on arrival rather than trusting that. The seed data is what makes M17.1's map-pin leak
demonstrable.

**M16.1 — the offline cache. RULE THIS BEFORE DISPATCHING THE TASK [J].** With encryption the cache
would have held ciphertext; without it, it holds plaintext sensitive content on the device. Choose:
**(a)** do not cache sensitive-section content at all — sensitive sections show an "unavailable
offline" state (**recommended**: simplest, and the strongest posture); **(b)** cache everything and
clear it when app-lock engages — better offline UX, materially more complexity, and it still leaks
between lock events; **(c)** cache everything and disclose it in settings — cheapest, weakest.
**Whichever is chosen needs a test that fails if sensitive content reaches IndexedDB when it should
not** — asserted on the stored payload, not on the code path.

**M16.2 — app-lock is promoted.** Same WebAuthn/passcode deliverable, but it is now the product's only
device-level protection. Its copy must not overstate what it covers: it guards the screen, not the
database.

**Tasks (unit tests per path):** `data/cache::enqueue/replay` (offline writes queue, replay on reconnect, LWW resolves by `updatedAt`); `cacheRead` falls back to Appwrite; **the M16.1 ruling's own oracle (sensitive content absent from the stored payload)**; `appLock.gate(settings)` (locked until WebAuthn/passcode ok; off when app-lock disabled); `cron::dueUsers(now)` (matches configured day/time in user tz); `push.buildPayload(digest)`; webcal token unguessable + revocable; **the M16.0 copy assertion**.

**User Test:** build + `npm run start` (or the Vercel preview). In the browser, **Install** the app (address-bar install icon) → it opens as a standalone window with the app icon. Turn on **App lock** → reload prompts WebAuthn/passcode before showing data. Go **offline** (DevTools) → edit a person → go online → the change syncs (watch the queue drain; Appwrite updates). Subscribe to notifications; trigger the cron test endpoint → a **digest push** arrives. Add the **webcal** feed to a calendar app → dates appear and birthdays repeat yearly.

---

### Milestone 17 — Deploy (Vercel) & final cross-cutting QA

> **Revised 2026-08-16 for the M15 cancellation.** Two rescued tasks — one of them a hard prerequisite
> for every other task in this milestone — plus a truthfulness sweep and a privacy statement that
> previously had no owner anywhere in the roadmap.

**Goal:** Ship to Vercel and verify the whole app end-to-end against the color-language and feedback-discipline invariants (§16) — with a provisioning script that is safe to point at a real instance, and security copy that matches the deployed system.

**M17.0 — the provisioning fix. BLOCKS EVERY OTHER M17 TASK.** `scripts/setup-appwrite.ts` gets its
attributes right, the `saveLog` / `people.snoozedUntil` writer fixed, and **its first test**. **[M]** It
is a live-deploy WRITE hazard with no test (M11-T0-N3); M14's D-M14-21 widened the exposure by making
`saveLog` a second `people.snoozedUntil` writer, so on an instance whose provisioning was never re-run,
logging an interaction **fails**. M17 is the first time this script points at a real instance. The
`sections.payload` cap (**[M]** 16384 chars, `scripts/setup-appwrite.ts:142`) must be correct at
provisioning time — the *inflation* measurement that M15 would have needed is dropped with it.

**M17.1 — the map-pin leak.** `placePins` skips sections the user marked sensitive. **[M]**
`map.ts:101` guards with `if (lat === null || lng === null) continue`, a strict identity check that
`undefined` walks straight past into `fitBounds`, and `LocationValue.lat/lng` are `number | null`
(`schema.ts:78`) — so fix the guard in the same task. Rescued from M15's T5; small, self-contained, and
a real leak in shipped UI.

**M17.2 — the QA pass gains a truthfulness sweep.** Alongside colour language, disabled-until-valid,
inline confirmations, empty states and counts in headers: **every security and privacy claim in the UI
is checked against what the deployed system actually does**, and the check is written down. Without
this, the first person to notice is a user.

**M17.3 — privacy documentation.** The product stores personal relationship data — including everything
the user marked sensitive — in plaintext on a server the vendor controls. Whatever privacy statement
ships must say so. Not an engineering task; still a deploy blocker; **previously unowned in this
roadmap**.

**Deliverables:** Vercel project + env vars (Appwrite, Gemini) + production Appwrite web platform; final QA pass (color language, disabled-until-valid, inline confirmations, empty states, counts in headers) **plus the M17.2 truthfulness sweep**; accessibility (focus, aria on toggles/tabs), responsive check + mobile PWA install; a Playwright smoke of the critical path; **the M17.3 privacy statement**.

**Tasks:** **M17.0 first, before anything is provisioned**; wire `next.config.ts`/headers/CSP for the map tiles + service worker; env docs; Playwright smoke (`signup → add person → log interaction → see it on calendar/timeline → digest mark-contacted`). Unit/e2e: the smoke path green in CI.

> **Before deploying, rotate `GEMINI_API_KEY`.** **[M]** The key in `social-calendar/.env` was pasted
> into a transcript and has not been rotated. `.env` is gitignored so nothing reached git, but the key
> is compromised at the provider until rotated. This is the user's action, not an agent's.

**User Test:** open the **Vercel preview URL**. Sign up; add a person; log an interaction; confirm it shows on Timeline and the cadence resets; add a dated task and see the teal calendar event; open Digest and mark someone contacted. On a phone, **install** the PWA from the browser and confirm the app-lock prompt.

---

## Self-Review (roadmap vs. WORKFLOWS.md)

Every §1–15 view and every §21 decision maps to a milestone: IA/shell/shortcuts→M0; scope bar/circles/new-person→M1; profile/sections/11 inputs/sensitive→M2; builder/library/JSON→M3; log/cadence/timelines→M4; calendar/ics→M5; tasks/threads(D12)→M6; gifts→M7; map→M8; capture/voice(D13)/disambig(D15)→M9; AI(D9)→M10; digest→M11(+push D7→M16); insights→M12; search→M13; settings/export/import(D11)/archive-delete(D10)→M14; **encryption(D4/D5)→M15, CANCELLED 2026-08-16 — D4 and D5 are not delivered by any milestone, and the sensitivity model stays a UI-layer convention; D8's server-only calendar derivation is unaffected and already holds, since dates were never going to be encrypted**; PWA/offline(D3)/app-lock(D2)/push(D7)→M16; deploy→M17. Structured cadence (D6) is M4; nameday manual (D16) is a normal recurring date (M2/M5); import whitelist (D14) is M3. No §21 decision is unassigned. Placeholder scan: milestone entries intentionally summarize; the per-milestone detailed files carry complete code (M0 done). Type consistency: shared names (`collect`, `scopeIds`, `SensitiveContentGateway`, `cadence:{every,unit}`, `looseEnd`, `viaId`) are defined once here and reused verbatim by milestone files.

---

## Appendix A — Exact design tokens

**Raised shadows (by element size):** chip `-3px -3px 7px rgba(255,255,255,.04),3px 3px 8px rgba(0,0,0,.42)` · button `-4px -4px 9px rgba(255,255,255,.04),4px 4px 10px rgba(0,0,0,.42)` · CTA `…5px 5px 12px rgba(0,0,0,.5)` · avatar `-2px -2px 5px rgba(255,255,255,.05),3px 3px 7px rgba(0,0,0,.45)` · card-M `-6px -6px 13px …,6px 6px 14px rgba(0,0,0,.45)` · card-L `-7px -7px 15px …,7px 7px 17px …` · card-XL `-8px -8px 18px …,8px 8px 20px …` · dropdown `-8px -8px 18px rgba(255,255,255,.05),9px 9px 24px rgba(0,0,0,.65)` · modal `-10px -10px 24px rgba(255,255,255,.04),12px 12px 32px rgba(0,0,0,.62)`.
**Inset shadows:** chip `inset -2px -2px 5px rgba(255,255,255,.035),inset 2px 2px 6px rgba(0,0,0,.45)` · input-M `inset -3px -3px 7px rgba(255,255,255,.04),inset 3px 3px 8px rgba(0,0,0,.5)` · input-L `inset -4px -4px 9px …,inset 4px 4px 10px …` · nav-active/pressed `inset -3px -3px 7px rgba(255,255,255,.045),inset 3px 3px 8px rgba(0,0,0,.5)` · progress-track `inset -2px -2px 4px rgba(255,255,255,.03),inset 2px 2px 5px rgba(0,0,0,.5)`.
**Rings/glows:** selected calendar day `inset 0 0 0 1.5px rgba(143,156,255,.55)` · kanban drop `inset 0 0 0 2px rgba(124,140,248,.55)` · selected library card `inset 0 0 0 2px #7C8CF8` · overdue dot glow `0 0 6px rgba(232,167,107,.6)` · recording dot `0 0 9px rgba(232,131,127,.8)` · map focus pin `0 0 16px rgba(143,156,255,.6)` + outline `2px solid #8F9CFF` offset 3 · overdue pin outline `2px solid rgba(232,167,107,.7)` offset 2.
**Gradients:** CTA `linear-gradient(145deg,#5a68d8,#7C8CF8)` · avatar `linear-gradient(145deg,hsl(H,30%,40%),hsl(H,34%,26%))` · rating-on `linear-gradient(145deg,#E0A65F,#E8B978)` · sensitive-toggle-on `linear-gradient(145deg,#c88a52,#E8A76B)` · toggle-knob `linear-gradient(145deg,#3a3e4a,#2c2f38)` · balance bar `linear-gradient(90deg,#5a68d8,#8F9CFF)` · drift bar `linear-gradient(90deg,{status}99,{status})`.
**Toggle:** track 54×31 r16; knob 23×23 animating `left 4px↔27px` over `.25s`; on-track inset `inset 2px 2px 5px rgba(0,0,0,.35)`.
**Fonts:** `Sora:wght@400;600;700` + `Outfit:wght@300;400;500;600` (Google Fonts). Size ladder px: 9,10,10.5,11,11.5,12,12.5,13,13.5,14,14.5,15,16,18,19,21,26. Date/time inputs `color-scheme:dark`. Scrollbar: width 10, thumb `#31353f` r6 `border:3px solid #262932`. Global `a{color:#8F9CFF} a:hover{#AEB9FF}`, placeholder `#6A7288`.

## Appendix B — Demo dataset (§19, for `seed.ts`)

9 people over Family / Close Friends / Work / New People. `cadence` shown as `{every,unit}` per D6 (prototype's free-text in parentheses):
| id | name | circle | city, country | addr | hue | cadence | lastContact | overdue | bday | tz | lat,lng | via / met |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mira | Mira Kovan | Family | Graz, Austria | Grillparzergasse 4, Graz | 335 | {1,weeks} (Call weekly) | 6 days | no | 1961-07-18 | Europe/Vienna | 47.076,15.438 | — |
| dario | Dario Kovan | Family | Berlin, Germany | Boxhagener Str. 18, Berlin | 205 | {2,weeks} | 16 days | **yes** | 1996-11-02 | Europe/Berlin | 52.510,13.454 | — |
| lena | Lena Marchetti | Close Friends | Milan, Italy | Viale Corsica 12, Milan | 248 | {2,weeks} (Meet) | 19 days | **yes** | 1994-03-14 | Europe/Rome | 45.464,9.212 | — *(default selected)* |
| tomas | Tomas Rehak | Close Friends | Prague, Czechia | Vinohradská 92, Prague | 178 | {1,months} (Meet monthly) | 5 weeks | **yes** | 1993-06-30 | Europe/Prague | 50.078,14.452 | — |
| priya | Priya Nair | Close Friends | Vienna, Austria | Zieglergasse 25, Vienna | 28 | {2,weeks} | 3 days | no | 1995-09-09 | Europe/Vienna | 48.198,16.348 | via lena · "Ceramics class · 2021" |
| felix | Felix Brandt | Work | Vienna, Austria | Praterstraße 40, Vienna | 130 | {1,months} (Message) | 10 days | no | 1990-07-30 | Europe/Vienna | 48.216,16.383 | via nadia · "Project kickoff · 2023" |
| nadia | Nadia Osei | Work | London, UK | Columbia Rd 7, London | 282 | {1,months} (Message) | 12 days | no | 1992-02-02 | Europe/London | 51.529,-0.070 | — |
| sam | Sam Whitaker | New People | — | — *(the map's single unplaced person)* | 58 | {2,weeks} (Follow up) | 5 days | no | — | null | null | via priya · "Design meetup · Jul 2026" |
| priya2 | Priya Raman | Work | Vienna, Austria | Neubaugasse 9, Vienna | 96 | {1,months} (Message) | 8 days | no | 1988-04-21 | Europe/Vienna | 48.199,16.349 | — |

> **Ninth person added 2026-07-27 (M9 design, Rule #4).** `Priya Raman` exists to make D15's
> duplicate-first-name picker reachable: with only one Priya, M9's headline "never guess, always
> disambiguate" behaviour was verifiable by unit test alone. She shares a first name with Priya Nair
> and nothing else. Circle counts become **Family 2 / Close Friends 3 / Work 3 / New People 1** over
> **9 people**. See `docs/superpowers/specs/2026-07-27-m9-capture-design.md` D-M9-6.

> **`addr` column added 2026-07-26 (M8 design, Rule #4).** The appendix had no address column, which
> is why `demoPeopleInputs` hard-coded `addr: ''` for all eight people while seeding real coordinates
> for seven. M8's list mode renders "the full address" (§9.2) and its missing-address note names the
> single unplaced person (§9.1), so both were unsatisfiable on the shipped demo data. The strings are
> the prototype's own (`Social Calendar.dc.html` L1293-1300). See
> `docs/superpowers/specs/2026-07-26-m8-map-design.md` D-M8-4.

Lena is the richest profile (Likes/Dislikes/Triggers(sens)/Habits/Hobbies + "Key dates" composite w/ birthday+nameday + "Details" composite: coffee-order choice, closeness rating 5, Instagram link, Bar Luce café location 45.4787/9.1737). Nadia has a nameday Jul 25. The set exercises overdue states, recurring + one-off dates, all 11 input types, sensitive sections, introductions, gifts, threads, tasks in all three lists, and two seeded capture notes (Priya new job, Tomas half-marathon).
