import { tokens } from '@/src/design/tokens'

/**
 * Served by the worker when a navigation fails and nothing is cached for that URL (D-PWA-8).
 * A server component with no data of its own — which is also what keeps it inside D-PWA-3's
 * invariant.
 */
export default function OfflinePage() {
  return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', gap: 14, padding: 40, textAlign: 'center',
      background: tokens.surface.base, fontFamily: tokens.font.body }}>
      <h1 style={{ fontFamily: tokens.font.head, color: tokens.text.h1, fontSize: 21, margin: 0 }}>
        You&apos;re offline
      </h1>
      <p style={{ color: tokens.text.muted, fontSize: 13.5, margin: 0, maxWidth: 420 }}>
        This page is not saved on this device. Reconnect and it will load again.
      </p>
    </main>
  )
}
