import { describe, it, expect, vi, afterEach } from 'vitest'
import { clearShellCaches } from './shellCache'
import { SHELL_CACHE_PREFIX } from '@/src/domain/swPolicy'

function withCacheStorage(keys: string[], del = vi.fn().mockResolvedValue(true)) {
  Object.defineProperty(globalThis, 'caches', {
    value: { keys: vi.fn().mockResolvedValue(keys), delete: del },
    configurable: true, writable: true,
  })
  return del
}

afterEach(() => {
  Reflect.deleteProperty(globalThis as unknown as Record<string, unknown>, 'caches')
})

describe('clearShellCaches', () => {
  it('deletes every cache this app owns', async () => {
    const del = withCacheStorage([`${SHELL_CACHE_PREFIX}aaaa`, `${SHELL_CACHE_PREFIX}bbbb`])
    await clearShellCaches()
    expect(del).toHaveBeenCalledWith(`${SHELL_CACHE_PREFIX}aaaa`)
    expect(del).toHaveBeenCalledWith(`${SHELL_CACHE_PREFIX}bbbb`)
  })

  // Another origin's caches are not visible here, but another TOOL's might be — and deleting a
  // cache this app did not create is not this function's business.
  it('leaves caches it does not own alone', async () => {
    const del = withCacheStorage([`${SHELL_CACHE_PREFIX}aaaa`, 'workbox-precache', 'someone-else'])
    await clearShellCaches()
    expect(del).toHaveBeenCalledTimes(1)
    expect(del).toHaveBeenCalledWith(`${SHELL_CACHE_PREFIX}aaaa`)
  })

  // jsdom has no CacheStorage, and neither does a browser in a non-secure context. Logout must
  // not break there.
  it('is a no-op when CacheStorage is unavailable', async () => {
    await expect(clearShellCaches()).resolves.toBeUndefined()
  })

  it('swallows a CacheStorage failure rather than breaking logout', async () => {
    Object.defineProperty(globalThis, 'caches', {
      value: { keys: vi.fn().mockRejectedValue(new Error('quota')), delete: vi.fn() },
      configurable: true, writable: true,
    })
    await expect(clearShellCaches()).resolves.toBeUndefined()
  })
})
