import type { InteractionDoc, PersonDoc } from '../data/schema'
import { scopeIds, type Scope } from './scope'

// M4 T2: narrows the interaction feed to the current scope (§11, global Timeline). Reuses
// scopeIds rather than re-implementing the everyone/circle/person switch — that logic (incl.
// archived-person exclusion) already lives in scope.ts and is tested in scope.test.ts.
export function scopeFilter(interactions: InteractionDoc[], scope: Scope, people: PersonDoc[]): InteractionDoc[] {
  const ids = new Set(scopeIds(scope, people))
  return interactions.filter((i) => ids.has(i.personId))
}

// M4 T2: the two Timeline headline numbers (§11). Operates on an already-scope-filtered list
// (T6 calls stats(scopeFilter(all, scope, people))), so it does not take scope itself.
export function stats(interactions: InteractionDoc[]): { count: number; people: number } {
  return { count: interactions.length, people: new Set(interactions.map((i) => i.personId)).size }
}
