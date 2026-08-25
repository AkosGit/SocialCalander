// M14 T7 (D-M14-2, D-M14-4, §15.1), amended M16.0, made LIVE by M16 sub-project 3: three toggle
// rows, all three live now. `hideSensitive` and `ai` are written through ONE action
// (setPrivacySettings, injected here as `onSetPrivacy`), mirroring DigestConfig's
// controlled/re-render-from-server shape (D-M11-7) one level down.
//
// `appLock` funnels through the SAME action but runs a WebAuthn enrolment ceremony FIRST
// (D-AL-5): enabling writes `appLock: true` only if the ceremony succeeded, because enabling a
// lock nothing on this device can satisfy is the D-AL-2 lockout in slow motion. Disabling writes
// `false`, forgets the local credential, and requires NO ceremony — whoever is looking at the
// switch is already past the gate, so demanding one protects nothing while adding a path to being
// stuck. The stored flag records the PREFERENCE only; the gate itself keys on this device's
// credential (D-AL-3), which is why `appLock: true` from another device cannot lock this one out.
//
// The former inert App lock row (its "Coming with the installable app" note) is gone — M16
// delivered what it promised. The former e2eSync row was removed in M16.0 when M15 (encryption)
// was cancelled.
//
// Every user-facing string here comes from `@/src/domain/appLock` — spec §5's rule that app-lock
// copy is single-sourced, the way `queuePolicy.ts` single-sources the queue's.
//
// Client Component: owns `pending`/`error` and every switch's click handler, plus the
// browser-only `localStorage` read behind `readCredentialId`, so per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers … Browser-only APIs. E.g.
// localStorage, window") this needs 'use client' — same rationale as DigestConfig.tsx.
'use client'

import { useState, useSyncExternalStore } from 'react'
import { tokens } from '@/src/design/tokens'
import { Toggle } from '@/src/ui/Toggle'
import type { SettingsDoc } from '@/src/data/schema'
import type { SettingsPatch } from '@/src/data/repositories/settingsRepo'
import {
  RP_NAME, SETTINGS_LABEL, SETTINGS_DESC, ENROLL_FAILED, NOT_ON_THIS_DEVICE, SET_UP_HERE,
} from '@/src/domain/appLock'
import { enroll } from '@/src/data/webauthn'
import { readCredentialId, saveCredentialId, forgetCredential } from '@/src/data/appLockDevice'
import { useAppLockStore } from '@/src/state/appLockStore'

export interface SettingsTogglesProps {
  settings: SettingsDoc
  onSetPrivacy: (patch: SettingsPatch) => Promise<{ settings: SettingsDoc } | { error: string }>
  onSettingsChange: (settings: SettingsDoc) => void
}

// §15.1's verbatim label/desc pairs, prototype order (Social Calendar.dc.html `settingDefs`,
// L2281-2292). M16.0 dropped the "End-to-end encrypted sync" row (M15 cancelled); M16
// sub-project 3 promoted App lock out of the inert list and into its own live row below — its
// label and description now come from `appLock.ts`, not from a literal here.

const LIVE_ROWS: { field: keyof Pick<SettingsDoc, 'hideSensitive' | 'ai'>; label: string; desc: string }[] = [
  {
    field: 'hideSensitive',
    label: 'Hide sensitive sections',
    desc: 'Triggers and flagged sections need an extra tap, and stay out of search, briefings, and digests.',
  },
  {
    field: 'ai',
    label: 'AI processing (opt-in)',
    desc: 'Lets AI propose filing for captured notes. Sensitive sections are never sent. Off by default.',
  },
]

/** `useSyncExternalStore`'s subscribe half — see `AppLockGate.tsx` for the full reasoning. The
 *  credential changes when another tab enrols or disables app-lock, which is what `storage`
 *  reports. */
function subscribeToCredential(onChange: () => void): () => void {
  window.addEventListener('storage', onChange)
  return () => { window.removeEventListener('storage', onChange) }
}

const rowStyle = {
  display: 'flex', alignItems: 'center', gap: 24, justifyContent: 'space-between',
  padding: '18px 0', borderBottom: '1px solid rgba(0,0,0,.25)',
} as const

export function SettingsToggles({ settings, onSetPrivacy, onSettingsChange }: SettingsTogglesProps): React.JSX.Element {
  const [pending, setPending] = useState(false)
  // A successful enrolment IS a user-verifying ceremony — the user just proved presence with the
  // same Face ID / fingerprint / passcode the gate would ask for. Recording it here stops the gate
  // slamming shut on the person who just switched app lock on: without it, `hasCredential` flips
  // true while `unlocked` is still false, and the next thing that re-renders `AppLockGate` would
  // show the lock screen mid-session. D-AL-4 is untouched — `unlocked` is in memory only, so the
  // next reload re-locks.
  const setUnlocked = useAppLockStore((s) => s.setUnlocked)
  const [error, setError] = useState('')

  // The single write helper every switch funnels through — one `if (pending) return` guard for
  // both live rows, and `onSettingsChange` is called with `res.settings` (the SERVER's committed
  // value), never a locally-patched guess (D-M11-7's discipline, one level down).
  async function apply(patch: SettingsPatch) {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const res = await onSetPrivacy(patch)
      if ('error' in res) setError(res.error)
      else onSettingsChange(res.settings)
    } catch {
      setError('Could not change this setting. Please try again.')
    } finally {
      setPending(false)
    }
  }

  // Read through `useSyncExternalStore`, not during render and not in a mount effect that calls
  // setState: `localStorage` does not exist on the server, and the `() => false` server snapshot
  // keeps the hydrating pass identical to the prerendered HTML. Same shape, same reasoning, as
  // `AppLockGate.tsx`.
  const hasCredential = useSyncExternalStore(
    subscribeToCredential,
    () => readCredentialId() !== null,
    () => false,
  )

  /** Enabling: ceremony FIRST, flag second. A cancelled ceremony writes nothing, anywhere. */
  async function enableAppLock(): Promise<void> {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const credentialId = await enroll(settings.$id, RP_NAME)
      if (credentialId === null) {
        setError(ENROLL_FAILED)
        return
      }
      saveCredentialId(credentialId)
      setUnlocked(true)
      const res = await onSetPrivacy({ appLock: true })
      if ('error' in res) setError(res.error)
      else onSettingsChange(res.settings)
    } catch {
      setError(ENROLL_FAILED)
    } finally {
      setPending(false)
    }
  }

  /** Disabling: forget the credential, then write the flag. NO ceremony (D-AL-5). */
  async function disableAppLock(): Promise<void> {
    forgetCredential()
    await apply({ appLock: false })
  }

  /** Enrol THIS device when the account already wants app-lock. No action call: the flag is
   *  already `true`, and a second write of the same value is a write with nothing to say. */
  async function enrolThisDevice(): Promise<void> {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const credentialId = await enroll(settings.$id, RP_NAME)
      if (credentialId === null) setError(ENROLL_FAILED)
      else {
        saveCredentialId(credentialId)
        setUnlocked(true)
      }
    } catch {
      setError(ENROLL_FAILED)
    } finally {
      setPending(false)
    }
  }

  return (
    <div>
      <div style={rowStyle}>
        <div>
          <div style={{ fontFamily: tokens.font.head, fontSize: 14.5, color: tokens.text.title }}>{SETTINGS_LABEL}</div>
          <div style={{ fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.muted, marginTop: 3 }}>{SETTINGS_DESC}</div>
          {settings.appLock && !hasCredential && (
            <div style={{ fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.label, marginTop: 6 }}>
              {NOT_ON_THIS_DEVICE}{' '}
              <button
                type="button"
                onClick={() => { void enrolThisDevice() }}
                style={{
                  fontFamily: tokens.font.body, fontSize: 12.5, cursor: 'pointer',
                  color: tokens.text.title, background: 'none', border: 'none',
                  padding: 0, textDecoration: 'underline',
                }}
              >
                {SET_UP_HERE}
              </button>
            </div>
          )}
        </div>
        <Toggle
          checked={settings.appLock}
          onChange={() => { void (settings.appLock ? disableAppLock() : enableAppLock()) }}
          label={SETTINGS_LABEL}
        />
      </div>

      {LIVE_ROWS.map(({ field, label, desc }) => (
        <div key={field} style={rowStyle}>
          <div>
            <div style={{ fontFamily: tokens.font.head, fontSize: 14.5, color: tokens.text.title }}>{label}</div>
            <div style={{ fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.muted, marginTop: 3 }}>{desc}</div>
          </div>
          <Toggle
            checked={settings[field]}
            onChange={() => apply({ [field]: !settings[field] })}
            label={label}
          />
        </div>
      ))}

      {error !== '' && (
        <div role="alert" style={{ marginTop: 12, fontSize: 12.5, color: tokens.accent.coral, fontFamily: tokens.font.body }}>
          {error}
        </div>
      )}
    </div>
  )
}
