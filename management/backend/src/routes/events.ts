import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import type { Db } from '../db'
import { AppError } from '../errors'
import { type AppContext, type AppEnv, parseBody, parseId, requireEvent, requireGlobal, requireRoot } from '../http'
import { LIMITS } from '../limits'
import { generateStages } from '../services/generation'
import {
  deleteGrant,
  eventPermissions,
  insertGrant,
  listEventReferees,
  listGrants,
  listGrantsOf,
  systemPolicy,
} from '../store/access'
import {
  deleteEvent,
  getEvent,
  getEventBackground,
  getEventThumbnail,
  insertEvent,
  isTrashedEvent,
  listEventSummaries,
  listTrashedEvents,
  restoreEvent,
  setEventBackground,
  setEventThumbnail,
  trashEvent,
  updateEvent,
} from '../store/events'
import { insertParticipant, listParticipants } from '../store/participants'
import { type Registration, getRegistration, updateRegistration } from '../store/registration'
import { deleteAllStages, insertStage, listStageSummaries } from '../store/stages'
import { findUserByName, getUser } from '../store/users'
import { EVENT_COLORS, type Event, NON_DELEGABLE_PERMISSIONS, PLACEMENTS, type User } from '../types'
import { participantCreateSchema } from './participants'
import { stageSchema } from './stages'

const eventCreateSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.name_length),
  description: z.string().trim().max(LIMITS.description_length).nullable().optional(),
  color: z.enum(EVENT_COLORS).nullable().optional(),
  discord_avatars: z.boolean().optional(),
  image_focus_x: z.number().min(0).max(100).optional(),
  image_focus_y: z.number().min(0).max(100).optional(),
})

const eventUpdateSchema = eventCreateSchema.partial()

const refereeSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.name_length),
})

const registrationSchema = z.object({
  open: z.boolean().optional(),
  limit: z.number().int().min(1).max(LIMITS.participants_per_generation).nullable().optional(),
  new_link: z.boolean().optional(),
})

function registrationJson(registration: Registration) {
  const { event_id: _eventId, event_name: _eventName, ...rest } = registration
  return rest
}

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

  router.get('/trash', requireRoot(), (c) => c.json({ events: listTrashedEvents(db) }))

  router.get('/', (c) => {
    const user = c.get('user')
    // A player signed in with Discord also learns whether the organizer accepted them.
    const playerStatus = (eventId: number) => {
      if (user.discord_id === undefined) return {}
      const row = db
        .prepare('SELECT is_registered FROM participants WHERE event_id = ? AND discord_id = ?')
        .get(eventId, user.discord_id)
      return { my_status: row?.is_registered === 1 ? 'accepted' : 'pending' }
    }
    const events = listEventSummaries(db, null)
      .map((event) => ({ ...event, permissions: eventPermissions(db, user, event), ...playerStatus(event.id) }))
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

  // Deleting moves the event to the main account's trash, where it can be restored.
  router.delete('/:id', (c) => {
    trashEvent(db, requireEvent(db, c, 'events.delete').id, c.get('user').id)
    return c.json({ message: 'Event moved to the trash' })
  })

  const trashedId = (c: AppContext): number => {
    const id = parseId(c, 'Event not found')
    if (!isTrashedEvent(db, id)) {
      throw new AppError(404, 'Event not found in the trash')
    }
    return id
  }

  router.post('/:id/restore', requireRoot(), (c) => {
    const id = trashedId(c)
    restoreEvent(db, id)
    return c.json(getEvent(db, id))
  })

  router.delete('/:id/forever', requireRoot(), (c) => {
    deleteEvent(db, trashedId(c))
    return c.json({ message: 'Event deleted for good' })
  })

  // Whether players can sign themselves up with Discord, through a link only the organizer shares.
  router.get('/:id/registration', (c) => {
    const event = requireEvent(db, c, 'participants.manage')
    return c.json(registrationJson(getRegistration(db, event.id)))
  })

  router.put('/:id/registration', async (c) => {
    const event = requireEvent(db, c, 'participants.manage')
    const data = await parseBody(c, registrationSchema)
    updateRegistration(db, event.id, { open: data.open, limit: data.limit, newLink: data.new_link })
    return c.json(registrationJson(getRegistration(db, event.id)))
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

  router.get('/:id/thumbnail', (c) => {
    const thumbnail = getEventThumbnail(db, requireEvent(db, c, 'events.view').id)
    if (!thumbnail) {
      throw new AppError(404, 'This event has no background image')
    }
    return c.body(new Uint8Array(thumbnail.data), 200, {
      'Content-Type': thumbnail.type,
      'Cache-Control': 'private, no-cache',
      'X-Content-Type-Options': 'nosniff',
    })
  })

  router.put(
    '/:id/thumbnail',
    bodyLimit({
      maxSize: LIMITS.thumbnail_bytes,
      onError: () => {
        throw new AppError(413, 'The thumbnail is too large')
      },
    }),
    async (c) => {
      const event = requireEvent(db, c, 'events.edit')
      if (!getEventBackground(db, event.id)) {
        throw new AppError(409, 'This event has no background image')
      }
      const data = new Uint8Array(await c.req.arrayBuffer())
      const type = imageType(data)
      if (type === null) {
        throw new AppError(415, 'The image must be a PNG, JPEG or WebP file')
      }
      setEventThumbnail(db, event.id, { data, type })
      return c.json({ message: 'Thumbnail saved' })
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

  // People who referee the actor's other events, offered while typing a handle.
  router.get('/:id/referees/suggestions', (c) => {
    const event = requireEvent(db, c, 'referees.manage')
    const actor = c.get('user')
    const policy = systemPolicy(db, 'referee')
    const here = new Set(listEventReferees(db, event.id).map((referee) => referee.id))
    const eventsOf = new Map<number, string[]>()
    for (const grant of listGrants(db)) {
      if (grant.policy_id !== policy.id || grant.scope !== 'event' || grant.event_id === null) continue
      const other = getEvent(db, grant.event_id)
      if (here.has(grant.user_id) || !other || !eventPermissions(db, actor, other).includes('referees.manage')) continue
      eventsOf.set(grant.user_id, [...(eventsOf.get(grant.user_id) ?? []), other.name])
    }
    const suggestions = [...eventsOf.entries()].flatMap(([id, events]) => {
      const person = getUser(db, id)
      return person ? [{ id: person.id, name: person.name, events }] : []
    })
    return c.json({ suggestions })
  })

  // Referees are existing accounts added by handle. Only people who may create accounts make
  // handles (on the People page), so organizers cannot mint accounts or learn anyone's password.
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
    const person = findUserByName(db, data.name)
    if (!person || person.is_root) {
      throw new AppError(404, `Nobody has the handle ${data.name}`)
    }
    if (listEventReferees(db, event.id).some((referee) => referee.id === person.id)) {
      throw new AppError(409, `${person.name} already referees this event`)
    }
    insertGrant(db, {
      user_id: person.id,
      policy_id: policy.id,
      scope: 'event',
      event_id: event.id,
      granted_by: actor.id,
    })
    return c.json({ user: { id: person.id, name: person.name } }, 201)
  })

  // Takes away this event's access only; the account itself stays.
  router.delete('/:id/referees/:userId', (c) => {
    const event = requireEvent(db, c, 'referees.manage')
    const referee = refereeOf(c, event)
    const policy = systemPolicy(db, 'referee')
    for (const grant of listGrantsOf(db, referee.id)) {
      if (grant.policy_id === policy.id && grant.scope === 'event' && grant.event_id === event.id) {
        deleteGrant(db, grant.id)
      }
    }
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
