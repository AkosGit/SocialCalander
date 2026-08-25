import type { CircleDoc, PersonDoc } from '../data/schema'

// D-a: rename only changes `name`. Members/scope/new-person-default reference circles by `$id`,
// so they pick up the new name for free the next time they render via id-lookup — no cascade to
// the people array needed here (proven by the "does not change any person's circleId" test).
export function renameCircle(circles: CircleDoc[], id: string, name: string): CircleDoc[] {
  return circles.map((c) => (c.$id === id ? { ...c, name } : c))
}

// D-e: pure predicate for the "disabled when one circle remains" rule.
export function canDeleteCircle(circles: CircleDoc[]): boolean {
  return circles.length > 1
}

export function deleteCircle(
  circles: CircleDoc[], people: PersonDoc[], id: string,
): { circles: CircleDoc[]; people: PersonDoc[]; fallbackCircleId: string } {
  if (!canDeleteCircle(circles)) {
    throw new Error('cannot delete the last remaining circle')
  }
  // D-b: "above" is order-ascending previous; sort here, don't assume the caller pre-sorted.
  const sorted = [...circles].sort((a, b) => a.order - b.order)
  const idx = sorted.findIndex((c) => c.$id === id)
  if (idx === -1) {
    throw new Error(`circle not found: ${id}`)
  }
  const fallback = idx > 0 ? sorted[idx - 1] : sorted[idx + 1]
  const fallbackCircleId = fallback.$id
  const nextCircles = circles.filter((c) => c.$id !== id)
  const nextPeople = people.map((p) => (p.circleId === id ? { ...p, circleId: fallbackCircleId } : p))
  return { circles: nextCircles, people: nextPeople, fallbackCircleId }
}

export function validateNewCircleName(
  name: string, existing: CircleDoc[],
): { valid: boolean; reason?: 'empty' | 'duplicate' } {
  const trimmed = name.trim()
  if (trimmed === '') return { valid: false, reason: 'empty' }
  const lower = trimmed.toLowerCase()
  const isDuplicate = existing.some((c) => c.name.trim().toLowerCase() === lower)
  if (isDuplicate) return { valid: false, reason: 'duplicate' }
  return { valid: true }
}

// D-d: blank-named circles get "Circle {position}" using 1-based array position at "Done" time.
export function autoNameBlank(circles: CircleDoc[]): CircleDoc[] {
  return circles.map((c, i) => (c.name.trim() === '' ? { ...c, name: `Circle ${i + 1}` } : c))
}
