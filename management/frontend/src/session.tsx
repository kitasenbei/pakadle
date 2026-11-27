import { createContext, useContext } from 'react'
import type { Meta, User } from './types'

export interface Session {
  user: User
  permissions: string[]
  isOwner: boolean
  hasPassword: boolean
  // Signed in with Discord as a player: no account, and view access to the events they're in.
  isPlayer: boolean
  meta: Meta
  // Reloads who is signed in, after something about them changed (such as their password).
  refresh: () => void
}

const SessionContext = createContext<Session | null>(null)
const EventAccessContext = createContext<string[]>([])

export const SessionProvider = SessionContext.Provider
export const EventAccessProvider = EventAccessContext.Provider

export function useSession(): Session {
  const session = useContext(SessionContext)
  if (!session) {
    throw new Error('useSession must be used inside a signed-in session')
  }
  return session
}

export function useCan(): (permission: string) => boolean {
  const { permissions } = useSession()
  return (permission) => permissions.includes(permission)
}

export function useEventCan(): (permission: string) => boolean {
  const permissions = useContext(EventAccessContext)
  return (permission) => permissions.includes(permission)
}
