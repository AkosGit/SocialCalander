'use client'

import { useEffect } from 'react'
import { replayQueue } from '@/src/data/queue'
import { queueDispatch } from '@/src/data/queueDispatch'

/**
 * Drains the offline write queue on mount and whenever the browser reports it is online again
 * (spec D-Q-6). Renders nothing — a sibling of `ServiceWorkerRegistrar` in that respect.
 *
 * No polling and no retry timer: `replayQueue` is single-flight, so the two triggers cannot
 * double-apply a record, and a drain that stops because the network is still down will be
 * retried by the next `online` event.
 */
export function QueueDrainer(): null {
  useEffect(() => {
    void replayQueue(queueDispatch)
    const drain = (): void => { void replayQueue(queueDispatch) }
    window.addEventListener('online', drain)
    return () => { window.removeEventListener('online', drain) }
  }, [])
  return null
}
