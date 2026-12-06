import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { keys } from '../../api/queries'
import { renderWithProviders } from '../../test/render'
import { server } from '../../test/server'
import { AddParticipantDialog } from './AddParticipantDialog'

describe('AddParticipantDialog', () => {
  it('adds people one after another and refreshes the participant list', async () => {
    const added: string[] = []
    server.use(
      http.post('/api/events/7/participants', async ({ request }) => {
        const { name } = (await request.json()) as { name: string }
        added.push(name)
        return HttpResponse.json({ id: added.length, name }, { status: 201 })
      }),
    )
    const { client } = renderWithProviders(<AddParticipantDialog open eventId={7} onClose={vi.fn()} />, {
      signedIn: true,
    })
    const refreshed = vi.spyOn(client, 'invalidateQueries')
    const name = screen.getByRole('textbox', { name: /name/i })

    await userEvent.type(name, '  Neko  {Enter}')
    expect(await screen.findByText('Added Neko')).toBeInTheDocument()
    expect(name).toHaveValue('')

    await userEvent.type(name, 'Cat{Enter}')
    expect(await screen.findByText('Added Cat')).toBeInTheDocument()
    expect(added).toEqual(['Neko', 'Cat'])
    await waitFor(() => expect(refreshed).toHaveBeenCalledWith({ queryKey: keys.participants(7) }))
  })

  it("shows the server's reason next to the name", async () => {
    server.use(
      http.post('/api/events/7/participants', () =>
        HttpResponse.json({ detail: 'Your access does not allow this' }, { status: 403 }),
      ),
    )
    renderWithProviders(<AddParticipantDialog open eventId={7} onClose={vi.fn()} />, { signedIn: true })
    await userEvent.type(screen.getByRole('textbox', { name: /name/i }), 'Neko{Enter}')
    expect(await screen.findByText('Your access does not allow this')).toBeInTheDocument()
  })
})
