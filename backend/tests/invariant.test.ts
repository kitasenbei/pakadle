import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Db } from '../src/db'
import { NON_DELEGABLE_PERMISSIONS, PERMISSIONS, type Permission } from '../src/types'
import { EVENT, TOKEN, call, setup } from './helpers'

function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

interface Account {
  id: number
  token: string
  root: boolean
}

function accessByUser(db: Db, scope: 'any' | 'all'): Map<number, Set<Permission>> {
  const rows = db
    .prepare(
      `SELECT g.user_id, pp.permission FROM grants g
      JOIN policy_permissions pp ON pp.policy_id = g.policy_id
      ${scope === 'all' ? "WHERE g.scope = 'all'" : ''}`,
    )
    .all()
  const result = new Map<number, Set<Permission>>()
  for (const row of rows) {
    const id = Number(row.user_id)
    result.set(id, (result.get(id) ?? new Set()).add(row.permission as Permission))
  }
  return result
}

function grantable(db: Db, account: Account): Set<Permission> {
  if (account.root) {
    return new Set(PERMISSIONS)
  }
  const held = accessByUser(db, 'all').get(account.id) ?? new Set<Permission>()
  return new Set([...held].filter((permission) => !NON_DELEGABLE_PERMISSIONS.includes(permission)))
}

const within = (inner: Iterable<Permission>, outer: Set<Permission>) => [...inner].every((item) => outer.has(item))

for (let seed = 1; seed <= 40; seed++) {
  test(`no sequence of operations lets anyone grant, alter or see beyond what they could grant (seed ${seed})`, async () => {
    const harness = setup(0)
    const next = random(seed)
    const pick = <T>(items: T[]): T => items[Math.floor(next() * items.length)] as T
    const subset = (): Permission[] => PERMISSIONS.filter(() => next() < 0.35)
    const root: Account = { id: 1, token: TOKEN, root: true }
    const accounts: Account[] = [root]
    const trail: string[] = []

    const policyIds = () =>
      harness.db
        .prepare('SELECT id FROM policies')
        .all()
        .map((row) => Number(row.id))
    const userIds = () =>
      harness.db
        .prepare('SELECT id FROM users')
        .all()
        .map((row) => Number(row.id))
    const policyPermissions = (id: number) =>
      new Set(
        harness.db
          .prepare('SELECT permission FROM policy_permissions WHERE policy_id = ?')
          .all(id)
          .map((row) => row.permission as Permission),
      )

    for (let step = 0; step < 70; step++) {
      const actor = step < 6 ? root : pick(accounts)
      const before = accessByUser(harness.db, 'any')
      const allowed = grantable(harness.db, actor)
      const targetId = pick(userIds())
      const targetAccess = before.get(targetId) ?? new Set<Permission>()
      const policyId = pick(policyIds())
      const grant = { policy_id: policyId, scope: pick(['all', 'own', 'event'] as const), event_id: EVENT }
      const kind = pick([
        'person',
        'person',
        'grant',
        'grant',
        'revoke',
        'token',
        'delete',
        'policy',
        'edit',
        'drop',
        'list',
      ])
      let touchesPerson = false
      let status = 0

      if (kind === 'person') {
        const response = await call<{ user: { id: number }; token: string }>(
          harness.app,
          'POST',
          '/users',
          next() < 0.7 ? { name: `p${step}`, grant } : { name: `p${step}` },
          actor.token,
        )
        status = response.status
        if (status === 201) {
          accounts.push({ id: response.body.user.id, token: response.body.token, root: false })
        }
      } else if (kind === 'grant') {
        touchesPerson = true
        status = (await call(harness.app, 'POST', `/users/${targetId}/grants`, grant, actor.token)).status
      } else if (kind === 'revoke') {
        touchesPerson = true
        const row = harness.db.prepare('SELECT id FROM grants WHERE user_id = ? LIMIT 1').get(targetId)
        status = (
          await call(harness.app, 'DELETE', `/users/${targetId}/grants/${Number(row?.id ?? 0)}`, undefined, actor.token)
        ).status
      } else if (kind === 'token') {
        touchesPerson = true
        const response = await call<{ token: string }>(
          harness.app,
          'POST',
          `/users/${targetId}/token`,
          undefined,
          actor.token,
        )
        status = response.status
        const account = accounts.find((entry) => entry.id === targetId)
        if (status === 200 && account) {
          account.token = response.body.token
        }
      } else if (kind === 'delete') {
        touchesPerson = true
        status = (await call(harness.app, 'DELETE', `/users/${targetId}`, undefined, actor.token)).status
        if (status === 200) {
          accounts.splice(
            accounts.findIndex((entry) => entry.id === targetId),
            1,
          )
        }
      } else if (kind === 'policy') {
        status = (
          await call(harness.app, 'POST', '/policies', { name: `policy${step}`, permissions: subset() }, actor.token)
        ).status
      } else if (kind === 'edit') {
        const existing = policyPermissions(policyId)
        status = (await call(harness.app, 'PUT', `/policies/${policyId}`, { permissions: subset() }, actor.token))
          .status
        if (status === 200 && !actor.root) {
          assert.ok(within(existing, allowed), `step ${step}: edited a policy holding more than the editor could grant`)
        }
      } else if (kind === 'drop') {
        status = (await call(harness.app, 'DELETE', `/policies/${policyId}`, undefined, actor.token)).status
      } else {
        const people = await call<{ users?: Array<{ id: number }> }>(
          harness.app,
          'GET',
          '/users',
          undefined,
          actor.token,
        )
        const listed = await call<{ policies?: Array<{ permissions: Permission[] }> }>(
          harness.app,
          'GET',
          '/policies',
          undefined,
          actor.token,
        )
        const meta = await call<{ permissions: Array<{ id: Permission }> }>(
          harness.app,
          'GET',
          '/meta',
          undefined,
          actor.token,
        )
        status = people.status
        if (!actor.root) {
          for (const entry of people.body.users ?? []) {
            const access = before.get(entry.id) ?? new Set<Permission>()
            assert.ok(
              entry.id === actor.id || (entry.id !== root.id && within(access, allowed)),
              `step ${step}: listed a person out of reach`,
            )
          }
          for (const policy of listed.body.policies ?? []) {
            assert.ok(within(policy.permissions, allowed), `step ${step}: listed a policy out of reach`)
          }
          assert.ok(
            within(
              meta.body.permissions.map((entry) => entry.id),
              allowed,
            ),
            `step ${step}: catalogue shows more than grantable`,
          )
        }
      }

      trail.push(`${step}: ${actor.root ? 'root' : `user ${actor.id}`} ${kind} -> ${status}`)
      const succeeded = status >= 200 && status < 300
      const after = accessByUser(harness.db, 'any')
      const context = () => `seed ${seed}\\n${trail.slice(-8).join('\\n')}`

      if (succeeded && !actor.root) {
        if (touchesPerson) {
          assert.ok(
            targetId !== root.id && within(targetAccess, allowed),
            `acted on a person out of reach\\n${context()}`,
          )
        }
        for (const id of new Set([...before.keys(), ...after.keys()])) {
          const gained = [...(after.get(id) ?? [])].filter(
            (permission) => !(before.get(id) ?? new Set()).has(permission),
          )
          assert.ok(
            within(gained, allowed),
            `user ${id} gained ${gained.join(', ')} beyond the actor's grantable set\\n${context()}`,
          )
        }
      }
      if (!succeeded) {
        assert.deepEqual(
          [...after].map(([id, set]) => [id, [...set].sort()]).sort(),
          [...before].map(([id, set]) => [id, [...set].sort()]).sort(),
          `a refused operation changed someone's access\\n${context()}`,
        )
      }
      assert.ok(within(PERMISSIONS, after.get(root.id) ?? new Set()), `the main account lost access\\n${context()}`)
    }
  })
}
