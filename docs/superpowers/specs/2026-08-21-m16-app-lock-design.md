# M16 sub-project 3 — app-lock

Date: 2026-08-21. Status: design.
Roadmap deliverable: `docs/superpowers/plans/2026-07-23-social-calendar-v1.md` §M16.2 — "app-lock is
promoted… the product's only device-level protection", task line `appLock.gate(settings)` ("locked
until WebAuthn/passcode ok; off when app-lock disabled"), decision D2.

Siblings: `2026-08-20-m16-write-queue-design.md`, `2026-08-20-m16-pwa-shell-design.md`,
`2026-08-19-m16.1-offline-cache-design.md`.

## 1. Goal

With App lock on, opening the app on this device requires a platform-authenticator ceremony — Face
ID, Touch ID, Windows Hello or the device passcode, through WebAuthn — before any user data
renders. And it never locks anyone out of their own data.

## 2. What is measured, and what follows

**[M]** at `14f71d9`:

1. `SettingsDoc.appLock` exists (`src/data/schema.ts:59`) **and is already provisioned** — it is in
   the boolean loop at `scripts/setup-appwrite.ts:101`, and has been since M0. No new attribute, so
   this sub-project is not blocked behind M17.0.
2. `SettingsPatch` deliberately excludes `appLock`, so a live switch is currently a **compile
   error** (`src/data/repositories/settingsRepo.ts:16-17`, whose own note says "`appLock` is
   WebAuthn/device-passcode and ships in M16"). Widening it is this sub-project's job.
3. The settings row is inert, carrying `note: 'Coming with the installable app'`
   (`src/settings/SettingsToggles.tsx:32-38`). M16.0 was told to leave it alone because M16 fulfils
   it.
4. The **real** auth boundary is a middleware redirect on the `sc_session` cookie
   (`middleware.ts`, `src/domain/authGate.ts`). App-lock is not that, and must not be confused with
   it.
5. `localStorage` is already used by three modules, with a documented Node/jsdom hazard and a
   shared test helper (`src/test/localStorage.ts`) that must be imported per file.

## 3. The ruling everything else follows from

### D-AL-1 — App-lock is a client-side screen gate, not an authentication boundary

It stops a glance at an unattended screen. It does **not** stop someone holding the unlocked device
with devtools open, and it does **not** protect the offline read cache or the service worker's shell
caches, which sit underneath it in plaintext (M16.1's standing consequence, R-PWA-3).

Everything below follows. There is no server-side challenge, no attestation verification and no
server-side credential storage, because a server round trip would buy nothing: the gate it protects
is client-side, so an attacker who can bypass the client can bypass the ceremony regardless. Adding
server verification would make the code look like an authentication boundary without being one,
which is worse than not adding it.

The copy must say exactly this much and no more.

### D-AL-2 — Fail open. Never lock anyone out

If the device has no platform authenticator, or the enrolled credential is gone (site data cleared,
a different browser, a different device), the app **opens** and says app-lock is not set up on this
device.

The alternative — fail closed — strands a user outside their own data with no recovery path, on a
gate that provides no real protection anyway (D-AL-1). This is the most important ruling in the
document and no later convenience overrides it.

## 4. Architecture

### `src/domain/appLock.ts` — pure, no I/O

```ts
export type LockState = 'open' | 'locked' | 'unavailable'

export function gate(input: {
  supported: boolean      // this browser exposes a platform authenticator
  hasCredential: boolean  // this DEVICE has an enrolled credential id
  unlocked: boolean       // the ceremony has succeeded in this page's lifetime
}): LockState
```

Order: not `supported` → `'unavailable'`; no `hasCredential` → `'unavailable'`; `unlocked` →
`'open'`; otherwise `'locked'`. Plus the copy constants, single-sourced as `queuePolicy.ts` does.

### D-AL-3 — The gate keys on the DEVICE's credential, not on the server flag

The roadmap writes the task as `appLock.gate(settings)`. **This deviates**: the gate takes no
settings.

Reasons. A settings-driven gate needs the settings document before it can decide, which means a
loader in the layout on every app open, and an answer that is unavailable on a cold cache offline —
at which point it fails open anyway (D-AL-2), so the round trip bought nothing. Worse, a device that
has never enrolled cannot satisfy a lock the server turned on, so `appLock: true` from another
device would produce exactly the lockout D-AL-2 forbids.

Keying on the local credential makes the gate synchronous, offline-safe and lockout-free by
construction. The server flag keeps its own job — see D-AL-5.

### `src/data/appLockDevice.ts` — the device's side

Stores one thing in `localStorage`: the enrolled credential id. Exposes
`readCredentialId()`, `saveCredentialId(id)`, `forgetCredential()`, and `isSupported()`
(`window.PublicKeyCredential` present, plus
`isUserVerifyingPlatformAuthenticatorAvailable()`).

### `src/data/webauthn.ts` — the two ceremonies

`enroll(userId, userName)` calls `navigator.credentials.create()` with
`authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }`
and returns the new credential id, or `null` if the user cancelled or it failed.

`verify(credentialId)` calls `navigator.credentials.get()` with `allowCredentials` pinned to that
id and `userVerification: 'required'`, and returns a boolean.

Challenges are random bytes minted on the device. There is nothing to replay-protect against, per
D-AL-1; the field is required by the API, not by this design.

### `src/state/appLockStore.ts` — `unlocked`, in memory only

### D-AL-4 — Unlocked never persists

The flag lives in a zustand store and is never written to storage. Any reload, restored tab or app
restart re-locks, which is the roadmap's own user test ("reload prompts WebAuthn/passcode before
showing data"). No inactivity timer and no re-lock on visibility change: a timer is a second
mechanism, with its own tests and its own failure modes, for a gate that already re-arms on every
load.

### `src/shell/AppLockGate.tsx` — what the user meets

Wraps the whole `(app)` layout body, not just `{children}`: the nav rail and the scope bar render
people's names, so a gate around `{children}` alone would leak exactly what it exists to hide.

- `'open'` → renders its children.
- `'locked'` → renders the lock screen only, and runs the unlock ceremony on mount and on a retry
  button. A cancelled or failed ceremony stays locked and offers the retry.
- `'unavailable'` → renders its children **plus** a one-line notice that app-lock is not set up on
  this device.

### D-AL-5 — The server flag records the preference; the device decides

`SettingsPatch` widens to include `appLock`, and the settings row becomes live. The stored flag is
what tells a *newly* enrolled device that the user wants app-lock, and it stops `appLock` being a
second permanently-inert field beside `e2eSync` — which this repo already regrets.

Enabling runs the enrolment ceremony **first** and writes `appLock: true` only if it succeeded;
otherwise the toggle snaps back with the reason. Enabling a lock nothing can satisfy is the D-AL-2
failure in slow motion.

Disabling writes `appLock: false` and forgets the local credential, and requires **no** ceremony.
Whoever is looking at the switch is already past the gate, so demanding a ceremony to leave protects
nothing while adding a path to being stuck.

When the server says `true` and this device has no credential, the row says so in one sentence and
offers to set it up here.

## 5. Copy (M16.0 discipline)

Every string lives in `appLock.ts`.

- Lock screen: "Locked. Unlock with your device to continue." plus, smaller: "App lock hides the
  screen. It doesn't encrypt what's stored on this device."
- Retry after a failed ceremony: "That didn't unlock. Try again."
- Unavailable notice: "App lock isn't set up on this device."
- Settings row description replaces the M14 text and its "Coming with…" note: "Require your device's
  Face ID, fingerprint or passcode to open the app. It hides the screen — it does not encrypt what's
  stored on this device."

Nothing says encrypted, secure, private, or protected.

## 6. Testing

- `gate` — every one of the four inputs' effects, and the precedence between them. 100% s/f/b,
  the `src/domain/**` threshold.
- `appLockDevice` — round trip, absent key, and a `localStorage` that throws (Safari private mode)
  degrading to "no credential" rather than throwing. Import `src/test/localStorage.ts` per file.
- `webauthn` — a mocked `navigator.credentials`: a successful create returns the id; a rejected
  create returns `null`; `get` resolving returns true; `get` rejecting returns false. Replace the
  global with `Object.defineProperty`, never a second `vi.spyOn` on one method.
- `AppLockGate` — locked renders no child content; a successful ceremony reveals it; a failed one
  stays locked and shows the retry; unsupported renders children with the notice.
- `SettingsToggles` — enabling without a successful enrolment does **not** call the action; enabling
  after one does; disabling forgets the credential; the copy assertions.
- **Mutation testing before this is called done**, per the standing rule, with every surviving
  mutation adjudicated in writing.

## 7. Residuals

- **R-AL-1** The gate is client-side. Devtools, or reading IndexedDB directly, bypasses it
  entirely. It is a screen gate (D-AL-1).
- **R-AL-2** The offline read cache and the shell caches stay plaintext underneath it. App-lock
  changes nothing about that.
- **R-AL-3** No inactivity re-lock (D-AL-4). An unlocked tab left open stays unlocked until it is
  reloaded.
- **R-AL-4** Clearing site data silently disables the gate on that device. That is fail-open working
  as designed (D-AL-2), and the settings row says so, but a user who expects otherwise will be
  surprised.
- **R-AL-5** Enabling on one device does not protect another. Each device enrols separately.
- **R-AL-6** WebAuthn cannot be exercised in the test suite for real — every ceremony test runs
  against a mocked `navigator.credentials`. Whether the browser actually prompts is verifiable only
  by hand, and joins R-PWA-1 in the list of things M17's Playwright smoke should cover.
- **R-AL-7** The `unavailable` notice renders for anyone whose device holds no credential — which
  includes every user who never enabled app-lock, on every app open. §4 specifies it that way and
  it was built that way (plan D-AL-9). It cannot be narrowed to "the user wanted app-lock but this
  device cannot provide it" without the server flag, which D-AL-3 keeps out of the gate; D-AL-5
  already gives that disclosure to the settings row, which does have the flag. A `localStorage`
  marker could not substitute: clearing site data — the case the notice most exists for (R-AL-4)
  — wipes the marker along with the credential. If the line proves too noisy, deleting it from the
  `unavailable` branch is a one-line change that affects nothing else.
- **R-AL-8** `AppLockGate` and `SettingsToggles` both read the credential through
  `useSyncExternalStore`, subscribed to the `storage` event — which does **not** fire in the tab
  that made the write. Cross-tab updates propagate; same-tab updates rely on some other state
  change forcing a re-render (in `SettingsToggles` the `pending` pair does it, which is why
  enabling app-lock updates its own row). Nothing user-visible is currently wrong, because a
  successful enrolment also sets `unlocked`, but a future same-tab writer that changes no other
  state would not repaint. The fix, if it is ever needed, is a listener registry in
  `appLockDevice.ts` of the shape `src/data/cache.ts` already uses for staleness.
