import type { TaskDoc, TaskListDoc, PersonDoc } from '../data/schema'
import { scopeIds, type Scope } from './scope'
import type { CalTask } from './events'

// M6 T1: the tasks kanban board's pure core (§8.1 lists, §8.2 cards, §21 D12 threads are
// dateless tasks). Every export here is a pure, synchronous, side-effect-free function —
// documents in, documents out, no mutation of inputs — so the repo/actions layers (T2/T3) and
// the board UI (T4+) can all be built and tested against this module without a mock Appwrite.
// This is the milestone's primary unit-test surface: src/domain/** is coverage-gated at 100%.

export interface Board { lists: TaskListDoc[]; tasks: TaskDoc[] }

// The board projection (§8). Sorts lists by `order` (a new array), drops threads
// (`looseEnd === true` — threads live only on the profile, never the board), and scope-filters
// tasks via scopeIds — plus the unassigned rule: under a group scope (everyone/circle), a task
// with personId === '' (not yet assigned) stays visible, since scopeIds never yields '' and
// without this a freshly-created unassigned card would vanish immediately. Under person scope,
// unassigned tasks are correctly not that person's and stay hidden.
export function boardFor(
  tasks: TaskDoc[], lists: TaskListDoc[], scope: Scope, people: PersonDoc[],
): Board {
  const ids = new Set(scopeIds(scope, people))
  const sortedLists = [...lists].sort((a, b) => a.order - b.order)
  const filteredTasks = tasks.filter((t) => {
    if (t.looseEnd) return false
    if (ids.has(t.personId)) return true
    return scope.kind !== 'person' && t.personId === ''
  })
  return { lists: sortedLists, tasks: filteredTasks }
}

// max(order) + 1 across tasks in `listId`, or 0 when that list holds no tasks. Append-only —
// M6 ships no intra-list reordering.
export function nextOrder(tasks: TaskDoc[], listId: string): number {
  const inList = tasks.filter((t) => t.listId === listId)
  if (inList.length === 0) return 0
  return Math.max(...inList.map((t) => t.order)) + 1
}

// The $id of the list immediately to the left of `listId` in `order` sequence, or '' when
// `listId` is the leftmost list or is not found. Sorts by order first — never assumes input
// array order matches order sequence.
export function neighborLeft(lists: TaskListDoc[], listId: string): string {
  const sorted = [...lists].sort((a, b) => a.order - b.order)
  const idx = sorted.findIndex((l) => l.$id === listId)
  if (idx <= 0) return ''
  return sorted[idx - 1].$id
}

// Moves one task to another list, giving it a fresh append-only order in the destination.
// No-op (returns an equivalent board) when the task id is unknown or it is already in
// toListId — every other task is untouched.
export function moveTask(board: Board, taskId: string, toListId: string): Board {
  const found = board.tasks.find((t) => t.$id === taskId)
  if (!found || found.listId === toListId) return board
  const order = nextOrder(board.tasks, toListId)
  return {
    lists: board.lists,
    tasks: board.tasks.map((t) => (t.$id === taskId ? { ...t, listId: toListId, order } : t)),
  }
}

// Removes a list and moves its tasks to the neighbour on the left (§8.1), each taking a fresh
// append-only order in the destination. The leftmost list has no left neighbour (neighborLeft
// returns ''), so its tasks fall to the first remaining list in order sequence instead. Returns
// the board unchanged when listId is not found, or when it is the only list (no remaining list
// to receive its tasks — never orphan cards).
export function deleteList(board: Board, listId: string): Board {
  const target = board.lists.find((l) => l.$id === listId)
  if (!target) return board
  const remaining = board.lists.filter((l) => l.$id !== listId)
  if (remaining.length === 0) return board
  const leftId = neighborLeft(board.lists, listId)
  const destId = leftId !== ''
    ? leftId
    : [...remaining].sort((a, b) => a.order - b.order)[0].$id

  let next = nextOrder(board.tasks, destId)
  const tasks = board.tasks.map((t) => {
    if (t.listId !== listId) return t
    const moved = { ...t, listId: destId, order: next }
    next += 1
    return moved
  })
  return { lists: remaining, tasks }
}

// Renames a list; tasks are untouched (they key on $id). No-op when the id is unknown.
export function renameList(board: Board, listId: string, name: string): Board {
  const found = board.lists.some((l) => l.$id === listId)
  if (!found) return board
  return {
    lists: board.lists.map((l) => (l.$id === listId ? { ...l, name } : l)),
    tasks: board.tasks,
  }
}

// Appends a new list, or returns { error } for an empty/duplicate name (case-insensitive,
// trim-compared). $id and updatedAt are '' because this function does not persist — the
// caller (T3's createTaskList action) creates the Appwrite document and gets the real $id
// back; addList only computes the shape and the append-only order.
export function addList(
  lists: TaskListDoc[], name: string,
): { lists: TaskListDoc[] } | { error: string } {
  const trimmed = name.trim()
  if (trimmed === '') return { error: 'Name a list before adding it.' }
  const dupe = lists.some((l) => l.name.trim().toLowerCase() === trimmed.toLowerCase())
  if (dupe) return { error: 'That list already exists.' }
  const order = lists.length === 0 ? 0 : Math.max(...lists.map((l) => l.order)) + 1
  return { lists: [...lists, { $id: '', name: trimmed, order, updatedAt: '' }] }
}

// Dated board tasks -> CalTask[] (§7.1, teal events) — what M5's collect() already accepts
// through its existing `tasks` argument. Keeps only non-thread tasks with a date; does not
// filter by scope — collect() does that.
export function datedTasksToEvents(tasks: TaskDoc[]): CalTask[] {
  return tasks
    .filter((t) => !t.looseEnd && t.date !== '')
    .map((t) => ({ $id: t.$id, personId: t.personId, title: t.title, date: t.date }))
}

// A person's open threads (§5.6, §21 D12) — dateless tasks (looseEnd) belonging to exactly
// that person. Per-person filtering is the whole point of D12: the prototype had one shared
// thread list on every profile (§18.2 bug). Preserves input order. Done threads stay listed
// (the profile strikes them through, per §5.6 — toggling done does not remove them).
export function openThreads(tasks: TaskDoc[], personId: string): TaskDoc[] {
  return tasks.filter((t) => t.looseEnd && t.personId === personId)
}
