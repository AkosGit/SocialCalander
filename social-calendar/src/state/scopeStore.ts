import { create } from 'zustand'
import { EVERYONE, type Scope } from '../domain/scope'

interface ScopeStore {
  scope: Scope
  showEveryone: () => void
  showCircle: (id: string, name: string) => void
  showPerson: (id: string, name: string) => void
  onCircleRenamed: (id: string, name: string) => void
  onCircleDeleted: (id: string) => void
}

// D-i: these two actions are the store-level composition of T2's "rename cascades to active
// scope" / "delete resets scope to Everyone". They only ever touch `scope` — they do not call
// domain/circles.ts's renameCircle/deleteCircle, which operate on the circles array that this
// store doesn't hold (that array lives with the caller).
export const useScopeStore = create<ScopeStore>((set, get) => ({
  scope: EVERYONE,
  showEveryone: () => set({ scope: EVERYONE }),
  showCircle: (id, name) => set({ scope: { kind: 'circle', id, name } }),
  showPerson: (id, name) => set({ scope: { kind: 'person', id, name } }),
  onCircleRenamed: (id, name) => {
    const { scope } = get()
    if (scope.kind === 'circle' && scope.id === id) {
      set({ scope: { kind: 'circle', id, name } })
    }
  },
  onCircleDeleted: (id) => {
    const { scope } = get()
    if (scope.kind === 'circle' && scope.id === id) {
      set({ scope: EVERYONE })
    }
  },
}))
