// M6 T6: the tasks board's composition (§8) — header + subtitle + the optimistic local state +
// drag state + the board row of TaskList (T5) columns + the trailing NewListPanel (T5). Client
// component, but router-free / action-free / store-free (like CalendarView.tsx and
// TimelineView.tsx before it): every persistent effect is an injected callback prop, so this
// stays unit-testable against the REAL domain functions (boardFor/moveTask/deleteList/
// renameList/addList/nextOrder/neighborLeft) and the REAL TaskList/TaskCard/NewListPanel
// without a store or router in the test tree. page.tsx (T6) owns the mount-load, the scope
// subscription and injecting the six server actions.
'use client'

import { useRef, useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { TaskList } from './TaskList'
import { NewListPanel } from './NewListPanel'
import {
  boardFor, nextOrder, neighborLeft, moveTask, deleteList, renameList, addList,
  type Board,
} from '@/src/domain/tasks'
import { firstName, type Scope } from '@/src/domain/scope'
import type { TaskCreate, TaskDoc, TaskListDoc, PersonDoc } from '@/src/data/schema'
import type { TaskPatch } from '@/src/data/repositories/tasksRepo'

type Ok = { ok: true }
type Err = { error: string }

export function TasksBoard({
  tasks: propTasks, lists: propLists, people, scope,
  onCreateTask, onUpdateTask, onDeleteTask, onCreateList, onRenameList, onDeleteList,
}: {
  tasks: TaskDoc[]
  lists: TaskListDoc[]
  people: PersonDoc[]
  scope: Scope
  onCreateTask: (input: TaskCreate) => Promise<{ task: TaskDoc } | Err>
  onUpdateTask: (id: string, patch: TaskPatch) => Promise<Ok | Err>
  onDeleteTask: (id: string) => Promise<Ok | Err>
  onCreateList: (name: string, order: number) => Promise<{ list: TaskListDoc } | Err>
  onRenameList: (id: string, name: string) => Promise<Ok | Err>
  onDeleteList: (id: string) => Promise<Ok | Err>
}) {
  // Seeded ONCE — page.tsx loads once on mount and only mounts TasksBoard after the data has
  // arrived, and D-M6-7 forbids refetching on a drag, so there is no second prop delivery to
  // resync from. Do NOT add a useEffect that copies props into state here.
  const [tasks, setTasks] = useState(propTasks)
  const [lists, setLists] = useState(propLists)
  const [dragTaskId, setDragTaskId] = useState<string | null>(null)
  const [dropListId, setDropListId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  // Deterministic, collision-free-within-a-mount temp id source for optimistic inserts (a new
  // task or a new list) — never Date.now()/Math.random() (brief's "Temp ids" section).
  const tempIdRef = useRef(0)
  function nextTempId(): string {
    const id = `tmp-${tempIdRef.current}`
    tempIdRef.current += 1
    return id
  }

  // Temp ids whose create is still in flight. The card is fully interactive the moment it is
  // inserted, but its $id is one the server has never seen — a Move / Delete / date change against
  // it would 404, raising an alert and rolling back a card that was never wrong. A ref, not state:
  // nothing here is rendered, so a pending card needs no re-render to become actionable again.
  const pendingIdsRef = useRef(new Set<string>())

  // boardFor(...) is used ONLY to derive what renders — sorts lists, drops threads, and
  // scope-filters tasks. The pure mutators below are always applied to the COMPLETE local
  // {tasks, lists}, never to this filtered projection (the "scope-filter trap" — feeding the
  // filtered board into a mutator would silently drop every out-of-scope task and every thread
  // from local state).
  const board = boardFor(tasks, lists, scope, people)

  // The one snapshot -> apply -> await write -> restore-on-error shape every structural handler
  // shares (brief: "write that snapshot/rollback shape once as a small local helper rather than
  // ten times"). `apply`/`restore` are synchronous local-state closures; `write` is the
  // server-action call. This is last-write-wins across concurrent in-flight writes — a rollback
  // restores state as of ITS OWN apply, discarding a later unrelated local edit — acceptable
  // because the board issues one action per interaction (documented, not built into a queue).
  function withRollback(apply: () => void, restore: () => void, write: () => Promise<Ok | Err>) {
    apply()
    void write().then((res) => {
      if ('error' in res) {
        restore()
        setActionError(res.error)
      } else {
        setActionError(null)
      }
    }).catch(() => {
      // The actions never throw by contract (Rule #8) — this is the offline/transport
      // belt-and-braces for a genuinely rejected promise (a dropped connection in the PWA),
      // which D-M6-7 owes the same rollback + alert as an {error}. Same shape as ThreadsCard.
      restore()
      setActionError('Could not save this change. Please try again.')
    })
  }

  function moveCard(taskId: string, toListId: string) {
    if (pendingIdsRef.current.has(taskId)) return
    const current: Board = { lists, tasks }
    const next = moveTask(current, taskId, toListId)
    // moveTask returns the SAME object (no-op) when the task id is unknown or it's already in
    // toListId — rely on that instead of issuing a write for a same-list drop.
    if (next === current) return
    const moved = next.tasks.find((t) => t.$id === taskId)
    if (!moved) return
    const snapshotTasks = tasks
    withRollback(
      () => setTasks(next.tasks),
      () => setTasks(snapshotTasks),
      // Persisting listId without order would leave the card's position undefined on next load.
      () => onUpdateTask(taskId, { listId: toListId, order: moved.order }),
    )
  }

  function handleTaskMoveLeft(taskId: string) {
    const task = tasks.find((t) => t.$id === taskId)
    if (!task) return
    const destId = neighborLeft(lists, task.listId)
    if (destId === '') return
    moveCard(taskId, destId)
  }

  function handleTaskMoveRight(taskId: string) {
    const task = tasks.find((t) => t.$id === taskId)
    if (!task) return
    const sorted = [...lists].sort((a, b) => a.order - b.order)
    const idx = sorted.findIndex((l) => l.$id === task.listId)
    if (idx === -1 || idx === sorted.length - 1) return
    moveCard(taskId, sorted[idx + 1].$id)
  }

  function patchTask(taskId: string, patch: TaskPatch) {
    if (pendingIdsRef.current.has(taskId)) return
    const snapshotTasks = tasks
    withRollback(
      () => setTasks((prev) => prev.map((t) => (t.$id === taskId ? { ...t, ...patch } : t))),
      () => setTasks(snapshotTasks),
      () => onUpdateTask(taskId, patch),
    )
  }

  function handleTaskDelete(taskId: string) {
    if (pendingIdsRef.current.has(taskId)) return
    const snapshotTasks = tasks
    withRollback(
      () => setTasks((prev) => prev.filter((t) => t.$id !== taskId)),
      () => setTasks(snapshotTasks),
      () => onDeleteTask(taskId),
    )
  }

  // Optimistic create: insert with a temp $id immediately, then on success swap that entry for
  // the server's real doc; on {error} remove it. Known consequence (documented, not "fixed"
  // here): swapping the temp $id for the real one changes the card's React key, so the card
  // remounts — if the user is mid-keystroke in a brand-new card during that round trip, those
  // keystrokes are lost. D-M6-7 mandates the optimistic add, so this is the accepted trade-off.
  async function handleAddTask(listId: string) {
    const personId = scope.kind === 'person' ? scope.id : ''
    const order = nextOrder(tasks, listId)
    const tempId = nextTempId()
    const optimistic: TaskDoc = {
      $id: tempId, personId, listId, title: 'New task', desc: '', date: '',
      looseEnd: false, done: false, order, updatedAt: '',
    }
    setTasks((prev) => [...prev, optimistic])
    pendingIdsRef.current.add(tempId)
    try {
      const res = await onCreateTask({
        personId, listId, title: 'New task', desc: '', date: '', looseEnd: false, done: false, order,
      })
      if ('error' in res) {
        setTasks((prev) => prev.filter((t) => t.$id !== tempId))
        setActionError(res.error)
        return
      }
      setActionError(null)
      setTasks((prev) => prev.map((t) => (t.$id === tempId ? res.task : t)))
    } catch {
      // Transport-level rejection — see withRollback's .catch for why this exists.
      setTasks((prev) => prev.filter((t) => t.$id !== tempId))
      setActionError('Could not save this task. Please try again.')
    } finally {
      pendingIdsRef.current.delete(tempId)
    }
  }

  function handleRenameCommit(listId: string, name: string) {
    const current: Board = { lists, tasks }
    const next = renameList(current, listId, name)
    const snapshotLists = lists
    withRollback(
      () => setLists(next.lists),
      () => setLists(snapshotLists),
      () => onRenameList(listId, name),
    )
  }

  // The local pure `deleteList` and the server action `deleteTaskList` agree on both halves: same
  // membership, and both give reassigned cards fresh append-only `order`s in the destination
  // (D-M6-5). T5's `order`-then-`$id` column sort keeps rendering deterministic regardless.
  function handleDeleteList(listId: string) {
    const current: Board = { lists, tasks }
    const next = deleteList(current, listId)
    if (next === current) return
    const snapshotLists = lists
    const snapshotTasks = tasks
    withRollback(
      () => {
        setLists(next.lists)
        setTasks(next.tasks)
      },
      () => {
        setLists(snapshotLists)
        setTasks(snapshotTasks)
      },
      () => onDeleteList(listId),
    )
  }

  // NewListPanel already ran addList(lists, name) for validation and only calls onAdd with the
  // trimmed name on success — calling addList again here is how this handler learns the
  // append-only `order` addList assigned (the panel doesn't surface it).
  async function handleNewListAdd(name: string) {
    const result = addList(lists, name)
    if ('error' in result) {
      setActionError(result.error)
      return
    }
    const added = result.lists[result.lists.length - 1]
    const tempId = nextTempId()
    const optimisticList: TaskListDoc = { $id: tempId, name: added.name, order: added.order, updatedAt: '' }
    setLists((prev) => [...prev, optimisticList])
    try {
      const res = await onCreateList(added.name, added.order)
      if ('error' in res) {
        setLists((prev) => prev.filter((l) => l.$id !== tempId))
        setActionError(res.error)
        return
      }
      setActionError(null)
      setLists((prev) => prev.map((l) => (l.$id === tempId ? res.list : l)))
    } catch {
      // Transport-level rejection — see withRollback's .catch for why this exists.
      setLists((prev) => prev.filter((l) => l.$id !== tempId))
      setActionError('Could not add this list. Please try again.')
    }
  }

  function handleDrop(listId: string) {
    if (dragTaskId) moveCard(dragTaskId, listId)
    setDragTaskId(null)
    setDropListId(null)
  }

  const scopeLabel = scope.kind === 'person'
    ? `Tasks for ${firstName(people.find((p) => p.$id === scope.id)?.name ?? scope.name)}`
    : scope.kind === 'circle'
      ? `Tasks · ${scope.name}`
      : 'Tasks across everyone'
  const subtitle = `${scopeLabel} · drag ⠿ to move a card between lists · a dated task shows on the calendar.`

  return (
    <div data-screen-label="Tasks board" style={{ padding: '34px 40px 48px', animation: 'rise .35s ease' }}>
      <h1 style={{ margin: 0, fontFamily: tokens.font.head, fontSize: 26, fontWeight: 600, color: tokens.text.h1 }}>
        Tasks
      </h1>
      <p style={{ margin: '6px 0 22px', fontFamily: tokens.font.body, fontSize: 13.5, color: tokens.text.muted }}>
        {subtitle}
      </p>

      {actionError && (
        <div
          role="alert"
          style={{
            margin: '0 0 20px', padding: '11px 14px', borderRadius: tokens.radius.input,
            background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'input'),
            fontSize: 12.5, color: tokens.accent.coral, fontFamily: tokens.font.body,
          }}
        >
          {actionError}
        </div>
      )}

      <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', overflowX: 'auto', paddingBottom: 12 }}>
        {board.lists.map((list, i) => (
          <TaskList
            key={list.$id}
            list={list}
            tasks={board.tasks}
            people={people}
            showPerson={scope.kind !== 'person'}
            hasLeft={i > 0}
            hasRight={i < board.lists.length - 1}
            removable={board.lists.length > 1}
            dropActive={dragTaskId !== null && dropListId === list.$id}
            dragTaskId={dragTaskId}
            onRenameCommit={(name) => handleRenameCommit(list.$id, name)}
            onDelete={() => handleDeleteList(list.$id)}
            onAddTask={() => handleAddTask(list.$id)}
            onDragOver={() => setDropListId(list.$id)}
            onDrop={() => handleDrop(list.$id)}
            onTaskTitleCommit={(taskId, title) => patchTask(taskId, { title })}
            onTaskDescCommit={(taskId, desc) => patchTask(taskId, { desc })}
            onTaskDateChange={(taskId, date) => patchTask(taskId, { date })}
            onTaskClearDate={(taskId) => patchTask(taskId, { date: '' })}
            onTaskAssign={(taskId, personId) => patchTask(taskId, { personId })}
            onTaskMoveLeft={handleTaskMoveLeft}
            onTaskMoveRight={handleTaskMoveRight}
            onTaskDelete={handleTaskDelete}
            onTaskDragStart={(taskId) => setDragTaskId(taskId)}
            onTaskDragEnd={() => {
              setDragTaskId(null)
              setDropListId(null)
            }}
          />
        ))}
        <NewListPanel lists={board.lists} onAdd={handleNewListAdd} />
      </div>
    </div>
  )
}
