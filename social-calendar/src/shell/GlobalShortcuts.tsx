'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { resolveShortcut } from './shortcuts'
import { useScopeStore } from '@/src/state/scopeStore'
import { useLogModalStore } from '@/src/state/logModalStore'
export function GlobalShortcuts() {
  const router = useRouter()
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable
      const r = resolveShortcut(e.key, { typing, modifier: e.metaKey || e.ctrlKey || e.altKey })
      if (!r) return
      if (r === 'intent:log') {
        // T7: `L` opens the globally-mounted Log modal (LogModalHost). Preselect the scoped
        // person under person scope, else leave undefined so the modal initial-selects people[0]
        // (spec §4 "pre-selected to the scoped person; a picker when scope is everyone/circle";
        // mirrors the prototype's openLogAny). Read the stores via .getState() — no subscription,
        // so this handler never re-renders on scope/modal changes.
        e.preventDefault()
        const scope = useScopeStore.getState().scope
        useLogModalStore.getState().openLog(scope.kind === 'person' ? scope.id : undefined)
        return
      }
      if (r.startsWith('/')) { e.preventDefault(); router.push(r) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [router])
  return null
}
