import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('node-appwrite', () => {
  class Client {
    setEndpoint = vi.fn(() => this)
    setProject = vi.fn(() => this)
    setKey = vi.fn(() => this)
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
  return { Client, Databases, Account, ID: { unique: () => 'unique' } }
})

import { COLLECTIONS } from './schema'

describe('schema', () => {
  it('declares every v1 collection id', () => {
    expect(COLLECTIONS).toMatchObject({
      people: 'people', circles: 'circles', sections: 'sections', sectionTemplates: 'sectionTemplates',
      events: 'events', interactions: 'interactions', tasks: 'tasks', taskLists: 'taskLists',
      gifts: 'gifts', giftHistory: 'giftHistory', captureNotes: 'captureNotes', settings: 'settings',
    })
  })
})

describe('schema DB_ID', () => {
  const ORIGINAL = process.env.APPWRITE_DATABASE_ID

  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.APPWRITE_DATABASE_ID
    else process.env.APPWRITE_DATABASE_ID = ORIGINAL
  })

  it('uses APPWRITE_DATABASE_ID from the environment when set', async () => {
    process.env.APPWRITE_DATABASE_ID = 'custom_db'
    vi.resetModules()
    const { DB_ID } = await import('./schema')
    expect(DB_ID).toBe('custom_db')
  })

  it('falls back to social_calendar when APPWRITE_DATABASE_ID is unset', async () => {
    delete process.env.APPWRITE_DATABASE_ID
    vi.resetModules()
    const { DB_ID } = await import('./schema')
    expect(DB_ID).toBe('social_calendar')
  })
})

describe('createAdminClient', () => {
  beforeEach(() => {
    delete process.env.APPWRITE_API_KEY
  })

  it('throws without a server API key', async () => {
    const { createAdminClient } = await import('./appwrite')
    expect(() => createAdminClient()).toThrow(/APPWRITE_API_KEY/)
  })

  it('returns a keyed client, databases, account, and ID when a key is present', async () => {
    process.env.APPWRITE_API_KEY = 'test-key'
    const { createAdminClient } = await import('./appwrite')
    const result = createAdminClient()
    expect(result.client).toBeDefined()
    expect(result.databases).toBeDefined()
    expect(result.account).toBeDefined()
    expect(result.ID).toBeDefined()
    expect(result.client.setKey).toHaveBeenCalledWith('test-key')
  })
})

describe('createSessionClient', () => {
  it('configures the client with the given session secret', async () => {
    const { createSessionClient } = await import('./appwrite')
    const result = createSessionClient('sess-secret')
    expect(result.client).toBeDefined()
    expect(result.databases).toBeDefined()
    expect(result.account).toBeDefined()
    expect(result.client.setSession).toHaveBeenCalledWith('sess-secret')
  })
})
