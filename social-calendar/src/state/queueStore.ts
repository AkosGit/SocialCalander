import { create } from 'zustand'
import { setQueueListener, type QueueCounts } from '@/src/data/queue'

interface QueueStore {
  /** Writes made on this device that have not reached the server yet. */
  pending: number
  /** Writes the server refused MAX_ATTEMPTS times. They are still on the device, unsent. */
  blocked: number
  setCounts: (counts: QueueCounts) => void
}

export const useQueueStore = create<QueueStore>((set) => ({
  pending: 0,
  blocked: 0,
  setCounts: ({ pending, blocked }) => set({ pending, blocked }),
}))

// Registered at module init, once — mirrors `src/state/offlineStore.ts`. The data layer
// deliberately does not import this store.
setQueueListener((counts) => {
  useQueueStore.getState().setCounts(counts)
})
