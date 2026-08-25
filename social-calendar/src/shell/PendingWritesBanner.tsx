'use client'

import { useQueueStore } from '@/src/state/queueStore'
import { pendingCopy, blockedCopy } from '@/src/domain/queuePolicy'
import { tokens } from '@/src/design/tokens'

/**
 * Shown while writes are waiting on the device (spec D-Q-7). Sibling of `OfflineBanner`, and
 * governed by the same M16.0 copy discipline: a queued change is plaintext in IndexedDB on this
 * device and nowhere else, so the wording never says synced, secure or backed up. Every string
 * lives in `queuePolicy.ts`.
 */
export function PendingWritesBanner(): React.JSX.Element | null {
  const pending = useQueueStore((s) => s.pending)
  const blocked = useQueueStore((s) => s.blocked)
  if (pending === 0 && blocked === 0) return null
  return (
    <div
      role="status"
      style={{
        fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.muted,
        background: tokens.surface.inset, borderRadius: tokens.radius.chip,
        padding: '6px 12px', margin: '0 0 12px',
      }}
    >
      {pending > 0 ? pendingCopy(pending) : null}
      {pending > 0 && blocked > 0 ? ' ' : null}
      {blocked > 0 ? blockedCopy(blocked) : null}
    </div>
  )
}
