import { create } from 'zustand'

interface AppLockStore {
  /** True once the WebAuthn ceremony has succeeded IN THIS PAGE'S LIFETIME. */
  unlocked: boolean
  setUnlocked: (unlocked: boolean) => void
}

/**
 * D-AL-4: `unlocked` is never written to storage. Any reload, restored tab or app restart
 * re-locks, which is the roadmap's own user test ("reload prompts WebAuthn/passcode before
 * showing data"). Persisting it would turn a gate that re-arms on every load into one that does
 * not, and would need an expiry, and an expiry needs a clock, and a clock needs tests — a second
 * mechanism with its own failure modes for no gain.
 *
 * There is also no inactivity timer and no re-lock on visibility change (D-AL-4, residual
 * R-AL-3): an unlocked tab left open stays unlocked until it is reloaded.
 *
 * Unlike `offlineStore` and `queueStore`, this store registers NO module-init listener — nothing
 * in the data layer publishes lock state; `AppLockGate` is the only writer.
 */
export const useAppLockStore = create<AppLockStore>((set) => ({
  unlocked: false,
  setUnlocked: (unlocked) => set({ unlocked }),
}))
