import { Hono } from 'hono'
import type { Db } from './db'
import { AppError } from './errors'
import { type AppEnv, authenticate } from './http'
import { eventRoutes } from './routes/events'
import { matchRoutes } from './routes/matches'
import { metaRoutes } from './routes/meta'
import { participantRoutes } from './routes/participants'
import { policyRoutes } from './routes/policies'
import { stageRoutes } from './routes/stages'
import { userRoutes } from './routes/users'
import { globalPermissions, unrestrictedPermissions } from './store/access'
import { PERMISSIONS } from './types'

export function createApp(db: Db): Hono<AppEnv> {
  const app = new Hono<AppEnv>().basePath('/api')

  app.use('*', authenticate(db))
  app.get('/auth/me', (c) => {
    const user = c.get('user')
    return c.json({
      ...user,
      permissions: globalPermissions(db, user),
      is_owner: unrestrictedPermissions(db, user).length === PERMISSIONS.length,
    })
  })
  app.route('/meta', metaRoutes(db))
  app.route('/users', userRoutes(db))
  app.route('/policies', policyRoutes(db))
  app.route('/events', eventRoutes(db))
  app.route('/participants', participantRoutes(db))
  app.route('/stages', stageRoutes(db))
  app.route('/matches', matchRoutes(db))

  app.notFound((c) => c.json({ detail: 'Not found' }, 404))

  app.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json({ detail: error.message }, error.status)
    }
    console.error(error)
    return c.json({ detail: 'Internal server error' }, 500)
  })

  return app
}
