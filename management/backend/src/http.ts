import type { Context, MiddlewareHandler } from 'hono'
import type { z } from 'zod'
import type { Db } from './db'
import { AppError } from './errors'
import { eventPermissions, globalPermissions } from './store/access'
import { getEvent } from './store/events'
import { eventIdOfStage, getMatch } from './store/matches'
import { getParticipant } from './store/participants'
import { getStage } from './store/stages'
import { findUserByToken } from './store/users'
import type { Event, Match, Participant, Permission, Stage, User } from './types'

export type AppEnv = { Variables: { user: User } }
export type AppContext = Context<AppEnv>

export async function parseBody<T extends z.ZodTypeAny>(c: Context, schema: T): Promise<z.infer<T>> {
  const raw: unknown = await c.req.json().catch(() => undefined)
  const result = schema.safeParse(raw)
  if (!result.success) {
    const detail = result.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; ')
    throw new AppError(400, detail)
  }
  return result.data
}

export function parseId(c: Context, notFoundMessage: string): number {
  const id = Number(c.req.param('id'))
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(404, notFoundMessage)
  }
  return id
}

export function authenticate(db: Db): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const header = c.req.header('authorization') ?? ''
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
    const user = token === '' ? null : findUserByToken(db, token)
    if (!user) {
      throw new AppError(401, 'A valid access token is required')
    }
    c.set('user', user)
    await next()
  }
}

const DENIED = 'Your access does not allow this'

export function requireGlobal(db: Db, ...anyOf: Permission[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const held = globalPermissions(db, c.get('user'))
    if (!anyOf.some((permission) => held.includes(permission))) {
      throw new AppError(403, DENIED)
    }
    await next()
  }
}

export function requireEveryGlobal(db: Db, ...allOf: Permission[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const held = globalPermissions(db, c.get('user'))
    if (!allOf.every((permission) => held.includes(permission))) {
      throw new AppError(403, DENIED)
    }
    await next()
  }
}

function authorizeEvent(
  db: Db,
  c: AppContext,
  eventId: number | null,
  permission: Permission,
  notFoundMessage: string,
): Event {
  const event = eventId === null ? null : getEvent(db, eventId)
  const held = event ? eventPermissions(db, c.get('user'), event) : []
  if (!event || !held.includes('events.view')) {
    throw new AppError(404, notFoundMessage)
  }
  if (!held.includes(permission)) {
    throw new AppError(403, DENIED)
  }
  return event
}

export function requireEvent(db: Db, c: AppContext, permission: Permission): Event {
  return authorizeEvent(db, c, parseId(c, 'Event not found'), permission, 'Event not found')
}

export function requireStage(db: Db, c: AppContext, permission: Permission): Stage {
  const stage = getStage(db, parseId(c, 'Stage not found'))
  authorizeEvent(db, c, stage?.event_id ?? null, permission, 'Stage not found')
  return stage as Stage
}

export function requireParticipant(db: Db, c: AppContext, permission: Permission): Participant {
  const participant = getParticipant(db, parseId(c, 'Participant not found'))
  authorizeEvent(db, c, participant?.event_id ?? null, permission, 'Participant not found')
  return participant as Participant
}

export function requireMatch(db: Db, c: AppContext, permission: Permission): { match: Match; event: Event } {
  const match = getMatch(db, parseId(c, 'Match not found'))
  const event = authorizeEvent(db, c, match ? eventIdOfStage(db, match.stage_id) : null, permission, 'Match not found')
  return { match: match as Match, event }
}
