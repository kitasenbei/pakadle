import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/render'
import { server } from '../../test/server'
import { SetupScreen } from './SetupScreen'

describe('SetupScreen', () => {
  it('asks for a long enough password, typed twice the same', async () => {
    let chosen: unknown = null
    server.use(
      http.get('/api/auth/setup/abc', () => HttpResponse.json({ handle: 'olga' })),
      http.post('/api/auth/setup', async ({ request }) => {
        chosen = await request.json()
        return HttpResponse.json({ ok: true })
      }),
    )
    const onSignedIn = vi.fn()
    renderWithProviders(<SetupScreen code="abc" onSignedIn={onSignedIn} />)
    const save = await screen.findByRole('button', { name: 'Set password and sign in' })

    await userEvent.type(screen.getByLabelText('New password'), 'short')
    expect(await screen.findByText('Use at least 10 characters')).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('New password'))
    await userEvent.type(screen.getByLabelText('New password'), 'long enough now')
    await userEvent.type(screen.getByLabelText('Confirm password'), 'long enough not')
    expect(await screen.findByText('The passwords do not match')).toBeInTheDocument()
    expect(save).toBeDisabled()

    await userEvent.clear(screen.getByLabelText('Confirm password'))
    await userEvent.type(screen.getByLabelText('Confirm password'), 'long enough now')
    await waitFor(() => expect(save).toBeEnabled())
    await userEvent.click(save)

    await waitFor(() => expect(onSignedIn).toHaveBeenCalled())
    expect(chosen).toEqual({ code: 'abc', password: 'long enough now' })
  })

  it('says so when the link no longer works', async () => {
    server.use(
      http.get('/api/auth/setup/old', () =>
        HttpResponse.json({ detail: 'This link has expired or has already been used' }, { status: 404 }),
      ),
    )
    renderWithProviders(<SetupScreen code="old" onSignedIn={vi.fn()} />)
    expect(await screen.findByText("This link doesn't work")).toBeInTheDocument()
  })
})
