'use client'
import { useEffect } from 'react'
import { NeuButton } from '@/src/ui/NeuButton'
import { tokens } from '@/src/design/tokens'

/**
 * Last-resort boundary for anything a server component or action throws that is
 * not handled in place (auth failures are returned as form state instead — see
 * `app/(auth)/actions.ts`). Without this the user gets Next's opaque
 * "A server error occurred" page with no way back.
 */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error) }, [error])
  return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', gap: 16, padding: 40, textAlign: 'center',
      background: tokens.surface.base, fontFamily: tokens.font.body, color: tokens.text.root }}>
      <h1 style={{ margin: 0, fontFamily: tokens.font.head, fontSize: 22, color: tokens.text.h1 }}>Something went wrong</h1>
      <p style={{ margin: 0, fontSize: 13.5, color: tokens.text.muted, maxWidth: 420 }}>
        That action could not be completed. You can try again — nothing else was lost.
        {error.digest && <><br /><span style={{ fontFamily: tokens.font.mono, fontSize: 11 }}>ref {error.digest}</span></>}
      </p>
      <NeuButton variant="cta" onClick={reset}>Try again</NeuButton>
    </main>
  )
}
