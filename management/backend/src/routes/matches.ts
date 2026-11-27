import { Hono } from 'hono'
import { z } from 'zod'
import type { Db } from '../db'
import { AppError } from '../errors'
import { type AppEnv, parseBody, requireMatch } from '../http'
import { LIMITS } from '../limits'
import { applyMatchPatch } from '../services/matchUpdates'
import { matchAvailability } from '../store/availability'
import { eventPermissions } from '../store/access'
import { MATCH_STATUSES } from '../types'

const slotPatchSchema = z.object({
  slot: z.number().int().min(0),
  participant_id: z.number().int().positive().nullable().optional(),
  score: z.number().finite().nullable().optional(),
  placing: z.number().int().positive().nullable().optional(),
  forfeited: z.boolean().optional(),
})

const matchPatchSchema = z.object({
  round_name: z.string().trim().max(LIMITS.round_name_length).nullable().optional(),
  match_status: z.enum(MATCH_STATUSES).optional(),
  scheduled_time: z.string().datetime({ offset: true }).nullable().optional(),
  match_link: z.string().trim().max(LIMITS.link_length).nullable().optional(),
  referee_name: z.string().trim().max(LIMITS.name_length).nullable().optional(),
  forfeit_reason: z.string().trim().max(LIMITS.description_length).nullable().optional(),
  slot_count: z.number().int().min(1).max(LIMITS.slots_per_match).optional(),
  slots: z.array(slotPatchSchema).max(LIMITS.slots_per_match).optional(),
})

export function matchRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()

  // When the match's players are all free, for the organizer picking a time.
  router.get('/:id/availability', (c) => {
    const { match } = requireMatch(db, c, 'participants.manage')
    const seated = match.slots.flatMap((slot) => (slot.participant_id === null ? [] : [slot.participant_id]))
    return c.json(matchAvailability(db, seated))
  })

  router.put('/:id', async (c) => {
    const { match, event } = requireMatch(db, c, 'matches.score')
    const data = await parseBody(c, matchPatchSchema)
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
