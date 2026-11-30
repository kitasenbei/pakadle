import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Hono } from 'hono'
import { openDatabase } from '../src/db'
import type { AppEnv } from '../src/http'
import { EVENT, call, createAccount, setup } from './helpers'

interface Suggestions {
  suggestions: Array<{ id: number; name: string; latest_event: string; event_count: number }>
  total: number
}

async function organizer(app: Hono<AppEnv>, name: string) {
  const account = await createAccount(app, { name })
  assert.equal(account.status, 201)
  const as = <T>(method: string, path: string, body?: unknown) => call<T>(app, method, path, body, account.body.token)
  const event = async (eventName: string) => (await as<{ id: number }>('POST', '/events', { name: eventName })).body.id
  return { ...account.body, as, event }
}

test('one person, one account: a referee is added to several events by handle', async () => {
  const { app } = setup(0)
  const olga = await organizer(app, 'Olga')
  const rex = await createAccount(app, { name: 'Rex' })
  const spring = await olga.event('Spring')
  const autumn = await olga.event('Autumn')

  assert.equal((await olga.as('POST', `/events/${spring}/referees`, { name: 'Rex' })).status, 201)

  const offered = await olga.as<Suggestions>('GET', `/events/${autumn}/referees/suggestions`)
  assert.deepEqual(offered.body.suggestions, [
    { id: rex.body.user.id, name: 'Rex', latest_event: 'Spring', event_count: 1 },
  ])

  assert.equal((await olga.as('POST', `/events/${autumn}/referees`, { name: 'REX' })).status, 201)
  const seen = await call<{ events: Array<{ id: number }> }>(app, 'GET', '/events', undefined, rex.body.token)
  assert.ok(
    [spring, autumn].every((id) => seen.body.events.some((event) => event.id === id)),
    'his one sign-in reaches both events',
  )

  const after = await olga.as<Suggestions>('GET', `/events/${autumn}/referees/suggestions`)
  assert.deepEqual(after.body.suggestions, [], 'someone already on the event is not suggested again')

  assert.equal((await olga.as('DELETE', `/events/${spring}/referees/${rex.body.user.id}`)).status, 200)
  const left = await call<{ events: Array<{ id: number }> }>(app, 'GET', '/events', undefined, rex.body.token)
  assert.ok(
    left.body.events.some((event) => event.id === autumn) && !left.body.events.some((event) => event.id === spring),
    'removing him from one event keeps the other',
  )
})

test('suggestions only come from events the organizer manages', async () => {
  const { app } = setup(0)
  const olga = await organizer(app, 'Olga')
  const peter = await organizer(app, 'Peter')
  await createAccount(app, { name: 'Rex' })
  const hers = await olga.event('Hers')
  const his = await peter.event('His')

  assert.equal((await olga.as('POST', `/events/${hers}/referees`, { name: 'Rex' })).status, 201)
  assert.equal((await call(app, 'POST', `/events/${EVENT}/referees`, { name: 'Rex' })).status, 201)
  assert.deepEqual((await peter.as<Suggestions>('GET', `/events/${his}/referees/suggestions`)).body.suggestions, [])

  const another = await olga.event('Another')
  const offered = await olga.as<Suggestions>('GET', `/events/${another}/referees/suggestions`)
  assert.deepEqual(
    offered.body.suggestions.map((suggestion) => [suggestion.name, suggestion.latest_event, suggestion.event_count]),
    [['Rex', 'Hers', 1]],
    'the main account’s event is not named to Olga',
  )
})

test('referee suggestions are searched and paged on the server', async () => {
  const { app } = setup(0)
  const olga = await organizer(app, 'Olga')
  const first = await olga.event('First')
  const second = await olga.event('Second')
  const here = await olga.event('Here')
  for (const name of ['Ann', 'Bea', 'Cal', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kim', 'Abe_1']) {
    await createAccount(app, { name })
    await olga.as('POST', `/events/${first}/referees`, { name })
  }
  await olga.as('POST', `/events/${second}/referees`, { name: 'Bea' })
  const get = async (query: string) =>
    (await olga.as<Suggestions>('GET', `/events/${here}/referees/suggestions${query}`)).body

  const opening = await get('')
  assert.equal(opening.suggestions.length, 8, 'eight at first')
  assert.equal(opening.total, 12)
  const bea = opening.suggestions.find((suggestion) => suggestion.name === 'Bea')
  assert.deepEqual([bea?.latest_event, bea?.event_count], ['Second', 2], 'the latest event, and how many in all')

  assert.deepEqual(
    (await get('?search=a')).suggestions.map((suggestion) => suggestion.name).slice(0, 2),
    ['Abe_1', 'Ann'],
    'names starting with the search come first',
  )
  assert.deepEqual(
    (await get('?search=_')).suggestions.map((suggestion) => suggestion.name),
    ['Abe_1'],
    'no wildcards',
  )
  const pageTwo = await get('?limit=5&page=2')
  assert.deepEqual([pageTwo.suggestions.length, pageTwo.total], [2, 12])
  assert.equal((await get('?search=nobody')).total, 0)
})

test('a handle is one person, whatever its letter case', async () => {
  const { app } = setup(0)
  assert.equal((await createAccount(app, { name: 'Olga' })).status, 201)
  assert.equal((await createAccount(app, { name: ' olga ' })).status, 409)
  assert.equal((await createAccount(app, { name: 'main ACCOUNT' })).status, 409)
})

test('upgrading a database with duplicate names numbers the later ones', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'names-')), 'old.db')
  const db = openDatabase(path)
  // Put the database back the way it was before handles became unique.
  db.$client.exec(`
    ALTER TABLE events DROP COLUMN player_limit;
    DROP TABLE bans;
    DROP TABLE player_sessions;
    ALTER TABLE events DROP COLUMN image_focus_x;
    ALTER TABLE events DROP COLUMN image_focus_y;
    ALTER TABLE events DROP COLUMN thumbnail;
    ALTER TABLE events DROP COLUMN thumbnail_type;
    DROP INDEX ux_participants_availability_code;
    ALTER TABLE participants DROP COLUMN availability_code;
    ALTER TABLE participants DROP COLUMN availability;
    ALTER TABLE participants DROP COLUMN availability_time_zone;
    ALTER TABLE participants DROP COLUMN availability_updated_at;
    ALTER TABLE participants DROP COLUMN availability_session_hash;
    ALTER TABLE participants DROP COLUMN availability_session_expires_at;
    DROP INDEX ux_events_registration_code;
    DROP INDEX ux_participants_discord;
    ALTER TABLE events DROP COLUMN registration_code;
    ALTER TABLE events DROP COLUMN registration_open;
    ALTER TABLE events DROP COLUMN registration_limit;
    ALTER TABLE events DROP COLUMN discord_avatars;
    ALTER TABLE participants DROP COLUMN discord_id;
    ALTER TABLE participants DROP COLUMN discord_avatar;
    DROP TABLE invites;
    ALTER TABLE events DROP COLUMN deleted_at;
    ALTER TABLE events DROP COLUMN deleted_by;
    ALTER TABLE users DROP COLUMN deleted_at;
    ALTER TABLE users DROP COLUMN deleted_by;
    DROP INDEX ux_users_name;
    DROP TABLE sessions;
    DROP INDEX ux_users_setup_hash;
    ALTER TABLE users DROP COLUMN password_hash;
    ALTER TABLE users DROP COLUMN setup_hash;
    ALTER TABLE users DROP COLUMN setup_expires_at;
  `)
  for (const name of ['Dog', 'dog', 'Dog 2', 'Cat']) {
    db.$client.prepare('INSERT INTO users (name, token_hash) VALUES (?, ?)').run(name, `hash-${name}`)
  }
  db.$client.exec('PRAGMA user_version = 2') // before handles were unique
  db.$client.close()

  const upgraded = openDatabase(path)
  const names = upgraded.$client
    .prepare('SELECT name FROM users ORDER BY id')
    .all()
    .map((row) => row.name)
  assert.deepEqual(names, ['Dog', 'dog 2', 'Dog 2 2', 'Cat'])
  assert.throws(() => upgraded.$client.prepare("INSERT INTO users (name, token_hash) VALUES ('DOG', 'x')").run())
})
