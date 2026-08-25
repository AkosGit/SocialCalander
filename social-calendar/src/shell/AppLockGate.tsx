// 'use client': owns state, an event handler and two browser-only APIs (`localStorage`,
// `navigator.credentials`). Per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md —
// "Use Client Components when you need: State and event handlers … Browser-only APIs. E.g.
// localStorage, window" — same rationale as QueueDrainer.tsx and OfflineBanner.tsx.
'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  gate, LOCKED_TITLE, LOCKED_NOTE, RETRY_COPY, RETRY_BUTTON, UNAVAILABLE_NOTICE, DISMISS_NOTICE,
} from '@/src/domain/appLock'
import {
  readCredentialId, isSupported, readNoticeDismissed, dismissNotice,
} from '@/src/data/appLockDevice'
import { verify } from '@/src/data/webauthn'
import { useAppLockStore } from '@/src/state/appLockStore'
import { tokens } from '@/src/design/tokens'

/**
 * `useSyncExternalStore`'s subscribe half. The credential id changes when ANOTHER tab enrols or
 * disables app-lock, which is exactly what the `storage` event reports, so subscribing to it is
 * both the API's requirement and a real behaviour rather than a stub.
 */
function subscribeToCredential(onChange: () => void): () => void {
  window.addEventListener('storage', onChange)
  return () => { window.removeEventListener('storage', onChange) }
}

/**
 * What the user meets. Wraps the WHOLE `(app)` layout body, not just `{children}`: the nav rail
 * and the scope bar render people's names, so a gate around `{children}` alone would leak exactly
 * what it exists to hide.
 *
 * Plan D-AL-6 — the credential is read through `useSyncExternalStore`, never plainly during
 * render. `readCredentialId()` reads `localStorage`, which does not exist on the server, and
 * every `(app)` route is prerendered (`npm run build` shows `○ /settings`, `○ /tasks`, …). A
 * plain read during render would make the client's first pass disagree with the prerendered HTML
 * — a hydration mismatch. The server snapshot (`() => null`) makes both passes agree: the server
 * and the hydrating client both see "no credential", so both render `children`, and React swaps
 * in the real value immediately afterwards.
 *
 * Nothing leaks in that gap, and that is enforced rather than hoped: `app/routeInvariant.test.ts`
 * (D-PWA-3) already requires that no routed file renders user data, so the prerendered shell
 * carries none, and every view fetches its own data after mount — strictly later than this
 * synchronous storage read.
 *
 * Plan D-AL-7 — `supported` starts optimistically `true`. `isSupported()` is async, and starting
 * it `false` would render `unavailable` → children for one tick on a device that DOES hold a
 * credential: a flash of exactly what the gate hides. Starting `true` locks on the first decided
 * render; the probe then corrects to `unavailable`, which OPENS (D-AL-2). Every convergence path
 * ends in `open` or `unavailable` — no path is a stuck lock.
 */
export function AppLockGate({ children }: { children: React.ReactNode }): React.JSX.Element {
  const unlocked = useAppLockStore((s) => s.unlocked)
  const setUnlocked = useAppLockStore((s) => s.setUnlocked)
  const [failed, setFailed] = useState(false)

  // `useSyncExternalStore`, not a mount effect that calls setState: `localStorage` IS an external
  // store, React re-reads it after hydration on its own, and the server snapshot below is what
  // keeps the first client pass identical to the prerendered HTML. Writing this as an effect
  // that synchronously called setState was the obvious shape and eslint's
  // `react-hooks/set-state-in-effect` rejected it — correctly: that shape is a cascading render.
  // `readCredentialId` returns a string or null, a stable primitive, so it is a legal snapshot;
  // returning a fresh object here would loop forever.
  const credentialId = useSyncExternalStore(subscribeToCredential, readCredentialId, () => null)

  // Plan D-AL-7: optimistically `true`. Corrected by the probe below, and only ever downward —
  // to `unavailable`, which OPENS (D-AL-2).
  const [supported, setSupported] = useState(true)

  // R-AL-7. Two sources OR'd, and both are needed. The stored half survives a reload and syncs
  // across tabs through the same `storage` event as the credential. The local half exists because
  // `storage` does NOT fire in the tab that made the write (R-AL-8), so without it the chip would
  // sit there until the next reload — a dismiss button that visibly does nothing.
  const storedDismissed = useSyncExternalStore(subscribeToCredential, readNoticeDismissed, () => false)
  const [dismissedHere, setDismissedHere] = useState(false)
  const noticeDismissed = storedDismissed || dismissedHere

  useEffect(() => {
    // Probed only when there is a credential: with none the state is `unavailable` either way,
    // so the round trip would buy nothing. `setSupported` runs in the promise callback, never
    // synchronously in the effect body.
    if (credentialId === null) return undefined
    let live = true
    void isSupported().then((ok) => { if (live) setSupported(ok) })
    return () => { live = false }
  }, [credentialId])

  const state = gate({ supported, hasCredential: credentialId !== null, unlocked })
  const locked = state === 'locked'

  // Runs on mount and again after a retry clears `failed`. No dependency on a callback identity:
  // `setUnlocked` is a stable zustand action.
  useEffect(() => {
    if (!locked || failed || credentialId === null) return undefined
    let live = true
    void verify(credentialId).then((ok) => {
      if (!live) return
      if (ok) setUnlocked(true)
      else setFailed(true)
    })
    return () => { live = false }
  }, [locked, failed, credentialId, setUnlocked])

  if (state === 'open') return <>{children}</>

  if (state === 'unavailable') {
    // Spec §4: children PLUS a one-line notice. Plan D-AL-9 records that this renders for anyone
    // who never enrolled, too, and why that was originally taken literally (residual R-AL-7).
    //
    // It is now DISMISSIBLE, per device. The notice's only actionable case — app lock is on for
    // the account but not set up here — is already served by the settings row, which says so in
    // one sentence AND offers "Set up on this device". What was left here was a permanent chip
    // with nothing to act on, shown to every user who never wanted the feature. Dismissing is a
    // display preference; it changes no gate and no stored setting.
    if (noticeDismissed) return <>{children}</>

    // Fixed-position so it cannot disturb the layout's flex box.
    return (
      <>
        {children}
        <div
          role="status"
          style={{
            position: 'fixed', bottom: 12, left: 12, zIndex: 20,
            fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.muted,
            background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'chip'),
            borderRadius: tokens.radius.chip, padding: '6px 12px',
          }}
        >
          {UNAVAILABLE_NOTICE}{' '}
          <button
            type="button"
            onClick={() => {
              dismissNotice()
              // Local state as well as the write: `storage` does not fire in this tab (R-AL-8),
              // so the external-store snapshot alone would not re-render this component.
              setDismissedHere(true)
            }}
            style={{
              fontFamily: tokens.font.body, fontSize: 12.5, cursor: 'pointer',
              color: tokens.text.title, background: 'none', border: 'none',
              padding: 0, textDecoration: 'underline',
            }}
          >
            {DISMISS_NOTICE}
          </button>
        </div>
      </>
    )
  }

  return (
    <div
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        gap: 14, height: '100vh', padding: '0 24px', textAlign: 'center',
        background: tokens.surface.base, fontFamily: tokens.font.body, color: tokens.text.root,
      }}
    >
      <h1 style={{ fontFamily: tokens.font.head, fontSize: 18, color: tokens.text.title, margin: 0 }}>
        {LOCKED_TITLE}
      </h1>
      <p style={{ fontSize: 12.5, color: tokens.text.muted, margin: 0, maxWidth: 360 }}>
        {LOCKED_NOTE}
      </p>
      {failed && (
        <>
          <p role="alert" style={{ fontSize: 12.5, color: tokens.accent.coral, margin: 0 }}>
            {RETRY_COPY}
          </p>
          <button
            type="button"
            onClick={() => { setFailed(false) }}
            style={{
              fontFamily: tokens.font.body, fontSize: 13, cursor: 'pointer',
              color: tokens.text.title, background: tokens.surface.inset,
              boxShadow: tokens.shadow('inset', 'chip'), border: 'none',
              borderRadius: tokens.radius.chip, padding: '8px 16px',
            }}
          >
            {RETRY_BUTTON}
          </button>
        </>
      )}
    </div>
  )
}
