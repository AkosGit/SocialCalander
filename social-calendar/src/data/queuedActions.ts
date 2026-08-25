import { updateTask } from '@/app/(app)/actions'
import { cacheWrite, type WriteOutcome } from './queue'
import type { TaskPatch } from './repositories/tasksRepo'

/**
 * The opted-in write call sites (design spec D-Q-7), wrapped once here rather than at each caller
 * so the queue's contract lives in one place.
 *
 * Each wrapper reports `{ ok: true }` for a QUEUED write. That is not a claim the write reached
 * the server — it is the answer to the only question the caller asks, "should I roll back my
 * optimistic update?", and the answer is no: the edit is held on the device and will be replayed.
 * What the USER is told comes from `PendingWritesBanner`, which never says a queued change is
 * saved, synced or backed up.
 *
 * ONLY views that already hold optimistic state are wired. A view that renders server-confirmed
 * state only (the calendar page, capture triage) would show the pre-edit value while the banner
 * announced a pending change — two surfaces contradicting each other. Making those views
 * optimistic is a per-view change with its own design; residual R-Q-8.
 */
type Ok = { ok: true }
type Err = { error: string }

/** `{ queued: true }` and `{ ok: true }` are the same answer to "do I roll back?". */
function settle(outcome: WriteOutcome): Ok | Err {
  return 'error' in outcome ? outcome : { ok: true }
}

export async function queuedUpdateTask(id: string, patch: TaskPatch): Promise<Ok | Err> {
  return settle(await cacheWrite(
    { action: 'updateTask', docId: id, arg: patch, authoredAt: new Date().toISOString() },
    () => updateTask(id, patch),
  ))
}
