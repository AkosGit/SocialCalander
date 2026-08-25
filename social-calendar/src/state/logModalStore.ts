import { create } from 'zustand'

// Global open-intent for the Log-interaction modal. `L` / the profile header / the
// Timeline button all call `openLog(personId?)` in T7; the mounted <LogModal> reads
// `open`/`personId` and calls `close()` on success. Mirrors scopeStore's shape/style:
// a plain `create` with no persistence.
interface LogModalStore {
  open: boolean
  personId?: string // person to pre-select; undefined when opened with no scoped person
  openLog: (personId?: string) => void
  close: () => void
}

export const useLogModalStore = create<LogModalStore>((set) => ({
  open: false,
  personId: undefined,
  // No arg → personId: undefined (opened from a non-scoped surface).
  openLog: (personId) => set({ open: true, personId }),
  // Leave personId as-is; it is re-read from the next openLog on the next open.
  close: () => set({ open: false }),
}))
