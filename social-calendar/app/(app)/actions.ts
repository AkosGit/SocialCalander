'use server'
import { Query, type Databases, type Account } from 'node-appwrite'
import { getSessionClient } from '@/src/data/session'
import { peopleRepo } from '@/src/data/repositories/peopleRepo'
import { circlesRepo } from '@/src/data/repositories/circlesRepo'
import { sectionsRepo } from '@/src/data/repositories/sectionsRepo'
import type { SectionPatch } from '@/src/data/repositories/sectionsRepo'
import { sectionTemplatesRepo } from '@/src/data/repositories/sectionTemplatesRepo'
import { interactionsRepo } from '@/src/data/repositories/interactionsRepo'
import { eventsRepo } from '@/src/data/repositories/eventsRepo'
import type { EventPatch } from '@/src/data/repositories/eventsRepo'
import { tasksRepo } from '@/src/data/repositories/tasksRepo'
import type { TaskPatch } from '@/src/data/repositories/tasksRepo'
import { taskListsRepo } from '@/src/data/repositories/taskListsRepo'
import { giftsRepo } from '@/src/data/repositories/giftsRepo'
import type { GiftPatch } from '@/src/data/repositories/giftsRepo'
import { giftHistoryRepo } from '@/src/data/repositories/giftHistoryRepo'
import { captureNotesRepo } from '@/src/data/repositories/captureNotesRepo'
import { settingsRepo } from '@/src/data/repositories/settingsRepo'
import type { SettingsPatch } from '@/src/data/repositories/settingsRepo'
import { applyProposal } from '@/src/domain/aiFiling'
import type { ApplyResult } from '@/src/domain/aiFiling'
import { deleteCircle } from '@/src/domain/circles'
import { neighborLeft, nextOrder } from '@/src/domain/tasks'
import { givenEntry } from '@/src/domain/gifts'
import { instantiateOnPerson } from '@/src/domain/sectionTemplates'
import { geocodeUrl, parseGeocodeResult } from '@/src/domain/geocode'
import type { GeoPoint } from '@/src/domain/geocode'
import { snoozeTarget } from '@/src/domain/digest'
import { collect, toICS } from '@/src/domain/events'
import { EVERYONE } from '@/src/domain/scope'
import { exportMarkdown } from '@/src/domain/portability'
import type { VaultSnapshot, ImportPlan, ContactSectionPlan, FillableField } from '@/src/domain/portability'
import { applySeed, applyDemoSeed, seedNewUser } from '@/src/data/seed'
import { DB_ID, COLLECTIONS, REMOVED_VIA_ID } from '@/src/data/schema'
import type {
  PersonDoc, CircleDoc, SectionDoc, SectionTemplate, SectionTemplateDoc, InteractionDoc, InteractionType, EventDoc,
  TaskDoc, TaskCreate, TaskListDoc, TaskListCreate, GiftDoc, GiftCreate, GiftHistoryDoc,
  CaptureNoteDoc, CaptureNoteCreate, SettingsDoc,
} from '@/src/data/schema'

function messageFor(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback
}

/**
 * The one place the cookie → session-client → try/catch dance lives (rule-of-three
 * crossed once `getScopeData` became the fifth action, roll-up T5-M4). Every action
 * routes through here: no cookie returns `{ error: messages.auth }` without touching
 * Appwrite; any throw inside `run` comes back as `{ error }` — never thrown (Rule #8).
 * `getSessionClient()` runs inside the `try` (D-M10-9 amendment): a `cookies()` throw
 * now becomes `{ error: messages.fail }` instead of escaping the action, and `null`
 * still short-circuits to `messages.auth` before `run` is ever reached.
 */
async function withSession<T>(
  run: (ctx: { databases: Databases; account: Account }) => Promise<T>,
  messages: { auth: string; fail: string },
): Promise<T | { error: string }> {
  try {
    const ctx = await getSessionClient()
    if (ctx === null) return { error: messages.auth }
    return await run(ctx)
  } catch (e) {
    return { error: messageFor(e, messages.fail) }
  }
}

/**
 * Persists a new person for the modal (D6): the browser has no Appwrite DB
 * handle, only the httpOnly `sc_session` cookie, so creation has to happen
 * server-side. Never throws — a failure comes back as `{ error }` so the
 * modal can show it and stay open (Rule #8).
 */
export async function createPersonAction(
  name: string, circleId: string,
): Promise<{ id: string } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const created = await peopleRepo.createPerson(databases, userId, { name, circleId })
    return { id: created.$id }
  }, {
    auth: 'You need to be logged in to add a person.',
    fail: 'Could not create this person. Please try again.',
  })
}

/**
 * Persists a new circle for the Manage circles modal (T5). Same D6 shape as
 * `createPersonAction`: the browser has no DB handle, so this runs server-side
 * and never throws (Rule #8). `order` is computed here (append last) so the
 * client can add the new row to local state with the real `$id` + order.
 */
export async function addCircleAction(
  name: string,
): Promise<{ id: string; order: number } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const existing = await circlesRepo.list(databases)
    const order = existing.length
    const created = await circlesRepo.create(databases, userId, name, order)
    return { id: created.$id, order }
  }, {
    auth: 'You need to be logged in to add a circle.',
    fail: 'Could not add this circle. Please try again.',
  })
}

/** Persists an inline circle rename (T5). No userId needed — `circlesRepo.rename` targets an existing document. */
export async function renameCircleAction(
  id: string, name: string,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await circlesRepo.rename(databases, id, name)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to rename a circle.',
    fail: 'Could not rename this circle. Please try again.',
  })
}

/**
 * Deletes a circle for the Manage circles modal (T5, D3). The member-move
 * cascade is authoritative server-side: list the current circles/people,
 * run the pure `deleteCircle` domain function to compute who moves where,
 * persist those moves, then remove the circle. If `deleteCircle` throws
 * (last circle / unknown id) it's caught by `withSession` and returned as
 * `{ error }`, never thrown to the caller (Rule #8).
 */
export async function deleteCircleAction(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    const [circles, people] = await Promise.all([circlesRepo.list(databases), peopleRepo.list(databases)])
    const { people: nextPeople, fallbackCircleId } = deleteCircle(circles, people, id)
    const beforeCircleId = new Map(people.map((p) => [p.$id, p.circleId]))
    const moved = nextPeople.filter((p) => beforeCircleId.get(p.$id) !== p.circleId)
    for (const p of moved) {
      await peopleRepo.update(databases, p.$id, { circleId: fallbackCircleId })
    }
    await circlesRepo.remove(databases, id)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to delete a circle.',
    fail: 'Could not delete this circle. Please try again.',
  })
}

/**
 * Loads the scope bar's `{ people, circles }` (D11/Rule #9). The `(app)` layout
 * can't derive this — it doesn't re-render on client navigation — so `ScopeBar`
 * calls this on mount and after every mutation. Reads only; never throws (Rule #8).
 */
export async function getScopeData(): Promise<{ people: PersonDoc[]; circles: CircleDoc[] } | { error: string }> {
  return withSession(async ({ databases }) => {
    const [people, circles] = await Promise.all([peopleRepo.list(databases), circlesRepo.list(databases)])
    return { people, circles }
  }, {
    auth: 'You need to be logged in to view your people.',
    fail: 'Could not load your people. Please try again.',
  })
}

/**
 * Seeds the §19 demo dataset for the temporary Settings "Load demo data" button
 * (T7). Idempotent by name (`applyDemoSeed`) and safe to click more than once.
 * A specific throw inside — e.g. a missing demo circle — surfaces via `messageFor`,
 * which returns the error's own message instead of the generic `fail` fallback.
 */
export async function loadDemoDataAction(): Promise<{ created: number } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const circles = await circlesRepo.list(databases)
    return applyDemoSeed(databases, userId, circles)
  }, {
    auth: 'You need to be logged in to load demo data.',
    fail: 'Could not load demo data. Please try again.',
  })
}

/**
 * Loads a person's profile page `{ person, sections, tasks, gifts, giftHistory, settings }` (D7,
 * widened by D-M14-25/T9). The profile route calls this on mount (Rule #9) — no other layout
 * re-renders to derive it. Reads only; never throws (Rule #8). `tasks` is that person's FULL task
 * set (board cards included) — filtering to open threads is `openThreads`'s job, not the loader's,
 * same division of labour as `getCalendarData`. `gifts` and `giftHistory` (M7 T3) are the same
 * shape of widening: both come back RAW and per-person (the repo query already scopes them), and
 * projecting them into what the card renders (`personGifts` / `givenHistory`) is `GiftsCard`'s
 * job, not the loader's — D-M7-6 carries forward the same defence M6-T8 built for `tasks`.
 * `settings` (D-M14-25) is the account's settings row, read-only, no `account.get()` needed — a
 * missing row passes through as `null`, the same `SeedNotice` stance `getDigestData` and every
 * other settings-reading loader already take; the page (not this loader) supplies the
 * fail-closed `{ hideSensitive: true }` fallback when it is `null`.
 */
export async function getProfileData(
  personId: string,
): Promise<
  {
    person: PersonDoc; sections: SectionDoc[]; tasks: TaskDoc[]; gifts: GiftDoc[]; giftHistory: GiftHistoryDoc[]
    settings: SettingsDoc | null
  }
  | { error: string }
> {
  return withSession(async ({ databases }) => {
    const [person, sections, tasks, gifts, giftHistory, settings] = await Promise.all([
      peopleRepo.get(databases, personId),
      sectionsRepo.listByPerson(databases, personId),
      tasksRepo.listByPerson(databases, personId),
      giftsRepo.listByPerson(databases, personId),
      giftHistoryRepo.listByPerson(databases, personId),
      settingsRepo.get(databases),
    ])
    return { person, sections, tasks, gifts, giftHistory, settings }
  }, {
    auth: 'You need to be logged in to view this profile.',
    fail: 'Could not load this profile. Please try again.',
  })
}

/**
 * Persists an inline section edit from edit mode (T8). Targets an existing
 * document — no userId needed (like `renameCircleAction`). No `createSection`
 * action exists yet (D7/YAGNI until M3) — the seed writes new sections via
 * `sectionsRepo.create` directly.
 */
export async function updateSection(
  id: string, patch: SectionPatch,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await sectionsRepo.update(databases, id, patch)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to update this section.',
    fail: 'Could not update this section. Please try again.',
  })
}

/** Removes a section from edit mode (T8, behind a confirm). Unlike `deleteCircleAction`, there is no cascade. */
export async function deleteSection(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await sectionsRepo.remove(databases, id)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to delete this section.',
    fail: 'Could not delete this section. Please try again.',
  })
}

/**
 * Loads the section library (M3 T4-T7): every saved/imported/starter template.
 * Read-only, no `userId` needed (like `getScopeData`/`getProfileData`, Rule #9).
 * Never throws (Rule #8).
 */
export async function getLibraryData(): Promise<{ templates: SectionTemplateDoc[] } | { error: string }> {
  return withSession(async ({ databases }) => {
    const templates = await sectionTemplatesRepo.listAll(databases)
    return { templates }
  }, {
    auth: 'You need to be logged in to view your section library.',
    fail: 'Could not load your section library. Please try again.',
  })
}

/**
 * Persists a template built in the Section builder into the library (T4). The
 * client already gates on `validateTemplate` before calling this — no server
 * re-validation, matching `createPersonAction`'s D6 stance.
 */
export async function saveTemplateAction(
  template: SectionTemplate,
): Promise<{ id: string } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const created = await sectionTemplatesRepo.create(databases, userId, template)
    return { id: created.$id }
  }, {
    auth: 'You need to be logged in to save a section.',
    fail: 'Could not save this section. Please try again.',
  })
}

/**
 * Persists the templates parsed from a library import paste (T2's `importTemplates`
 * runs client-side; only the valid parsed templates are passed here).
 */
export async function importTemplatesAction(
  templates: SectionTemplate[],
): Promise<{ ids: string[] } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const created = await sectionTemplatesRepo.createMany(databases, userId, templates)
    return { ids: created.map((d) => d.$id) }
  }, {
    auth: 'You need to be logged in to import sections.',
    fail: 'Could not import these sections. Please try again.',
  })
}

/**
 * Adds a template to a person's profile as a fresh, empty section (the add-to-profile
 * write path M2 deferred, D7). `order` is computed server-side (authoritative, like
 * `addCircleAction`): the new section always appends last.
 */
export async function createSection(
  personId: string, template: SectionTemplate,
): Promise<{ id: string } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const existing = await sectionsRepo.listByPerson(databases, personId)
    const created = await sectionsRepo.create(
      databases, userId, instantiateOnPerson(template, personId, existing.length),
    )
    return { id: created.$id }
  }, {
    auth: 'You need to be logged in to add a section.',
    fail: 'Could not add this section. Please try again.',
  })
}

/**
 * The single write-path for logging a contact (§4, T4's Log modal). `at` is computed ONCE
 * and used for both writes so the interaction's date and the person's new last-contact stamp
 * are identical: the interaction row is created first, then `person.lastContactAt` is bumped
 * to the same `at` (which clears overdue by DERIVATION — `isOverdue` reads `lastContactAt` —
 * and bumps `person.updatedAt` via the repo's own clock; there is no stored overdue/contacted
 * field to set separately). No server-side note re-validation — the modal already gates Save
 * on a non-empty note, mirroring `createPersonAction`'s D6 no-re-validate stance. Appwrite has
 * no multi-doc transaction: if the person update throws after the interaction was created,
 * `withSession` returns `{ error }` and the interaction already exists with a stale
 * last-contact — accepted for M4, no compensation logic.
 *
 * D-M12-9 (closed by M14-T1): the same write also clears `snoozedUntil` back to `''`. Logging
 * contact IS the thing a snooze was deferring — a snooze that outlives it would suppress a nag
 * the user has just earned the right not to see (§16's cadence loop: "resolved by logging an
 * interaction anywhere → clock resets everywhere at once"). One patch, one write, no second call.
 */
export async function saveLog(
  personId: string, type: InteractionType, note: string, customAt?: string,
): Promise<{ entry: InteractionDoc } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const at = customAt && customAt.trim() !== '' ? customAt : new Date().toISOString()
    const entry = await interactionsRepo.create(databases, userId, { personId, type, note, at })
    await peopleRepo.update(databases, personId, { lastContactAt: at, snoozedUntil: '' })
    return { entry }
  }, {
    auth: 'You need to be logged in to log an interaction.',
    fail: 'Could not save this interaction. Please try again.',
  })
}

/**
 * Loads the global Timeline view (§11, T6): every interaction plus every person (the view
 * needs people to render avatars and apply `scopeFilter` client-side). Read-only, mirrors
 * `getScopeData`. Never throws (Rule #8).
 */
export async function getTimelineData(): Promise<{ interactions: InteractionDoc[]; people: PersonDoc[] } | { error: string }> {
  return withSession(async ({ databases }) => {
    const [interactions, people] = await Promise.all([interactionsRepo.listAll(databases), peopleRepo.list(databases)])
    return { interactions, people }
  }, {
    auth: 'You need to be logged in to view your timeline.',
    fail: 'Could not load your timeline. Please try again.',
  })
}

/**
 * Loads a person's Timeline tab (§5.5, T5). Standalone — does NOT extend `getProfileData`, so
 * this task stays purely additive; T5 adds this to the profile page's mount `Promise.all`.
 * Read-only. Never throws (Rule #8).
 */
export async function getPersonTimeline(
  personId: string,
): Promise<{ interactions: InteractionDoc[] } | { error: string }> {
  return withSession(async ({ databases }) => {
    const interactions = await interactionsRepo.listByPerson(databases, personId)
    return { interactions }
  }, {
    auth: 'You need to be logged in to view this timeline.',
    fail: 'Could not load this timeline. Please try again.',
  })
}

/**
 * Loads the calendar view (§7, T7): every event, person, and section, all UNFILTERED. Mirrors
 * `getTimelineData`'s multi-repo-read shape. Scope filtering happens client-side (`collect(scope)`,
 * D-per-M5-contract), and the `.ics` export needs the unfiltered set too — so this action never
 * takes a scope argument. Read-only. Never throws (Rule #8).
 */
export async function getCalendarData(): Promise<
  { events: EventDoc[]; people: PersonDoc[]; sections: SectionDoc[]; tasks: TaskDoc[] } | { error: string }
> {
  return withSession(async ({ databases }) => {
    const [events, people, sections, tasks] = await Promise.all([
      eventsRepo.listAll(databases), peopleRepo.list(databases), sectionsRepo.listAll(databases),
      tasksRepo.listAll(databases),
    ])
    return { events, people, sections, tasks }
  }, {
    auth: 'You need to be logged in to view your calendar.',
    fail: 'Could not load your calendar. Please try again.',
  })
}

/**
 * Persists a one-off "added here" event from the calendar's add bar (§7.2). No server-side
 * re-validation of `title`/`date` — the client gates the Add button, the same D6 stance as
 * `createPersonAction`/`saveLog`.
 */
export async function saveEvent(
  personId: string, title: string, date: string,
): Promise<{ event: EventDoc } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const event = await eventsRepo.create(databases, userId, { personId, title, date })
    return { event }
  }, {
    auth: 'You need to be logged in to add an event.',
    fail: 'Could not save this event. Please try again.',
  })
}

/**
 * Persists an edit-bar update to an existing event (§7.2). Targets an existing document — no
 * `account.get()` needed, mirroring `updateSection`. Unlike `saveLog`, this touches no sibling
 * surface: the calendar re-runs its own loader after a successful mutation, so `refreshStore`
 * is not involved here.
 */
export async function updateEvent(
  id: string, patch: EventPatch,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await eventsRepo.update(databases, id, patch)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to update this event.',
    fail: 'Could not update this event. Please try again.',
  })
}

/** Removes an event from the edit bar (§7.2, behind Delete). Mirrors `deleteSection` — no cascade. */
export async function deleteEvent(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await eventsRepo.remove(databases, id)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to delete this event.',
    fail: 'Could not delete this event. Please try again.',
  })
}

/**
 * Loads the tasks board + open threads (M6 T3, §8): every task, every list, and every person, all
 * UNFILTERED — mirrors `getCalendarData`, the board filters by scope client-side via `boardFor`.
 *
 * Also bootstraps the default lists the first time a board has none: when `taskListsRepo.listAll`
 * comes back empty, this creates `To do` (order 0), `Doing` (order 1), `Done` (order 2) and returns
 * those instead. Seeding them in `seedNewUser` would never reach accounts that already signed up
 * (every existing account, including the developer's) — the empty-set check makes this idempotent
 * by construction: it only ever fires the moment a board first has zero lists, never again once any
 * list exists. Creates them one at a time (not `Promise.all`) so their `$id`s come back deterministic
 * and ordered. Never throws (Rule #8).
 *
 * Because that empty-set check straddles an await, two tabs opened on a brand-new account can both
 * read zero lists and both bootstrap — a race no client-side latch can see. So the bootstrap does
 * not trust the read it already did: it re-reads the collection afterwards and collapses duplicate
 * names (lowest `$id` wins), which makes both tabs converge on one set of columns. Deliberately
 * non-destructive — a loader that deletes documents is worse than the duplicate it is healing.
 */
export async function getTasksData(): Promise<
  { tasks: TaskDoc[]; lists: TaskListDoc[]; people: PersonDoc[] } | { error: string }
> {
  return withSession(async ({ databases, account }) => {
    const [tasks, existingLists, people] = await Promise.all([
      tasksRepo.listAll(databases), taskListsRepo.listAll(databases), peopleRepo.list(databases),
    ])
    if (existingLists.length > 0) {
      return { tasks, lists: existingLists, people }
    }
    const { $id: userId } = await account.get()
    const defaults: TaskListCreate[] = [
      { name: 'To do', order: 0 }, { name: 'Doing', order: 1 }, { name: 'Done', order: 2 },
    ]
    const created: TaskListDoc[] = []
    for (const input of defaults) {
      created.push(await taskListsRepo.create(databases, userId, input))
    }
    const bootstrapped = await taskListsRepo.listAll(databases)
    const byName = new Map<string, TaskListDoc>()
    for (const list of bootstrapped) {
      const seen = byName.get(list.name)
      if (!seen || list.$id < seen.$id) byName.set(list.name, list)
    }
    const healed = [...byName.values()]
    // The re-read above exists only to heal the two-tab race (both tabs see zero lists, both
    // create). It is not the source of truth for what THIS call created: a re-read that misses
    // its own just-committed writes, or a paging hiccup, can come back shorter than `defaults`.
    // Falling back to `created` in that case is what keeps this call idempotent by construction
    // — the documents definitely exist (we just made them) even if this read didn't see them.
    // Do not "simplify" this to always trust `healed` — that reintroduces the empty/short-board
    // bug the re-read was meant to fix, just one layer further out.
    return { tasks, lists: healed.length >= defaults.length ? healed : created, people }
  }, {
    auth: 'You need to be logged in to view your tasks.',
    fail: 'Could not load your tasks. Please try again.',
  })
}

/** Persists a new board card or thread (M6 T4+). No server-side re-validation, the D6 stance. */
export async function createTask(
  input: TaskCreate,
): Promise<{ task: TaskDoc } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const task = await tasksRepo.create(databases, userId, input)
    return { task }
  }, {
    auth: 'You need to be logged in to add a task.',
    fail: 'Could not save this task. Please try again.',
  })
}

/**
 * The single write-path behind a title edit, a description edit, a date set/clear, a list move
 * (`listId` + `order` together) and a thread's `done` toggle — `TaskPatch` already covers all of
 * them, so no narrower per-field actions exist. Targets an existing document — no `account.get()`
 * needed, mirroring `updateEvent`.
 */
export async function updateTask(
  id: string, patch: TaskPatch,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await tasksRepo.update(databases, id, patch)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to update this task.',
    fail: 'Could not update this task. Please try again.',
  })
}

/** Removes a task or thread. Mirrors `deleteEvent` — no cascade. */
export async function deleteTask(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await tasksRepo.remove(databases, id)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to delete this task.',
    fail: 'Could not delete this task. Please try again.',
  })
}

/** Persists a new board list from the `NewListPanel` (M6 T4+). `order` is computed client-side
 *  (append-only, like `addList`'s domain rule) and passed straight through. */
export async function createTaskList(
  name: string, order: number,
): Promise<{ list: TaskListDoc } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const list = await taskListsRepo.create(databases, userId, { name, order })
    return { list }
  }, {
    auth: 'You need to be logged in to add a list.',
    fail: 'Could not add this list. Please try again.',
  })
}

/** Persists an inline list rename. Targets an existing document — no `account.get()` needed,
 *  mirroring `renameCircleAction`. */
export async function renameTaskList(
  id: string, name: string,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await taskListsRepo.update(databases, id, { name })
    return { ok: true }
  }, {
    auth: 'You need to be logged in to rename a list.',
    fail: 'Could not rename this list. Please try again.',
  })
}

/**
 * Deletes a list (behind ✕, shown only while more than one list exists). WORKFLOWS.md §8.1: its
 * tasks move to the neighbouring list to the LEFT. Reassigns before removing, so a failed
 * reassignment never orphans a card: read all lists/tasks, resolve the destination with
 * `neighborLeft` (falling back to the first remaining list in `order` sequence when the deleted
 * list is leftmost — `neighborLeft` returns `''` there), move every task off the deleted list onto
 * that destination, and only then remove the list. If there is no remaining list at all (deleting
 * the only list) this does nothing and returns `{ ok: true }` — a guard, not a flow, since the UI
 * never offers ✕ on the last list.
 */
export async function deleteTaskList(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    const [lists, tasks] = await Promise.all([taskListsRepo.listAll(databases), tasksRepo.listAll(databases)])
    const remaining = lists.filter((l) => l.$id !== id)
    if (remaining.length === 0) return { ok: true }
    const leftId = neighborLeft(lists, id)
    const destId = leftId !== '' ? leftId : [...remaining].sort((a, b) => a.order - b.order)[0].$id
    // Each reassigned card takes a fresh append-only order in the destination (D-M6-5), exactly as
    // the pure `deleteList` does — carrying the old one across would collide with the cards already
    // there. Sorted before the walk so the sequence is deterministic, not `Promise.all` order.
    const toMove = tasks
      .filter((t) => t.listId === id)
      .sort((a, b) => a.order - b.order || a.$id.localeCompare(b.$id))
    let order = nextOrder(tasks, destId)
    await Promise.all(toMove.map((t) => {
      const patch = { listId: destId, order }
      order += 1
      return tasksRepo.update(databases, t.$id, patch)
    }))
    await taskListsRepo.remove(databases, id)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to delete a list.',
    fail: 'Could not delete this list. Please try again.',
  })
}

/** Persists a new gift idea from the profile's Gifts card (M7 T3/T5). Mirrors `createTask` —
 *  needs `account.get()` for `ownerPermissions`. No server-side re-validation (D6). */
export async function createGift(
  input: GiftCreate,
): Promise<{ gift: GiftDoc } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const gift = await giftsRepo.create(databases, userId, input)
    return { gift }
  }, {
    auth: 'You need to be logged in to add a gift idea.',
    fail: 'Could not save this gift idea. Please try again.',
  })
}

/**
 * The single write-path behind the sorted toggle, the occasion edit and a title edit — `GiftPatch`
 * already covers all of them, so no narrower per-field actions exist. Targets an existing
 * document — no `account.get()` needed, mirroring `updateTask`.
 */
export async function updateGift(
  id: string, patch: GiftPatch,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await giftsRepo.update(databases, id, patch)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to update this gift idea.',
    fail: 'Could not update this gift idea. Please try again.',
  })
}

/** Removes a gift idea (the ✕). Mirrors `deleteTask` — no cascade. */
export async function deleteGift(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await giftsRepo.remove(databases, id)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to delete this gift idea.',
    fail: 'Could not delete this gift idea. Please try again.',
  })
}

/**
 * The D-M7-4 promotion behind the profile's "Mark as given" control: writes one `giftHistory`
 * row (via the pure `givenEntry`) and removes the idea. `givenAt` is the caller's local
 * 'YYYY-MM-DD' — this never reads the clock server-side, matching `saveEvent`'s date handling
 * (dates are client-supplied everywhere in this app, and only the client knows the user's
 * wall-clock date).
 *
 * Ordering matters: the history row is created FIRST, then the idea is deleted. If the history
 * write fails, `withSession`'s catch returns the generic `fail` message and the idea is untouched
 * — nothing was ever recorded. If the history write succeeds but the delete fails, the user is
 * left with BOTH rows (visible, correctable) rather than losing the idea outright, which is what
 * a delete-first order would do when the history write failed instead. The inner `try/catch`
 * exists so the two failures do not share one misleading message: a failed delete gets its own
 * distinct copy explaining the idea is still there, rather than the generic fail message that
 * would wrongly suggest nothing happened.
 */
export async function markGiftGiven(
  gift: GiftDoc, givenAt: string,
): Promise<{ entry: GiftHistoryDoc } | { entry: GiftHistoryDoc; error: string } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const entry = await giftHistoryRepo.create(databases, userId, givenEntry(gift, givenAt))
    try {
      await giftsRepo.remove(databases, gift.$id)
    } catch {
      // The history row IS committed — hand it back so the client can show it (D-M7-4's
      // "visible, correctable" residue) instead of silently discarding a row the DB really has.
      return { entry, error: 'Recorded it under Given, but the idea could not be removed. Refresh to see where it stands.' }
    }
    return { entry }
  }, {
    auth: 'You need to be logged in to record a gift.',
    fail: 'Could not record this gift. Please try again.',
  })
}

/**
 * Loads the Map view's raw data (M8 T3, §9): every person and every section, UNFILTERED — mirrors
 * `getCalendarData`'s shape. Scope narrowing and pin-building happen client-side through T1's pure
 * `src/domain/map.ts` functions (`personPins`, `placePins`, `missingAddress`), because scope lives
 * in a client-side store this loader cannot see. Read-only. Never throws (Rule #8).
 */
export async function getMapData(): Promise<
  { people: PersonDoc[]; sections: SectionDoc[]; settings: SettingsDoc | null } | { error: string }
> {
  return withSession(async ({ databases }) => {
    // M17.1: `settings` joins the payload for one reason — placePins must know `hideSensitive`,
    // or a sensitive section's place name and exact coordinates render on the map. Loaded here
    // rather than fetched separately by the page, mirroring getSearchData, whose settings field
    // exists for the same sensitivity reason.
    const [people, sections, settings] = await Promise.all([
      peopleRepo.list(databases), sectionsRepo.listAll(databases), settingsRepo.get(databases),
    ])
    return { people, sections, settings }
  }, {
    auth: 'You need to be logged in to see the map.',
    fail: 'Could not load the map. Please try again.',
  })
}

/** Upper bound on the Nominatim round trip (review I2). See the `signal:` note below. */
const GEOCODE_TIMEOUT_MS = 8000

/**
 * The app's first and only write path for coordinates (D-M8-5/6, §9's inline "Add address"
 * editor on the missing-address note). A blank (trimmed-empty) address persists `{ addr: '', lat:
 * null, lng: null }` together and returns `placed: false` — clearing an address removes the person
 * from the map, and leaving stale coordinates behind would strand a pin with nothing left to
 * explain it. No geocode request is made for a blank address; sending an empty query to Nominatim
 * would be pointless network traffic against a third party's rate-limited service.
 *
 * Otherwise the trimmed address is geocoded and persisted alongside a successful `{ lat, lng }`
 * pair (`placed: true`), or alone — `lat`/`lng` left untouched on the existing document, not
 * overwritten with `null` — when the geocode did not produce one (`placed: false`).
 *
 * The geocode sits in its OWN inner try/catch, mirroring `markGiftGiven`'s I1 lesson: a thrown
 * `fetch` (offline, DNS failure, timeout), a non-`ok` response (a Nominatim rate limit), a
 * non-JSON body, and a `null` `parseGeocodeResult` all fall through to "saved the address, did not
 * place them" (`placed: false`) rather than propagating to `withSession`'s generic `{ error }` —
 * the address save has not even been attempted yet at that point, so telling the user the whole
 * thing failed would be wrong. Only a genuine PERSISTENCE failure — `peopleRepo.update` itself
 * rejecting — becomes `{ error }`, via the `fail` copy below.
 */
export async function setPersonAddress(
  personId: string, addr: string,
): Promise<{ person: PersonDoc; placed: boolean } | { error: string }> {
  return withSession(async ({ databases }) => {
    const trimmed = addr.trim()
    if (trimmed === '') {
      const person = await peopleRepo.update(databases, personId, { addr: '', lat: null, lng: null })
      return { person, placed: false }
    }

    let point: GeoPoint | null = null
    try {
      // The User-Agent is REQUIRED by Nominatim's usage policy and is the reason this call is
      // server-side at all — a browser cannot set this header. Do not drop it, and do not move
      // this fetch to the client.
      const res = await fetch(geocodeUrl(trimmed), {
        headers: { 'User-Agent': 'social-calendar/1.0 (personal relationship manager)' },
        // Whole-branch review I2: Node's fetch has NO default response timeout, so a connection
        // that opens and then never answers (Nominatim under load, a captive portal, a stalled
        // proxy) hangs this server action forever — a FOURTH outcome D-M8-6 does not allow, with
        // the client stuck on "Saving…", the input disabled, and the typed address unrecoverable
        // without a reload. The abort throws into the catch below, which is already the
        // "saved the address, did not place them" path.
        signal: AbortSignal.timeout(GEOCODE_TIMEOUT_MS),
      })
      if (res.ok) {
        point = parseGeocodeResult(await res.json())
      }
    } catch {
      // Network error, non-JSON body, or anything else thrown by the request/parse above: leave
      // `point` null and fall through to "saved, not placed" below. Never let this propagate to
      // withSession's generic { error } — see the D-M8-6 note above the function.
    }

    const person = point
      ? await peopleRepo.update(databases, personId, { addr: trimmed, lat: point.lat, lng: point.lng })
      : await peopleRepo.update(databases, personId, { addr: trimmed })
    return { person, placed: point !== null }
  }, {
    auth: 'You need to be logged in to edit an address.',
    fail: 'Could not save this address. Please try again.',
  })
}

/**
 * Loads the Capture inbox (§10, D-M9-1): every capture note, every person, and the AI toggle —
 * all UNFILTERED and UNSORTED, mirroring `getMapData`'s doc comment about pins. Scope narrowing,
 * ordering (newest-first on `capturedAt`, `$id` tie-break), `pendingCount`, dropping `dismissed`
 * notes, and `matchPerson` all live client-side (T1's `inboxScopeFilter`, called by T7) — a second
 * ordering or filtering rule here would be exactly the cross-task seam that has shipped a defect in
 * M6, M7 and M8.
 *
 * `ai` is `settings?.ai ?? false`: a missing settings row (the `SeedNotice` state) yields
 * `ai: false` rather than an error — `false` is `seedNewUser`'s own default (`seed.ts:31`), the
 * §10.3 "off" banner is then truthful, and SeedNotice has already told the user their defaults are
 * missing. Refusing to load the whole capture view over a missing settings row would be
 * disproportionate.
 *
 * Read-only — no `account.get()`. Never throws (Rule #8).
 */
export async function getCaptureData(): Promise<
  { notes: CaptureNoteDoc[]; people: PersonDoc[]; ai: boolean } | { error: string }
> {
  return withSession(async ({ databases }) => {
    const [notes, people, settings] = await Promise.all([
      captureNotesRepo.listAll(databases), peopleRepo.list(databases), settingsRepo.get(databases),
    ])
    return { notes, people, ai: settings?.ai ?? false }
  }, {
    auth: 'You need to be logged in to view your capture inbox.',
    fail: 'Could not load your capture inbox. Please try again.',
  })
}

/**
 * Persists a new capture note (§10.1). `capturedAt` is stamped SERVER-side — exactly as `saveLog`
 * computes `at` — because the inbox orders on it; a client with a skewed clock would otherwise pin
 * its own notes to the top (or bottom) of the inbox permanently. Omitting `capturedAt` from the
 * parameter type makes a client-supplied value a compile error, not a code review question.
 *
 * `state` is narrowed to the literal `'pending'` (D-M10-2, resolving M9 residual M9-T4-N3): this is
 * one of the create path's two former ways to *represent* `'filed'`, closed so `applyAiProposal`
 * (below) is the ONLY writer of `state: 'filed'` in the codebase — a runtime check would only
 * document the rule; the narrowed parameter makes the other write path unrepresentable. The type
 * flows through `CaptureViewProps.onCreateNote` and `submitCapture` in `src/capture/CaptureView.tsx`
 * (also narrowed, D-M10-15 §5) — both existing call sites there already pass the literal 'pending',
 * so nothing about their runtime behaviour changes.
 *
 * Does NOT call `matchPerson` (T1): `personId` arrives already resolved. T5/T7 run T1's pure
 * matcher client-side against the `people` this loader already handed them, because D15's
 * `ambiguous` branch needs an interactive picker that no server action can show — this mirrors
 * `createTask`, which takes a `TaskCreate` with `personId` already decided.
 *
 * No server-side re-validation of `text` (D6 stance — see `createTask`'s comment).
 */
export async function createCaptureNote(
  input: Omit<CaptureNoteCreate, 'capturedAt' | 'state'> & { state: 'pending' },
): Promise<{ note: CaptureNoteDoc } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const capturedAt = new Date().toISOString()
    const note = await captureNotesRepo.create(databases, userId, { ...input, capturedAt })
    return { note }
  }, {
    auth: 'You need to be logged in to add a note.',
    fail: 'Could not save this note. Please try again.',
  })
}

/**
 * Triages a note to Processed or Dismissed (§10.4). The parameter type is the two-member union,
 * not `CaptureNoteState`, on purpose (D-M9-1): `'filed'` has no writer in M9 and must not get one
 * here — it exists so M10 (AI filing) need not widen a stored enum after rows already exist, and
 * accepting `CaptureNoteState` here *would be* that writer. `'pending'` is excluded too: §10.4
 * defines no un-process gesture. Same move as `CaptureNotePatch` — unrepresentable beats documented.
 *
 * Dismiss is a SOFT delete (D-M9-4): it writes `{ state: 'dismissed' }` and must NEVER call
 * `captureNotesRepo.remove`, which exists only for M14's hard-delete cascade. Wiring Dismiss to
 * `remove` would make an accidental dismiss unrecoverable — the exact failure D-M9-4 prevents.
 *
 * Targets an existing document — no `account.get()` needed, mirroring `updateTask`/`updateEvent`.
 */
export async function setCaptureNoteState(
  id: string, state: 'processed' | 'dismissed',
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await captureNotesRepo.update(databases, id, { state })
    return { ok: true }
  }, {
    auth: 'You need to be logged in to update this note.',
    fail: 'Could not update this note. Please try again.',
  })
}

/**
 * The write behind D15's person picker. Exists SEPARATELY from `setCaptureNoteState` — rather than
 * one `updateCaptureNote(id, patch)`, which `CaptureNotePatch` would happily support and which is
 * what M6's `updateTask` did — because these are two different gestures with two different failure
 * messages: narrowing each one means a triage button can never reassign a person, and the picker
 * can never change a state.
 */
export async function assignCaptureNote(
  id: string, personId: string,
): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await captureNotesRepo.update(databases, id, { personId })
    return { ok: true }
  }, {
    auth: 'You need to be logged in to assign this note.',
    fail: 'Could not assign this note. Please try again.',
  })
}

/**
 * D-M9-8's switch. M9 ships the SWITCH ONLY — turning AI on flips §10.3's banner copy and nothing
 * else happens: no proposal strip, no "Fill out with AI", no Gemini call. M10 builds what this
 * turns on; this action is intentionally inert beyond persisting the flag.
 *
 * Never creates a settings row: `applySeed` is the single creation site, and a second one here
 * would race it while inventing values for `hideSensitive` (a privacy setting), `appLock`,
 * `e2eSync`, `userTimezone` and the digest fields — none of which are M9's to choose. A missing row
 * (the `SeedNotice` state) surfaces again here, verbatim, as `{ error }` rather than the generic
 * `fail` copy: retrying cannot help, because nothing will create the row.
 *
 * Returns the SERVER's resulting value, not the argument, so the banner renders from what was
 * actually stored.
 */
export async function setAiEnabled(on: boolean): Promise<{ ai: boolean } | { error: string }> {
  return withSession(async ({ databases }) => {
    const settings = await settingsRepo.get(databases)
    if (settings === null) {
      return { error: 'Your account settings are missing, so AI auto-filing could not be changed.' }
    }
    const updated = await settingsRepo.update(databases, settings.$id, { ai: on })
    return { ai: updated.ai }
  }, {
    auth: 'You need to be logged in to change this setting.',
    fail: 'Could not change this setting. Please try again.',
  })
}

/**
 * M11's read side (D-M11-14, T3): one `Promise.all` over the five collections the weekly digest's
 * four cards need. Read-only, mirrors `getCaptureData`/`getMapData` — no `account.get()`.
 *
 * Deliberately does NOT load `eventsRepo`: the 🎂 Dates card is profile-sourced only (`weekDates`
 * keeps `src === 'profile'` rows, D-M11-8), so an `EventDoc` read would be a read the digest never
 * uses. `tasks` feeds ◷ Still open, `notes` feeds ✦ Life events, `people`/`sections` feed 🎂/⏳/✦.
 *
 * `settings: null` is NOT an error here — it passes through as-is. A missing settings row is the
 * `SeedNotice` state `settingsRepo.get` documents, and the view (T7) falls back to every card on
 * with `digestDay: 'Sunday'` / `digestTime: '18:00'` / `userTimezone: ''` — the same stance
 * `getCaptureData` takes with `settings?.ai ?? false`. The loader does not refuse to load over a
 * missing row (contrast `setDigestConfig` below, which does, because it has a row to write to).
 */
export async function getDigestData(): Promise<
  { people: PersonDoc[]; sections: SectionDoc[]; tasks: TaskDoc[]; notes: CaptureNoteDoc[]; settings: SettingsDoc | null }
  | { error: string }
> {
  return withSession(async ({ databases }) => {
    const [people, sections, tasks, notes, settings] = await Promise.all([
      peopleRepo.list(databases),
      sectionsRepo.listAll(databases),
      tasksRepo.listAll(databases),
      captureNotesRepo.listAll(databases),
      settingsRepo.get(databases),
    ])
    return { people, sections, tasks, notes, settings }
  }, {
    auth: 'You need to be logged in to view your digest.',
    fail: 'Could not load your digest. Please try again.',
  })
}

/**
 * The digest's one settings write (D-M11-7), modelled on `setAiEnabled` directly above: the day
 * chips, the time input and the four card toggles are one form writing one row through one
 * narrowed patch type, so one action covers all of them rather than a setter per field.
 *
 * `SettingsPatch` is narrowed (T0, widened by D-M14-1) to `'ai' | 'hideSensitive' | 'digestDay' |
 * 'digestTime' | 'digestDates' | 'digestOverdue' | 'digestLife' | 'digestThreads'`, so
 * `appLock`/`e2eSync`/`userTimezone` are unrepresentable in `patch` — a caller trying to write one
 * is a compile error.
 *
 * Mirrors `setAiEnabled`'s missing-row branch exactly, with its own specific copy: retrying cannot
 * help, because nothing will create the row. Returns the SERVER's `updated` doc, never `patch` —
 * the view renders from what was actually committed, not the optimistic guess (D-M11-7).
 */
export async function setDigestConfig(patch: SettingsPatch): Promise<{ settings: SettingsDoc } | { error: string }> {
  return withSession(async ({ databases }) => {
    const settings = await settingsRepo.get(databases)
    if (settings === null) {
      return { error: 'Your account settings are missing, so your digest settings could not be changed.' }
    }
    const updated = await settingsRepo.update(databases, settings.$id, patch)
    return { settings: updated }
  }, {
    auth: 'You need to be logged in to change your digest settings.',
    fail: 'Could not save your digest settings. Please try again.',
  })
}

/**
 * M11's ONE new write action (D-M11-7). The client does NOT send the date — `snoozeTarget(now)`
 * (`src/domain/digest.ts`, T2) is the one owner of "a week out, as a local calendar date"; the
 * server stamps it here, the same discipline `saveLog` uses for `at` and `createCaptureNote` uses
 * for `capturedAt`, so a client with a skewed clock cannot write a value the rest of the app reasons
 * about. Omitting the date from the parameter list makes a client-supplied date a compile error.
 *
 * Returns the updated person (`peopleRepo.update`'s committed `PersonDoc`), so the "Snoozed until
 * {date}" label formats from what the server actually stored — nothing on this path is optimistic.
 *
 * No `null`-settings branch (this writes `people`, not `settings`) and no `bumpLog`: snooze changes
 * `snoozedUntil` only, never `isOverdue` (D-M11-5), so the picker dot must stay amber — there is
 * nothing for a sibling surface to refresh. A missing/unknown person makes `peopleRepo.update`
 * throw, which `withSession`'s catch turns into the generic `{ error: fail }` below.
 */
export async function snoozePerson(personId: string): Promise<{ person: PersonDoc } | { error: string }> {
  return withSession(async ({ databases }) => {
    const person = await peopleRepo.update(databases, personId, { snoozedUntil: snoozeTarget(new Date()) })
    return { person }
  }, {
    auth: 'You need to be logged in to snooze a reminder.',
    fail: 'Could not snooze this reminder. Please try again.',
  })
}

/**
 * M12's read side (D-M12-2, T3): one `Promise.all` over the three collections `src/domain/insights.ts`'s
 * seven derivations need — people (cadence/overdue/new-this-year/intro graph), interactions (monthly
 * count/streak/actual-cadence/balance), and circles (the balance bars). Read-only, mirrors
 * `getMapData`/`getDigestData` — no `account.get()`.
 *
 * Deliberately does NOT load `sections` (Insights reads no section content, D-M12-2) or `settings`
 * (Insights is scope-independent and has no sensitivity dimension — no `readableContentFor('insights',
 * …)` arm exists or is needed). Do not add either "just in case" — every Insights derivation is
 * already reachable from these three collections alone.
 */
export async function getInsightsData(): Promise<
  { people: PersonDoc[]; interactions: InteractionDoc[]; circles: CircleDoc[] } | { error: string }
> {
  return withSession(async ({ databases }) => {
    const [people, interactions, circles] = await Promise.all([
      peopleRepo.list(databases),
      interactionsRepo.listAll(databases),
      circlesRepo.list(databases),
    ])
    return { people, interactions, circles }
  }, {
    auth: 'You need to be logged in to view your insights.',
    fail: 'Could not load your insights. Please try again.',
  })
}

/**
 * M13's read side (D-M13-17, T3): one `Promise.all` over the five collections `src/domain/search.ts`
 * needs — people, sections, interactions, circles, settings — mirroring `getInsightsData` directly
 * above and `getDigestData` exactly. Read-only, no `account.get()`.
 *
 * UNFILTERED and UNSORTED, deliberately. `search`'s archived-person exclusion (D-M13-5) and its
 * deterministic result ordering (D-M13-7) both live in `src/domain/search.ts` alone — a second
 * filtering or ordering rule here would be exactly the cross-task seam that has shipped a defect in
 * M6, M7, M8 and M12 (see `getCaptureData`'s comment above, and `getMapData`'s "every person and
 * every section, UNFILTERED" above that, both of which draw the same line for their own
 * collections). This loader does not compute an active-person set, does not sort sections by
 * `order`, and does not dedupe anything.
 *
 * `settings: null` passes through UNTOUCHED — contrast `getCaptureData`, which collapses
 * `settings?.ai ?? false` right here at the loader. Search does not, because `src/domain/search.ts`
 * must be able to distinguish "no settings row" (the `SeedNotice` state) from an explicit settings
 * row itself; the D-M13-6 fail-closed `{ hideSensitive: true }` default is the domain layer's call,
 * not this loader's.
 *
 * `circles` is loaded even though the other four collections cover every OTHER Search surface,
 * because the Person result row's snippet is `` `${circleName} · ${city}` `` (D-M13-17) — without
 * circles here, every person row would lose half its snippet.
 *
 * `captureNotesRepo` is deliberately NOT loaded (D-M13-19): §14's "what matches" lists interaction
 * notes, not the capture inbox, and the `Notes` chip means meeting-log notes only. `seed.ts` seeds a
 * capture note containing the User-Test word `move`, so a future reader may wonder why it never shows
 * up in search — this is why: the capture inbox is out of scope for M13 by design, not by omission.
 *
 * No scope parameter and no `scopeIds` (D-M13-4): Search is whole-vault, unlike every scope-aware
 * surface — there is nothing here for a scope to narrow.
 */
export async function getSearchData(): Promise<
  { people: PersonDoc[]; sections: SectionDoc[]; interactions: InteractionDoc[]; circles: CircleDoc[]; settings: SettingsDoc | null }
  | { error: string }
> {
  return withSession(async ({ databases }) => {
    const [people, sections, interactions, circles, settings] = await Promise.all([
      peopleRepo.list(databases),
      sectionsRepo.listAll(databases),
      interactionsRepo.listAll(databases),
      circlesRepo.list(databases),
      settingsRepo.get(databases),
    ])
    return { people, sections, interactions, circles, settings }
  }, {
    auth: 'You need to be logged in to search.',
    fail: 'Could not load search. Please try again.',
  })
}

/**
 * M14's settings write (D-M14-4), modelled line-for-line on `setDigestConfig` directly above: one
 * action for BOTH writable toggles — `hideSensitive` and `ai` — through the widened `SettingsPatch`
 * (D-M14-1). Reads the row, refuses over a missing row with its own copy, writes through
 * `settingsRepo.update`, and returns the SERVER's `updated` doc, never `patch` — the view renders
 * from what was actually committed (D-M11-7), not the optimistic guess.
 *
 * `setAiEnabled` above is NOT deleted and NOT re-pointed to this action: `CaptureView` is its
 * caller and is not in M14's diff (D-M14-4). Two actions writing the same row is accepted here —
 * ruled, not an oversight, so a reviewer does not churn on it.
 */
export async function setPrivacySettings(patch: SettingsPatch): Promise<{ settings: SettingsDoc } | { error: string }> {
  return withSession(async ({ databases }) => {
    const settings = await settingsRepo.get(databases)
    if (settings === null) {
      return { error: 'Your account settings are missing, so this setting could not be changed.' }
    }
    const updated = await settingsRepo.update(databases, settings.$id, patch)
    return { settings: updated }
  }, {
    auth: 'You need to be logged in to change this setting.',
    fail: 'Could not change this setting. Please try again.',
  })
}

/**
 * The Settings page load (D-M14-5, widened wave 45 / D-M14-29(b)): one `Promise.all` over six
 * collections — `settings` for the toggle rows, `people`+`circles` for the archive / hard-delete
 * picker (§15.3), and `sections`+`events`+`interactions` for the same picker's per-person cascade
 * counts (D-M14-19) and `PortabilityPanel`'s `planImport` (D-M14-9…13). Read-only, mirrors
 * `getMapData`/`getDigestData`/`getSearchData` — no `account.get()`.
 *
 * `settings: null` passes through as-is, same as `getDigestData`/`getSearchData`: it is the
 * `SeedNotice` state `settingsRepo.get` documents, not an error; the view falls back to a
 * read-only literal exactly as `DigestView`'s `FALLBACK_SETTINGS` does.
 *
 * `sections`/`events`/`interactions` are unfiltered and unsorted, exactly as `people`/`circles`
 * already are — the same one-loader-one-round-of-reads shape `getCalendarData`/`getInsightsData`
 * use for the same three repos, ruled here instead of a second load from either of those (which
 * would re-fetch `people` and `circles` a second time on top of this loader). The vault's SECTION
 * CONTENT (inputs) is still not shipped on every visit for export — `exportVaultAction` reads that
 * separately, on demand (D-M14-6, T5).
 */
export async function getSettingsData(): Promise<
  {
    settings: SettingsDoc | null
    people: PersonDoc[]
    circles: CircleDoc[]
    sections: SectionDoc[]
    events: EventDoc[]
    interactions: InteractionDoc[]
  } | { error: string }
> {
  return withSession(async ({ databases }) => {
    const [settings, people, circles, sections, events, interactions] = await Promise.all([
      settingsRepo.get(databases),
      peopleRepo.list(databases),
      circlesRepo.list(databases),
      sectionsRepo.listAll(databases),
      eventsRepo.listAll(databases),
      interactionsRepo.listAll(databases),
    ])
    return { settings, people, circles, sections, events, interactions }
  }, {
    auth: 'You need to be logged in to view your settings.',
    fail: 'Could not load your settings. Please try again.',
  })
}

/** D-M10-5's `ApplyResult` refusal-reason union, isolated so the copy table below is keyed by it. */
type ApplyRefusalReason = Extract<ApplyResult, { ok: false }>['reason']

/**
 * D-M10-15 §3: one user-facing sentence per `ApplyResult` refusal reason, keyed by the reason union
 * itself — adding a seventh reason to `aiFiling.ts` is a compile error HERE, not a silent
 * fallthrough. This action never re-derives WHY a proposal was refused; `applyProposal` already
 * decided, this only names it. Never collapse two reasons onto one string, and never add a
 * `default`/fallback arm that would absorb a future reason (both would defeat the point of keying on
 * the union).
 */
const APPLY_REFUSAL_COPY: Record<ApplyRefusalReason, string> = {
  'missing-section': "That section no longer exists, so this proposal can't be applied.",
  'sensitive': "That section is now marked sensitive, so AI can't fill it.",
  'missing-field': 'That field could not be found — it may have been renamed, removed, or now shares its label with another field.',
  'not-empty': 'That field has already been filled.',
  'unsupported-type': "That field's type can no longer be filled by AI.",
  'invalid-value': 'The proposed value is no longer valid.',
}

/**
 * D-M10-7 / D-M10-15: the click that applies a stored AI proposal. `src/domain/aiFiling.ts`'s
 * `applyProposal` (T1, 100%-gated) decides everything about whether the proposal may be applied —
 * this action loads, calls it, maps the answer to copy, and performs the two writes in a FIXED
 * order. Steps, in order — the order is the contract:
 *
 *   1. Load the note (`captureNotesRepo.get`, T4's addition, reused here — no second reader).
 *      `note.proposal === null` -> refuse, nothing written.
 *   2. Load `settings` (needed for `applyProposal` too, not just this gate) and refuse when AI is
 *      off (D-M10-15 §1) — the same "a missing row means off" precedent `getCaptureData` and the
 *      propose route already use. Without this, turning AI off would only be half a switch: a note
 *      that already carries a proposal would still offer "Fill out with AI" and the click would
 *      still write, contradicting the banner directly above it.
 *      Then load the section the proposal names, with its OWN narrow catch to `null` (D-M10-15 §2):
 *      `sectionsRepo.get` THROWS on a missing row, and letting that throw reach `withSession`'s
 *      generic catch would make `applyProposal`'s `'missing-section'` arm unreachable in production
 *      and hand the user the generic failure copy for a case the domain module has a specific
 *      answer to. A section that loaded fine is then re-checked against the note's OWN person
 *      (D-M10-15 §6): `applyProposal` only knows `section.$id === proposal.sectionId` (T1's I1) — it
 *      never sees the note, so it cannot tell a section that changed owners from one that didn't. A
 *      mismatch is folded into the same `null` the narrow catch above already produces, the same
 *      "honest reading" (the section is no longer a section OF this note's person) rather than a new
 *      return statement or a seventh reason.
 *   3. `applyProposal` re-validates against this freshly loaded data — the section may have been
 *      renamed, deleted, hand-filled, or flagged sensitive since the proposal was made. `{ ok:
 *      false }` -> the reason's own copy (D-M10-15 §3, `APPLY_REFUSAL_COPY` above), nothing written.
 *   4. Write the section's new `inputs`. This is the real work. If this throws, the generic
 *      `withSession` catch applies and the note stays `'pending'` with its proposal untouched — the
 *      user can retry.
 *   5. ONLY THEN mark the note `'filed'` — the M7-I1 lesson restated: the section write must land
 *      before the note claims it did. If THIS throws, the value IS filed, so it gets its OWN catch
 *      and its own copy saying so (D-M10-15 §4) rather than the generic copy, which would wrongly
 *      imply nothing happened. The action does not return `section` on that path — `CaptureView`
 *      never holds sections, so a `{ section, error }` member would be a union shape with no
 *      consumer (M7's residual N3).
 *
 * Deliberately does NOT gate on `note.state` (D-M10-15 §4, corrected 2026-07-31 T5 re-review M2).
 * NOT because a terminal note fails closed on its own — it does not, in general: `applyProposal`'s
 * re-check only refuses a terminal note once its target field is no longer empty, which a `'filed'`
 * note's OWN proposal guarantees but `'processed'`/`'dismissed'` (or a `'filed'` note hand-cleared
 * afterward) do not. This path is safe for two other reasons instead: the strip that triggers this
 * action never renders for a terminal note (D-M10-8 — only a `pending` note with `ai === true` gets
 * one), and applying a still-valid proposal is harmless even when offered. The propose route's
 * `state === 'pending'` clause exists only to avoid billing a Gemini call (D-M10-14 §4); there is no
 * equivalent cost here, so a gate would buy nothing even if the UI did offer this path.
 *
 * `applyAiProposal` is the ONLY writer of `state: 'filed'` in the codebase (D-M10-2) — see
 * `createCaptureNote`'s narrowed parameter above, the other half of that closure.
 */
export async function applyAiProposal(
  noteId: string,
): Promise<{ note: CaptureNoteDoc; section: SectionDoc } | { error: string }> {
  return withSession(async ({ databases }) => {
    const note = await captureNotesRepo.get(databases, noteId)
    const { proposal } = note
    if (proposal === null) {
      return { error: 'This note has no AI proposal to apply.' }
    }

    const settings = await settingsRepo.get(databases)
    if (settings === null || settings.ai === false) {
      return { error: "AI auto-filing is off, so this proposal can't be applied. Turn it on to try again." }
    }

    let section: SectionDoc | null
    try {
      section = await sectionsRepo.get(databases, proposal.sectionId)
    } catch {
      section = null
    }

    // D-M10-15 §6 (T5 re-review M3): `applyProposal` checks `section.$id === proposal.sectionId`
    // (T1's I1) but never sees the NOTE, so it cannot detect a section that changed owners since the
    // proposal was made. Not reachable today (a note acquires a person exactly once, via a D15
    // picker keyed on `personId === ''`), but the starter Personal Info template is instantiated
    // identically on every person, so a stale `proposal.sectionId` pointing at another person's
    // section would otherwise be an invisible wrong-person write the moment a re-assignment gesture
    // exists. Folded into the same `null` the narrow catch above already produces — after this rule
    // the section is not a section OF this note's person, which is the honest reading, and it needs
    // no seventh reason.
    if (section !== null && section.personId !== note.personId) {
      section = null
    }

    const result = applyProposal(proposal, section, settings)
    if (!result.ok) {
      return { error: APPLY_REFUSAL_COPY[result.reason] }
    }

    // N1: no `section === null` narrowing branch needed here. `applyProposal`'s own first two
    // checks refuse before this point whenever `section === null` OR `section.$id !==
    // proposal.sectionId` (both -> reason: 'missing-section', aiFiling.ts:385-386), so `result.ok
    // === true` has already PROVED `section !== null` and `section.$id === proposal.sectionId`.
    // Writing to `proposal.sectionId` — a plain `string`, never `SectionDoc | null` — reaches that
    // same, now-proven-correct id without re-deriving a narrowing check TS can't make from
    // `applyProposal`'s return type alone, and without a dead branch that exists only to satisfy it.
    const updatedSection = await sectionsRepo.update(databases, proposal.sectionId, { inputs: result.inputs })

    let filedNote: CaptureNoteDoc
    try {
      filedNote = await captureNotesRepo.update(databases, noteId, { state: 'filed' })
    } catch {
      return {
        error: "Saved the value, but couldn't mark this note as filed. Trying again will say the field "
          + "is already filled — that's expected. Use Mark as processed to clear it.",
      }
    }

    return { note: filedNote, section: updatedSection }
  }, {
    auth: 'You need to be logged in to apply this proposal.',
    fail: 'Could not apply this proposal. Please try again.',
  })
}

// =================================================================================================
// M14 T5 — the write paths (D-M14-15, D-M14-16, D-M14-11, D-M14-18, D-M14-6/7)
// =================================================================================================

/**
 * D-M14-15: archive is a REVERSIBLE toggle, one action for both directions — an archive with no
 * un-archive is a soft delete pretending to be reversible (§15.3's whole point). Targets an
 * existing document — no `account.get()` needed, mirroring `updateSection`/`updateEvent`. Returns
 * the committed `PersonDoc` (D-M11-7's "render from what was actually stored" discipline).
 */
export async function setPersonArchived(
  personId: string, archived: boolean,
): Promise<{ person: PersonDoc } | { error: string }> {
  return withSession(async ({ databases }) => {
    const person = await peopleRepo.update(databases, personId, { archived })
    return { person }
  }, {
    auth: 'You need to be logged in to change this person\'s archived status.',
    fail: 'Could not update this person. Please try again.',
  })
}

/**
 * D-M14-16: the hard-delete cascade, in a FIXED order — a contract, not an implementation detail,
 * so a part-way failure leaves orphaned children (recoverable, visible) rather than dangling edges
 * (invisible):
 *
 *   1. Read the person FIRST. `peopleRepo.get` throws on a missing id, and that throw propagates
 *      straight to `withSession`'s generic catch — nothing below this line has run yet.
 *   2. Delete every child row. The seven reads run CONCURRENTLY (`Promise.all` — nothing about
 *      order depends on the READS, only on the writes that follow), then every delete is awaited
 *      SEQUENTIALLY. `events` has no `listByPerson` (unlike the other five child repos) so it is
 *      filtered out of `eventsRepo.listAll` here; `captureNotes` likewise has no `listByPerson`
 *      (its own doc comment forbids adding one, M14-T5 brief) — filtered out of
 *      `captureNotesRepo.listAll` to MATCHED notes only (`personId === id`); an unmatched note
 *      (`personId === ''`) is never touched, and neither is a note belonging to anyone else.
 *   3. Tombstone every inbound `viaId` edge: for each OTHER person whose `viaId === personId`,
 *      write `{ viaId: REMOVED_VIA_ID }` — a patch that carries NO `met` key at all, so `met` is
 *      left completely untouched (D-M14-17 renders the tombstone from it).
 *   4. Delete the person LAST.
 */
export async function hardDeletePerson(personId: string): Promise<{ ok: true } | { error: string }> {
  return withSession(async ({ databases }) => {
    await peopleRepo.get(databases, personId)

    const [sections, interactions, tasks, events, gifts, giftHistory, notes, people] = await Promise.all([
      sectionsRepo.listByPerson(databases, personId),
      interactionsRepo.listByPerson(databases, personId),
      tasksRepo.listByPerson(databases, personId),
      eventsRepo.listAll(databases),
      giftsRepo.listByPerson(databases, personId),
      giftHistoryRepo.listByPerson(databases, personId),
      captureNotesRepo.listAll(databases),
      peopleRepo.list(databases),
    ])

    for (const s of sections) await sectionsRepo.remove(databases, s.$id)
    for (const i of interactions) await interactionsRepo.remove(databases, i.$id)
    for (const t of tasks) await tasksRepo.remove(databases, t.$id)
    for (const e of events.filter((ev) => ev.personId === personId)) await eventsRepo.remove(databases, e.$id)
    for (const g of gifts) await giftsRepo.remove(databases, g.$id)
    for (const h of giftHistory) await giftHistoryRepo.remove(databases, h.$id)
    for (const n of notes.filter((note) => note.personId === personId)) await captureNotesRepo.remove(databases, n.$id)

    for (const child of people.filter((p) => p.viaId === personId)) {
      await peopleRepo.update(databases, child.$id, { viaId: REMOVED_VIA_ID })
    }

    await peopleRepo.remove(databases, personId)
    return { ok: true }
  }, {
    auth: 'You need to be logged in to delete this person.',
    fail: 'Could not delete this person. Please try again.',
  })
}

/**
 * D-M14-13's fill branch, replayed verbatim (D-M14-11): merges `plan.pairs` into the EXISTING
 * `fields` input at `plan.sectionId`/`plan.inputIndex` by KEY — a pair whose key is already
 * present gets its `v` overwritten (this is only ever reached for a pair the plan already proved
 * was empty or absent, D-M14-12's fill rule; a genuine conflict is never in `pairs`), a pair whose
 * key is absent is appended. A stale target (the section, or that exact input, no longer matching
 * the shape the plan was computed against) THROWS, which the caller's per-row try/catch turns into
 * a failed row rather than a silent wrong-index write.
 *
 * The guard below has two arms — `target === undefined` (the planned `inputIndex` is now out of
 * range) and `target.type !== 'fields'` (the index is in range but the shape changed) — and only
 * the second is independently observable from outside this function (T5 re-review F2). Dropping
 * ONLY the `undefined` arm still throws on an out-of-range index (`target.type` reads a property of
 * `undefined`), and `applyImportAction`'s `catch { peopleFailed += 1 }` above discards every thrown
 * message, so both arms produce the identical externally-visible outcome: no section write, one
 * failed row. The `undefined` arm exists for TypeScript narrowing (`target.value` below needs
 * `target` proven not `undefined`) and for a more specific message during local debugging, not for
 * a behaviour this build can tell apart from the type check — `noUncheckedIndexedAccess` is off, so
 * `tsc` does not hold this arm either. `actions.test.ts`'s out-of-range test below pins the
 * OUTCOME (failed row, no write), not this arm specifically; see its own comment for why exposing
 * this function to a caller that could tell the arms apart is not worth doing for that alone.
 *
 * D-M14-30(b): `plan.pairs` can be EMPTY — `buildContactSectionPlan` collapses to `null` only when
 * `pairs` AND `conflicts` are both empty, so a conflicts-only fill (every incoming Contact field
 * disagreed with what is stored) reaches here with nothing to merge. The loop below is then a
 * no-op over an empty array, but writing `sectionsRepo.update` anyway would still bump the
 * section's `updatedAt` over byte-identical `inputs` — a write with no change. Returns before that
 * write when there is nothing to apply.
 */
async function applyContactSectionFill(
  databases: Databases, plan: Extract<ContactSectionPlan, { op: 'fill' }>,
): Promise<void> {
  const section = await sectionsRepo.get(databases, plan.sectionId)
  const target = section.inputs[plan.inputIndex]
  if (target === undefined || target.type !== 'fields') {
    throw new Error('This Contact section no longer matches the plan.')
  }
  if (plan.pairs.length === 0) return
  const value = [...target.value]
  for (const pair of plan.pairs) {
    const idx = value.findIndex((p) => p.k === pair.k)
    if (idx === -1) value.push(pair)
    else value[idx] = { ...value[idx], v: pair.v }
  }
  const inputs = [...section.inputs]
  inputs[plan.inputIndex] = { ...target, value }
  await sectionsRepo.update(databases, plan.sectionId, { inputs })
}

/** D-M14-13's create branch, replayed verbatim (D-M14-11): appends a fresh Contact section built
 *  entirely from the plan's own fields — nothing here is re-derived. */
async function applyContactSectionCreate(
  databases: Databases, userId: string, personId: string, plan: Extract<ContactSectionPlan, { op: 'create' }>,
): Promise<void> {
  await sectionsRepo.create(databases, userId, {
    personId, title: plan.title, description: plan.description, sensitive: plan.sensitive, order: plan.order,
    inputs: [{ type: 'fields', label: 'Contact', value: plan.pairs }],
  })
}

/**
 * D-M14-11: `applyImportAction(plan)` writes EXACTLY what the plan says — it does not re-match,
 * re-parse or re-decide. The preview the user approved and the writes that happen are the same
 * object; this function never imports `planImport` or anything from D-M14-9's matching predicate.
 * A `merge` row whose `personId` no longer resolves at write time (its person was deleted between
 * preview and apply) is reported FAILED, never silently re-matched — each row's whole write is
 * wrapped in its own try/catch so one failed row does not abort the rest of the import.
 *
 * A `create` row goes through `peopleRepo.createPerson` (name + circle) and is THEN filled — every
 * new-person default (D9's cadence, `avatarHue`) comes from the one existing owner of those
 * defaults. `contactSection` (D-M14-13) is replayed via the two helpers above.
 *
 * D-M14-30(g): `row.fills.length > 0` guards against a no-op `peopleRepo.update` with an empty
 * patch — the same defect class as `applyContactSectionFill`'s own guard above, one row-write
 * later. D-M14-30(b)'s conflicts-only fixture (a merge row with `fills: []` and a non-null
 * `contactSection`) closes both in one test: `actions.test.ts`'s "writes NOTHING to the section"
 * case also asserts the PEOPLE collection sees no write.
 */
export interface ApplyImportSummary {
  peopleCreated: number
  peopleMerged: number
  peopleFailed: number
  eventsCreated: number
  eventsFailed: number
}

export async function applyImportAction(plan: ImportPlan): Promise<ApplyImportSummary | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const summary: ApplyImportSummary = {
      peopleCreated: 0, peopleMerged: 0, peopleFailed: 0, eventsCreated: 0, eventsFailed: 0,
    }

    for (const row of plan.rows) {
      if (row.kind === 'skip') continue
      try {
        let personId: string
        if (row.kind === 'create') {
          const person = await peopleRepo.createPerson(databases, userId, { name: row.sourceName, circleId: row.circleId })
          personId = person.$id
        } else {
          await peopleRepo.get(databases, row.personId)
          personId = row.personId
        }

        if (row.fills.length > 0) {
          const patch: Partial<Pick<PersonDoc, FillableField>> = {}
          for (const fill of row.fills) patch[fill.field] = fill.value
          await peopleRepo.update(databases, personId, patch)
        }

        if (row.contactSection !== null) {
          if (row.contactSection.op === 'create') {
            await applyContactSectionCreate(databases, userId, personId, row.contactSection)
          } else {
            await applyContactSectionFill(databases, row.contactSection)
          }
        }

        if (row.kind === 'create') summary.peopleCreated += 1
        else summary.peopleMerged += 1
      } catch {
        summary.peopleFailed += 1
      }
    }

    for (const ev of plan.events) {
      if (ev.kind === 'skip') continue
      try {
        await peopleRepo.get(databases, ev.personId)
        await eventsRepo.create(databases, userId, { personId: ev.personId, title: ev.title, date: ev.date })
        summary.eventsCreated += 1
      } catch {
        summary.eventsFailed += 1
      }
    }

    return summary
  }, {
    auth: 'You need to be logged in to import.',
    fail: 'Could not import. Please try again.',
  })
}

/** Pages `Query.limit(100)` from the START of `collectionId` and deletes every row it sees,
 *  repeating until a page comes back empty. Never a cursor: each delete shrinks the collection, so
 *  re-listing from the start always sees the next batch of survivors — correct at any size, unlike
 *  a single unpaged `listDocuments` call which would silently stop at the first 100 rows. */
async function deleteAllDocuments(databases: Databases, collectionId: string): Promise<void> {
  for (;;) {
    const res = await databases.listDocuments(DB_ID, collectionId, [Query.limit(100)])
    if (res.documents.length === 0) break
    for (const doc of res.documents) {
      await databases.deleteDocument(DB_ID, collectionId, doc.$id)
    }
  }
}

/**
 * D-M14-18: deletes every document the session can see across all TWELVE `COLLECTIONS` (that's
 * exactly the user's own rows — `documentSecurity` + `ownerPermissions` guarantee it), then
 * re-seeds through the SAME functions the app already uses to provision an account: `applySeed`
 * (today only called at signup, `app/(auth)/actions.ts`) recreates settings/circles/templates, and
 * `applyDemoSeed` (already `loadDemoDataAction`'s own seeding call above) layers the demo people on
 * top. No second seeding path: after a full wipe there are no circles left for `applyDemoSeed` to
 * resolve a name against, so `applySeed` has to run FIRST — the same order a brand-new signup
 * follows.
 *
 * A reset must PRESERVE the caller's timezone (D-M14-18, wave 39): `seedNewUser`'s own default is
 * `'UTC'`, and signup is the only OTHER call site, which passes the browser's `tz` — a reset that
 * called `seedNewUser(userId)` with no second argument would silently relocate a Europe/Vienna
 * user to UTC, and M11's digest schedules against exactly that field. The existing settings row's
 * `userTimezone` is read HERE, before the wipe below deletes it; `'UTC'` is the fallback only when
 * no settings row exists at all (the unchanged, pre-existing default). A reset is "reload the demo
 * data", not "re-onboard me" — nothing about clearing demo rows implies discarding a setting the
 * user may have changed deliberately.
 */
export async function resetDemoAction(): Promise<{ created: number } | { error: string }> {
  return withSession(async ({ databases, account }) => {
    const { $id: userId } = await account.get()
    const existingSettings = await settingsRepo.get(databases)
    const timezone = existingSettings?.userTimezone ?? 'UTC'
    for (const collectionId of Object.values(COLLECTIONS)) {
      await deleteAllDocuments(databases, collectionId)
    }
    await applySeed(databases, userId, seedNewUser(userId, timezone))
    const circles = await circlesRepo.list(databases)
    return applyDemoSeed(databases, userId, circles)
  }, {
    auth: 'You need to be logged in to reset your demo data.',
    fail: 'Could not reset your demo data. Please try again.',
  })
}

/**
 * D-M14-6: the export runs on the SERVER, on demand, and returns a plain string — the browser
 * download (`downloadFile`, T7) is a separate concern (D-M14-20: exactly one Blob/anchor dance).
 * Reads exactly what `exportMarkdown` renders — people, circles, sections, templates, in one
 * `Promise.all` — never the whole vault. `templates` is mapped to `SectionTemplate[]`, never
 * `SectionTemplateDoc[]` (D-M14-26): an `$id` from one account means nothing in another.
 */
export async function exportVaultAction(): Promise<{ markdown: string } | { error: string }> {
  return withSession(async ({ databases }) => {
    const [people, circles, sections, templateDocs] = await Promise.all([
      peopleRepo.list(databases),
      circlesRepo.list(databases),
      sectionsRepo.listAll(databases),
      sectionTemplatesRepo.listAll(databases),
    ])
    const templates: SectionTemplate[] = templateDocs.map(({ $id, ...template }) => {
      void $id
      return template
    })
    const vault: VaultSnapshot = { people, circles, sections, templates, exportedAt: new Date().toISOString() }
    return { markdown: exportMarkdown(vault) }
  }, {
    auth: 'You need to be logged in to export your data.',
    fail: 'Could not export your data. Please try again.',
  })
}

/**
 * D-M14-6: the calendar's own export, the same server-on-demand shape as `exportVaultAction`.
 * Reads exactly what `getCalendarData` reads, computes the EVERYONE-scoped merged stream
 * (`collect(…, EVERYONE)` — mirroring `CalendarView.tsx`'s own `.ics` export call, M5 T6), and
 * renders it with `toICS`. Both export actions are pure-domain calls over a server-side read; the
 * client only ever holds the finished string.
 */
export async function exportCalendarAction(): Promise<{ ics: string } | { error: string }> {
  return withSession(async ({ databases }) => {
    const [events, people, sections, tasks] = await Promise.all([
      eventsRepo.listAll(databases), peopleRepo.list(databases), sectionsRepo.listAll(databases),
      tasksRepo.listAll(databases),
    ])
    const everyone = collect({ userEvents: events, people, sections, tasks }, EVERYONE)
    return { ics: toICS(everyone, people, new Date()) }
  }, {
    auth: 'You need to be logged in to export your calendar.',
    fail: 'Could not export your calendar. Please try again.',
  })
}
