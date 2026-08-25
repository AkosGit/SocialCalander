import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { sectionTemplatesRepo } from './sectionTemplatesRepo'
import { DB_ID, COLLECTIONS } from '../schema'
import type { SectionTemplate, SectionTemplateDoc } from '../schema'
import { ownerPermissions } from '../seed'

type CreateDocument = (
  databaseId: string, collectionId: string, documentId: string, data: object, permissions?: string[],
) => Promise<object>
type ListDocuments = (
  databaseId: string, collectionId: string, queries?: string[],
) => Promise<{ documents: object[] }>

const baseTemplate: SectionTemplate = {
  title: 'Likes',
  description: 'Things they enjoy',
  sensitive: false,
  inputs: [{ label: 'Likes', type: 'tags' }],
}

function rawTemplate(overrides: Record<string, unknown> = {}) {
  return {
    $id: 't1',
    title: 'Likes',
    payload: JSON.stringify(baseTemplate),
    ...overrides,
  }
}

describe('sectionTemplatesRepo.listAll', () => {
  it('queries ordered newest-first by $createdAt, targets the sectionTemplates collection, and maps payload to fields', async () => {
    const otherTemplate: SectionTemplate = {
      title: 'Dislikes',
      description: 'Things to avoid',
      sensitive: false,
      inputs: [{ label: 'Dislikes', type: 'tags' }],
    }
    const listDocuments = vi.fn<ListDocuments>(async () => ({
      documents: [
        rawTemplate({ $id: 't2', title: 'Dislikes', payload: JSON.stringify(otherTemplate) }),
        rawTemplate({ $id: 't1' }),
      ],
    }))
    const databases = { listDocuments } as unknown as Databases

    const result = await sectionTemplatesRepo.listAll(databases)

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.sectionTemplates)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.orderDesc('$createdAt')])
    expect(result).toEqual<SectionTemplateDoc[]>([
      { $id: 't2', title: 'Dislikes', description: 'Things to avoid', sensitive: false, inputs: [{ label: 'Dislikes', type: 'tags' }] },
      { $id: 't1', title: 'Likes', description: 'Things they enjoy', sensitive: false, inputs: [{ label: 'Likes', type: 'tags' }] },
    ])
  })
})

describe('sectionTemplatesRepo.create', () => {
  it('writes exactly { title, payload } — no other keys — via createDocument with owner permissions', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawTemplate())
    const databases = { createDocument } as unknown as Databases

    await sectionTemplatesRepo.create(databases, 'u42', baseTemplate)

    expect(createDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(createDocument.mock.calls[0][1]).toBe(COLLECTIONS.sectionTemplates)
    expect(typeof createDocument.mock.calls[0][2]).toBe('string')
    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ title: baseTemplate.title, payload: JSON.stringify(baseTemplate) })
    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
  })

  it('returns the parsed created doc', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawTemplate({ $id: 'new1' }))
    const databases = { createDocument } as unknown as Databases

    const result = await sectionTemplatesRepo.create(databases, 'u42', baseTemplate)

    expect(result).toEqual<SectionTemplateDoc>({ $id: 'new1', ...baseTemplate })
  })
})

describe('sectionTemplatesRepo.createMany', () => {
  it('creates each template in order via createDocument and returns the created docs in order', async () => {
    const templates: SectionTemplate[] = [
      { title: 'Likes', description: '', sensitive: false, inputs: [{ label: 'Likes', type: 'tags' }] },
      { title: 'Dislikes', description: '', sensitive: false, inputs: [{ label: 'Dislikes', type: 'tags' }] },
      { title: 'Triggers', description: '', sensitive: true, inputs: [{ label: 'Triggers', type: 'bullets' }] },
    ]
    const createDocument = vi.fn<CreateDocument>(async (_db, _coll, _id, data) => (
      rawTemplate({ $id: `t-${(data as { title: string }).title}`, title: (data as { title: string }).title, payload: (data as { payload: string }).payload })
    ))
    const databases = { createDocument } as unknown as Databases

    const result = await sectionTemplatesRepo.createMany(databases, 'u42', templates)

    expect(createDocument).toHaveBeenCalledTimes(3)
    expect(result).toEqual<SectionTemplateDoc[]>([
      { $id: 't-Likes', ...templates[0] },
      { $id: 't-Dislikes', ...templates[1] },
      { $id: 't-Triggers', ...templates[2] },
    ])
    // Owner perms applied to every write, and each write hits the sectionTemplates collection.
    for (const call of createDocument.mock.calls) {
      expect(call[1]).toBe(COLLECTIONS.sectionTemplates)
      expect(call[4]).toEqual(ownerPermissions('u42'))
    }
  })
})
