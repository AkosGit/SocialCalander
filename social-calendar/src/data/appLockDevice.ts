/**
 * This device's side of app-lock: the enrolled credential id, and whether the browser can run a
 * ceremony at all. No policy (that is `src/domain/appLock.ts`) and no ceremonies (those are
 * `src/data/webauthn.ts`).
 *
 * `localStorage`, not IndexedDB: the value is one short string, and `AppLockGate` needs it
 * SYNCHRONOUSLY on mount — an async read would render children first (plan D-AL-6). The existing
 * `src/profile/sectionOpenState.ts` is the house pattern for a try/catch-wrapped storage helper,
 * and this follows it.
 *
 * R-AL-4: clearing site data clears this key, which silently disables the gate on this device.
 * That is fail-open working as designed (D-AL-2), not a defect to guard against.
 */

/** Frozen exact value. Namespaced `sc:` like `sc:sec-open:` in `sectionOpenState.ts`. */
export const CREDENTIAL_KEY = 'sc:app-lock-credential'

/**
 * The id of the credential enrolled on THIS device, or `null`.
 *
 * An empty stored string reads as `null`, not as `''`: `''` is falsy but not absent, and letting
 * it through would make `gate`'s `hasCredential` true for a credential `verify` can never match
 * — a lock with no key, which is exactly the D-AL-2 lockout.
 */
export function readCredentialId(): string | null {
  try {
    const raw = localStorage.getItem(CREDENTIAL_KEY)
    return raw === null || raw === '' ? null : raw
  } catch {
    // Private mode / storage disabled — no credential, so the gate is `unavailable` and opens.
    return null
  }
}

export function saveCredentialId(id: string): void {
  try {
    localStorage.setItem(CREDENTIAL_KEY, id)
  } catch {
    // Storage refused. The caller has already completed a ceremony; it cannot be persisted, so
    // the next load reads no credential and opens. Throwing here would break the settings page
    // for a gate that is allowed not to exist.
  }
}

export function forgetCredential(): void {
  try {
    localStorage.removeItem(CREDENTIAL_KEY)
  } catch {
    // As above — nothing to report and nothing the caller could do.
  }
}

/**
 * R-AL-7's dismissal. The `unavailable` notice renders for anyone whose device holds no
 * credential — which includes every user who never enabled app lock at all — so without this it
 * is a permanent chip advertising a feature the reader did not ask for.
 *
 * Its own key, deliberately NOT folded into the credential key: the two answer different
 * questions, and a combined value would make "dismissed" and "enrolled" impossible to change
 * independently.
 *
 * Living in `localStorage` beside the credential has one consequence worth stating rather than
 * discovering: clearing site data takes BOTH, so the notice returns. That is correct. R-AL-4
 * says a site-data clear silently disables the gate, and the one moment a user genuinely needs
 * telling is the moment their gate stopped existing without their asking.
 */
export const NOTICE_DISMISSED_KEY = 'sc:app-lock-notice-dismissed'

/** Whether this device has dismissed the `unavailable` notice. Storage failures read as `false` —
 *  the notice is shown rather than silently suppressed, matching D-AL-2's bias toward telling. */
export function readNoticeDismissed(): boolean {
  try {
    return localStorage.getItem(NOTICE_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissNotice(): void {
  try {
    localStorage.setItem(NOTICE_DISMISSED_KEY, '1')
  } catch {
    // Storage refused. The notice reappears next load — an annoyance, not a failure, and
    // throwing here would break the gate that is only trying to render a chip.
  }
}

/**
 * Whether this browser exposes a user-verifying PLATFORM authenticator — Face ID, Touch ID,
 * Windows Hello or the device passcode. A roaming security key is not what app-lock is for.
 *
 * Every failure resolves `false` rather than rejecting: `false` means `unavailable`, which opens
 * the app (D-AL-2). A rejection would have to be caught by every caller to reach the same place.
 */
export async function isSupported(): Promise<boolean> {
  try {
    const api = (window as unknown as {
      PublicKeyCredential?: { isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean> }
    }).PublicKeyCredential
    if (api === undefined || typeof api.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false
    return await api.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}
