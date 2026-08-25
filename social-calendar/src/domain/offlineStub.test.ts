import { describe, it, expect } from 'vitest'
import { isOfflineStub } from './offlineStub'
import { stubSection } from './cacheSanitize'
import type { SectionDoc } from '@/src/data/schema'

function section(overrides: Partial<SectionDoc> = {}): SectionDoc {
  return {
    $id: 's1', personId: 'p1', title: 'Health', description: 'notes',
    sensitive: true, order: 0,
    inputs: [{ type: 'text', label: 'Note', value: 'v' }],
    updatedAt: '2026-08-19T10:00:00.000Z',
    ...overrides,
  }
}

describe('isOfflineStub', () => {
  // Coupled to the real producer on purpose: if stubSection's shape ever changes, this test
  // fails rather than silently drifting from what the cache actually writes.
  it('recognises exactly what stubSection produces', () => {
    expect(isOfflineStub(stubSection(section()))).toBe(true)
  })

  it('rejects a fully populated sensitive section', () => {
    expect(isOfflineStub(section())).toBe(false)
  })

  it('rejects a NON-sensitive section that happens to be empty', () => {
    expect(isOfflineStub(section({ sensitive: false, title: '', inputs: [] }))).toBe(false)
  })

  it('rejects a sensitive section that still has a title', () => {
    expect(isOfflineStub(section({ title: 'Health', inputs: [] }))).toBe(false)
  })

  it('rejects a sensitive section that still has inputs', () => {
    expect(isOfflineStub(section({ title: '' }))).toBe(false)
  })
})
