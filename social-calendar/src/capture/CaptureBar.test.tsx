import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CaptureBar } from './CaptureBar'

// M9 T5: the quick-capture input + voice-recorder placeholder (§10.1/§10.2, D-M9-5). CaptureBar
// is the *only* thing this component will ever be tested against — src/capture/** carries no
// coverage gate — so every oracle here is behavioural, not coverage-chasing (see the brief's
// mutation-discipline section for the four hand-verified proofs).

describe('CaptureBar — text capture', () => {
  it('T-a: renders the exact placeholder; Capture is disabled when the input is empty or whitespace', async () => {
    const user = userEvent.setup()
    render(<CaptureBar onCaptureText={vi.fn()} onCaptureVoice={vi.fn()} />)

    expect(screen.getByPlaceholderText('e.g. “Eva got a new job, hates cilantro”')).toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'Capture' })
    expect(button).toBeDisabled()

    await user.type(screen.getByLabelText('Quick capture'), '   ')
    expect(button).toBeDisabled()
  })

  it('T-b: typing enables Capture; clicking calls onCaptureText once with the trimmed text and clears the input on void', async () => {
    const user = userEvent.setup()
    const onCaptureText = vi.fn().mockResolvedValue(undefined)
    render(<CaptureBar onCaptureText={onCaptureText} onCaptureVoice={vi.fn()} />)

    const input = screen.getByLabelText('Quick capture') as HTMLInputElement
    await user.type(input, '  Eva got a new job  ')
    const button = screen.getByRole('button', { name: 'Capture' })
    expect(button).not.toBeDisabled()

    await user.click(button)

    expect(onCaptureText).toHaveBeenCalledTimes(1)
    expect(onCaptureText).toHaveBeenCalledWith('Eva got a new job')
    expect(input.value).toBe('')
  })

  it('T-c: Enter submits the trimmed text; Enter while empty/whitespace does not call onCaptureText', async () => {
    const user = userEvent.setup()
    const onCaptureText = vi.fn().mockResolvedValue(undefined)
    render(<CaptureBar onCaptureText={onCaptureText} onCaptureVoice={vi.fn()} />)

    const input = screen.getByLabelText('Quick capture') as HTMLInputElement
    await user.type(input, '   {Enter}')
    expect(onCaptureText).not.toHaveBeenCalled()

    await user.type(input, 'Eva got a new job{Enter}')
    expect(onCaptureText).toHaveBeenCalledTimes(1)
    expect(onCaptureText).toHaveBeenCalledWith('Eva got a new job')
  })

  it('T-d: on { error } the input keeps its text and shows an alert; a subsequent success clears both', async () => {
    const user = userEvent.setup()
    const onCaptureText = vi.fn()
      .mockResolvedValueOnce({ error: 'Could not save the note' })
      .mockResolvedValueOnce(undefined)
    render(<CaptureBar onCaptureText={onCaptureText} onCaptureVoice={vi.fn()} />)

    const input = screen.getByLabelText('Quick capture') as HTMLInputElement
    await user.type(input, 'Eva got a new job')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the note')
    expect(input.value).toBe('Eva got a new job')

    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(onCaptureText).toHaveBeenCalledTimes(2)
    expect(onCaptureText).toHaveBeenNthCalledWith(2, 'Eva got a new job')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(input.value).toBe('')
  })

  it('T-e: while a text capture is in flight, Capture is disabled and a second click does not double-submit', async () => {
    const user = userEvent.setup()
    let resolveCapture: () => void = () => {}
    const onCaptureText = vi.fn(() => new Promise<void>((resolve) => { resolveCapture = resolve }))
    render(<CaptureBar onCaptureText={onCaptureText} onCaptureVoice={vi.fn()} />)

    const input = screen.getByLabelText('Quick capture')
    await user.type(input, 'Eva got a new job')
    const button = screen.getByRole('button', { name: 'Capture' })

    await user.click(button)
    expect(button).toBeDisabled()

    await user.click(button)
    expect(onCaptureText).toHaveBeenCalledTimes(1)

    // Residual M9-T5-N1: flush inside `act`, exactly as T-e2 below does. Resolving bare happens to
    // fire no act warning today, so this is hygiene — but two adjacent tests disagreeing on act
    // discipline teaches the wrong pattern in the file that is the ENTIRE safety net for CaptureBar.
    await act(async () => {
      resolveCapture()
    })
  })

  it('T-e2: pressing Enter while a text capture is in flight does not double-submit (mirrors T-e via keyboard)', async () => {
    const user = userEvent.setup()
    let resolveCapture: () => void = () => {}
    const onCaptureText = vi.fn(() => new Promise<void>((resolve) => { resolveCapture = resolve }))
    render(<CaptureBar onCaptureText={onCaptureText} onCaptureVoice={vi.fn()} />)

    const input = screen.getByLabelText('Quick capture')
    await user.type(input, 'Eva got a new job')

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCaptureText).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCaptureText).toHaveBeenCalledTimes(1)

    // Flush the pending state update inside act so teardown doesn't warn.
    await act(async () => {
      resolveCapture()
    })
  })
})

describe('CaptureBar — voice recorder', () => {
  it('T-f: pressing the mic starts recording: Stop recording / ⏹ / exact 0:00 indicator', async () => {
    const user = userEvent.setup()
    const t = 0
    const now = () => t
    render(<CaptureBar onCaptureText={vi.fn()} onCaptureVoice={vi.fn()} now={now} />)

    const mic = screen.getByRole('button', { name: 'Voice note' })
    expect(mic).toHaveTextContent('🎙')

    await user.click(mic)

    const stop = screen.getByRole('button', { name: 'Stop recording' })
    expect(stop).toHaveTextContent('⏹')
    expect(
      screen.getByText('Recording 0:00 — tap ⏹ to stop; the note lands in the inbox below.'),
    ).toBeInTheDocument()
  })

  it('T-g: the indicator reads formatDuration(elapsedSec) as now advances — 7s then the 65s minute-rollover case', () => {
    vi.useFakeTimers()
    try {
      let t = 0
      const now = () => t
      render(<CaptureBar onCaptureText={vi.fn()} onCaptureVoice={vi.fn()} now={now} />)

      fireEvent.click(screen.getByRole('button', { name: 'Voice note' }))

      t = 7000
      act(() => { vi.advanceTimersByTime(1000) })
      expect(
        screen.getByText('Recording 0:07 — tap ⏹ to stop; the note lands in the inbox below.'),
      ).toBeInTheDocument()

      // The 1:05 case kills a re-implemented '0:'+pad label and proves the domain
      // formatDuration (not a local reimplementation) is what renders the minute rollover.
      t = 65_000
      act(() => { vi.advanceTimersByTime(1000) })
      expect(
        screen.getByText('Recording 1:05 — tap ⏹ to stop; the note lands in the inbox below.'),
      ).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('T-h: wall-clock, not tick-count — now at +7000ms with exactly one interval tick reads 0:07, not 0:01', () => {
    vi.useFakeTimers()
    try {
      let t = 0
      const now = () => t
      render(<CaptureBar onCaptureText={vi.fn()} onCaptureVoice={vi.fn()} now={now} />)

      fireEvent.click(screen.getByRole('button', { name: 'Voice note' }))

      t = 7000
      act(() => { vi.advanceTimersByTime(1000) }) // exactly one tick

      expect(
        screen.getByText('Recording 0:07 — tap ⏹ to stop; the note lands in the inbox below.'),
      ).toBeInTheDocument()
      expect(screen.queryByText(/Recording 0:01/)).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('T-i: pressing ⏹ at now=+7000ms calls onCaptureVoice once with 7 and returns to the idle mic', async () => {
    let t = 0
    const now = () => t
    const onCaptureVoice = vi.fn().mockResolvedValue(undefined)
    render(<CaptureBar onCaptureText={vi.fn()} onCaptureVoice={onCaptureVoice} now={now} />)

    fireEvent.click(screen.getByRole('button', { name: 'Voice note' }))
    t = 7000

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }))
    })

    expect(onCaptureVoice).toHaveBeenCalledTimes(1)
    expect(onCaptureVoice).toHaveBeenCalledWith(7)
    expect(screen.queryByText(/Recording/)).not.toBeInTheDocument()
    const mic = screen.getByRole('button', { name: 'Voice note' })
    expect(mic).toHaveTextContent('🎙')
  })

  it('T-j: the interval is cleaned up on unmount (vi.getTimerCount(), installed vitest 4.1.10)', () => {
    vi.useFakeTimers()
    try {
      const t = 0
      const now = () => t
      const { unmount } = render(<CaptureBar onCaptureText={vi.fn()} onCaptureVoice={vi.fn()} now={now} />)

      fireEvent.click(screen.getByRole('button', { name: 'Voice note' }))
      expect(vi.getTimerCount()).toBe(1)

      unmount()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('T-k: when onCaptureVoice resolves { error }, an alert shows it', async () => {
    let t = 0
    const now = () => t
    const onCaptureVoice = vi.fn().mockResolvedValue({ error: 'Could not save the voice note' })
    render(<CaptureBar onCaptureText={vi.fn()} onCaptureVoice={onCaptureVoice} now={now} />)

    fireEvent.click(screen.getByRole('button', { name: 'Voice note' }))
    t = 7000

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }))
    })

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the voice note')
  })

  it('T-l: starting a recording clears a prior text-capture error', async () => {
    const user = userEvent.setup()
    const onCaptureText = vi.fn().mockResolvedValue({ error: 'Could not save the note' })
    render(<CaptureBar onCaptureText={onCaptureText} onCaptureVoice={vi.fn()} />)

    const input = screen.getByLabelText('Quick capture')
    await user.type(input, 'Eva got a new job')
    await user.click(screen.getByRole('button', { name: 'Capture' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the note')

    await user.click(screen.getByRole('button', { name: 'Voice note' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
