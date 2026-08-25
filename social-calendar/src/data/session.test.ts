import { describe, it, expect, beforeEach, vi } from 'vitest'

// Mirrors the mocking pattern in src/data/appwrite.test.ts (a chainable-spy `Client`)
// and app/(auth)/actions.test.ts (a hoisted `cookies()` jar double).

vi.mock('node-appwrite', () => {
  class Client {
    setEndpoint = vi.fn(() => this)
    setProject = vi.fn(() => this)
    setSession = vi.fn(() => this)
  }
  class Databases {
    client: unknown
    constructor(client: unknown) {
      this.client = client
    }
  }
  class Account {
    client: unknown
    constructor(client: unknown) {
      this.client = client
    }
  }
  return { Client, Databases, Account }
})

const jar = vi.hoisted(() => ({ get: vi.fn<() => { value: string } | undefined>() }))

vi.mock('next/headers', () => ({ cookies: async () => jar }))

const { SESSION_COOKIE, getSessionClient } = await import('./session')

beforeEach(() => {
  jar.get.mockReset()
})

describe('SESSION_COOKIE', () => {
  it('is the literal shared with middleware.ts and app/(auth)/actions.ts', () => {
    expect(SESSION_COOKIE).toBe('sc_session')
  })
})

describe('getSessionClient', () => {
  it('returns null when there is no session cookie', async () => {
    jar.get.mockImplementation(() => undefined)

    const result = await getSessionClient()

    expect(result).toBeNull()
  })

  it('returns null when the session cookie value is the empty string', async () => {
    jar.get.mockImplementation(() => ({ value: '' }))

    const result = await getSessionClient()

    expect(result).toBeNull()
  })

  it('reads from the SESSION_COOKIE name', async () => {
    jar.get.mockImplementation(() => ({ value: 'sess-secret' }))

    await getSessionClient()

    expect(jar.get).toHaveBeenCalledWith(SESSION_COOKIE)
  })

  it('returns a databases/account pair built from the session secret, with no client key', async () => {
    jar.get.mockImplementation(() => ({ value: 'sess-secret' }))

    const result = await getSessionClient()

    expect(result).not.toBeNull()
    expect(result).toHaveProperty('databases')
    expect(result).toHaveProperty('account')
    expect(result).not.toHaveProperty('client')
    const account = result!.account as unknown as { client: { setSession: ReturnType<typeof vi.fn> } }
    expect(account.client.setSession).toHaveBeenCalledWith('sess-secret')
  })
})
