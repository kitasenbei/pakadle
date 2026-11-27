import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { type Db, transaction } from '../db'
import { AppError } from '../errors'
import { type AppContext, type AppEnv, parseBody, requireEvent, requireGlobal } from '../http'
import { LIMITS } from '../limits'
import { generateStages } from '../services/generation'
import {
  deleteGrant,
  eventPermissions,
  insertGrant,
  listEventReferees,
  listGrantsOf,
  systemPolicy,
} from '../store/access'
import {
  deleteEvent,
  getEvent,
  getEventBackground,
  insertEvent,
  listEventSummaries,
  setEventBackground,
  updateEvent,
} from '../store/events'
import { insertParticipant, listParticipants } from '../store/participants'
import { deleteAllStages, insertStage, listStageSummaries } from '../store/stages'
import { countEventsOwnedBy, deleteUser, getUser, insertUser, newToken, setUserToken } from '../store/users'
import { EVENT_COLORS, type Event, NON_DELEGABLE_PERMISSIONS, PLACEMENTS, type User } from '../types'
import { participantCreateSchema } from './participants'
import { stageSchema } from './stages'

const eventCreateSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.name_length),
  description: z.string().trim().max(LIMITS.description_length).nullable().optional(),
  color: z.enum(EVENT_COLORS).nullable().optional(),
})

const eventUpdateSchema = eventCreateSchema.partial()

const refereeSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.name_length),
})

const generateSchema = z.object({
  format: z.string(),
  placement: z.enum(PLACEMENTS).default('entry_order'),
  options: z.record(z.unknown()).default({}),
})

function imageType(data: Uint8Array): string | null {
  const startsWith = (bytes: number[], offset = 0) => bytes.every((byte, index) => data[offset + index] === byte)
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWith([0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp'
  return null
}

export function eventRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()

  router.get('/', (c) => {
    const user = c.get('user')
    const events = listEventSummaries(db, null)
      .map((event) => ({ ...event, permissions: eventPermissions(db, user, event) }))
      .filter((event) => event.permissions.includes('events.view'))
    return c.json({ events, total: events.length })
  })

  router.post('/', requireGlobal(db, 'events.create'), async (c) => {
    const data = await parseBody(c, eventCreateSchema)
    return c.json(insertEvent(db, { owner_id: c.get('user').id, ...data }), 201)
  })

  router.get('/:id', (c) => {
    const event = requireEvent(db, c, 'events.view')
    return c.json({ ...event, permissions: eventPermissions(db, c.get('user'), event) })
  })

  router.put('/:id', async (c) => {
    const event = requireEvent(db, c, 'events.edit')
    const data = await parseBody(c, eventUpdateSchema)
    updateEvent(db, event.id, data)
    return c.json(getEvent(db, event.id))
  })

  router.delete('/:id', (c) => {
    deleteEvent(db, requireEvent(db, c, 'events.delete').id)
    return c.json({ message: 'Event deleted successfully' })
  })

  router.get('/:id/background', (c) => {
    const background = getEventBackground(db, requireEvent(db, c, 'events.view').id)
    if (!background) {
      throw new AppError(404, 'This event has no background image')
    }
    return c.body(new Uint8Array(background.data), 200, {
      'Content-Type': background.type,
      'Cache-Control': 'private, no-cache',
      'X-Content-Type-Options': 'nosniff',
    })
  })

  router.put(
    '/:id/background',
    bodyLimit({
      maxSize: LIMITS.background_bytes,
      onError: () => {
        throw new AppError(413, `The image must be ${LIMITS.background_bytes / 1024 / 1024} MB or smaller`)
      },
    }),
    async (c) => {
      const event = requireEvent(db, c, 'events.edit')
      const data = new Uint8Array(await c.req.arrayBuffer())
      const type = imageType(data)
      if (type === null) {
        throw new AppError(415, 'The image must be a PNG, JPEG or WebP file')
      }
      setEventBackground(db, event.id, { data, type })
      return c.json(getEvent(db, event.id))
    },
  )

  router.delete('/:id/background', (c) => {
    const event = requireEvent(db, c, 'events.edit')
    setEventBackground(db, event.id, null)
    return c.json(getEvent(db, event.id))
  })

  const refereeOf = (c: AppContext, event: Event): User => {
    const id = Number(c.req.param('userId'))
    const referee = listEventReferees(db, event.id).find((candidate) => candidate.id === id)
    const user = referee ? getUser(db, referee.id) : null
    if (!user) {
      throw new AppError(404, 'Referee not found')
    }
    return user
  }

  router.get('/:id/referees', (c) => {
    const event = requireEvent(db, c, 'referees.manage')
    return c.json({ referees: listEventReferees(db, event.id) })
  })

  router.post('/:id/referees', async (c) => {
    const event = requireEvent(db, c, 'referees.manage')
    const data = await parseBody(c, refereeSchema)
    const actor = c.get('user')
    const policy = systemPolicy(db, 'referee')
    const held = eventPermissions(db, actor, event).filter(
      (permission) => !NON_DELEGABLE_PERMISSIONS.includes(permission),
    )
    if (!policy.permissions.every((permission) => held.includes(permission))) {
      throw new AppError(403, 'A referee would be allowed more than your own access to this event')
    }
    const token = newToken()
    const user = transaction(db, () => {
      const created = insertUser(db, { name: data.name, token, invited_by: actor.id })
      insertGrant(db, {
        user_id: created.id,
        policy_id: policy.id,
        scope: 'event',
        event_id: event.id,
        granted_by: actor.id,
      })
      return created
    })
    return c.json({ user: { id: user.id, name: user.name }, token }, 201)
  })

  router.post('/:id/referees/:userId/token', (c) => {
    const event = requireEvent(db, c, 'referees.manage')
    const referee = refereeOf(c, event)
    const actor = c.get('user')
    const policy = systemPolicy(db, 'referee')
    const elsewhere = listGrantsOf(db, referee.id).some((grant) => {
      const other = grant.event_id === null ? null : getEvent(db, grant.event_id)
      const manageable = other !== null && eventPermissions(db, actor, other).includes('referees.manage')
      return grant.policy_id !== policy.id || grant.scope !== 'event' || !manageable
    })
    if (elsewhere || referee.is_root) {
      throw new AppError(409, `${referee.name} has access beyond your events, so only the owner can issue their token`)
    }
    const token = newToken()
    setUserToken(db, referee.id, token)
    return c.json({ user: { id: referee.id, name: referee.name }, token })
  })

  router.delete('/:id/referees/:userId', (c) => {
    const event = requireEvent(db, c, 'referees.manage')
    const referee = refereeOf(c, event)
    const policy = systemPolicy(db, 'referee')
    transaction(db, () => {
      for (const grant of listGrantsOf(db, referee.id)) {
        if (grant.policy_id === policy.id && grant.scope === 'event' && grant.event_id === event.id) {
          deleteGrant(db, grant.id)
        }
      }
      const unused = listGrantsOf(db, referee.id).length === 0 && countEventsOwnedBy(db, referee.id) === 0
      if (referee.invited_by !== null && unused) {
        deleteUser(db, referee.id)
      }
    })
    return c.json({ message: 'Referee removed' })
  })

  router.get('/:id/participants', (c) => {
    const participants = listParticipants(db, requireEvent(db, c, 'events.view').id)
    return c.json({ participants, total: participants.length })
  })

  router.post('/:id/participants', async (c) => {
    const event = requireEvent(db, c, 'participants.manage')
    const data = await parseBody(c, participantCreateSchema)
    return c.json(insertParticipant(db, event.id, data), 201)
  })

  router.get('/:id/stages', (c) => c.json({ stages: listStageSummaries(db, requireEvent(db, c, 'events.view').id) }))

  router.post('/:id/stages', async (c) => {
    const event = requireEvent(db, c, 'stages.manage')
    const data = await parseBody(c, stageSchema)
    return c.json(insertStage(db, { event_id: event.id, name: data.name }), 201)
  })

  router.delete('/:id/stages', (c) => {
    const deleted = deleteAllStages(db, requireEvent(db, c, 'stages.manage').id)
    return c.json({ message: `Deleted ${deleted.stages} stages and ${deleted.matches} matches`, ...deleted })
  })

  router.post('/:id/stages/generate', async (c) => {
    const event = requireEvent(db, c, 'stages.manage')
    const data = await parseBody(c, generateSchema)
    const result = generateStages(db, event.id, data.format, data.placement, data.options)
    return c.json({ message: 'Stages generated successfully', ...result })
  })

  return router
}
