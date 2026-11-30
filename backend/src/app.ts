import { Hono } from 'hono'
import { except } from 'hono/combine'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import type { Db } from './db'
import { AppError } from './errors'
import { type AppEnv, authenticate } from './http'
import { passwordRoutes, publicAuthRoutes } from './routes/auth'
import { availabilityRoutes } from './routes/availability'
import { banRoutes } from './routes/bans'
import { playerRoutes } from './routes/player'
import { type RegistrationOptions, registrationRoutes } from './routes/registration'
import { eventRoutes } from './routes/events'
import { matchRoutes } from './routes/matches'
import { metaRoutes } from './routes/meta'
import { participantRoutes } from './routes/participants'
import { policyRoutes } from './routes/policies'
import { stageRoutes } from './routes/stages'
import { userRoutes } from './routes/users'
import { globalPermissions, unrestrictedPermissions } from './store/access'
import { passwordHashOf } from './store/auth'
import { PERMISSIONS } from './types'

const NO_DISCORD: RegistrationOptions = { discord: null, publicUrl: '', fetch: globalThis.fetch }

export function createApp(db: Db, registration: RegistrationOptions = NO_DISCORD): Hono<AppEnv> {
  const app = new Hono<AppEnv>()
  // Only cookies ride along on a forged cross-site request; a Bearer token never does.
  app.use(
    '*',
    except(
      (c) => c.req.header('authorization') !== undefined,
      csrf(registration.publicUrl ? { origin: registration.publicUrl } : {}),
    ),
  )

  // Registered before the session check, so signing in does not need a session.
  app.route('/auth', publicAuthRoutes(db))
  const availability = availabilityRoutes(db, registration)
  const player = playerRoutes(db, registration)
  app.route(
    '/register',
    registrationRoutes(db, registration, { availability: availability.answer, player: player.answer }),
  )
  app.route('/availability', availability.router)
  app.route('/player', player.router)
  app.use('*', authenticate(db))
  app.route('/auth', passwordRoutes(db))
  app.get('/auth/me', (c) => {
    const user = c.get('user')
    return c.json({
      ...user,
      has_password: passwordHashOf(db, user.id) !== null,
      is_player: user.discord_id !== undefined,
      permissions: globalPermissions(db, user),
      is_owner: unrestrictedPermissions(db, user).length === PERMISSIONS.length,
    })
  })
  app.route('/meta', metaRoutes(db, registration.discord !== null))
  app.route('/users', userRoutes(db))
  app.route('/bans', banRoutes(db))
  app.route('/policies', policyRoutes(db))
  app.route('/events', eventRoutes(db))
  app.route('/participants', participantRoutes(db))
  app.route('/stages', stageRoutes(db))
  app.route('/matches', matchRoutes(db))

  const site = new Hono<AppEnv>()
  site.route('/api', app)
  site.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json({ detail: error.message }, error.status)
    }
    if (error instanceof HTTPException) {
      return c.json({ detail: error.message || 'This request was refused' }, error.status)
    }
    console.error(error)
    return c.json({ detail: 'Internal server error' }, 500)
  })

  return site
}
