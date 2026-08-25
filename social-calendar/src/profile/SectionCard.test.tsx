import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SectionCard } from './SectionCard'
import { tokens } from '@/src/design/tokens'
import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'
import type { SectionDoc } from '@/src/data/schema'
import type { DerivedSection } from '@/src/domain/sections'
import { stubSection } from '@/src/domain/cacheSanitize'

// jsdom's CSSOM normalizes hex colors assigned via inline `style.color`/`style.background`
// to `rgb(r, g, b)`. Mirrors src/ui/primitives.test.tsx's toRgb helper.
function toRgb(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

const PERSON_ID = 'person-1'

function derivedSection(): DerivedSection {
  return {
    title: 'Basic Info',
    description: '',
    sensitive: false,
    inputs: [{ type: 'fields', label: 'Basic Info', value: [{ k: 'Name', v: 'Ada' }] }],
  }
}

function simpleSection(overrides: Partial<SectionDoc> = {}): SectionDoc {
  return {
    $id: 'sec-likes',
    personId: PERSON_ID,
    title: 'Likes',
    description: '',
    sensitive: false,
    order: 1,
    inputs: [{ type: 'tags', label: 'Likes', value: ['Coffee', 'Hiking'] }],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function compositeSection(overrides: Partial<SectionDoc> = {}): SectionDoc {
  return {
    $id: 'sec-details',
    personId: PERSON_ID,
    title: 'Details',
    description: '',
    sensitive: false,
    order: 2,
    inputs: [
      { type: 'text', label: 'Coffee order', value: 'Flat white' },
      { type: 'rating', label: 'Closeness', value: 4, max: 5 },
    ],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

// Non-composite, non-always-open title, at a non-zero index: should default to collapsed.
function plainCollapsibleSection(overrides: Partial<SectionDoc> = {}): SectionDoc {
  return {
    $id: 'sec-triggers',
    personId: PERSON_ID,
    title: 'Triggers',
    description: '',
    sensitive: true,
    order: 3,
    inputs: [{ type: 'text', label: 'Triggers', value: 'Loud parties' }],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const NOT_HIDDEN_SETTINGS = { hideSensitive: false }
const HIDE_SENSITIVE_SETTINGS = { hideSensitive: true }

// This Node runtime ships an experimental global `localStorage` (on by default, see `node
// --help`'s `--localstorage-file`) that is a non-functional stub unless a backing file path is
// configured, and it shadows jsdom's own working Storage implementation. Feature-detected: a
// no-op wherever localStorage already works (a properly configured environment or a real
// browser); installs a minimal in-memory polyfill only when the native one is broken, so this
// file's `beforeEach(() => localStorage.clear())` — required by the T5 brief's test harness
// section — behaves as documented. See sectionOpenState.test.tsx for the same guard.
installWorkingLocalStorageIfBroken()

beforeEach(() => {
  localStorage.clear()
})

describe('SectionCard — default open state', () => {
  it('a section at index 0 renders expanded (input content in the DOM)', () => {
    render(<SectionCard section={plainCollapsibleSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
  })

  it('a non-composite, non-always-open section at index 3 renders collapsed (input content absent)', () => {
    render(<SectionCard section={plainCollapsibleSection()} personId={PERSON_ID} index={3} settings={NOT_HIDDEN_SETTINGS} />)
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()
  })
})

describe('SectionCard — chevron toggle', () => {
  it('clicking the header reveals the body and flips the chevron, clicking again collapses it', async () => {
    const user = userEvent.setup()
    render(<SectionCard section={plainCollapsibleSection()} personId={PERSON_ID} index={3} settings={NOT_HIDDEN_SETTINGS} />)
    const header = screen.getByRole('button', { name: /Triggers/ })
    expect(screen.getByText('▸')).toBeInTheDocument()
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()

    await user.click(header)
    expect(screen.getByText('▾')).toBeInTheDocument()
    expect(screen.getByText('Loud parties')).toBeInTheDocument()

    await user.click(header)
    expect(screen.getByText('▸')).toBeInTheDocument()
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()
  })
})

describe('SectionCard — open/closed persistence', () => {
  it('persists the exact key on toggle and a stored value wins over defaultOpen', async () => {
    const user = userEvent.setup()
    const { unmount } = render(
      <SectionCard section={plainCollapsibleSection()} personId={PERSON_ID} index={3} settings={NOT_HIDDEN_SETTINGS} />,
    )
    const header = screen.getByRole('button', { name: /Triggers/ })
    await user.click(header) // now open
    expect(localStorage.getItem(`sc:sec-open:${PERSON_ID}:sec-triggers`)).not.toBeNull()
    unmount()

    // Remount: stored "open" should win even though index 3 + non-composite + non-always-open
    // title would otherwise default to collapsed.
    render(<SectionCard section={plainCollapsibleSection()} personId={PERSON_ID} index={3} settings={NOT_HIDDEN_SETTINGS} />)
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
  })

  it('storing closed for an index-0 section makes it mount collapsed', async () => {
    const user = userEvent.setup()
    const { unmount } = render(
      <SectionCard section={plainCollapsibleSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />,
    )
    // index 0 defaults open; click once to close and persist.
    const header = screen.getByRole('button', { name: /Triggers/ })
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
    await user.click(header)
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()
    unmount()

    render(<SectionCard section={plainCollapsibleSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()
  })

  it('the derived section uses "Basic Info" as the id segment in the storage key', async () => {
    const user = userEvent.setup()
    render(<SectionCard section={derivedSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    const header = screen.getByRole('button', { name: /Basic Info/ })
    await user.click(header) // toggles from default-open (index 0) to closed
    expect(localStorage.getItem(`sc:sec-open:${PERSON_ID}:Basic Info`)).not.toBeNull()
  })
})

describe('SectionCard — Default badge', () => {
  it('a DerivedSection (no $id) shows a Default badge in coral', () => {
    render(<SectionCard section={derivedSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    const badge = screen.getByText('Default')
    expect(badge.style.color).toBe(toRgb(tokens.accent.coral))
  })

  it('a SectionDoc does not show a Default badge', () => {
    render(<SectionCard section={simpleSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    expect(screen.queryByText('Default')).not.toBeInTheDocument()
  })
})

describe('SectionCard — Sensitive badge', () => {
  it('sensitive: true shows a Sensitive badge in amber', () => {
    render(<SectionCard section={plainCollapsibleSection({ sensitive: true })} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    const badge = screen.getByText('Sensitive')
    expect(badge.style.color).toBe(toRgb(tokens.accent.amber))
  })

  it('sensitive: false shows no Sensitive badge', () => {
    render(<SectionCard section={simpleSection({ sensitive: false })} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    expect(screen.queryByText('Sensitive')).not.toBeInTheDocument()
  })
})

describe('SectionCard — tap-to-reveal', () => {
  it('sensitive + hideSensitive true + open: shows the lock button, hides content; clicking reveals content and removes the button', async () => {
    const user = userEvent.setup()
    render(
      <SectionCard
        section={plainCollapsibleSection({ sensitive: true })}
        personId={PERSON_ID}
        index={0}
        settings={HIDE_SENSITIVE_SETTINGS}
      />,
    )
    const lockButton = screen.getByRole('button', { name: '🔒 Hidden — tap to reveal' })
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()

    await user.click(lockButton)
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '🔒 Hidden — tap to reveal' })).not.toBeInTheDocument()
  })

  it('sensitive + hideSensitive false: content shows immediately, no lock button', () => {
    render(
      <SectionCard
        section={plainCollapsibleSection({ sensitive: true })}
        personId={PERSON_ID}
        index={0}
        settings={NOT_HIDDEN_SETTINGS}
      />,
    )
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '🔒 Hidden — tap to reveal' })).not.toBeInTheDocument()
  })
})

describe('SectionCard — composite micro-label', () => {
  it('a composite section (2+ inputs) renders each input label uppercased as a micro-label', () => {
    render(<SectionCard section={compositeSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    const label = screen.getByText('Coffee order')
    expect(label).toHaveStyle({ textTransform: 'uppercase' })
    expect(screen.getByText('Closeness')).toBeInTheDocument()
  })

  it('a simple (1-input) section renders no micro-label', () => {
    render(<SectionCard section={simpleSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    // "Likes" is both the section title and the input's label — it must appear exactly once
    // (the header title), proving no separate micro-label was rendered for it.
    expect(screen.getAllByText('Likes')).toHaveLength(1)
  })
})

describe('SectionCard — wire to T4', () => {
  it('a tags section renders its tag text through InputRenderer', () => {
    render(<SectionCard section={simpleSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    expect(screen.getByText('Coffee')).toBeInTheDocument()
    expect(screen.getByText('Hiking')).toBeInTheDocument()
  })
})

// M2 T6 / D11: optional controlled-reveal props let ProfileView lift reveal state so it
// survives layout/tab remounts. Backward-compatible: when `revealed` is omitted the card keeps
// its own useState (all tests above prove that path is untouched).
describe('SectionCard — controlled reveal (D11)', () => {
  it('controlled revealed=true shows content and no lock button even when sensitive + hidden', () => {
    render(
      <SectionCard
        section={plainCollapsibleSection({ sensitive: true })}
        personId={PERSON_ID}
        index={0}
        settings={HIDE_SENSITIVE_SETTINGS}
        revealed
        onReveal={() => {}}
      />,
    )
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '🔒 Hidden — tap to reveal' })).not.toBeInTheDocument()
  })

  it('controlled revealed=false delegates the lock click to onReveal and does not self-reveal', async () => {
    const user = userEvent.setup()
    let calls = 0
    render(
      <SectionCard
        section={plainCollapsibleSection({ sensitive: true })}
        personId={PERSON_ID}
        index={0}
        settings={HIDE_SENSITIVE_SETTINGS}
        revealed={false}
        onReveal={() => {
          calls++
        }}
      />,
    )
    const lockButton = screen.getByRole('button', { name: '🔒 Hidden — tap to reveal' })
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()

    await user.click(lockButton)
    expect(calls).toBe(1)
    // The parent owns reveal in controlled mode: without a prop change the content stays hidden.
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()
  })
})

// M2 T8: the optional edit path. Absent editMode/onInputChange/onRemove, the card is unchanged
// (all tests above prove that path is untouched — same D11 backward-compat contract).
describe('SectionCard — edit mode (T8)', () => {
  it('a composite section renders an editable label input AND a value editor per input', () => {
    const onInputChange = vi.fn()
    render(
      <SectionCard
        section={compositeSection()}
        personId={PERSON_ID}
        index={0}
        settings={NOT_HIDDEN_SETTINGS}
        editMode
        onInputChange={onInputChange}
      />,
    )
    // input 0 (text 'Coffee order'): a rename label input + a text value editor
    expect(screen.getByLabelText('Rename Coffee order')).toHaveValue('Coffee order')
    expect(screen.getByLabelText('Coffee order')).toHaveValue('Flat white')
    // input 1 (rating 'Closeness'): a rename label input + rating dot buttons
    expect(screen.getByLabelText('Rename Closeness')).toHaveValue('Closeness')
    expect(screen.getByRole('button', { name: 'Set Closeness to 5' })).toBeInTheDocument()
  })

  it('editing a composite label fires onInputChange(i, {...input, label})', () => {
    const onInputChange = vi.fn()
    render(
      <SectionCard
        section={compositeSection()}
        personId={PERSON_ID}
        index={0}
        settings={NOT_HIDDEN_SETTINGS}
        editMode
        onInputChange={onInputChange}
      />,
    )
    fireEvent.change(screen.getByLabelText('Rename Coffee order'), { target: { value: 'Espresso order' } })
    expect(onInputChange).toHaveBeenCalledWith(0, { type: 'text', label: 'Espresso order', value: 'Flat white' })
  })

  it('editing a composite value fires onInputChange(i, next) for that input', () => {
    const onInputChange = vi.fn()
    render(
      <SectionCard
        section={compositeSection()}
        personId={PERSON_ID}
        index={0}
        settings={NOT_HIDDEN_SETTINGS}
        editMode
        onInputChange={onInputChange}
      />,
    )
    fireEvent.change(screen.getByLabelText('Coffee order'), { target: { value: 'Cortado' } })
    expect(onInputChange).toHaveBeenCalledWith(0, { type: 'text', label: 'Coffee order', value: 'Cortado' })
  })

  it('a simple (1-input) section renders the value editor and NO label input', () => {
    const onInputChange = vi.fn()
    render(
      <SectionCard
        section={simpleSection()}
        personId={PERSON_ID}
        index={0}
        settings={NOT_HIDDEN_SETTINGS}
        editMode
        onInputChange={onInputChange}
      />,
    )
    // 'Likes' is a tags input → per-item editors, no rename label input (title stands in as label).
    expect(screen.queryByLabelText('Rename Likes')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Likes item 1')).toHaveValue('Coffee')
    expect(screen.getByLabelText('Likes item 2')).toHaveValue('Hiking')
  })

  it('privacy invariant: a sensitive+hidden section in edit mode shows ONLY the lock — no editors; reveal shows them', async () => {
    const user = userEvent.setup()
    const onInputChange = vi.fn()
    render(
      <SectionCard
        section={plainCollapsibleSection({ sensitive: true })}
        personId={PERSON_ID}
        index={0}
        settings={HIDE_SENSITIVE_SETTINGS}
        editMode
        onInputChange={onInputChange}
      />,
    )
    // Hidden: the lock, and NO value editor / no rename input.
    expect(screen.getByRole('button', { name: '🔒 Hidden — tap to reveal' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Triggers')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove section' })).not.toBeInTheDocument()

    // Reveal → the editors appear; the lock is gone.
    await user.click(screen.getByRole('button', { name: '🔒 Hidden — tap to reveal' }))
    expect(screen.getByLabelText('Triggers')).toHaveValue('Loud parties')
    expect(screen.queryByRole('button', { name: '🔒 Hidden — tap to reveal' })).not.toBeInTheDocument()
  })

  it('the derived Basic Info section in edit mode shows NO remove control and NO editors', () => {
    const onInputChange = vi.fn()
    const onRemove = vi.fn()
    render(
      <SectionCard
        section={derivedSection()}
        personId={PERSON_ID}
        index={0}
        settings={NOT_HIDDEN_SETTINGS}
        editMode
        onInputChange={onInputChange}
        onRemove={onRemove}
      />,
    )
    // Read body only: the value shows, but there is no editable control and no remove.
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.queryByLabelText('Basic Info key 1')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove section' })).not.toBeInTheDocument()
  })

  it('remove is behind a two-step confirm: one click never removes, the confirm click does', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    render(
      <SectionCard
        section={simpleSection()}
        personId={PERSON_ID}
        index={0}
        settings={NOT_HIDDEN_SETTINGS}
        editMode
        onInputChange={vi.fn()}
        onRemove={onRemove}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Remove section' }))
    expect(onRemove).not.toHaveBeenCalled() // first click only arms the confirm

    await user.click(screen.getByRole('button', { name: 'Remove' })) // the distinct confirm click
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('remove Cancel returns to idle without calling onRemove', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    render(
      <SectionCard
        section={simpleSection()}
        personId={PERSON_ID}
        index={0}
        settings={NOT_HIDDEN_SETTINGS}
        editMode
        onInputChange={vi.fn()}
        onRemove={onRemove}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Remove section' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onRemove).not.toHaveBeenCalled()
    // Back to idle: the confirm prompt is gone and the idle Remove control is present again.
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove section' })).toBeInTheDocument()
  })

  it('without editMode the read body renders (backward compatible — no editors)', () => {
    render(<SectionCard section={simpleSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    expect(screen.queryByLabelText('Likes item 1')).not.toBeInTheDocument()
    expect(screen.getByText('Coffee')).toBeInTheDocument() // read chip
  })
})

// M5 T7: `forceOpen` is a new ADDITIVE optional prop — a ?section deep-link opens its target
// card even when stored/default state is closed, WITHOUT persisting the forced state.
describe('SectionCard — forceOpen (T7 deep-link)', () => {
  it('forceOpen=true opens a card whose stored state is closed', () => {
    // Persist "closed" first (index 0 would otherwise default-open).
    const { unmount } = render(
      <SectionCard section={plainCollapsibleSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />,
    )
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Triggers/ })) // close + persist
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()
    unmount()

    render(
      <SectionCard
        section={plainCollapsibleSection()}
        personId={PERSON_ID}
        index={0}
        settings={NOT_HIDDEN_SETTINGS}
        forceOpen
      />,
    )
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
  })

  it('forceOpen does NOT write to localStorage (a deep link must not change the saved preference)', () => {
    render(
      <SectionCard
        section={plainCollapsibleSection()}
        personId={PERSON_ID}
        index={3}
        settings={NOT_HIDDEN_SETTINGS}
        forceOpen
      />,
    )
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
    expect(localStorage.getItem(`sc:sec-open:${PERSON_ID}:sec-triggers`)).toBeNull()
  })

  it('absent forceOpen behaves exactly as before (index-3 non-composite section defaults collapsed)', () => {
    render(<SectionCard section={plainCollapsibleSection()} personId={PERSON_ID} index={3} settings={NOT_HIDDEN_SETTINGS} />)
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()
  })

  it('adds data-section-id to the card root element', () => {
    const { container } = render(
      <SectionCard section={plainCollapsibleSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />,
    )
    expect(container.querySelector('[data-section-id="sec-triggers"]')).not.toBeNull()
  })
})

// M16.1 T7. The offline cache replaces every sensitive section with `stubSection`'s anonymous
// stub — `title: ''`, `inputs: []`. Without this state the card rendered an EMPTY header beside a
// live "Sensitive" badge and an empty body, which a user cannot tell apart from a rendering bug,
// while OfflineBanner told them in so many words that sensitive sections were unavailable. The
// copy was ahead of the UI; this closes that.
describe('SectionCard — unavailable offline (M16.1 T7)', () => {
  // Built by the REAL producer, not by hand: if stubSection's shape changes, these fail rather
  // than drifting from what the cache actually writes.
  const stub = () => stubSection(plainCollapsibleSection())

  it('labels the header instead of rendering an empty title', () => {
    render(<SectionCard section={stub()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} />)
    expect(screen.getByRole('button', { name: /Unavailable offline/ })).toBeInTheDocument()
  })

  it('shows an explicit unavailable-offline body instead of a blank one', () => {
    render(<SectionCard section={stub()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} forceOpen />)
    expect(screen.getByText(/not saved on this device/i)).toBeInTheDocument()
  })

  // M16.0's rule, applied to new copy: the cache is plaintext on disk. This must not imply
  // otherwise — the reason the content is missing is a ruling, not a cryptographic guarantee.
  it('claims nothing about encryption, security or privacy', () => {
    const { container } = render(
      <SectionCard section={stub()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} forceOpen />,
    )
    expect(container.textContent ?? '').not.toMatch(/encrypt|secure|private|protected/i)
  })

  // Precedence, half 1: the lock invites a tap that would reveal nothing, because there is
  // nothing on the device to reveal. The offline state must win over it.
  it('wins over the sensitive lock rather than offering a reveal that shows nothing', () => {
    render(<SectionCard section={stub()} personId={PERSON_ID} index={0} settings={HIDE_SENSITIVE_SETTINGS} forceOpen />)
    expect(screen.queryByText(/tap to reveal/i)).toBeNull()
    expect(screen.getByText(/not saved on this device/i)).toBeInTheDocument()
  })

  // Precedence, half 2: §5.3's invariant is that `hidden` cannot be overridden by edit mode. The
  // offline state is a sibling of that branch and inherits the same rule.
  it('wins over edit mode — a stub has nothing to edit', () => {
    render(
      <SectionCard section={stub()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS}
        editMode onInputChange={vi.fn()} forceOpen />,
    )
    expect(screen.getByText(/not saved on this device/i)).toBeInTheDocument()
  })

  it('leaves a REAL sensitive section on the existing lock path untouched', () => {
    render(
      <SectionCard section={plainCollapsibleSection()} personId={PERSON_ID} index={0}
        settings={HIDE_SENSITIVE_SETTINGS} forceOpen />,
    )
    expect(screen.getByText(/tap to reveal/i)).toBeInTheDocument()
    expect(screen.queryByText(/not saved on this device/i)).toBeNull()
  })

  it('leaves a non-sensitive section untouched', () => {
    render(<SectionCard section={simpleSection()} personId={PERSON_ID} index={0} settings={NOT_HIDDEN_SETTINGS} forceOpen />)
    expect(screen.getByText('Coffee')).toBeInTheDocument()
    expect(screen.queryByText(/not saved on this device/i)).toBeNull()
  })
})
