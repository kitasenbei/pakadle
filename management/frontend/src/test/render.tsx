import { FluentProvider } from '@fluentui/react-components'
import { LIMITS, type Me, type Meta } from '@pakadle/shared'
import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createQueryClient } from '../api/queries'
import { SessionProvider } from '../features/auth/SessionProvider'
import { lightTheme } from '../theme'

const me: Me = {
  id: 1,
  name: 'kitasenbei',
  is_root: true,
  invited_by: null,
  created_at: '2026-01-01T00:00:00.000Z',
  has_password: true,
  is_player: false,
  permissions: ['events.create', 'people.manage', 'tokens.issue', 'organizers.invite', 'policies.manage'],
  is_owner: true,
}

const meta: Meta = {
  formats: [],
  placements: [{ id: 'entry_order', label: 'In the order they were added' }],
  statuses: [],
  permissions: [],
  scopes: [],
  discord_registration: false,
  colors: ['red', 'blue'],
  limits: LIMITS,
}

export function renderWithProviders(ui: ReactNode, { signedIn = false } = {}) {
  const client = createQueryClient()
  const result = render(
    <QueryClientProvider client={client}>
      <FluentProvider theme={lightTheme}>
        {signedIn ? (
          <SessionProvider me={me} meta={meta}>
            {ui}
          </SessionProvider>
        ) : (
          ui
        )}
      </FluentProvider>
    </QueryClientProvider>,
  )
  return { ...result, client }
}
