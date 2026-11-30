import { Hono } from 'hono'
import type { Db } from '../db'
import { AppError } from '../errors'
import { type AppEnv, requireMatch, requireMatchWithId, validate } from '../http'
import { matchPatchSchema, swapSchema } from '@pakadle/shared'
import { applyMatchPatch } from '../services/matchUpdates'
import { swapSides } from '../services/swap'
import { matchAvailability } from '../store/availability'
import { eventPermissions } from '../store/access'

export function matchRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()

  // When the match's players are all free, for the organizer picking a time.
  router.get('/:id/availability', (c) => {
    const { match } = requireMatch(db, c, 'participants.manage')
    const seated = match.slots.flatMap((slot) => (slot.participant_id === null ? [] : [slot.participant_id]))
    return c.json(matchAvailability(db, seated))
  })

  router.post('/swap', validate(swapSchema), (c) => {
    const { from, to } = c.req.valid('json')
    requireMatchWithId(db, c, from.match_id, 'stages.manage')
    requireMatchWithId(db, c, to.match_id, 'stages.manage')
    return c.json(swapSides(db, from, to))
  })

  router.put('/:id', validate(matchPatchSchema), (c) => {
    const { match, event } = requireMatch(db, c, 'matches.score')
    const data = c.req.valid('json')
    const restructures =
      (data.slot_count !== undefined && data.slot_count !== match.slots.length) ||
      (data.slots ?? []).some(
        (change) =>
          change.participant_id !== undefined &&
          change.participant_id !== (match.slots[change.slot]?.participant_id ?? null),
      )
    if (restructures && !eventPermissions(db, c.get('user'), event).includes('stages.manage')) {
      throw new AppError(403, 'Your access allows recording results, not changing who is in a match')
    }
    return c.json(applyMatchPatch(db, match, data))
  })

  return router
}
