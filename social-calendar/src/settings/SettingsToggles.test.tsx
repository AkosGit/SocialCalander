import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SettingsToggles } from './SettingsToggles'
import type { SettingsDoc } from '@/src/data/schema'
import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'
import * as webauthn from '@/src/data/webauthn'
import { readCredentialId, saveCredentialId } from '@/src/data/appLockDevice'
import { useAppLockStore } from '@/src/state/appLockStore'

// Per-file, before any render: Node's broken global `localStorage` shadows jsdom's working one.
// The App lock row reads the device's credential through it.
installWorkingLocalStorageIfBroken()

beforeEach(() => { localStorage.clear(); useAppLockStore.getState().setUnlocked(false) })
afterEach(() => { vi.restoreAllMocks() })

// M14 T7 (D-M14-2, D-M14-3, D-M14-4): four toggle rows — TWO live (hideSensitive, ai), through
// ONE action (setPrivacySettings, injected as onSetPrivacy), and TWO disclosed, non-interactive
// rows (appLock, e2eSync) that carry their own copy and NO toggle control. `src/settings/**`
// carries no coverage gate (N9) — every oracle here is a mutation-proven behavioural assertion.

function makeSettings(overrides: Partial<SettingsDoc> = {}): SettingsDoc {
  return {
    $id: 'settings-1',
    appLock: true,
    e2eSync: true,
    hideSensitive: true,
    ai: false,
    userTimezone: 'Europe/Vienna',
    digestDay: 'Sunday',
    digestTime: '18:00',
    digestDates: true,
    digestOverdue: true,
    digestLife: true,
    digestThreads: true,
    ...overrides,
  }
}

describe('SettingsToggles', () => {
  // M16.0 (M15 encryption CANCELLED): the settings panel must promise no encryption. A
  // "coming with encryption" row is a lie no other test catches — it asserts what IS shown,
  // never the absence of a false promise. Scanning the whole rendered subtree (not one label)
  // is what makes re-adding any encryption row anywhere fail this.
  //
  // M16 sub-project 3 STRENGTHENED this from `not.toMatch(/encrypt/i)`. The rule is "make no
  // encryption promise", not "never say the word": app-lock's copy has to state plainly that it
  // does NOT encrypt (spec §5), which the old blanket ban forbade. So every sentence mentioning
  // encryption must now be a DENIAL — strictly harder to satisfy accidentally than the old form,
  // because a positive claim now fails whether or not the word "encrypted" appears.
  it('makes no encryption promise anywhere in the panel — every mention is a denial (M16.0)', () => {
    const { container } = render(<SettingsToggles settings={makeSettings()} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)
    const text = container.textContent ?? ''
    const mentions = [...text.matchAll(/[^.]*encrypt[^.]*\./gi)].map((m) => m[0])
    expect(mentions.length).toBeGreaterThan(0)
    for (const mention of mentions) {
      expect(mention).toMatch(/does not encrypt|doesn't encrypt/i)
    }
    expect(text).not.toMatch(/end-to-end/i)
    expect(text).not.toMatch(/\bencrypted\b/i)
  })

  it('renders three rows: App lock, Hide sensitive sections, AI processing (opt-in) — no E2E row (M16.0)', () => {
    render(<SettingsToggles settings={makeSettings()} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)
    expect(screen.getByText('App lock')).toBeInTheDocument()
    expect(screen.getByText('Hide sensitive sections')).toBeInTheDocument()
    expect(screen.getByText('AI processing (opt-in)')).toBeInTheDocument()
    expect(screen.queryByText('End-to-end encrypted sync')).toBeNull()
  })

  // M16 sub-project 3 (D-AL-5): App lock is LIVE. This replaces three M14/M16.0 assertions that
  // described the INERT row — its "Coming with the installable app" note, its absence of a
  // switch, and the `data-testid="inert-row"` count. All three are gone because the row genuinely
  // changed, not because they were in the way. Pinning the count AND the order is still the
  // mutation guard, now against dropping a row rather than against making one interactive.
  it('renders exactly THREE interactive switches — App lock is live from M16 (D-AL-5)', () => {
    render(<SettingsToggles settings={makeSettings()} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)
    const switches = screen.getAllByRole('switch')
    expect(switches).toHaveLength(3)
    expect(switches.map((s) => s.getAttribute('aria-label'))).toEqual([
      'App lock', 'Hide sensitive sections', 'AI processing (opt-in)',
    ])
  })

  it('carries no inert row and no "coming with" promise anywhere', () => {
    const { container } = render(<SettingsToggles settings={makeSettings()} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)
    expect(screen.queryAllByTestId('inert-row')).toHaveLength(0)
    expect(container.textContent ?? '').not.toMatch(/coming with/i)
  })

  // D-M13-16 shape 2 (differing members): hideSensitive=true, ai=false — DIFFERENT values, so a
  // swap between the two live toggles' checked state or their patch field is independently
  // observable, killing both "swap the two live toggles' values" and "write only one of the two
  // live toggles".
  it('the two live switches reflect settings.hideSensitive and settings.ai INDEPENDENTLY', () => {
    render(<SettingsToggles settings={makeSettings({ hideSensitive: true, ai: false })} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)
    const hideSwitch = screen.getByRole('switch', { name: 'Hide sensitive sections' })
    const aiSwitch = screen.getByRole('switch', { name: 'AI processing (opt-in)' })
    expect(hideSwitch).toHaveAttribute('aria-checked', 'true')
    expect(aiSwitch).toHaveAttribute('aria-checked', 'false')
  })

  it('clicking the Hide sensitive switch calls onSetPrivacy with EXACTLY { hideSensitive: false }, not touching ai', async () => {
    const user = userEvent.setup()
    const onSetPrivacy = vi.fn().mockResolvedValue({ settings: makeSettings({ hideSensitive: false, ai: false }) })
    render(<SettingsToggles settings={makeSettings({ hideSensitive: true, ai: false })} onSetPrivacy={onSetPrivacy} onSettingsChange={vi.fn()} />)

    await user.click(screen.getByRole('switch', { name: 'Hide sensitive sections' }))

    expect(onSetPrivacy).toHaveBeenCalledTimes(1)
    expect(onSetPrivacy).toHaveBeenCalledWith({ hideSensitive: false })
  })

  it('clicking the AI switch calls onSetPrivacy with EXACTLY { ai: true }, not touching hideSensitive', async () => {
    const user = userEvent.setup()
    const onSetPrivacy = vi.fn().mockResolvedValue({ settings: makeSettings({ hideSensitive: true, ai: true }) })
    render(<SettingsToggles settings={makeSettings({ hideSensitive: true, ai: false })} onSetPrivacy={onSetPrivacy} onSettingsChange={vi.fn()} />)

    await user.click(screen.getByRole('switch', { name: 'AI processing (opt-in)' }))

    expect(onSetPrivacy).toHaveBeenCalledTimes(1)
    expect(onSetPrivacy).toHaveBeenCalledWith({ ai: true })
  })

  it('renders from the SERVER response, not a locally-constructed optimistic guess', async () => {
    const user = userEvent.setup()
    // A locally-constructed guess would be { ...settings, ai: true }. The server instead commits
    // hideSensitive: false too (a second field) — if the component rendered the local guess this
    // assertion would see the original hideSensitive value and fail.
    const serverSettings = makeSettings({ hideSensitive: false, ai: true })
    const onSetPrivacy = vi.fn().mockResolvedValue({ settings: serverSettings })
    const onSettingsChange = vi.fn()
    render(<SettingsToggles settings={makeSettings({ hideSensitive: true, ai: false })} onSetPrivacy={onSetPrivacy} onSettingsChange={onSettingsChange} />)

    await user.click(screen.getByRole('switch', { name: 'AI processing (opt-in)' }))

    await waitFor(() => expect(onSettingsChange).toHaveBeenCalledTimes(1))
    expect(onSettingsChange).toHaveBeenCalledWith(serverSettings)
  })

  it('shows the error and does not call onSettingsChange when onSetPrivacy resolves an error', async () => {
    const user = userEvent.setup()
    const onSetPrivacy = vi.fn().mockResolvedValue({ error: 'Your account settings are missing, so this setting could not be changed.' })
    const onSettingsChange = vi.fn()
    render(<SettingsToggles settings={makeSettings()} onSetPrivacy={onSetPrivacy} onSettingsChange={onSettingsChange} />)

    await user.click(screen.getByRole('switch', { name: 'AI processing (opt-in)' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Your account settings are missing, so this setting could not be changed.'))
    expect(onSettingsChange).not.toHaveBeenCalled()
  })
})

describe('App lock, live (D-AL-5)', () => {
  it('enrols FIRST and writes appLock: true only after the ceremony succeeds', async () => {
    const enroll = vi.spyOn(webauthn, 'enroll').mockResolvedValue('cred-new')
    const onSetPrivacy = vi.fn().mockResolvedValue({ settings: makeSettings({ appLock: true }) })
    render(<SettingsToggles settings={makeSettings({ appLock: false })} onSetPrivacy={onSetPrivacy} onSettingsChange={vi.fn()} />)

    await userEvent.click(screen.getByRole('switch', { name: 'App lock' }))

    await waitFor(() => { expect(onSetPrivacy).toHaveBeenCalledWith({ appLock: true }) })
    expect(enroll).toHaveBeenCalledWith('settings-1', 'Social Calendar')
    expect(readCredentialId()).toBe('cred-new')
  })

  it('does NOT call the action when the ceremony is cancelled — enabling a lock nothing can satisfy is the D-AL-2 failure in slow motion', async () => {
    vi.spyOn(webauthn, 'enroll').mockResolvedValue(null)
    const onSetPrivacy = vi.fn()
    render(<SettingsToggles settings={makeSettings({ appLock: false })} onSetPrivacy={onSetPrivacy} onSettingsChange={vi.fn()} />)

    await userEvent.click(screen.getByRole('switch', { name: 'App lock' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("That didn't set up app lock. Nothing changed.")
    expect(onSetPrivacy).not.toHaveBeenCalled()
    expect(readCredentialId()).toBeNull()
  })

  it('leaves the switch off after a cancelled ceremony', async () => {
    vi.spyOn(webauthn, 'enroll').mockResolvedValue(null)
    render(<SettingsToggles settings={makeSettings({ appLock: false })} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)

    await userEvent.click(screen.getByRole('switch', { name: 'App lock' }))

    await screen.findByRole('alert')
    expect(screen.getByRole('switch', { name: 'App lock' })).toHaveAttribute('aria-checked', 'false')
  })

  it('disabling forgets the local credential and needs NO ceremony', async () => {
    saveCredentialId('cred-abc')
    const enroll = vi.spyOn(webauthn, 'enroll')
    const onSetPrivacy = vi.fn().mockResolvedValue({ settings: makeSettings({ appLock: false }) })
    render(<SettingsToggles settings={makeSettings({ appLock: true })} onSetPrivacy={onSetPrivacy} onSettingsChange={vi.fn()} />)

    await userEvent.click(screen.getByRole('switch', { name: 'App lock' }))

    await waitFor(() => { expect(onSetPrivacy).toHaveBeenCalledWith({ appLock: false }) })
    expect(readCredentialId()).toBeNull()
    // Whoever is looking at the switch is already past the gate; demanding a ceremony to leave
    // protects nothing while adding a path to being stuck.
    expect(enroll).not.toHaveBeenCalled()
  })

  it('says so, in one sentence, when the account wants app lock but this device has no credential', async () => {
    render(<SettingsToggles settings={makeSettings({ appLock: true })} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)

    expect(await screen.findByText(
      "App lock is on for your account, but it isn't set up on this device.",
    )).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set up on this device' })).toBeInTheDocument()
  })

  it('does not say that when this device already holds a credential', async () => {
    saveCredentialId('cred-abc')
    render(<SettingsToggles settings={makeSettings({ appLock: true })} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)

    await waitFor(() => {
      expect(screen.queryByText("App lock is on for your account, but it isn't set up on this device.")).toBeNull()
    })
  })

  it('does not say that when the account does not want app lock', async () => {
    render(<SettingsToggles settings={makeSettings({ appLock: false })} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)

    await waitFor(() => {
      expect(screen.queryByText("App lock is on for your account, but it isn't set up on this device.")).toBeNull()
    })
  })

  it('sets the credential up on this device without a second write to the already-true flag', async () => {
    vi.spyOn(webauthn, 'enroll').mockResolvedValue('cred-new')
    const onSetPrivacy = vi.fn()
    render(<SettingsToggles settings={makeSettings({ appLock: true })} onSetPrivacy={onSetPrivacy} onSettingsChange={vi.fn()} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Set up on this device' }))

    await waitFor(() => { expect(readCredentialId()).toBe('cred-new') })
    expect(onSetPrivacy).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Set up on this device' })).toBeNull()
  })

  // A successful enrolment IS a user-verifying ceremony — the user just proved presence. Without
  // this, `hasCredential` flips true while `unlocked` is still false, so the very next thing that
  // re-renders `AppLockGate` (a navigation, any zustand update) would slam the lock screen into
  // the face of the person who just switched app lock on. D-AL-4 still holds: `unlocked` lives in
  // memory only, so the next reload re-locks exactly as specified.
  it('counts a successful enrolment as this page lifetime\'s unlock, so the gate does not slam shut mid-session', async () => {
    vi.spyOn(webauthn, 'enroll').mockResolvedValue('cred-new')
    const onSetPrivacy = vi.fn().mockResolvedValue({ settings: makeSettings({ appLock: true }) })
    render(<SettingsToggles settings={makeSettings({ appLock: false })} onSetPrivacy={onSetPrivacy} onSettingsChange={vi.fn()} />)

    expect(useAppLockStore.getState().unlocked).toBe(false)
    await userEvent.click(screen.getByRole('switch', { name: 'App lock' }))

    await waitFor(() => { expect(useAppLockStore.getState().unlocked).toBe(true) })
  })

  it('does the same for a per-device enrolment', async () => {
    vi.spyOn(webauthn, 'enroll').mockResolvedValue('cred-new')
    render(<SettingsToggles settings={makeSettings({ appLock: true })} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Set up on this device' }))

    await waitFor(() => { expect(useAppLockStore.getState().unlocked).toBe(true) })
  })

  it('does NOT count a cancelled ceremony as an unlock', async () => {
    vi.spyOn(webauthn, 'enroll').mockResolvedValue(null)
    render(<SettingsToggles settings={makeSettings({ appLock: false })} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)

    await userEvent.click(screen.getByRole('switch', { name: 'App lock' }))

    await screen.findByRole('alert')
    expect(useAppLockStore.getState().unlocked).toBe(false)
  })

  it('shows the App lock description from appLock.ts, not a second copy of it', () => {
    render(<SettingsToggles settings={makeSettings()} onSetPrivacy={vi.fn()} onSettingsChange={vi.fn()} />)
    expect(screen.getByText(
      "Require your device's Face ID, fingerprint or passcode to open the app. "
      + 'It hides the screen — it does not encrypt what is stored on this device.',
    )).toBeInTheDocument()
  })
})
