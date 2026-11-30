import { Hono } from 'hono'
import { type Db, transaction } from '../db'
import { AppError } from '../errors'
import { type AppEnv, requireStage, validate } from '../http'
import { matchCreateSchema } from '@pakadle/shared'
import { applyMatchPatch } from '../services/matchUpdates'
import { insertMatch, listMatches } from '../store/matches'
import { refreshStageCompletion } from '../store/stages'

export function stageRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()

  router.get('/:id/matches', (c) => {
    const stage = requireStage(db, c, 'events.view')
    const matches = listMatches(db, { stageId: stage.id })
    return c.json({ matches, total: matches.length, stage })
  })

  router.post('/:id/matches', validate(matchCreateSchema), (c) => {
    const stage = requireStage(db, c, 'stages.manage')
    // A generated bracket wires each match to the next; a loose match there would lead nowhere.
    if (stage.format !== null) {
      throw new AppError(409, 'Matches are added by hand only in stages you build yourself')
    }
    const data = c.req.valid('json')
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
