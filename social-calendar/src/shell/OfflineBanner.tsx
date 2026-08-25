'use client'

import { useOfflineStore } from '@/src/state/offlineStore'
import { tokens } from '@/src/design/tokens'

/**
 * Shown when a view was served from the offline cache. The wording is deliberately plain: the
 * cached copy is plaintext on the device and is not encrypted, so this must not imply otherwise
 * (M16.0's copy discipline).
 */
export function OfflineBanner(): React.JSX.Element | null {
  const stale = useOfflineStore((s) => s.stale)
  if (!stale) return null
  return (
    <div
      role="status"
      style={{
        fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.muted,
        background: tokens.surface.inset, borderRadius: tokens.radius.chip,
        padding: '6px 12px', margin: '0 0 12px',
      }}
    >
      Offline — showing a saved copy. Sensitive sections are unavailable until you reconnect.
    </div>
  )
}
