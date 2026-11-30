import type { Me, Meta } from '@pakadle/shared'
import { useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useCallback } from 'react'
import { keys } from '../../api/queries'
import { SessionContext } from './session'

export function SessionProvider({ me, meta, children }: { me: Me; meta: Meta; children: ReactNode }) {
  const client = useQueryClient()
  const { permissions, is_owner: isOwner, has_password: hasPassword, is_player: isPlayer, ...user } = me
  const refresh = useCallback(() => void client.invalidateQueries({ queryKey: keys.me }), [client])
  return (
    <SessionContext.Provider value={{ user, permissions, isOwner, hasPassword, isPlayer, meta, refresh }}>
      {children}
    </SessionContext.Provider>
  )
}
