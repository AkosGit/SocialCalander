import { describe, it, expect } from 'vitest'
import config from './next.config'

async function headersFor(source: string) {
  const all = await config.headers!()
  const entry = all.find((h) => h.source === source)
  expect(entry, `no headers entry for ${source}`).toBeDefined()
  return Object.fromEntries(entry!.headers.map((h) => [h.key, h.value]))
}

describe('next.config headers', () => {
  // The worker must never be served stale: a cached sw.js pins the previous build's caching
  // behaviour on the device indefinitely.
  it('serves the service worker uncacheable and as JavaScript', async () => {
    const h = await headersFor('/sw.js')
    expect(h['Content-Type']).toBe('application/javascript; charset=utf-8')
    expect(h['Cache-Control']).toBe('no-cache, no-store, must-revalidate')
    expect(h['Content-Security-Policy']).toBe("default-src 'self'; script-src 'self'")
  })

  it('sets the baseline protective headers on every route', async () => {
    const h = await headersFor('/(.*)')
    expect(h['X-Content-Type-Options']).toBe('nosniff')
    expect(h['X-Frame-Options']).toBe('DENY')
    expect(h['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
  })
})
