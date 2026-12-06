import { Hono } from 'hono'
import type { Db } from '../db'
import { type AppEnv, requireParticipant, validate } from '../http'
import { availabilityLinkSchema, participantUpdateSchema } from '@pakadle/shared'
import { availabilityCode, getAvailability } from '../store/availability'
import { getParticipant } from '../store/participants'
import { AppError } from '../errors'
import { banParticipant, editParticipant, removeParticipant } from '../services/roster'

export function participantRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()

  router.put('/:id', validate(participantUpdateSchema), (c) => {
    const participant = requireParticipant(db, c, 'participants.manage')
    const data = c.req.valid('json')
    editParticipant(db, participant, data)
    return c.json(getParticipant(db, participant.id))
  })

  // The player's personal link for saying when they're free. Only Discord sign-ups get one, since
  // the link asks them to prove with Discord that they are that player.
  router.post('/:id/availability-link', validate(availabilityLinkSchema), (c) => {
    const participant = requireParticipant(db, c, 'participants.manage')
    if (!participant.from_discord) {
      throw new AppError(400, 'Only players who registered with Discord get a personal link')
    }
    const data = c.req.valid('json')
    return c.json({ code: availabilityCode(db, participant.id, data.renew) })
  })

  router.get('/:id/availability', (c) => {
    const participant = requireParticipant(db, c, 'participants.manage')
    return c.json(getAvailability(db, participant.id))
  })

  // Removes a Discord sign-up and stops them registering for any of this organizer's events.
  router.post('/:id/ban', (c) => {
    const participant = requireParticipant(db, c, 'participants.manage')
    banParticipant(db, participant, c.get('user').id)
    return c.json({ message: `${participant.name} is banned from this organizer's events` })
  })

  router.delete('/:id', (c) => {
    removeParticipant(db, requireParticipant(db, c, 'participants.manage'))
    return c.json({ message: 'Participant deleted successfully' })
  })

  return router
}
