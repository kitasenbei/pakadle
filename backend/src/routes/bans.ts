import { Hono } from 'hono'
import type { Db } from '../db'
import { AppError } from '../errors'
import { type AppEnv, parseId } from '../http'
import { unrestrictedPermissions } from '../store/access'
import { deleteBan, listBans } from '../store/bans'
import type { User } from '../types'

const PAGE_SIZE = 20

// Ban lists: each organizer sees and lifts their own; the owner and anyone who manages
// participants in every event (moderators) see everyone's.
export function banRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()

  const scopeOf = (user: User): number | null => {
    if (user.discord_id !== undefined) {
      throw new AppError(403, 'Your access does not allow this')
    }
    return user.is_root || unrestrictedPermissions(db, user).includes('participants.manage') ? null : user.id
  }

  router.get('/', (c) => {
    const search = (c.req.query('search') ?? '').trim().slice(0, 100)
    const page = Math.max(0, Number.parseInt(c.req.query('page') ?? '0', 10) || 0)
    return c.json(listBans(db, scopeOf(c.get('user')), { search, offset: page * PAGE_SIZE, limit: PAGE_SIZE }))
  })

  router.delete('/:id', (c) => {
    if (!deleteBan(db, scopeOf(c.get('user')), parseId(c, 'Ban not found'))) {
      throw new AppError(404, 'Ban not found')
    }
    return c.json({ message: 'Ban lifted' })
  })

  return router
}
