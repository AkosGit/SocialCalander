import type { GiftDoc, GiftHistoryDoc, GiftHistoryCreate } from '../data/schema'

// M7 T1: the gift ideas + Given history pure core (§5.6 Threads & gifts tab, right-hand half).
// Every export here is a pure, synchronous, side-effect-free function — documents in, documents
// out, no mutation of inputs — so the repo/actions layers (T2/T3) and the card UI (T4/T5) can all
// be built and tested against this module without a mock Appwrite. This is the milestone's
// primary unit-test surface: src/domain/** is coverage-gated at 100%.
//
// D-M7-1: personId is ALWAYS a real person (a gift idea's only creation site is a person's own
// profile card), so unlike tasks.ts there is no unassigned-personId branch here.

export interface GivenYear { year: string; items: GiftHistoryDoc[] }

const EM_DASH = '—'
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

// That person's ideas only (§5.6), sorted by order ascending, tie-broken by $id.localeCompare —
// the same stable tie-break ThreadsCard uses, so two ideas created in the same millisecond never
// flip order between renders. Returns a new array; never mutates the input.
export function personGifts(gifts: GiftDoc[], personId: string): GiftDoc[] {
  return gifts
    .filter((g) => g.personId === personId)
    .sort((a, b) => a.order - b.order || a.$id.localeCompare(b.$id))
}

// max(order) + 1 across `gifts`, or 0 when empty. Unlike nextOrder(tasks, listId) there is no
// listId argument here — a gift's position is scoped by person, and the caller already passes
// that person's own projection (from personGifts), so no extra scoping is needed here.
export function nextGiftOrder(gifts: GiftDoc[]): number {
  if (gifts.length === 0) return 0
  return Math.max(...gifts.map((g) => g.order)) + 1
}

// Flips that gift's `sorted` flag; every other gift is the same object. No-op on an unknown id
// (the M6 moveTask convention: if (!found) return gifts).
export function toggleSorted(gifts: GiftDoc[], id: string): GiftDoc[] {
  const found = gifts.some((g) => g.$id === id)
  if (!found) return gifts
  return gifts.map((g) => (g.$id === id ? { ...g, sorted: !g.sorted } : g))
}

// Sets that gift's `occasion` to occasion.trim() — a whitespace-only or empty string clears the
// chip (stores ''). No-op on an unknown id.
export function setOccasion(gifts: GiftDoc[], id: string, occasion: string): GiftDoc[] {
  const found = gifts.some((g) => g.$id === id)
  if (!found) return gifts
  const trimmed = occasion.trim()
  return gifts.map((g) => (g.$id === id ? { ...g, occasion: trimmed } : g))
}

// The array without that gift. Unknown id -> a filter that removes nothing, which is fine
// (nothing is lost).
export function removeGift(gifts: GiftDoc[], id: string): GiftDoc[] {
  return gifts.filter((g) => g.$id !== id)
}

// The D-M7-4 promotion shape written by "Mark as given". Pure — it does not persist and does not
// read the clock (the caller injects `today` as 'YYYY-MM-DD', produced by isoLocalDate). The
// occasion is intentionally not carried over — §5.6's Given list is a title and a year, nothing
// more — and neither is sorted/order, which have no meaning once the idea is gone.
export function givenEntry(gift: GiftDoc, today: string): GiftHistoryCreate {
  return { personId: gift.personId, title: gift.title, givenAt: today }
}

// The Given list projection (D-M7-5): that person's rows only, grouped by the YEAR of givenAt
// (the first 4 characters when givenAt matches YYYY-MM-DD, otherwise the literal '—' — one
// malformed or empty row must never crash or hide a profile), years descending with '—' always
// last, and within a year newest-first (givenAt descending, tie-broken by $id.localeCompare for
// stability; inside '—' there is no usable date, so $id.localeCompare alone). An empty result is
// [], not a group with no items. Never mutates `history`; `items` arrays are new arrays.
export function givenHistory(history: GiftHistoryDoc[], personId: string): GivenYear[] {
  const rows = history.filter((h) => h.personId === personId)
  const yearOf = (h: GiftHistoryDoc): string => (ISO_DATE.test(h.givenAt) ? h.givenAt.slice(0, 4) : EM_DASH)

  const years = new Map<string, GiftHistoryDoc[]>()
  for (const row of rows) {
    const year = yearOf(row)
    const bucket = years.get(year)
    if (bucket) bucket.push(row)
    else years.set(year, [row])
  }

  // rank is computed once per year (via .map, always invoked) rather than inside the sort
  // comparator (which a sort of 0-1 elements may skip calling entirely) — that keeps the
  // '—'-is-last decision independent of how many years happen to be present in a given call.
  const sortedYears = [...years.keys()]
    .map((year) => ({ year, rank: year === EM_DASH ? 1 : 0 }))
    .sort((a, b) => a.rank - b.rank || b.year.localeCompare(a.year))
    .map((y) => y.year)

  return sortedYears.map((year) => {
    const items = [...years.get(year)!]
    // Likewise: which comparator to use is decided once per group here, not inside a sort
    // callback that a single-row group would never invoke.
    if (year === EM_DASH) items.sort((a, b) => a.$id.localeCompare(b.$id))
    else items.sort((a, b) => b.givenAt.localeCompare(a.givenAt) || a.$id.localeCompare(b.$id))
    return { year, items }
  })
}
