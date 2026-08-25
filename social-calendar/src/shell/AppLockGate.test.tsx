import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'
import { AppLockGate } from './AppLockGate'
import { useAppLockStore } from '@/src/state/appLockStore'
import { saveCredentialId, dismissNotice, readNoticeDismissed } from '@/src/data/appLockDevice'
import * as webauthn from '@/src/data/webauthn'

// Per-file, before any render: Node's broken global `localStorage` shadows jsdom's working one.
installWorkingLocalStorageIfBroken()

const CHILD = 'Ada Lovelace'

function supportPlatformAuthenticator(available: boolean): void {
  Object.defineProperty(window, 'PublicKeyCredential', {
    value: { isUserVerifyingPlatformAuthenticatorAvailable: () => Promise.resolve(available) },
    configurable: true, writable: true,
  })
}

beforeEach(() => {
  localStorage.clear()
  useAppLockStore.getState().setUnlocked(false)
})

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(window, 'PublicKeyCredential')
})

describe('no credential on this device (D-AL-2: fail open)', () => {
  it('renders the app and says app lock is not set up here', async () => {
    supportPlatformAuthenticator(true)
    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    expect(await screen.findByText(CHILD)).toBeInTheDocument()
    expect(screen.getByText("App lock isn't set up on this device.")).toBeInTheDocument()
  })

  // R-AL-7. The notice renders for every user who never enabled app lock, on every page, with
  // nothing to act on — the informative case (enabled elsewhere, not here) is already served by
  // the settings row, which also offers a fix. So it is dismissible.
  it('offers a way to dismiss the notice', async () => {
    supportPlatformAuthenticator(true)
    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)
    await screen.findByText(CHILD)

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))

    expect(screen.queryByText("App lock isn't set up on this device.")).toBeNull()
    // The app itself is untouched — this hides a chip, not a gate.
    expect(screen.getByText(CHILD)).toBeInTheDocument()
  })

  it('remembers the dismissal on this device', async () => {
    supportPlatformAuthenticator(true)
    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)
    await screen.findByText(CHILD)

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))

    expect(readNoticeDismissed()).toBe(true)
  })

  it('never shows the notice again once this device has dismissed it', async () => {
    dismissNotice()
    supportPlatformAuthenticator(true)
    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    expect(await screen.findByText(CHILD)).toBeInTheDocument()
    expect(screen.queryByText("App lock isn't set up on this device.")).toBeNull()
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
  })

  it('never runs a ceremony when there is nothing to verify', async () => {
    const verify = vi.spyOn(webauthn, 'verify')
    supportPlatformAuthenticator(true)
    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    await screen.findByText(CHILD)
    expect(verify).not.toHaveBeenCalled()
  })
})

describe('a credential, but no platform authenticator (D-AL-2: fail open)', () => {
  it('opens the app rather than stranding the user outside their own data', async () => {
    saveCredentialId('cred-abc')
    supportPlatformAuthenticator(false)
    vi.spyOn(webauthn, 'verify').mockReturnValue(new Promise<boolean>(() => {}))
    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    expect(await screen.findByText(CHILD)).toBeInTheDocument()
    expect(screen.getByText("App lock isn't set up on this device.")).toBeInTheDocument()
  })
})

describe('locked', () => {
  it('renders NO child content while the ceremony is outstanding', async () => {
    saveCredentialId('cred-abc')
    supportPlatformAuthenticator(true)
    // A ceremony that never settles — the browser prompt is on screen and the user has not acted.
    vi.spyOn(webauthn, 'verify').mockReturnValue(new Promise<boolean>(() => {}))

    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    expect(await screen.findByText('Locked. Unlock with your device to continue.')).toBeInTheDocument()
    expect(screen.queryByText(CHILD)).toBeNull()
  })

  it('says plainly that it does not encrypt what is stored (M16.0)', async () => {
    saveCredentialId('cred-abc')
    supportPlatformAuthenticator(true)
    vi.spyOn(webauthn, 'verify').mockReturnValue(new Promise<boolean>(() => {}))

    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    expect(await screen.findByText(
      "App lock hides the screen. It doesn't encrypt what's stored on this device.",
    )).toBeInTheDocument()
  })

  it('runs the ceremony on mount against the id stored on this device', async () => {
    saveCredentialId('cred-abc')
    supportPlatformAuthenticator(true)
    const verify = vi.spyOn(webauthn, 'verify').mockResolvedValue(true)

    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    await waitFor(() => { expect(verify).toHaveBeenCalledWith('cred-abc') })
  })

  it('reveals the app when the ceremony succeeds', async () => {
    saveCredentialId('cred-abc')
    supportPlatformAuthenticator(true)
    vi.spyOn(webauthn, 'verify').mockResolvedValue(true)

    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    expect(await screen.findByText(CHILD)).toBeInTheDocument()
    expect(screen.queryByText('Locked. Unlock with your device to continue.')).toBeNull()
    // Revealing is NOT the unavailable path — the notice must not appear on a real unlock.
    expect(screen.queryByText("App lock isn't set up on this device.")).toBeNull()
  })

  it('stays locked and offers a retry when the ceremony fails', async () => {
    saveCredentialId('cred-abc')
    supportPlatformAuthenticator(true)
    vi.spyOn(webauthn, 'verify').mockResolvedValue(false)

    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    expect(await screen.findByText("That didn't unlock. Try again.")).toBeInTheDocument()
    expect(screen.queryByText(CHILD)).toBeNull()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('re-runs the ceremony on retry and reveals the app when the second attempt succeeds', async () => {
    saveCredentialId('cred-abc')
    supportPlatformAuthenticator(true)
    const verify = vi.spyOn(webauthn, 'verify')
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)

    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    const retry = await screen.findByRole('button', { name: 'Try again' })
    await userEvent.click(retry)

    expect(await screen.findByText(CHILD)).toBeInTheDocument()
    expect(verify).toHaveBeenCalledTimes(2)
  })

  it('shows no retry until an attempt has actually failed', async () => {
    saveCredentialId('cred-abc')
    supportPlatformAuthenticator(true)
    vi.spyOn(webauthn, 'verify').mockReturnValue(new Promise<boolean>(() => {}))

    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    await screen.findByText('Locked. Unlock with your device to continue.')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(screen.queryByText("That didn't unlock. Try again.")).toBeNull()
  })
})

describe('the unlocked flag is page-lifetime only (D-AL-4)', () => {
  it('is already open when the store says the ceremony succeeded, without running another', async () => {
    saveCredentialId('cred-abc')
    supportPlatformAuthenticator(true)
    const verify = vi.spyOn(webauthn, 'verify')
    useAppLockStore.getState().setUnlocked(true)

    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)

    expect(await screen.findByText(CHILD)).toBeInTheDocument()
    expect(verify).not.toHaveBeenCalled()
  })

  it('writes nothing to storage — a reload re-locks', async () => {
    saveCredentialId('cred-abc')
    supportPlatformAuthenticator(true)
    vi.spyOn(webauthn, 'verify').mockResolvedValue(true)

    // Records writes by shadowing the method, NOT by reading `Object.keys(localStorage)`:
    // `installWorkingLocalStorageIfBroken` may install a MemoryStorage polyfill whose keys live
    // in a private Map, so `Object.keys` returns `[]` whatever is stored. The first version of
    // this assertion used that shape and was vacuous — it could not have failed. See
    // `src/state/appLockStore.test.ts`, where a mutation proved it.
    const writes: string[] = []
    const original = localStorage.setItem.bind(localStorage)
    Object.defineProperty(localStorage, 'setItem', {
      value: (key: string, value: string) => { writes.push(key); original(key, value) },
      configurable: true, writable: true,
    })

    render(<AppLockGate><p>{CHILD}</p></AppLockGate>)
    await screen.findByText(CHILD)

    Reflect.deleteProperty(localStorage, 'setItem')
    expect(writes).toEqual([])
  })
})

describe('what the gate wraps (spec §4)', () => {
  it('is mounted around the WHOLE (app) layout body, not just {children}', () => {
    // The nav rail and the scope bar render people's names, so a gate around `{children}` alone
    // would leak exactly what it exists to hide. This is a file-text oracle for the same reason
    // `app/routeInvariant.test.ts` is one: the alternative is rendering the layout, which pulls
    // in every shell component and its data loads.
    //
    // `node:path` + `process.cwd()`, NOT `new URL(x, import.meta.url)`: Vite statically rewrites
    // that form, and with a dynamic argument it evaluates to the string "undefined".
    const raw = readFileSync(join(process.cwd(), 'app', '(app)', 'layout.tsx'), 'utf8')
    // Comments are stripped BEFORE scanning. The layout's own comment explaining what the gate
    // wraps contains the literal `{children}`, and the first version of this oracle matched that
    // prose — reporting a position that had nothing to do with the JSX. An oracle that can be
    // satisfied by a comment is not an oracle.
    const source = raw
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    const opened = source.indexOf('<AppLockGate>')
    const navRail = source.indexOf('<NavRail')
    const children = source.indexOf('{children}')
    const closed = source.indexOf('</AppLockGate>')

    expect(opened).toBeGreaterThan(-1)
    expect(closed).toBeGreaterThan(opened)
    expect(navRail).toBeGreaterThan(opened)
    expect(navRail).toBeLessThan(closed)
    expect(children).toBeGreaterThan(opened)
    expect(children).toBeLessThan(closed)
  })
})
