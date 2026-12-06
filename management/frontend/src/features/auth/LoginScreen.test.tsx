import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/render'
import { server } from '../../test/server'
import { LoginScreen } from './LoginScreen'

describe('LoginScreen', () => {
  it('signs in with a handle and password once both are filled in', async () => {
    const sent: unknown[] = []
    server.use(
      http.post('/api/auth/login', async ({ request }) => {
        sent.push(await request.json())
        return HttpResponse.json({ ok: true })
      }),
    )
    const onSignedIn = vi.fn()
    renderWithProviders(<LoginScreen recovering={false} discordOutcome={null} onSignedIn={onSignedIn} />)
    const button = screen.getByRole('button', { name: 'Sign in' })
    expect(button).toBeDisabled()

    await userEvent.type(screen.getByRole('textbox', { name: /handle/i }), '  olga ')
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery staple')
    await waitFor(() => expect(button).toBeEnabled())
    await userEvent.click(button)

    await waitFor(() => expect(onSignedIn).toHaveBeenCalled())
    expect(sent).toEqual([{ handle: 'olga', password: 'correct horse battery staple', remember: false }])
  })

  it("shows the server's reason when signing in fails", async () => {
    server.use(
      http.post('/api/auth/login', () => HttpResponse.json({ detail: 'Wrong handle or password' }, { status: 401 })),
    )
    renderWithProviders(<LoginScreen recovering={false} discordOutcome={null} onSignedIn={vi.fn()} />)

    await userEvent.type(screen.getByRole('textbox', { name: /handle/i }), 'olga')
    await userEvent.type(screen.getByLabelText('Password'), 'not it')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Wrong handle or password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  it('explains a Discord sign-in that found no events', () => {
    renderWithProviders(<LoginScreen recovering={false} discordOutcome="none" onSignedIn={vi.fn()} />)
    expect(screen.getByText(/isn't in any event here yet/)).toBeInTheDocument()
  })

  it('offers the recovery key instead of a handle at #/recover', () => {
    renderWithProviders(<LoginScreen recovering discordOutcome={null} onSignedIn={vi.fn()} />)
    expect(screen.getByLabelText('Recovery key')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /handle/i })).not.toBeInTheDocument()
  })
})
