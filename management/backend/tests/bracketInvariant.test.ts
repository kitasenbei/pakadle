import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app'
import { type Db, openDatabase } from '../src/db'
import { insertEvent } from '../src/store/events'
import { insertParticipant } from '../src/store/participants'
import { ensureRootUser } from '../src/store/users'
import { FINISHED_STATUSES } from '../src/types'
import type { Match } from '../src/types'
import { EVENT, TOKEN, allMatches, call, finish, generate, seated } from './helpers'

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

function broken(matches: Match[]): string | null {
  const open = new Map<number, number>()
  const byId = new Map(matches.map((match) => [match.id, match]))
  for (const match of matches.filter((candidate) => !candidate.is_completed)) {
    const coming = matches.filter(
      (source) => !source.is_completed && source.advancements.some((rule) => rule.target_match_id === match.id),
    ).length
    if (seated(match).length + coming > match.slots.length) {
      return `match ${match.id} is promised ${seated(match).length + coming} players for ${match.slots.length} sides`
    }
  }
  for (const match of matches) {
    if (match.match_status === 'cancelled' && !match.is_completed) {
      return `match ${match.id} is cancelled but the bracket still waits for it`
    }
    if (match.is_bye && seated(match).length > 1) {
      return `bye ${match.id} has ${seated(match).length} participants`
    }
    if (!match.is_completed) {
      for (const id of seated(match)) {
        const other = open.get(id)
        if (other !== undefined) {
          return `participant ${id} waits in both match ${other} and match ${match.id}`
        }
        open.set(id, match.id)
      }
      continue
    }
    for (const rule of match.advancements) {
      const advancing = match.slots.find((slot) => slot.placing === rule.placing)?.participant_id ?? null
      if (advancing !== null && !seated(byId.get(rule.target_match_id) as Match).includes(advancing)) {
        return `participant ${advancing} placed ${rule.placing} in match ${match.id} but is missing from match ${rule.target_match_id}`
      }
    }
  }
  return null
}

const snapshot = (db: Db) => JSON.stringify(allMatches(db))

interface Row {
  id: number
  name: string
  is_registered: number
  discord_id: string | null
}

const roster = (db: Db) =>
  db.$client.prepare('SELECT id, name, is_registered, discord_id FROM participants').all() as unknown as Row[]

const limits = (db: Db) =>
  db.$client
    .prepare('SELECT registration_limit AS cap, player_limit AS players FROM events WHERE id = ?')
    .get(EVENT) as {
    cap: number | null
    players: number | null
  }

const everything = (db: Db) =>
  JSON.stringify([
    allMatches(db),
    roster(db),
    limits(db),
    db.$client.prepare('SELECT discord_id, event_id FROM bans').all(),
  ])

// The app with a stand-in for Discord that answers each sign-in as a new player.
function harness(size: number) {
  const db = openDatabase(':memory:')
  const root = ensureRootUser(db, TOKEN)
  insertEvent(db, { owner_id: root.id, name: 'Test event' })
  for (let index = 1; index <= size; index++) {
    insertParticipant(db, EVENT, { name: `participant${index}` })
  }
  let player = 0
  const fetch = ((input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : input.toString()
    if (url.endsWith('/api/oauth2/token')) return Promise.resolve(Response.json({ access_token: 'discord-access' }))
    if (url.endsWith('/api/users/@me')) {
      player += 1
      return Promise.resolve(
        Response.json({ id: String(900000 + player), username: `signup${player}`, global_name: null, avatar: null }),
      )
    }
    return Promise.resolve(new Response(null, { status: 200 }))
  }) as typeof globalThis.fetch
  const app = createApp(db, {
    discord: { clientId: 'client', clientSecret: 'secret' },
    publicUrl: 'https://management.example',
    fetch,
  })
  return { app, db }
}

async function signUp(app: ReturnType<typeof harness>['app'], code: string): Promise<string> {
  const start = await app.request(`/api/register/${code}/discord`)
  const location = start.headers.get('location') ?? ''
  if (!location.startsWith('https://discord.com/')) return location
  const state = new URL(location).searchParams.get('state') ?? ''
  const cookie = (start.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const back = await app.request(`/api/register/discord/callback?code=from-discord&state=${state}`, {
    headers: { Cookie: cookie },
  })
  return back.headers.get('location') ?? ''
}

function rosterRules(db: Db): string | null {
  const people = roster(db)
  const { cap, players } = limits(db)
  const approved = people.filter((person) => person.is_registered).length
  if (players !== null && approved > players) {
    return `${approved} approved with a player limit of ${players}`
  }
  if (cap !== null && players !== null && cap < players) {
    return `sign-up cap ${cap} is below the player limit ${players}`
  }
  const approvedIds = new Set(people.filter((person) => person.is_registered).map((person) => person.id))
  for (const match of allMatches(db)) {
    for (const id of seated(match)) {
      if (!approvedIds.has(id)) {
        return `participant ${id} sits in match ${match.id} without being approved`
      }
    }
  }
  return null
}

const ROSTER = ['signup', 'add', 'approve', 'unapprove', 'delete', 'ban', 'limits']

const [first = 60, last] = (process.env.INVARIANT_SEEDS ?? '60').split('-').map(Number)
const SEEDS = last === undefined ? { from: 1, to: first } : { from: first, to: last }

for (let seed = SEEDS.from; seed <= SEEDS.to; seed++) {
  test(`no sequence of edits leaves a bracket or its roster unsound (seed ${seed})`, async () => {
    const next = random(seed)
    const pick = <T>(items: T[]): T => items[Math.floor(next() * items.length)] as T
    const size = 3 + Math.floor(next() * 18)
    const { app, db } = harness(size)
    await generate(app, pick(['single_elimination', 'double_elimination']))
    const opened = await call<{ code: string }>(app, 'PUT', `/events/${EVENT}/registration`, { open: true })
    const code = opened.body.code
    const trail: string[] = [`${size} participants`]
    const context = () => `seed ${seed}\n${trail.slice(-10).join('\n')}`
    assert.equal(broken(allMatches(db)), null, `right after generation\n${context()}`)

    for (let step = 0; step < 100; step++) {
      const matches = allMatches(db)
      const people = roster(db)
      const before = everything(db)
      const bracketBefore = snapshot(db)
      const kind = pick(['result', 'result', 'cancel', 'reopen', 'seat', 'seat', 'swap', 'swap', 'late', ...ROSTER])
      let status: number
      let detail: string

      if (kind === 'result') {
        const ready = matches.filter((match) => !match.is_completed && seated(match).length >= 2)
        if (ready.length === 0) continue
        const match = pick(ready)
        const order = [...seated(match)].sort(() => next() - 0.5)
        status = await finish(app, match, order)
        detail = `match ${match.id} -> ${order.join(' > ')}`
      } else if (kind === 'cancel') {
        const match = pick(matches)
        const order = next() < 0.5 ? [...seated(match)].sort(() => next() - 0.5) : []
        status = (
          await call(app, 'PUT', `/matches/${match.id}`, {
            match_status: 'cancelled',
            slots: match.slots.map((slot) => ({
              slot: slot.slot,
              placing: slot.participant_id === null ? null : order.indexOf(slot.participant_id) + 1 || null,
            })),
          })
        ).status
        detail = `match ${match.id} -> ${order.length > 0 ? order.join(' > ') : 'nobody'}`
      } else if (kind === 'reopen') {
        const done = matches.filter((match) => FINISHED_STATUSES.includes(match.match_status))
        if (done.length === 0) continue
        const match = pick(done)
        status = (await call(app, 'PUT', `/matches/${match.id}`, { match_status: 'scheduled' })).status
        detail = `match ${match.id}`
      } else if (kind === 'seat') {
        const match = pick(matches)
        const slot = pick(match.slots).slot
        const participant = next() < 0.3 || people.length === 0 ? null : pick(people).id
        status = (await call(app, 'PUT', `/matches/${match.id}`, { slots: [{ slot, participant_id: participant }] }))
          .status
        detail = `match ${match.id} side ${slot} <- ${participant ?? 'nobody'}`
      } else if (kind === 'swap') {
        const fed = new Set(matches.flatMap((match) => match.advancements.map((rule) => rule.target_match_id)))
        const firstRound = matches.filter((match) => !fed.has(match.id))
        const sides = (from: Match[]) => from.flatMap((match) => match.slots.map((slot) => ({ match, slot })))
        const pool = next() < 0.8 ? sides(firstRound) : sides(matches)
        const occupied = pool.filter(({ slot }) => slot.participant_id !== null)
        if (occupied.length === 0) continue
        const from = pick(occupied)
        const to = pick(pool)
        const side = (entry: typeof from) => ({ match_id: entry.match.id, slot: entry.slot.slot })
        const where = () =>
          JSON.stringify(allMatches(db).map((match) => [match.id, match.slots.map((slot) => slot.participant_id)]))
        const placedBefore = where()
        status = (await call(app, 'POST', '/matches/swap', { from: side(from), to: side(to) })).status
        detail = `${from.match.id}/${from.slot.slot} <-> ${to.match.id}/${to.slot.slot}`
        if (status === 200) {
          const seatOf = (matchId: number, slot: number) =>
            allMatches(db).find((match) => match.id === matchId)?.slots[slot]?.participant_id ?? null
          assert.equal(
            seatOf(to.match.id, to.slot.slot),
            from.slot.participant_id,
            `the player didn't arrive\n${context()}`,
          )
          if (from.match.id !== to.match.id || from.slot.slot !== to.slot.slot) {
            assert.equal(
              seatOf(from.match.id, from.slot.slot),
              to.slot.participant_id,
              `the other player didn't move back\n${context()}`,
            )
          }
          assert.equal(broken(allMatches(db)), null, `after the swap\n${context()}`)
          const undo = await call(app, 'POST', '/matches/swap', { from: side(to), to: side(from) })
          assert.equal(undo.status, 200, `undo was refused: ${JSON.stringify(undo.body)}\n${context()}`)
          assert.equal(where(), placedBefore, `undo didn't put everyone back\n${context()}`)
          status = (await call(app, 'POST', '/matches/swap', { from: side(from), to: side(to) })).status
          assert.equal(status, 200, `redoing the swap was refused\n${context()}`)
        }
      } else if (kind === 'late') {
        const played = () =>
          allMatches(db)
            .filter((match) => match.is_completed && !match.is_bye)
            .map((match) =>
              match.match_status === 'cancelled'
                ? [match.id, match.slots.filter((slot) => slot.placing !== null).map((slot) => slot.participant_id)]
                : match,
            )
        const playedBefore = JSON.stringify(played())
        status = (await call(app, 'POST', `/events/${EVENT}/stages/late`)).status
        detail = ''
        if (status === 200) {
          assert.equal(JSON.stringify(played()), playedBefore, `a played match changed\n${context()}`)
          const waiting = await call<{ waiting: number }>(app, 'GET', `/events/${EVENT}/stages/late`)
          assert.equal(waiting.body.waiting, 0, `someone was left out\n${context()}`)
        }
      } else if (kind === 'signup') {
        const { cap } = limits(db)
        const location = await signUp(app, code)
        status = 200
        detail = location.split('/').pop() ?? ''
        if (cap !== null && people.length >= cap) {
          assert.equal(roster(db).length, people.length, `someone signed up past the cap of ${cap}\n${context()}`)
        }
      } else if (kind === 'add') {
        const approved = next() < 0.7
        status = (
          await call(app, 'POST', `/events/${EVENT}/participants`, { name: `added${step}`, is_registered: approved })
        ).status
        detail = approved ? 'approved' : 'pending'
      } else if (kind === 'approve' || kind === 'unapprove') {
        const candidates = people.filter((person) => Boolean(person.is_registered) === (kind === 'unapprove'))
        if (candidates.length === 0) continue
        const person = pick(candidates)
        status = (await call(app, 'PUT', `/participants/${person.id}`, { is_registered: kind === 'approve' })).status
        detail = `participant ${person.id}`
      } else if (kind === 'delete' || kind === 'ban') {
        const candidates = kind === 'ban' ? people.filter((person) => person.discord_id !== null) : people
        if (candidates.length === 0) continue
        const person = pick(candidates)
        status =
          kind === 'ban'
            ? (await call(app, 'POST', `/participants/${person.id}/ban`)).status
            : (await call(app, 'DELETE', `/participants/${person.id}`)).status
        detail = `participant ${person.id}`
      } else {
        const change = {
          ...(next() < 0.6 ? { limit: next() < 0.2 ? null : 2 + Math.floor(next() * 30) } : {}),
          ...(next() < 0.6 ? { player_limit: next() < 0.2 ? null : 2 + Math.floor(next() * 30) } : {}),
        }
        status = (await call(app, 'PUT', `/events/${EVENT}/registration`, change)).status
        detail = JSON.stringify(change)
      }

      trail.push(`${step}: ${kind} ${detail} -> ${status}`)
      assert.ok(status < 500, `the server failed\n${context()}`)
      if (status >= 200 && status < 300) {
        assert.equal(broken(allMatches(db)), null, context())
        if (ROSTER.includes(kind)) {
          assert.equal(snapshot(db), bracketBefore, `changing who is in the event changed the bracket\n${context()}`)
        }
      } else {
        assert.equal(everything(db), before, `a refused change still changed something\n${context()}`)
      }
      assert.equal(rosterRules(db), null, context())
    }

    for (;;) {
      const ready = allMatches(db).find((match) => !match.is_completed && seated(match).length >= 2)
      if (!ready) break
      const result = await call<{ detail?: string }>(app, 'PUT', `/matches/${ready.id}`, {
        match_status: 'completed',
        slots: ready.slots.map((slot, index) => ({ slot: slot.slot, placing: index + 1 })),
      })
      trail.push(`play out: match ${ready.id} -> ${result.status} ${result.body.detail ?? ''}`)
      assert.equal(result.status, 200, `a match that was ready could not be played\n${context()}`)
    }
    const stranded = allMatches(db).filter((match) => !match.is_completed && seated(match).length > 0)
    assert.deepEqual(
      stranded.map((match) => match.id),
      [],
      `someone waits for an opponent who can never arrive\n${context()}`,
    )
  })
}
