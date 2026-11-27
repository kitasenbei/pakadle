import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Hono } from 'hono'
import type { AppEnv } from '../src/http'
import type { Policy } from '../src/types'
import { EVENT, PASSWORD, call, createAccount, setup } from './helpers'

interface Created {
  invite: { id: number; code: string; expires_at: string }
}

async function join(app: Hono<AppEnv>, code: string, handle: string) {
  const response = await app.request('/api/auth/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, handle, password: PASSWORD }),
  })
  const session = /pm_session=([^;]+)/.exec(response.headers.get('set-cookie') ?? '')?.[1] ?? ''
  return { status: response.status, session, body: (await response.json()) as { user?: { id: number } } }
}

async function policyId(app: Hono<AppEnv>, name: string): Promise<number> {
  const listed = await call<{ policies: Policy[] }>(app, 'GET', '/policies')
  return listed.body.policies.find((policy) => policy.name === name)?.id ?? 0
}

test('an invite becomes an account with the handle and password the person picks', async () => {
  const { app } = setup(0)
  const created = await call<Created>(app, 'POST', '/users/invites', {})
  assert.equal(created.status, 201)
  const code = created.body.invite.code

  const shown = await app.request(`/api/auth/invites/${code}`)
  assert.equal(shown.status, 200)

  assert.equal((await join(app, code, 'Main Account')).status, 409, 'taken handles are refused')
  const joined = await join(app, code, 'Dog')
  assert.equal(joined.status, 201)
  const me = await call<{ name: string }>(app, 'GET', '/auth/me', undefined, joined.session)
  assert.equal(me.body.name, 'Dog', 'and they are signed in')

  const own = await call<{ id: number }>(app, 'POST', '/events', { name: 'Mine' }, joined.session)
  assert.equal(own.status, 201, 'by default the account organizes its own events')

  assert.equal((await join(app, code, 'Cat')).status, 404, 'an invite works once')
  assert.equal((await app.request(`/api/auth/invites/${code}`)).status, 404)
  const pending = await call<{ invites: unknown[] }>(app, 'GET', '/users/invites')
  assert.deepEqual(pending.body.invites, [], 'used invites are no longer pending')
})

test('an invite carries the access it was made with, or none', async () => {
  const { app } = setup(0)
  const referee = await policyId(app, 'Referee')
  const scoped = await call<Created>(app, 'POST', '/users/invites', {
    grant: { policy_id: referee, scope: 'event', event_id: EVENT },
  })
  const ref = await join(app, scoped.body.invite.code, 'Ref')
  const events = await call<{ events: Array<{ id: number; permissions: string[] }> }>(
    app,
    'GET',
    '/events',
    undefined,
    ref.session,
  )
  assert.deepEqual(
    events.body.events.map((event) => [event.id, event.permissions]),
    [[EVENT, ['events.view', 'matches.score']]],
  )

  const bare = await call<Created>(app, 'POST', '/users/invites', { grant: null })
  const nobody = await join(app, bare.body.invite.code, 'Nobody')
  assert.equal((await call(app, 'POST', '/events', { name: 'x' }, nobody.session)).status, 403)
})

test('only people who may create accounts invite, and they see and revoke their own invites', async () => {
  const { app } = setup(0)
  const moderation = await policyId(app, 'Pakadle Moderation')
  const mo = await createAccount(app, { name: 'Mo', grant: { policy_id: moderation, scope: 'all' } })
  const olga = await createAccount(app, { name: 'Olga' })

  assert.equal((await call(app, 'POST', '/users/invites', {}, olga.body.token)).status, 403)
  const owners = await call<Created>(app, 'POST', '/users/invites', {})
  const mine = await call<Created>(app, 'POST', '/users/invites', {}, mo.body.token)
  assert.equal(mine.status, 201)
  assert.equal(
    (await call(app, 'POST', '/users/invites', { grant: { policy_id: moderation, scope: 'all' } }, mo.body.token))
      .status,
    400,
    'no inviting new moderators',
  )

  const moSees = await call<{ invites: Array<{ id: number }> }>(app, 'GET', '/users/invites', undefined, mo.body.token)
  assert.deepEqual(
    moSees.body.invites.map((invite) => invite.id),
    [mine.body.invite.id],
  )
  const ownerSees = await call<{ invites: Array<{ id: number; created_by_name: string }> }>(
    app,
    'GET',
    '/users/invites',
  )
  assert.deepEqual(
    ownerSees.body.invites.map((invite) => invite.created_by_name),
    ['Mo', 'Main account'],
  )

  assert.equal(
    (await call(app, 'DELETE', `/users/invites/${owners.body.invite.id}`, undefined, mo.body.token)).status,
    404,
  )
  assert.equal(
    (await call(app, 'DELETE', `/users/invites/${mine.body.invite.id}`, undefined, mo.body.token)).status,
    200,
  )
  assert.equal((await join(app, mine.body.invite.code, 'Late')).status, 404, 'a revoked invite no longer works')
})

test('moving someone to the trash voids their unused invites', async () => {
  const { app } = setup(0)
  const moderation = await policyId(app, 'Pakadle Moderation')
  const mo = await createAccount(app, { name: 'Mo', grant: { policy_id: moderation, scope: 'all' } })
  const pending = await call<Created>(app, 'POST', '/users/invites', {}, mo.body.token)
  assert.equal((await call(app, 'DELETE', `/users/${mo.body.user.id}`)).status, 200)
  assert.equal((await join(app, pending.body.invite.code, 'Late')).status, 404)
})

test('handles can be fixed by whoever manages the person, and the owner can rename themselves', async () => {
  const { app } = setup(0)
  const olga = await createAccount(app, { name: 'Olga' })
  await createAccount(app, { name: 'Rex' })

  assert.equal((await call(app, 'PUT', `/users/${olga.body.user.id}`, { name: 'rex' })).status, 409)
  assert.equal((await call(app, 'PUT', `/users/${olga.body.user.id}`, { name: 'OLGA' })).status, 200, 'case only')
  assert.equal((await call(app, 'PUT', `/users/${olga.body.user.id}`, { name: 'Olga S.' })).status, 200)
  assert.equal((await call(app, 'PUT', '/users/1', { name: 'kitasenbei' })).status, 200)
  const me = await call<{ name: string }>(app, 'GET', '/auth/me')
  assert.equal(me.body.name, 'kitasenbei')
  assert.equal((await call(app, 'PUT', '/users/1', { name: 'Taken over' }, olga.body.token)).status, 403)
})

test('an ambassador invites organizers of their own events, and nothing more', async () => {
  const { app } = setup(0)
  const ambassador = await policyId(app, 'Pakadle Ambassador')
  const moderation = await policyId(app, 'Pakadle Moderation')
  const amber = await createAccount(app, { name: 'Amber', grant: { policy_id: ambassador, scope: 'own' } })
  const asAmber = <T>(method: string, path: string, body?: unknown) =>
    call<T>(app, method, path, body, amber.body.token)

  const created = await asAmber<Created>('POST', '/users/invites', {})
  assert.equal(created.status, 201)
  const joined = await join(app, created.body.invite.code, 'Newcomer')
  const own = await call<{ id: number }>(app, 'POST', '/events', { name: 'Their first' }, joined.session)
  assert.equal(own.status, 201, 'the newcomer organizes their own events')
  assert.equal((await call(app, 'GET', `/events/${EVENT}`, undefined, joined.session)).status, 404, 'and only those')

  for (const grant of [{ policy_id: moderation, scope: 'all' }, { policy_id: ambassador, scope: 'own' }, null]) {
    assert.equal((await asAmber('POST', '/users/invites', { grant })).status, 403, 'no other access in an invite')
  }
  assert.equal((await asAmber('POST', '/users', { name: 'Direct' })).status, 403, 'no accounts without an invite')
  assert.equal((await asAmber('GET', '/users')).status, 403, 'no list of people')

  const owners = await call<Created>(app, 'POST', '/users/invites', {})
  const mine = await asAmber<{ invites: Array<{ id: number }> }>('GET', '/users/invites')
  assert.ok(!mine.body.invites.some((invite) => invite.id === owners.body.invite.id), 'only their own invites')
  assert.equal((await asAmber('DELETE', `/users/invites/${owners.body.invite.id}`)).status, 404)

  assert.equal((await asAmber('POST', '/events', { name: 'Amber cup' })).status, 201, 'they can run events too')
  assert.equal((await asAmber('GET', `/events/${EVENT}`)).status, 404, 'but not see anyone else’s')

  const organizer = await createAccount(app, { name: 'Olga' })
  assert.equal(
    (await call(app, 'POST', '/users/invites', {}, organizer.body.token)).status,
    403,
    'organizers do not invite',
  )

  // Only the main account makes ambassadors: not moderators, not ambassadors.
  const mo = await createAccount(app, { name: 'Mo', grant: { policy_id: moderation, scope: 'all' } })
  const target = organizer.body.user.id
  const grant = { policy_id: ambassador, scope: 'own' }
  assert.equal((await call(app, 'POST', `/users/${target}/grants`, grant, mo.body.token)).status, 400)
  assert.equal((await call(app, 'POST', '/users/invites', { grant }, mo.body.token)).status, 400)
  assert.equal((await call(app, 'POST', `/users/${target}/grants`, grant)).status, 201, 'the main account can')
})
