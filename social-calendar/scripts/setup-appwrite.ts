import 'dotenv/config'
import { createAdminClient } from '../src/data/appwrite'
import { DB_ID, COLLECTIONS } from '../src/data/schema'
import { Permission, Role, DatabasesIndexType } from 'node-appwrite'

async function ensure(fn: () => Promise<unknown>, label: string) {
  try { await fn(); console.log('created', label) }
  catch (e) { if ((e as { code?: number })?.code === 409) console.log('exists ', label); else throw e }
}

/**
 * Idempotency for plan-limited resources (databases, collections). Appwrite
 * evaluates the plan quota BEFORE the id conflict, so re-creating one that
 * already exists on a maxed-out plan fails with 403
 * `additional_resource_not_allowed` — not the 409 `ensure()` swallows — which
 * aborted this script on the first line of main() and made the whole bootstrap
 * un-re-runnable. So: ask whether it exists, and only create when it does not.
 */
async function ensureOnce(read: () => Promise<unknown>, create: () => Promise<unknown>, label: string) {
  try {
    await read()
    console.log('exists ', label)
    return
  } catch (e) {
    if ((e as { code?: number })?.code !== 404) throw e
  }
  await ensure(create, label)
}

/**
 * Attributes have the same ordering problem as ensureOnce, but with yet
 * another status code: Appwrite validates a collection's attribute
 * count/row-size limit BEFORE checking whether the attribute key already
 * exists, so re-creating an attribute that's already there on a
 * fully-provisioned collection fails with 400 `attribute_limit_exceeded`
 * rather than the 409 `ensure()` watches for — which aborted main() the same
 * way the untreated 403 used to (see ensureOnce above), just one step further
 * in. There's no cheap per-attribute existence probe the way
 * databases.get()/getCollection() gives ensureOnce one for db/collection, so
 * rather than adding yet another status-code special case, read a
 * collection's current attribute keys ONCE and skip creation outright for any
 * key already present — no API call, no error code, on the common
 * (already-provisioned) path at all.
 */
async function attributeKeysOf(read: () => Promise<{ attributes: { key: string }[] }>): Promise<Set<string>> {
  const { attributes } = await read()
  return new Set(attributes.map((a) => a.key))
}

async function ensureAttribute(existingKeys: Set<string>, key: string, create: () => Promise<unknown>, label: string) {
  if (existingKeys.has(key)) { console.log('exists ', label); return }
  await ensure(create, label)
}

/**
 * F2: Appwrite provisions attributes asynchronously. On a fresh DB, `createIndex` fired right
 * after `createStringAttribute` can hit the attribute while it's still `processing` and fail
 * with `attribute_not_available` (400) — this happened on the live run for
 * sections.personId_idx. Poll the attribute (via the same getCollection() shape attributeKeysOf
 * already reads, just keeping `status` this time) until it reaches the terminal `available`
 * status (node_modules/node-appwrite Models.AttributeString.status) before creating an index
 * that depends on it. No-op on the already-provisioned re-run path: the attribute is already
 * `available` on the first read, so this returns immediately with no delay.
 */
async function waitForAttributeAvailable(
  read: () => Promise<{ attributes: { key: string; status?: string }[] }>,
  key: string,
  label: string,
) {
  const maxAttempts = 20
  const delayMs = 500
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const { attributes } = await read()
    if (attributes.find((a) => a.key === key)?.status === 'available') return
    if (attempt < maxAttempts - 1) await new Promise((resolve) => setTimeout(resolve, delayMs))
  }
  throw new Error(`attribute ${label} did not become available in time`)
}

async function main() {
  const { databases } = createAdminClient()
  await ensureOnce(() => databases.get(DB_ID), () => databases.create(DB_ID, 'Social Calendar'), `db ${DB_ID}`)
  for (const id of Object.values(COLLECTIONS)) {
    await ensureOnce(
      () => databases.getCollection(DB_ID, id),
      () => databases.createCollection(DB_ID, id, id, [Permission.create(Role.users())], true /* documentSecurity */),
      `collection ${id}`,
    )
  }
  // Attributes are added per-collection in the milestone that first uses each collection.
  // M0 needs `circles`, `sectionTemplates`, and `settings` attributes for signup seeding:
  const circleKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.circles))
  await ensureAttribute(circleKeys, 'name', () => databases.createStringAttribute(DB_ID, COLLECTIONS.circles, 'name', 64, true), 'circles.name')
  await ensureAttribute(circleKeys, 'order', () => databases.createIntegerAttribute(DB_ID, COLLECTIONS.circles, 'order', true), 'circles.order')
  // M1 provisions `updatedAt` (optional) before making it required — see roadmap I7.
  await ensureAttribute(circleKeys, 'updatedAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.circles, 'updatedAt', 32, false), 'circles.updatedAt')

  const settingsKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.settings))
  await ensureAttribute(settingsKeys, 'userTimezone', () => databases.createStringAttribute(DB_ID, COLLECTIONS.settings, 'userTimezone', 64, false), 'settings.userTimezone')
  // M11 (D-M11-4) adds the four §12.1 digest section toggles to this same boolean loop.
  for (const b of ['appLock', 'e2eSync', 'hideSensitive', 'ai', 'digestDates', 'digestOverdue', 'digestLife', 'digestThreads']) {
    await ensureAttribute(settingsKeys, b, () => databases.createBooleanAttribute(DB_ID, COLLECTIONS.settings, b, false), `settings.${b}`)
  }
  await ensureAttribute(settingsKeys, 'digestDay', () => databases.createStringAttribute(DB_ID, COLLECTIONS.settings, 'digestDay', 16, false), 'settings.digestDay')
  await ensureAttribute(settingsKeys, 'digestTime', () => databases.createStringAttribute(DB_ID, COLLECTIONS.settings, 'digestTime', 16, false), 'settings.digestTime')

  const sectionTemplateKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.sectionTemplates))
  await ensureAttribute(sectionTemplateKeys, 'title', () => databases.createStringAttribute(DB_ID, COLLECTIONS.sectionTemplates, 'title', 128, true), 'sectionTemplates.title')
  await ensureAttribute(sectionTemplateKeys, 'payload', () => databases.createStringAttribute(DB_ID, COLLECTIONS.sectionTemplates, 'payload', 8192, true), 'sectionTemplates.payload')

  // M1 is the first milestone to use `people` (T1: people/circles schema + repos).
  const peopleKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.people))
  await ensureAttribute(peopleKeys, 'name', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'name', 128, true), 'people.name')
  await ensureAttribute(peopleKeys, 'circleId', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'circleId', 36, true), 'people.circleId')
  await ensureAttribute(peopleKeys, 'city', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'city', 64, false), 'people.city')
  await ensureAttribute(peopleKeys, 'country', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'country', 64, false), 'people.country')
  await ensureAttribute(peopleKeys, 'hue', () => databases.createIntegerAttribute(DB_ID, COLLECTIONS.people, 'hue', true), 'people.hue')
  await ensureAttribute(peopleKeys, 'cadenceEvery', () => databases.createIntegerAttribute(DB_ID, COLLECTIONS.people, 'cadenceEvery', true), 'people.cadenceEvery')
  await ensureAttribute(peopleKeys, 'cadenceUnit', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'cadenceUnit', 16, true), 'people.cadenceUnit')
  await ensureAttribute(peopleKeys, 'lastContactAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'lastContactAt', 32, false), 'people.lastContactAt')
  await ensureAttribute(peopleKeys, 'addr', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'addr', 256, false), 'people.addr')
  await ensureAttribute(peopleKeys, 'lat', () => databases.createFloatAttribute(DB_ID, COLLECTIONS.people, 'lat', false), 'people.lat')
  await ensureAttribute(peopleKeys, 'lng', () => databases.createFloatAttribute(DB_ID, COLLECTIONS.people, 'lng', false), 'people.lng')
  await ensureAttribute(peopleKeys, 'bday', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'bday', 16, false), 'people.bday')
  await ensureAttribute(peopleKeys, 'tz', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'tz', 64, false), 'people.tz')
  await ensureAttribute(peopleKeys, 'viaId', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'viaId', 36, false), 'people.viaId')
  await ensureAttribute(peopleKeys, 'met', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'met', 256, false), 'people.met')
  await ensureAttribute(peopleKeys, 'archived', () => databases.createBooleanAttribute(DB_ID, COLLECTIONS.people, 'archived', false), 'people.archived')
  // M11 (D-M11-5): 'YYYY-MM-DD' or '' — size 16 matches people.bday, the other 'YYYY-MM-DD' attribute.
  await ensureAttribute(peopleKeys, 'snoozedUntil', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'snoozedUntil', 16, false), 'people.snoozedUntil')
  await ensureAttribute(peopleKeys, 'updatedAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.people, 'updatedAt', 32, false), 'people.updatedAt')

  // M2 T3 (D5, deferred-live — not run against Appwrite this milestone; not exercised by
  // any test). `payload` is the JSON⇄object boundary for `inputs` (sectionsRepo.ts), same
  // pattern as `sectionTemplates.payload` above.
  const sectionsKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.sections))
  await ensureAttribute(sectionsKeys, 'personId', () => databases.createStringAttribute(DB_ID, COLLECTIONS.sections, 'personId', 36, true), 'sections.personId')
  await ensureAttribute(sectionsKeys, 'order', () => databases.createIntegerAttribute(DB_ID, COLLECTIONS.sections, 'order', true), 'sections.order')
  await ensureAttribute(sectionsKeys, 'title', () => databases.createStringAttribute(DB_ID, COLLECTIONS.sections, 'title', 128, true), 'sections.title')
  await ensureAttribute(sectionsKeys, 'description', () => databases.createStringAttribute(DB_ID, COLLECTIONS.sections, 'description', 512, false), 'sections.description')
  await ensureAttribute(sectionsKeys, 'sensitive', () => databases.createBooleanAttribute(DB_ID, COLLECTIONS.sections, 'sensitive', false), 'sections.sensitive')
  await ensureAttribute(sectionsKeys, 'payload', () => databases.createStringAttribute(DB_ID, COLLECTIONS.sections, 'payload', 16384, true), 'sections.payload')
  // `updatedAt` is written by sectionsRepo.create/update on every write (like people.updatedAt /
  // circles.updatedAt above) — omitting it made section writes fail "Unknown attribute: updatedAt".
  await ensureAttribute(sectionsKeys, 'updatedAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.sections, 'updatedAt', 32, false), 'sections.updatedAt')
  // Indexed for per-person list (D1): `sectionsRepo.listByPerson`'s Query.equal('personId', …).
  // No cheap existence-probe for indexes (unlike attributeKeysOf for attributes), so this
  // relies on `ensure()` treating a 409 as "already exists". F2: wait for the personId attribute
  // to finish provisioning first — see waitForAttributeAvailable above.
  await waitForAttributeAvailable(() => databases.getCollection(DB_ID, COLLECTIONS.sections), 'personId', 'sections.personId')
  await ensure(() => databases.createIndex(DB_ID, COLLECTIONS.sections, 'personId_idx', DatabasesIndexType.Key, ['personId']), 'sections.personId_idx')

  // M4 T0 (D6, deferred-live — not run against Appwrite this milestone; not exercised by any test).
  // `interactions` is the single write-path for contact history (§4). A row is one logged interaction:
  // `at` (ISO datetime) is both the timeline sort key and the cadence timestamp `actualCadence` reads,
  // so it is a real stored field (seeded history can pre-date `$createdAt`), not derived from `$createdAt`.
  // `type` holds one of the six interaction kinds (§4). `updatedAt` is stamped by interactionsRepo on
  // every write, exactly like sections/people above (omitting it would fail "Unknown attribute: updatedAt").
  const interactionKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.interactions))
  await ensureAttribute(interactionKeys, 'personId', () => databases.createStringAttribute(DB_ID, COLLECTIONS.interactions, 'personId', 36, true), 'interactions.personId')
  await ensureAttribute(interactionKeys, 'type', () => databases.createStringAttribute(DB_ID, COLLECTIONS.interactions, 'type', 32, true), 'interactions.type')
  await ensureAttribute(interactionKeys, 'note', () => databases.createStringAttribute(DB_ID, COLLECTIONS.interactions, 'note', 2048, true), 'interactions.note')
  await ensureAttribute(interactionKeys, 'at', () => databases.createStringAttribute(DB_ID, COLLECTIONS.interactions, 'at', 32, true), 'interactions.at')
  await ensureAttribute(interactionKeys, 'updatedAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.interactions, 'updatedAt', 32, false), 'interactions.updatedAt')
  // Indexes: `personId` for the per-person Timeline tab (interactionsRepo.listByPerson's Query.equal),
  // and `at` for both timelines' newest-first `Query.orderDesc('at')` — the global Timeline (§11) lists
  // ALL interactions with no equality filter, so its sort attribute is indexed (unlike sections.order,
  // which is only ever ordered within a single-person filter). F2: wait for each attribute to finish
  // provisioning before indexing it — see waitForAttributeAvailable above.
  await waitForAttributeAvailable(() => databases.getCollection(DB_ID, COLLECTIONS.interactions), 'personId', 'interactions.personId')
  await ensure(() => databases.createIndex(DB_ID, COLLECTIONS.interactions, 'personId_idx', DatabasesIndexType.Key, ['personId']), 'interactions.personId_idx')
  await waitForAttributeAvailable(() => databases.getCollection(DB_ID, COLLECTIONS.interactions), 'at', 'interactions.at')
  await ensure(() => databases.createIndex(DB_ID, COLLECTIONS.interactions, 'at_idx', DatabasesIndexType.Key, ['at']), 'interactions.at_idx')

  // M5 T0 (§7, deferred-live — not run against Appwrite this milestone; not exercised by any test).
  // `events` is the one-off "added here" event source (§7.1 indigo). A row is one user-created event:
  // `date` ('YYYY-MM-DD') is the event day, `title` its label; the merged calendar stream + `.ics` are
  // DERIVED client-side (D8's server-derivation is a deferred Production upgrade), so no computed columns
  // are stored. `updatedAt` is stamped by eventsRepo on every write, exactly like interactions/sections
  // above (omitting it would fail "Unknown attribute: updatedAt").
  const eventKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.events))
  await ensureAttribute(eventKeys, 'personId', () => databases.createStringAttribute(DB_ID, COLLECTIONS.events, 'personId', 36, true), 'events.personId')
  await ensureAttribute(eventKeys, 'title', () => databases.createStringAttribute(DB_ID, COLLECTIONS.events, 'title', 256, true), 'events.title')
  await ensureAttribute(eventKeys, 'date', () => databases.createStringAttribute(DB_ID, COLLECTIONS.events, 'date', 16, true), 'events.date')
  await ensureAttribute(eventKeys, 'updatedAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.events, 'updatedAt', 32, false), 'events.updatedAt')
  // Index: `personId` for future per-person event queries + parity with interactions. No `date` index —
  // the calendar loads ALL events unfiltered (eventsRepo.listAll) then filters/groups in pure functions,
  // so there is no ordered/equality DB query on `date` to serve. F2: wait for the attribute first.
  await waitForAttributeAvailable(() => databases.getCollection(DB_ID, COLLECTIONS.events), 'personId', 'events.personId')
  await ensure(() => databases.createIndex(DB_ID, COLLECTIONS.events, 'personId_idx', DatabasesIndexType.Key, ['personId']), 'events.personId_idx')

  // M6 T0 (§8 / D12, deferred-live — not run against Appwrite this milestone; not exercised by any test).
  // `tasks` backs both the board (§8) and threads (D12: a thread is a row with `looseEnd: true`,
  // `listId: ''`, `date: ''`). `listId` keys the owning list by $id, not name, so a list rename needs
  // no cascade write. `updatedAt` is stamped by the repo on every write, exactly like events/interactions
  // above (omitting it would fail "Unknown attribute: updatedAt").
  const taskKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.tasks))
  await ensureAttribute(taskKeys, 'personId', () => databases.createStringAttribute(DB_ID, COLLECTIONS.tasks, 'personId', 36, true), 'tasks.personId')
  await ensureAttribute(taskKeys, 'listId', () => databases.createStringAttribute(DB_ID, COLLECTIONS.tasks, 'listId', 36, false), 'tasks.listId')
  await ensureAttribute(taskKeys, 'title', () => databases.createStringAttribute(DB_ID, COLLECTIONS.tasks, 'title', 256, true), 'tasks.title')
  await ensureAttribute(taskKeys, 'desc', () => databases.createStringAttribute(DB_ID, COLLECTIONS.tasks, 'desc', 2000, false), 'tasks.desc')
  await ensureAttribute(taskKeys, 'date', () => databases.createStringAttribute(DB_ID, COLLECTIONS.tasks, 'date', 16, false), 'tasks.date')
  await ensureAttribute(taskKeys, 'looseEnd', () => databases.createBooleanAttribute(DB_ID, COLLECTIONS.tasks, 'looseEnd', false), 'tasks.looseEnd')
  await ensureAttribute(taskKeys, 'done', () => databases.createBooleanAttribute(DB_ID, COLLECTIONS.tasks, 'done', false), 'tasks.done')
  await ensureAttribute(taskKeys, 'order', () => databases.createIntegerAttribute(DB_ID, COLLECTIONS.tasks, 'order', false), 'tasks.order')
  await ensureAttribute(taskKeys, 'updatedAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.tasks, 'updatedAt', 32, false), 'tasks.updatedAt')
  // Index: `personId` for the per-person threads query (Query.equal('personId', …)) — the one
  // filtered read in M6. The board loads every task and every list unfiltered and groups them in
  // pure domain functions, the same stance the calendar takes with events, where `date` is
  // deliberately not indexed. F2: wait for the attribute first.
  await waitForAttributeAvailable(() => databases.getCollection(DB_ID, COLLECTIONS.tasks), 'personId', 'tasks.personId')
  await ensure(() => databases.createIndex(DB_ID, COLLECTIONS.tasks, 'personId_idx', DatabasesIndexType.Key, ['personId']), 'tasks.personId_idx')

  // M6 T0 (§8 / D12, deferred-live — not run against Appwrite this milestone; not exercised by any test).
  // `taskLists` is the board's column set (§8). No index: the board reads every list and orders them
  // in a pure function, so there is no filtered/ordered DB query on `taskLists` to serve.
  const taskListKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.taskLists))
  await ensureAttribute(taskListKeys, 'name', () => databases.createStringAttribute(DB_ID, COLLECTIONS.taskLists, 'name', 64, true), 'taskLists.name')
  await ensureAttribute(taskListKeys, 'order', () => databases.createIntegerAttribute(DB_ID, COLLECTIONS.taskLists, 'order', false), 'taskLists.order')
  await ensureAttribute(taskListKeys, 'updatedAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.taskLists, 'updatedAt', 32, false), 'taskLists.updatedAt')

  // M7 T0 (§5.6, deferred-live — not run against Appwrite this milestone; not exercised by any test).
  // `gifts` is a per-person list of gift ideas (§5.6, §2). `personId` is never '' — a gift idea has
  // exactly one creation site, a person's own profile card, so there is no unassigned state to model
  // (unlike tasks.personId above). `sorted` is handled/bought, NOT given (D-M7-3). `updatedAt` is
  // stamped by giftsRepo on every write, exactly like tasks/events/interactions above.
  const giftKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.gifts))
  await ensureAttribute(giftKeys, 'personId', () => databases.createStringAttribute(DB_ID, COLLECTIONS.gifts, 'personId', 36, true), 'gifts.personId')
  await ensureAttribute(giftKeys, 'title', () => databases.createStringAttribute(DB_ID, COLLECTIONS.gifts, 'title', 256, true), 'gifts.title')
  await ensureAttribute(giftKeys, 'occasion', () => databases.createStringAttribute(DB_ID, COLLECTIONS.gifts, 'occasion', 128, false), 'gifts.occasion')
  await ensureAttribute(giftKeys, 'sorted', () => databases.createBooleanAttribute(DB_ID, COLLECTIONS.gifts, 'sorted', false), 'gifts.sorted')
  await ensureAttribute(giftKeys, 'order', () => databases.createIntegerAttribute(DB_ID, COLLECTIONS.gifts, 'order', false), 'gifts.order')
  await ensureAttribute(giftKeys, 'updatedAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.gifts, 'updatedAt', 32, false), 'gifts.updatedAt')
  // Index: `personId`, for `getProfileData`'s per-person Query.equal('personId', …) read — unlike
  // the M6 block above (only `tasks` indexed, because the board also has an unfiltered read), BOTH
  // M7 collections get a personId index: there is no unfiltered "all gifts" surface anywhere in M7,
  // no board equivalent — every M7 read is per-person filtered. Deliberate difference, not a
  // copy-paste slip. F2: wait for the attribute first.
  await waitForAttributeAvailable(() => databases.getCollection(DB_ID, COLLECTIONS.gifts), 'personId', 'gifts.personId')
  await ensure(() => databases.createIndex(DB_ID, COLLECTIONS.gifts, 'personId_idx', DatabasesIndexType.Key, ['personId']), 'gifts.personId_idx')

  // M7 T0 (§5.6, deferred-live — not run against Appwrite this milestone; not exercised by any test).
  // `giftHistory` is the Given list (§5.6): one row per gift promoted out of `gifts` by "Mark as
  // given" (D-M7-4). `givenAt` ('YYYY-MM-DD') is a full date even though only the year is displayed —
  // it gives a stable within-year ordering for free and matches events.date / tasks.date. `updatedAt`
  // is stamped by giftHistoryRepo on every write, exactly like gifts.updatedAt above.
  const giftHistoryKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.giftHistory))
  await ensureAttribute(giftHistoryKeys, 'personId', () => databases.createStringAttribute(DB_ID, COLLECTIONS.giftHistory, 'personId', 36, true), 'giftHistory.personId')
  await ensureAttribute(giftHistoryKeys, 'title', () => databases.createStringAttribute(DB_ID, COLLECTIONS.giftHistory, 'title', 256, true), 'giftHistory.title')
  await ensureAttribute(giftHistoryKeys, 'givenAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.giftHistory, 'givenAt', 16, false), 'giftHistory.givenAt')
  await ensureAttribute(giftHistoryKeys, 'updatedAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.giftHistory, 'updatedAt', 32, false), 'giftHistory.updatedAt')
  // Index: `personId` — same rationale as gifts.personId_idx above: giftHistory's only M7 read is
  // also per-person filtered (getProfileData), so it gets the index too. F2: wait for the attribute first.
  await waitForAttributeAvailable(() => databases.getCollection(DB_ID, COLLECTIONS.giftHistory), 'personId', 'giftHistory.personId')
  await ensure(() => databases.createIndex(DB_ID, COLLECTIONS.giftHistory, 'personId_idx', DatabasesIndexType.Key, ['personId']), 'giftHistory.personId_idx')

  // M9 T0 (§10 Capture view, D-M9-1, deferred-live — not run against Appwrite this milestone; not
  // exercised by any test). `captureNotes` is the capture inbox (§10): one row per captured thought,
  // matched to a person by first name or left unmatched. `personId` is '' for unmatched — following
  // `tasks.personId` above, not the `gifts`/`giftHistory` "never ''" rule, because an unmatched note
  // is the whole point of capture-before-structure. `updatedAt` is stamped on every write, exactly
  // like the collections above.
  const captureNoteKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.captureNotes))
  await ensureAttribute(captureNoteKeys, 'text', () => databases.createStringAttribute(DB_ID, COLLECTIONS.captureNotes, 'text', 2048, true), 'captureNotes.text')
  await ensureAttribute(captureNoteKeys, 'personId', () => databases.createStringAttribute(DB_ID, COLLECTIONS.captureNotes, 'personId', 36, false), 'captureNotes.personId')
  await ensureAttribute(captureNoteKeys, 'state', () => databases.createStringAttribute(DB_ID, COLLECTIONS.captureNotes, 'state', 16, false), 'captureNotes.state')
  await ensureAttribute(captureNoteKeys, 'source', () => databases.createStringAttribute(DB_ID, COLLECTIONS.captureNotes, 'source', 16, false), 'captureNotes.source')
  await ensureAttribute(captureNoteKeys, 'durationSec', () => databases.createIntegerAttribute(DB_ID, COLLECTIONS.captureNotes, 'durationSec', false), 'captureNotes.durationSec')
  await ensureAttribute(captureNoteKeys, 'capturedAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.captureNotes, 'capturedAt', 32, false), 'captureNotes.capturedAt')
  await ensureAttribute(captureNoteKeys, 'updatedAt', () => databases.createStringAttribute(DB_ID, COLLECTIONS.captureNotes, 'updatedAt', 32, false), 'captureNotes.updatedAt')
  // M10 T0 (D-M10-1, deferred-live like the block above — not run against Appwrite this milestone).
  // Holds JSON.stringify(AiProposal) or '' for null — the one AI filing proposal for this note, ever.
  await ensureAttribute(captureNoteKeys, 'proposal', () => databases.createStringAttribute(DB_ID, COLLECTIONS.captureNotes, 'proposal', 2048, false), 'captureNotes.proposal')
  // No index: unlike M7's two collections (both per-person filtered reads, both indexed on
  // personId), the inbox is a single unfiltered `listAll` (D-M9-3) with scope applied in memory —
  // a personId index would serve no query here. Deliberate asymmetry, not an oversight.

  console.log('done')
}
main().catch((e) => { console.error(e); process.exit(1) })
