import { create } from 'zustand'

// M4 T7: the cross-cutting "an interaction was logged" refresh signal. The Log modal is
// mounted ONCE globally (LogModalHost), but a saved interaction must refresh three
// independently mounted surfaces — the ScopeBar (its PersonPicker's overdue dot), the profile
// page (last-contact chip + Timeline tab) and the global Timeline feed. The app's established
// refresh pattern (a local `refetch` callback passed to a mutating child, e.g. ScopeBar →
// NewPersonModal) can't reach three siblings from a single global modal, and `router.refresh()`
// is useless here — these are client pages that load via server *actions* in useEffect, which
// `router.refresh()` (a server-component re-run) never re-triggers. So each surface subscribes
// to `logNonce` and includes it in its loader effect's dependency array; `bumpLog()` (called
// once after a SUCCESSFUL saveLog) re-runs those effects. Mirrors scopeStore/logModalStore's
// style: a plain `create` with no persistence.
interface RefreshStore {
  logNonce: number
  bumpLog: () => void
}

export const useRefreshStore = create<RefreshStore>((set) => ({
  logNonce: 0,
  bumpLog: () => set((s) => ({ logNonce: s.logNonce + 1 })),
}))
