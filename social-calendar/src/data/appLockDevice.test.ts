import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'
import {
  readCredentialId, saveCredentialId, forgetCredential, isSupported, CREDENTIAL_KEY,
  readNoticeDismissed, dismissNotice, NOTICE_DISMISSED_KEY,
} from './appLockDevice'

// Node ships an experimental global `localStorage` that is a non-functional stub and SHADOWS
// jsdom's working one. This helper is deliberately NOT global — it must be called once per file,
// before anything touches storage.
installWorkingLocalStorageIfBroken()

beforeEach(() => { localStorage.clear() })

afterEach(() => {
  // jsdom leaves `window.PublicKeyCredential` undefined (measured). Any test that installs one
  // must remove it, or a later test in this file inherits it.
  Reflect.deleteProperty(window, 'PublicKeyCredential')
})

describe('the dismissed state of the unavailable notice (R-AL-7)', () => {
  it('uses its own frozen storage key, separate from the credential', () => {
    expect(NOTICE_DISMISSED_KEY).toBe('sc:app-lock-notice-dismissed')
    expect(NOTICE_DISMISSED_KEY).not.toBe(CREDENTIAL_KEY)
  })

  it('reads false when nothing was ever dismissed', () => {
    expect(readNoticeDismissed()).toBe(false)
  })

  it('round-trips a dismissal', () => {
    dismissNotice()
    expect(readNoticeDismissed()).toBe(true)
  })

  // Not `Object.keys(localStorage)` — the repo's polyfill is backed by a private #store Map, so
  // that returns [] whatever is stored and the assertion cannot fail. Shadowing `setItem` works
  // on the polyfill and on jsdom's real Storage alike, because on each the method lives on a
  // prototype.
  it('actually writes to storage, observed at the call rather than inferred from the container', () => {
    const writes: [string, string][] = []
    const real = localStorage.setItem.bind(localStorage)
    Object.defineProperty(localStorage, 'setItem', {
      value: (k: string, v: string) => { writes.push([k, v]); real(k, v) },
      configurable: true, writable: true,
    })
    try {
      dismissNotice()
    } finally {
      Reflect.deleteProperty(localStorage, 'setItem')
    }
    expect(writes).toEqual([[NOTICE_DISMISSED_KEY, '1']])
  })

  it('reads false when storage throws, so a private-mode device still sees the notice', () => {
    const real = localStorage.getItem.bind(localStorage)
    Object.defineProperty(localStorage, 'getItem', {
      value: () => { throw new Error('denied') }, configurable: true, writable: true,
    })
    try {
      expect(readNoticeDismissed()).toBe(false)
    } finally {
      Object.defineProperty(localStorage, 'getItem', { value: real, configurable: true, writable: true })
    }
  })

  it('swallows a refused write rather than breaking the gate that renders the notice', () => {
    Object.defineProperty(localStorage, 'setItem', {
      value: () => { throw new Error('quota') }, configurable: true, writable: true,
    })
    try {
      expect(() => { dismissNotice() }).not.toThrow()
    } finally {
      Reflect.deleteProperty(localStorage, 'setItem')
    }
  })

  // R-AL-4 says clearing site data silently disables the gate. The dismissal lives beside the
  // credential, so a clear takes BOTH — and the notice returning is correct: the user's gate just
  // went away without telling them.
  it('comes back after a storage clear, alongside the credential it sits beside', () => {
    saveCredentialId('cred-abc')
    dismissNotice()
    localStorage.clear()
    expect(readNoticeDismissed()).toBe(false)
    expect(readCredentialId()).toBeNull()
  })
})

describe('the credential id on this device', () => {
  it('uses one frozen storage key', () => {
    expect(CREDENTIAL_KEY).toBe('sc:app-lock-credential')
  })

  it('round-trips a saved id', () => {
    saveCredentialId('cred-abc')
    expect(readCredentialId()).toBe('cred-abc')
    expect(localStorage.getItem('sc:app-lock-credential')).toBe('cred-abc')
  })

  it('reads null when nothing was ever saved', () => {
    expect(readCredentialId()).toBeNull()
  })

  it('reads null for a stored empty string rather than reporting an enrolled credential', () => {
    // '' is falsy but is NOT absent. Returning it would make `hasCredential` true for a
    // credential `verify` can never match — a lock with no key, which is the D-AL-2 failure.
    localStorage.setItem('sc:app-lock-credential', '')
    expect(readCredentialId()).toBeNull()
  })

  it('forgets a saved id', () => {
    saveCredentialId('cred-abc')
    forgetCredential()
    expect(readCredentialId()).toBeNull()
    expect(localStorage.getItem('sc:app-lock-credential')).toBeNull()
  })

  it('is a no-op to forget when nothing is stored', () => {
    expect(() => { forgetCredential() }).not.toThrow()
    expect(readCredentialId()).toBeNull()
  })
})

describe('a localStorage that throws (Safari private mode)', () => {
  function breakStorage(): void {
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem() { throw new DOMException('denied') },
        setItem() { throw new DOMException('denied') },
        removeItem() { throw new DOMException('denied') },
        clear() { throw new DOMException('denied') },
      },
      configurable: true, writable: true,
    })
  }

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'localStorage')
    installWorkingLocalStorageIfBroken()
  })

  it('degrades to "no credential" rather than throwing', () => {
    breakStorage()
    expect(readCredentialId()).toBeNull()
  })

  it('swallows a refused save — the caller is not handed a broken app', () => {
    breakStorage()
    expect(() => { saveCredentialId('cred-abc') }).not.toThrow()
  })

  it('swallows a refused forget', () => {
    breakStorage()
    expect(() => { forgetCredential() }).not.toThrow()
  })
})

describe('the platform-authenticator probe', () => {
  it('is false when the browser has no PublicKeyCredential at all (jsdom default)', async () => {
    await expect(isSupported()).resolves.toBe(false)
  })

  it('is true when the browser reports a user-verifying platform authenticator', async () => {
    Object.defineProperty(window, 'PublicKeyCredential', {
      value: { isUserVerifyingPlatformAuthenticatorAvailable: () => Promise.resolve(true) },
      configurable: true, writable: true,
    })
    await expect(isSupported()).resolves.toBe(true)
  })

  it('is false when the browser has the API but no platform authenticator', async () => {
    Object.defineProperty(window, 'PublicKeyCredential', {
      value: { isUserVerifyingPlatformAuthenticatorAvailable: () => Promise.resolve(false) },
      configurable: true, writable: true,
    })
    await expect(isSupported()).resolves.toBe(false)
  })

  it('is false — never a rejection — when the probe itself throws (D-AL-2: fail open)', async () => {
    Object.defineProperty(window, 'PublicKeyCredential', {
      value: { isUserVerifyingPlatformAuthenticatorAvailable: () => Promise.reject(new Error('nope')) },
      configurable: true, writable: true,
    })
    await expect(isSupported()).resolves.toBe(false)
  })

  it('is false when PublicKeyCredential exists without the probe method', async () => {
    Object.defineProperty(window, 'PublicKeyCredential', { value: {}, configurable: true, writable: true })
    await expect(isSupported()).resolves.toBe(false)
  })
})
