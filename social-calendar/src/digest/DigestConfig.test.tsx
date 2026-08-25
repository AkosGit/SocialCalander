import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DigestConfig } from './DigestConfig'
import type { SettingsDoc } from '@/src/data/schema'

// M11 T4: the digest's config row (§12.1, D-M11-4, D-M11-7, D-M11-12, D-M11-13). `src/digest/**`
// carries no coverage gate (systemic residual N9), so every oracle here is a behavioural assertion,
// not coverage-chasing — see the brief's mutation-discipline section for the four hand-verified
// proofs this file's oracles are checked against.

const DAYS = ['Friday', 'Saturday', 'Sunday', 'Monday']
const TOGGLE_LABELS = ['🎂 Dates', '⏳ Falling behind', '✦ Life events', '◷ Open threads']

function makeSettings(overrides: Partial<SettingsDoc> = {}): SettingsDoc {
  return {
    $id: 'settings-1',
    appLock: false,
    e2eSync: false,
    hideSensitive: false,
    ai: true,
    userTimezone: 'Europe/Vienna',
    digestDay: 'Sunday',
    digestTime: '18:00',
    digestDates: true,
    digestOverdue: true,
    digestLife: false,
    digestThreads: true,
    ...overrides,
  }
}

describe('DigestConfig — the "Lands" row', () => {
  it('renders the "Lands"/"Sections" micro-labels and all four day chips in order, with only the current day active', () => {
    const settings = makeSettings({ digestDay: 'Sunday' })
    render(<DigestConfig settings={settings} onSetConfig={vi.fn()} onSettingsChange={vi.fn()} />)

    expect(screen.getByText('Lands')).toBeInTheDocument()
    expect(screen.getByText('Sections')).toBeInTheDocument()

    const dayButtons = screen.getAllByRole('button').slice(0, 4)
    expect(dayButtons.map((b) => b.textContent)).toEqual(DAYS)
    expect(dayButtons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false'])
  })

  it('clicking a different day chip calls onSetConfig with exactly { digestDay: <that day> }', async () => {
    const user = userEvent.setup()
    const onSetConfig = vi.fn().mockResolvedValue({ settings: makeSettings({ digestDay: 'Monday' }) })
    const settings = makeSettings({ digestDay: 'Sunday' })
    render(<DigestConfig settings={settings} onSetConfig={onSetConfig} onSettingsChange={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Monday' }))

    expect(onSetConfig).toHaveBeenCalledTimes(1)
    expect(onSetConfig).toHaveBeenCalledWith({ digestDay: 'Monday' })
  })

  it('renders from the server: onSettingsChange receives the SERVER settings, not a locally-constructed guess', async () => {
    const user = userEvent.setup()
    const settings = makeSettings({ digestDay: 'Sunday' })
    // A locally-constructed optimistic guess would be { ...settings, digestDay: 'Monday' }. The
    // server instead commits 'Friday' — if the component rendered that guess instead of the
    // server's response, this assertion would see 'Monday' and fail.
    const serverSettings = makeSettings({ digestDay: 'Friday' })
    const onSetConfig = vi.fn().mockResolvedValue({ settings: serverSettings })
    const onSettingsChange = vi.fn()
    render(<DigestConfig settings={settings} onSetConfig={onSetConfig} onSettingsChange={onSettingsChange} />)

    await user.click(screen.getByRole('button', { name: 'Monday' }))

    await waitFor(() => expect(onSettingsChange).toHaveBeenCalledTimes(1))
    expect(onSettingsChange).toHaveBeenCalledWith(serverSettings)
  })

  it('shows the error and does not call onSettingsChange when onSetConfig resolves an error', async () => {
    const user = userEvent.setup()
    const onSetConfig = vi.fn().mockResolvedValue({ error: 'Could not save your digest settings. Please try again.' })
    const onSettingsChange = vi.fn()
    const settings = makeSettings()
    render(<DigestConfig settings={settings} onSetConfig={onSetConfig} onSettingsChange={onSettingsChange} />)

    await user.click(screen.getByRole('button', { name: 'Monday' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save your digest settings. Please try again.')
    expect(onSettingsChange).not.toHaveBeenCalled()
  })

  it('renders the four toggle chips in order with verbatim labels, active reflecting the matching settings field', () => {
    const settings = makeSettings({ digestDates: true, digestOverdue: false, digestLife: true, digestThreads: false })
    render(<DigestConfig settings={settings} onSetConfig={vi.fn()} onSettingsChange={vi.fn()} />)

    const toggleButtons = screen.getAllByRole('button').slice(4, 8)
    expect(toggleButtons.map((b) => b.textContent)).toEqual(TOGGLE_LABELS)
    expect(toggleButtons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'true', 'false'])
  })

  it('clicking "✦ Life events" writes digestLife, not digestThreads (the field↔label pairing)', async () => {
    const user = userEvent.setup()
    const onSetConfig = vi.fn().mockResolvedValue({ settings: makeSettings() })
    const settings = makeSettings({ digestLife: false, digestThreads: true })
    render(<DigestConfig settings={settings} onSetConfig={onSetConfig} onSettingsChange={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: '✦ Life events' }))

    // A test that would still pass if this click wrote digestThreads is not discriminating —
    // toHaveBeenCalledWith checks the exact key, so writing the wrong field fails this assertion.
    expect(onSetConfig).toHaveBeenCalledWith({ digestLife: true })
  })

  it('clicking an ON toggle ("🎂 Dates") sends the negation, false', async () => {
    const user = userEvent.setup()
    const onSetConfig = vi.fn().mockResolvedValue({ settings: makeSettings() })
    const settings = makeSettings({ digestDates: true })
    render(<DigestConfig settings={settings} onSetConfig={onSetConfig} onSettingsChange={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: '🎂 Dates' }))

    expect(onSetConfig).toHaveBeenCalledWith({ digestDates: false })
  })

  it('clicking an OFF toggle ("⏳ Falling behind") sends the negation, true', async () => {
    const user = userEvent.setup()
    const onSetConfig = vi.fn().mockResolvedValue({ settings: makeSettings() })
    const settings = makeSettings({ digestOverdue: false })
    render(<DigestConfig settings={settings} onSetConfig={onSetConfig} onSettingsChange={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: '⏳ Falling behind' }))

    expect(onSetConfig).toHaveBeenCalledWith({ digestOverdue: true })
  })

  it('shows settings.digestTime in the time input', () => {
    const settings = makeSettings({ digestTime: '07:30' })
    render(<DigestConfig settings={settings} onSetConfig={vi.fn()} onSettingsChange={vi.fn()} />)

    expect(screen.getByDisplayValue('07:30')).toBeInTheDocument()
  })

  it('changing the time input calls onSetConfig with { digestTime: <new value> }', () => {
    const onSetConfig = vi.fn().mockResolvedValue({ settings: makeSettings({ digestTime: '09:15' }) })
    const settings = makeSettings({ digestTime: '07:30' })
    render(<DigestConfig settings={settings} onSetConfig={onSetConfig} onSettingsChange={vi.fn()} />)

    fireEvent.change(screen.getByDisplayValue('07:30'), { target: { value: '09:15' } })

    expect(onSetConfig).toHaveBeenCalledWith({ digestTime: '09:15' })
  })

  it('in-flight guard: a second click on a day chip before the first write resolves does not produce a second onSetConfig call', async () => {
    const user = userEvent.setup()
    let resolveWrite: (value: { settings: SettingsDoc }) => void = () => {}
    const onSetConfig = vi.fn(() => new Promise<{ settings: SettingsDoc }>((resolve) => { resolveWrite = resolve }))
    const settings = makeSettings({ digestDay: 'Sunday' })
    render(<DigestConfig settings={settings} onSetConfig={onSetConfig} onSettingsChange={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Monday' }))
    await user.click(screen.getByRole('button', { name: 'Friday' }))

    expect(onSetConfig).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveWrite({ settings: makeSettings({ digestDay: 'Monday' }) })
    })
  })

  it('in-flight guard also covers the time input: it is disabled while pending, and a change fires no second onSetConfig call', async () => {
    const user = userEvent.setup()
    let resolveWrite: (value: { settings: SettingsDoc }) => void = () => {}
    const onSetConfig = vi.fn(() => new Promise<{ settings: SettingsDoc }>((resolve) => { resolveWrite = resolve }))
    const settings = makeSettings({ digestDay: 'Sunday', digestTime: '07:30' })
    render(<DigestConfig settings={settings} onSetConfig={onSetConfig} onSettingsChange={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Monday' }))
    expect(screen.getByDisplayValue('07:30')).toBeDisabled()

    fireEvent.change(screen.getByDisplayValue('07:30'), { target: { value: '09:15' } })

    expect(onSetConfig).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveWrite({ settings: makeSettings({ digestDay: 'Monday' }) })
    })
  })
})
