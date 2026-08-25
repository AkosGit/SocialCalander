import { describe, it, expect, vi, afterEach } from 'vitest'
import { enroll, verify } from './webauthn'
import { RP_NAME } from '@/src/domain/appLock'

// jsdom leaves `navigator.credentials` undefined (measured). It is installed with
// Object.defineProperty, NEVER a second `vi.spyOn` on one method — a second spy on the same
// method recurses infinitely (handoff §8).
function installCredentials(impl: Partial<CredentialsContainer>): void {
  Object.defineProperty(navigator, 'credentials', { value: impl, configurable: true, writable: true })
}

afterEach(() => { Reflect.deleteProperty(navigator, 'credentials') })

describe('enroll', () => {
  it('returns the new credential id', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'cred-new' })
    installCredentials({ create })
    await expect(enroll('settings-1', RP_NAME)).resolves.toBe('cred-new')
  })

  it('asks for a PLATFORM authenticator with user verification required', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'cred-new' })
    installCredentials({ create })
    await enroll('settings-1', RP_NAME)

    const options = create.mock.calls[0][0].publicKey
    expect(options.authenticatorSelection).toEqual({
      authenticatorAttachment: 'platform',
      userVerification: 'required',
    })
  })

  it('names the relying party and carries the user handle it was given', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'cred-new' })
    installCredentials({ create })
    await enroll('settings-1', RP_NAME)

    const options = create.mock.calls[0][0].publicKey
    expect(options.rp).toEqual({ name: 'Social Calendar' })
    expect(options.user.name).toBe('Social Calendar')
    expect(options.user.displayName).toBe('Social Calendar')
    expect(new TextDecoder().decode(options.user.id)).toBe('settings-1')
  })

  it('sends a fresh 32-byte random challenge each time, never a constant', async () => {
    // Not replay protection — D-AL-1 says there is nothing to replay-protect against. The field
    // is required by the API. This test exists so a mutation to a hard-coded challenge is caught.
    const create = vi.fn().mockResolvedValue({ id: 'cred-new' })
    installCredentials({ create })
    await enroll('settings-1', RP_NAME)
    await enroll('settings-1', RP_NAME)

    const first = create.mock.calls[0][0].publicKey.challenge as Uint8Array
    const second = create.mock.calls[1][0].publicKey.challenge as Uint8Array
    expect(first.byteLength).toBe(32)
    expect(second.byteLength).toBe(32)
    expect(Array.from(first)).not.toEqual(Array.from(second))
    expect(Array.from(first).some((b) => b !== 0)).toBe(true)
  })

  it('returns null when the user cancels — a rejected create is not an app error', async () => {
    installCredentials({ create: vi.fn().mockRejectedValue(new DOMException('cancelled', 'NotAllowedError')) })
    await expect(enroll('settings-1', RP_NAME)).resolves.toBeNull()
  })

  it('returns null when create resolves null', async () => {
    installCredentials({ create: vi.fn().mockResolvedValue(null) })
    await expect(enroll('settings-1', RP_NAME)).resolves.toBeNull()
  })

  it('returns null when the browser has no credentials API at all', async () => {
    await expect(enroll('settings-1', RP_NAME)).resolves.toBeNull()
  })
})

describe('verify', () => {
  it('is true when the assertion resolves', async () => {
    installCredentials({ get: vi.fn().mockResolvedValue({ id: 'cred-abc' }) })
    await expect(verify('cred-abc')).resolves.toBe(true)
  })

  it('pins allowCredentials to the one enrolled id, decoded from base64url', async () => {
    const get = vi.fn().mockResolvedValue({ id: 'cred-abc' })
    installCredentials({ get })
    // 'YWJj' is base64url for 'abc' — a value whose decoding is checkable by hand.
    await verify('YWJj')

    const options = get.mock.calls[0][0].publicKey
    expect(options.allowCredentials).toHaveLength(1)
    expect(options.allowCredentials[0].type).toBe('public-key')
    expect(new TextDecoder().decode(options.allowCredentials[0].id)).toBe('abc')
    expect(options.userVerification).toBe('required')
  })

  it('decodes base64url, not plain base64 — - and _ are not + and /', async () => {
    const get = vi.fn().mockResolvedValue({ id: 'x' })
    installCredentials({ get })
    // '-_8' is base64url; padded it decodes to bytes fb ff. Plain atob would throw on '-'.
    await verify('-_8')
    const bytes = get.mock.calls[0][0].publicKey.allowCredentials[0].id as Uint8Array
    expect(Array.from(bytes)).toEqual([251, 255])
  })

  it('sends a fresh 32-byte challenge', async () => {
    const get = vi.fn().mockResolvedValue({ id: 'cred-abc' })
    installCredentials({ get })
    await verify('YWJj')
    await verify('YWJj')
    const first = get.mock.calls[0][0].publicKey.challenge as Uint8Array
    const second = get.mock.calls[1][0].publicKey.challenge as Uint8Array
    expect(first.byteLength).toBe(32)
    expect(Array.from(first)).not.toEqual(Array.from(second))
  })

  it('is false when the ceremony is cancelled or fails', async () => {
    installCredentials({ get: vi.fn().mockRejectedValue(new DOMException('cancelled', 'NotAllowedError')) })
    await expect(verify('YWJj')).resolves.toBe(false)
  })

  it('is false when get resolves null', async () => {
    installCredentials({ get: vi.fn().mockResolvedValue(null) })
    await expect(verify('YWJj')).resolves.toBe(false)
  })

  it('is false — never a rejection — when the stored id is not decodable', async () => {
    // A corrupted id must open the app, not crash it (D-AL-2).
    installCredentials({ get: vi.fn().mockResolvedValue({ id: 'x' }) })
    await expect(verify('!!!not base64!!!')).resolves.toBe(false)
  })

  it('is false when the browser has no credentials API at all', async () => {
    await expect(verify('YWJj')).resolves.toBe(false)
  })
})
