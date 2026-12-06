import { zValidator } from '@hono/zod-validator'
import type { Context, MiddlewareHandler } from 'hono'
import { getCookie } from 'hono/cookie'
import type { z } from 'zod'
import type { Db } from './db'
import { AppError } from './errors'
import { eventPermissions, globalPermissions } from './store/access'
import { getEvent } from './store/events'
import { eventIdOfStage, getMatch } from './store/matches'
import { getParticipant } from './store/participants'
import { getStage } from './store/stages'
import { findPlayerSession, sessionUserId } from './store/auth'
import { findRootByRecoveryKey, getUser } from './store/users'
import type { Event, Match, Participant, Permission, Stage, User } from './types'

export type AppEnv = { Variables: { user: User } }
export type AppContext = Context<AppEnv>

export function validate<T extends z.ZodType>(schema: T) {
  return zValidator('json', schema, (result) => {
    if (!result.success) {
      const detail = result.error.issues
        .map((issue) => `${issue.path.map(String).join('.') || 'body'}: ${issue.message}`)
        .join('; ')
      throw new AppError(400, detail)
    }
  })
}

export function parseId(c: Context, notFoundMessage: string): number {
  const id = Number(c.req.param('id'))
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(404, notFoundMessage)
  }
  return id
}

export const SESSION_COOKIE = 'pm_session'

// The browser sends its session as a cookie. Scripts and tests may send a session, or the main
// account's ADMIN_TOKEN recovery key, as a Bearer token instead.
export function sessionToken(c: Context): string {
  const header = c.req.header('authorization') ?? ''
  return header.startsWith('Bearer ') ? header.slice('Bearer '.length) : (getCookie(c, SESSION_COOKIE) ?? '')
}

export function authenticate(db: Db): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const token = sessionToken(c)
    const userId = token === '' ? null : sessionUserId(db, token)
    const player = userId === null && token !== '' ? findPlayerSession(db, token) : null
    const user = player
      ? { id: 0, name: player.name, is_root: false, invited_by: null, created_at: '', discord_id: player.discord_id }
      : userId !== null
        ? getUser(db, userId)
        : token === ''
          ? null
          : findRootByRecoveryKey(db, token)
    if (!user) {
      throw new AppError(401, 'Please sign in')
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

// The trash is the main account's alone: nobody else sees what was deleted or brings it back.
export function requireRoot(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!c.get('user').is_root) {
      throw new AppError(404, 'Not found')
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
  return requireMatchWithId(db, c, parseId(c, 'Match not found'), permission)
}

// The same check for a match named in the request body rather than the path.
export function requireMatchWithId(
  db: Db,
  c: AppContext,
  id: number,
  permission: Permission,
): { match: Match; event: Event } {
  const match = getMatch(db, id)
  const event = authorizeEvent(db, c, match ? eventIdOfStage(db, match.stage_id) : null, permission, 'Match not found')
  return { match: match as Match, event }
}
