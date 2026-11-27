import type { Context } from 'hono'
import { Hono } from 'hono'
import { deleteCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import { type Db, transaction } from '../db'
import { AppError } from '../errors'
import { type AppEnv, SESSION_COOKIE, parseBody, sessionToken } from '../http'
import { LIMITS } from '../limits'
import {
  DECOY_HASH,
  createSession,
  deletePlayerSession,
  deleteSession,
  deleteSessionsOf,
  passwordHashOf,
  setPassword,
  setupUserId,
  verifyPassword,
} from '../store/auth'
import { insertGrant } from '../store/access'
import { findPendingInviteByCode, markInviteUsed } from '../store/invites'
import { findRootByRecoveryKey, findUserByName, getUser, insertUser, isHandleTaken } from '../store/users'

const password = z
  .string()
  .min(LIMITS.password_min, `Use at least ${LIMITS.password_min} characters`)
  .max(LIMITS.password_max)

const loginSchema = z.object({
  handle: z.string().trim().min(1),
  password: z.string().min(1),
  remember: z.boolean().default(false),
})
const setupSchema = z.object({ code: z.string().min(1), password })
const joinSchema = z.object({
  code: z.string().min(1),
  handle: z.string().trim().min(1).max(LIMITS.name_length),
  password,
  remember: z.boolean().default(false),
})
const recoverSchema = z.object({ key: z.string().trim().min(1), remember: z.boolean().default(false) })
const changeSchema = z.object({ current: z.string().optional(), password })

const FAILURE_LIMIT = 5
const FAILURE_WINDOW_MS = 15 * 60 * 1000

// Counts failed sign-ins per handle and per address. After FAILURE_LIMIT failures within the
// window, both are refused until the window passes, which keeps password guessing slow.
class Throttle {
  private failures = new Map<string, number[]>()

  private recent(key: string): number[] {
    const since = Date.now() - FAILURE_WINDOW_MS
    const kept = (this.failures.get(key) ?? []).filter((at) => at > since)
    this.failures.set(key, kept)
    return kept
  }

  check(keys: string[]): void {
    if (keys.some((key) => this.recent(key).length >= FAILURE_LIMIT)) {
      throw new AppError(429, 'Too many attempts. Wait a few minutes and try again')
    }
  }

  fail(keys: string[]): void {
    for (const key of keys) {
      this.failures.set(key, [...this.recent(key), Date.now()])
    }
  }

  clear(keys: string[]): void {
    for (const key of keys) {
      this.failures.delete(key)
    }
  }
}

function address(c: Context): string {
  return c.req.header('x-real-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
}

// Without remember, the cookie has no expiry, so the browser drops it when it closes.
function startSession(c: Context, db: Db, userId: number, remember: boolean): void {
  const session = createSession(db, userId, remember)
  setCookie(c, SESSION_COOKIE, session.token, {
    httpOnly: true,
    secure: true,
    sameSite: 'Strict',
    path: '/',
    ...(remember && { expires: new Date(session.expiresAt) }),
  })
}

// Sign-in, setup links and recovery: reachable without a session.
export function publicAuthRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()
  const throttle = new Throttle()

  router.post('/login', async (c) => {
    const data = await parseBody(c, loginSchema)
    const keys = [`handle:${data.handle.toLowerCase()}`, `address:${address(c)}`]
    throttle.check(keys)
    const user = findUserByName(db, data.handle)
    const stored = user ? passwordHashOf(db, user.id) : null
    const valid = verifyPassword(data.password, stored ?? DECOY_HASH) && user !== null && stored !== null
    if (!valid || !user) {
      throttle.fail(keys)
      throw new AppError(401, 'Wrong handle or password')
    }
    throttle.clear(keys)
    startSession(c, db, user.id, data.remember)
    return c.json({ ok: true })
  })

  router.get('/setup/:code', (c) => {
    const userId = setupUserId(db, c.req.param('code'))
    const user = userId === null ? null : getUser(db, userId)
    if (!user) {
      throw new AppError(404, 'This link has expired or has already been used')
    }
    return c.json({ handle: user.name })
  })

  router.post('/setup', async (c) => {
    const data = await parseBody(c, setupSchema)
    const userId = setupUserId(db, data.code)
    if (userId === null || !getUser(db, userId)) {
      throw new AppError(404, 'This link has expired or has already been used')
    }
    transaction(db, () => {
      setPassword(db, userId, data.password)
      deleteSessionsOf(db, userId)
    })
    startSession(c, db, userId, false)
    return c.json({ ok: true })
  })

  router.get('/invites/:code', (c) => {
    const invite = findPendingInviteByCode(db, c.req.param('code'))
    if (!invite) {
      throw new AppError(404, 'This invite has expired or has already been used')
    }
    return c.json({ invited_by: invite.created_by_name, expires_at: invite.expires_at })
  })

  // Using an invite: the account comes into being with the handle and password the person chose,
  // and the access the invite carries.
  router.post('/join', async (c) => {
    const data = await parseBody(c, joinSchema)
    const invite = findPendingInviteByCode(db, data.code)
    if (!invite) {
      throw new AppError(404, 'This invite has expired or has already been used')
    }
    if (isHandleTaken(db, data.handle)) {
      throw new AppError(409, `The handle ${data.handle} is taken`)
    }
    const user = transaction(db, () => {
      const created = insertUser(db, { name: data.handle, invited_by: invite.created_by })
      setPassword(db, created.id, data.password)
      if (invite.policy_id !== null && invite.scope !== null) {
        insertGrant(db, {
          user_id: created.id,
          policy_id: invite.policy_id,
          scope: invite.scope,
          event_id: invite.event_id,
          granted_by: invite.created_by,
        })
      }
      markInviteUsed(db, invite.id, created.id)
      return created
    })
    startSession(c, db, user.id, data.remember)
    return c.json({ user: { id: user.id, name: user.name } }, 201)
  })

  router.post('/recover', async (c) => {
    const data = await parseBody(c, recoverSchema)
    const keys = [`recover:${address(c)}`]
    throttle.check(keys)
    const root = findRootByRecoveryKey(db, data.key)
    if (!root) {
      throttle.fail(keys)
      throw new AppError(401, 'Wrong recovery key')
    }
    throttle.clear(keys)
    startSession(c, db, root.id, data.remember)
    return c.json({ ok: true })
  })

  router.post('/logout', (c) => {
    const token = sessionToken(c)
    if (token !== '') {
      deleteSession(db, token)
      deletePlayerSession(db, token)
    }
    deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true })
    return c.json({ ok: true })
  })

  return router
}

// Changing your own password, which needs a session.
export function passwordRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()

  router.put('/password', async (c) => {
    const data = await parseBody(c, changeSchema)
    const user = c.get('user')
    if (user.discord_id !== undefined) {
      throw new AppError(403, 'Players signed in with Discord have no password')
    }
    const stored = passwordHashOf(db, user.id)
    if (stored !== null && !verifyPassword(data.current ?? '', stored)) {
      throw new AppError(403, "That's not your current password")
    }
    // Everyone else signed in as you is signed out; this session stays.
    transaction(db, () => {
      setPassword(db, user.id, data.password)
      deleteSessionsOf(db, user.id, sessionToken(c))
    })
    return c.json({ ok: true })
  })

  return router
}
