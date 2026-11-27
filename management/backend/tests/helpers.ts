import assert from 'node:assert/strict'
import type { Hono } from 'hono'
import { createApp } from '../src/app'
import { type Db, openDatabase } from '../src/db'
import type { AppEnv } from '../src/http'
import { insertEvent } from '../src/store/events'
import { listMatches } from '../src/store/matches'
import { insertParticipant, listParticipants } from '../src/store/participants'
import { ensureRootUser } from '../src/store/users'
import type { Match, StageSummary } from '../src/types'

export const TOKEN = 'root-token'
export const EVENT = 1

export interface Harness {
  app: Hono<AppEnv>
  db: Db
}

export function setup(participantCount: number): Harness {
  const db = openDatabase(':memory:')
  const root = ensureRootUser(db, TOKEN)
  const event = insertEvent(db, { owner_id: root.id, name: 'Test event' })
  assert.equal(event.id, EVENT)
  for (let index = 1; index <= participantCount; index++) {
    insertParticipant(db, EVENT, { name: `participant${index}` })
  }
  return { app: createApp(db), db }
}

export async function call<T>(
  app: Hono<AppEnv>,
  method: string,
  path: string,
  body?: unknown,
  token: string | null = TOKEN,
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token !== null) headers.Authorization = `Bearer ${token}`
  const response = await app.request(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: (await response.json()) as T }
}

export async function generate(
  app: Hono<AppEnv>,
  format = 'double_elimination',
  options: Record<string, number> = {},
  eventId = EVENT,
): Promise<void> {
  const response = await call(app, 'POST', `/events/${eventId}/stages/generate`, { format, options })
  assert.equal(response.status, 200, JSON.stringify(response.body))
}

export async function stages(app: Hono<AppEnv>, eventId = EVENT): Promise<Record<string, StageSummary>> {
  const response = await call<{ stages: StageSummary[] }>(app, 'GET', `/events/${eventId}/stages`)
  return Object.fromEntries(response.body.stages.map((stage) => [stage.name, stage]))
}

export function allMatches(db: Db, eventId = EVENT): Match[] {
  return listMatches(db, { eventId })
}

export function find(db: Db, id: number): Match {
  const match = listMatches(db, {}).find((candidate) => candidate.id === id)
  assert.ok(match, `match ${id} exists`)
  return match
}

export function seated(match: Match): number[] {
  return match.slots.flatMap((slot) => (slot.participant_id === null ? [] : [slot.participant_id]))
}

export function winner(match: Match): number | null {
  return match.slots.find((slot) => slot.placing === 1)?.participant_id ?? null
}

export function target(match: Match, placing: number): number | null {
  return match.advancements.find((rule) => rule.placing === placing)?.target_match_id ?? null
}

export function rank(match: Match, order: number[]) {
  return {
    match_status: 'completed',
    slots: match.slots.map((slot) => ({
      slot: slot.slot,
      placing: slot.participant_id === null ? null : order.indexOf(slot.participant_id) + 1 || null,
    })),
  }
}

export async function finish(app: Hono<AppEnv>, match: Match, order: number[]): Promise<number> {
  const response = await call(app, 'PUT', `/matches/${match.id}`, rank(match, order))
  return response.status
}

export async function win(app: Hono<AppEnv>, match: Match, winnerId: number): Promise<void> {
  assert.equal(await finish(app, match, [winnerId]), 200)
}

export const byEntry = (match: Match): number[] => [...seated(match)].sort((a, b) => a - b)

export async function playAll(
  { app, db }: Harness,
  order: (match: Match) => number[] = byEntry,
  skipStageId?: number,
): Promise<void> {
  for (;;) {
    const matches = allMatches(db)
    const feeders = new Map<number, Match[]>()
    for (const source of matches) {
      for (const rule of source.advancements) {
        feeders.set(rule.target_match_id, [...(feeders.get(rule.target_match_id) ?? []), source])
      }
    }
    const ready = matches.find(
      (match) =>
        !match.is_completed &&
        match.stage_id !== skipStageId &&
        seated(match).length >= 2 &&
        (feeders.get(match.id) ?? []).every((source) => source.is_completed),
    )
    if (!ready) return
    assert.equal(await finish(app, ready, order(ready)), 200)
  }
}

export function active(db: Db, eventId = EVENT): number[] {
  return listParticipants(db, eventId)
    .filter((participant) => participant.stays_playing)
    .map((participant) => participant.id)
}
