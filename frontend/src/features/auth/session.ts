import type { Meta, Permission, User } from '@pakadle/shared'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext } from 'react'
import { api } from '../../api/client'
import { keys } from '../../api/queries'

export interface Session {
  user: User
  permissions: Permission[]
  isOwner: boolean
  hasPassword: boolean
  // Signed in with Discord as a player: no account, and view access to the events they're in.
  isPlayer: boolean
  meta: Meta
  // Reloads who is signed in, after something about them changed (such as their password).
  refresh: () => void
}

export const SessionContext = createContext<Session | null>(null)
const EventAccessContext = createContext<Permission[]>([])

export const EventAccessProvider = EventAccessContext.Provider

export function useSession(): Session {
  const session = useContext(SessionContext)
  if (!session) {
    throw new Error('useSession must be used inside a signed-in session')
  }
  return session
}

export function useCan(): (permission: Permission) => boolean {
  const { permissions } = useSession()
  return (permission) => permissions.includes(permission)
}

export function useEventCan(): (permission: Permission) => boolean {
  const permissions = useContext(EventAccessContext)
  return (permission) => permissions.includes(permission)
}

export function useSignIn(): () => Promise<void> {
  const client = useQueryClient()
  return useCallback(async () => {
    await client.resetQueries({ queryKey: keys.me })
  }, [client])
}

export function useSignOut(): () => void {
  const client = useQueryClient()
  return useCallback(() => {
    client.setQueryData(keys.me, null)
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== keys.me[0] })
    void api.logout().catch(() => undefined)
  }, [client])
}
