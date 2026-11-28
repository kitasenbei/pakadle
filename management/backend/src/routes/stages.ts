import { Hono } from 'hono'
import { z } from 'zod'
import { type Db, transaction } from '../db'
import { AppError } from '../errors'
import { type AppEnv, parseBody, requireStage } from '../http'
import { LIMITS } from '../limits'
import { applyMatchPatch } from '../services/matchUpdates'
import { insertMatch, listMatches } from '../store/matches'
import { refreshStageCompletion } from '../store/stages'

export const stageSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.round_name_length),
})

const matchCreateSchema = z.object({
  round_name: z.string().trim().max(LIMITS.round_name_length).nullable().optional(),
  slot_count: z.number().int().min(1).max(LIMITS.slots_per_match).default(2),
  participant_ids: z.array(z.number().int().positive().nullable()).max(LIMITS.slots_per_match).default([]),
  scheduled_time: z.string().datetime({ offset: true }).nullable().optional(),
  referee_name: z.string().trim().max(LIMITS.name_length).nullable().optional(),
})

export function stageRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()

  router.get('/:id/matches', (c) => {
    const stage = requireStage(db, c, 'events.view')
    const matches = listMatches(db, { stageId: stage.id })
    return c.json({ matches, total: matches.length, stage })
  })

  router.post('/:id/matches', async (c) => {
    const stage = requireStage(db, c, 'stages.manage')
    // A generated bracket wires each match to the next; a loose match there would lead nowhere.
    if (stage.format !== null) {
      throw new AppError(409, 'Matches are added by hand only in stages you build yourself')
    }
    const data = await parseBody(c, matchCreateSchema)
    if (data.participant_ids.every((id) => id === null)) {
      throw new AppError(400, 'A match needs at least one participant')
    }
    const created = transaction(db, () => {
      const match = insertMatch(db, {
        stage_id: stage.id,
        round_name: data.round_name,
        slot_count: Math.max(data.slot_count, data.participant_ids.length),
        scheduled_time: data.scheduled_time,
        referee_name: data.referee_name,
      })
      const result = applyMatchPatch(db, match, {
        slots: data.participant_ids.map((participant_id, slot) => ({ slot, participant_id })),
      })
      refreshStageCompletion(db, stage.id)
      return result.match
    })
    return c.json(created, 201)
  })

  return router
}
