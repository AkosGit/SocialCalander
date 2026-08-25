import type { FieldPair, PersonDoc, SectionDoc, SectionInput } from '../data/schema'
import { ageFromBirthday } from './people'

// A "simple" section (e.g. Likes) has one input rendered directly; a "composite"
// (e.g. Details) has several labeled inputs. T4/T5 use this to choose the render path.
export function isComposite(section: { inputs: SectionInput[] }): boolean {
  return section.inputs.length > 1
}

const ALWAYS_OPEN_TITLES = new Set(['Likes', 'Hobbies', 'Personal Info'])

// Open when: first section (index 0) OR composite OR title is in the always-open list.
export function defaultOpen(section: { title: string; inputs: SectionInput[] }, index: number): boolean {
  if (index === 0) return true
  if (isComposite(section)) return true
  return ALWAYS_OPEN_TITLES.has(section.title)
}

// Synthetic, non-persisted section derived from the PersonDoc — always rendered first.
// No `$id`: that is how T5/T6/T8 know it is derived (not editable/removable).
export type DerivedSection = { title: string; description: string; sensitive: false; inputs: SectionInput[] }

// F5: the single canonical id used by both ProfileView and SectionCard for their localStorage
// open-state key (T5-D-d) — the two copies had to stay in lock-step, so this is now the one
// implementation. The derived Basic Info section has no `$id`, so its stable `title` stands in.
export function sectionIdFor(section: SectionDoc | DerivedSection): string {
  return '$id' in section ? section.$id : section.title
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Exported for reuse by T4's date-input renderer (roll-up finding T1-M4: a third
// 'YYYY-MM-DD' parser must not be added — this is the one canonical implementation).
export function formatBday(bday: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bday)
  if (!match) return '—'
  const [, y, m, d] = match
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`
}

function joinLocation(city: string, country: string): string {
  const parts = [city, country].filter((s) => s.trim() !== '')
  return parts.length > 0 ? parts.join(', ') : '—'
}

export function deriveBasicInfo(person: PersonDoc, now: Date): DerivedSection {
  const age = ageFromBirthday(person.bday, now)
  const fields: FieldPair[] = [
    { k: 'Name', v: person.name.trim() !== '' ? person.name : '—' },
    { k: 'Location', v: joinLocation(person.city, person.country) },
    { k: 'Address', v: person.addr.trim() !== '' ? person.addr : '—' },
    { k: 'Birthday', v: formatBday(person.bday) },
    { k: 'Age', v: age === null ? '—' : String(age) },
  ]
  return {
    title: 'Basic Info',
    description: '',
    sensitive: false,
    inputs: [{ type: 'fields', label: 'Basic Info', value: fields }],
  }
}
