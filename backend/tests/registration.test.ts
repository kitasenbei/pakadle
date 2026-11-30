import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app'
import { openDatabase } from '../src/db'
import { saveAvailability } from '../src/store/availability'
import { addBan } from '../src/store/bans'
import { ensureRootUser } from '../src/store/users'
import { TOKEN, call, createAccount } from './helpers'

const PUBLIC = 'https://management.example'

// Stands in for Discord: hands out a token for any code and answers /users/@me with `player`.
function fakeDiscord(player: { id: string; username: string; global_name: string | null; avatar: string | null }) {
  const calls: string[] = []
  const answer = (url: string): Response => {
    if (url.endsWith('/api/oauth2/token')) return Response.json({ access_token: 'discord-access' })
    if (url.endsWith('/api/users/@me')) return Response.json(player)
    if (url.endsWith('/api/oauth2/token/revoke')) return new Response(null, { status: 200 })
    return new Response(null, { status: 404 })
  }
  const fetch = ((input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : input.toString()
    calls.push(url)
    return Promise.resolve(answer(url))
  }) as typeof globalThis.fetch
  return { fetch, calls }
}

function harness(player = { id: '80351110224678912', username: 'nelly', global_name: 'Nelly', avatar: 'abc123' }) {
  const db = openDatabase(':memory:')
  ensureRootUser(db, TOKEN)
  const discord = fakeDiscord(player)
  const app = createApp(db, {
    discord: { clientId: 'client', clientSecret: 'secret' },
    publicUrl: PUBLIC,
    fetch: discord.fetch,
  })
  return { app, db, calls: discord.calls }
}

// Follows the button to Discord and back, carrying the cookie the way a browser would.
async function registerThroughDiscord(app: ReturnType<typeof harness>['app'], code: string, stateOverride?: string) {
  const start = await app.request(`/api/register/${code}/discord`)
  const location = start.headers.get('location') ?? ''
  if (!location.startsWith('https://discord.com/')) return { status: start.status, location }
  const state = new URL(location).searchParams.get('state') ?? ''
  const cookie = (start.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const back = await app.request(`/api/register/discord/callback?code=from-discord&state=${stateOverride ?? state}`, {
    headers: { Cookie: cookie },
  })
  return { status: back.status, location: back.headers.get('location') ?? '', authorize: new URL(location) }
}

async function openEvent(app: ReturnType<typeof harness>['app'], body: Record<string, unknown> = {}) {
  const event = await call<{ id: number }>(app, 'POST', '/events', { name: 'Spring Cup', ...body })
  const registration = await call<{ code: string }>(app, 'PUT', `/events/${event.body.id}/registration`, {
    open: true,
  })
  return { id: event.body.id, code: registration.body.code }
}

test('a player registers with Discord and waits for the organizer, with no account made', async () => {
  const { app, db, calls } = harness()
  const { id, code } = await openEvent(app)

  const page = await app.request(`/api/register/${code}`)
  const shown = (await page.json()) as { event_name: string; open: boolean; avatars: boolean }
  assert.deepEqual([shown.event_name, shown.open, shown.avatars], ['Spring Cup', true, true])

  const first = await registerThroughDiscord(app, code)
  assert.equal(first.authorize?.searchParams.get('scope'), 'identify', 'only who they are, nothing else')
  assert.equal(first.location, `${PUBLIC}/#/register/${code}/added`)
  assert.ok(
    calls.some((url) => url.endsWith('/token/revoke')),
    'the Discord token is given back at once',
  )

  const listed = await call<{ participants: Array<Record<string, unknown>> }>(app, 'GET', `/events/${id}/participants`)
  assert.deepEqual(
    listed.body.participants.map((p) => [p.name, p.is_registered, p.from_discord]),
    [['Nelly', false, true]],
  )
  assert.equal(
    listed.body.participants[0]?.avatar_url,
    'https://cdn.discordapp.com/avatars/80351110224678912/abc123.png?size=64',
  )
  assert.ok(listed.body.participants.every((participant) => !('discord_id' in participant)))
  assert.equal(Number(db.$client.prepare('SELECT COUNT(*) AS n FROM users').get()?.n), 1, 'still only the main account')

  const again = await registerThroughDiscord(app, code)
  assert.equal(again.location, `${PUBLIC}/#/register/${code}/already`)
})

test('an event can hide Discord avatars', async () => {
  const { app } = harness()
  const { id, code } = await openEvent(app, { discord_avatars: false })
  const shown = (await (await app.request(`/api/register/${code}`)).json()) as { avatars: boolean }
  assert.equal(shown.avatars, false)
  await registerThroughDiscord(app, code)
  const listed = await call<{ participants: Array<{ avatar_url: string | null }> }>(
    app,
    'GET',
    `/events/${id}/participants`,
  )
  assert.equal(listed.body.participants[0]?.avatar_url, null)
})

test('a Discord answer that did not start in this browser is refused', async () => {
  const { app } = harness()
  const { code } = await openEvent(app)
  const forged = await registerThroughDiscord(app, code, 'someone-elses-state')
  assert.equal(forged.status, 400)
})

test('closed, full and replaced registration links turn players away', async () => {
  const { app } = harness()
  const { id, code } = await openEvent(app)

  await call(app, 'PUT', `/events/${id}/registration`, { open: false })
  assert.equal((await registerThroughDiscord(app, code)).location, `${PUBLIC}/#/register/${code}/closed`)

  await call(app, 'PUT', `/events/${id}/registration`, { open: true, limit: 1 })
  await call(app, 'POST', `/events/${id}/participants`, { name: 'Someone' })
  assert.equal((await registerThroughDiscord(app, code)).location, `${PUBLIC}/#/register/${code}/full`)

  const fresh = await call<{ code: string }>(app, 'PUT', `/events/${id}/registration`, { new_link: true, limit: null })
  assert.notEqual(fresh.body.code, code)
  assert.equal((await app.request(`/api/register/${code}`)).status, 404, 'the old link stops working')
  assert.equal((await app.request(`/api/register/${fresh.body.code}`)).status, 200)
})

test('only people who manage participants see or change an event’s registration', async () => {
  const { app } = harness()
  const { id } = await openEvent(app)
  assert.equal((await call(app, 'GET', `/events/${id}/registration`, undefined, null)).status, 401)
  const meta = await call<{ discord_registration: boolean }>(app, 'GET', '/meta')
  assert.equal(meta.body.discord_registration, true)
})

// Sends a player through Discord for their availability link, the way a browser would.
async function confirmForAvailability(app: ReturnType<typeof harness>['app'], code: string) {
  const start = await app.request(`/api/availability/${code}/discord`)
  const location = start.headers.get('location') ?? ''
  const state = new URL(location).searchParams.get('state') ?? ''
  const cookie = (start.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const back = await app.request(`/api/register/discord/callback?code=from-discord&state=${state}`, {
    headers: { Cookie: cookie },
  })
  const session =
    back.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith('pm_availability='))
      ?.split(';')[0] ?? ''
  return { location: back.headers.get('location') ?? '', session }
}

test('a Discord sign-up says when they are free through a link only they can use', async () => {
  const { app } = harness()
  const { id, code } = await openEvent(app)
  await registerThroughDiscord(app, code)
  const participant = (await call<{ participants: Array<{ id: number }> }>(app, 'GET', `/events/${id}/participants`))
    .body.participants[0]!

  const link = await call<{ code: string }>(app, 'POST', `/participants/${participant.id}/availability-link`, {})
  assert.equal(link.status, 200)
  const personal = link.body.code
  const listed = await call<{ participants: Array<Record<string, unknown>> }>(app, 'GET', `/events/${id}/participants`)
  assert.ok(!('availability_code' in listed.body.participants[0]!), 'the link is not sent out with the list')

  const before = (await (await app.request(`/api/availability/${personal}`)).json()) as Record<string, unknown>
  assert.deepEqual([before.participant_name, before.signed_in, before.availability], ['Nelly', false, null])
  const refused = await app.request(`/api/availability/${personal}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slots: [1, 2] }),
  })
  assert.equal(refused.status, 401, 'the link alone cannot change anything')

  const confirmed = await confirmForAvailability(app, personal)
  const now = Math.floor(Date.now() / (30 * 60 * 1000))
  assert.equal(confirmed.location, `${PUBLIC}/#/availability/${personal}`)
  const saved = await app.request(`/api/availability/${personal}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: confirmed.session },
    body: JSON.stringify({ slots: [now + 40, now + 38, now + 39, now + 39, now - 500], time_zone: 'America/Lima' }),
  })
  assert.equal(saved.status, 200)

  const seen = await call<{ slots: number[]; time_zone: string }>(
    app,
    'GET',
    `/participants/${participant.id}/availability`,
  )
  assert.deepEqual(
    [seen.body.slots, seen.body.time_zone],
    [[now + 38, now + 39, now + 40], 'America/Lima'],
    'real dates, sorted, without duplicates or long-past marks',
  )
  const after = await call<{ participants: Array<{ availability_set_at: string | null }> }>(
    app,
    'GET',
    `/events/${id}/participants`,
  )
  assert.ok(after.body.participants[0]?.availability_set_at)

  const renewed = await call<{ code: string }>(app, 'POST', `/participants/${participant.id}/availability-link`, {
    renew: true,
  })
  assert.equal((await app.request(`/api/availability/${personal}`)).status, 404, 'a new link retires the old one')
  assert.equal((await app.request(`/api/availability/${renewed.body.code}`)).status, 200)
})

test('someone else’s Discord account cannot use a player’s link', async () => {
  const { app, db } = harness()
  const { id, code } = await openEvent(app)
  await registerThroughDiscord(app, code)
  const participant = (await call<{ participants: Array<{ id: number }> }>(app, 'GET', `/events/${id}/participants`))
    .body.participants[0]!
  const personal = (await call<{ code: string }>(app, 'POST', `/participants/${participant.id}/availability-link`, {}))
    .body.code

  // The same database, with Discord now answering as a different account.
  const intruder = createApp(db, {
    discord: { clientId: 'client', clientSecret: 'secret' },
    publicUrl: PUBLIC,
    fetch: fakeDiscord({ id: '1', username: 'intruder', global_name: null, avatar: null }).fetch,
  })
  const attempt = await confirmForAvailability(intruder, personal)
  assert.equal(attempt.location, `${PUBLIC}/#/availability/${personal}/mismatch`)
  assert.equal(attempt.session, '', 'no session for the wrong person')

  const added = await call<{ id: number }>(app, 'POST', `/events/${id}/participants`, { name: 'Typed in' })
  assert.equal(
    (await call(app, 'POST', `/participants/${added.body.id}/availability-link`, {})).status,
    400,
    'players added by hand have no Discord to prove who they are',
  )
})

test('a match shows when all its players are free, and who has not said', async () => {
  const { app, db } = harness()
  const { id, code } = await openEvent(app)
  await registerThroughDiscord(app, code)
  const second = createApp(db, {
    discord: { clientId: 'client', clientSecret: 'secret' },
    publicUrl: PUBLIC,
    fetch: fakeDiscord({ id: '2', username: 'rex', global_name: 'Rex', avatar: null }).fetch,
  })
  await registerThroughDiscord(second, code)
  const players = (await call<{ participants: Array<{ id: number }> }>(app, 'GET', `/events/${id}/participants`)).body
    .participants
  for (const player of players) {
    await call(app, 'PUT', `/participants/${player.id}`, { is_registered: true })
  }
  await call(app, 'POST', `/events/${id}/stages/generate`, { format: 'single_elimination', options: {} })
  const stage = (await call<{ stages: Array<{ id: number }> }>(app, 'GET', `/events/${id}/stages`)).body.stages[0]!
  const match = (await call<{ matches: Array<{ id: number }> }>(app, 'GET', `/stages/${stage.id}/matches`)).body
    .matches[0]!

  const now = Math.floor(Date.now() / (30 * 60 * 1000))
  saveAvailability(db, players[0]!.id, [now + 10, now + 11, now + 12, now + 13], 'Asia/Tokyo')
  const waiting = await call<{ players: Array<{ name: string; status: string }>; common: number[] }>(
    app,
    'GET',
    `/matches/${match.id}/availability`,
  )
  assert.deepEqual(waiting.body.players.map((player) => [player.name, player.status]).sort(), [
    ['Nelly', 'set'],
    ['Rex', 'not_set'],
  ])

  saveAvailability(db, players[1]!.id, [now + 12, now + 13, now + 14, now - 3], 'America/Lima')
  const both = await call<{ common: number[] }>(app, 'GET', `/matches/${match.id}/availability`)
  assert.deepEqual(both.body.common, [now + 12, now + 13], 'only the hours they share, from now on')
  assert.equal((await call(app, 'GET', `/matches/${match.id}/availability`, undefined, null)).status, 401)
})

// Signs a player in with Discord the way a browser would, returning their session cookie.
async function signInAsPlayer(app: ReturnType<typeof harness>['app']) {
  const start = await app.request('/api/player/discord')
  const state = new URL(start.headers.get('location') ?? '').searchParams.get('state') ?? ''
  const cookie = (start.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const back = await app.request(`/api/register/discord/callback?code=from-discord&state=${state}`, {
    headers: { Cookie: cookie },
  })
  const session =
    back.headers
      .getSetCookie()
      .find((value) => value.startsWith('pm_session='))
      ?.split(';')[0] ?? ''
  return { location: back.headers.get('location') ?? '', session }
}

test('a player signs in with Discord and sees only their events, read-only', async () => {
  const { app } = harness()
  const { id: mine, code } = await openEvent(app)
  await registerThroughDiscord(app, code)
  const other = (await call<{ id: number }>(app, 'POST', '/events', { name: 'Not theirs' })).body.id

  const player = await signInAsPlayer(app)
  assert.equal(player.location, `${PUBLIC}/#/`)
  assert.ok(player.session, 'a session, with no account behind it')
  const as = (method: string, path: string, body?: unknown) =>
    app.request(`/api${path}`, {
      method,
      headers: { Cookie: player.session, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

  const me = (await (await as('GET', '/auth/me')).json()) as { is_player: boolean; name: string; permissions: string[] }
  assert.deepEqual([me.is_player, me.name, me.permissions], [true, 'Nelly', []])

  const events = (await (await as('GET', '/events')).json()) as {
    events: Array<{ id: number; permissions: string[]; my_status: string }>
  }
  assert.deepEqual(
    events.events.map((event) => [event.id, event.permissions, event.my_status]),
    [[mine, ['events.view'], 'pending']],
    'they see whether they have been accepted yet',
  )
  assert.equal((await as('GET', `/events/${other}`)).status, 404)
  assert.equal((await as('GET', `/events/${mine}/participants`)).status, 200)
  assert.equal((await as('GET', `/events/${mine}/registration`)).status, 403)
  assert.equal((await as('PUT', `/events/${mine}`, { name: 'Mine now' })).status, 403)
  assert.equal((await as('POST', '/events', { name: 'New' })).status, 403)
  assert.equal((await as('PUT', '/auth/password', { password: 'a long new password' })).status, 403)

  assert.equal((await as('POST', '/auth/logout')).status, 200)
  assert.equal((await as('GET', '/events')).status, 401, 'signing out ends it')
})

test('a Discord account in no event gets no session', async () => {
  const { app } = harness()
  const player = await signInAsPlayer(app)
  assert.equal(player.location, `${PUBLIC}/#/discord/none`)
  assert.equal(player.session, '')
})

test('a ban keeps a player out of all of that organizer’s events, and only theirs', async () => {
  const { app } = harness()
  const peter = await createAccount(app, { name: 'Peter' })
  const first = await openEvent(app)
  const second = await openEvent(app)
  await registerThroughDiscord(app, first.code)
  const nelly = (await call<{ participants: Array<{ id: number }> }>(app, 'GET', `/events/${first.id}/participants`))
    .body.participants[0]!

  assert.equal((await call(app, 'POST', `/participants/${nelly.id}/ban`)).status, 200)
  const left = await call<{ participants: unknown[] }>(app, 'GET', `/events/${first.id}/participants`)
  assert.deepEqual(left.body.participants, [], 'they are removed from the event')
  assert.equal(
    (await registerThroughDiscord(app, first.code)).location,
    `${PUBLIC}/#/register/${first.code}/unavailable`,
  )
  assert.equal(
    (await registerThroughDiscord(app, second.code)).location,
    `${PUBLIC}/#/register/${second.code}/unavailable`,
    'the ban covers every event of the same organizer',
  )

  const hisEvent = (await call<{ id: number }>(app, 'POST', '/events', { name: 'His' }, peter.body.token)).body.id
  const his = await call<{ code: string }>(
    app,
    'PUT',
    `/events/${hisEvent}/registration`,
    { open: true },
    peter.body.token,
  )
  assert.equal(
    (await registerThroughDiscord(app, his.body.code)).location,
    `${PUBLIC}/#/register/${his.body.code}/added`,
    'other organizers are not affected',
  )
  assert.deepEqual(
    (await call<{ bans: unknown[] }>(app, 'GET', '/bans', undefined, peter.body.token)).body.bans,
    [],
    'each organizer sees only their own bans',
  )

  const bans = await call<{ bans: Array<{ id: number; name: string }> }>(app, 'GET', '/bans')
  assert.deepEqual(
    bans.body.bans.map((ban) => ban.name),
    ['Nelly'],
  )
  assert.equal(
    (await call(app, 'DELETE', `/bans/${bans.body.bans[0]!.id}`, undefined, peter.body.token)).status,
    404,
    'nobody lifts another organizer’s ban',
  )
  assert.equal((await call(app, 'DELETE', `/bans/${bans.body.bans[0]!.id}`)).status, 200)
  assert.equal((await registerThroughDiscord(app, first.code)).location, `${PUBLIC}/#/register/${first.code}/added`)

  const typed = await call<{ id: number }>(app, 'POST', `/events/${first.id}/participants`, { name: 'Typed in' })
  assert.equal((await call(app, 'POST', `/participants/${typed.body.id}/ban`)).status, 400)
})

test('the ban list comes in pages of 20 and can be searched by name', async () => {
  const { app, db } = harness()
  for (let index = 1; index <= 25; index++) {
    addBan(db, { ownerId: 1, discordId: String(1000 + index), name: `troll_${index}`, bannedBy: 1 })
  }
  addBan(db, { ownerId: 1, discordId: '9999', name: 'Nelly', bannedBy: 1 })
  type Page = { bans: Array<{ name: string }>; total: number }

  const first = await call<Page>(app, 'GET', '/bans')
  assert.deepEqual([first.body.bans.length, first.body.total], [20, 26])
  const second = await call<Page>(app, 'GET', '/bans?page=1')
  assert.equal(second.body.bans.length, 6)

  const found = await call<Page>(app, 'GET', '/bans?search=nel')
  assert.deepEqual(
    found.body.bans.map((ban) => ban.name),
    ['Nelly'],
    'searching ignores letter case',
  )
  const exact = await call<Page>(app, 'GET', `/bans?search=${encodeURIComponent('troll_2')}`)
  assert.deepEqual(exact.body.bans.map((ban) => ban.name).sort(), [
    'troll_2',
    'troll_20',
    'troll_21',
    'troll_22',
    'troll_23',
    'troll_24',
    'troll_25',
  ])
  assert.equal(
    (await call<Page>(app, 'GET', `/bans?search=${encodeURIComponent('%')}`)).body.total,
    0,
    '% is just a character',
  )
})
