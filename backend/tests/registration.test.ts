import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app'
import { openDatabase } from '../src/db'
import { ensureRootUser } from '../src/store/users'
import { TOKEN, call } from './helpers'

const PUBLIC = 'https://management.example'

// Stands in for Discord: hands out a token for any code and answers /users/@me with `player`.
function fakeDiscord(player: { id: string; username: string; global_name: string | null; avatar: string | null }) {
  const calls: string[] = []
  const fetch = (async (input: string | URL | Request) => {
    const url = String(input)
    calls.push(url)
    if (url.endsWith('/api/oauth2/token')) return Response.json({ access_token: 'discord-access' })
    if (url.endsWith('/api/users/@me')) return Response.json(player)
    if (url.endsWith('/api/oauth2/token/revoke')) return new Response(null, { status: 200 })
    return new Response(null, { status: 404 })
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
  assert.ok(!('discord_id' in (listed.body.participants[0] ?? {})))
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM users').get()?.n), 1, 'still only the main account')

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
