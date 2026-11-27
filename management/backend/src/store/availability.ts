import { createHash, randomBytes } from 'node:crypto'
import { type Db, NOW } from '../db'

// Half-hours in a week, counted from Monday 00:00 UTC.
// A slot is one half-hour of real time, counted from the Unix epoch: floor(ms / 30 minutes).
const SLOT_MS = 30 * 60 * 1000
// How far ahead a player can mark, and how much a single save may hold.
export const AHEAD_DAYS = 12 * 7 + 7
export const MAX_SLOTS = AHEAD_DAYS * 48
const SESSION_HOURS = 2

export function currentSlot(): number {
  return Math.floor(Date.now() / SLOT_MS)
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export interface AvailabilityTarget {
  participant_id: number
  participant_name: string
  event_id: number
  event_name: string
  discord_id: string
}

// The participant a personal link belongs to, while it is a Discord sign-up in a live event.
export function findAvailabilityTarget(db: Db, code: string): AvailabilityTarget | null {
  const row = db
    .prepare(
      `SELECT p.id AS participant_id, p.name AS participant_name, e.id AS event_id, e.name AS event_name, p.discord_id
      FROM participants p JOIN events e ON e.id = p.event_id
      WHERE p.availability_code = ? AND p.discord_id IS NOT NULL AND e.deleted_at IS NULL`,
    )
    .get(code)
  return row ? (row as unknown as AvailabilityTarget) : null
}

// The organizer's copy of the link. It is made once, and replaced on request.
export function availabilityCode(db: Db, participantId: number, renew: boolean): string {
  const row = db.prepare('SELECT availability_code FROM participants WHERE id = ?').get(participantId)
  if (!renew && typeof row?.availability_code === 'string') {
    return row.availability_code
  }
  const code = randomBytes(12).toString('base64url')
  db.prepare(
    'UPDATE participants SET availability_code = ?, availability_session_hash = NULL, availability_session_expires_at = NULL WHERE id = ?',
  ).run(code, participantId)
  return code
}

// After Discord confirms who they are, the player gets a short session for this one participant.
export function startAvailabilitySession(db: Db, participantId: number): string {
  const token = randomBytes(32).toString('base64url')
  const expires = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000).toISOString()
  db.prepare(
    'UPDATE participants SET availability_session_hash = ?, availability_session_expires_at = ? WHERE id = ?',
  ).run(sha256(token), expires, participantId)
  return token
}

export function hasAvailabilitySession(db: Db, participantId: number, token: string): boolean {
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM participants WHERE id = ? AND availability_session_hash = ? AND availability_session_expires_at > ${NOW}`,
      )
      .get(participantId, sha256(token)),
  )
}

export interface Availability {
  slots: number[]
  time_zone: string | null
  updated_at: string | null
}

export function getAvailability(db: Db, participantId: number): Availability {
  const row = db
    .prepare('SELECT availability, availability_time_zone, availability_updated_at FROM participants WHERE id = ?')
    .get(participantId)
  return {
    slots: typeof row?.availability === 'string' ? (JSON.parse(row.availability) as number[]) : [],
    time_zone: typeof row?.availability_time_zone === 'string' ? row.availability_time_zone : null,
    updated_at: typeof row?.availability_updated_at === 'string' ? row.availability_updated_at : null,
  }
}

// Keeps marks from the past day onward, up to AHEAD_DAYS ahead; older ones are history nobody
// schedules against.
export type PlayerTimeStatus = 'set' | 'not_set' | 'not_discord'

export interface MatchAvailability {
  players: Array<{ id: number; name: string; status: PlayerTimeStatus }>
  // Half-hours from now on when every player who marked their hours is free.
  common: number[]
}

// When the players seated in a match are all free together. Players added by hand can't mark
// hours, and those who haven't yet are listed; the overlap covers everyone who has.
export function matchAvailability(db: Db, participantIds: number[]): MatchAvailability {
  const now = currentSlot()
  const players: MatchAvailability['players'] = []
  const marked: Array<Set<number>> = []
  for (const id of participantIds) {
    const row = db.prepare('SELECT name, discord_id, availability_updated_at FROM participants WHERE id = ?').get(id)
    if (!row) continue
    const status: PlayerTimeStatus =
      typeof row.discord_id !== 'string' ? 'not_discord' : row.availability_updated_at ? 'set' : 'not_set'
    players.push({ id, name: String(row.name), status })
    if (status === 'set') {
      marked.push(new Set(getAvailability(db, id).slots.filter((slot) => slot >= now)))
    }
  }
  const [first, ...rest] = marked
  const common = first ? [...first].filter((slot) => rest.every((set) => set.has(slot))).sort((a, b) => a - b) : []
  return { players, common }
}

export function saveAvailability(db: Db, participantId: number, slots: number[], timeZone: string | null): void {
  const from = currentSlot() - 48
  const until = currentSlot() + AHEAD_DAYS * 48
  const clean = [...new Set(slots)]
    .filter((slot) => Number.isInteger(slot) && slot >= from && slot <= until)
    .sort((a, b) => a - b)
  db.prepare(
    `UPDATE participants SET availability = ?, availability_time_zone = ?, availability_updated_at = ${NOW} WHERE id = ?`,
  ).run(JSON.stringify(clean), timeZone, participantId)
}
