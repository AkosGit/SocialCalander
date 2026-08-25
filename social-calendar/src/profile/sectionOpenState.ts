// T5-D-c: keep localStorage read/write behind a tiny helper so tests (and SSR / private-mode
// browsing, where localStorage may throw or be unavailable) can't take SectionCard down with them.
// Storage key format is a frozen exact value: `sc:sec-open:<personId>:<sectionId>`.

const PREFIX = 'sc:sec-open:'

function storageKey(personId: string, sectionId: string): string {
  return `${PREFIX}${personId}:${sectionId}`
}

export function readOpenState(personId: string, sectionId: string): boolean | null {
  try {
    const raw = localStorage.getItem(storageKey(personId, sectionId))
    if (raw === null) return null
    return raw === '1'
  } catch {
    return null
  }
}

export function writeOpenState(personId: string, sectionId: string, open: boolean): void {
  try {
    localStorage.setItem(storageKey(personId, sectionId), open ? '1' : '0')
  } catch {
    // SSR / private mode / storage unavailable — no-op.
  }
}
