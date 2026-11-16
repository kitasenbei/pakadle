import { Hono } from 'hono'
import { z } from 'zod'
import type { Db } from '../db'
import { AppError } from '../errors'
import { type AppContext, type AppEnv, parseBody, parseId, requireGlobal } from '../http'
import { LIMITS } from '../limits'
import {
  countGrantsOfPolicy,
  deletePolicy,
  findPolicyByName,
  getPolicy,
  grantablePermissions,
  grantablePolicies,
  insertPolicy,
  updatePolicy,
} from '../store/access'
import type { Permission, Policy, User } from '../types'

const policySchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.round_name_length),
  permissions: z.array(z.string()).max(64),
})

export function policyRoutes(db: Db): Hono<AppEnv> {
  const router = new Hono<AppEnv>()
  const managesPolicies = requireGlobal(db, 'policies.manage')

  const requireVisible = (c: AppContext): Policy => {
    const id = parseId(c, 'Policy not found')
    const policy = grantablePolicies(db, c.get('user')).find((candidate) => candidate.id === id)
    if (!policy) {
      throw new AppError(404, 'Policy not found')
    }
    return policy
  }

  const requireEditable = (c: AppContext): Policy => {
    const policy = requireVisible(c)
    if (policy.is_locked) {
      throw new AppError(400, `The ${policy.name} policy is built in and cannot be changed`)
    }
    return policy
  }

  const requireFreeName = (name: string, exceptId: number | null): void => {
    const existing = findPolicyByName(db, name)
    if (existing && existing.id !== exceptId) {
      throw new AppError(409, 'That name is already taken')
    }
  }

  const grantableOnly = (actor: User, submitted: string[]): Permission[] => {
    const grantable = grantablePermissions(db, actor)
    const chosen = grantable.filter((permission) => submitted.includes(permission))
    if (chosen.length !== new Set(submitted).size) {
      throw new AppError(400, 'Unknown permission')
    }
    return chosen
  }

  router.get('/', requireGlobal(db, 'people.manage', 'policies.manage'), (c) =>
    c.json({ policies: grantablePolicies(db, c.get('user')) }),
  )

  router.post('/', managesPolicies, async (c) => {
    const data = await parseBody(c, policySchema)
    const permissions = grantableOnly(c.get('user'), data.permissions)
    requireFreeName(data.name, null)
    return c.json(insertPolicy(db, { name: data.name, permissions }), 201)
  })

  router.put('/:id', managesPolicies, async (c) => {
    const policy = requireEditable(c)
    const data = await parseBody(c, policySchema.partial())
    const permissions = data.permissions === undefined ? undefined : grantableOnly(c.get('user'), data.permissions)
    if (data.name !== undefined && data.name !== policy.name) {
      if (policy.is_builtin) {
        throw new AppError(400, `The ${policy.name} policy is built in and keeps its name`)
      }
      requireFreeName(data.name, policy.id)
    }
    updatePolicy(db, policy.id, { name: data.name, permissions })
    return c.json(getPolicy(db, policy.id))
  })

  router.delete('/:id', managesPolicies, (c) => {
    const policy = requireEditable(c)
    if (policy.is_builtin) {
      throw new AppError(400, `The ${policy.name} policy is built in and cannot be deleted`)
    }
    const used = countGrantsOfPolicy(db, policy.id)
    if (used > 0) {
      throw new AppError(409, `${policy.name} is still given to ${used} ${used === 1 ? 'person' : 'people'}`)
    }
    deletePolicy(db, policy.id)
    return c.json({ message: 'Policy deleted' })
  })

  return router
}
