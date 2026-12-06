import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { SCHEMA_VERSION, openDatabase, schemaVersion } from '../src/db'
import { createSite } from '../src/site'
import { insertEvent } from '../src/store/events'
import type { User } from '../src/types'
import type { Hono } from 'hono'
import type { AppEnv } from '../src/http'
import type { Policy } from '../src/types'
import { EVENT, TOKEN, allMatches, call, createAccount, generate, resetAccount, seated, setup } from './helpers'
import type { Account } from './helpers'

type Issued = Account

async function policies(app: Hono<AppEnv>): Promise<Record<string, Policy>> {
  const response = await call<{ policies: Policy[] }>(app, 'GET', '/policies')
  return Object.fromEntries(response.body.policies.map((policy) => [policy.name, policy]))
}

async function person(app: Hono<AppEnv>, name: string, grant?: unknown): Promise<Issued> {
  const response = await createAccount(app, grant ? { name, grant } : { name })
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return response.body
}

test('every endpoint needs a valid token', async () => {
  const harness = setup(2)
  assert.equal((await call(harness.app, 'GET', '/events', undefined, null)).status, 401)
  assert.equal((await call(harness.app, 'GET', '/meta', undefined, 'nope')).status, 401)
  const me = await call<User & { permissions: string[]; is_owner: boolean }>(harness.app, 'GET', '/auth/me')
  assert.equal(me.status, 200)
  assert.deepEqual([me.body.name, me.body.is_root, me.body.is_owner], ['Main account', true, true])
  assert.deepEqual(me.body.permissions, [
    'events.create',
    'people.manage',
    'tokens.issue',
    'organizers.invite',
    'policies.manage',
  ])
})

test('an administrator issues tokens and organizers only see their own events', async () => {
  const harness = setup(2)
  const issued = await createAccount(harness.app, { name: 'Olga' })
  assert.equal(issued.status, 201)
  const olga = issued.body.token
  const people = await call<{ users: Array<{ name: string; grants: Array<{ policy_name: string; scope: string }> }> }>(
    harness.app,
    'GET',
    '/users',
  )
  assert.deepEqual(
    people.body.users.map((person) => [
      person.name,
      person.grants.map((grant) => `${grant.policy_name}/${grant.scope}`),
    ]),
    [
      ['Main account', ['Owner/all']],
      ['Olga', ['Organizer/own']],
    ],
  )

  assert.equal((await call(harness.app, 'GET', '/users', undefined, olga)).status, 403)
  assert.deepEqual((await call<{ total: number }>(harness.app, 'GET', '/events', undefined, olga)).body.total, 0)
  assert.equal((await call(harness.app, 'GET', `/events/${EVENT}`, undefined, olga)).status, 404)
  assert.equal((await call(harness.app, 'GET', `/events/${EVENT}/stages`, undefined, olga)).status, 404)

  await generate(harness.app)
  const match = allMatches(harness.db)[0]!
  assert.equal((await call(harness.app, 'PUT', `/matches/${match.id}`, { round_name: 'x' }, olga)).status, 404)
  assert.equal((await call(harness.app, 'GET', `/stages/${match.stage_id}/matches`, undefined, olga)).status, 404)
  assert.equal((await call(harness.app, 'DELETE', '/participants/1', undefined, olga)).status, 404)

  const own = await call<{ id: number; owner_id: number }>(harness.app, 'POST', '/events', { name: 'Hers' }, olga)
  assert.equal(own.status, 201)
  assert.equal(own.body.owner_id, issued.body.user.id)
  const hers = await call<{ events: Array<{ name: string }> }>(harness.app, 'GET', '/events', undefined, olga)
  assert.deepEqual(
    hers.body.events.map((event) => event.name),
    ['Hers'],
  )
  const all = await call<{ events: Array<{ name: string; owner_name: string }> }>(harness.app, 'GET', '/events')
  assert.deepEqual(
    all.body.events.map((event) => [event.name, event.owner_name]),
    [
      ['Hers', 'Olga'],
      ['Test event', 'Main account'],
    ],
  )
})

test('tokens can be reissued and people removed, within limits', async () => {
  const harness = setup(0)
  const administrator = (await policies(harness.app)).Administrator!
  const issued = await createAccount(harness.app, {
    name: 'Omar',
    grant: { policy_id: administrator.id, scope: 'all' },
  })
  const id = issued.body.user.id
  const reissued = await resetAccount(harness.app, id)
  assert.equal(reissued.status, 200)
  assert.equal((await call(harness.app, 'GET', '/auth/me', undefined, issued.body.token)).status, 401)
  assert.equal((await call(harness.app, 'GET', '/auth/me', undefined, reissued.body.token)).status, 200)

  insertEvent(harness.db, { owner_id: id, name: 'Owned' })
  assert.equal((await call(harness.app, 'DELETE', `/users/${id}`)).status, 409)
  assert.equal((await call(harness.app, 'DELETE', `/users/${id}`, undefined, reissued.body.token)).status, 404)

  const root = (await call<User>(harness.app, 'GET', '/auth/me')).body
  assert.equal((await call(harness.app, 'DELETE', `/users/${root.id}`)).status, 400)
  assert.equal((await call(harness.app, 'POST', `/users/${root.id}/setup`)).status, 400)
  assert.equal(
    (await call(harness.app, 'POST', `/users/${root.id}/grants`, { policy_id: administrator.id, scope: 'all' })).status,
    400,
  )

  const spare = await createAccount(harness.app, { name: 'Spare' })
  assert.equal((await call(harness.app, 'DELETE', `/users/${spare.body.user.id}`)).status, 200)
  assert.equal((await call(harness.app, 'GET', '/auth/me', undefined, spare.body.token)).status, 401)
})

test('events keep their participants and stages separate, and deleting one for good removes everything in it', async () => {
  const harness = setup(4)
  const second = (await call<{ id: number }>(harness.app, 'POST', '/events', { name: 'Second' })).body.id
  for (let index = 1; index <= 8; index++) {
    await call(harness.app, 'POST', `/events/${second}/participants`, { name: `other${index}` })
  }
  await generate(harness.app)
  await generate(harness.app, 'single_elimination', {}, second)
  assert.equal(allMatches(harness.db, EVENT).length, 6)
  assert.equal(allMatches(harness.db, second).length, 7)

  await generate(harness.app, 'double_elimination', {}, second)
  assert.equal(allMatches(harness.db, EVENT).length, 6)
  assert.equal(allMatches(harness.db, second).length, 14)

  assert.equal((await call(harness.app, 'DELETE', `/events/${second}`)).status, 200)
  assert.equal((await call(harness.app, 'GET', `/events/${second}/stages`)).status, 404)
  assert.equal(allMatches(harness.db, second).length, 14, 'in the trash, nothing is lost yet')
  assert.equal((await call(harness.app, 'DELETE', `/events/${second}/forever`)).status, 200)
  assert.equal(allMatches(harness.db, second).length, 0)
  assert.equal((await call(harness.app, 'POST', '/events', { name: '  ' })).status, 400)
})

test('an event background image can be uploaded, read back and removed', async () => {
  const harness = setup(0)
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
  const headers = { Authorization: `Bearer ${TOKEN}` }
  const path = `/api/events/${EVENT}/background`

  assert.equal((await harness.app.request(path, { headers })).status, 404)
  assert.equal((await harness.app.request(path, { method: 'PUT', headers, body: 'not an image' })).status, 415)
  const uploaded = await harness.app.request(path, { method: 'PUT', headers, body: png })
  assert.equal(((await uploaded.json()) as { has_background: boolean }).has_background, true)

  const read = await harness.app.request(path, { headers })
  assert.equal(read.headers.get('content-type'), 'image/png')
  assert.deepEqual(new Uint8Array(await read.arrayBuffer()), png)
  assert.equal((await harness.app.request(path)).status, 401)

  const removed = await harness.app.request(path, { method: 'DELETE', headers })
  assert.equal(((await removed.json()) as { has_background: boolean }).has_background, false)
})

test('the meta endpoint describes formats, statuses and limits', async () => {
  const harness = setup(0)
  const meta = await call<{
    formats: Array<{ id: string; options: Array<{ key: string }> }>
    statuses: Array<{ id: string; finished: boolean }>
    limits: { slots_per_match: number }
  }>(harness.app, 'GET', '/meta')
  assert.deepEqual(
    meta.body.formats.map((format) => [format.id, format.options.map((option) => option.key)]),
    [
      ['double_elimination', []],
      ['single_elimination', []],
      ['free_for_all', ['sides', 'advance']],
    ],
  )
  assert.deepEqual(
    meta.body.statuses.filter((status) => status.finished).map((status) => status.id),
    ['completed', 'cancelled', 'forfeit'],
  )
  assert.ok(meta.body.limits.slots_per_match >= 2)
})

test('the schema is versioned and reopening a database does not rebuild it', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'pakadle-')), 'test.db')
  const first = openDatabase(path)
  assert.equal(schemaVersion(first), SCHEMA_VERSION)
  first.$client.prepare("INSERT INTO users (name, token_hash) VALUES ('kept', 'hash')").run()
  first.$client.close()

  const second = openDatabase(path)
  assert.equal(schemaVersion(second), SCHEMA_VERSION)
  assert.equal(second.$client.prepare('SELECT COUNT(*) AS total FROM users').get()?.total, 1)
  second.$client.close()
})

test('a policy granted on one event opens only that event, and only for what the policy allows', async () => {
  const harness = setup(4)
  const other = (await call<{ id: number }>(harness.app, 'POST', '/events', { name: 'Other' })).body.id
  await generate(harness.app)
  const referee = (await policies(harness.app)).Referee!
  const sam = (await person(harness.app, 'Sam', { policy_id: referee.id, scope: 'event', event_id: EVENT })).token
  const as = (method: string, path: string, body?: unknown) => call<never>(harness.app, method, path, body, sam)

  const visible = await call<{ events: Array<{ id: number; permissions: string[] }> }>(
    harness.app,
    'GET',
    '/events',
    undefined,
    sam,
  )
  assert.deepEqual(
    visible.body.events.map((event) => [event.id, event.permissions]),
    [[EVENT, ['events.view', 'matches.score']]],
  )
  assert.equal((await as('GET', `/events/${other}`)).status, 404)
  assert.equal((await as('POST', '/events', { name: 'Mine' })).status, 403)
  assert.equal((await as('GET', '/users')).status, 403)

  const match = allMatches(harness.db)[0]!
  assert.equal(
    await call(harness.app, 'PUT', `/matches/${match.id}`, { slots: [{ slot: 0, score: 2 }] }, sam).then(
      (x) => x.status,
    ),
    200,
  )
  assert.equal(
    (await as('PUT', `/matches/${match.id}`, { match_status: 'completed', slots: [{ slot: 0, placing: 1 }] })).status,
    200,
  )
  assert.equal(
    (await as('PUT', `/matches/${match.id}`, { slots: [{ slot: 0, participant_id: seated(match)[1] }] })).status,
    403,
  )
  assert.equal((await as('PUT', `/matches/${match.id}`, { slot_count: 3 })).status, 403)
  assert.equal((await as('POST', `/events/${EVENT}/stages/generate`, { format: 'single_elimination' })).status, 403)
  assert.equal((await as('POST', `/events/${EVENT}/participants`, { name: 'x' })).status, 403)
  assert.equal((await as('PUT', `/events/${EVENT}`, { name: 'x' })).status, 403)
  assert.equal((await as('DELETE', `/events/${EVENT}`)).status, 403)
})

test('policies can be created, changed and removed, and take effect at once', async () => {
  const harness = setup(4)
  await generate(harness.app)
  const created = await call<Policy>(harness.app, 'POST', '/policies', {
    name: 'Registrar',
    permissions: ['events.view', 'participants.manage'],
  })
  assert.equal(created.status, 201)
  const rita = await person(harness.app, 'Rita', { policy_id: created.body.id, scope: 'all' })
  const as = (method: string, path: string, body?: unknown) => call<never>(harness.app, method, path, body, rita.token)
  const match = allMatches(harness.db)[0]!

  assert.equal((await as('POST', `/events/${EVENT}/participants`, { name: 'late' })).status, 201)
  assert.equal(await finishAs(harness.app, match.id, rita.token), 403)

  const changed = await call(harness.app, 'PUT', `/policies/${created.body.id}`, {
    permissions: ['events.view', 'participants.manage', 'matches.score'],
  })
  assert.equal(changed.status, 200)
  assert.equal(await finishAs(harness.app, match.id, rita.token), 200)

  assert.equal((await call(harness.app, 'POST', '/policies', { name: 'Registrar', permissions: [] })).status, 409)
  assert.equal((await call(harness.app, 'DELETE', `/policies/${created.body.id}`)).status, 409)
  const people = await call<{ users: Array<{ id: number; grants: Array<{ id: number }> }> }>(
    harness.app,
    'GET',
    '/users',
  )
  const grant = people.body.users.find((entry) => entry.id === rita.user.id)!.grants[0]!
  assert.equal((await call(harness.app, 'DELETE', `/users/${rita.user.id}/grants/${grant.id}`)).status, 200)
  assert.equal((await as('GET', '/events')).status, 200)
  assert.equal((await call<{ total: number }>(harness.app, 'GET', '/events', undefined, rita.token)).body.total, 0)
  assert.equal((await call(harness.app, 'DELETE', `/policies/${created.body.id}`)).status, 200)

  const owner = (await policies(harness.app)).Owner!
  assert.equal((await call(harness.app, 'PUT', `/policies/${owner.id}`, { permissions: [] })).status, 400)
  assert.equal((await call(harness.app, 'DELETE', `/policies/${owner.id}`)).status, 400)
})

test('the main account holds the Owner policy, and nobody can hand out more than they hold', async () => {
  const harness = setup(0)
  const all = await policies(harness.app)
  assert.equal(all.Owner!.is_builtin, true)
  assert.equal(all.Owner!.permissions.length, 12)
  assert.ok(!all.Administrator!.permissions.includes('tokens.issue'))
  assert.ok(!all.Administrator!.permissions.includes('policies.manage'))

  const adam = await person(harness.app, 'Adam', { policy_id: all.Administrator!.id, scope: 'all' })
  const olga = await person(harness.app, 'Olga')
  const as = (method: string, path: string, body?: unknown) => call<never>(harness.app, method, path, body, adam.token)

  assert.equal((await as('GET', '/users')).status, 200)
  assert.equal(
    (await call<{ is_owner: boolean }>(harness.app, 'GET', '/auth/me', undefined, adam.token)).body.is_owner,
    false,
  )
  assert.equal((await as('POST', '/users', { name: 'Nobody' })).status, 403)
  assert.equal((await as('POST', `/users/${olga.user.id}/setup`)).status, 403)
  assert.equal((await as('POST', '/policies', { name: 'Mine', permissions: ['events.view'] })).status, 403)
  const hidden = await as('POST', `/users/${olga.user.id}/grants`, { policy_id: all.Owner!.id, scope: 'all' })
  const missing = await as('POST', `/users/${olga.user.id}/grants`, { policy_id: 9999, scope: 'all' })
  assert.deepEqual([hidden.status, hidden.body], [missing.status, missing.body])
  assert.equal(hidden.status, 400)
  assert.equal(
    (await as('POST', `/users/${olga.user.id}/grants`, { policy_id: all.Viewer!.id, scope: 'all' })).status,
    201,
  )

  const people = await call<{ users: Array<{ is_root: boolean; id: number; grants: Array<{ id: number }> }> }>(
    harness.app,
    'GET',
    '/users',
  )
  const root = people.body.users.find((entry) => entry.is_root)!
  assert.equal((await call(harness.app, 'DELETE', `/users/${root.id}/grants/${root.grants[0]!.id}`)).status, 400)

  const desk = await call<Policy>(harness.app, 'POST', '/policies', {
    name: 'Token desk',
    permissions: ['people.manage', 'tokens.issue'],
  })
  const tess = await person(harness.app, 'Tess', { policy_id: desk.body.id, scope: 'all' })
  const asTess = <T>(method: string, path: string, body?: unknown) =>
    call<T>(harness.app, method, path, body, tess.token)

  assert.equal(
    (await asTess('POST', '/users', { name: 'Peer', grant: { policy_id: desk.body.id, scope: 'all' } })).status,
    400,
  )
  const blank = await asTess<Issued>('POST', '/users', { name: 'Blank' })
  assert.equal(blank.status, 201)
  assert.equal((await asTess('POST', `/users/${blank.body.user.id}/setup`)).status, 200)
  assert.equal((await asTess('POST', `/users/${adam.user.id}/setup`)).status, 404)
  assert.equal((await asTess('POST', `/users/${olga.user.id}/setup`)).status, 404)
  assert.equal((await asTess('DELETE', `/users/${adam.user.id}`)).status, 404)
})

test('peers cannot touch each other, and only the main account manages people managers', async () => {
  const harness = setup(0)
  const all = await policies(harness.app)
  const adam = await person(harness.app, 'Adam', { policy_id: all.Administrator!.id, scope: 'all' })
  const anna = await person(harness.app, 'Anna', { policy_id: all.Administrator!.id, scope: 'all' })
  const olga = await person(harness.app, 'Olga')
  const asAdam = <T>(method: string, path: string, body?: unknown) =>
    call<T>(harness.app, method, path, body, adam.token)

  const annaGrant = (
    await call<{ users: Array<{ id: number; grants: Array<{ id: number }> }> }>(harness.app, 'GET', '/users')
  ).body.users.find((entry) => entry.id === anna.user.id)!.grants[0]!

  assert.equal((await asAdam('DELETE', `/users/${anna.user.id}`)).status, 404)
  assert.equal((await asAdam('DELETE', `/users/${anna.user.id}/grants/${annaGrant.id}`)).status, 404)
  assert.equal(
    (await asAdam('POST', `/users/${anna.user.id}/grants`, { policy_id: all.Viewer!.id, scope: 'all' })).status,
    404,
  )
  assert.equal(
    (await asAdam('POST', `/users/${olga.user.id}/grants`, { policy_id: all.Administrator!.id, scope: 'all' })).status,
    400,
  )
  assert.equal((await asAdam('DELETE', `/users/${adam.user.id}`)).status, 404)

  assert.equal((await asAdam('DELETE', `/users/${olga.user.id}`)).status, 200)
  assert.equal((await call(harness.app, 'DELETE', `/users/${anna.user.id}`)).status, 200)
})

test('listings show only what the viewer could grant or act on', async () => {
  const harness = setup(0)
  const all = await policies(harness.app)
  const adam = await person(harness.app, 'Adam', { policy_id: all.Administrator!.id, scope: 'all' })
  await person(harness.app, 'Anna', { policy_id: all.Administrator!.id, scope: 'all' })
  await person(harness.app, 'Olga')
  const asAdam = <T>(method: string, path: string, body?: unknown) =>
    call<T>(harness.app, method, path, body, adam.token)

  const people = await asAdam<{ users: Array<{ name: string }>; total: number }>('GET', '/users')
  assert.deepEqual(
    people.body.users.map((entry) => entry.name),
    ['Adam', 'Olga'],
  )
  assert.equal(people.body.total, 2)

  const visible = await asAdam<{ policies: Policy[] }>('GET', '/policies')
  assert.deepEqual(
    visible.body.policies.map((policy) => policy.name),
    ['Referee', 'Organizer', 'Viewer'],
  )

  const meta = await asAdam<{ permissions: Array<{ id: string }> }>('GET', '/meta')
  const offered = meta.body.permissions.map((permission) => permission.id)
  for (const hidden of ['people.manage', 'tokens.issue', 'policies.manage']) {
    assert.ok(!offered.includes(hidden), hidden)
  }
  const others = people.body.users.filter((entry) => entry.name !== 'Adam')
  const everything = JSON.stringify([others, visible.body, meta.body])
  assert.ok(!/Owner|Administrator|Main account|Anna|tokens\.issue|policies\.manage|people\.manage/.test(everything))

  const olga = await person(harness.app, 'Olga 2')
  const referee = await call<{ permissions: unknown[] }>(harness.app, 'GET', '/meta', undefined, olga.token)
  assert.deepEqual(referee.body.permissions, [])
})

test('a policy editor cannot learn about or use permissions beyond their own', async () => {
  const harness = setup(0)
  const editor = await call<Policy>(harness.app, 'POST', '/policies', {
    name: 'Policy editor',
    permissions: ['events.view', 'policies.manage', 'people.manage'],
  })
  const eve = await person(harness.app, 'Eve', { policy_id: editor.body.id, scope: 'all' })
  const asEve = <T>(method: string, path: string, body?: unknown) => call<T>(harness.app, method, path, body, eve.token)
  const owner = (await policies(harness.app)).Owner!

  const unknown = await asEve<{ detail: string }>('POST', '/policies', { name: 'A', permissions: ['no.such.thing'] })
  const hidden = await asEve<{ detail: string }>('POST', '/policies', { name: 'B', permissions: ['tokens.issue'] })
  assert.deepEqual([hidden.status, hidden.body], [unknown.status, unknown.body])
  assert.ok(!/events\.|tokens\.|people\./.test(JSON.stringify(unknown.body)))

  assert.equal((await asEve('POST', '/policies', { name: 'Readers', permissions: ['events.view'] })).status, 201)
  assert.equal((await asEve('PUT', `/policies/${owner.id}`, { permissions: [] })).status, 404)
  assert.equal((await asEve('PUT', `/policies/${editor.body.id}`, { permissions: ['events.view'] })).status, 404)
  assert.equal((await asEve('DELETE', `/policies/${editor.body.id}`)).status, 404)
  assert.equal((await asEve('PUT', '/policies/9999', { permissions: [] })).status, 404)
})

test('access grants are validated', async () => {
  const harness = setup(0)
  const all = await policies(harness.app)
  const vera = await person(harness.app, 'Vera', { policy_id: all.Viewer!.id, scope: 'all' })
  const grant = (body: unknown) => call(harness.app, 'POST', `/users/${vera.user.id}/grants`, body)

  assert.equal((await grant({ policy_id: all.Viewer!.id, scope: 'all' })).status, 409)
  assert.equal((await grant({ policy_id: all.Referee!.id, scope: 'event' })).status, 400)
  assert.equal((await grant({ policy_id: all.Referee!.id, scope: 'event', event_id: 999 })).status, 400)
  assert.equal((await grant({ policy_id: 999, scope: 'all' })).status, 400)
  assert.equal((await grant({ policy_id: all.Referee!.id, scope: 'event', event_id: EVENT })).status, 201)

  assert.equal((await call(harness.app, 'POST', '/events', { name: 'x' }, vera.token)).status, 403)
  assert.equal((await call(harness.app, 'PUT', `/events/${EVENT}`, { name: 'x' }, vera.token)).status, 403)
  assert.equal((await call(harness.app, 'GET', `/events/${EVENT}`, undefined, vera.token)).status, 200)
})

async function finishAs(app: Hono<AppEnv>, matchId: number, token: string): Promise<number> {
  const response = await call(app, 'PUT', `/matches/${matchId}`, { slots: [{ slot: 0, score: 1 }] }, token)
  return response.status
}

test('a host adds an existing account as a referee by handle, and cannot create or reset accounts', async () => {
  const harness = setup(4)
  const olga = await person(harness.app, 'Olga')
  const hers = (await call<{ id: number }>(harness.app, 'POST', '/events', { name: 'Hers' }, olga.token)).body.id
  const asOlga = <T>(method: string, path: string, body?: unknown) =>
    call<T>(harness.app, method, path, body, olga.token)

  assert.equal((await asOlga('GET', '/policies')).status, 403)
  assert.equal((await asOlga('GET', '/users')).status, 403)
  assert.equal((await asOlga('POST', `/events/${EVENT}/referees`, { name: 'Olga' })).status, 404)
  assert.equal(
    (await asOlga('POST', `/events/${hers}/referees`, { name: 'Rex' })).status,
    404,
    'no account, no referee',
  )
  assert.equal((await asOlga('POST', `/events/${hers}/referees`, { name: 'Main account' })).status, 404)

  // Rex has an account the owner made, and no access of his own.
  const rex = await person(harness.app, 'Rex')
  const people = await call<{ users: Array<{ id: number; grants: Array<{ id: number }> }> }>(
    harness.app,
    'GET',
    '/users',
  )
  for (const grant of people.body.users.find((user) => user.id === rex.user.id)?.grants ?? []) {
    await call(harness.app, 'DELETE', `/users/${rex.user.id}/grants/${grant.id}`)
  }

  const added = await asOlga<{ user: { id: number; name: string } }>('POST', `/events/${hers}/referees`, {
    name: 'rex',
  })
  assert.equal(added.status, 201)
  assert.deepEqual(added.body, { user: { id: rex.user.id, name: 'Rex' } }, 'no token or link comes back')
  assert.equal((await asOlga('POST', `/events/${hers}/referees`, { name: 'Rex' })).status, 409)

  const asRex = <T>(method: string, path: string, body?: unknown) => call<T>(harness.app, method, path, body, rex.token)
  const visible = await asRex<{ events: Array<{ id: number; permissions: string[] }> }>('GET', '/events')
  assert.deepEqual(
    visible.body.events.map((event) => [event.id, event.permissions]),
    [[hers, ['events.view', 'matches.score']]],
  )
  assert.equal((await asRex('POST', '/events', { name: 'Mine' })).status, 403)
  assert.equal((await asRex('POST', `/events/${hers}/referees`, { name: 'Olga' })).status, 403)
  assert.equal((await asRex('POST', `/events/${hers}/participants`, { name: 'x' })).status, 403)

  const listed = await asOlga<{ referees: Array<{ id: number; name: string }> }>('GET', `/events/${hers}/referees`)
  assert.deepEqual(listed.body.referees, [{ id: rex.user.id, name: 'Rex' }])
  assert.equal((await asOlga('POST', `/users/${rex.user.id}/setup`)).status, 403, 'a host cannot take over a login')

  assert.equal((await asOlga('DELETE', `/events/${hers}/referees/${rex.user.id}`)).status, 200)
  assert.deepEqual((await asOlga<{ referees: unknown[] }>('GET', `/events/${hers}/referees`)).body.referees, [])
  const after = await asRex<{ total: number }>('GET', '/events')
  assert.deepEqual([after.status, after.body.total], [200, 0], 'the account stays, without the event')
})

test('a host removes a referee from their event only, whatever access they have elsewhere', async () => {
  const harness = setup(0)
  const all = await policies(harness.app)
  const olga = await person(harness.app, 'Olga')
  const rex = await person(harness.app, 'Rex')
  const hers = (await call<{ id: number }>(harness.app, 'POST', '/events', { name: 'Hers' }, olga.token)).body.id
  assert.equal((await call(harness.app, 'POST', `/events/${hers}/referees`, { name: 'Rex' }, olga.token)).status, 201)
  const shared = await call(harness.app, 'POST', `/users/${rex.user.id}/grants`, {
    policy_id: all.Referee!.id,
    scope: 'event',
    event_id: EVENT,
  })
  assert.equal(shared.status, 201)

  assert.equal(
    (await call(harness.app, 'DELETE', `/events/${hers}/referees/${rex.user.id}`, undefined, olga.token)).status,
    200,
  )
  const left = await call<{ events: Array<{ id: number }> }>(harness.app, 'GET', '/events', undefined, rex.token)
  assert.deepEqual(
    left.body.events.map((event) => event.id),
    [EVENT],
  )
})

test('the Referee policy can be tuned by the owner but keeps its name and cannot be deleted', async () => {
  const harness = setup(0)
  const referee = (await policies(harness.app)).Referee!
  assert.deepEqual(
    [referee.is_builtin, referee.is_locked, referee.permissions],
    [true, false, ['events.view', 'matches.score']],
  )

  const tuned = await call<Policy>(harness.app, 'PUT', `/policies/${referee.id}`, {
    name: 'Referee',
    permissions: ['events.view', 'matches.score', 'participants.manage'],
  })
  assert.equal(tuned.status, 200)
  assert.ok(tuned.body.permissions.includes('participants.manage'))
  assert.equal((await call(harness.app, 'PUT', `/policies/${referee.id}`, { name: 'Umpire' })).status, 400)
  assert.equal((await call(harness.app, 'DELETE', `/policies/${referee.id}`)).status, 400)
})

test('the site reports its build, answers unknown API paths as JSON and keeps the API behind a token', async () => {
  const harness = setup(0)
  const site = createSite(harness.db, { staticDir: null, build: 'abc1234' })
  const health = await site.request('/healthz')
  assert.deepEqual([health.status, await health.json()], [200, { ok: true, build: 'abc1234' }])

  const anonymous = await site.request('/api/events')
  assert.deepEqual([anonymous.status, await anonymous.json()], [401, { detail: 'Please sign in' }])

  const headers = { Authorization: `Bearer ${TOKEN}` }
  assert.equal((await site.request('/api/events', { headers })).status, 200)
  const missing = await site.request('/api/nothing-here', { headers })
  assert.deepEqual([missing.status, await missing.json()], [404, { detail: 'Not found' }])
})

test('the event list gets a small thumbnail, and a new image drops the old one', async () => {
  const harness = setup(0)
  const headers = { Authorization: `Bearer ${TOKEN}` }
  const image = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9, 9, 9])
  const small = new Uint8Array([0xff, 0xd8, 0xff, 1, 2])
  const thumbnail = `/api/events/${EVENT}/thumbnail`
  const background = `/api/events/${EVENT}/background`
  const read = async () => new Uint8Array(await (await harness.app.request(thumbnail, { headers })).arrayBuffer())

  assert.equal((await harness.app.request(thumbnail, { method: 'PUT', headers, body: small })).status, 409)
  await harness.app.request(background, { method: 'PUT', headers, body: image })
  assert.deepEqual(await read(), image, 'the full image stands in until there is a thumbnail')

  assert.equal((await harness.app.request(thumbnail, { method: 'PUT', headers, body: 'nope' })).status, 415)
  const big = new Uint8Array(300 * 1024).fill(0xff)
  assert.equal((await harness.app.request(thumbnail, { method: 'PUT', headers, body: big })).status, 413)
  assert.equal((await harness.app.request(thumbnail, { method: 'PUT', headers, body: small })).status, 200)
  assert.deepEqual(await read(), small)
  assert.equal((await harness.app.request(thumbnail)).status, 401)

  await harness.app.request(background, { method: 'PUT', headers, body: image })
  assert.deepEqual(await read(), image, 'a new image drops the old thumbnail')
  await harness.app.request(background, { method: 'DELETE', headers })
  assert.equal((await harness.app.request(thumbnail, { headers })).status, 404)
})
