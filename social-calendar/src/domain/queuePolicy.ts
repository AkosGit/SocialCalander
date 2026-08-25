/**
 * Every decision the offline write queue makes. `src/data/queue.ts` holds the IndexedDB I/O and
 * no policy, the way `src/sw/entry.ts` holds worker wiring and `src/domain/swPolicy.ts` holds the
 * caching rules.
 */

/** The eight actions in `app/(app)/actions.ts` that patch a document which already exists on the
 *  server (spec D-Q-1). `app/(app)/queueRegistry.test.ts` is the drift oracle over this list. */
export type QueueableAction =
  | 'updateTask' | 'updateEvent' | 'updateSection' | 'updateGift'
  | 'renameCircleAction' | 'renameTaskList' | 'setCaptureNoteState' | 'assignCaptureNote'

export const QUEUEABLE_ACTIONS: readonly QueueableAction[] = [
  'updateTask', 'updateEvent', 'updateSection', 'updateGift',
  'renameCircleAction', 'renameTaskList', 'setCaptureNoteState', 'assignCaptureNote',
] as const

/**
 * The other `{ ok: true }` actions, excluded on purpose. The reason is stored, not commented, so
 * the drift oracle can require one for every new entry.
 */
export const EXCLUDED_OK_ACTIONS: readonly { action: string; reason: string }[] = [
  { action: 'deleteCircleAction', reason: 'Irreversible; a delete replayed against moved server state is the worst case in this design space.' },
  { action: 'deleteSection', reason: 'Irreversible, as above.' },
  { action: 'deleteEvent', reason: 'Irreversible, as above.' },
  { action: 'deleteTask', reason: 'Irreversible, as above.' },
  { action: 'deleteTaskList', reason: 'Irreversible, as above.' },
  { action: 'deleteGift', reason: 'Irreversible, as above.' },
  { action: 'hardDeletePerson', reason: 'Irreversible AND cascading; stays online-only.' },
] as const

/**
 * One queued write. `arg` is an object for the patch-shaped actions and a string for the scalar
 * ones; nothing else is reachable, because those are the only two argument shapes the eight
 * queueable actions have.
 *
 * `authoredAt` is when the USER made the edit. It orders coalescing and is what the UI can show.
 * It is deliberately NOT sent to the server: repositories stamp `updatedAt` from the server clock
 * at write time (`tasksRepo.ts:88`), so a replayed op is stamped at replay time by construction.
 * That is why roadmap D3's server-side last-write-wins is NOT delivered here — design spec §7,
 * residual R-Q-1.
 */
export interface QueuedOp {
  action: QueueableAction
  docId: string
  arg: Record<string, unknown> | string
  authoredAt: string
}

/** A `QueuedOp` as it sits in IndexedDB. `id` is absent until the store assigns one. */
export interface QueuedRecord extends QueuedOp {
  id?: number
  attempts: number
}

/** Replays stop counting against a record after this many refusals (spec D-Q-5). */
export const MAX_ATTEMPTS = 3

/**
 * Client-side last-write-wins for two queued writes to the same document (spec D-Q-4). This is
 * the only conflict this system can currently produce, and §7 explains why the server-side rule
 * D3 asks for is not delivered here.
 *
 * Patches merge shallowly so a title edit followed by a done-toggle replays as one write carrying
 * both. Scalars replace, because there is nothing to merge. The branch is taken on the SHAPE of
 * the argument rather than on a second registry of which actions are patch-shaped: the shape is
 * the fact, and a second list would be a second thing to keep in step.
 */
export function coalesce(existing: QueuedOp, incoming: QueuedOp): QueuedOp {
  if (typeof existing.arg === 'object' && typeof incoming.arg === 'object') {
    return { ...incoming, arg: { ...existing.arg, ...incoming.arg } }
  }
  return { ...incoming }
}

/**
 * Copy. M16.0's discipline: never claim a queued change is saved, synced, secure or backed up —
 * it is plaintext in IndexedDB on this device and nowhere else.
 */
export function pendingCopy(n: number): string {
  return n === 1
    ? "1 change is saved on this device only — it'll sync when you're back online."
    : `${n} changes are saved on this device only — they'll sync when you're back online.`
}

export function blockedCopy(n: number): string {
  return n === 1
    ? "1 change couldn't be saved. Reload to see the current data."
    : `${n} changes couldn't be saved. Reload to see the current data.`
}

/** Returned when the device itself could not hold the write — the edit exists nowhere (D-Q-3). */
export const WRITE_LOST = 'Could not keep this change on your device. Please try again.'
