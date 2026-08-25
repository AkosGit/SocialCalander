import { describe, it, expect } from 'vitest'
import {
  gate, RP_NAME, LOCKED_TITLE, LOCKED_NOTE, RETRY_COPY, RETRY_BUTTON, UNAVAILABLE_NOTICE,
  SETTINGS_LABEL, SETTINGS_DESC, ENROLL_FAILED, NOT_ON_THIS_DEVICE, SET_UP_HERE,
  ALL_APP_LOCK_COPY, DISMISS_NOTICE,
} from './appLock'

// Spec D-AL-1/D-AL-2/D-AL-3. `gate` takes NO settings, on purpose: a settings-driven gate needs
// a loader before it can decide, has no answer on a cold cache offline, and would let one
// device's `appLock: true` lock out a device that never enrolled.

describe('gate — the four inputs, one at a time', () => {
  it('is unavailable when the browser has no platform authenticator', () => {
    expect(gate({ supported: false, hasCredential: true, unlocked: false })).toBe('unavailable')
  })

  it('is unavailable when this device has no enrolled credential', () => {
    expect(gate({ supported: true, hasCredential: false, unlocked: false })).toBe('unavailable')
  })

  it('is open once the ceremony has succeeded in this page lifetime', () => {
    expect(gate({ supported: true, hasCredential: true, unlocked: true })).toBe('open')
  })

  it('is locked with support and a credential and no successful ceremony yet', () => {
    expect(gate({ supported: true, hasCredential: true, unlocked: false })).toBe('locked')
  })
})

describe('gate — precedence between the inputs', () => {
  // These are the mutation-killing cases: reorder the three checks in `gate` and one of them
  // goes red. A test that only covered the four rows above would survive a reordering.
  it('no support beats an enrolled credential', () => {
    expect(gate({ supported: false, hasCredential: true, unlocked: false })).toBe('unavailable')
  })

  it('no support beats an already-successful ceremony — never reports open on a device that cannot run one', () => {
    expect(gate({ supported: false, hasCredential: true, unlocked: true })).toBe('unavailable')
  })

  it('a missing credential beats an already-successful ceremony', () => {
    expect(gate({ supported: true, hasCredential: false, unlocked: true })).toBe('unavailable')
  })

  it('fails OPEN on every unavailable path, never locked (D-AL-2)', () => {
    for (const unlocked of [true, false]) {
      expect(gate({ supported: false, hasCredential: false, unlocked })).toBe('unavailable')
      expect(gate({ supported: false, hasCredential: true, unlocked })).toBe('unavailable')
      expect(gate({ supported: true, hasCredential: false, unlocked })).toBe('unavailable')
    }
  })

  it('returns locked for exactly one of the eight input combinations', () => {
    const locked: string[] = []
    for (const supported of [true, false]) {
      for (const hasCredential of [true, false]) {
        for (const unlocked of [true, false]) {
          if (gate({ supported, hasCredential, unlocked }) === 'locked') {
            locked.push(`${supported}/${hasCredential}/${unlocked}`)
          }
        }
      }
    }
    expect(locked).toEqual(['true/true/false'])
  })
})

describe('copy (spec §5, M16.0 discipline)', () => {
  it('single-sources every user-facing string through ALL_APP_LOCK_COPY', () => {
    expect([...ALL_APP_LOCK_COPY].sort()).toEqual([
      DISMISS_NOTICE, ENROLL_FAILED, LOCKED_NOTE, LOCKED_TITLE, NOT_ON_THIS_DEVICE,
      RETRY_BUTTON, RETRY_COPY, SETTINGS_DESC, SETTINGS_LABEL, SET_UP_HERE, UNAVAILABLE_NOTICE,
    ].sort())
  })

  it('never claims the data is encrypted, secure, private or protected', () => {
    for (const line of ALL_APP_LOCK_COPY) {
      expect(line).not.toMatch(/\bsecure(d|ly)?\b/i)
      expect(line).not.toMatch(/\bprivate\b|\bprivacy\b/i)
      expect(line).not.toMatch(/\bprotect(s|ed|ing|ion)?\b/i)
      expect(line).not.toMatch(/\bencrypted\b/i)
      expect(line).not.toMatch(/\bsafe\b|\bbacked up\b/i)
    }
  })

  it('states plainly, in both places the user can read it, that app lock does not encrypt', () => {
    expect(LOCKED_NOTE).toMatch(/doesn't encrypt what's stored on this device/)
    expect(SETTINGS_DESC).toMatch(/does not encrypt what is stored on this device/)
  })

  it('uses the spec §5 strings verbatim', () => {
    expect(LOCKED_TITLE).toBe('Locked. Unlock with your device to continue.')
    expect(LOCKED_NOTE).toBe("App lock hides the screen. It doesn't encrypt what's stored on this device.")
    expect(RETRY_COPY).toBe("That didn't unlock. Try again.")
    expect(UNAVAILABLE_NOTICE).toBe("App lock isn't set up on this device.")
    expect(SETTINGS_LABEL).toBe('App lock')
    expect(SETTINGS_DESC).toBe(
      "Require your device's Face ID, fingerprint or passcode to open the app. "
      + 'It hides the screen — it does not encrypt what is stored on this device.',
    )
  })

  it('carries the strings spec §5 did not name but D-AL-5 requires', () => {
    expect(ENROLL_FAILED).toBe("That didn't set up app lock. Nothing changed.")
    expect(NOT_ON_THIS_DEVICE).toBe("App lock is on for your account, but it isn't set up on this device.")
    expect(SET_UP_HERE).toBe('Set up on this device')
    expect(RETRY_BUTTON).toBe('Try again')
    // R-AL-7's dismiss affordance. A plain word, not a bare glyph: it is the button's accessible
    // name, and the notice is already the smallest thing on the screen.
    expect(DISMISS_NOTICE).toBe('Dismiss')
  })

  it('names the relying party for the OS prompt', () => {
    expect(RP_NAME).toBe('Social Calendar')
  })
})
