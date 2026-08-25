import { describe, it, expect, beforeEach, vi } from 'vitest'
import { Query } from 'node-appwrite'
import { COLLECTIONS, REMOVED_VIA_ID } from '@/src/data/schema'
import type { SectionTemplate, GiftDoc, GiftCreate, AiProposal } from '@/src/data/schema'
import { ownerPermissions, applyDemoSeed } from '@/src/data/seed'
import { avatarHue } from '@/src/domain/people'
import { instantiateOnPerson } from '@/src/domain/sectionTemplates'
import { geocodeUrl } from '@/src/domain/geocode'
import { snoozeTarget } from '@/src/domain/digest'
import type { ImportPlan, ContactRow, EventRow } from '@/src/domain/portability'

vi.mock('@/src/data/seed', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/data/seed')>()
  return { ...actual, applyDemoSeed: vi.fn() }
})

const mockedApplyDemoSeed = vi.mocked(applyDemoSeed)

// Mirrors the mock scaffold in app/(auth)/actions.test.ts: `createPersonAction`
// persists through a server-side session client (D6/D7), so what's worth
// testing here is the data shape it writes and that failures come back as
// state (Rule #8), never a thrown error.

type CreateDocument = (
  databaseId: string, collectionId: string, documentId: string, data: object, permissions?: string[],
) => Promise<object>
type ListDocuments = (
  databaseId: string, collectionId: string, queries?: string[],
) => Promise<{ documents: object[] }>
type GetDocument = (databaseId: string, collectionId: string, documentId: string) => Promise<object>
type UpdateDocument = (
  databaseId: string, collectionId: string, documentId: string, data?: object,
) => Promise<object>
type DeleteDocument = (databaseId: string, collectionId: string, documentId: string) => Promise<object>

function rawSection(overrides: Record<string, unknown> = {}) {
  return {
    $id: 's1',
    personId: 'p1',
    title: 'Likes',
    description: 'Things they enjoy',
    sensitive: false,
    order: 0,
    payload: JSON.stringify([{ type: 'tags', label: 'Likes', value: ['coffee', 'hiking'] }]),
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function rawCircle(overrides: Record<string, unknown> = {}) {
  return { $id: 'c1', name: 'Family', order: 0, updatedAt: '2026-01-01T00:00:00.000Z', ...overrides }
}

const baseTemplate: SectionTemplate = {
  title: 'Likes',
  description: 'Things they enjoy',
  sensitive: false,
  inputs: [{ label: 'Likes', type: 'tags' }],
}

function rawTemplate(overrides: Record<string, unknown> = {}) {
  return { $id: 't1', title: 'Likes', payload: JSON.stringify(baseTemplate), ...overrides }
}

function rawPerson(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'new1',
    name: 'Priya Shah',
    circleId: 'c-cf',
    city: '',
    country: '',
    hue: avatarHue('Priya Shah'),
    cadenceEvery: 2,
    cadenceUnit: 'weeks',
    lastContactAt: '2026-07-24T00:00:00.000Z',
    addr: '',
    lat: null,
    lng: null,
    bday: '',
    tz: null,
    archived: false,
    snoozedUntil: '',
    updatedAt: '2026-07-24T00:00:00.000Z',
    ...overrides,
  }
}

function rawInteraction(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'i1',
    personId: 'p1',
    type: 'Call',
    note: 'Caught up about the move',
    at: '2026-07-20T10:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function rawTaskList(overrides: Record<string, unknown> = {}) {
  return { $id: 'l1', name: 'To do', order: 0, updatedAt: '2026-01-01T00:00:00.000Z', ...overrides }
}

function rawTask(overrides: Record<string, unknown> = {}) {
  return {
    $id: 't1',
    personId: 'p1',
    listId: 'l1',
    title: 'Send invite',
    desc: '',
    date: '',
    looseEnd: false,
    done: false,
    order: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function rawEvent(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'e1',
    personId: 'p1',
    title: 'Dinner',
    date: '2026-08-01',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function rawGift(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'g1',
    personId: 'p1',
    title: 'Ceramic mug',
    occasion: '',
    sorted: false,
    order: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function rawGiftHistory(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'gh1',
    personId: 'p1',
    title: 'Ceramic mug',
    givenAt: '2026-07-12',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function rawCaptureNote(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'cn1',
    text: 'Priya got a raise',
    personId: 'p1',
    state: 'pending',
    source: 'text',
    durationSec: 0,
    capturedAt: '2026-07-01T00:00:00.000Z',
    proposal: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function rawSettings(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'set1',
    appLock: false,
    e2eSync: false,
    hideSensitive: false,
    ai: false,
    userTimezone: 'Europe/Vienna',
    digestDay: 'Sunday',
    digestTime: '09:00',
    digestDates: true,
    digestOverdue: true,
    digestLife: true,
    digestThreads: true,
    ...overrides,
  }
}

// M14 T5 fixtures — D-M14-11's ImportPlan is plain data (T4 already built + tested planImport;
// T5 only replays it), so these builders construct plan rows directly rather than running
// planImport. Defaults are all 'skip' so every test only has to override what it actually varies.
function contactRowFx(overrides: Partial<ContactRow> = {}): ContactRow {
  return {
    kind: 'skip', sourceName: 'Nobody', personId: '', circleId: '',
    fills: [], conflicts: [], contactSection: null, reason: 'nothing to import', candidates: [],
    ...overrides,
  }
}

function eventRowFx(overrides: Partial<EventRow> = {}): EventRow {
  return { kind: 'skip', sourceSummary: '', personId: '', title: '', date: '', reason: 'no match', ...overrides }
}

function importPlanFx(overrides: Partial<ImportPlan> = {}): ImportPlan {
  return { rows: [], events: [], counts: { create: 0, merge: 0, skip: 0 }, ...overrides }
}

// M10 T5 fixtures for applyAiProposal (D-M10-7/D-M10-15). SAMPLE_PROPOSAL targets a 'fields'
// input's empty 'Employer' pair — the type D-M10-5 calls "the most important of the five" — on a
// section shaped like the seed's own Personal Info template, mirroring the propose route's own
// fixtures (app/api/ai/propose/route.test.ts).
const SAMPLE_PROPOSAL: AiProposal = {
  sectionId: 's1', sectionTitle: 'Personal Info', label: 'Details', key: 'Employer',
  value: 'Loop Studio', summary: 'New job → Loop Studio',
}

function rawFieldsSection(overrides: Record<string, unknown> = {}) {
  return {
    $id: 's1',
    personId: 'p1',
    title: 'Personal Info',
    description: '',
    sensitive: false,
    order: 0,
    payload: JSON.stringify([
      { type: 'fields', label: 'Details', value: [{ k: 'Employer', v: '' }, { k: 'Home city', v: 'Vienna' }] },
    ]),
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function rawCaptureNoteWithProposal(
  proposal: AiProposal | null = SAMPLE_PROPOSAL, overrides: Record<string, unknown> = {},
) {
  return rawCaptureNote({ proposal: proposal === null ? '' : JSON.stringify(proposal), ...overrides })
}

const appwrite = vi.hoisted(() => ({
  get: vi.fn(async () => ({ $id: 'u1' })),
  createDocument: vi.fn<CreateDocument>(async () => rawPerson()),
  listDocuments: vi.fn<ListDocuments>(async () => ({ documents: [] })),
  getDocument: vi.fn<GetDocument>(async () => rawPerson()),
  updateDocument: vi.fn<UpdateDocument>(async () => rawPerson()),
  deleteDocument: vi.fn<DeleteDocument>(async () => ({})),
}))

const jar = vi.hoisted(() => ({
  get: vi.fn<() => { value: string } | undefined>(() => ({ value: 'sess' })),
}))

// Wrapped in `vi.fn` (rather than the plain factory functions this pattern started
// as) so the two `withSession`-boundary tests below can swap in a one-shot throwing
// implementation via `mockImplementationOnce` — every other test gets this same
// default back afterwards, no `beforeEach` reset needed.
const createSessionClientMock = vi.hoisted(() => vi.fn(() => ({
  account: { get: appwrite.get },
  databases: {
    createDocument: appwrite.createDocument,
    listDocuments: appwrite.listDocuments,
    getDocument: appwrite.getDocument,
    updateDocument: appwrite.updateDocument,
    deleteDocument: appwrite.deleteDocument,
  },
})))

const cookiesMock = vi.hoisted(() => vi.fn(async () => jar))

vi.mock('@/src/data/appwrite', () => ({
  createSessionClient: createSessionClientMock,
}))

vi.mock('next/headers', () => ({ cookies: cookiesMock }))

// `setPersonAddress` is the only action that calls `fetch` (the server-side Nominatim geocode,
// D-M8-5) — stubbed globally so no test ever touches the network. `beforeEach` resets it to a
// bare `vi.fn()`; every test that reaches the geocode branch configures its own resolved/rejected
// implementation explicitly, so none of them depend on the mock's unconfigured default.
const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

const {
  createPersonAction, addCircleAction, renameCircleAction, deleteCircleAction, getScopeData, loadDemoDataAction,
  getProfileData, updateSection, deleteSection,
  getLibraryData, saveTemplateAction, importTemplatesAction, createSection,
  saveLog, getTimelineData, getPersonTimeline,
  getCalendarData, saveEvent, updateEvent, deleteEvent,
  getTasksData, createTask, updateTask, deleteTask, createTaskList, renameTaskList, deleteTaskList,
  createGift, updateGift, deleteGift, markGiftGiven,
  getMapData, setPersonAddress,
  getCaptureData, createCaptureNote, setCaptureNoteState, assignCaptureNote, setAiEnabled,
  applyAiProposal,
  getDigestData, setDigestConfig, snoozePerson,
  getInsightsData,
  getSearchData,
  setPrivacySettings, getSettingsData,
  setPersonArchived, hardDeletePerson, applyImportAction, resetDemoAction,
  exportVaultAction, exportCalendarAction,
} = await import('./actions')

beforeEach(() => {
  vi.clearAllMocks()
  jar.get.mockImplementation(() => ({ value: 'sess' }))
  appwrite.get.mockImplementation(async () => ({ $id: 'u1' }))
  appwrite.createDocument.mockImplementation(async () => rawPerson())
  appwrite.listDocuments.mockImplementation(async () => ({ documents: [] }))
  appwrite.getDocument.mockImplementation(async () => rawPerson())
  appwrite.updateDocument.mockImplementation(async () => rawPerson())
  appwrite.deleteDocument.mockImplementation(async () => ({}))
  mockedApplyDemoSeed.mockReset()
  fetchMock.mockReset()
})

describe('createPersonAction', () => {
  it('creates the person with the D9 defaults under the session user and returns its id', async () => {
    const result = await createPersonAction('Priya Shah', 'c-cf')

    expect(result).toEqual({ id: 'new1' })
    expect(appwrite.createDocument).toHaveBeenCalledTimes(1)
    const [dbId, collectionId, , data, permissions] = appwrite.createDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.people)
    expect(permissions).toEqual(ownerPermissions('u1'))
    expect((data as Record<string, unknown>).cadenceEvery).toBe(2)
    expect((data as Record<string, unknown>).cadenceUnit).toBe('weeks')
    expect((data as Record<string, unknown>).name).toBe('Priya Shah')
    expect((data as Record<string, unknown>).circleId).toBe('c-cf')
  })

  // D-M10-9 amendment: `withSession` now routes through `getSessionClient()` inside its
  // `try`. The no-cookie case must still resolve to `messages.auth`, never `messages.fail`
  // — this pins that the null check runs and returns before `run`/Appwrite are ever reached.
  //
  // N13 (whole-branch review): this used to be two tests sharing identical arrange+act (mock no
  // cookie, call createPersonAction) — one asserting only `toHaveProperty('error')` plus the
  // not-called check, the other asserting the exact copy but not the write. Folded into one: the
  // exact-copy assertion is strictly stronger than `toHaveProperty('error')`, and both assertions
  // belong to the same scenario.
  it('resolves the no-cookie case to messages.auth, not messages.fail, and calls createDocument nowhere', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await createPersonAction('Priya Shah', 'c-cf')

    expect(result).toEqual({ error: 'You need to be logged in to add a person.' })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('Unknown attribute: "circleId"'))

    await expect(createPersonAction('Priya Shah', 'c-cf'))
      .resolves.toEqual({ error: 'Unknown attribute: "circleId"' })
  })

  // D-M10-9 amendment: `getSessionClient()` now runs inside `withSession`'s `try`, so a
  // `createSessionClient` throw (already inside the try before this change — unchanged
  // behaviour, but not previously pinned by name) still becomes `{ error: messages.fail }`.
  //
  // N12 (whole-branch review): renamed. `messageFor` echoes the THROWN message whenever one exists
  // and falls back to `messages.fail` only when it doesn't (route.ts's `messageFor` and this file's
  // both share that shape) — this test's own assertion asserts the thrown text, 'malformed
  // endpoint', not the fallback copy. The old name claimed the opposite of what the assertion below
  // checks.
  it('echoes the thrown message rather than messages.fail, when createSessionClient throws', async () => {
    createSessionClientMock.mockImplementationOnce(() => {
      throw new Error('malformed endpoint')
    })

    await expect(createPersonAction('Priya Shah', 'c-cf'))
      .resolves.toEqual({ error: 'malformed endpoint' })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  // D-M10-9 amendment, the one permitted behaviour change: the cookie read moved inside
  // `withSession`'s `try`, so a `cookies()` throw (previously would have propagated out of
  // the server action, violating Rule #8) now becomes `{ error: messages.fail }` instead.
  //
  // N12 (whole-branch review): renamed — same correction as the test above. The assertion pins the
  // thrown message, 'cookie jar unavailable', which is what a message-bearing throw resolves to;
  // `messages.fail` is only the fallback for a throw with NO message.
  it('echoes the thrown message rather than messages.fail, when cookies() throws', async () => {
    cookiesMock.mockImplementationOnce(async () => {
      throw new Error('cookie jar unavailable')
    })

    await expect(createPersonAction('Priya Shah', 'c-cf'))
      .resolves.toEqual({ error: 'cookie jar unavailable' })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })
})

describe('addCircleAction', () => {
  it('computes the new order from the current circle count and creates it under the session user', async () => {
    appwrite.listDocuments.mockImplementation(async () => ({
      documents: [rawCircle({ $id: 'c1', order: 0 }), rawCircle({ $id: 'c2', name: 'Work', order: 1 })],
    }))
    appwrite.createDocument.mockImplementation(async () => rawCircle({ $id: 'c3', name: 'Neighbours', order: 2 }))

    const result = await addCircleAction('Neighbours')

    expect(result).toEqual({ id: 'c3', order: 2 })
    expect(appwrite.listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.circles)
    const [dbId, collectionId, , data, permissions] = appwrite.createDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.circles)
    expect(permissions).toEqual(ownerPermissions('u1'))
    expect((data as Record<string, unknown>).name).toBe('Neighbours')
    expect((data as Record<string, unknown>).order).toBe(2)
  })

  it('returns an error and does not create when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await addCircleAction('Neighbours')

    expect(result).toHaveProperty('error')
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('Circle name already exists'))

    await expect(addCircleAction('Work')).resolves.toEqual({ error: 'Circle name already exists' })
  })
})

describe('renameCircleAction', () => {
  it('renames via updateDocument on the circles collection with the new name and a fresh updatedAt', async () => {
    appwrite.updateDocument.mockImplementation(async () => rawCircle({ $id: 'c1', name: 'Familia' }))

    const result = await renameCircleAction('c1', 'Familia')

    expect(result).toEqual({ ok: true })
    const [dbId, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.circles)
    expect(id).toBe('c1')
    expect((data as Record<string, unknown>).name).toBe('Familia')
    expect((data as Record<string, unknown>).updatedAt).toBeTruthy()
  })

  it('returns an error and does not call updateDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await renameCircleAction('c1', 'Familia')

    expect(result).toHaveProperty('error')
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error('Circle not found'))

    await expect(renameCircleAction('c1', 'Familia')).resolves.toEqual({ error: 'Circle not found' })
  })
})

describe('deleteCircleAction', () => {
  function circlesAndPeople(circles: object[], people: object[]) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => (
      collectionId === COLLECTIONS.circles ? { documents: circles } : { documents: people }
    ))
  }

  it("moves the deleted circle's members to the fallback circle above and removes the circle", async () => {
    circlesAndPeople(
      [rawCircle({ $id: 'family', name: 'Family', order: 0 }), rawCircle({ $id: 'work', name: 'Work', order: 1 })],
      [rawPerson({ $id: 'p1', circleId: 'work' })],
    )

    const result = await deleteCircleAction('work')

    expect(result).toEqual({ ok: true })
    expect(appwrite.updateDocument).toHaveBeenCalledTimes(1)
    const [, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(collectionId).toBe(COLLECTIONS.people)
    expect(id).toBe('p1')
    expect((data as Record<string, unknown>).circleId).toBe('family')
    expect(appwrite.deleteDocument).toHaveBeenCalledWith(expect.any(String), COLLECTIONS.circles, 'work')
  })

  it('does not update a person who belongs to a different circle', async () => {
    circlesAndPeople(
      [rawCircle({ $id: 'family', name: 'Family', order: 0 }), rawCircle({ $id: 'work', name: 'Work', order: 1 })],
      [rawPerson({ $id: 'p1', circleId: 'work' }), rawPerson({ $id: 'p2', circleId: 'family' })],
    )

    await deleteCircleAction('work')

    const updatedIds = appwrite.updateDocument.mock.calls.map((call) => call[2])
    expect(updatedIds).toEqual(['p1'])
  })

  it('returns an error and does not delete when only one circle remains (the domain throw is caught)', async () => {
    circlesAndPeople([rawCircle({ $id: 'only', order: 0 })], [])

    const result = await deleteCircleAction('only')

    expect(result).toHaveProperty('error')
    expect(appwrite.deleteDocument).not.toHaveBeenCalled()
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await deleteCircleAction('work')

    expect(result).toHaveProperty('error')
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    circlesAndPeople(
      [rawCircle({ $id: 'family', order: 0 }), rawCircle({ $id: 'work', order: 1 })],
      [],
    )
    appwrite.deleteDocument.mockRejectedValue(new Error('Circle not found'))

    await expect(deleteCircleAction('work')).resolves.toEqual({ error: 'Circle not found' })
  })
})

describe('getScopeData', () => {
  function circlesAndPeople(circles: object[], people: object[]) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => (
      collectionId === COLLECTIONS.circles ? { documents: circles } : { documents: people }
    ))
  }

  it('returns the mapped people and circles from the two repo lists on the happy path', async () => {
    circlesAndPeople(
      [rawCircle({ $id: 'c-fam', name: 'Family', order: 0 })],
      [rawPerson({ $id: 'p1', name: 'Lena Marchetti' })],
    )

    const result = await getScopeData()

    expect(appwrite.listDocuments).toHaveBeenCalledTimes(2)
    // Non-tautological: proves the repo mapping ran (flat cadence → nested { every, unit }).
    expect(result).toEqual({
      people: [expect.objectContaining({ $id: 'p1', name: 'Lena Marchetti', cadence: { every: 2, unit: 'weeks' } })],
      circles: [expect.objectContaining({ $id: 'c-fam', name: 'Family', order: 0 })],
    })
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getScopeData()

    expect(result).toEqual({ error: 'You need to be logged in to view your people.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a repo rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('network down'))

    await expect(getScopeData()).resolves.toEqual({ error: 'network down' })
  })
})

describe('loadDemoDataAction', () => {
  it("resolves the session user, lists circles, and calls applyDemoSeed with them", async () => {
    const circles = [rawCircle({ $id: 'c-fam', name: 'Family', order: 0 }), rawCircle({ $id: 'c-work', name: 'Work', order: 1 })]
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => (
      collectionId === COLLECTIONS.circles ? { documents: circles } : { documents: [] }
    ))
    mockedApplyDemoSeed.mockResolvedValue({ created: 8 })

    const result = await loadDemoDataAction()

    expect(result).toEqual({ created: 8 })
    expect(appwrite.get).toHaveBeenCalledTimes(1)
    expect(appwrite.listDocuments.mock.calls.some((c) => c[1] === COLLECTIONS.circles)).toBe(true)
    expect(mockedApplyDemoSeed).toHaveBeenCalledTimes(1)
    const [, userId, passedCircles] = mockedApplyDemoSeed.mock.calls[0]
    expect(userId).toBe('u1')
    expect(passedCircles).toEqual([
      expect.objectContaining({ $id: 'c-fam', name: 'Family' }),
      expect.objectContaining({ $id: 'c-work', name: 'Work' }),
    ])
  })

  it('returns an error and does not list circles or seed when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await loadDemoDataAction()

    expect(result).toEqual({ error: 'You need to be logged in to load demo data.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
    expect(mockedApplyDemoSeed).not.toHaveBeenCalled()
  })

  it('returns a thrown error (e.g. a missing demo circle) as action state instead of throwing', async () => {
    appwrite.listDocuments.mockImplementation(async () => ({ documents: [] }))
    mockedApplyDemoSeed.mockRejectedValue(new Error('Demo seed needs the "Work" circle'))

    await expect(loadDemoDataAction()).resolves.toEqual({ error: 'Demo seed needs the "Work" circle' })
  })
})

describe('getProfileData', () => {
  // T8: getProfileData now also reads tasksRepo.listByPerson, sharing the same mocked
  // appwrite.listDocuments as sectionsRepo.listByPerson — dispatch on collectionId like
  // getCalendarData's eventsPeopleSectionsAndTasks helper, rather than one blanket implementation.
  // T3: widened again for giftsRepo.listByPerson / giftHistoryRepo.listByPerson, the same widening.
  // T9 (D-M14-25): widened a sixth time for settingsRepo.get, sharing the same dispatch. Defaults
  // to an empty settings list (→ `null`, the missing-row fallback) so the pre-existing tests below
  // that don't care about settings keep passing unchanged.
  function sectionsAndTasks(
    sections: object[], tasks: object[] = [], gifts: object[] = [], giftHistory: object[] = [], settings: object[] = [],
  ) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.tasks) return { documents: tasks }
      if (collectionId === COLLECTIONS.gifts) return { documents: gifts }
      if (collectionId === COLLECTIONS.giftHistory) return { documents: giftHistory }
      if (collectionId === COLLECTIONS.settings) return { documents: settings }
      return { documents: sections }
    })
  }

  it('returns the mapped person, sections, and tasks from the repo reads on the happy path', async () => {
    appwrite.getDocument.mockImplementation(async () => rawPerson({ $id: 'p1', name: 'Lena Marchetti' }))
    sectionsAndTasks([rawSection({ $id: 's1' })], [rawTask({ $id: 't1' })])

    const result = await getProfileData('p1')

    expect(appwrite.getDocument).toHaveBeenCalledTimes(1)
    expect(appwrite.listDocuments).toHaveBeenCalledTimes(5)
    // Non-tautological: proves the repo mapping ran (flat cadence → nested { every, unit }; payload → parsed inputs).
    expect(result).toEqual({
      person: expect.objectContaining({ $id: 'p1', name: 'Lena Marchetti', cadence: { every: 2, unit: 'weeks' } }),
      sections: [expect.objectContaining({
        $id: 's1',
        inputs: [{ type: 'tags', label: 'Likes', value: ['coffee', 'hiking'] }],
      })],
      tasks: [expect.objectContaining({ $id: 't1' })],
      gifts: [],
      giftHistory: [],
      settings: null,
    })
  })

  // T9 (D-M14-25) — the pair this task exists to pin: `settings.hideSensitive` reaching the
  // caller as `true` from a real row (this test) and as `false` from a real row (the next test).
  // A fixture whose `hideSensitive` reads `true` in every case would not see this task at all
  // (D-M13-16's "asserted values coincide" rule) — hence both members, plus the null-row case
  // covered by every OTHER test in this block via `sectionsAndTasks`'s default `[]`.
  it('returns settings mapped from the repo when the row exists with hideSensitive: true', async () => {
    appwrite.getDocument.mockImplementation(async () => rawPerson({ $id: 'p1' }))
    sectionsAndTasks([], [], [], [], [rawSettings({ $id: 'set-true', hideSensitive: true })])

    const result = await getProfileData('p1')

    expect(result).toEqual({
      person: expect.objectContaining({ $id: 'p1' }),
      sections: [],
      tasks: [],
      gifts: [],
      giftHistory: [],
      settings: expect.objectContaining({ $id: 'set-true', hideSensitive: true }),
    })
  })

  it('returns settings mapped from the repo when the row exists with hideSensitive: false', async () => {
    appwrite.getDocument.mockImplementation(async () => rawPerson({ $id: 'p1' }))
    sectionsAndTasks([], [], [], [], [rawSettings({ $id: 'set-false', hideSensitive: false })])

    const result = await getProfileData('p1')

    expect(result).toEqual({
      person: expect.objectContaining({ $id: 'p1' }),
      sections: [],
      tasks: [],
      gifts: [],
      giftHistory: [],
      settings: expect.objectContaining({ $id: 'set-false', hideSensitive: false }),
    })
  })

  it('returns gifts and giftHistory alongside person/sections/tasks, mapped through the repos', async () => {
    appwrite.getDocument.mockImplementation(async () => rawPerson({ $id: 'p1' }))
    sectionsAndTasks(
      [], [],
      [rawGift({ $id: 'g1', title: 'Ceramic mug' })],
      [rawGiftHistory({ $id: 'gh1', title: 'Wool scarf' })],
    )

    const result = await getProfileData('p1')

    expect(result).toEqual({
      person: expect.objectContaining({ $id: 'p1' }),
      sections: [],
      tasks: [],
      gifts: [expect.objectContaining({ $id: 'g1', title: 'Ceramic mug' })],
      giftHistory: [expect.objectContaining({ $id: 'gh1', title: 'Wool scarf' })],
      settings: null,
    })
  })

  it("issues both gift reads with Query.equal('personId', …) against the right collection ids", async () => {
    appwrite.getDocument.mockImplementation(async () => rawPerson({ $id: 'p1' }))
    sectionsAndTasks([], [], [], [])

    await getProfileData('p1')

    const giftsCall = appwrite.listDocuments.mock.calls.find((c) => c[1] === COLLECTIONS.gifts)
    const historyCall = appwrite.listDocuments.mock.calls.find((c) => c[1] === COLLECTIONS.giftHistory)
    expect(giftsCall).toBeDefined()
    expect(historyCall).toBeDefined()
    expect(giftsCall![2]).toContainEqual(Query.equal('personId', 'p1'))
    expect(historyCall![2]).toContainEqual(Query.equal('personId', 'p1'))
  })

  it('calls tasksRepo.listByPerson with the requested personId — the wrong id is exactly how another person\'s threads would leak onto this profile', async () => {
    appwrite.getDocument.mockImplementation(async () => rawPerson({ $id: 'p1' }))
    sectionsAndTasks([], [])

    await getProfileData('p1')

    const taskCall = appwrite.listDocuments.mock.calls.find((c) => c[1] === COLLECTIONS.tasks)
    expect(taskCall).toBeDefined()
    expect(JSON.stringify(taskCall![2])).toContain('p1')
  })

  it('returns the loaded tasks unfiltered — a thread and a board card for that person both come back', async () => {
    appwrite.getDocument.mockImplementation(async () => rawPerson({ $id: 'p1' }))
    sectionsAndTasks(
      [],
      [
        rawTask({ $id: 't-thread', looseEnd: true, date: '' }),
        rawTask({ $id: 't-card', looseEnd: false }),
      ],
    )

    const result = await getProfileData('p1')

    expect(result).toEqual({
      person: expect.objectContaining({ $id: 'p1' }),
      sections: [],
      tasks: [
        expect.objectContaining({ $id: 't-thread', looseEnd: true }),
        expect.objectContaining({ $id: 't-card', looseEnd: false }),
      ],
      gifts: [],
      giftHistory: [],
      settings: null,
    })
  })

  it('returns an error and does not call Appwrite when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getProfileData('p1')

    expect(result).toHaveProperty('error')
    expect(appwrite.getDocument).not.toHaveBeenCalled()
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a repo rejects', async () => {
    appwrite.getDocument.mockRejectedValue(new Error('Person not found'))

    await expect(getProfileData('p1')).resolves.toEqual({ error: 'Person not found' })
  })

  // Rule #8, dedicated to the new call (open Minor 12 on this branch is exactly this thinness
  // via a shared listDocuments mock — this test targets ONLY the tasks collection failing).
  it('never throws when tasksRepo.listByPerson specifically rejects', async () => {
    appwrite.getDocument.mockImplementation(async () => rawPerson({ $id: 'p1' }))
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.tasks) throw new Error()
      return { documents: [] }
    })

    await expect(getProfileData('p1')).resolves.toEqual({
      error: 'Could not load this profile. Please try again.',
    })
  })
})

describe('updateSection', () => {
  it('updates via updateDocument on the sections collection with the id and patch data', async () => {
    appwrite.updateDocument.mockImplementation(async () => rawSection({ title: 'Renamed' }))

    const result = await updateSection('s1', { title: 'Renamed' })

    expect(result).toEqual({ ok: true })
    const [dbId, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.sections)
    expect(id).toBe('s1')
    expect((data as Record<string, unknown>).title).toBe('Renamed')
  })

  it('returns an error and does not call updateDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await updateSection('s1', { title: 'Renamed' })

    expect(result).toHaveProperty('error')
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error('Section not found'))

    await expect(updateSection('s1', { title: 'Renamed' })).resolves.toEqual({ error: 'Section not found' })
  })
})

describe('deleteSection', () => {
  it('deletes via deleteDocument with the sections collection and id', async () => {
    const result = await deleteSection('s1')

    expect(result).toEqual({ ok: true })
    expect(appwrite.deleteDocument).toHaveBeenCalledWith(expect.any(String), COLLECTIONS.sections, 's1')
  })

  it('returns an error and does not call deleteDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await deleteSection('s1')

    expect(result).toHaveProperty('error')
    expect(appwrite.deleteDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.deleteDocument.mockRejectedValue(new Error('Section not found'))

    await expect(deleteSection('s1')).resolves.toEqual({ error: 'Section not found' })
  })
})

describe('getLibraryData', () => {
  it('returns the parsed templates from the repo read on the happy path', async () => {
    const otherTemplate: SectionTemplate = {
      title: 'Dislikes', description: 'Things to avoid', sensitive: false, inputs: [{ label: 'Dislikes', type: 'tags' }],
    }
    appwrite.listDocuments.mockImplementation(async () => ({
      documents: [
        rawTemplate({ $id: 't2', title: 'Dislikes', payload: JSON.stringify(otherTemplate) }),
        rawTemplate({ $id: 't1' }),
      ],
    }))

    const result = await getLibraryData()

    expect(appwrite.listDocuments).toHaveBeenCalledTimes(1)
    expect(appwrite.listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.sectionTemplates)
    // Non-tautological: proves the repo mapping ran (payload → parsed title/description/sensitive/inputs).
    expect(result).toEqual({
      templates: [
        { $id: 't2', ...otherTemplate },
        { $id: 't1', ...baseTemplate },
      ],
    })
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getLibraryData()

    expect(result).toEqual({ error: 'You need to be logged in to view your section library.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a repo rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('network down'))

    await expect(getLibraryData()).resolves.toEqual({ error: 'network down' })
  })
})

describe('saveTemplateAction', () => {
  it('creates the template with { title, payload } under the session user and returns its id', async () => {
    appwrite.createDocument.mockImplementation(async () => rawTemplate({ $id: 'new-t' }))

    const result = await saveTemplateAction(baseTemplate)

    expect(result).toEqual({ id: 'new-t' })
    expect(appwrite.createDocument).toHaveBeenCalledTimes(1)
    const [dbId, collectionId, , data, permissions] = appwrite.createDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.sectionTemplates)
    expect(data).toEqual({ title: baseTemplate.title, payload: JSON.stringify(baseTemplate) })
    expect(permissions).toEqual(ownerPermissions('u1'))
  })

  it('returns an error and does not call createDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await saveTemplateAction(baseTemplate)

    expect(result).toHaveProperty('error')
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('Unknown attribute: "title"'))

    await expect(saveTemplateAction(baseTemplate)).resolves.toEqual({ error: 'Unknown attribute: "title"' })
  })
})

describe('importTemplatesAction', () => {
  it('creates every template in order under the session user and returns their ids', async () => {
    const templates: SectionTemplate[] = [
      baseTemplate,
      { title: 'Dislikes', description: 'Things to avoid', sensitive: false, inputs: [{ label: 'Dislikes', type: 'tags' }] },
    ]
    let n = 0
    appwrite.createDocument.mockImplementation(async () => rawTemplate({ $id: `new-${n++}` }))

    const result = await importTemplatesAction(templates)

    expect(result).toEqual({ ids: ['new-0', 'new-1'] })
    expect(appwrite.createDocument).toHaveBeenCalledTimes(2)
    expect(appwrite.createDocument.mock.calls[0][1]).toBe(COLLECTIONS.sectionTemplates)
    expect(appwrite.createDocument.mock.calls[0][3]).toEqual({ title: templates[0].title, payload: JSON.stringify(templates[0]) })
    expect(appwrite.createDocument.mock.calls[1][3]).toEqual({ title: templates[1].title, payload: JSON.stringify(templates[1]) })
  })

  it('returns an error and does not create when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await importTemplatesAction([baseTemplate])

    expect(result).toHaveProperty('error')
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('Import failed'))

    await expect(importTemplatesAction([baseTemplate])).resolves.toEqual({ error: 'Import failed' })
  })
})

describe('createSection', () => {
  it("computes order from the person's existing section count and creates the instantiated section under the session user", async () => {
    appwrite.listDocuments.mockImplementation(async () => ({ documents: [rawSection({ $id: 's-existing' })] }))
    appwrite.createDocument.mockImplementation(async () => rawSection({ $id: 'new-s' }))

    const result = await createSection('p1', baseTemplate)

    expect(result).toEqual({ id: 'new-s' })
    expect(appwrite.listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.sections)
    // sectionsRepo.listByPerson pages to exhaustion (T3.5/D-M8-10) — Query.limit(100) is load-bearing
    // here, not decorative: dropping it would silently truncate `existing` past 25 sections and
    // hand out a duplicate `order` for the next section created past that point.
    expect(appwrite.listDocuments.mock.calls[0][2]).toEqual([
      Query.equal('personId', 'p1'), Query.orderAsc('order'), Query.limit(100),
    ])

    // Real instantiateOnPerson (not mocked) pins the placeholder inputs + order math.
    const expected = instantiateOnPerson(baseTemplate, 'p1', 1)
    const [dbId, collectionId, , data, permissions] = appwrite.createDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.sections)
    expect(permissions).toEqual(ownerPermissions('u1'))
    const written = data as Record<string, unknown>
    expect(written.personId).toBe('p1')
    expect(written.order).toBe(1)
    expect(written.title).toBe(expected.title)
    expect(written.description).toBe(expected.description)
    expect(written.sensitive).toBe(expected.sensitive)
    expect(written.payload).toBe(JSON.stringify(expected.inputs))
  })

  it('defaults to order 0 when the person has no existing sections', async () => {
    appwrite.listDocuments.mockImplementation(async () => ({ documents: [] }))
    appwrite.createDocument.mockImplementation(async () => rawSection({ $id: 'new-s' }))

    await createSection('p1', baseTemplate)

    const data = appwrite.createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.order).toBe(0)
  })

  it('returns an error and does not list or create when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await createSection('p1', baseTemplate)

    expect(result).toHaveProperty('error')
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('Could not create section'))

    await expect(createSection('p1', baseTemplate)).resolves.toEqual({ error: 'Could not create section' })
  })
})

describe('saveLog', () => {
  it("computes `at` once, writes it to both the new interaction and the person's lastContactAt, and returns the entry", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-24T12:00:00.000Z'))
    try {
      appwrite.createDocument.mockImplementation(async () => rawInteraction({
        $id: 'i1', at: '2026-07-24T12:00:00.000Z', updatedAt: '2026-07-24T12:00:00.000Z',
      }))
      appwrite.updateDocument.mockImplementation(async () => rawPerson({ lastContactAt: '2026-07-24T12:00:00.000Z' }))

      const result = await saveLog('p1', 'Call', 'Caught up about the move')

      expect(appwrite.createDocument).toHaveBeenCalledTimes(1)
      const [dbId, collectionId, , data, permissions] = appwrite.createDocument.mock.calls[0]
      expect(dbId).toBeDefined()
      expect(collectionId).toBe(COLLECTIONS.interactions)
      expect(permissions).toEqual(ownerPermissions('u1'))
      expect(data).toEqual({
        personId: 'p1', type: 'Call', note: 'Caught up about the move',
        at: '2026-07-24T12:00:00.000Z', updatedAt: '2026-07-24T12:00:00.000Z',
      })

      expect(appwrite.updateDocument).toHaveBeenCalledTimes(1)
      const [, updCollectionId, updId, updData] = appwrite.updateDocument.mock.calls[0]
      expect(updCollectionId).toBe(COLLECTIONS.people)
      expect(updId).toBe('p1')
      expect((updData as Record<string, unknown>).lastContactAt).toBe('2026-07-24T12:00:00.000Z')

      expect(result).toEqual({
        entry: expect.objectContaining({
          $id: 'i1', personId: 'p1', type: 'Call', note: 'Caught up about the move', at: '2026-07-24T12:00:00.000Z',
        }),
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('returns an error and does not touch Appwrite when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await saveLog('p1', 'Call', 'Caught up about the move')

    expect(result).toHaveProperty('error')
    expect(appwrite.createDocument).not.toHaveBeenCalled()
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a repo write rejects', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('Could not save this interaction'))

    await expect(saveLog('p1', 'Call', 'Caught up about the move')).resolves.toEqual({ error: 'Could not save this interaction' })
  })

  // D-M12-9 (M14-T1's inherited residual): logging contact IS the thing a snooze was deferring, so
  // the person patch must clear a stale snoozedUntil back to '' in the SAME write that bumps
  // lastContactAt — not a second write, not left alone. Asserts the FULL patch object (not just
  // lastContactAt via objectContaining, which the test above already does) so this fails if the
  // snoozedUntil key is ever dropped from it.
  it("clears a stale snoozedUntil to '' in the same lastContactAt write (D-M12-9)", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-24T12:00:00.000Z'))
    try {
      appwrite.updateDocument.mockImplementation(async () => rawPerson({
        lastContactAt: '2026-07-24T12:00:00.000Z', snoozedUntil: '',
      }))

      await saveLog('p1', 'Call', 'Caught up about the move')

      const [, , , updData] = appwrite.updateDocument.mock.calls[0]
      expect(updData).toEqual({
        lastContactAt: '2026-07-24T12:00:00.000Z', snoozedUntil: '', updatedAt: '2026-07-24T12:00:00.000Z',
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('uses customAt timestamp when provided for historical interaction logging', async () => {
    const customTimestamp = '2026-05-10T14:30:00.000Z'
    appwrite.createDocument.mockImplementation(async () => rawInteraction({
      $id: 'i1', at: customTimestamp, updatedAt: customTimestamp,
    }))
    appwrite.updateDocument.mockImplementation(async () => rawPerson({ lastContactAt: customTimestamp }))

    const result = await saveLog('p1', 'Call', 'Historical chat', customTimestamp)

    const [, , , data] = appwrite.createDocument.mock.calls[0]
    expect((data as Record<string, unknown>).at).toBe(customTimestamp)
    expect(result).toEqual({
      entry: expect.objectContaining({ at: customTimestamp }),
    })
  })
})

describe('getTimelineData', () => {
  it('returns the mapped interactions and people from the two repo reads on the happy path', async () => {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => (
      collectionId === COLLECTIONS.interactions
        ? { documents: [rawInteraction({ $id: 'i1' })] }
        : { documents: [rawPerson({ $id: 'p1' })] }
    ))

    const result = await getTimelineData()

    expect(appwrite.listDocuments).toHaveBeenCalledTimes(2)
    expect(result).toEqual({
      interactions: [expect.objectContaining({ $id: 'i1', type: 'Call' })],
      people: [expect.objectContaining({ $id: 'p1' })],
    })
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getTimelineData()

    expect(result).toEqual({ error: 'You need to be logged in to view your timeline.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a repo rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('network down'))

    await expect(getTimelineData()).resolves.toEqual({ error: 'network down' })
  })
})

describe('getPersonTimeline', () => {
  it('returns the mapped interactions from listByPerson on the happy path', async () => {
    appwrite.listDocuments.mockImplementation(async () => ({ documents: [rawInteraction({ $id: 'i1', personId: 'p1' })] }))

    const result = await getPersonTimeline('p1')

    expect(appwrite.listDocuments).toHaveBeenCalledTimes(1)
    expect(appwrite.listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.interactions)
    expect(appwrite.listDocuments.mock.calls[0][2]).toEqual([
      Query.equal('personId', 'p1'), Query.orderDesc('at'), Query.limit(100),
    ])
    expect(result).toEqual({ interactions: [expect.objectContaining({ $id: 'i1', personId: 'p1' })] })
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getPersonTimeline('p1')

    expect(result).toHaveProperty('error')
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a repo rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('Person not found'))

    await expect(getPersonTimeline('p1')).resolves.toEqual({ error: 'Person not found' })
  })
})

describe('getCalendarData', () => {
  function eventsPeopleSectionsAndTasks(
    events: object[], people: object[], sections: object[], tasks: object[] = [],
  ) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.events) return { documents: events }
      if (collectionId === COLLECTIONS.sections) return { documents: sections }
      if (collectionId === COLLECTIONS.tasks) return { documents: tasks }
      return { documents: people }
    })
  }

  it('returns the mapped events, people, sections, and tasks from the four unfiltered repo reads on the happy path', async () => {
    eventsPeopleSectionsAndTasks(
      [rawEvent({ $id: 'e1' })],
      [rawPerson({ $id: 'p1' })],
      [rawSection({ $id: 's1' })],
      [rawTask({ $id: 't1' })],
    )

    const result = await getCalendarData()

    expect(appwrite.listDocuments).toHaveBeenCalledTimes(4)
    expect(result).toEqual({
      events: [expect.objectContaining({ $id: 'e1', title: 'Dinner' })],
      people: [expect.objectContaining({ $id: 'p1' })],
      sections: [expect.objectContaining({ $id: 's1' })],
      tasks: [expect.objectContaining({ $id: 't1' })],
    })
  })

  it('returns the loaded tasks unfiltered — a thread and a dateless task both come back, proving the loader does not filter', async () => {
    eventsPeopleSectionsAndTasks(
      [], [], [],
      [
        rawTask({ $id: 't-dated', date: '2026-08-01' }),
        rawTask({ $id: 't-thread', looseEnd: true, date: '' }),
        rawTask({ $id: 't-dateless', date: '' }),
      ],
    )

    const result = await getCalendarData()

    expect(result).toEqual({
      events: [], people: [], sections: [],
      tasks: [
        expect.objectContaining({ $id: 't-dated', date: '2026-08-01' }),
        expect.objectContaining({ $id: 't-thread', looseEnd: true }),
        expect.objectContaining({ $id: 't-dateless', date: '' }),
      ],
    })
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getCalendarData()

    expect(result).toEqual({ error: 'You need to be logged in to view your calendar.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a repo rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('network down'))

    await expect(getCalendarData()).resolves.toEqual({ error: 'network down' })
  })
})

describe('saveEvent', () => {
  it('creates the event with the caller-supplied personId/title/date and owner permissions, and returns it', async () => {
    appwrite.createDocument.mockImplementation(async () => rawEvent({ $id: 'new-e' }))

    const result = await saveEvent('p1', 'Dinner', '2026-08-01')

    expect(result).toEqual({ event: expect.objectContaining({ $id: 'new-e', personId: 'p1', title: 'Dinner', date: '2026-08-01' }) })
    expect(appwrite.createDocument).toHaveBeenCalledTimes(1)
    const [dbId, collectionId, , data, permissions] = appwrite.createDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.events)
    expect(permissions).toEqual(ownerPermissions('u1'))
    const written = data as Record<string, unknown>
    expect(written.personId).toBe('p1')
    expect(written.title).toBe('Dinner')
    expect(written.date).toBe('2026-08-01')
  })

  it('returns an error and does not call createDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await saveEvent('p1', 'Dinner', '2026-08-01')

    expect(result).toEqual({ error: 'You need to be logged in to add an event.' })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('boom'))

    await expect(saveEvent('p1', 'Dinner', '2026-08-01')).resolves.toEqual({ error: 'boom' })
  })
})

describe('updateEvent', () => {
  it('updates via updateDocument on the events collection with the id and patch data', async () => {
    appwrite.updateDocument.mockImplementation(async () => rawEvent({ title: 'Renamed' }))

    const result = await updateEvent('e1', { title: 'Renamed' })

    expect(result).toEqual({ ok: true })
    const [dbId, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.events)
    expect(id).toBe('e1')
    expect((data as Record<string, unknown>).title).toBe('Renamed')
  })

  it('returns an error and does not call updateDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await updateEvent('e1', { title: 'Renamed' })

    expect(result).toEqual({ error: 'You need to be logged in to update this event.' })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error('Event not found'))

    await expect(updateEvent('e1', { title: 'Renamed' })).resolves.toEqual({ error: 'Event not found' })
  })
})

describe('deleteEvent', () => {
  it('deletes via deleteDocument with the events collection and id', async () => {
    const result = await deleteEvent('e1')

    expect(result).toEqual({ ok: true })
    expect(appwrite.deleteDocument).toHaveBeenCalledWith(expect.any(String), COLLECTIONS.events, 'e1')
  })

  it('returns an error and does not call deleteDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await deleteEvent('e1')

    expect(result).toEqual({ error: 'You need to be logged in to delete this event.' })
    expect(appwrite.deleteDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.deleteDocument.mockRejectedValue(new Error('Event not found'))

    await expect(deleteEvent('e1')).resolves.toEqual({ error: 'Event not found' })
  })
})

describe('getTasksData', () => {
  function tasksListsAndPeople(tasks: object[], lists: object[], people: object[]) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.tasks) return { documents: tasks }
      if (collectionId === COLLECTIONS.taskLists) return { documents: lists }
      return { documents: people }
    })
  }

  it('returns the mapped tasks, lists, and people from the three unfiltered repo reads on the happy path', async () => {
    tasksListsAndPeople(
      [rawTask({ $id: 't1' })],
      [rawTaskList({ $id: 'l1' })],
      [rawPerson({ $id: 'p1' })],
    )

    const result = await getTasksData()

    expect(result).toEqual({
      tasks: [expect.objectContaining({ $id: 't1' })],
      lists: [expect.objectContaining({ $id: 'l1' })],
      people: [expect.objectContaining({ $id: 'p1' })],
    })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  // The bootstrap re-reads the collection after creating, so the taskLists mock has to be a
  // stand-in for the collection rather than a frozen snapshot: every create lands in `rows`, and
  // the next listDocuments sees it. Returns the same array the tests hand to tasksListsAndPeople.
  function statefulTaskListsStore(rows: object[]) {
    let n = 0
    appwrite.createDocument.mockImplementation(async (dbId, collectionId, id, data) => {
      n += 1
      const row = { $id: `l${n}`, ...(data as Record<string, unknown>), updatedAt: '2026-07-12T00:00:00.000Z' }
      rows.push(row)
      return row
    })
    return rows
  }

  it('creates the three default lists in order when none exist, and returns them', async () => {
    const rows: object[] = []
    tasksListsAndPeople([], rows, [])
    statefulTaskListsStore(rows)

    const result = await getTasksData()

    expect(appwrite.createDocument).toHaveBeenCalledTimes(3)
    const calls = appwrite.createDocument.mock.calls
    expect(calls[0][1]).toBe(COLLECTIONS.taskLists)
    expect(calls[1][1]).toBe(COLLECTIONS.taskLists)
    expect(calls[2][1]).toBe(COLLECTIONS.taskLists)
    expect(calls[0][3]).toMatchObject({ name: 'To do', order: 0 })
    expect(calls[1][3]).toMatchObject({ name: 'Doing', order: 1 })
    expect(calls[2][3]).toMatchObject({ name: 'Done', order: 2 })
    expect(result).toEqual({
      tasks: [],
      lists: [
        expect.objectContaining({ name: 'To do', order: 0 }),
        expect.objectContaining({ name: 'Doing', order: 1 }),
        expect.objectContaining({ name: 'Done', order: 2 }),
      ],
      people: [],
    })
  })

  it('creates nothing when lists already exist, and returns exactly those lists', async () => {
    tasksListsAndPeople([], [rawTaskList({ $id: 'l1', name: 'Later', order: 7 })], [])

    const result = await getTasksData()

    expect(appwrite.createDocument).not.toHaveBeenCalled()
    expect(result).toEqual({
      tasks: [],
      lists: [expect.objectContaining({ $id: 'l1', name: 'Later', order: 7 })],
      people: [],
    })
  })

  // D-M6-6's bootstrap is the only loader in the app with a write side effect, so two tabs opened
  // on a fresh account both read zero lists and both create the defaults. No client latch can see
  // the other tab — the loader has to heal itself, so it re-reads after creating and collapses
  // duplicate names. Both callers must then agree on ONE set of columns, $ids included.
  it('two concurrent bootstraps return the same single set of default lists, each name exactly once', async () => {
    const rows: object[] = []
    tasksListsAndPeople([], rows, [])
    statefulTaskListsStore(rows)

    const [first, second] = await Promise.all([getTasksData(), getTasksData()])

    if ('error' in first || 'error' in second) throw new Error('expected both loads to succeed')
    expect(first.lists.map((l) => l.name)).toEqual(['To do', 'Doing', 'Done'])
    expect(second.lists).toEqual(first.lists)
  })

  // D-M6-6's re-read is a heal for the two-tab race, not the source of truth for the single-tab
  // path: if it comes back short (a read that misses its own just-committed writes, a paging
  // hiccup), the loader must still hand back the three lists it just created rather than
  // whatever the re-read happened to see — otherwise the caller gets a 0- or 1-column board
  // despite three documents existing, and the next load bootstraps three more on top.
  it('falls back to the just-created default lists when the post-create re-read comes back short', async () => {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.tasks) return { documents: [] }
      if (collectionId === COLLECTIONS.taskLists) return { documents: [] } // always empty, even after the creates below land
      return { documents: [] }
    })
    let n = 0
    appwrite.createDocument.mockImplementation(async (dbId, collectionId, id, data) => {
      n += 1
      return { $id: `l${n}`, ...(data as Record<string, unknown>), updatedAt: '2026-07-12T00:00:00.000Z' }
    })

    const result = await getTasksData()

    expect(result).toEqual({
      tasks: [],
      lists: [
        expect.objectContaining({ name: 'To do', order: 0 }),
        expect.objectContaining({ name: 'Doing', order: 1 }),
        expect.objectContaining({ name: 'Done', order: 2 }),
      ],
      people: [],
    })
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getTasksData()

    expect(result).toEqual({ error: 'You need to be logged in to view your tasks.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a repo rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('network down'))

    await expect(getTasksData()).resolves.toEqual({ error: 'network down' })
  })
})

describe('createTask', () => {
  it('creates the task with the caller-supplied input and owner permissions, and returns it', async () => {
    appwrite.createDocument.mockImplementation(async () => rawTask({ $id: 'new-t' }))

    const result = await createTask({
      personId: 'p1', listId: 'l1', title: 'Send invite', desc: '', date: '', looseEnd: false, done: false, order: 0,
    })

    expect(result).toEqual({ task: expect.objectContaining({ $id: 'new-t', title: 'Send invite' }) })
    expect(appwrite.createDocument).toHaveBeenCalledTimes(1)
    const [dbId, collectionId, , data, permissions] = appwrite.createDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.tasks)
    expect(permissions).toEqual(ownerPermissions('u1'))
    expect((data as Record<string, unknown>).title).toBe('Send invite')
    expect((data as Record<string, unknown>).listId).toBe('l1')
  })

  it('returns an error and does not call createDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await createTask({
      personId: 'p1', listId: 'l1', title: 'Send invite', desc: '', date: '', looseEnd: false, done: false, order: 0,
    })

    expect(result).toEqual({ error: 'You need to be logged in to add a task.' })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('boom'))

    await expect(createTask({
      personId: 'p1', listId: 'l1', title: 'Send invite', desc: '', date: '', looseEnd: false, done: false, order: 0,
    })).resolves.toEqual({ error: 'boom' })
  })
})

describe('updateTask', () => {
  it('forwards a list-move patch (listId + order) unchanged to tasksRepo.update', async () => {
    appwrite.updateDocument.mockImplementation(async () => rawTask({ listId: 'l2', order: 3 }))

    const result = await updateTask('t1', { listId: 'l2', order: 3 })

    expect(result).toEqual({ ok: true })
    const [dbId, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.tasks)
    expect(id).toBe('t1')
    expect((data as Record<string, unknown>).listId).toBe('l2')
    expect((data as Record<string, unknown>).order).toBe(3)
  })

  it("forwards a thread's done toggle patch unchanged to tasksRepo.update", async () => {
    appwrite.updateDocument.mockImplementation(async () => rawTask({ done: true }))

    const result = await updateTask('t1', { done: true })

    expect(result).toEqual({ ok: true })
    const [, , , data] = appwrite.updateDocument.mock.calls[0]
    expect((data as Record<string, unknown>).done).toBe(true)
  })

  it('returns an error and does not call updateDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await updateTask('t1', { done: true })

    expect(result).toEqual({ error: 'You need to be logged in to update this task.' })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error('Task not found'))

    await expect(updateTask('t1', { done: true })).resolves.toEqual({ error: 'Task not found' })
  })
})

describe('deleteTask', () => {
  it('deletes via deleteDocument with the tasks collection and id', async () => {
    const result = await deleteTask('t1')

    expect(result).toEqual({ ok: true })
    expect(appwrite.deleteDocument).toHaveBeenCalledWith(expect.any(String), COLLECTIONS.tasks, 't1')
  })

  it('returns an error and does not call deleteDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await deleteTask('t1')

    expect(result).toEqual({ error: 'You need to be logged in to delete this task.' })
    expect(appwrite.deleteDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.deleteDocument.mockRejectedValue(new Error('Task not found'))

    await expect(deleteTask('t1')).resolves.toEqual({ error: 'Task not found' })
  })
})

describe('createTaskList', () => {
  it('creates the list with the caller-supplied name/order and owner permissions, and returns it', async () => {
    appwrite.createDocument.mockImplementation(async () => rawTaskList({ $id: 'new-l', name: 'Backlog', order: 3 }))

    const result = await createTaskList('Backlog', 3)

    expect(result).toEqual({ list: expect.objectContaining({ $id: 'new-l', name: 'Backlog', order: 3 }) })
    const [dbId, collectionId, , data, permissions] = appwrite.createDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.taskLists)
    expect(permissions).toEqual(ownerPermissions('u1'))
    expect((data as Record<string, unknown>).name).toBe('Backlog')
    expect((data as Record<string, unknown>).order).toBe(3)
  })

  it('returns an error and does not call createDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await createTaskList('Backlog', 3)

    expect(result).toEqual({ error: 'You need to be logged in to add a list.' })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('boom'))

    await expect(createTaskList('Backlog', 3)).resolves.toEqual({ error: 'boom' })
  })
})

describe('renameTaskList', () => {
  it('updates via updateDocument on the taskLists collection with the id and name', async () => {
    appwrite.updateDocument.mockImplementation(async () => rawTaskList({ name: 'Renamed' }))

    const result = await renameTaskList('l1', 'Renamed')

    expect(result).toEqual({ ok: true })
    const [dbId, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.taskLists)
    expect(id).toBe('l1')
    expect((data as Record<string, unknown>).name).toBe('Renamed')
  })

  it('returns an error and does not call updateDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await renameTaskList('l1', 'Renamed')

    expect(result).toEqual({ error: 'You need to be logged in to rename a list.' })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error('List not found'))

    await expect(renameTaskList('l1', 'Renamed')).resolves.toEqual({ error: 'List not found' })
  })
})

describe('deleteTaskList', () => {
  function listsAndTasks(lists: object[], tasks: object[]) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => (
      collectionId === COLLECTIONS.taskLists ? { documents: lists } : { documents: tasks }
    ))
  }

  it("reassigns the deleted list's tasks to its left neighbour, and removes the tasks before the list", async () => {
    listsAndTasks(
      [rawTaskList({ $id: 'l1', name: 'To do', order: 0 }), rawTaskList({ $id: 'l2', name: 'Doing', order: 1 })],
      [rawTask({ $id: 't1', listId: 'l2' })],
    )

    const result = await deleteTaskList('l2')

    expect(result).toEqual({ ok: true })
    expect(appwrite.updateDocument).toHaveBeenCalledTimes(1)
    const [dbId, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.tasks)
    expect(id).toBe('t1')
    expect((data as Record<string, unknown>).listId).toBe('l1')
    expect(appwrite.deleteDocument).toHaveBeenCalledWith(expect.any(String), COLLECTIONS.taskLists, 'l2')
    expect(appwrite.updateDocument.mock.invocationCallOrder[0])
      .toBeLessThan(appwrite.deleteDocument.mock.invocationCallOrder[0])
  })

  it('sends tasks to the first remaining list in order sequence when deleting the leftmost list', async () => {
    listsAndTasks(
      [
        rawTaskList({ $id: 'l1', name: 'To do', order: 0 }),
        rawTaskList({ $id: 'l2', name: 'Doing', order: 1 }),
        rawTaskList({ $id: 'l3', name: 'Done', order: 2 }),
      ],
      [rawTask({ $id: 't1', listId: 'l1' })],
    )

    await deleteTaskList('l1')

    const [, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(collectionId).toBe(COLLECTIONS.tasks)
    expect(id).toBe('t1')
    expect((data as Record<string, unknown>).listId).toBe('l2')
  })

  // D-M6-5: `order` is append-only, max+1 in the TARGET list. Carrying a reassigned card's old
  // order across would collide with whatever already sits in the destination.
  it('gives every reassigned task a fresh append-only order above the destination\'s existing cards', async () => {
    listsAndTasks(
      [rawTaskList({ $id: 'l1', order: 0 }), rawTaskList({ $id: 'l2', order: 1 })],
      [
        rawTask({ $id: 't-dest', listId: 'l1', order: 4 }),
        rawTask({ $id: 't-b', listId: 'l2', order: 1 }),
        rawTask({ $id: 't-a', listId: 'l2', order: 0 }),
      ],
    )

    await deleteTaskList('l2')

    const patches = new Map(appwrite.updateDocument.mock.calls.map(
      ([, , id, data]) => [id, data as Record<string, unknown>],
    ))
    expect(patches.get('t-a')).toMatchObject({ listId: 'l1', order: 5 })
    expect(patches.get('t-b')).toMatchObject({ listId: 'l1', order: 6 })
  })

  it('removes nothing and orphans nothing when deleting the only list', async () => {
    listsAndTasks(
      [rawTaskList({ $id: 'l1', name: 'To do', order: 0 })],
      [rawTask({ $id: 't1', listId: 'l1' })],
    )

    const result = await deleteTaskList('l1')

    expect(result).toEqual({ ok: true })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
    expect(appwrite.deleteDocument).not.toHaveBeenCalled()
  })

  it('leaves tasks belonging to other lists untouched', async () => {
    listsAndTasks(
      [rawTaskList({ $id: 'l1', order: 0 }), rawTaskList({ $id: 'l2', order: 1 })],
      [rawTask({ $id: 't1', listId: 'l1' }), rawTask({ $id: 't2', listId: 'l2' })],
    )

    await deleteTaskList('l2')

    expect(appwrite.updateDocument).not.toHaveBeenCalledWith(expect.any(String), COLLECTIONS.tasks, 't1', expect.anything())
  })

  it('returns an error and does not touch tasks or lists when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await deleteTaskList('l1')

    expect(result).toEqual({ error: 'You need to be logged in to delete a list.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a repo rejects', async () => {
    listsAndTasks(
      [rawTaskList({ $id: 'l1', order: 0 }), rawTaskList({ $id: 'l2', order: 1 })],
      [rawTask({ $id: 't1', listId: 'l2' })],
    )
    appwrite.updateDocument.mockRejectedValue(new Error('Document not found'))

    await expect(deleteTaskList('l2')).resolves.toEqual({ error: 'Document not found' })
  })
})

describe('createGift', () => {
  const input: GiftCreate = { personId: 'p1', title: 'Ceramic mug', occasion: '', sorted: false, order: 0 }

  it('creates the gift idea with the caller-supplied input, ownerPermissions and a stamped updatedAt, and returns it', async () => {
    appwrite.createDocument.mockImplementation(async () => rawGift({ $id: 'new-g' }))

    const result = await createGift(input)

    expect(result).toEqual({ gift: expect.objectContaining({ $id: 'new-g', title: 'Ceramic mug' }) })
    expect(appwrite.createDocument).toHaveBeenCalledTimes(1)
    const [dbId, collectionId, , data, permissions] = appwrite.createDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.gifts)
    expect(permissions).toEqual(ownerPermissions('u1'))
    const written = data as Record<string, unknown>
    expect(written.personId).toBe('p1')
    expect(written.title).toBe('Ceramic mug')
    expect(written.occasion).toBe('')
    expect(written.sorted).toBe(false)
    expect(written.order).toBe(0)
    expect(written.updatedAt).toBeTruthy()
  })

  it('returns an error and does not call createDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await createGift(input)

    expect(result).toEqual({ error: 'You need to be logged in to add a gift idea.' })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('Unknown attribute: "occasion"'))

    await expect(createGift(input)).resolves.toEqual({ error: 'Unknown attribute: "occasion"' })
  })
})

describe('updateGift', () => {
  it('sends exactly the patch (+ updatedAt) to the gifts collection/document and returns { ok: true }', async () => {
    appwrite.updateDocument.mockImplementation(async () => rawGift({ sorted: true }))

    const result = await updateGift('g1', { sorted: true })

    expect(result).toEqual({ ok: true })
    const [dbId, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.gifts)
    expect(id).toBe('g1')
    expect(data).toEqual({ sorted: true, updatedAt: expect.any(String) })
  })

  it('returns an error and does not call updateDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await updateGift('g1', { sorted: true })

    expect(result).toEqual({ error: 'You need to be logged in to update this gift idea.' })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error('Gift idea not found'))

    await expect(updateGift('g1', { sorted: true })).resolves.toEqual({ error: 'Gift idea not found' })
  })
})

describe('deleteGift', () => {
  it('deletes via deleteDocument with the gifts collection and id', async () => {
    const result = await deleteGift('g1')

    expect(result).toEqual({ ok: true })
    expect(appwrite.deleteDocument).toHaveBeenCalledWith(expect.any(String), COLLECTIONS.gifts, 'g1')
  })

  it('returns an error and does not call deleteDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await deleteGift('g1')

    expect(result).toEqual({ error: 'You need to be logged in to delete this gift idea.' })
    expect(appwrite.deleteDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.deleteDocument.mockRejectedValue(new Error('Gift idea not found'))

    await expect(deleteGift('g1')).resolves.toEqual({ error: 'Gift idea not found' })
  })
})

describe('markGiftGiven', () => {
  const gift: GiftDoc = {
    $id: 'g1', personId: 'p1', title: 'Ceramic mug', occasion: '✦ Birthday', sorted: false, order: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
  }

  it('creates one giftHistory document with exactly { personId, title, givenAt, updatedAt }, then deletes the gift, and returns { entry }', async () => {
    appwrite.createDocument.mockImplementation(async () => rawGiftHistory({
      $id: 'gh-new', title: 'Ceramic mug', givenAt: '2026-07-12',
    }))

    const result = await markGiftGiven(gift, '2026-07-12')

    expect(result).toEqual({
      entry: expect.objectContaining({ $id: 'gh-new', title: 'Ceramic mug', givenAt: '2026-07-12' }),
    })
    expect(appwrite.createDocument).toHaveBeenCalledTimes(1)
    const [dbId, collectionId, , data, permissions] = appwrite.createDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.giftHistory)
    expect(permissions).toEqual(ownerPermissions('u1'))
    // The occasion/sorted/order are NOT carried over — assert the written payload's exact key set.
    expect(data).toEqual({
      personId: 'p1', title: 'Ceramic mug', givenAt: '2026-07-12', updatedAt: expect.any(String),
    })

    expect(appwrite.deleteDocument).toHaveBeenCalledWith(expect.any(String), COLLECTIONS.gifts, 'g1')
  })

  it('creates the history row BEFORE deleting the gift (D-M7-4: the ordering is the decision)', async () => {
    appwrite.createDocument.mockImplementation(async () => rawGiftHistory({ $id: 'gh-new' }))

    await markGiftGiven(gift, '2026-07-12')

    expect(appwrite.createDocument.mock.invocationCallOrder[0])
      .toBeLessThan(appwrite.deleteDocument.mock.invocationCallOrder[0])
  })

  it('a failing giftHistory create returns the generic fail message and never calls deleteDocument (the idea survives)', async () => {
    appwrite.createDocument.mockRejectedValue(new Error())

    const result = await markGiftGiven(gift, '2026-07-12')

    expect(result).toEqual({ error: 'Could not record this gift. Please try again.' })
    expect(appwrite.deleteDocument).not.toHaveBeenCalled()
  })

  it('a failing delete returns the distinct "recorded but not removed" message AND the committed entry, so the client can show the residue instead of hiding it (I1)', async () => {
    appwrite.createDocument.mockImplementation(async () => rawGiftHistory({ $id: 'gh-new' }))
    appwrite.deleteDocument.mockRejectedValue(new Error('Document not found'))

    const result = await markGiftGiven(gift, '2026-07-12')

    expect(result).toEqual({
      entry: expect.objectContaining({ $id: 'gh-new' }),
      error: 'Recorded it under Given, but the idea could not be removed. Refresh to see where it stands.',
    })
    expect(appwrite.createDocument).toHaveBeenCalledTimes(1)
  })

  it('returns an error and does not touch Appwrite when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await markGiftGiven(gift, '2026-07-12')

    expect(result).toEqual({ error: 'You need to be logged in to record a gift.' })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
    expect(appwrite.deleteDocument).not.toHaveBeenCalled()
  })
})

describe('getMapData', () => {
  function mapCollections(people: object[], sections: object[], settings: object[]) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.sections) return { documents: sections }
      if (collectionId === COLLECTIONS.settings) return { documents: settings }
      return { documents: people }
    })
  }

  it('returns the mapped people, sections and settings from the three unfiltered repo reads on the happy path — raw docs only, no scoping or pin-building', async () => {
    mapCollections(
      [rawPerson({ $id: 'p1' })],
      [rawSection({ $id: 's1' })],
      [rawSettings({ $id: 'set1', hideSensitive: true })],
    )

    const result = await getMapData()

    expect(appwrite.listDocuments).toHaveBeenCalledTimes(3)
    expect(result).toEqual({
      people: [expect.objectContaining({ $id: 'p1' })],
      sections: [expect.objectContaining({ $id: 's1' })],
      settings: expect.objectContaining({ $id: 'set1', hideSensitive: true }),
    })
  })

  // M17.1: `settings` is in this payload for ONE reason — placePins needs `hideSensitive` or a
  // sensitive section's place name and exact coordinates render on the map. Mirrors
  // getSearchData's own null case: the fail-closed default is the domain's job (D-M13-6), not
  // this loader's, so `null` must pass through uncoerced.
  it('settings: null passes through as null when the settings collection returns zero documents', async () => {
    mapCollections([rawPerson({ $id: 'p1' })], [rawSection({ $id: 's1' })], [])

    const result = await getMapData()

    expect(result).toEqual({
      people: [expect.objectContaining({ $id: 'p1' })],
      sections: [expect.objectContaining({ $id: 's1' })],
      settings: null,
    })
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getMapData()

    expect(result).toEqual({ error: 'You need to be logged in to see the map.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the generic fail message when a repo read rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error())

    const result = await getMapData()

    expect(result).toEqual({ error: 'Could not load the map. Please try again.' })
  })
})

describe('setPersonAddress', () => {
  // Nominatim's `jsonv2` response: an array of hits, each carrying `lat`/`lon` as STRINGS
  // (`parseGeocodeResult`'s job, T2, frozen — exercised here through the real function, not
  // re-mocked, since it never throws and is safe to call on `res.json()` directly).
  function nominatimHit(lat: string, lon: string) {
    return [{ lat, lon }]
  }
  function okJsonResponse(payload: unknown) {
    return { ok: true, json: vi.fn(async () => payload) }
  }
  // The body resolves to a otherwise-valid hit ON PURPOSE: if the `res.ok` guard were ever
  // deleted, this would produce a non-null point and the test below would wrongly report
  // `placed: true` for a 429 — proving the guard is load-bearing, not decorative.
  function notOkResponse(status = 429) {
    return { ok: false, status, json: vi.fn(async () => nominatimHit('48.2208', '16.3917')) }
  }

  it('geocodes a valid address, persists { addr, lat, lng } exactly (values whose halves are not interchangeable), and returns placed: true', async () => {
    fetchMock.mockResolvedValue(okJsonResponse(nominatimHit('48.2208', '16.3917')))
    appwrite.updateDocument.mockImplementation(async () => rawPerson({
      addr: 'Praterstraße 40, Vienna', lat: 48.2208, lng: 16.3917,
    }))

    const result = await setPersonAddress('p1', 'Praterstraße 40, Vienna')

    expect(result).toEqual({
      person: expect.objectContaining({ addr: 'Praterstraße 40, Vienna', lat: 48.2208, lng: 16.3917 }),
      placed: true,
    })
    expect(appwrite.updateDocument).toHaveBeenCalledTimes(1)
    const [, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(collectionId).toBe(COLLECTIONS.people)
    expect(id).toBe('p1')
    expect(data).toEqual({
      addr: 'Praterstraße 40, Vienna', lat: 48.2208, lng: 16.3917, updatedAt: expect.any(String),
    })
  })

  it('persists { addr } alone (lat/lng absent, not null) and returns placed: false when fetch resolves non-ok (e.g. Nominatim\'s 429 rate limit) — this test would still pass with the inner try/catch deleted, since a non-ok response never throws; it exercises the `res.ok` branch, not the catch', async () => {
    fetchMock.mockResolvedValue(notOkResponse(429))

    const result = await setPersonAddress('p1', 'Somewhere Rate Limited')

    expect(result).toMatchObject({ placed: false })
    expect(appwrite.updateDocument).toHaveBeenCalledTimes(1)
    const data = appwrite.updateDocument.mock.calls[0][3]
    expect(data).toEqual({ addr: 'Somewhere Rate Limited', updatedAt: expect.any(String) })
  })

  it('saves the address and returns placed: false with NO { error } when fetch itself rejects (network down) — the M7 I1 case; deleting the inner try/catch would make this test fail, because the thrown fetch would propagate to withSession\'s generic { error }', async () => {
    fetchMock.mockRejectedValue(new Error('getaddrinfo ENOTFOUND nominatim.openstreetmap.org'))

    const result = await setPersonAddress('p1', 'Somewhere Offline')

    expect(result).not.toHaveProperty('error')
    expect(result).toMatchObject({ placed: false })
    const data = appwrite.updateDocument.mock.calls[0][3]
    expect(data).toEqual({ addr: 'Somewhere Offline', updatedAt: expect.any(String) })
  })

  // --- Whole-branch review I2: the geocode must be BOUNDED ------------------------------------
  it('bounds the geocode with an abort signal, so a connection that opens and never answers cannot hang the action', async () => {
    fetchMock.mockResolvedValue(okJsonResponse(nominatimHit('48.2208', '16.3917')))

    await setPersonAddress('p1', 'Praterstraße 40, Vienna')

    const [, init] = fetchMock.mock.calls[0]
    // Node's fetch has NO default response timeout. Without a signal, D-M8-6's three outcomes
    // gain a fourth — nothing saved, the action never returns, the client stuck at "Saving…".
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(init.signal.aborted).toBe(false)
  })

  it('saves the address and returns placed: false with NO { error } when the geocode times out (the abort throws a TimeoutError) — the fourth outcome D-M8-6 does not allow', async () => {
    fetchMock.mockRejectedValue(new DOMException('The operation was aborted.', 'TimeoutError'))

    const result = await setPersonAddress('p1', 'Somewhere Unresponsive')

    expect(result).not.toHaveProperty('error')
    expect(result).toMatchObject({ placed: false })
    const data = appwrite.updateDocument.mock.calls[0][3]
    expect(data).toEqual({ addr: 'Somewhere Unresponsive', updatedAt: expect.any(String) })
  })

  it('saves the address and returns placed: false when res.json() rejects (an HTML error page instead of JSON) — deleting the inner try/catch would make this test fail the same way as the fetch-rejects case', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: vi.fn(async () => { throw new Error('Unexpected token <') }) })

    const result = await setPersonAddress('p1', 'Somewhere HTML')

    expect(result).not.toHaveProperty('error')
    expect(result).toMatchObject({ placed: false })
    const data = appwrite.updateDocument.mock.calls[0][3]
    expect(data).toEqual({ addr: 'Somewhere HTML', updatedAt: expect.any(String) })
  })

  it('saves the address and returns placed: false when parseGeocodeResult finds nothing (Nominatim\'s empty-array "no match") — this test would still pass with the inner try/catch deleted, since a null parse result never throws; it exercises the `point` null-check, not the catch', async () => {
    fetchMock.mockResolvedValue(okJsonResponse([]))

    const result = await setPersonAddress('p1', 'Nowhere Nominatim Knows')

    expect(result).toMatchObject({ placed: false })
    const data = appwrite.updateDocument.mock.calls[0][3]
    expect(data).toEqual({ addr: 'Nowhere Nominatim Knows', updatedAt: expect.any(String) })
  })

  it.each(['', '   '])('a blank address (%j) persists { addr: "", lat: null, lng: null } together, returns placed: false, and never calls fetch — clearing an address must not strand stale coordinates', async (blank) => {
    const result = await setPersonAddress('p1', blank)

    expect(result).toMatchObject({ placed: false })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(appwrite.updateDocument).toHaveBeenCalledTimes(1)
    const data = appwrite.updateDocument.mock.calls[0][3]
    expect(data).toEqual({ addr: '', lat: null, lng: null, updatedAt: expect.any(String) })
  })

  it('trims the address before both the geocode query and the stored value', async () => {
    fetchMock.mockResolvedValue(okJsonResponse(nominatimHit('48.2208', '16.3917')))

    await setPersonAddress('p1', '  Praterstraße 40, Vienna  ')

    expect(fetchMock.mock.calls[0][0]).toBe(geocodeUrl('Praterstraße 40, Vienna'))
    const data = appwrite.updateDocument.mock.calls[0][3]
    expect(data).toMatchObject({ addr: 'Praterstraße 40, Vienna' })
  })

  it('returns { error } with the fail copy when peopleRepo.update itself rejects', async () => {
    fetchMock.mockRejectedValue(new Error('irrelevant to this test — the update call is what fails'))
    appwrite.updateDocument.mockRejectedValue(new Error())

    const result = await setPersonAddress('p1', 'Somewhere')

    expect(result).toEqual({ error: 'Could not save this address. Please try again.' })
  })

  it('sends the Nominatim-required User-Agent header on the outgoing geocode request — a URL-only assertion would let a policy-violating request ship', async () => {
    fetchMock.mockResolvedValue(okJsonResponse(nominatimHit('48.2208', '16.3917')))

    await setPersonAddress('p1', 'Praterstraße 40, Vienna')

    const [, init] = fetchMock.mock.calls[0]
    expect(init).toMatchObject({ headers: { 'User-Agent': expect.stringContaining('social-calendar') } })
  })

  it('returns an error and does not call fetch or updateDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await setPersonAddress('p1', 'Somewhere')

    expect(result).toEqual({ error: 'You need to be logged in to edit an address.' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })
})

describe('getCaptureData', () => {
  function notesPeopleAndSettings(notes: object[], people: object[], settings: object[]) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.captureNotes) return { documents: notes }
      if (collectionId === COLLECTIONS.people) return { documents: people }
      return { documents: settings }
    })
  }

  it('returns the mapped notes, people, and ai from three repo reads on the happy path', async () => {
    notesPeopleAndSettings(
      [rawCaptureNote({ $id: 'cn1' })],
      [rawPerson({ $id: 'p1' })],
      [rawSettings({ ai: true })],
    )

    const result = await getCaptureData()

    expect(appwrite.listDocuments).toHaveBeenCalledTimes(3)
    expect(result).toEqual({
      notes: [expect.objectContaining({ $id: 'cn1' })],
      people: [expect.objectContaining({ $id: 'p1' })],
      ai: true,
    })
  })

  it('ai is true when the settings row has ai: true — a hardcoded false must not survive', async () => {
    notesPeopleAndSettings([], [], [rawSettings({ ai: true })])

    const result = await getCaptureData()

    expect(result).toMatchObject({ ai: true })
  })

  it('ai is false when the settings row has ai: false — a hardcoded true must not survive', async () => {
    notesPeopleAndSettings([], [], [rawSettings({ ai: false })])

    const result = await getCaptureData()

    expect(result).toMatchObject({ ai: false })
  })

  it('a settings collection returning documents: [] yields ai: false, and the notes and people still come back (not { error })', async () => {
    notesPeopleAndSettings([rawCaptureNote({ $id: 'cn1' })], [rawPerson({ $id: 'p1' })], [])

    const result = await getCaptureData()

    expect(result).not.toHaveProperty('error')
    expect(result).toEqual({
      notes: [expect.objectContaining({ $id: 'cn1' })],
      people: [expect.objectContaining({ $id: 'p1' })],
      ai: false,
    })
  })

  it('neither filters nor sorts — a dismissed note and a reversed capturedAt order come back in the repo\'s exact sequence', async () => {
    const notes = [
      rawCaptureNote({ $id: 'cn-old', capturedAt: '2026-01-01T00:00:00.000Z' }),
      rawCaptureNote({ $id: 'cn-new', capturedAt: '2026-07-01T00:00:00.000Z' }),
      rawCaptureNote({ $id: 'cn-dismissed', state: 'dismissed', capturedAt: '2026-05-01T00:00:00.000Z' }),
    ]
    notesPeopleAndSettings(notes, [], [rawSettings()])

    const result = await getCaptureData()

    if ('error' in result) throw new Error('expected the load to succeed')
    expect(result.notes.map((n) => n.$id)).toEqual(['cn-old', 'cn-new', 'cn-dismissed'])
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getCaptureData()

    expect(result).toEqual({ error: 'You need to be logged in to view your capture inbox.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a repo read rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('network down'))

    await expect(getCaptureData()).resolves.toEqual({ error: 'network down' })
  })

  // m3: `messageFor` returns e.message whenever it is non-empty, so a rejection carrying a message
  // never renders the action's own `fail:` copy — leaving all five M9 fail strings rewritable with
  // the suite green. `new Error()` (empty message) is the variant that reaches them; it is the house
  // pattern from M4/M7/M8 (see :615, :1664, :1724, :1864) and was not carried forward into M9.
  it('returns the verbatim generic fail copy when the rejection carries no message', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error())

    await expect(getCaptureData()).resolves.toEqual({
      error: 'Could not load your capture inbox. Please try again.',
    })
  })
})

describe('createCaptureNote', () => {
  it('stamps capturedAt server-side at the frozen instant and writes ownerPermissions(u1)', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-24T12:00:00.000Z'))
    try {
      appwrite.createDocument.mockImplementation(async () => rawCaptureNote({
        $id: 'cn-new', capturedAt: '2026-07-24T12:00:00.000Z', updatedAt: '2026-07-24T12:00:00.000Z',
      }))

      const result = await createCaptureNote({
        text: 'Priya got a raise', personId: 'p1', state: 'pending', source: 'text', durationSec: 0,
        proposal: null,
      })

      expect(appwrite.createDocument).toHaveBeenCalledTimes(1)
      const [dbId, collectionId, , data, permissions] = appwrite.createDocument.mock.calls[0]
      expect(dbId).toBeDefined()
      expect(collectionId).toBe(COLLECTIONS.captureNotes)
      expect(permissions).toEqual(ownerPermissions('u1'))
      expect(data).toEqual({
        text: 'Priya got a raise', personId: 'p1', state: 'pending', source: 'text', durationSec: 0,
        capturedAt: '2026-07-24T12:00:00.000Z', proposal: '', updatedAt: '2026-07-24T12:00:00.000Z',
      })
      expect(result).toEqual({ note: expect.objectContaining({ $id: 'cn-new', text: 'Priya got a raise' }) })
    } finally {
      vi.useRealTimers()
    }
  })

  it('returns an error and does not call createDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await createCaptureNote({
      text: 'Priya got a raise', personId: 'p1', state: 'pending', source: 'text', durationSec: 0,
      proposal: null,
    })

    expect(result).toEqual({ error: 'You need to be logged in to add a note.' })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('boom'))

    await expect(createCaptureNote({
      text: 'Priya got a raise', personId: 'p1', state: 'pending', source: 'text', durationSec: 0,
      proposal: null,
    })).resolves.toEqual({ error: 'boom' })
  })

  // m3 — see getCaptureData's twin above. This copy is also CaptureView's own belt-and-braces
  // fallback for a rejected promise (CaptureView.tsx's submitCapture catch), so the two must agree.
  it('returns the verbatim generic fail copy when the rejection carries no message', async () => {
    appwrite.createDocument.mockRejectedValue(new Error())

    await expect(createCaptureNote({
      text: 'Priya got a raise', personId: 'p1', state: 'pending', source: 'text', durationSec: 0,
      proposal: null,
    })).resolves.toEqual({ error: 'Could not save this note. Please try again.' })
  })

  // D-M10-2 / M9-T4-N3: the create path is narrowed to state: 'pending' so 'filed' has exactly one
  // writer in the codebase (applyAiProposal). This is a TYPE-level guarantee with no runtime branch
  // to exercise — every existing call site already passes the literal 'pending', so no runtime
  // assertion here would ever observe a widened parameter type going back to CaptureNoteState (the
  // call sites wouldn't change; only what the COMPILER would accept would). The oracle that actually
  // fails on a widening is `tsc --noEmit` (DoD gate 3): this line only compiles today because the
  // parameter is narrowed. If it is ever widened back to `Omit<CaptureNoteCreate, 'capturedAt'>`,
  // `state: 'filed'` below stops being a type error, the `@ts-expect-error` directive becomes
  // "unused", and `tsc --noEmit` fails on THIS line — see the report's mutation-check §8.
  it('type-pins createCaptureNote to state: "pending" only (D-M10-2) — a "filed" call must not compile', () => {
    // @ts-expect-error — state is narrowed to the literal 'pending'; CaptureNoteState's wider union (which includes 'filed') must be rejected here.
    void createCaptureNote({ text: 'x', personId: '', state: 'filed', source: 'text', durationSec: 0, proposal: null })
  })
})

describe('setCaptureNoteState', () => {
  it("'processed' calls updateDocument against the captureNotes collection with the given id and { state: 'processed' }, and returns { ok: true }", async () => {
    appwrite.updateDocument.mockImplementation(async () => rawCaptureNote({ state: 'processed' }))

    const result = await setCaptureNoteState('cn1', 'processed')

    expect(result).toEqual({ ok: true })
    const [dbId, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.captureNotes)
    expect(id).toBe('cn1')
    // m2 / residual M9-T4-N5: the whole patch object, not just `data.state`. CaptureNotePatch is
    // Partial<Pick<CaptureNoteDoc, 'personId' | 'state'>>, so `update(databases, id, { state,
    // personId: '' })` is type-legal — and it would silently UN-ASSIGN the note, which under any
    // person/circle scope makes it vanish from the inbox and re-opens the D15 picker on it.
    // Reading only `.state` let that ship green through all four tests in this describe.
    expect(data).toEqual({ state: 'processed', updatedAt: expect.any(String) })
  })

  it("'dismissed' writes { state: 'dismissed' } and deleteDocument is never called (D-M9-4's soft delete)", async () => {
    appwrite.updateDocument.mockImplementation(async () => rawCaptureNote({ state: 'dismissed' }))

    const result = await setCaptureNoteState('cn1', 'dismissed')

    expect(result).toEqual({ ok: true })
    // Residual M9-T4-N2: the soft-delete assertion comes FIRST. Wired to captureNotesRepo.remove
    // instead, updateDocument is never called, so reading mock.calls[0][3] first threw a
    // "Cannot read properties of undefined" TypeError and this line never ran — the suite went red
    // for the D-M9-4 invariant while naming a mock-indexing error.
    expect(appwrite.deleteDocument).not.toHaveBeenCalled()
    // m2: the dismiss twin of the widened-patch hole above.
    const data = appwrite.updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ state: 'dismissed', updatedAt: expect.any(String) })
  })

  it('returns an error and does not call updateDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await setCaptureNoteState('cn1', 'processed')

    expect(result).toEqual({ error: 'You need to be logged in to update this note.' })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error('Note not found'))

    await expect(setCaptureNoteState('cn1', 'processed')).resolves.toEqual({ error: 'Note not found' })
  })

  // m3 — see getCaptureData's twin above.
  it('returns the verbatim generic fail copy when the rejection carries no message', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error())

    await expect(setCaptureNoteState('cn1', 'processed')).resolves.toEqual({
      error: 'Could not update this note. Please try again.',
    })
  })

  // D-M10-2 / I1: setCaptureNoteState's parameter stays the two-member union 'processed' |
  // 'dismissed' — it must NEVER widen to admit 'filed', which would give 'filed' a second writer
  // alongside applyAiProposal (createCaptureNote's create-path narrowing above is the OTHER half of
  // that closure). Same type-level-only shape as that pin: the production body never branches on
  // the literal, so only tsc can observe a widening — see the fix report's mutation check.
  it('type-pins setCaptureNoteState to the two-member union — a "filed" call must not compile', () => {
    // @ts-expect-error — state stays 'processed' | 'dismissed'; CaptureNoteState's wider union
    // (which includes 'filed') must be rejected here.
    void setCaptureNoteState('cn1', 'filed')
  })
})

describe('assignCaptureNote', () => {
  it('writes personId and no state key — a widened patch fails this', async () => {
    appwrite.updateDocument.mockImplementation(async () => rawCaptureNote({ personId: 'p2' }))

    const result = await assignCaptureNote('cn1', 'p2')

    expect(result).toEqual({ ok: true })
    const [dbId, collectionId, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collectionId).toBe(COLLECTIONS.captureNotes)
    expect(id).toBe('cn1')
    // Residual M9-T4-N4: `toEqual` on the whole object keeps the discriminating property (a
    // widened patch still fails) without Object.keys' coupling to spread ORDER, and makes all three
    // capture-patch assertions one idiom.
    expect(data).toEqual({ personId: 'p2', updatedAt: expect.any(String) })
  })

  it('returns an error and does not call updateDocument when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await assignCaptureNote('cn1', 'p2')

    expect(result).toEqual({ error: 'You need to be logged in to assign this note.' })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error('Note not found'))

    await expect(assignCaptureNote('cn1', 'p2')).resolves.toEqual({ error: 'Note not found' })
  })

  // m3 — see getCaptureData's twin above. This copy must stay DISTINCT from
  // setCaptureNoteState's: the two actions exist separately precisely so a triage failure and an
  // assign failure read differently (assignCaptureNote's own doc comment).
  it('returns the verbatim generic fail copy when the rejection carries no message', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error())

    await expect(assignCaptureNote('cn1', 'p2')).resolves.toEqual({
      error: 'Could not assign this note. Please try again.',
    })
  })
})

describe('setAiEnabled', () => {
  it('true reads settings, then updates that row\'s $id with { ai: true }, and resolves to { ai: true } taken from the update response', async () => {
    appwrite.listDocuments.mockImplementation(async () => ({ documents: [rawSettings({ $id: 'set9', ai: false })] }))
    appwrite.updateDocument.mockImplementation(async () => rawSettings({ $id: 'set9', ai: true }))

    const result = await setAiEnabled(true)

    expect(appwrite.updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.settings)
    expect(appwrite.updateDocument.mock.calls[0][2]).toBe('set9')
    expect(appwrite.updateDocument.mock.calls[0][3]).toEqual({ ai: true })
    expect(result).toEqual({ ai: true })
  })

  it('false writes { ai: false } — a hardcoded true must not survive', async () => {
    appwrite.listDocuments.mockImplementation(async () => ({ documents: [rawSettings({ $id: 'set9', ai: true })] }))
    appwrite.updateDocument.mockImplementation(async () => rawSettings({ $id: 'set9', ai: false }))

    await setAiEnabled(false)

    expect(appwrite.updateDocument.mock.calls[0][3]).toEqual({ ai: false })
  })

  it("returns the server's value, not the argument, when the update response's ai differs from what was requested", async () => {
    appwrite.listDocuments.mockImplementation(async () => ({ documents: [rawSettings({ $id: 'set9', ai: false })] }))
    appwrite.updateDocument.mockImplementation(async () => rawSettings({ $id: 'set9', ai: false }))

    const result = await setAiEnabled(true)

    expect(result).toEqual({ ai: false })
  })

  it('zero settings rows resolves to the verbatim missing-settings error, and neither updateDocument nor createDocument was called', async () => {
    appwrite.listDocuments.mockImplementation(async () => ({ documents: [] }))

    const result = await setAiEnabled(true)

    expect(result).toEqual({ error: 'Your account settings are missing, so AI auto-filing could not be changed.' })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await setAiEnabled(true)

    expect(result).toEqual({ error: 'You need to be logged in to change this setting.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when the settings read rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('network down'))

    await expect(setAiEnabled(true)).resolves.toEqual({ error: 'network down' })
  })

  // m3 — see getCaptureData's twin above. This copy must stay distinct from the verbatim
  // missing-settings message asserted higher up: that one says retrying cannot help, this one says
  // it might.
  it('returns the verbatim generic fail copy when the rejection carries no message', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error())

    await expect(setAiEnabled(true)).resolves.toEqual({
      error: 'Could not change this setting. Please try again.',
    })
  })
})

describe('getDigestData', () => {
  function fiveCollections(
    people: object[], sections: object[], tasks: object[], notes: object[], settings: object[],
  ) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.people) return { documents: people }
      if (collectionId === COLLECTIONS.sections) return { documents: sections }
      if (collectionId === COLLECTIONS.tasks) return { documents: tasks }
      if (collectionId === COLLECTIONS.captureNotes) return { documents: notes }
      return { documents: settings }
    })
  }

  it('returns all five collections mapped from their repos, and reads exactly five (no events read)', async () => {
    fiveCollections(
      [rawPerson({ $id: 'p1', name: 'Priya Shah' })],
      [rawSection({ $id: 's1', title: 'Likes' })],
      [rawTask({ $id: 't1', title: 'Send invite' })],
      [rawCaptureNote({ $id: 'cn1', text: 'Priya got a raise' })],
      [rawSettings({ $id: 'set1', digestDay: 'Sunday' })],
    )

    const result = await getDigestData()

    expect(appwrite.listDocuments).toHaveBeenCalledTimes(5)
    expect(result).toEqual({
      people: [expect.objectContaining({ $id: 'p1', name: 'Priya Shah' })],
      sections: [expect.objectContaining({ $id: 's1', title: 'Likes' })],
      tasks: [expect.objectContaining({ $id: 't1', title: 'Send invite' })],
      notes: [expect.objectContaining({ $id: 'cn1', text: 'Priya got a raise' })],
      settings: expect.objectContaining({ $id: 'set1', digestDay: 'Sunday' }),
    })
  })

  it('settings: null passes through as null, not an error, when the settings collection returns zero documents', async () => {
    fiveCollections([], [], [], [], [])

    const result = await getDigestData()

    if ('error' in result) throw new Error('expected the load to succeed')
    expect(result.settings).toBeNull()
    expect(result).not.toHaveProperty('error')
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getDigestData()

    expect(result).toEqual({ error: 'You need to be logged in to view your digest.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a repo read rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('network down'))

    await expect(getDigestData()).resolves.toEqual({ error: 'network down' })
  })

  it('returns the verbatim generic fail copy when the rejection carries no message', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error())

    await expect(getDigestData()).resolves.toEqual({
      error: 'Could not load your digest. Please try again.',
    })
  })
})

describe('setDigestConfig', () => {
  it("reads settings, updates that row's $id with the patch, and returns { settings } taken from the update response", async () => {
    appwrite.listDocuments.mockImplementation(async () => ({
      documents: [rawSettings({ $id: 'set9', digestDay: 'Sunday', digestTime: '09:00' })],
    }))
    appwrite.updateDocument.mockImplementation(async () => rawSettings({ $id: 'set9', digestDay: 'Monday', digestTime: '10:00' }))

    const result = await setDigestConfig({ digestDay: 'Monday', digestTime: '10:00' })

    expect(appwrite.updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.settings)
    expect(appwrite.updateDocument.mock.calls[0][2]).toBe('set9')
    expect(appwrite.updateDocument.mock.calls[0][3]).toEqual({ digestDay: 'Monday', digestTime: '10:00' })
    expect(result).toEqual({ settings: expect.objectContaining({ digestDay: 'Monday', digestTime: '10:00' }) })
  })

  it("returns the server's committed settings, not the patch, when they differ — a hardcoded echo of the patch must not survive", async () => {
    appwrite.listDocuments.mockImplementation(async () => ({
      documents: [rawSettings({ $id: 'set9', digestDay: 'Sunday' })],
    }))
    appwrite.updateDocument.mockImplementation(async () => rawSettings({ $id: 'set9', digestDay: 'Tuesday' }))

    const result = await setDigestConfig({ digestDay: 'Monday' })

    expect(result).toEqual({ settings: expect.objectContaining({ digestDay: 'Tuesday' }) })
  })

  it('zero settings rows resolves to the specific missing-settings message (not the generic fail copy), and updateDocument is never called', async () => {
    appwrite.listDocuments.mockImplementation(async () => ({ documents: [] }))

    const result = await setDigestConfig({ digestDay: 'Monday' })

    expect(result).toEqual({ error: 'Your account settings are missing, so your digest settings could not be changed.' })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await setDigestConfig({ digestDay: 'Monday' })

    expect(result).toEqual({ error: 'You need to be logged in to change your digest settings.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when the settings read rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('network down'))

    await expect(setDigestConfig({ digestDay: 'Monday' })).resolves.toEqual({ error: 'network down' })
  })

  it('returns the verbatim generic fail copy when the rejection carries no message', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error())

    await expect(setDigestConfig({ digestDay: 'Monday' })).resolves.toEqual({
      error: 'Could not save your digest settings. Please try again.',
    })
  })
})

describe('snoozePerson', () => {
  it('sends peopleRepo.update(personId, { snoozedUntil }) where snoozedUntil is the exact 7-day-out local date snoozeTarget(now) computes, from a pinned clock', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-31T12:00:00.000Z'))
    try {
      const now = new Date('2026-07-31T12:00:00.000Z')
      const expected = snoozeTarget(now)
      appwrite.updateDocument.mockImplementation(async () => rawPerson({ $id: 'p1', snoozedUntil: expected }))

      const result = await snoozePerson('p1')

      expect(appwrite.updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.people)
      expect(appwrite.updateDocument.mock.calls[0][2]).toBe('p1')
      const sentPatch = appwrite.updateDocument.mock.calls[0][3] as Record<string, unknown>
      expect(sentPatch.snoozedUntil).toBe('2026-08-07')
      expect(sentPatch.snoozedUntil).toBe(expected)
      expect(result).toEqual({ person: expect.objectContaining({ $id: 'p1', snoozedUntil: expected }) })
    } finally {
      vi.useRealTimers()
    }
  })

  it('returns an error and does not update when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await snoozePerson('p1')

    expect(result).toEqual({ error: 'You need to be logged in to snooze a reminder.' })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when the update rejects (e.g. an unknown person)', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error('unknown person'))

    await expect(snoozePerson('p1')).resolves.toEqual({ error: 'unknown person' })
  })

  it('returns the verbatim generic fail copy when the rejection carries no message', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error())

    await expect(snoozePerson('p1')).resolves.toEqual({
      error: 'Could not snooze this reminder. Please try again.',
    })
  })
})

describe('getInsightsData', () => {
  function peopleInteractionsAndCircles(people: object[], interactions: object[], circles: object[]) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.people) return { documents: people }
      if (collectionId === COLLECTIONS.interactions) return { documents: interactions }
      return { documents: circles }
    })
  }

  // Catches: a repo dropped from the Promise.all (the count would be < 3), a returned key
  // swapped/renamed (D-M12-2's exact `{ people, interactions, circles }` shape), and — the
  // brief's explicit constraint — `sections`/`settings` sneaking in as a fourth read (an extra
  // key on the result, or a fourth `listDocuments` call, would break this exact-shape assertion).
  it('returns the mapped people, interactions, and circles from exactly three unfiltered repo reads on the happy path', async () => {
    peopleInteractionsAndCircles(
      [rawPerson({ $id: 'p1' })],
      [rawInteraction({ $id: 'i1' })],
      [rawCircle({ $id: 'c1' })],
    )

    const result = await getInsightsData()

    expect(appwrite.listDocuments).toHaveBeenCalledTimes(3)
    expect(result).toEqual({
      people: [expect.objectContaining({ $id: 'p1' })],
      interactions: [expect.objectContaining({ $id: 'i1' })],
      circles: [expect.objectContaining({ $id: 'c1' })],
    })
  })

  // Catches: the auth-copy string drifting, or the `withSession` null-cookie short-circuit being
  // bypassed so the repos get called anyway.
  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getInsightsData()

    expect(result).toEqual({ error: 'You need to be logged in to view your insights.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  // Catches: a repo rejection propagating as a thrown error instead of being caught by
  // `withSession` (Rule #8), or the fail-copy string drifting.
  it('returns the generic fail copy instead of throwing when a repo read rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error())

    await expect(getInsightsData()).resolves.toEqual({
      error: 'Could not load your insights. Please try again.',
    })
  })
})

describe('getSearchData', () => {
  function fiveCollectionsForSearch(
    people: object[], sections: object[], interactions: object[], circles: object[], settings: object[],
  ) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.people) return { documents: people }
      if (collectionId === COLLECTIONS.sections) return { documents: sections }
      if (collectionId === COLLECTIONS.interactions) return { documents: interactions }
      if (collectionId === COLLECTIONS.circles) return { documents: circles }
      return { documents: settings }
    })
  }

  // Catches: a repo dropped from the Promise.all (the call count would drop below 5, and the
  // destructuring would shift so some key comes back undefined), and a returned key swapped (each
  // fixture below carries a distinct `$id` for its own collection only, so e.g. `interactions`
  // coming back with the `sections` fixture's `$id`/shape fails this exact-shape assertion). Also
  // pins D-M13-17's "no `account.get()`" contract line (M13-N6) — the loader is read-only, so the
  // session's account client must never be touched.
  it('returns all five collections mapped from their repos, verbatim, from exactly five repo reads on the happy path', async () => {
    fiveCollectionsForSearch(
      [rawPerson({ $id: 'p1', name: 'Priya Shah' })],
      [rawSection({ $id: 's1', title: 'Likes' })],
      [rawInteraction({ $id: 'i1', note: 'Caught up about the move' })],
      [rawCircle({ $id: 'c1', name: 'Family' })],
      [rawSettings({ $id: 'set1', hideSensitive: true })],
    )

    const result = await getSearchData()

    expect(appwrite.listDocuments).toHaveBeenCalledTimes(5)
    expect(appwrite.get).not.toHaveBeenCalled()
    expect(result).toEqual({
      people: [expect.objectContaining({ $id: 'p1', name: 'Priya Shah' })],
      sections: [expect.objectContaining({ $id: 's1', title: 'Likes' })],
      interactions: [expect.objectContaining({ $id: 'i1', note: 'Caught up about the move' })],
      circles: [expect.objectContaining({ $id: 'c1', name: 'Family' })],
      settings: expect.objectContaining({ $id: 'set1', hideSensitive: true }),
    })
  })

  // Catches: the loader coercing a missing settings row to a default object instead of passing
  // `null` through (D-M13-6 says that fail-closed default is `src/domain/search.ts`'s job, not
  // this loader's).
  it('settings: null passes through as null, not coerced to a default, when the settings collection returns zero documents', async () => {
    fiveCollectionsForSearch([], [], [], [], [])

    const result = await getSearchData()

    if ('error' in result) throw new Error('expected the load to succeed')
    expect(result.settings).toBeNull()
    expect(result).toEqual({ people: [], sections: [], interactions: [], circles: [], settings: null })
  })

  // Catches: the loader filtering archived people (or their sections) itself — D-M13-5's active-set
  // computation belongs entirely to `src/domain/search.ts` — AND, per the FIXTURE rule generalized
  // after this task's own review (D-M13-16), the loader re-sorting or truncating any of the four
  // array collections instead of passing them through untouched. An order-degenerate fixture (every
  // member sharing one `order`, `$id`s already ascending) makes a wrong sort a no-op, so every
  // `order`/`at` below is deliberately set so the WRONG rule (D-M13-7's `(order, $id)` section sort,
  // an `at`-descending interaction sort, an `order`-ascending circle sort, or a `.slice(0, 1)`
  // truncation of either) would visibly reorder or shrink the array — while the fixture array order
  // itself is left correct. Two people (one archived) with sections in fixture order but *descending*
  // `order`; two interactions in fixture order but *ascending* `at` (so a `b.at.localeCompare(a.at)`
  // sort would reverse them); two circles in fixture order but *descending* `order` (so an
  // `a.order - b.order` sort would reverse them).
  it('returns all five collections unfiltered, unsorted, and untruncated, in exact repo order — including the archived person', async () => {
    fiveCollectionsForSearch(
      [
        rawPerson({ $id: 'p1', name: 'Priya Shah', archived: false }),
        rawPerson({ $id: 'p2', name: 'Old Contact', archived: true }),
      ],
      [
        rawSection({ $id: 's1', personId: 'p1', title: 'Likes', order: 5 }),
        rawSection({ $id: 's2', personId: 'p2', title: 'Archived Section', order: 1 }),
      ],
      [
        rawInteraction({ $id: 'i1', personId: 'p1', at: '2026-07-10T12:00:00.000Z' }),
        rawInteraction({ $id: 'i2', personId: 'p1', at: '2026-07-20T12:00:00.000Z' }),
      ],
      [
        rawCircle({ $id: 'c1', name: 'Family', order: 5 }),
        rawCircle({ $id: 'c2', name: 'Work', order: 1 }),
      ],
      [],
    )

    const result = await getSearchData()

    if ('error' in result) throw new Error('expected the load to succeed')
    expect(result.people.map((p) => p.$id)).toEqual(['p1', 'p2'])
    expect(result.sections.map((s) => s.$id)).toEqual(['s1', 's2'])
    expect(result.interactions.map((i) => i.$id)).toEqual(['i1', 'i2'])
    expect(result.circles.map((c) => c.$id)).toEqual(['c1', 'c2'])
  })

  // Catches: the auth-copy string drifting, or the `withSession` null-cookie short-circuit being
  // bypassed so the repos get called anyway.
  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getSearchData()

    expect(result).toEqual({ error: 'You need to be logged in to search.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  // Catches: a repo rejection propagating as a thrown error instead of being caught by
  // `withSession` (Rule #8), or the fail-copy string drifting.
  it('returns the generic fail copy instead of throwing when a repo read rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error())

    await expect(getSearchData()).resolves.toEqual({
      error: 'Could not load search. Please try again.',
    })
  })
})

describe('setPrivacySettings', () => {
  // The patch's `hideSensitive: false` (not `true`) is deliberate (T1 review, Fix 1): a hard-coded
  // `{ hideSensitive: true }` payload forwarded regardless of the patch would satisfy a `true`
  // patch/assertion pair identically to real forwarding (FIXTURE rule shape 2 applied to a
  // payload) — `false` is the only value a `true`-constant cannot fake.
  it("reads settings, updates that row's $id with the patch, and returns { settings } taken from the update response", async () => {
    appwrite.listDocuments.mockImplementation(async () => ({
      documents: [rawSettings({ $id: 'set9', hideSensitive: true })],
    }))
    appwrite.updateDocument.mockImplementation(async () => rawSettings({ $id: 'set9', hideSensitive: false }))

    const result = await setPrivacySettings({ hideSensitive: false })

    expect(appwrite.updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.settings)
    expect(appwrite.updateDocument.mock.calls[0][2]).toBe('set9')
    expect(appwrite.updateDocument.mock.calls[0][3]).toEqual({ hideSensitive: false })
    expect(result).toEqual({ settings: expect.objectContaining({ hideSensitive: false }) })
  })

  // Mutant this kills: `{ settings: { ...settings, ...patch } }` (the optimistic patch) instead of
  // the repo's `updated` — D-M11-7's "the view renders what was COMMITTED", the same oracle shape
  // setDigestConfig's twin test uses. The payload assertion below (T1 review, Fix 1) is what pins
  // that BOTH keys of a two-key patch are forwarded — without it, `{ hideSensitive: patch.hideSensitive }`
  // (silently dropping the `ai` half of D-M14-4) survives, because this test previously asserted only
  // the mocked response, never what was actually sent to updateDocument.
  it("returns the server's committed settings, not the patch, when they differ — a hardcoded echo of the patch must not survive", async () => {
    appwrite.listDocuments.mockImplementation(async () => ({
      documents: [rawSettings({ $id: 'set9', hideSensitive: false, ai: false })],
    }))
    appwrite.updateDocument.mockImplementation(async () => rawSettings({ $id: 'set9', hideSensitive: false, ai: true }))

    const result = await setPrivacySettings({ hideSensitive: true, ai: true })

    expect(appwrite.updateDocument.mock.calls[0][3]).toEqual({ hideSensitive: true, ai: true })
    expect(result).toEqual({ settings: expect.objectContaining({ hideSensitive: false, ai: true }) })
  })

  // Mutant this kills: dropping the `settings === null` branch and calling `update` with a bogus id
  // — the missing-row branch has its own copy for a reason.
  it('zero settings rows resolves to the specific missing-settings message (not the generic fail copy), and updateDocument is never called', async () => {
    appwrite.listDocuments.mockImplementation(async () => ({ documents: [] }))

    const result = await setPrivacySettings({ hideSensitive: true })

    expect(result).toEqual({ error: 'Your account settings are missing, so this setting could not be changed.' })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await setPrivacySettings({ hideSensitive: true })

    expect(result).toEqual({ error: 'You need to be logged in to change this setting.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when the settings read rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('network down'))

    await expect(setPrivacySettings({ hideSensitive: true })).resolves.toEqual({ error: 'network down' })
  })

  it('returns the verbatim generic fail copy when the rejection carries no message', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error())

    await expect(setPrivacySettings({ hideSensitive: true })).resolves.toEqual({
      error: 'Could not change this setting. Please try again.',
    })
  })
})

describe('getSettingsData', () => {
  // Widened D-M14-5/D-M14-29(b): six collections now, not three — sectionsRepo.listAll,
  // eventsRepo.listAll and interactionsRepo.listAll join the existing Promise.all, the same three
  // calls getCalendarData/getInsightsData already make.
  function sixCollections(
    settings: object[], people: object[], circles: object[],
    sections: object[], events: object[], interactions: object[],
  ) {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.people) return { documents: people }
      if (collectionId === COLLECTIONS.circles) return { documents: circles }
      if (collectionId === COLLECTIONS.sections) return { documents: sections }
      if (collectionId === COLLECTIONS.events) return { documents: events }
      if (collectionId === COLLECTIONS.interactions) return { documents: interactions }
      return { documents: settings }
    })
  }

  // Catches: a repo dropped from the Promise.all, a returned key swapped, and (D-M13-17/M13-N6)
  // an `account.get()` call sneaking into a read-only loader. Each of the six collections carries
  // a distinct, distinguishable `$id`/field so a key swap (e.g. events under `interactions`) is
  // visible — a coincidence-free fixture per THE FIXTURE RULE's "your six collections... must give
  // every collection a distinct, distinguishable value" refinement.
  it('returns { settings, people, circles, sections, events, interactions } mapped from their repos, from exactly six repo reads, and never calls account.get()', async () => {
    sixCollections(
      [rawSettings({ $id: 'set1', hideSensitive: true })],
      [rawPerson({ $id: 'p1', name: 'Priya Shah' })],
      [rawCircle({ $id: 'c1', name: 'Family' })],
      [rawSection({ $id: 's1', title: 'Likes' })],
      [rawEvent({ $id: 'e1', title: 'Dinner' })],
      [rawInteraction({ $id: 'i1', note: 'Caught up about the move' })],
    )

    const result = await getSettingsData()

    expect(appwrite.listDocuments).toHaveBeenCalledTimes(6)
    expect(appwrite.get).not.toHaveBeenCalled()
    expect(result).toEqual({
      settings: expect.objectContaining({ $id: 'set1', hideSensitive: true }),
      people: [expect.objectContaining({ $id: 'p1', name: 'Priya Shah' })],
      circles: [expect.objectContaining({ $id: 'c1', name: 'Family' })],
      sections: [expect.objectContaining({ $id: 's1', title: 'Likes' })],
      events: [expect.objectContaining({ $id: 'e1', title: 'Dinner' })],
      interactions: [expect.objectContaining({ $id: 'i1', note: 'Caught up about the move' })],
    })
  })

  // Mutant this kills: the loader gaining an `account.get()` call — the load-once/read-only
  // precedent `getMapData`/`getDigestData`/`getSearchData` all hold and M13-N6 says pin it, not
  // inherit the gap.
  it('settings: null passes through as null, not an error, when the settings collection returns zero documents', async () => {
    sixCollections([], [], [], [], [], [])

    const result = await getSettingsData()

    if ('error' in result) throw new Error('expected the load to succeed')
    expect(result.settings).toBeNull()
    expect(result).not.toHaveProperty('error')
  })

  // FIXTURE rule (D-M13-16), all three shapes: two people in fixture order but NON-alphabetical
  // name order and DIFFERING archived values (so a sort or an archived-filter both visibly break
  // this), two circles in fixture order but descending `order`, two sections in fixture order but
  // descending `order`, two events in fixture order but DIFFERING `date`, and two interactions in
  // fixture order but DIFFERING `at` — every list-typed collection getting its own order-sensitive
  // decoy pair, mirroring getSearchData's own test exactly (D-M14-5: "unfiltered, unsorted, exactly
  // as the existing three are"). Mutant this kills: any of the five arrays returned sorted,
  // filtered or truncated — the archived people are exactly who the archive panel needs to see as
  // archived, and the un-filtered sections/events/interactions are exactly what D-M14-19's cascade
  // counts and D-M14-9's planImport need.
  it('returns people, circles, sections, events and interactions unfiltered and unsorted, in exact repo order — including the archived person', async () => {
    sixCollections(
      [rawSettings({ $id: 'set1' })],
      [
        rawPerson({ $id: 'p1', name: 'Zed Contact', archived: false }),
        rawPerson({ $id: 'p2', name: 'Amy Contact', archived: true }),
      ],
      [
        rawCircle({ $id: 'c1', name: 'Family', order: 5 }),
        rawCircle({ $id: 'c2', name: 'Work', order: 1 }),
      ],
      [
        rawSection({ $id: 's1', personId: 'p1', title: 'Likes', order: 5, sensitive: true }),
        rawSection({ $id: 's2', personId: 'p2', title: 'Dislikes', order: 1 }),
      ],
      [
        rawEvent({ $id: 'e1', personId: 'p1', title: 'Later event', date: '2026-12-25' }),
        rawEvent({ $id: 'e2', personId: 'p2', title: 'Earlier event', date: '2026-01-01' }),
      ],
      [
        rawInteraction({ $id: 'i1', personId: 'p1', at: '2026-07-20T10:00:00.000Z' }),
        rawInteraction({ $id: 'i2', personId: 'p2', at: '2026-01-05T10:00:00.000Z' }),
      ],
    )

    const result = await getSettingsData()

    if ('error' in result) throw new Error('expected the load to succeed')
    expect(result.people.map((p) => p.$id)).toEqual(['p1', 'p2'])
    expect(result.people.map((p) => p.archived)).toEqual([false, true])
    expect(result.circles.map((c) => c.$id)).toEqual(['c1', 'c2'])
    expect(result.sections.map((s) => s.$id)).toEqual(['s1', 's2'])
    expect(result.events.map((e) => e.$id)).toEqual(['e1', 'e2'])
    expect(result.interactions.map((i) => i.$id)).toEqual(['i1', 'i2'])
  })

  it('returns an error and does not list when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getSettingsData()

    expect(result).toEqual({ error: 'You need to be logged in to view your settings.' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the generic fail copy instead of throwing when a repo read rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error())

    await expect(getSettingsData()).resolves.toEqual({
      error: 'Could not load your settings. Please try again.',
    })
  })
})

describe('applyAiProposal', () => {
  // Verbatim copies pinned here too (not just inline in each assertion) so a copy that drifts
  // between the production map and this file's expectations is a single obvious diff, matching the
  // brief's "own copy, not collapsed" requirement (D-M10-15 §3).
  const AI_OFF_COPY = "AI auto-filing is off, so this proposal can't be applied. Turn it on to try again."
  const STEP5_FAIL_COPY = "Saved the value, but couldn't mark this note as filed. Trying again will say the field is already filled — that's expected. Use Mark as processed to clear it."
  const GENERIC_FAIL_COPY = 'Could not apply this proposal. Please try again.'

  /** Wires getDocument/listDocuments/updateDocument to a coherent apply scenario, routing on
   *  collection id — mirrors the propose route's own `mockDatabase` helper
   *  (app/api/ai/propose/route.test.ts §162), because the same underlying `databases.getDocument`/
   *  `updateDocument` serve captureNotes AND sections here. `section === null` simulates a
   *  REJECTING getDocument (the house shape sectionsRepo.get propagates, never a `| null` return) —
   *  applyAiProposal's own narrow catch (D-M10-15 §2) is what turns that into the `null`
   *  applyProposal expects. */
  function mockApplyScenario(opts: {
    note?: Record<string, unknown> | null
    settings?: Record<string, unknown> | null
    section?: Record<string, unknown> | null
    updatedSection?: Record<string, unknown>
    updatedNote?: Record<string, unknown>
  } = {}) {
    const {
      note = rawCaptureNoteWithProposal(),
      settings = rawSettings({ ai: true }),
      section = rawFieldsSection(),
      updatedSection = rawFieldsSection({
        payload: JSON.stringify([
          { type: 'fields', label: 'Details', value: [{ k: 'Employer', v: 'Loop Studio' }, { k: 'Home city', v: 'Vienna' }] },
        ]),
      }),
      updatedNote = rawCaptureNoteWithProposal(SAMPLE_PROPOSAL, { state: 'filed' }),
    } = opts

    appwrite.getDocument.mockImplementation(async (_db: string, collection: string) => {
      if (collection === COLLECTIONS.captureNotes) {
        if (note === null) throw new Error('Document not found')
        return note
      }
      if (collection === COLLECTIONS.sections) {
        if (section === null) throw new Error('Document not found')
        return section
      }
      throw new Error(`unexpected getDocument collection ${collection}`)
    })

    appwrite.listDocuments.mockImplementation(async (_db: string, collection: string) => {
      if (collection === COLLECTIONS.settings) return { documents: settings ? [settings] : [] }
      throw new Error(`unexpected listDocuments collection ${collection}`)
    })

    appwrite.updateDocument.mockImplementation(async (_db: string, collection: string) => {
      if (collection === COLLECTIONS.sections) return updatedSection
      if (collection === COLLECTIONS.captureNotes) return updatedNote
      throw new Error(`unexpected updateDocument collection ${collection}`)
    })

    return { note, settings, section, updatedSection, updatedNote }
  }

  // ---------------------------------------------------------------------------------------------
  // §3 items 1-2: the happy path, its write ORDER, and that the returned values are the SERVER's.
  // ---------------------------------------------------------------------------------------------

  it('fills the section, THEN marks the note filed (call order), and writes exactly the inputs applyProposal computed', async () => {
    mockApplyScenario()

    const result = await applyAiProposal('cn1')

    expect(appwrite.updateDocument).toHaveBeenCalledTimes(2)
    // Order is the contract (D-M10-7/D-M10-15, the M7-I1 lesson): call[0] must be the section
    // write, call[1] the note-filed write — a test asserting only "both happened" cannot catch the
    // inversion this contract exists to prevent (see the mutation check in the report).
    const [firstCall, secondCall] = appwrite.updateDocument.mock.calls
    expect(firstCall[1]).toBe(COLLECTIONS.sections)
    expect(firstCall[2]).toBe('s1')
    const sectionPatch = firstCall[3] as { payload: string; updatedAt: string }
    expect(JSON.parse(sectionPatch.payload)).toEqual([
      { type: 'fields', label: 'Details', value: [{ k: 'Employer', v: 'Loop Studio' }, { k: 'Home city', v: 'Vienna' }] },
    ])
    expect(secondCall[1]).toBe(COLLECTIONS.captureNotes)
    expect(secondCall[2]).toBe('cn1')
    expect(secondCall[3]).toEqual({ state: 'filed', updatedAt: expect.any(String) })

    if ('error' in result) throw new Error('expected success')
    expect(result.section.$id).toBe('s1')
    expect(result.note).toEqual(expect.objectContaining({ $id: 'cn1', state: 'filed' }))
  })

  it("the returned section/note come from updateDocument's OWN return value, not an echo of the sent patch", async () => {
    // A distinctive updatedAt on BOTH returned rows that the action never computes itself — if the
    // action instead returned the sent patch (or a value it built locally), this stamp could never
    // appear in the result. This is the oracle that catches "return the sent patch instead of the
    // repo's returned row" (report mutation check #6).
    const distinctSection = rawFieldsSection({ updatedAt: '2099-01-01T00:00:00.000Z' })
    const distinctNote = rawCaptureNoteWithProposal(SAMPLE_PROPOSAL, {
      state: 'filed', updatedAt: '2099-01-02T00:00:00.000Z',
    })
    mockApplyScenario({ updatedSection: distinctSection, updatedNote: distinctNote })

    const result = await applyAiProposal('cn1')

    if ('error' in result) throw new Error('expected success')
    expect(result.section.updatedAt).toBe('2099-01-01T00:00:00.000Z')
    expect(result.note.updatedAt).toBe('2099-01-02T00:00:00.000Z')
  })

  // ---------------------------------------------------------------------------------------------
  // N2 / D-M10-15 §4 (corrected 2026-07-31, T5 re-review M2): the action must NOT gate on
  // note.state. NOT because a terminal note fails closed on its own — it does not, in general:
  // applyProposal's re-check only refuses a terminal note once its target field is no longer empty
  // (a 'filed' note's OWN proposal guarantees that; 'processed'/'dismissed' — or a 'filed' note
  // hand-cleared afterward — do not), so there is no `state === 'pending'` clause here (unlike the
  // propose route, which has one only to avoid billing a Gemini call). This path is safe for two
  // other reasons: the strip that triggers this action never renders for a terminal note (D-M10-8 —
  // only a `pending` note with `ai === true` gets one), and applying a still-valid proposal is
  // harmless even when offered.
  //
  // This it.each pins the RULING itself across ALL THREE terminal states, not just one of them
  // (T5 re-review M1 — a prior version fixed only 'processed', so a gate written over
  // 'filed'/'dismissed' alone slipped through). A note whose state is already terminal but whose
  // proposal still resolves to an empty, non-sensitive target (the default fixture's Employer field)
  // applies successfully and is marked 'filed' anyway, for every terminal state. Inserting a
  // forbidden `note.state` gate written over ANY of the three — even just one — makes that state's
  // case fail; see the fix report's mutation check for all three.
  // ---------------------------------------------------------------------------------------------

  it.each(['processed', 'dismissed', 'filed'] as const)(
    "applies successfully even when the note's own state is already terminal ('%s') — D-M10-15 §4 forbids gating on note.state",
    async (state) => {
      mockApplyScenario({ note: rawCaptureNoteWithProposal(SAMPLE_PROPOSAL, { state }) })

      const result = await applyAiProposal('cn1')

      if ('error' in result) throw new Error(`expected success, got ${JSON.stringify(result)}`)
      expect(result.note.state).toBe('filed')
      expect(appwrite.updateDocument).toHaveBeenCalledTimes(2)
    },
  )

  // ---------------------------------------------------------------------------------------------
  // §3 item 3: no proposal on the note.
  // ---------------------------------------------------------------------------------------------

  it('no proposal on the note refuses, and writes nothing', async () => {
    mockApplyScenario({ note: rawCaptureNoteWithProposal(null) })

    const result = await applyAiProposal('cn1')

    expect(result).toEqual({ error: 'This note has no AI proposal to apply.' })
    // N4: this "nothing was written" assertion cannot, by itself, distinguish "guard present" from
    // "guard absent" for this fixture. A null `proposal` always throws on `.sectionId` the moment
    // it's read (inside the section-load's own try), which the narrow catch (D-M10-15 §2) converts
    // to `section = null`; `applyProposal` then refuses independently with 'missing-section', still
    // writing NOTHING (fix report mutation #3). The exact-copy assertion above is the sole
    // discriminator — a `proposal === null` note has no OTHER representable shape to route around
    // that fallthrough without contorting the JSON-boundary contract (D-M10-1). Kept anyway as a
    // general regression guard against an unrelated future bug that DOES write on this path.
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  // ---------------------------------------------------------------------------------------------
  // §3 item 4: AI off, and separately a missing settings row (D-M10-15 §1) — both write nothing.
  // ---------------------------------------------------------------------------------------------

  it('AI off refuses, and writes nothing', async () => {
    mockApplyScenario({ settings: rawSettings({ ai: false }) })

    const result = await applyAiProposal('cn1')

    expect(result).toEqual({ error: AI_OFF_COPY })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('a missing settings row refuses the same way AI-off does (the getCaptureData precedent), and writes nothing', async () => {
    mockApplyScenario({ settings: null })

    const result = await applyAiProposal('cn1')

    expect(result).toEqual({ error: AI_OFF_COPY })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  // ---------------------------------------------------------------------------------------------
  // §3 item 5: a deleted section reaches applyProposal as null (the narrow catch), not as a throw.
  // ---------------------------------------------------------------------------------------------

  it("a section deleted between propose and apply returns the 'missing-section' copy specifically — not the generic withSession failure", async () => {
    mockApplyScenario({ section: null })

    const result = await applyAiProposal('cn1')

    expect(result).toEqual({ error: "That section no longer exists, so this proposal can't be applied." })
    // N3: no separate `.not.toEqual({ error: GENERIC_FAIL_COPY })` here — the exact `toEqual` above
    // already pins THIS specific copy, which is a different string than GENERIC_FAIL_COPY, so a
    // `.not.toEqual` against the generic copy is unconditionally true the moment the line above
    // passes. It was a second, vacuous "not the generic copy" oracle; this comment is the honest
    // form.
    //
    // N4: "nothing was written" cannot discriminate the narrow catch (D-M10-15 §2) either. If that
    // catch were removed, the section load's rejection would propagate uncaught to withSession's OWN
    // catch — which aborts BEFORE any write statement runs for any fixture — so removing it still
    // produces zero writes; only the copy goes generic (fix report mutation #4 reproduces this). The
    // exact-copy assertion above is the sole discriminator for that guard. The assertion below is
    // kept anyway as a general regression guard against an unrelated future bug that DOES write on
    // this path.
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  // ---------------------------------------------------------------------------------------------
  // D-M10-15 §6 (T5 re-review M3): applyProposal's `section.$id === proposal.sectionId` check (T1's
  // I1) says nothing about WHOSE section it is — it never sees the note. Not reachable through the
  // UI today (a note acquires a person exactly once, via a D15 picker keyed on `personId === ''`),
  // so this state is constructed directly rather than through a gesture.
  //
  // I1 (whole-branch review): the guard itself (`section !== null && section.personId !==
  // note.personId`) carries no `note.state` clause, so it must refuse a wrong-person section on
  // EVERY state — a single test driving it on one state only (the prior version of this test always
  // used the 'pending' default) cannot tell "the guard has no state clause" from "the guard silently
  // gained one". Concretely: adding `note.state === 'pending' &&` to the guard still refuses for
  // 'pending' — so a one-state oracle stays green — while silently letting the wrong-person write
  // through for the other three states, exactly the states D-M10-15 §4 (as corrected) requires to
  // reach the write successfully. `it.each` over all four `CaptureNoteState` values closes that,
  // the same shape the sibling `note.state` DO-NOT oracle above already uses.
  // ---------------------------------------------------------------------------------------------

  it.each(['pending', 'processed', 'dismissed', 'filed'] as const)(
    "a section that now belongs to a DIFFERENT person than the note's own refuses with the 'missing-section' copy, and writes nothing — for every note state ('%s')",
    async (state) => {
      // The section keeps SAMPLE_PROPOSAL's target (the 'Employer' pair) empty and non-sensitive —
      // rawFieldsSection()'s own default shape — with ONLY personId changed to 'p2' against the
      // note's 'p1'. That is deliberate: without the D-M10-15 §6 re-check, this fixture is one
      // applyProposal would happily accept (section.$id still equals proposal.sectionId, the target
      // is still empty and non-sensitive), so deleting the check turns this into a genuine
      // updateDocument call rather than a fixture the domain layer would refuse anyway for some
      // unrelated reason.
      mockApplyScenario({
        note: rawCaptureNoteWithProposal(SAMPLE_PROPOSAL, { state }),
        section: rawFieldsSection({ personId: 'p2' }),
      })

      const result = await applyAiProposal('cn1')

      expect(result).toEqual({ error: "That section no longer exists, so this proposal can't be applied." })
      expect(appwrite.updateDocument).not.toHaveBeenCalled()
    },
  )

  // ---------------------------------------------------------------------------------------------
  // §3 item 6: every ApplyResult reason gets its OWN copy, driven through REAL data (not a faked
  // applyProposal return) — real section/proposal shapes that make the actual domain function land
  // on that reason.
  // ---------------------------------------------------------------------------------------------

  describe('each ApplyResult reason gets its own copy and writes nothing', () => {
    it("'sensitive' — the target section is now flagged sensitive", async () => {
      mockApplyScenario({ section: rawFieldsSection({ sensitive: true }) })

      const result = await applyAiProposal('cn1')

      expect(result).toEqual({ error: "That section is now marked sensitive, so AI can't fill it." })
      expect(appwrite.updateDocument).not.toHaveBeenCalled()
    })

    it("'missing-field' — the label now names two inputs (D-M10-13), so it is no longer a single target", async () => {
      mockApplyScenario({
        section: rawFieldsSection({
          payload: JSON.stringify([
            { type: 'fields', label: 'Details', value: [{ k: 'Employer', v: '' }] },
            { type: 'text', label: 'Details', value: '' },
          ]),
        }),
      })

      const result = await applyAiProposal('cn1')

      expect(result).toEqual({
        error: 'That field could not be found — it may have been renamed, removed, or now shares its label with another field.',
      })
      expect(appwrite.updateDocument).not.toHaveBeenCalled()
    })

    it("'not-empty' — the target pair was hand-filled between propose and apply", async () => {
      mockApplyScenario({
        section: rawFieldsSection({
          payload: JSON.stringify([
            { type: 'fields', label: 'Details', value: [{ k: 'Employer', v: 'Filled by hand' }, { k: 'Home city', v: 'Vienna' }] },
          ]),
        }),
      })

      const result = await applyAiProposal('cn1')

      expect(result).toEqual({ error: 'That field has already been filled.' })
      expect(appwrite.updateDocument).not.toHaveBeenCalled()
    })

    it("'unsupported-type' — the input was retyped to a type M10 cannot fill", async () => {
      mockApplyScenario({
        section: rawFieldsSection({
          payload: JSON.stringify([{ type: 'date', label: 'Details', value: '', recurring: false }]),
        }),
      })

      const result = await applyAiProposal('cn1')

      expect(result).toEqual({ error: "That field's type can no longer be filled by AI." })
      expect(appwrite.updateDocument).not.toHaveBeenCalled()
    })

    it("'invalid-value' — a blank stored value (D-M10-12) reaches applyProposal's fields arm", async () => {
      mockApplyScenario({ note: rawCaptureNoteWithProposal({ ...SAMPLE_PROPOSAL, value: '   ' }) })

      const result = await applyAiProposal('cn1')

      expect(result).toEqual({ error: 'The proposed value is no longer valid.' })
      expect(appwrite.updateDocument).not.toHaveBeenCalled()
    })
  })

  // ---------------------------------------------------------------------------------------------
  // §3 item 7: step 4 (the section write) throws.
  // ---------------------------------------------------------------------------------------------

  it('step 4 (the section write) throwing returns { error } and the note is NOT marked filed', async () => {
    mockApplyScenario()
    appwrite.updateDocument.mockImplementation(async (_db: string, collection: string) => {
      if (collection === COLLECTIONS.sections) throw new Error('Appwrite is down')
      throw new Error(`unexpected updateDocument collection ${collection}`)
    })

    const result = await applyAiProposal('cn1')

    expect(result).toEqual({ error: 'Appwrite is down' })
    // The proof that no second write was attempted: updateDocument was called exactly once, and
    // that one call targeted sections, never captureNotes.
    expect(appwrite.updateDocument).toHaveBeenCalledTimes(1)
    expect(appwrite.updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.sections)
  })

  // ---------------------------------------------------------------------------------------------
  // §3 item 8: step 5 (the note-filed write) throws — M7-I1 in miniature.
  // ---------------------------------------------------------------------------------------------

  it('step 5 (marking the note filed) throwing returns the step-5-specific copy, and the section write is NOT rolled back', async () => {
    const { updatedSection } = mockApplyScenario()
    appwrite.updateDocument.mockImplementation(async (_db: string, collection: string) => {
      if (collection === COLLECTIONS.sections) return updatedSection
      if (collection === COLLECTIONS.captureNotes) throw new Error('Appwrite is down')
      throw new Error(`unexpected updateDocument collection ${collection}`)
    })

    const result = await applyAiProposal('cn1')

    expect(result).toEqual({ error: STEP5_FAIL_COPY })
    // N3: no separate `.not.toEqual({ error: GENERIC_FAIL_COPY })` here — the exact `toEqual` above
    // already pins the step-5-specific copy, which is a different string than GENERIC_FAIL_COPY, so
    // a `.not.toEqual` against the generic copy is unconditionally true the moment the line above
    // passes. Not the generic withSession copy — the whole point of step 5's own catch (D-M10-15
    // §4) — but that fact is proven by the `toEqual` above, not by a second, vacuous oracle.
    // Both writes were ATTEMPTED — the section write is not rolled back (there is nothing to roll
    // back TO, and the value genuinely IS filed per D-M10-15 §4).
    expect(appwrite.updateDocument).toHaveBeenCalledTimes(2)
    expect(appwrite.updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.sections)
    expect(appwrite.updateDocument.mock.calls[1][1]).toBe(COLLECTIONS.captureNotes)
  })

  // ---------------------------------------------------------------------------------------------
  // Rule #8 + boilerplate, mirroring every other describe block's shape.
  // ---------------------------------------------------------------------------------------------

  it('returns an error and reads nothing when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await applyAiProposal('cn1')

    expect(result).toEqual({ error: 'You need to be logged in to apply this proposal.' })
    expect(appwrite.getDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when the note load rejects', async () => {
    appwrite.getDocument.mockRejectedValue(new Error('Document not found'))

    await expect(applyAiProposal('cn1')).resolves.toEqual({ error: 'Document not found' })
  })

  // m3 — see getCaptureData's twin above.
  it('returns the verbatim generic fail copy when the note-load rejection carries no message', async () => {
    appwrite.getDocument.mockRejectedValue(new Error())

    await expect(applyAiProposal('cn1')).resolves.toEqual({ error: GENERIC_FAIL_COPY })
  })
})

// =================================================================================================
// M14 T5 — the write paths
// =================================================================================================

describe('setPersonArchived', () => {
  it('archives a person: writes { archived: true } and returns the committed person', async () => {
    appwrite.updateDocument.mockResolvedValue(rawPerson({ $id: 'p1', archived: true }))

    const result = await setPersonArchived('p1', true)

    expect(result).toEqual({ person: expect.objectContaining({ $id: 'p1', archived: true }) })
    expect(appwrite.updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.people)
    expect(appwrite.updateDocument.mock.calls[0][2]).toBe('p1')
    const data = appwrite.updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.archived).toBe(true)
  })

  // D-M14-15: archive is reversible, BOTH directions — a mutant that ignores the argument and
  // always writes `true` would pass a suite that only ever archived. Un-archiving proves the
  // second direction independently.
  it('un-archives a person: writes { archived: false } — kills a mutant that always writes true', async () => {
    appwrite.updateDocument.mockResolvedValue(rawPerson({ $id: 'p1', archived: false }))

    await setPersonArchived('p1', false)

    const data = appwrite.updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.archived).toBe(false)
  })

  it('returns an error and does not write when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await setPersonArchived('p1', true)

    expect(result).toEqual({ error: 'You need to be logged in to change this person\'s archived status.' })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when Appwrite rejects', async () => {
    appwrite.updateDocument.mockRejectedValue(new Error('Person not found'))

    await expect(setPersonArchived('missing', true)).resolves.toEqual({ error: 'Person not found' })
  })
})

describe('hardDeletePerson', () => {
  const TARGET = 'target'

  // One doc per child collection belonging to the target, ONE decoy per collection belonging to
  // someone else (D-M13-16 shape 1/2 — a fixture that only ever has the target's own rows could
  // not distinguish "delete the target's children" from "delete everything"). `events` and
  // `captureNotes` have no listByPerson (D-M14-16), so their decoys exercise the CLIENT-SIDE
  // filter specifically. `captureNotes` gets a THIRD row — an UNMATCHED note (personId === '') —
  // because D-M14-16 draws a three-way line (mine / someone else's / nobody's), and a fixture with
  // only two of those cannot pin the third.
  function wireCascadeFixtures() {
    const sections = [
      rawSection({ $id: 'sec-mine', personId: TARGET }),
      rawSection({ $id: 'sec-other', personId: 'other' }),
    ]
    const interactions = [
      rawInteraction({ $id: 'int-mine', personId: TARGET }),
      rawInteraction({ $id: 'int-other', personId: 'other' }),
    ]
    const tasks = [
      rawTask({ $id: 'task-mine', personId: TARGET }),
      rawTask({ $id: 'task-other', personId: 'other' }),
    ]
    const events = [
      rawEvent({ $id: 'ev-mine', personId: TARGET }),
      rawEvent({ $id: 'ev-other', personId: 'other' }),
    ]
    const gifts = [
      rawGift({ $id: 'gift-mine', personId: TARGET }),
      rawGift({ $id: 'gift-other', personId: 'other' }),
    ]
    const giftHistory = [
      rawGiftHistory({ $id: 'gh-mine', personId: TARGET }),
      rawGiftHistory({ $id: 'gh-other', personId: 'other' }),
    ]
    const captureNotes = [
      rawCaptureNote({ $id: 'note-mine', personId: TARGET }),
      rawCaptureNote({ $id: 'note-other', personId: 'other' }),
      rawCaptureNote({ $id: 'note-unmatched', personId: '' }),
    ]
    const people = [
      rawPerson({ $id: TARGET, name: 'Target Person' }),
      // Tombstone target: an OTHER person introduced BY the target. `met` must survive untouched.
      rawPerson({ $id: 'child-of-target', name: 'Introduced By Target', viaId: TARGET, met: 'a real story' }),
      // Decoy: introduced by someone else entirely — must NOT be touched.
      rawPerson({ $id: 'child-of-other', name: 'Introduced By Someone Else', viaId: 'someone-else' }),
      // Decoy: no viaId at all.
      rawPerson({ $id: 'no-via', name: 'No Introduction' }),
    ]

    // listByPerson (sections/interactions/tasks/gifts/giftHistory) issues a REAL
    // Query.equal('personId', …) filter — mirrored here so the fixture actually proves the
    // server-side filter is used, rather than only proving a client-side one would also work.
    // events/captureNotes/people have no such query (D-M14-16: no listByPerson on those three) —
    // they always come back UNFILTERED, and hardDeletePerson must filter them itself.
    function personIdFilter(queries: string[] | undefined): string | undefined {
      for (const q of queries ?? []) {
        try {
          const parsed = JSON.parse(q) as { method?: string; attribute?: string; values?: unknown[] }
          if (parsed.method === 'equal' && parsed.attribute === 'personId') return parsed.values?.[0] as string
        } catch { /* not a personId query */ }
      }
      return undefined
    }

    appwrite.getDocument.mockImplementation(async (dbId: string, collectionId: string, id: string) => {
      if (collectionId === COLLECTIONS.people && id === TARGET) return rawPerson({ $id: TARGET, name: 'Target Person' })
      throw new Error('Document not found')
    })
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string, queries?: string[]) => {
      const filterId = personIdFilter(queries)
      if (collectionId === COLLECTIONS.sections) return { documents: filterId ? sections.filter((s) => s.personId === filterId) : sections }
      if (collectionId === COLLECTIONS.interactions) return { documents: filterId ? interactions.filter((i) => i.personId === filterId) : interactions }
      if (collectionId === COLLECTIONS.tasks) return { documents: filterId ? tasks.filter((t) => t.personId === filterId) : tasks }
      if (collectionId === COLLECTIONS.events) return { documents: events } // listAll — no query filter exists
      if (collectionId === COLLECTIONS.gifts) return { documents: filterId ? gifts.filter((g) => g.personId === filterId) : gifts }
      if (collectionId === COLLECTIONS.giftHistory) return { documents: filterId ? giftHistory.filter((h) => h.personId === filterId) : giftHistory }
      if (collectionId === COLLECTIONS.captureNotes) return { documents: captureNotes } // listAll — no query filter exists
      if (collectionId === COLLECTIONS.people) return { documents: people } // list — no query filter exists
      return { documents: [] }
    })
    appwrite.updateDocument.mockImplementation(async (dbId: string, collectionId: string, id: string, data?: object) => (
      rawPerson({ $id: id, ...data })
    ))
  }

  it('reads the person FIRST — a missing id fails before any list or delete call runs', async () => {
    appwrite.getDocument.mockRejectedValue(new Error('Document not found'))

    const result = await hardDeletePerson('missing')

    expect(result).toEqual({ error: 'Document not found' })
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
    expect(appwrite.deleteDocument).not.toHaveBeenCalled()
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('deletes exactly the TARGET\'s own rows from every child collection — the decoys belonging to another person are left untouched', async () => {
    wireCascadeFixtures()

    const result = await hardDeletePerson(TARGET)

    expect(result).toEqual({ ok: true })
    const deletedByCollection = new Map<string, string[]>()
    for (const [, collectionId, id] of appwrite.deleteDocument.mock.calls as [string, string, string][]) {
      deletedByCollection.set(collectionId, [...(deletedByCollection.get(collectionId) ?? []), id])
    }
    expect(deletedByCollection.get(COLLECTIONS.sections)).toEqual(['sec-mine'])
    expect(deletedByCollection.get(COLLECTIONS.interactions)).toEqual(['int-mine'])
    expect(deletedByCollection.get(COLLECTIONS.tasks)).toEqual(['task-mine'])
    expect(deletedByCollection.get(COLLECTIONS.gifts)).toEqual(['gift-mine'])
    expect(deletedByCollection.get(COLLECTIONS.giftHistory)).toEqual(['gh-mine'])
    // eventsRepo has no listByPerson (D-M14-16) — filtered client-side out of listAll.
    expect(deletedByCollection.get(COLLECTIONS.events)).toEqual(['ev-mine'])
    // captureNotes: matched-to-target only. Neither the other person's note NOR the unmatched
    // (personId === '') note is deleted.
    expect(deletedByCollection.get(COLLECTIONS.captureNotes)).toEqual(['note-mine'])
    // The person itself is deleted exactly once, LAST (see the order test below).
    expect(deletedByCollection.get(COLLECTIONS.people)).toEqual([TARGET])
  })

  it('tombstones the inbound viaId edge to REMOVED_VIA_ID, leaving met UNTOUCHED, and does not touch a child introduced by someone else', async () => {
    wireCascadeFixtures()

    await hardDeletePerson(TARGET)

    const peopleUpdates = appwrite.updateDocument.mock.calls.filter(([, collectionId]) => collectionId === COLLECTIONS.people)
    expect(peopleUpdates).toHaveLength(1)
    const [, , id, data] = peopleUpdates[0]
    expect(id).toBe('child-of-target')
    expect((data as Record<string, unknown>).viaId).toBe(REMOVED_VIA_ID)
    // `met` is not part of the patch at all — the story of how they met survives untouched.
    // Asserting the key is ABSENT (not merely unequal) is what a `met: ''` mutant fails.
    expect('met' in (data as Record<string, unknown>)).toBe(false)
  })

  it('the cascade order is a contract across ALL THREE adjacencies: every child delete happens before the tombstone update, the tombstone update happens before the person is deleted, and the person delete is the LAST call of either kind (D-M14-16, tightened wave 39)', async () => {
    wireCascadeFixtures()

    await hardDeletePerson(TARGET)

    const personDeleteCall = appwrite.deleteDocument.mock.calls.findIndex(
      ([, collectionId, id]) => collectionId === COLLECTIONS.people && id === TARGET,
    )
    expect(personDeleteCall).toBeGreaterThanOrEqual(0)
    const personDeleteOrder = appwrite.deleteDocument.mock.invocationCallOrder[personDeleteCall]

    // Every OTHER deleteDocument call (the seven child collections) happened strictly before it.
    appwrite.deleteDocument.mock.calls.forEach(([, collectionId, id], i) => {
      if (collectionId === COLLECTIONS.people && id === TARGET) return
      expect(appwrite.deleteDocument.mock.invocationCallOrder[i]).toBeLessThan(personDeleteOrder)
    })
    // The tombstone update happened strictly before the person delete too (invocationCallOrder is
    // a single shared counter across every mock function, so this compares across the two spies).
    const tombstoneCallIndex = appwrite.updateDocument.mock.calls.findIndex(
      ([, collectionId]) => collectionId === COLLECTIONS.people,
    )
    expect(tombstoneCallIndex).toBeGreaterThanOrEqual(0)
    const tombstoneOrder = appwrite.updateDocument.mock.invocationCallOrder[tombstoneCallIndex]
    expect(tombstoneOrder).toBeLessThan(personDeleteOrder)
    // THIRD adjacency (T5 review S5): every child collection's delete happened strictly BEFORE the
    // tombstone update, not merely before the person delete — a tombstone written while the person
    // and their children still exist is a FALSE tombstone (live rows claiming "introduced by a
    // removed contact" about somebody still present), strictly LESS recoverable than an orphan.
    appwrite.deleteDocument.mock.calls.forEach(([, collectionId, id], i) => {
      if (collectionId === COLLECTIONS.people && id === TARGET) return
      expect(appwrite.deleteDocument.mock.invocationCallOrder[i]).toBeLessThan(tombstoneOrder)
    })
  })

  it('returns an error and reads nothing when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await hardDeletePerson(TARGET)

    expect(result).toHaveProperty('error')
    expect(appwrite.getDocument).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a child delete rejects', async () => {
    wireCascadeFixtures()
    appwrite.deleteDocument.mockRejectedValue(new Error('Network error'))

    await expect(hardDeletePerson(TARGET)).resolves.toEqual({ error: 'Network error' })
  })
})

describe('applyImportAction', () => {
  it('a skip contact row and a skip event row write NOTHING and count neither created nor merged nor failed', async () => {
    const plan = importPlanFx({
      rows: [contactRowFx({ kind: 'skip', reason: 'ambiguous', candidates: ['A', 'B'] })],
      events: [eventRowFx({ kind: 'skip', reason: 'no match' })],
    })

    const result = await applyImportAction(plan)

    expect(result).toEqual({ peopleCreated: 0, peopleMerged: 0, peopleFailed: 0, eventsCreated: 0, eventsFailed: 0 })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it("a 'create' row: creates the person through createPerson (name + circle VERBATIM from the plan), applies its fills as ONE patch, and appends its Contact section verbatim — FIXTURE: two DIFFERING fills (D-M13-16 shape 2)", async () => {
    appwrite.createDocument.mockImplementation(async (dbId: string, collectionId: string, docId: string, data: object) => {
      if (collectionId === COLLECTIONS.people) return rawPerson({ $id: 'new-johan', ...data })
      if (collectionId === COLLECTIONS.sections) return rawSection({ $id: 'new-sec', ...data })
      throw new Error(`unexpected createDocument(${collectionId})`)
    })
    const plan = importPlanFx({
      rows: [contactRowFx({
        kind: 'create', sourceName: 'Johan Reyes', personId: '', circleId: 'c-new-people',
        fills: [{ field: 'bday', value: '1987-10-05' }, { field: 'city', value: 'Vienna' }],
        contactSection: {
          op: 'create', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
          pairs: [{ k: 'Email', v: 'johan@example.com' }],
        },
      })],
    })

    const result = await applyImportAction(plan)

    expect(result).toEqual({ peopleCreated: 1, peopleMerged: 0, peopleFailed: 0, eventsCreated: 0, eventsFailed: 0 })
    const createPersonCall = appwrite.createDocument.mock.calls.find((c) => c[1] === COLLECTIONS.people)!
    const personData = createPersonCall[3] as Record<string, unknown>
    expect(personData.name).toBe('Johan Reyes')
    expect(personData.circleId).toBe('c-new-people')
    const fillCall = appwrite.updateDocument.mock.calls.find((c) => c[1] === COLLECTIONS.people)!
    expect(fillCall[2]).toBe('new-johan')
    const fillData = fillCall[3] as Record<string, unknown>
    expect(fillData.bday).toBe('1987-10-05')
    expect(fillData.city).toBe('Vienna')
    const sectionCall = appwrite.createDocument.mock.calls.find((c) => c[1] === COLLECTIONS.sections)!
    const sectionData = sectionCall[3] as Record<string, unknown>
    expect(sectionData.personId).toBe('new-johan')
    expect(sectionData.title).toBe('Contact')
    expect(sectionData.description).toBe('Imported from vCard')
    expect(sectionData.sensitive).toBe(false)
    expect(sectionData.order).toBe(0)
    expect(JSON.parse(sectionData.payload as string)).toEqual([
      { type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'johan@example.com' }] },
    ])
  })

  it("a 'merge' row: verifies the person still resolves, applies its fill, and fills the EXISTING Contact section at the EXACT planned sectionId/inputIndex — FIXTURE: a decoy input BEFORE and a decoy input AFTER the target (D-M13-16 shape 3), and a decoy section id that throws if targeted", async () => {
    appwrite.getDocument.mockImplementation(async (dbId: string, collectionId: string, id: string) => {
      if (collectionId === COLLECTIONS.people && id === 'sam') return rawPerson({ $id: 'sam', name: 'Sam Whitaker' })
      if (collectionId === COLLECTIONS.sections && id === 'sec-target') {
        return rawSection({
          $id: 'sec-target', personId: 'sam', title: 'Contact',
          payload: JSON.stringify([
            { type: 'text', label: 'decoy-before', value: 'x' },
            { type: 'fields', label: 'Contact', value: [{ k: 'Email', v: '' }, { k: 'Phone', v: '555-0100' }] },
            { type: 'toggle', label: 'decoy-after', value: false },
          ]),
        })
      }
      throw new Error(`unexpected getDocument(${collectionId}, ${id})`)
    })
    // sectionsRepo.update's return value is parsed as a SectionDoc (JSON.parse(raw.payload)) — the
    // default beforeEach mock returns a bare rawPerson() with no `payload`, which would throw
    // before this test's own assertions ever run.
    appwrite.updateDocument.mockImplementation(async (dbId: string, collectionId: string, id: string, data?: object) => (
      collectionId === COLLECTIONS.sections ? rawSection({ $id: id, ...data }) : rawPerson({ $id: id, ...data })
    ))
    const plan = importPlanFx({
      rows: [contactRowFx({
        kind: 'merge', sourceName: 'Sam Whitaker', personId: 'sam', circleId: '',
        fills: [{ field: 'addr', value: 'Museumstrasse 5, Vienna' }],
        contactSection: { op: 'fill', sectionId: 'sec-target', inputIndex: 1, pairs: [{ k: 'Email', v: 'sam@example.com' }], conflicts: [] },
      })],
    })

    const result = await applyImportAction(plan)

    expect(result).toEqual({ peopleCreated: 0, peopleMerged: 1, peopleFailed: 0, eventsCreated: 0, eventsFailed: 0 })
    const fillCall = appwrite.updateDocument.mock.calls.find((c) => c[1] === COLLECTIONS.people)!
    expect(fillCall[2]).toBe('sam')
    expect((fillCall[3] as Record<string, unknown>).addr).toBe('Museumstrasse 5, Vienna')
    const sectionCall = appwrite.updateDocument.mock.calls.find((c) => c[1] === COLLECTIONS.sections)!
    expect(sectionCall[2]).toBe('sec-target')
    const inputs = JSON.parse((sectionCall[3] as Record<string, unknown>).payload as string)
    // Decoys on both sides are UNTOUCHED — proves the write targeted inputIndex 1, not 0 or 2.
    expect(inputs[0]).toEqual({ type: 'text', label: 'decoy-before', value: 'x' })
    expect(inputs[2]).toEqual({ type: 'toggle', label: 'decoy-after', value: false })
    // The empty Email pair is FILLED with the plan's value; the untouched Phone pair survives —
    // proves the merge is by KEY, not a whole-array overwrite.
    expect(inputs[1]).toEqual({ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'sam@example.com' }, { k: 'Phone', v: '555-0100' }] })
  })

  // D-M14-30(b) (whole-branch review F2, consumer 2): a Contact-section `fill` plan can carry
  // EMPTY `pairs` — a conflicts-only fill, where every incoming Contact field disagreed with what
  // is stored. Before the guard, this issued a byte-identical `sectionsRepo.update` (bumping
  // `updatedAt` over a no-op write) anyway. The row still MERGES — a fill with zero pairs but a
  // non-empty `conflicts` array is not "nothing to import" (that classification belongs to
  // `planContactRow`, not to the write path) — but the sections collection must see no write.
  it("a 'merge' row's contactSection fill with EMPTY pairs (conflicts-only) writes NOTHING to the section, and the row still counts as merged (D-M14-30(b))", async () => {
    appwrite.getDocument.mockImplementation(async (dbId: string, collectionId: string, id: string) => {
      if (collectionId === COLLECTIONS.people && id === 'sam') return rawPerson({ $id: 'sam', name: 'Sam Whitaker' })
      if (collectionId === COLLECTIONS.sections && id === 'sec-target') {
        return rawSection({
          $id: 'sec-target', personId: 'sam', title: 'Contact',
          payload: JSON.stringify([{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'first@example.com' }] }]),
        })
      }
      throw new Error(`unexpected getDocument(${collectionId}, ${id})`)
    })
    // A well-formed section-shaped response, so that IF the guard is dropped and a write is
    // (wrongly) attempted, the assertion below catches it as a call rather than as an incidental
    // JSON.parse throw against the default beforeEach mock's payload-less rawPerson() response.
    appwrite.updateDocument.mockImplementation(async (dbId: string, collectionId: string, id: string, data?: object) => (
      collectionId === COLLECTIONS.sections ? rawSection({ $id: id, ...data }) : rawPerson({ $id: id, ...data })
    ))
    const plan = importPlanFx({
      rows: [contactRowFx({
        kind: 'merge', sourceName: 'Sam Whitaker', personId: 'sam', circleId: '', fills: [],
        contactSection: {
          op: 'fill', sectionId: 'sec-target', inputIndex: 0, pairs: [],
          conflicts: [{ k: 'Email', mine: 'first@example.com', theirs: 'new@example.com' }],
        },
      })],
    })

    const result = await applyImportAction(plan)

    expect(result).toEqual({ peopleCreated: 0, peopleMerged: 1, peopleFailed: 0, eventsCreated: 0, eventsFailed: 0 })
    expect(appwrite.updateDocument.mock.calls.some((c) => c[1] === COLLECTIONS.sections)).toBe(false)
    expect(appwrite.updateDocument.mock.calls.some((c) => c[1] === COLLECTIONS.people)).toBe(false)
  })

  it("a 'merge' row whose personId no longer resolves is reported FAILED — no fill is written, and the row is never re-matched against a different person (D-M14-11)", async () => {
    appwrite.getDocument.mockRejectedValue(new Error('Document not found'))
    const plan = importPlanFx({
      rows: [contactRowFx({ kind: 'merge', sourceName: 'Ghost', personId: 'gone', fills: [{ field: 'city', value: 'Berlin' }] })],
    })

    const result = await applyImportAction(plan)

    expect(result).toEqual({ peopleCreated: 0, peopleMerged: 0, peopleFailed: 1, eventsCreated: 0, eventsFailed: 0 })
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  // applyContactSectionFill's stale-target guard (T5 review S4, D-M14-13's doc comment): a
  // plan's sectionId/inputIndex was computed at PREVIEW time and may no longer match the section
  // by APPLY time. Without the `target.type !== 'fields'` half, a plan whose inputIndex now lands
  // on a non-fields input would spread a STRING into characters and write a structurally invalid
  // input into a live section, counted as a successful merge rather than a failure.
  it("a 'merge' row's contactSection fill THROWS — reported FAILED, nothing written — when the planned inputIndex now points at a NON-'fields' input (stale-target guard, half 1: the type check)", async () => {
    appwrite.getDocument.mockImplementation(async (dbId: string, collectionId: string, id: string) => {
      if (collectionId === COLLECTIONS.people && id === 'sam') return rawPerson({ $id: 'sam', name: 'Sam Whitaker' })
      if (collectionId === COLLECTIONS.sections && id === 'sec-target') {
        return rawSection({
          $id: 'sec-target', personId: 'sam', title: 'Contact',
          payload: JSON.stringify([{ type: 'text', label: 'decoy-before', value: 'now a text input' }]),
        })
      }
      throw new Error(`unexpected getDocument(${collectionId}, ${id})`)
    })
    const plan = importPlanFx({
      rows: [contactRowFx({
        kind: 'merge', sourceName: 'Sam Whitaker', personId: 'sam', circleId: '', fills: [],
        contactSection: { op: 'fill', sectionId: 'sec-target', inputIndex: 0, pairs: [{ k: 'Email', v: 'sam@example.com' }], conflicts: [] },
      })],
    })

    const result = await applyImportAction(plan)

    expect(result).toEqual({ peopleCreated: 0, peopleMerged: 0, peopleFailed: 1, eventsCreated: 0, eventsFailed: 0 })
    expect(appwrite.updateDocument.mock.calls.some((c) => c[1] === COLLECTIONS.sections)).toBe(false)
  })

  // T5 re-review F2: unlike the type-check test above, this does NOT independently pin the
  // `target === undefined` arm of the guard. Dropping only that arm (leaving `target.type !==
  // 'fields'`) still throws here — `target.type` on `undefined` — and `applyImportAction`'s
  // `catch { peopleFailed += 1 }` discards every thrown message, so this test's outcome (one
  // failed row, no section write) is identical either way. It is named for and asserts the
  // OUTCOME an out-of-range index produces, not the specific guard arm that produces it — see the
  // doc comment on `applyContactSectionFill` for why that arm stays unobservable by design rather
  // than by gap: making it observable would mean exporting a module-private helper (this file has
  // `'use server'`, so every export becomes a callable Server Action) for no reason but this test.
  it("an out-of-range planned inputIndex is reported FAILED with nothing written (does not independently pin the guard's `undefined` arm — see comment above and on `applyContactSectionFill`)", async () => {
    appwrite.getDocument.mockImplementation(async (dbId: string, collectionId: string, id: string) => {
      if (collectionId === COLLECTIONS.people && id === 'sam') return rawPerson({ $id: 'sam', name: 'Sam Whitaker' })
      if (collectionId === COLLECTIONS.sections && id === 'sec-target') {
        return rawSection({
          $id: 'sec-target', personId: 'sam', title: 'Contact',
          payload: JSON.stringify([{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: '' }] }]),
        })
      }
      throw new Error(`unexpected getDocument(${collectionId}, ${id})`)
    })
    const plan = importPlanFx({
      rows: [contactRowFx({
        kind: 'merge', sourceName: 'Sam Whitaker', personId: 'sam', circleId: '', fills: [],
        // Only ONE input exists on the section (index 0) — index 5 is stale/out of range.
        contactSection: { op: 'fill', sectionId: 'sec-target', inputIndex: 5, pairs: [{ k: 'Email', v: 'sam@example.com' }], conflicts: [] },
      })],
    })

    const result = await applyImportAction(plan)

    expect(result).toEqual({ peopleCreated: 0, peopleMerged: 0, peopleFailed: 1, eventsCreated: 0, eventsFailed: 0 })
    expect(appwrite.updateDocument.mock.calls.some((c) => c[1] === COLLECTIONS.sections)).toBe(false)
  })

  it('processing continues past a failed row — a later row in the SAME plan still writes (per-row try/catch, not a whole-import abort)', async () => {
    appwrite.getDocument.mockImplementation(async (dbId: string, collectionId: string, id: string) => {
      if (collectionId === COLLECTIONS.people && id === 'gone') throw new Error('Document not found')
      return rawPerson({ $id: id })
    })
    appwrite.createDocument.mockImplementation(async (dbId: string, collectionId: string, docId: string, data: object) => (
      collectionId === COLLECTIONS.people ? rawPerson({ $id: 'new2', ...data }) : rawSection({ $id: 's-new', ...data })
    ))
    const plan = importPlanFx({
      rows: [
        contactRowFx({ kind: 'merge', sourceName: 'Ghost', personId: 'gone', fills: [{ field: 'city', value: 'Berlin' }] }),
        contactRowFx({ kind: 'create', sourceName: 'Second Person', circleId: 'c1', fills: [] }),
      ],
    })

    const result = await applyImportAction(plan)

    expect(result).toEqual({ peopleCreated: 1, peopleMerged: 0, peopleFailed: 1, eventsCreated: 0, eventsFailed: 0 })
    expect(appwrite.createDocument.mock.calls.some((c) => c[1] === COLLECTIONS.people)).toBe(true)
  })

  it("an event 'create' row is written EXACTLY as planned (personId/title/date verbatim, no re-derivation) once its person still resolves", async () => {
    appwrite.getDocument.mockResolvedValue(rawPerson({ $id: 'p1' }))
    appwrite.createDocument.mockResolvedValue(rawEvent({ $id: 'ev-new', personId: 'p1', title: 'Studio visit', date: '2026-09-15' }))
    const plan = importPlanFx({
      events: [eventRowFx({ kind: 'create', sourceSummary: 'Dario — Studio visit', personId: 'p1', title: 'Studio visit', date: '2026-09-15' })],
    })

    const result = await applyImportAction(plan)

    expect(result).toEqual({ peopleCreated: 0, peopleMerged: 0, peopleFailed: 0, eventsCreated: 1, eventsFailed: 0 })
    const [, collectionId, , data] = appwrite.createDocument.mock.calls[0]
    expect(collectionId).toBe(COLLECTIONS.events)
    expect((data as Record<string, unknown>).personId).toBe('p1')
    expect((data as Record<string, unknown>).title).toBe('Studio visit')
    expect((data as Record<string, unknown>).date).toBe('2026-09-15')
  })

  it("an event 'create' row whose personId no longer resolves is reported FAILED — no event document is created", async () => {
    appwrite.getDocument.mockRejectedValue(new Error('Document not found'))
    const plan = importPlanFx({
      events: [eventRowFx({ kind: 'create', personId: 'gone', title: 'Studio visit', date: '2026-09-15' })],
    })

    const result = await applyImportAction(plan)

    expect(result).toEqual({ peopleCreated: 0, peopleMerged: 0, peopleFailed: 0, eventsCreated: 0, eventsFailed: 1 })
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })

  it('returns an error and writes nothing when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)
    const plan = importPlanFx({ rows: [contactRowFx({ kind: 'create', sourceName: 'X', circleId: 'c1' })] })

    const result = await applyImportAction(plan)

    expect(result).toHaveProperty('error')
    expect(appwrite.createDocument).not.toHaveBeenCalled()
  })
})

// A REAL in-memory document store, keyed by `$id` within each collection (T5 wave 2, F1) —
// replaces the per-collection CALL COUNTER `resetDemoAction`'s tests used to use, which decided
// what `listDocuments` returned purely from how many times it had been called for a collection,
// never from what `createDocument`/`deleteDocument` had actually done. A call counter cannot
// express state, so it cannot express order either (D-M14-18, wave 40): `resetDemoAction`'s third
// step, `circlesRepo.list`, is a pure READ with no write of its own to pin against, so lifting it
// above `applySeed` (step 2) still returned the counter's canned "fresh circles" answer on the
// third circles-read, and every gate stayed green. A store has no such blind spot — it has no
// concept of "the third read"; it can only answer with whatever is actually IN it, so
// `circlesRepo.list` after the wipe genuinely sees an empty collection until `applySeed` actually
// writes into it. `queries` (e.g. `Query.orderAsc('order')`, `Query.limit`) are accepted but
// ignored: every fixture below stores at most a handful of documents per collection, well under
// any page size, and insertion order already matches creation order (`applySeed` iterates
// `plan.circles` in `order` sequence), so no test here depends on server-side sorting.
type StoreDoc = { $id: string } & Record<string, unknown>

function wireStoreFixtures(seedDocs: Partial<Record<string, StoreDoc[]>> = {}): Map<string, Map<string, StoreDoc>> {
  const store = new Map<string, Map<string, StoreDoc>>()
  for (const collectionId of Object.values(COLLECTIONS)) {
    const docs = seedDocs[collectionId] ?? []
    store.set(collectionId, new Map(docs.map((d): [string, StoreDoc] => [d.$id, d])))
  }

  appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => ({
    documents: [...(store.get(collectionId)?.values() ?? [])],
  }))
  appwrite.createDocument.mockImplementation(async (dbId: string, collectionId: string, id: string, data: object) => {
    const doc: StoreDoc = { $id: id, ...(data as Record<string, unknown>) }
    store.get(collectionId)?.set(id, doc)
    return doc
  })
  appwrite.deleteDocument.mockImplementation(async (dbId: string, collectionId: string, id: string) => {
    store.get(collectionId)?.delete(id)
    return {}
  })
  return store
}

describe('resetDemoAction', () => {
  function wireResetFixtures() {
    const seed: Partial<Record<string, StoreDoc[]>> = {
      [COLLECTIONS.circles]: [rawCircle({ $id: 'old-circle' }) as StoreDoc],
      // A NON-UTC timezone here is what lets "preserved" and "defaulted to UTC" be told apart —
      // a fixture already sitting at 'UTC' cannot distinguish the two (the coinciding-values
      // defect this branch is written against).
      [COLLECTIONS.settings]: [{ $id: 'old-settings', userTimezone: 'Europe/Vienna' }],
    }
    for (const collectionId of Object.values(COLLECTIONS)) {
      if (collectionId === COLLECTIONS.circles || collectionId === COLLECTIONS.settings) continue
      seed[collectionId] = [{ $id: `${collectionId}-doc` }]
    }
    wireStoreFixtures(seed)
    mockedApplyDemoSeed.mockResolvedValue({ created: 9 })
  }

  it("deletes every document across all TWELVE collections, then re-seeds through the EXISTING applySeed + applyDemoSeed functions, and returns applyDemoSeed's result", async () => {
    wireResetFixtures()

    const result = await resetDemoAction()

    expect(result).toEqual({ created: 9 })
    const deletedCollections = new Set(appwrite.deleteDocument.mock.calls.map((c) => c[1]))
    expect(deletedCollections).toEqual(new Set(Object.values(COLLECTIONS)))
    expect(deletedCollections.size).toBe(12)
    // applySeed's real writes: one settings row, 4 circles, 6 templates (seedNewUser's plan).
    expect(appwrite.createDocument.mock.calls.filter((c) => c[1] === COLLECTIONS.settings)).toHaveLength(1)
    expect(appwrite.createDocument.mock.calls.filter((c) => c[1] === COLLECTIONS.circles)).toHaveLength(4)
    expect(appwrite.createDocument.mock.calls.filter((c) => c[1] === COLLECTIONS.sectionTemplates)).toHaveLength(6)
    expect(mockedApplyDemoSeed).toHaveBeenCalledTimes(1)
    const [, userId, circles] = mockedApplyDemoSeed.mock.calls[0]
    expect(userId).toBe('u1')
    // The store is real: `circlesRepo.list` (step 3) after the wipe+reseed sees exactly the FOUR
    // circles `applySeed` (step 2) just created — `seedNewUser`'s own order, not the pre-wipe
    // 'old-circle' and not an empty read either. Reordering step 3 above step 2 (T5 review F1,
    // D-M14-18) makes this see the emptied store instead, because a `const` binding captures
    // whatever the store held AT THAT MOMENT — this is what kills that mutant, with no new test.
    expect((circles as { name: string }[]).map((c) => c.name)).toEqual(['Family', 'Close Friends', 'Work', 'New People'])
    // T9 (D-M14-25, the blanked-$id residual): the name-only assertion above cannot tell a real
    // id from a blanked one, and `applyDemoSeed` matches circles on NAME but WRITES `$id` onto
    // every demo person — so a blanked/swapped id here would silently attach every demo person to
    // no circle. The store is real (D-M14-18, wave 40), so a canned id would not survive it; pin
    // the property instead — the ids reaching `applyDemoSeed` are exactly the ids the store
    // assigned to the four circles `applySeed` (step 2) just created via `ID.unique()`, in the
    // same order. Order-sensitive, so this also dies under an id swapped for another circle's.
    const circleCreateIds = appwrite.createDocument.mock.calls
      .filter((c) => c[1] === COLLECTIONS.circles)
      .map((c) => c[2] as string)
    expect((circles as { $id: string }[]).map((c) => c.$id)).toEqual(circleCreateIds)
  })

  it('drains a collection across MULTIPLE pages rather than stopping after the first page — a >100-row collection is not left half-deleted', async () => {
    let calls = 0
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId !== COLLECTIONS.people) return { documents: [] }
      calls += 1
      if (calls === 1) return { documents: [{ $id: 'p-a' }] }
      if (calls === 2) return { documents: [{ $id: 'p-b' }] }
      return { documents: [] }
    })
    mockedApplyDemoSeed.mockResolvedValue({ created: 0 })

    await resetDemoAction()

    const peopleDeletes = appwrite.deleteDocument.mock.calls.filter((c) => c[1] === COLLECTIONS.people).map((c) => c[2])
    expect(peopleDeletes).toEqual(['p-a', 'p-b'])
  })

  // Mutation-catch: skipping any single one of the twelve collections.
  it('the deleted-collection set contains every one of the twelve COLLECTIONS values, individually', async () => {
    wireResetFixtures()

    await resetDemoAction()

    const deletedCollections = new Set(appwrite.deleteDocument.mock.calls.map((c) => c[1]))
    for (const id of Object.values(COLLECTIONS)) expect(deletedCollections.has(id)).toBe(true)
  })

  it('returns an error and deletes nothing when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await resetDemoAction()

    expect(result).toHaveProperty('error')
    expect(appwrite.deleteDocument).not.toHaveBeenCalled()
    expect(mockedApplyDemoSeed).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when applyDemoSeed rejects', async () => {
    wireResetFixtures()
    mockedApplyDemoSeed.mockRejectedValue(new Error('Demo seed needs the "Work" circle'))

    await expect(resetDemoAction()).resolves.toEqual({ error: 'Demo seed needs the "Work" circle' })
  })

  // D-M14-18 (wave 39): a reset is "reload the demo data", not "re-onboard me" — the caller's
  // TIMEZONE must survive the wipe. A fixture whose stored timezone is already 'UTC' cannot tell
  // "preserved" apart from "defaulted", so this fixture deliberately pins a NON-UTC value.
  it("preserves the caller's existing timezone across the wipe — reads it BEFORE deleting the settings row, not seedNewUser's 'UTC' default (D-M14-18)", async () => {
    wireResetFixtures()

    await resetDemoAction()

    const settingsCreateCall = appwrite.createDocument.mock.calls.find((c) => c[1] === COLLECTIONS.settings)!
    const settingsData = settingsCreateCall[3] as Record<string, unknown>
    expect(settingsData.userTimezone).toBe('Europe/Vienna')
  })

  // T5 re-review F3: the OLD per-collection call-counter version of this fixture had a comment
  // claiming its `n >= 3` circles branch read "the FRESH circles applySeed just created" — measured
  // false. `deleteAllDocuments` breaks on the FIRST empty page, so the circles wipe here (nothing to
  // delete) consumed exactly one call, and `circlesRepo.list` landed on `n === 2`, the STILL-EMPTY
  // branch, not `n === 3`; the `n >= 3` arm was dead code. A store has no branch to be dead: there is
  // nothing here to reach for the WRONG reason, because there is no reason-by-call-count at all.
  it("falls back to 'UTC' — seedNewUser's own existing default — when there is no settings row to read", async () => {
    wireStoreFixtures()
    mockedApplyDemoSeed.mockResolvedValue({ created: 0 })

    await resetDemoAction()

    const settingsCreateCall = appwrite.createDocument.mock.calls.find((c) => c[1] === COLLECTIONS.settings)!
    const settingsData = settingsCreateCall[3] as Record<string, unknown>
    expect(settingsData.userTimezone).toBe('UTC')
  })

  // T5 review S1 (BLOCKING): a call-counter mock proves the RETURNED documents look right on
  // whichever call number runs third, but says nothing about ORDER — so lifting `applySeed`
  // above the wipe (leaving the account empty) and running `applyDemoSeed` before `applySeed`
  // (resolving circle names against a store that doesn't exist yet) both passed the whole suite.
  // `invocationCallOrder` is a single shared counter across every mock function on this object, so
  // comparing across `deleteDocument`/`createDocument`/`mockedApplyDemoSeed` proves ORDER directly
  // — it doesn't need the fixture to encode state at all.
  //
  // This only reaches the THREE steps that emit one of those three calls — the wipe, applySeed's
  // creates, and applyDemoSeed itself. `resetDemoAction`'s fourth step, `circlesRepo.list`, is a
  // pure READ between the last two and emits none of them (T5 re-review F1): reordering IT is what
  // the store-backed circles assertion in the first test above catches, not this one.
  it('the wipe completes before applySeed writes, and applySeed completes before applyDemoSeed runs — both inversions are pinned (D-M14-18)', async () => {
    wireResetFixtures()

    await resetDemoAction()

    const lastWipeDeleteOrder = Math.max(...appwrite.deleteDocument.mock.invocationCallOrder)
    // Every createDocument call in this test comes from the REAL applySeed — applyDemoSeed is
    // mocked out and writes nothing through `appwrite.createDocument`.
    const seedCreateOrders = appwrite.createDocument.mock.calls.map((_, i) => appwrite.createDocument.mock.invocationCallOrder[i])
    expect(seedCreateOrders.length).toBeGreaterThan(0)
    const firstSeedCreateOrder = Math.min(...seedCreateOrders)
    const lastSeedCreateOrder = Math.max(...seedCreateOrders)
    const applyDemoSeedOrder = mockedApplyDemoSeed.mock.invocationCallOrder[0]

    // Kills "applySeed lifted above the wipe": every applySeed create must land AFTER the LAST
    // wipe delete, not before it.
    expect(firstSeedCreateOrder).toBeGreaterThan(lastWipeDeleteOrder)
    // Kills "applyDemoSeed run before applySeed": applyDemoSeed must land AFTER every applySeed
    // create.
    expect(applyDemoSeedOrder).toBeGreaterThan(lastSeedCreateOrder)
  })
})

describe('exportVaultAction', () => {
  function wireExportFixtures() {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      // circleId 'c1' matches the circle fixture's own $id below — D-M14-6/D-M14-7's "complete,
      // re-importable" claim rests on the circle actually resolving in the rendered output, which
      // a mismatched circleId (the T5 review's S2 fixture) could never exercise.
      if (collectionId === COLLECTIONS.people) return { documents: [rawPerson({ $id: 'p1', name: 'Lena Marchetti', circleId: 'c1' })] }
      if (collectionId === COLLECTIONS.circles) return { documents: [rawCircle({ $id: 'c1', name: 'Family' })] }
      if (collectionId === COLLECTIONS.sections) return { documents: [rawSection({ $id: 's1', personId: 'p1' })] }
      if (collectionId === COLLECTIONS.sectionTemplates) return { documents: [rawTemplate({ $id: 't1', title: 'Likes' })] }
      return { documents: [] }
    })
  }

  it("reads people/circles/sections/templates and returns exportMarkdown's rendering, with the injected exportedAt and the templates' account-local $id STRIPPED (D-M14-26)", async () => {
    wireExportFixtures()

    const result = await exportVaultAction()

    expect(result).toHaveProperty('markdown')
    const markdown = (result as { markdown: string }).markdown
    expect(markdown).toContain('## Lena Marchetti')
    expect(markdown).toContain('"title": "Likes"')
    expect(markdown).not.toContain('"$id"')
    expect(markdown).toMatch(/_Exported \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/)
    // T5 review S2 (BLOCKING): circles and sections were read into the Promise.all but never
    // OBSERVED by the assertions above — a mutant snapshotting `{ circles: [], sections: [] }`
    // still passed. The fixture already wires a circle and a section; assert both actually reach
    // the rendered markdown.
    expect(markdown).toContain('- Circle: Family')
    expect(markdown).toContain('_Tags_ **Likes**: coffee, hiking')
  })

  it('returns an error and reads nothing when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await exportVaultAction()

    expect(result).toHaveProperty('error')
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a read rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('Network error'))

    await expect(exportVaultAction()).resolves.toEqual({ error: 'Network error' })
  })
})

describe('exportCalendarAction', () => {
  it("reads events/people/sections/tasks, merges them under the EVERYONE scope (mirroring CalendarView's own .ics export call), and returns the rendered .ics", async () => {
    appwrite.listDocuments.mockImplementation(async (dbId: string, collectionId: string) => {
      if (collectionId === COLLECTIONS.events) return { documents: [rawEvent({ $id: 'e1', personId: 'p1', title: 'Dinner', date: '2026-08-01' })] }
      if (collectionId === COLLECTIONS.people) return { documents: [rawPerson({ $id: 'p1', name: 'Lena Marchetti' })] }
      // T5 review S3: the fixture returns [] for sections/tasks in EVERY test unless overridden —
      // a fixture that's empty in every test cannot tell "read and rendered" from "silently
      // dropped" apart (D-M13-16 shape 3). One date-bearing profile section input and one dated
      // task, both distinct from the added-event SUMMARY above.
      if (collectionId === COLLECTIONS.sections) {
        return {
          documents: [rawSection({
            $id: 's1', personId: 'p1',
            payload: JSON.stringify([{ type: 'date', label: 'Anniversary', value: '2026-09-10', recurring: false }]),
          })],
        }
      }
      if (collectionId === COLLECTIONS.tasks) {
        return { documents: [rawTask({ $id: 't1', personId: 'p1', title: 'Send invite', date: '2026-08-05' })] }
      }
      return { documents: [] }
    })

    const result = await exportCalendarAction()

    expect(result).toHaveProperty('ics')
    const ics = (result as { ics: string }).ics
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('SUMMARY:Lena — Dinner')
    // The profile-section date and the task deadline both reached the rendered .ics — a mutant
    // that swapped either read for `[]` produced a byte-identical .ics before this assertion.
    expect(ics).toContain('SUMMARY:Lena — Anniversary')
    expect(ics).toContain('SUMMARY:Lena — Send invite')
  })

  it('returns an error and reads nothing when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await exportCalendarAction()

    expect(result).toHaveProperty('error')
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
  })

  it('returns the failure as action state instead of throwing when a read rejects', async () => {
    appwrite.listDocuments.mockRejectedValue(new Error('Network error'))

    await expect(exportCalendarAction()).resolves.toEqual({ error: 'Network error' })
  })
})
