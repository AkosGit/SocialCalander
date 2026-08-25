import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getDigestData, setDigestConfig, snoozePerson, saveLog, updateTask } from '@/app/(app)/actions'
import type { PersonDoc, SectionDoc, TaskDoc, CaptureNoteDoc, SettingsDoc, InteractionDoc } from '@/src/data/schema'

// M11 T7: DigestPage's own wire test, scaffolded like map/page.test.tsx — a `vi.mock('@/app/(app)/
// actions')` and a deferred-promise loading probe. `DigestView` is NOT mocked here (unlike
// MapCanvas in map/page.test.tsx, which is mocked only because jsdom has no WebGL — there is no
// such constraint on DigestView), so this file also exercises the load-once branches AND proves
// the page's two bound closures (markContacted/toggleThread) carry the D-M11-6 verbatim literals.
// The Rule #7 cross-surface proof (config -> gating, sensitivity, both digest actions end to end)
// lives in its own file, src/digest/digest.composition.test.tsx, per the brief.

vi.mock('@/app/(app)/actions', () => ({
  getDigestData: vi.fn(),
  setDigestConfig: vi.fn(),
  snoozePerson: vi.fn(),
  saveLog: vi.fn(),
  updateTask: vi.fn(),
}))

import DigestPage from './page'

const mockedGetDigestData = vi.mocked(getDigestData)
const mockedSetDigestConfig = vi.mocked(setDigestConfig)
const mockedSnoozePerson = vi.mocked(snoozePerson)
const mockedSaveLog = vi.mocked(saveLog)
const mockedUpdateTask = vi.mocked(updateTask)

function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    // Deliberately far in the past with a 1-day cadence, so this row reads as overdue
    // regardless of the real wall-clock `now` the page computes (D-M11-13 — the page uses a
    // real `new Date()`, not an injected one).
    cadence: { every: 1, unit: 'days' }, lastContactAt: '2000-01-01T00:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false,
    snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function task(overrides: Partial<TaskDoc> & { $id: string }): TaskDoc {
  return {
    personId: '', listId: '', title: 'Thread', desc: '', date: '',
    looseEnd: true, done: false, order: 0, updatedAt: '', ...overrides,
  }
}

type Loaded = {
  people: PersonDoc[]; sections: SectionDoc[]; tasks: TaskDoc[]; notes: CaptureNoteDoc[]
  settings: SettingsDoc | null
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('digest page wire (T7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows Loading… before getDigestData resolves, then renders the real DigestView', async () => {
    const { promise, resolve } = deferred<Loaded>()
    mockedGetDigestData.mockReturnValue(promise)

    render(<DigestPage />)
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    resolve({ people: [], sections: [], tasks: [], notes: [], settings: null })
    expect(await screen.findByRole('heading', { name: 'Weekly digest' })).toBeInTheDocument()
    expect(mockedGetDigestData).toHaveBeenCalledTimes(1)
  })

  it('renders a role=alert fatal branch and no DigestView when getDigestData returns {error}', async () => {
    mockedGetDigestData.mockResolvedValue({ error: 'Could not load your digest. Please try again.' })

    render(<DigestPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your digest. Please try again.')
    expect(screen.queryByRole('heading', { name: 'Weekly digest' })).not.toBeInTheDocument()
  })

  it('Mark contacted reaches saveLog with the exact D-M11-6 literals: (personId, "Message", "Quick check-in — logged from the digest.")', async () => {
    const user = userEvent.setup()
    const tomas = person({ $id: 'tomas', name: 'Tomas' })
    mockedGetDigestData.mockResolvedValue({ people: [tomas], sections: [], tasks: [], notes: [], settings: null })
    const entry: InteractionDoc = {
      $id: 'i-1', personId: 'tomas', type: 'Message', note: 'Quick check-in — logged from the digest.',
      at: '2026-01-01T00:00:00.000Z', updatedAt: '',
    }
    mockedSaveLog.mockResolvedValue({ entry })

    render(<DigestPage />)
    await user.click(await screen.findByRole('button', { name: '✓ Mark contacted' }))

    // A test that would pass with the wrong note string (e.g. a dropped word) is not
    // discriminating — this checks the full, exact argument list.
    expect(mockedSaveLog).toHaveBeenCalledWith('tomas', 'Message', 'Quick check-in — logged from the digest.')
  })

  it('Snooze 1w reaches snoozePerson(personId)', async () => {
    const user = userEvent.setup()
    const tomas = person({ $id: 'tomas', name: 'Tomas' })
    mockedGetDigestData.mockResolvedValue({ people: [tomas], sections: [], tasks: [], notes: [], settings: null })
    mockedSnoozePerson.mockResolvedValue({ person: { ...tomas, snoozedUntil: '2026-02-01' } })

    render(<DigestPage />)
    await user.click(await screen.findByRole('button', { name: 'Snooze 1w' }))

    expect(mockedSnoozePerson).toHaveBeenCalledWith('tomas')
  })

  it('toggling a thread reaches updateTask(id, { done })', async () => {
    const user = userEvent.setup()
    const thread = task({ $id: 'thread-1', title: 'Send Lena the book link', done: false })
    mockedGetDigestData.mockResolvedValue({ people: [], sections: [], tasks: [thread], notes: [], settings: null })
    mockedUpdateTask.mockResolvedValue({ ok: true })

    render(<DigestPage />)
    await user.click(await screen.findByRole('button', { name: 'Send Lena the book link' }))

    expect(mockedUpdateTask).toHaveBeenCalledWith('thread-1', { done: true })
  })

  it('the config row reaches setDigestConfig verbatim (day chip -> { digestDay })', async () => {
    const user = userEvent.setup()
    mockedGetDigestData.mockResolvedValue({ people: [], sections: [], tasks: [], notes: [], settings: null })
    mockedSetDigestConfig.mockResolvedValue({
      settings: {
        $id: '', appLock: false, e2eSync: false, hideSensitive: false, ai: false, userTimezone: '',
        digestDay: 'Monday', digestTime: '18:00', digestDates: true, digestOverdue: true,
        digestLife: true, digestThreads: true,
      },
    })

    render(<DigestPage />)
    await screen.findByRole('heading', { name: 'Weekly digest' })
    await user.click(screen.getByRole('button', { name: 'Monday' }))

    expect(mockedSetDigestConfig).toHaveBeenCalledWith({ digestDay: 'Monday' })
  })
})
