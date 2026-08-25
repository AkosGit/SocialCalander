'use client'
import { useEffect, useState } from 'react'
import { LogModal } from './LogModal'
import { useLogModalStore } from '@/src/state/logModalStore'
import { useRefreshStore } from '@/src/state/refreshStore'
import { getScopeData, saveLog } from '@/app/(app)/actions'
import { cacheRead } from '@/src/data/cache'
import type { InteractionType, PersonDoc } from '@/src/data/schema'

// M4 T7: the single global mount for the prop-driven LogModal. Mounted ONCE in the (app) layout
// so every opener (the `L` key, the profile-header button, the global Timeline "✎ Log" button —
// all via logModalStore.openLog) resolves to this one modal anywhere in the app. It reads the
// open-intent from logModalStore, loads the who-picker roster itself (like ScopeBar), and injects
// an `onSave` that bridges the modal to the saveLog action and fires the cross-cutting refresh
// signal on success.
export function LogModalHost() {
  const open = useLogModalStore((s) => s.open)
  const personId = useLogModalStore((s) => s.personId)
  const close = useLogModalStore((s) => s.close)
  const bumpLog = useRefreshStore((s) => s.bumpLog)
  const [people, setPeople] = useState<PersonDoc[]>([])

  useEffect(() => {
    // Load the who-picker roster on mount (mirrors ScopeBar's mount-load + `active` guard). A
    // getScopeData {error} degrades to people:[] (Rule #8) — the modal's Save simply stays
    // disabled. Deps []: person-add is not an interaction, so logNonce need not refetch people.
    // M16.1 T5: routed through the offline cache under the same 'scope' key ScopeBar/ProfilePage
    // use, so the who-picker still has a roster to show when offline.
    let active = true
    cacheRead('scope', getScopeData).then((res) => {
      if (active && !('error' in res)) setPeople(res.people)
    })
    return () => { active = false }
  }, [])

  // Bridges the prop-driven modal to saveLog AND fires the refresh on success — preserving
  // LogModal's {entry}/{error} contract verbatim (Rule #8; never swallow the error). The modal
  // closes on {entry} and stays open showing the message on {error}.
  const wrapped = async (pid: string, type: InteractionType, note: string) => {
    const res = await saveLog(pid, type, note)
    if (!('error' in res)) bumpLog() // bump ONLY on a successful save
    return res
  }

  return (
    <LogModal open={open} onClose={close} people={people} defaultPersonId={personId} onSave={wrapped} />
  )
}
