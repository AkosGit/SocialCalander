'use client'
import { useSearchParams } from 'next/navigation'
import { tokens } from '@/src/design/tokens'

/**
 * Non-fatal signup outcome: the account and session exist, but seeding the
 * default circles / templates / settings failed. Signup still lands the user in
 * the app (an account with a session is recoverable), so this is where they find
 * out. Reads the URL client-side — the (app) layout may not derive state from
 * the request.
 */
export function SeedNotice() {
  const failed = useSearchParams().get('seed') === 'failed'
  if (!failed) return null
  return (
    <p role="status" style={{ margin: '14px 40px 0', padding: '11px 14px', borderRadius: tokens.radius.input,
      background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'input'),
      fontSize: 12.5, color: tokens.accent.amber }}>
      Your account is ready, but some of your account defaults couldn't be created. You can keep using the app in the meantime.
    </p>
  )
}
