import { Hono } from 'hono'
import { z } from 'zod'
import type { Db } from '../db'
import { type AppEnv, parseBody, requireParticipant } from '../http'
import { LIMITS } from '../limits'
import { deleteParticipant, getParticipant, updateParticipant } from '../store/participants'

export const participantCreateSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.name_length),
  is_registered: z.boolean().optional(),
})

const participantUpdateSchema = participantCreateSchema.partial()

export function participantRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()

  router.put('/:id', async (c) => {
    const participant = requireParticipant(db, c, 'participants.manage')
    const data = await parseBody(c, participantUpdateSchema)
    updateParticipant(db, participant.id, data)
    return c.json(getParticipant(db, participant.id))
  })

  router.delete('/:id', (c) => {
    deleteParticipant(db, requireParticipant(db, c, 'participants.manage').id)
    return c.json({ message: 'Participant deleted successfully' })
  })

  return router
}
