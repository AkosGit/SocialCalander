import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthForm } from './AuthForm'

// Stand-in for the server actions: a rejected auth attempt comes back as form
// state, never as a thrown error (which would replace the form with a crash page).
vi.mock('../actions', () => ({
  signUp: async () => ({ error: 'A user with the same id, email, or phone already exists' }),
  logIn: async () => ({ error: 'Invalid credentials. Please check the email and password.' }),
}))

describe('AuthForm', () => {
  // M16.0 (M15 encryption CANCELLED): there is no recovery key and no encryption. Signup must
  // promise neither. This catches the false claim the old "recovery key… Encryption arrives in
  // M15" notice made — a promise no other test flagged because they asserted it was PRESENT.
  it('signup mode promises no recovery key and no encryption — M15 cancelled (M16.0)', async () => {
    render(<AuthForm />)
    // Signup is no longer the default, so reach it through the toggle rather than on mount.
    await userEvent.click(screen.getByRole('button', { name: 'New here? Create an account' }))
    expect(screen.getByRole('button', { name: 'Create account' })).toBeInTheDocument()
    expect(screen.queryByText(/recovery key/i)).toBeNull()
    expect(screen.queryByText(/encrypt/i)).toBeNull()
  })

  // The route IS `/login`, and middleware.ts sends every unauthenticated visitor here —
  // returning users included. Opening on a "Create account" button contradicted the URL that
  // produced it, which is exactly how it was reported: "if i click login it still says to create
  // an account".
  it('defaults to LOGIN mode: "Log in" CTA and "New here? Create an account" toggle', () => {
    render(<AuthForm />)
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New here? Create an account' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create account' })).toBeNull()
  })

  // The heading is the fix for the OTHER half of the report. Before it, the submit button's label
  // was the only thing on screen naming the mode — and the phrase "Create an account" stays
  // visible in login mode as the link back, so switching looked like nothing had happened.
  it('names the current mode in a heading, not only on the button', async () => {
    render(<AuthForm />)
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'New here? Create an account' }))
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Have an account? Log in' }))
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('toggling to signup mode swaps the CTA to "Create account" and relabels the toggle', async () => {
    render(<AuthForm />)
    await userEvent.click(screen.getByRole('button', { name: 'New here? Create an account' }))
    expect(screen.getByRole('button', { name: 'Create account' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Have an account? Log in' })).toBeInTheDocument()
  })

  it('toggling twice round-trips back to login mode: "Log in" CTA reappears', async () => {
    render(<AuthForm />)
    await userEvent.click(screen.getByRole('button', { name: 'New here? Create an account' }))
    await userEvent.click(screen.getByRole('button', { name: 'Have an account? Log in' }))
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  it('shows a failed login in the form and keeps the form usable', async () => {
    render(<AuthForm />)
    await userEvent.type(screen.getByPlaceholderText('you@example.com'), 'nobody@example.com')
    await userEvent.type(screen.getByPlaceholderText('Password'), 'wrongpassword')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid credentials. Please check the email and password.')
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled()
  })

  it('keeps a signup failure scoped to signup mode', async () => {
    render(<AuthForm />)
    await userEvent.click(screen.getByRole('button', { name: 'New here? Create an account' }))
    await userEvent.type(screen.getByPlaceholderText('you@example.com'), 'taken@example.com')
    await userEvent.type(screen.getByPlaceholderText('Password'), 'password123')
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/already exists/)

    await userEvent.click(screen.getByRole('button', { name: 'Have an account? Log in' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('provides accessible labels and autocomplete attributes for form inputs', async () => {
    render(<AuthForm />)
    const emailInput = screen.getByLabelText('Email address')
    const passwordInput = screen.getByLabelText('Password')

    expect(emailInput).toHaveAttribute('id', 'auth-email')
    expect(emailInput).toHaveAttribute('autocomplete', 'email')

    expect(passwordInput).toHaveAttribute('id', 'auth-password')
    expect(passwordInput).toHaveAttribute('autocomplete', 'current-password')

    await userEvent.click(screen.getByRole('button', { name: 'New here? Create an account' }))
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'new-password')
  })
})
