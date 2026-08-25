import { RP_NAME } from '@/src/domain/appLock'

/**
 * The two WebAuthn ceremonies, and nothing else. No policy, no storage.
 *
 * D-AL-1: there is no server challenge, no attestation verification and no server-side
 * credential. The challenges below are random bytes minted on this device — the field is
 * required by the API, not by this design, and there is nothing to replay-protect against on a
 * gate an attacker with the device can bypass anyway. Do not "harden" this into a server round
 * trip: that would make the code read like an authentication boundary without being one.
 *
 * Neither function ever rejects. `enroll` resolves `null` and `verify` resolves `false` on every
 * failure — cancellation, an unsupported browser, a corrupted stored id — because both of those
 * lead to a gate that OPENS (D-AL-2), and a rejection would have to be caught at every call site
 * to reach the same place.
 *
 * `rp.id` is deliberately omitted so the browser uses the current origin's effective domain. A
 * hard-coded value would break on localhost, on a preview deployment, or after a domain change.
 */

const CHALLENGE_BYTES = 32

// `Uint8Array<ArrayBuffer>`, not a bare `Uint8Array`: the bare annotation widens to
// `Uint8Array<ArrayBufferLike>`, which admits `SharedArrayBuffer` and so is NOT assignable to
// the DOM's `BufferSource`. `new Uint8Array(n)` already produces the narrow type — the
// annotation was throwing it away.
function challenge(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(CHALLENGE_BYTES)
  crypto.getRandomValues(bytes)
  return bytes
}

/** base64url -> bytes. `atob` rejects `-`/`_` and unpadded input, so both are fixed first. */
function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const raw = atob(padded)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
  return bytes
}

/**
 * Enrol this device. Returns the new credential id, or `null` if the user cancelled or it failed.
 *
 * `userId` is the settings row id and `userName` is `RP_NAME` (plan D-AL-8): no account email is
 * available client-side, and fetching one would be the round trip D-AL-3 already rejected. No
 * server ever reads this handle back — it exists because the API requires it and because the OS
 * shows it in its own prompt.
 *
 * `pubKeyCredParams` lists ES256 then RS256, the two algorithms platform authenticators actually
 * implement, most-preferred first.
 */
export async function enroll(userId: string, userName: string): Promise<string | null> {
  try {
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: challenge(),
        rp: { name: RP_NAME },
        user: { id: new TextEncoder().encode(userId), name: userName, displayName: userName },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
        timeout: 60_000,
      },
    })
    return credential === null ? null : credential.id
  } catch {
    return null
  }
}

/**
 * Run the unlock ceremony against the credential enrolled on this device.
 *
 * `allowCredentials` is pinned to that one id so the browser prompts for THIS credential rather
 * than offering an account picker, and `userVerification: 'required'` is what makes it a Face ID
 * / fingerprint / passcode prompt rather than a silent assertion.
 */
export async function verify(credentialId: string): Promise<boolean> {
  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: challenge(),
        allowCredentials: [{ type: 'public-key', id: fromBase64Url(credentialId) }],
        userVerification: 'required',
        timeout: 60_000,
      },
    })
    return assertion !== null
  } catch {
    return false
  }
}
