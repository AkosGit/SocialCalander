import type { CircleDoc, PersonDoc } from '../data/schema'

export type Scope =
  | { kind: 'everyone' }
  | { kind: 'circle'; id: string; name: string }
  | { kind: 'person'; id: string; name: string }

export const EVERYONE: Scope = { kind: 'everyone' }

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0]
}

/** "{n} person" for exactly one, "{n} people" otherwise — mirrors ManageCirclesModal's countLabel. */
function peopleLabel(count: number): string {
  return `${count} ${count === 1 ? 'person' : 'people'}`
}

export function scopeIds(scope: Scope, people: PersonDoc[]): string[] {
  if (scope.kind === 'person') return [scope.id]
  if (scope.kind === 'circle') {
    return people.filter((p) => !p.archived && p.circleId === scope.id).map((p) => p.$id)
  }
  return people.filter((p) => !p.archived).map((p) => p.$id)
}

export function scopeHint(scope: Scope, people: PersonDoc[]): string {
  if (scope.kind === 'person') {
    return `Events, map & capture scoped to ${firstName(scope.name)}`
  }
  if (scope.kind === 'circle') {
    const count = people.filter((p) => !p.archived && p.circleId === scope.id).length
    return `Scoped to ${scope.name} · ${peopleLabel(count)}`
  }
  const count = people.filter((p) => !p.archived).length
  return `Showing everyone · ${peopleLabel(count)}`
}

export function groupByCircle(
  people: PersonDoc[], circles: CircleDoc[], query: string,
): { circle: CircleDoc; people: PersonDoc[] }[] {
  const trimmed = query.trim()
  const lower = trimmed.toLowerCase()
  const matches = (p: PersonDoc): boolean => (
    trimmed === '' || p.name.toLowerCase().includes(lower) || p.city.toLowerCase().includes(lower)
  )
  const active = people.filter((p) => !p.archived && matches(p))
  const sorted = [...circles].sort((a, b) => a.order - b.order)
  const groups = sorted.map((circle) => ({
    circle,
    people: active.filter((p) => p.circleId === circle.$id),
  }))
  if (trimmed === '') return groups
  return groups.filter((g) => g.people.length > 0)
}

export function scopeButtonModel(
  scope: Scope, people: PersonDoc[],
): { label: string; person: PersonDoc | null } {
  if (scope.kind === 'everyone') return { label: 'Everyone', person: null }
  if (scope.kind === 'circle') return { label: scope.name, person: null }
  const resolved = people.find((p) => p.$id === scope.id) ?? null
  return { label: firstName(resolved?.name ?? scope.name), person: resolved }
}
