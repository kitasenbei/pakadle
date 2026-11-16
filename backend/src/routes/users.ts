import { Hono } from 'hono'
import { z } from 'zod'
import { type Db, transaction } from '../db'
import { AppError } from '../errors'
import { type AppContext, type AppEnv, parseBody, parseId, requireEveryGlobal, requireGlobal } from '../http'
import { LIMITS } from '../limits'
import { canActOn, deleteGrant, findGrant, getGrant, grantablePolicies, insertGrant, listGrants } from '../store/access'
import { getEvent } from '../store/events'
import { countEventsOwnedBy, deleteUser, getUser, insertUser, listUsers, newToken, setUserToken } from '../store/users'
import { GRANT_SCOPES, type Grant, type Policy, type User } from '../types'

const grantSchema = z.object({
  policy_id: z.number().int().positive(),
  scope: z.enum(GRANT_SCOPES),
  event_id: z.number().int().positive().nullable().optional(),
})

const userCreateSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.name_length),
  grant: grantSchema.optional(),
})

export function userRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()
  const managesPeople = requireGlobal(db, 'people.manage')
  const issuesTokens = requireGlobal(db, 'tokens.issue')

  const requireTarget = (c: AppContext): User => {
    const actor = c.get('user')
    const user = getUser(db, parseId(c, 'Person not found'))
    if (!user || (!actor.is_root && !canActOn(db, actor, user))) {
      throw new AppError(404, 'Person not found')
    }
    return user
  }

  const requireGrantablePolicy = (actor: User, policyId: number): Policy => {
    const policy = grantablePolicies(db, actor).find((candidate) => candidate.id === policyId)
    if (!policy) {
      throw new AppError(400, 'Policy not found')
    }
    return policy
  }

  const addGrant = (actor: User, user: User, input: z.infer<typeof grantSchema>): Grant => {
    if (user.is_root) {
      throw new AppError(400, 'The built-in account already has full access')
    }
    const policy = requireGrantablePolicy(actor, input.policy_id)
    const eventId = input.scope === 'event' ? (input.event_id ?? null) : null
    if (input.scope === 'event' && (eventId === null || !getEvent(db, eventId))) {
      throw new AppError(400, 'Choose the event this access applies to')
    }
    const grant = { user_id: user.id, policy_id: policy.id, scope: input.scope, event_id: eventId }
    if (findGrant(db, grant)) {
      throw new AppError(409, `${user.name} already has this access`)
    }
    return insertGrant(db, { ...grant, granted_by: actor.id })
  }

  router.get('/', requireGlobal(db, 'people.manage', 'tokens.issue'), (c) => {
    const actor = c.get('user')
    const grants = listGrants(db)
    const users = listUsers(db)
      .filter((user) => user.id === actor.id || actor.is_root || canActOn(db, actor, user))
      .map(({ invited_by: _invitedBy, ...user }) => ({
        ...user,
        grants: grants.filter((grant) => grant.user_id === user.id),
      }))
    return c.json({ users, total: users.length })
  })

  router.post('/', requireEveryGlobal(db, 'people.manage', 'tokens.issue'), async (c) => {
    const actor = c.get('user')
    const data = await parseBody(c, userCreateSchema)
    const fallback = grantablePolicies(db, actor).find((policy) => policy.name === 'Organizer')
    const grant = data.grant ?? (fallback ? { policy_id: fallback.id, scope: 'own' as const } : null)
    if (grant) {
      requireGrantablePolicy(actor, grant.policy_id)
    }
    const token = newToken()
    const created = transaction(db, () => {
      const user = insertUser(db, { name: data.name, token })
      if (grant) {
        addGrant(actor, user, grant)
      }
      return user
    })
    return c.json({ user: { id: created.id, name: created.name }, token }, 201)
  })

  router.post('/:id/token', issuesTokens, (c) => {
    const user = requireTarget(c)
    if (user.is_root) {
      throw new AppError(400, 'The built-in account token is set by the ADMIN_TOKEN setting')
    }
    const token = newToken()
    setUserToken(db, user.id, token)
    return c.json({ user: { id: user.id, name: user.name }, token })
  })

  router.delete('/:id', managesPeople, (c) => {
    const user = requireTarget(c)
    if (user.is_root) {
      throw new AppError(400, 'The built-in account cannot be removed')
    }
    const owned = countEventsOwnedBy(db, user.id)
    if (owned > 0) {
      throw new AppError(409, `${user.name} still owns ${owned} event${owned === 1 ? '' : 's'}. Delete those first.`)
    }
    deleteUser(db, user.id)
    return c.json({ message: 'Person removed' })
  })

  router.post('/:id/grants', managesPeople, async (c) => {
    const user = requireTarget(c)
    const data = await parseBody(c, grantSchema)
    return c.json(addGrant(c.get('user'), user, data), 201)
  })

  router.delete('/:id/grants/:grantId', managesPeople, (c) => {
    const user = requireTarget(c)
    const grant = getGrant(db, Number(c.req.param('grantId')))
    if (!grant || grant.user_id !== user.id) {
      throw new AppError(404, 'Access not found')
    }
    if (user.is_root) {
      throw new AppError(400, 'The built-in account keeps its full access')
    }
    deleteGrant(db, grant.id)
    return c.json({ message: 'Access removed' })
  })

  return router
}
