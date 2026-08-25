/**
 * Every decision app-lock makes, and every string it shows. `src/data/appLockDevice.ts` holds
 * the device's storage I/O and `src/data/webauthn.ts` holds the ceremonies; neither holds policy
 * — the same split as `queue.ts`/`queuePolicy.ts` and `sw/entry.ts`/`swPolicy.ts`.
 *
 * D-AL-1: app-lock is a client-side SCREEN gate, not an authentication boundary. The real
 * boundary is the `sc_session` cookie in `middleware.ts`. There is no server challenge, no
 * attestation verification and no server-side credential, because an attacker who can bypass the
 * client can bypass the ceremony regardless — server verification would make this code read like
 * an authentication boundary without being one.
 */

export type LockState = 'open' | 'locked' | 'unavailable'

/**
 * D-AL-3: keys on THIS DEVICE's credential, not on the stored `appLock` flag — a deliberate
 * deviation from the roadmap's `appLock.gate(settings)`, argued in spec §4. Taking settings would
 * need a loader before the gate could decide, would have no answer on a cold cache offline, and
 * would let one device's `appLock: true` lock out a device that never enrolled — exactly the
 * lockout D-AL-2 forbids.
 *
 * D-AL-2: both unavailable paths FAIL OPEN. A device with no platform authenticator, or with a
 * credential that is gone (site data cleared, another browser, another device), opens the app and
 * says so. Fail-closed strands a user outside their own data on a gate that provides no real
 * protection anyway. Nothing overrides this.
 *
 * The order below is load-bearing, not incidental: `supported` is checked before `hasCredential`
 * so a stale id in storage on a browser that lost its authenticator still opens, and both are
 * checked before `unlocked` so no path can report `open` on a device that cannot run a ceremony.
 */
export function gate(input: {
  supported: boolean      // this browser exposes a platform authenticator
  hasCredential: boolean  // this DEVICE has an enrolled credential id
  unlocked: boolean       // the ceremony has succeeded in this page's lifetime
}): LockState {
  if (!input.supported) return 'unavailable'
  if (!input.hasCredential) return 'unavailable'
  if (input.unlocked) return 'open'
  return 'locked'
}

/** Shown by the OS in its own prompt, never by us. See plan D-AL-8 for why the user handle is the
 *  settings row id and not an email. */
export const RP_NAME = 'Social Calendar'

/**
 * Copy. M16.0's discipline, and the sharpest case of it in the project: app-lock protects
 * NOTHING on disk. The IndexedDB read cache, the IndexedDB write queue and Cache Storage all sit
 * underneath it in plaintext (R-AL-2, R-PWA-3). Nothing here may say encrypted, secure, private,
 * protected, safe or backed up — and the two places the user actually reads say plainly that it
 * does not encrypt.
 */
export const LOCKED_TITLE = 'Locked. Unlock with your device to continue.'
export const LOCKED_NOTE = "App lock hides the screen. It doesn't encrypt what's stored on this device."
export const RETRY_COPY = "That didn't unlock. Try again."
export const RETRY_BUTTON = 'Try again'
export const UNAVAILABLE_NOTICE = "App lock isn't set up on this device."
/** R-AL-7: the notice is dismissible per device — see NOTICE_DISMISSED_KEY in appLockDevice.ts. */
export const DISMISS_NOTICE = 'Dismiss'

export const SETTINGS_LABEL = 'App lock'
export const SETTINGS_DESC = "Require your device's Face ID, fingerprint or passcode to open the app. "
  + 'It hides the screen — it does not encrypt what is stored on this device.'

/** D-AL-5's strings. Spec §5 does not name them, because it does not spell out the toggle's
 *  failure and cross-device wording; they live here so that "every string lives in appLock.ts"
 *  stays true rather than nearly true. */
export const ENROLL_FAILED = "That didn't set up app lock. Nothing changed."
export const NOT_ON_THIS_DEVICE = "App lock is on for your account, but it isn't set up on this device."
export const SET_UP_HERE = 'Set up on this device'

/** The single list the copy oracles scan. A new string that is not added here is a string no
 *  test checks for an encryption promise — so adding one and forgetting this list fails the
 *  single-source test in `appLock.test.ts`. */
export const ALL_APP_LOCK_COPY: readonly string[] = [
  LOCKED_TITLE, LOCKED_NOTE, RETRY_COPY, RETRY_BUTTON, UNAVAILABLE_NOTICE, DISMISS_NOTICE,
  SETTINGS_LABEL, SETTINGS_DESC, ENROLL_FAILED, NOT_ON_THIS_DEVICE, SET_UP_HERE,
] as const
