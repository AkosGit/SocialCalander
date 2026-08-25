'use client'
import { useEffect } from 'react'
import { NeuButton } from '@/src/ui/NeuButton'
import { tokens } from '@/src/design/tokens'
import './globals.css'

/**
 * `error.tsx` cannot catch a throw from the root layout itself — Next only
 * falls back to this file in that case, and because it replaces the root
 * layout when active, it must define its own `<html>`/`<body>`. Harmless
 * today (the root layout is static and throws nothing); kept in step with
 * `error.tsx` for if that changes.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error) }, [error])
  return (
    <html lang="en">
      <body>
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
      </body>
    </html>
  )
}
