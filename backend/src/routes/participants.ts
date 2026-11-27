import { Hono } from 'hono'
import { z } from 'zod'
import type { Db } from '../db'
import { type AppEnv, parseBody, requireParticipant } from '../http'
import { LIMITS } from '../limits'
import { availabilityCode, getAvailability } from '../store/availability'
import { deleteParticipant, getParticipant, updateParticipant } from '../store/participants'
import { AppError } from '../errors'

const linkSchema = z.object({ renew: z.boolean().default(false) })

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

  // The player's personal link for saying when they're free. Only Discord sign-ups get one, since
  // the link asks them to prove with Discord that they are that player.
  router.post('/:id/availability-link', async (c) => {
    const participant = requireParticipant(db, c, 'participants.manage')
    if (!participant.from_discord) {
      throw new AppError(400, 'Only players who registered with Discord get a personal link')
    }
    const data = await parseBody(c, linkSchema)
    return c.json({ code: availabilityCode(db, participant.id, data.renew) })
  })

  router.get('/:id/availability', (c) => {
    const participant = requireParticipant(db, c, 'participants.manage')
    return c.json(getAvailability(db, participant.id))
  })

  router.delete('/:id', (c) => {
    deleteParticipant(db, requireParticipant(db, c, 'participants.manage').id)
    return c.json({ message: 'Participant deleted successfully' })
  })

  return router
}
