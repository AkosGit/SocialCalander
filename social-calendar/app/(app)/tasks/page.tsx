// M6 T6: Client Component (Rule #9) mirroring app/(app)/calendar/page.tsx — the (app) layout
// may not derive request state, so this page loads its own data client-side on mount. Unlike
// the calendar page, there is NO refetch nonce here at all: getTasksData is the view's ONLY
// data source and its {error} is fatal, but a mutation never re-invokes it — TasksBoard owns
// the optimistic local state and applies every write's result to that state directly (D-M6-7).
// This page only loads once, subscribes to scope, and injects the six server actions straight
// through to TasksBoard — it holds no mutation state and never re-invokes getTasksData.
'use client'

import { useEffect, useRef, useState } from 'react'
import {
  getTasksData, createTask, deleteTask, createTaskList, renameTaskList, deleteTaskList,
} from '@/app/(app)/actions'
import { queuedUpdateTask } from '@/src/data/queuedActions'
import { cacheRead } from '@/src/data/cache'
import { TasksBoard } from '@/src/tasks/TasksBoard'
import { useScopeStore } from '@/src/state/scopeStore'
import { tokens } from '@/src/design/tokens'
import type { TaskDoc, TaskListDoc, PersonDoc } from '@/src/data/schema'

type Loaded = {
  tasks: TaskDoc[]
  lists: TaskListDoc[]
  people: PersonDoc[]
}

const shellStyle = { padding: '34px 40px 48px', fontFamily: tokens.font.body } as const

export default function TasksPage() {
  // Subscribing here means a scope change (via ScopeBar) re-renders and TasksBoard re-filters
  // the already-loaded data via boardFor — matching Calendar/TimelinePage's stance (no refetch).
  const scope = useScopeStore((s) => s.scope)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  // DO NOT REMOVE — this is not a redundant `active` guard, it does a different job. getTasksData
  // is the ONLY loader in this app with a write side effect (D-M6-6 bootstraps the default lists
  // when a board has none), and React Strict Mode — on by default for the app router — remounts
  // every component once, firing the mount effect twice. Refs survive that simulated remount;
  // effects do not. Without this latch a brand-new account gets six columns. The other mount
  // loaders in this codebase are read-only, so none of them wants this.
  const started = useRef(false)
  // The unmount guard is a ref rather than the usual effect-local `let active` for the same
  // reason: Strict Mode's cleanup between the two runs would otherwise cancel the single latched
  // load and leave the page stuck on "Loading…". It still does its own job — dropping a resolve
  // that lands after unmount, like CalendarPage/TimelinePage.
  const active = useRef(true)

  useEffect(() => {
    active.current = true
    if (!started.current) {
      started.current = true
      // Load on mount (Rule #9). getTasksData returns {error} rather than throwing (Rule #8).
      // No reload nonce dependency here (unlike the calendar page): a mutation never needs a
      // refetch, since TasksBoard owns the optimistic local state end to end (D-M6-7).
      cacheRead('tasks', getTasksData).then((res) => {
        if (!active.current) return
        if ('error' in res) {
          setError(res.error)
          setLoaded(null)
          return
        }
        setError(null)
        setLoaded(res)
      })
    }
    return () => {
      active.current = false
    }
  }, [])

  if (error) {
    return (
      <div style={shellStyle}>
        <div role="alert" style={{ color: tokens.accent.coral }}>
          {error}
        </div>
      </div>
    )
  }

  if (!loaded) {
    return (
      <div style={{ ...shellStyle, color: tokens.text.muted }}>Loading…</div>
    )
  }

  return (
    <TasksBoard
      tasks={loaded.tasks}
      lists={loaded.lists}
      people={loaded.people}
      scope={scope}
      onCreateTask={createTask}
      onUpdateTask={queuedUpdateTask}
      onDeleteTask={deleteTask}
      onCreateList={createTaskList}
      onRenameList={renameTaskList}
      onDeleteList={deleteTaskList}
    />
  )
}
