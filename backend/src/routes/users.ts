import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { type Db, transaction } from '../db'
import { AppError } from '../errors'
import {
  type AppContext,
  type AppEnv,
  parseBody,
  parseId,
  requireEveryGlobal,
  requireGlobal,
  requireRoot,
} from '../http'
import { LIMITS } from '../limits'
import {
  canActOn,
  deleteGrant,
  findGrant,
  findPolicyByName,
  getGrant,
  globalPermissions,
  grantablePolicies,
  insertGrant,
  listGrants,
} from '../store/access'
import { issueSetup } from '../store/auth'
import { getEvent } from '../store/events'
import { type InviteAccess, createInvite, deleteInvite, getPendingInvite, listPendingInvites } from '../store/invites'
import {
  countEventsOwnedBy,
  deleteUser,
  getUser,
  insertUser,
  isHandleTaken,
  isTrashedUser,
  listTrashedUsers,
  listUsers,
  renameUser,
  restoreUser,
  trashUser,
} from '../store/users'
import { GRANT_SCOPES, type Grant, type Policy, type User } from '../types'

const grantSchema = z.object({
  policy_id: z.number().int().positive(),
  scope: z.enum(GRANT_SCOPES),
  event_id: z.number().int().positive().nullable().optional(),
})

const handle = z.string().trim().min(1).max(LIMITS.name_length)

const userCreateSchema = z.object({
  name: handle,
  grant: grantSchema.optional(),
})

const renameSchema = z.object({ name: handle })

// Without grant the new account organizes its own events; grant null means it starts with no access.
const inviteSchema = z.object({ grant: grantSchema.nullable().optional() })

function setupJson(setup: { code: string; expiresAt: string }) {
  return { code: setup.code, expires_at: setup.expiresAt }
}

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

  // The access an invite or a new account starts with, checked against what the actor may hand out.
  const startingAccess = (actor: User, input: z.infer<typeof grantSchema> | null | undefined): InviteAccess | null => {
    if (input === null) {
      return null
    }
    const fallback = grantablePolicies(db, actor).find((policy) => policy.name === 'Organizer')
    const chosen = input ?? (fallback ? { policy_id: fallback.id, scope: 'own' as const } : null)
    if (!chosen) {
      return null
    }
    const policy = requireGrantablePolicy(actor, chosen.policy_id)
    const eventId = chosen.scope === 'event' ? (chosen.event_id ?? null) : null
    if (chosen.scope === 'event' && (eventId === null || !getEvent(db, eventId))) {
      throw new AppError(400, 'Choose the event this access applies to')
    }
    return { policy_id: policy.id, scope: chosen.scope, event_id: eventId }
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

  const createsAccounts = requireEveryGlobal(db, 'people.manage', 'tokens.issue')

  // Those who create accounts, and ambassadors, who may only invite organizers.
  const invites: MiddlewareHandler<AppEnv> = async (c, next) => {
    const held = globalPermissions(db, c.get('user'))
    const accounts = held.includes('people.manage') && held.includes('tokens.issue')
    if (!accounts && !held.includes('organizers.invite')) {
      throw new AppError(403, 'Your access does not allow this')
    }
    await next()
  }

  // An ambassador's invite always makes an organizer of their own events, the one access that
  // reaches nobody else's data; they cannot choose any other.
  const organizerAccess = (): InviteAccess => {
    const organizer = findPolicyByName(db, 'Organizer')
    if (!organizer) {
      throw new AppError(400, 'There is no Organizer policy to invite people with')
    }
    return { policy_id: organizer.id, scope: 'own', event_id: null }
  }

  // Invites: one-time links that become an account when used, with a handle the person picks.
  router.post('/invites', invites, async (c) => {
    const data = await parseBody(c, inviteSchema)
    const actor = c.get('user')
    const held = globalPermissions(db, actor)
    const createsAnyAccount = held.includes('people.manage') && held.includes('tokens.issue')
    if (!createsAnyAccount && data.grant !== undefined) {
      throw new AppError(403, 'Ambassadors invite organizers only')
    }
    const access = createsAnyAccount ? startingAccess(actor, data.grant) : organizerAccess()
    const invite = createInvite(db, actor.id, access)
    return c.json({ invite: { id: invite.id, code: invite.code, expires_at: invite.expiresAt } }, 201)
  })

  // The owner sees every pending invite; anyone else sees their own.
  router.get('/invites', invites, (c) => {
    const actor = c.get('user')
    return c.json({ invites: listPendingInvites(db, actor.is_root ? null : actor.id) })
  })

  router.delete('/invites/:id', invites, (c) => {
    const actor = c.get('user')
    const invite = getPendingInvite(db, parseId(c, 'Invite not found'))
    if (!invite || (!actor.is_root && invite.created_by !== actor.id)) {
      throw new AppError(404, 'Invite not found')
    }
    deleteInvite(db, invite.id)
    return c.json({ message: 'Invite revoked' })
  })

  // Fixing a handle. The main account may rename itself; nobody else may rename it.
  router.put('/:id', managesPeople, async (c) => {
    const user = requireTarget(c)
    const data = await parseBody(c, renameSchema)
    if (isHandleTaken(db, data.name, user.id)) {
      throw new AppError(409, `The handle ${data.name} is taken`)
    }
    renameUser(db, user.id, data.name)
    return c.json({ user: { id: user.id, name: data.name } })
  })

  router.post('/', createsAccounts, async (c) => {
    const actor = c.get('user')
    const data = await parseBody(c, userCreateSchema)
    if (isHandleTaken(db, data.name)) {
      throw new AppError(409, `The handle ${data.name} is taken`)
    }
    const fallback = grantablePolicies(db, actor).find((policy) => policy.name === 'Organizer')
    const grant = data.grant ?? (fallback ? { policy_id: fallback.id, scope: 'own' as const } : null)
    if (grant) {
      requireGrantablePolicy(actor, grant.policy_id)
    }
    const { created, setup } = transaction(db, () => {
      const user = insertUser(db, { name: data.name })
      if (grant) {
        addGrant(actor, user, grant)
      }
      return { created: user, setup: issueSetup(db, user.id) }
    })
    return c.json({ user: { id: created.id, name: created.name }, setup: setupJson(setup) }, 201)
  })

  // A new one-time link for choosing a password. It signs the person out and clears their old
  // password, so it doubles as "lock this account" if a password may have leaked.
  router.post('/:id/setup', issuesTokens, (c) => {
    const user = requireTarget(c)
    if (user.is_root) {
      throw new AppError(
        400,
        "The main account can't be sent a password link. Change its password with its own Password button instead",
      )
    }
    const setup = issueSetup(db, user.id)
    return c.json({ user: { id: user.id, name: user.name }, setup: setupJson(setup) })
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
    trashUser(db, user.id, c.get('user').id)
    return c.json({ message: 'Person moved to the trash' })
  })

  router.get('/trash', requireRoot(), (c) => c.json({ users: listTrashedUsers(db) }))

  const trashedId = (c: AppContext): number => {
    const id = parseId(c, 'Person not found')
    if (!isTrashedUser(db, id)) {
      throw new AppError(404, 'Person not found in the trash')
    }
    return id
  }

  router.post('/:id/restore', requireRoot(), (c) => {
    const id = trashedId(c)
    restoreUser(db, id)
    return c.json({ message: 'Person restored' })
  })

  router.delete('/:id/forever', requireRoot(), (c) => {
    const id = trashedId(c)
    const owned = countEventsOwnedBy(db, id, true)
    if (owned > 0) {
      throw new AppError(
        409,
        `They still own ${owned} event${owned === 1 ? '' : 's'}, counting the trash. Delete those for good first.`,
      )
    }
    deleteUser(db, id)
    return c.json({ message: 'Person deleted for good' })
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
