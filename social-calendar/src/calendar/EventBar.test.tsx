import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EventBar } from './EventBar'

// M5 T5: the fully-controlled add/edit bar (§7.2). No draft state of its own — CalendarView
// owns title/date so a day-cell click in the grid can set the date. These tests drive it purely
// through props + callbacks, mirroring TimelineView.test.tsx's style.

function noop() {}

describe('EventBar', () => {
  it('new mode with a person in scope: shows "New event · {FirstName}"', () => {
    render(
      <EventBar personName="Lena" mode="new" title="" date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={noop} />,
    )
    expect(screen.getByText('New event · Lena')).toBeInTheDocument()
  })

  it('new mode with no person in scope: shows plain "New event"', () => {
    render(
      <EventBar personName={null} mode="new" title="" date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={noop} />,
    )
    expect(screen.getByText('New event')).toBeInTheDocument()
    expect(screen.queryByText(/New event ·/)).not.toBeInTheDocument()
  })

  it('edit mode: shows "Edit event" regardless of personName', () => {
    render(
      <EventBar personName="Lena" mode="edit" title="Dinner" date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={noop} onDelete={noop} onCancel={noop} />,
    )
    expect(screen.getByText('Edit event')).toBeInTheDocument()
  })

  it('title input has both placeholder and aria-label "What\'s happening?"', () => {
    render(
      <EventBar personName="Lena" mode="new" title="" date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={noop} />,
    )
    const input = screen.getByPlaceholderText('What\'s happening?')
    expect(input).toBe(screen.getByLabelText('What\'s happening?'))
  })

  it('date input has aria-label "Event date" and reflects the controlled value', () => {
    render(
      <EventBar personName="Lena" mode="new" title="" date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={noop} />,
    )
    const dateInput = screen.getByLabelText('Event date') as HTMLInputElement
    expect(dateInput.value).toBe('2026-07-12')
  })

  it('new mode: submit button reads "Add event" and is disabled when title is empty', () => {
    render(
      <EventBar personName="Lena" mode="new" title="" date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={noop} />,
    )
    expect(screen.getByRole('button', { name: 'Add event' })).toBeDisabled()
  })

  it('new mode: submit button is disabled when title is only whitespace', () => {
    render(
      <EventBar personName="Lena" mode="new" title="   " date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={noop} />,
    )
    expect(screen.getByRole('button', { name: 'Add event' })).toBeDisabled()
  })

  it('new mode: submit button is enabled once a non-empty title is set', () => {
    render(
      <EventBar personName="Lena" mode="new" title="Dinner" date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={noop} />,
    )
    expect(screen.getByRole('button', { name: 'Add event' })).toBeEnabled()
  })

  it('new mode: submit button is disabled when personName is null, even with a title', () => {
    render(
      <EventBar personName={null} mode="new" title="Dinner" date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={noop} />,
    )
    expect(screen.getByRole('button', { name: 'Add event' })).toBeDisabled()
  })

  it('typing in the title input fires onTitleChange', async () => {
    const user = userEvent.setup()
    const onTitleChange = vi.fn()
    render(
      <EventBar personName="Lena" mode="new" title="" date="2026-07-12"
        onTitleChange={onTitleChange} onDateChange={noop} onSubmit={noop} />,
    )
    await user.type(screen.getByPlaceholderText('What\'s happening?'), 'D')
    expect(onTitleChange).toHaveBeenCalledWith('D')
  })

  it('changing the date input fires onDateChange', async () => {
    const user = userEvent.setup()
    const onDateChange = vi.fn()
    render(
      <EventBar personName="Lena" mode="new" title="Dinner" date="2026-07-12"
        onTitleChange={noop} onDateChange={onDateChange} onSubmit={noop} />,
    )
    const dateInput = screen.getByLabelText('Event date')
    await user.clear(dateInput)
    await user.type(dateInput, '2026-08-01')
    expect(onDateChange).toHaveBeenCalled()
  })

  it('new mode: clicking "Add event" fires onSubmit', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(
      <EventBar personName="Lena" mode="new" title="Dinner" date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={onSubmit} />,
    )
    await user.click(screen.getByRole('button', { name: 'Add event' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('edit mode: shows Save changes, Delete and Cancel buttons, each firing its callback', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    const onDelete = vi.fn()
    const onCancel = vi.fn()
    render(
      <EventBar personName="Lena" mode="edit" title="Dinner" date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={onSubmit} onDelete={onDelete} onCancel={onCancel} />,
    )
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('edit mode: Delete and Cancel remain enabled even with an empty title', () => {
    render(
      <EventBar personName="Lena" mode="edit" title="" date="2026-07-12"
        onTitleChange={noop} onDateChange={noop} onSubmit={noop} onDelete={noop} onCancel={noop} />,
    )
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  })
})
