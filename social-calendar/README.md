# Social Calendar

A personal CRM in a dark neumorphic PWA: the people you care about, the sections you
keep on them, your interactions, tasks, gifts, events and a weekly digest — built on
Next.js (App Router) + TypeScript with Appwrite as the authoritative store.

The build contract is `../WORKFLOWS.md`; the visual reference is the prototype in
`../neumorphism-design-spec-pages/`; the implementation roadmap lives in
`../docs/superpowers/plans/`.

## Prerequisites

- Node.js 20+ and npm.
- An **Appwrite** project (Appwrite Cloud free tier or self-hosted). You need:
  - the project **endpoint** and **project ID**;
  - a server **API key** with `databases.*` and `documents.*` scopes;
  - a **Web platform** registered with hostname `localhost` (add your deploy host later).

## Setup

```bash
npm install
cp .env.example .env.local     # .env is equally fine; both are git-ignored
```

Fill in the copied file:

| Variable | What it is |
|---|---|
| `NEXT_PUBLIC_APPWRITE_ENDPOINT` | e.g. `https://cloud.appwrite.io/v1` |
| `NEXT_PUBLIC_APPWRITE_PROJECT` | your Appwrite project ID |
| `APPWRITE_API_KEY` | server API key — server-only, never exposed to the browser |
| `APPWRITE_DATABASE_ID` | `social_calendar` |
| `GEMINI_API_KEY` | your Gemini API key — powers M10's AI auto-filing (the Capture inbox's "Fill out with AI" proposals). A missing or invalid key is not an error: the feature silently proposes nothing, indistinguishable from the model declining. |

Then create the database, collections and attributes:

```bash
npm run setup:appwrite
```

It is idempotent — it prints `created`/`exists` per resource and ends with `done`, so
it is safe to re-run after every schema change.

**Deploying M10 to an already-running instance:** run `npm run setup:appwrite` *before* this
milestone reaches that instance. M10 makes every capture write a `proposal` attribute on
`captureNotes`; an instance whose schema predates M10 rejects that write, so **capture itself
fails** until the script has provisioned the attribute (reads degrade gracefully on their own — a
missing attribute just resolves to no proposal — but the write does not).

## Running

```bash
npm run dev          # http://localhost:3000 — unauthenticated visits land on /login
npm run build        # production build
npm run start        # serve the production build
```

Use Chrome, Edge or Firefox for local development: the session cookie is set with
`Secure`, which Chromium and Firefox accept on `http://localhost` but Safari
historically does not.

## Testing

```bash
npm run test         # vitest, single run
npm run test:watch   # vitest, watch mode
npm run test:cov     # with coverage — src/domain/** is gated at 100% branches
npm run lint         # eslint (must be 0 errors)
npx tsc --noEmit     # types (must be exit 0)
```

Pure logic in `src/domain/**` carries the branch-coverage gate; `src/data/**`,
`src/design/**`, `src/ui/**` and `src/shell/**` are measured but not gated. Every
milestone also ends with a **manual User Test** — the automated suite is never the
acceptance gate on its own.

## Routes

Everything under `(app)` is gated by `middleware.ts`; without an `sc_session` cookie
you are redirected to `/login` (and away from `/login` once you have one).

| Route | View | Built in |
|---|---|---|
| `/login` | Login / signup + recovery-key notice | M0 |
| `/` | redirect → `/calendar` | M0 |
| `/calendar` | Events (default view) | M5 |
| `/sections` | Section builder & library | M3 |
| `/tasks` | Kanban board | M6 |
| `/map` | Map | M8 |
| `/capture` | Capture inbox | M9 |
| `/timeline` | Global timeline | M4 |
| `/digest` | Weekly digest | M11 |
| `/insights` | Relationship health | M12 |
| `/search` | Search | M13 |
| `/settings` | Privacy & data | M14 |
| `/profile/[id]` | Profile | M2 |

Keyboard shortcuts (when not typing in a field, no modifier held): `e` Events ·
`t` Tasks · `m` Map · `c` Capture · `d` Digest · `i` Insights · `/` Search ·
`l` log an interaction (wired in M4).

## Layout

```
app/            routes only — (auth) login + server actions, (app) gated shell
src/design/     design tokens (colours, shadows, radii, type)
src/ui/         presentational Neu* primitives — no 'use client', no data access
src/shell/      nav rail, shortcuts, shell-level client components
src/domain/     pure logic, the primary test surface
src/data/       Appwrite access: SDK factories, schema, seeding
scripts/        setup-appwrite.ts — idempotent bootstrap
```
