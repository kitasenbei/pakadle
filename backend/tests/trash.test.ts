import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Hono } from 'hono'
import type { AppEnv } from '../src/http'
import type { Policy } from '../src/types'
import { PASSWORD, call, createAccount, setup } from './helpers'

async function policyId(app: Hono<AppEnv>, name: string): Promise<number> {
  const listed = await call<{ policies: Policy[] }>(app, 'GET', '/policies')
  const policy = listed.body.policies.find((candidate) => candidate.name === name)
  assert.ok(policy, `${name} exists`)
  return policy.id
}

async function login(app: Hono<AppEnv>, handle: string): Promise<number> {
  const response = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handle, password: PASSWORD }),
  })
  return response.status
}

test('a deleted event waits in the main account’s trash until restored', async () => {
  const { app } = setup(0)
  const olga = await createAccount(app, { name: 'Olga' })
  await createAccount(app, { name: 'Rex' })
  const asOlga = <T>(method: string, path: string, body?: unknown) => call<T>(app, method, path, body, olga.body.token)
  const hers = (await asOlga<{ id: number }>('POST', '/events', { name: 'Hers' })).body.id
  assert.equal((await asOlga('POST', `/events/${hers}/referees`, { name: 'Rex' })).status, 201)

  assert.equal((await asOlga('DELETE', `/events/${hers}`)).status, 200)
  assert.equal((await asOlga('GET', `/events/${hers}`)).status, 404)
  const everyone = await call<{ events: Array<{ id: number }> }>(app, 'GET', '/events')
  assert.ok(!everyone.body.events.some((event) => event.id === hers), 'gone from every list, the owner’s too')

  assert.equal((await asOlga('GET', '/events/trash')).status, 404, 'only the main account sees the trash')
  assert.equal((await asOlga('POST', `/events/${hers}/restore`)).status, 404)
  const trash = await call<{
    events: Array<{ id: number; name: string; owner_name: string; deleted_by_name: string }>
  }>(app, 'GET', '/events/trash')
  assert.deepEqual(
    trash.body.events.map((event) => [event.id, event.name, event.owner_name, event.deleted_by_name]),
    [[hers, 'Hers', 'Olga', 'Olga']],
  )

  assert.equal((await call(app, 'POST', `/events/${hers}/restore`)).status, 200)
  assert.equal((await asOlga('GET', `/events/${hers}`)).status, 200)
  const referees = await asOlga<{ referees: Array<{ name: string }> }>('GET', `/events/${hers}/referees`)
  assert.deepEqual(
    referees.body.referees.map((referee) => referee.name),
    ['Rex'],
    'it comes back with its referees',
  )
})

test('Pakadle Moderation onboards people and steps into any event, within limits', async () => {
  const { app } = setup(0)
  const moderation = await policyId(app, 'Pakadle Moderation')
  const mo = await createAccount(app, { name: 'Mo', grant: { policy_id: moderation, scope: 'all' } })
  assert.equal(mo.status, 201)
  const asMo = <T>(method: string, path: string, body?: unknown) => call<T>(app, method, path, body, mo.body.token)

  const made = await asMo<{ user: { id: number } }>('POST', '/users', { name: 'Newbie' })
  assert.equal(made.status, 201, 'moderators create accounts')
  const people = await asMo<{ users: Array<{ name: string; grants: Array<{ policy_name: string; scope: string }> }> }>(
    'GET',
    '/users',
  )
  assert.deepEqual(
    people.body.users.find((person) => person.name === 'Newbie')?.grants.map((grant) => grant.policy_name),
    ['Organizer'],
    'and the new account can organize its own events',
  )

  const other = await createAccount(app, { name: 'Other mod', grant: { policy_id: moderation, scope: 'all' } })
  assert.equal(
    (await asMo('POST', '/users', { name: 'Third', grant: { policy_id: moderation, scope: 'all' } })).status,
    400,
    'only the owner hands out moderation',
  )
  assert.equal((await asMo('POST', `/users/${other.body.user.id}/setup`)).status, 404, 'no taking over a peer')
  assert.equal((await asMo('POST', '/users/1/setup')).status, 404, 'or the main account')

  const hers = (await createAccount(app, { name: 'Olga' })).body.token
  const event = (await call<{ id: number }>(app, 'POST', '/events', { name: 'Hers' }, hers)).body.id
  assert.equal((await asMo('PUT', `/events/${event}`, { name: 'Renamed' })).status, 200, 'steps into any event')
  assert.equal((await asMo('DELETE', `/events/${event}`)).status, 200)
  const trash = await call<{ events: Array<{ deleted_by_name: string }> }>(app, 'GET', '/events/trash')
  assert.deepEqual(
    trash.body.events.map((entry) => entry.deleted_by_name),
    ['Mo'],
  )
})

test('a deleted account cannot sign in or be added, keeps its handle, and comes back whole', async () => {
  const { app } = setup(0)
  const rex = await createAccount(app, { name: 'Rex' })
  const olga = await createAccount(app, { name: 'Olga' })
  const hers = (await call<{ id: number }>(app, 'POST', '/events', { name: 'Hers' }, olga.body.token)).body.id

  assert.equal((await call(app, 'DELETE', `/users/${rex.body.user.id}`)).status, 200)
  assert.equal((await call(app, 'GET', '/auth/me', undefined, rex.body.token)).status, 401, 'signed out at once')
  assert.equal(await login(app, 'Rex'), 401)
  assert.equal((await createAccount(app, { name: 'rex' })).status, 409, 'the handle stays taken')
  assert.equal((await call(app, 'POST', `/events/${hers}/referees`, { name: 'Rex' }, olga.body.token)).status, 404)
  const listed = await call<{ users: Array<{ name: string }> }>(app, 'GET', '/users')
  assert.ok(!listed.body.users.some((user) => user.name === 'Rex'))

  const trash = await call<{ users: Array<{ id: number; name: string }> }>(app, 'GET', '/users/trash')
  assert.deepEqual(
    trash.body.users.map((user) => user.name),
    ['Rex'],
  )
  assert.equal((await call(app, 'GET', '/users/trash', undefined, olga.body.token)).status, 404)

  assert.equal((await call(app, 'POST', `/users/${rex.body.user.id}/restore`)).status, 200)
  assert.equal(await login(app, 'Rex'), 200, 'with the password they had')
})

test('deleting for good waits until nothing in the trash still needs the account', async () => {
  const { app } = setup(0)
  const olga = await createAccount(app, { name: 'Olga' })
  const hers = (await call<{ id: number }>(app, 'POST', '/events', { name: 'Hers' }, olga.body.token)).body.id
  assert.equal((await call(app, 'DELETE', `/events/${hers}`)).status, 200)
  assert.equal((await call(app, 'DELETE', `/users/${olga.body.user.id}`)).status, 200)

  assert.equal((await call(app, 'DELETE', `/users/${olga.body.user.id}/forever`)).status, 409)
  assert.equal((await call(app, 'DELETE', `/events/${hers}/forever`)).status, 200)
  assert.equal((await call(app, 'DELETE', `/users/${olga.body.user.id}/forever`)).status, 200)
  assert.equal((await createAccount(app, { name: 'Olga' })).status, 201, 'and then the handle is free again')
})
