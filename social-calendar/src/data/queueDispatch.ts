import {
  updateTask, updateEvent, updateSection, updateGift,
  renameCircleAction, renameTaskList, setCaptureNoteState, assignCaptureNote,
} from '@/app/(app)/actions'
import type { Dispatch } from './queue'
import type { TaskPatch } from './repositories/tasksRepo'
import type { EventPatch } from './repositories/eventsRepo'
import type { SectionPatch } from './repositories/sectionsRepo'
import type { GiftPatch } from './repositories/giftsRepo'

/**
 * Turns a queued record back into the server action that made it (spec D-Q-1's eight).
 *
 * The casts are where the untyped-at-rest boundary is paid for: IndexedDB hands back structured
 * clones, so the argument's type is a claim this file makes and `enqueue`'s callers honour. It is
 * the same boundary `readCached<T>` crosses on the read side.
 */
export const queueDispatch: Dispatch = async (record) => {
  switch (record.action) {
    case 'updateTask': return updateTask(record.docId, record.arg as TaskPatch)
    case 'updateEvent': return updateEvent(record.docId, record.arg as EventPatch)
    case 'updateSection': return updateSection(record.docId, record.arg as SectionPatch)
    case 'updateGift': return updateGift(record.docId, record.arg as GiftPatch)
    case 'renameCircleAction': return renameCircleAction(record.docId, record.arg as string)
    case 'renameTaskList': return renameTaskList(record.docId, record.arg as string)
    case 'setCaptureNoteState':
      return setCaptureNoteState(record.docId, record.arg as 'processed' | 'dismissed')
    case 'assignCaptureNote': return assignCaptureNote(record.docId, record.arg as string)
  }
}
