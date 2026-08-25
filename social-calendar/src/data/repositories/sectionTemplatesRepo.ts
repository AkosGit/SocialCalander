import { ID, Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { SectionTemplate, SectionTemplateDoc } from '../schema'
import { ownerPermissions } from '../seed'

/** Repo-internal detail (mirrors sectionsRepo's D1): the live `sectionTemplates` collection has
 * exactly two attributes, `title` + `payload` (a JSON string of the full `SectionTemplate`). There
 * is no `updatedAt` on this collection (unlike `sections`) — do not write one. */
interface SectionTemplateRow {
  title: string
  payload: string // JSON.stringify(SectionTemplate)
}

/** The payload is only ever written by this repo/seed, so it's a controlled boundary — no defensive parse guard needed (same stance as sectionsRepo). */
function toDoc(raw: Models.Document & SectionTemplateRow): SectionTemplateDoc {
  const template = JSON.parse(raw.payload) as SectionTemplate
  return { $id: raw.$id, ...template }
}

export const sectionTemplatesRepo = {
  /** Newest-first via the Appwrite built-in `$createdAt` system attribute — imported/created
   * templates prepend visually with no new sortable column. */
  async listAll(databases: Databases): Promise<SectionTemplateDoc[]> {
    const res = await databases.listDocuments<Models.Document & SectionTemplateRow>(
      DB_ID, COLLECTIONS.sectionTemplates, [Query.orderDesc('$createdAt')],
    )
    return res.documents.map(toDoc)
  },

  async create(databases: Databases, userId: string, template: SectionTemplate): Promise<SectionTemplateDoc> {
    const data = { title: template.title, payload: JSON.stringify(template) }
    const raw = await databases.createDocument<Models.Document & SectionTemplateRow>(
      DB_ID, COLLECTIONS.sectionTemplates, ID.unique(), data, ownerPermissions(userId),
    )
    return toDoc(raw)
  },

  async createMany(databases: Databases, userId: string, templates: SectionTemplate[]): Promise<SectionTemplateDoc[]> {
    const created: SectionTemplateDoc[] = []
    for (const template of templates) {
      created.push(await sectionTemplatesRepo.create(databases, userId, template))
    }
    return created
  },
}
