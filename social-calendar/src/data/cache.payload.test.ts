import { describe, it, expect, beforeEach } from 'vitest'
import { cacheRead, clearCache, type CachedRecord } from './cache'
import { CACHE_DB_NAME, VIEWS_STORE } from './idb'
import { buildAllArmFixtures } from '@/src/test/sectionInputFixtures'
import type { SectionDoc } from '@/src/data/schema'

// Reads the object store DIRECTLY, bypassing readCached, so this assertion does not depend on
// this module's own reader being correct.
function readRawRecord(key: string): Promise<CachedRecord | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(CACHE_DB_NAME)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const request = db.transaction(VIEWS_STORE, 'readonly').objectStore(VIEWS_STORE).get(key)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        resolve(request.result as CachedRecord | undefined)
        db.close()
      }
    }
  })
}

// Every distinctive value the eleven-arm builder emits, EXCEPT toggle's boolean `true` — see the
// file header for why that one is excluded deliberately rather than by oversight.
//
// `location.value.lat`/`.lng` are included alongside `place` — a gap in an earlier draft of this
// sweep omitted the coordinates. That omission would have mattered more here than anywhere else
// in this codebase: leaked location coordinates are the exact shape of the open M17.1 defect
// (`placePins` reads every section's location input with no sensitivity check). An oracle for "no
// sensitive content reaches disk" that cannot see coordinates has a hole precisely where this
// project already has a known leak.
//
// The SECTION-level `title`/`description` (as opposed to each arm's own `.label`) are swept too.
// D2 classifies a sensitive section's title as protected content — that's why `stubSection` blanks
// it and why the arm labels are already swept. The structural assertion below only catches the
// title failing to be blanked at its own field; it can't catch the title leaking anywhere ELSE in
// the serialized payload (a duplicated field, a nested copy, a future cache-index key). Sweeping
// catches a leak regardless of code path, which is the point of having both assertions.
function sweepableValues(): string[] {
  const arms = buildAllArmFixtures()
  return [
    arms.text.value,
    ...arms.tags.value,
    ...arms.bullets.value,
    arms.fields.value[0].k, arms.fields.value[0].v,
    String(arms.number.value),
    // Latent false-failure hazard: this fixture's date arm is the literal '2026-05-01', and
    // `CachedRecord.cachedAt` is `new Date().toISOString()` at real run time. If this suite is
    // ever executed on the actual calendar date 2026-05-01, `cachedAt` will contain that
    // substring and the sweep below will fail against a correctly-sanitized record. This fails
    // SAFE (a false failure, never a masked leak) — do not restructure the test or the shared
    // fixture builder to dodge it; just recognize it if it happens.
    arms.date.value,
    arms.choice.value, ...arms.choice.options,
    String(arms.rating.value),
    arms.link.value, arms.link.text,
    arms.location.value.place,
    String(arms.location.value.lat),
    String(arms.location.value.lng),
    ...Object.values(arms).map((a) => a.label),
    'Therapy notes',
    'Sensitive description',
  ]
}

function sensitiveSection(): SectionDoc {
  return {
    $id: 'sec-1',
    personId: 'person-1',
    title: 'Therapy notes',
    description: 'Sensitive description',
    sensitive: true,
    order: 2,
    inputs: Object.values(buildAllArmFixtures()),
    updatedAt: '2026-08-19T10:00:00.000Z',
  }
}

beforeEach(async () => {
  await clearCache()
})

describe('THE ORACLE: sensitive content never reaches IndexedDB', () => {
  it('stores a sensitive section structurally emptied — no inputs, no title, no description', async () => {
    await cacheRead('profile', async () => ({ sections: [sensitiveSection()] }))

    const record = await readRawRecord('profile')
    const stored = (record!.payload as { sections: SectionDoc[] }).sections[0]
    expect(stored.inputs).toEqual([])
    expect(stored.title).toBe('')
    expect(stored.description).toBe('')
  })

  it('stores none of the sweepable values from the eleven-arm union', async () => {
    await cacheRead('profile', async () => ({ sections: [sensitiveSection()] }))

    const record = await readRawRecord('profile')
    const serialized = JSON.stringify(record)
    const leaked = sweepableValues().filter((value) => serialized.includes(value))
    expect(leaked).toEqual([])
  })

  it('the sweep itself is meaningful — every value it looks for IS present before sanitizing', () => {
    // Guards against a vacuous oracle: if the fixture values were absent from an unsanitized
    // payload too, the test above would pass no matter what the cache wrote.
    const serialized = JSON.stringify({ sections: [sensitiveSection()] })
    const missing = sweepableValues().filter((value) => !serialized.includes(value))
    expect(missing).toEqual([])
  })

  it('keeps identity and ordering so the offline view does not silently restructure', async () => {
    await cacheRead('profile', async () => ({ sections: [sensitiveSection()] }))

    const record = await readRawRecord('profile')
    const stored = (record!.payload as { sections: SectionDoc[] }).sections[0]
    expect(stored.$id).toBe('sec-1')
    expect(stored.personId).toBe('person-1')
    expect(stored.order).toBe(2)
    expect(stored.sensitive).toBe(true)
    expect(stored.updatedAt).toBe('2026-08-19T10:00:00.000Z')
  })

  it('a NON-sensitive section survives intact — the cache is not a blanket redactor', async () => {
    const plain = { ...sensitiveSection(), $id: 'sec-2', title: 'Hobbies', sensitive: false }
    await cacheRead('profile', async () => ({ sections: [plain] }))

    const record = await readRawRecord('profile')
    const stored = (record!.payload as { sections: SectionDoc[] }).sections[0]
    expect(stored).toEqual(plain)
  })
})
