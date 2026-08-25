import { describe, it, expect, beforeEach, vi } from 'vitest'
import { COLLECTIONS } from '@/src/data/schema'

// The plan exempted this module from unit tests ("server actions can't run in
// jsdom"). A human overrode that at the M0 final review: the two things worth
// testing here are literal data structures — the per-user `owner` permission
// array (§20.2 isolation) and the session-cookie flags — and nothing in CI would
// notice if either were weakened.

type CreateDocument = (
  databaseId: string, collectionId: string, documentId: string, data: object, permissions?: string[],
) => Promise<object>

const appwrite = vi.hoisted(() => ({
  createDocument: vi.fn<CreateDocument>(async () => ({})),
  create: vi.fn(async () => ({ $id: 'user-1' })),
  createEmailPasswordSession: vi.fn(async () => ({ secret: 'sess-secret', expire: '2026-08-01T10:00:00.000Z' })),
}))

const jar = vi.hoisted(() => ({ set: vi.fn(), get: vi.fn(), delete: vi.fn() }))

vi.mock('@/src/data/appwrite', () => ({
  createAdminClient: () => ({
    account: { create: appwrite.create, createEmailPasswordSession: appwrite.createEmailPasswordSession },
    databases: { createDocument: appwrite.createDocument },
  }),
  createSessionClient: () => ({ account: { deleteSession: vi.fn() } }),
}))

vi.mock('next/headers', () => ({ cookies: async () => jar }))

class RedirectError extends Error {
  constructor(public url: string) { super(`NEXT_REDIRECT;${url}`) }
}
vi.mock('next/navigation', () => ({
  redirect: (url: string) => { throw new RedirectError(url) },
}))

const { signUp, logIn } = await import('./actions')

function form(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

const CREDENTIALS = { email: 'new@example.com', password: 'password123', tz: 'Europe/Vienna' }

/** Runs an action that is expected to redirect, and returns where to. */
async function redirectOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
  } catch (e) {
    if (e instanceof RedirectError) return e.url
    throw e
  }
  throw new Error('expected the action to redirect, but it returned')
}

describe('signUp', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appwrite.create.mockImplementation(async () => ({ $id: 'user-1' }))
    appwrite.createEmailPasswordSession.mockImplementation(async () => ({ secret: 'sess-secret', expire: '2026-08-01T10:00:00.000Z' }))
    appwrite.createDocument.mockImplementation(async () => ({}))
  })

  it('gives every seeded document exactly the owner read/update/delete permissions', async () => {
    await redirectOf(() => signUp(undefined, form(CREDENTIALS)))

    expect(appwrite.createDocument).toHaveBeenCalledTimes(11) // 1 settings + 4 circles + 6 templates
    for (const call of appwrite.createDocument.mock.calls) {
      expect(call[4]).toEqual(['read("user:user-1")', 'update("user:user-1")', 'delete("user:user-1")'])
    }
  })

  it('writes the settings doc first, then circles, then templates', async () => {
    await redirectOf(() => signUp(undefined, form(CREDENTIALS)))

    const collections = appwrite.createDocument.mock.calls.map((c) => c[1])
    expect(collections).toEqual([
      COLLECTIONS.settings,
      ...Array(4).fill(COLLECTIONS.circles),
      ...Array(6).fill(COLLECTIONS.sectionTemplates),
    ])
    expect(appwrite.createDocument.mock.calls[0][3]).toMatchObject({ userTimezone: 'Europe/Vienna', hideSensitive: true, ai: false })
  })

  it('sets the session cookie with exactly the hardened options', async () => {
    await redirectOf(() => signUp(undefined, form(CREDENTIALS)))

    expect(jar.set).toHaveBeenCalledTimes(1)
    expect(jar.set).toHaveBeenCalledWith('sc_session', 'sess-secret', {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
      expires: new Date('2026-08-01T10:00:00.000Z'),
    })
  })

  it('redirects into the app on success', async () => {
    expect(await redirectOf(() => signUp(undefined, form(CREDENTIALS)))).toBe('/calendar')
  })

  it('still signs the user in when seeding fails, and flags it', async () => {
    appwrite.createDocument.mockRejectedValue(new Error('Unknown attribute: "digestDay"'))

    expect(await redirectOf(() => signUp(undefined, form(CREDENTIALS)))).toBe('/calendar?seed=failed')
    expect(jar.set).toHaveBeenCalledTimes(1)
  })

  it('returns the failure as form state instead of throwing when the account cannot be created', async () => {
    appwrite.create.mockRejectedValue(new Error('A user with the same id, email, or phone already exists'))

    await expect(signUp(undefined, form(CREDENTIALS)))
      .resolves.toEqual({ error: 'A user with the same id, email, or phone already exists' })
    expect(jar.set).not.toHaveBeenCalled()
  })

  it('trims whitespace from email during signup', async () => {
    await redirectOf(() => signUp(undefined, form({ ...CREDENTIALS, email: '  new@example.com  ' })))
    expect(appwrite.create).toHaveBeenCalledWith(expect.any(String), 'new@example.com', 'password123')
  })

  it('validates email format before sending to appwrite', async () => {
    await expect(signUp(undefined, form({ email: 'invalid-email', password: 'password123' })))
      .resolves.toEqual({ error: 'Please enter a valid email address.' })
    expect(appwrite.create).not.toHaveBeenCalled()
  })

  it('validates minimum password length for signup', async () => {
    await expect(signUp(undefined, form({ email: 'user@example.com', password: '123' })))
      .resolves.toEqual({ error: 'Password must be at least 8 characters long.' })
    expect(appwrite.create).not.toHaveBeenCalled()
  })

  it('sanitizes internal server configuration error messages', async () => {
    appwrite.create.mockRejectedValue(new Error('APPWRITE_API_KEY is required for the admin client'))

    await expect(signUp(undefined, form(CREDENTIALS)))
      .resolves.toEqual({ error: 'Could not create your account. Please try again.' })
  })
})

describe('logIn', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appwrite.createEmailPasswordSession.mockImplementation(async () => ({ secret: 'sess-secret', expire: '2026-08-01T10:00:00.000Z' }))
  })

  it('sets the same hardened cookie and redirects', async () => {
    expect(await redirectOf(() => logIn(undefined, form(CREDENTIALS)))).toBe('/calendar')
    expect(jar.set).toHaveBeenCalledWith('sc_session', 'sess-secret', {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
      expires: new Date('2026-08-01T10:00:00.000Z'),
    })
  })

  it('returns wrong credentials as form state and sets no cookie', async () => {
    appwrite.createEmailPasswordSession.mockRejectedValue(new Error('Invalid credentials. Please check the email and password.'))

    await expect(logIn(undefined, form(CREDENTIALS)))
      .resolves.toEqual({ error: 'Invalid credentials. Please check the email and password.' })
    expect(jar.set).not.toHaveBeenCalled()
  })

  it('trims whitespace from email during login', async () => {
    await redirectOf(() => logIn(undefined, form({ email: '  new@example.com  ', password: 'password123' })))
    expect(appwrite.createEmailPasswordSession).toHaveBeenCalledWith('new@example.com', 'password123')
  })

  it('validates email format before authenticating', async () => {
    await expect(logIn(undefined, form({ email: 'bad-email', password: 'password123' })))
      .resolves.toEqual({ error: 'Please enter a valid email address.' })
    expect(appwrite.createEmailPasswordSession).not.toHaveBeenCalled()
  })
})
