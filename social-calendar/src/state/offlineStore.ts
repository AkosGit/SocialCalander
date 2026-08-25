import { create } from 'zustand'
import { setStaleListener } from '@/src/data/cache'

interface OfflineStore {
  /** True when the view on screen came from the cache because the network failed. */
  stale: boolean
  setStale: (stale: boolean) => void
}

export const useOfflineStore = create<OfflineStore>((set) => ({
  stale: false,
  setStale: (stale) => set({ stale }),
}))

// Registered at module init, once. `src/data/cache.ts` deliberately does not import this store —
// the data layer publishes staleness through a listener so it never depends on UI state.
setStaleListener((stale) => {
  useOfflineStore.getState().setStale(stale)
})
