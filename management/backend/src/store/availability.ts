import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, isNotNull, isNull } from 'drizzle-orm'
import { AVAILABILITY_AHEAD_DAYS } from '@pakadle/shared'
import type { Db } from '../db'
import { events, now, participants } from '../schema'
import type { Availability, MatchAvailability, PlayerTimeStatus } from '../types'

// A slot is one half-hour of real time, counted from the Unix epoch: floor(ms / 30 minutes).
const SLOT_MS = 30 * 60 * 1000
const SESSION_HOURS = 2

function currentSlot(): number {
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
    .select({
      participant_id: participants.id,
      participant_name: participants.name,
      event_id: events.id,
      event_name: events.name,
      discord_id: participants.discordId,
    })
    .from(participants)
    .innerJoin(events, eq(events.id, participants.eventId))
    .where(and(eq(participants.availabilityCode, code), isNotNull(participants.discordId), isNull(events.deletedAt)))
    .get()
  return row?.discord_id ? { ...row, discord_id: row.discord_id } : null
}

// The organizer's copy of the link. It is made once, and replaced on request.
export function availabilityCode(db: Db, participantId: number, renew: boolean): string {
  const existing = db
    .select({ code: participants.availabilityCode })
    .from(participants)
    .where(eq(participants.id, participantId))
    .get()?.code
  if (!renew && existing) {
    return existing
  }
  const code = randomBytes(12).toString('base64url')
  db.update(participants)
    .set({ availabilityCode: code, availabilitySessionHash: null, availabilitySessionExpiresAt: null })
    .where(eq(participants.id, participantId))
    .run()
  return code
}

// After Discord confirms who they are, the player gets a short session for this one participant.
export function startAvailabilitySession(db: Db, participantId: number): string {
  const token = randomBytes(32).toString('base64url')
  const expires = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000).toISOString()
  db.update(participants)
    .set({ availabilitySessionHash: sha256(token), availabilitySessionExpiresAt: expires })
    .where(eq(participants.id, participantId))
    .run()
  return token
}

export function hasAvailabilitySession(db: Db, participantId: number, token: string): boolean {
  return Boolean(
    db
      .select({ id: participants.id })
      .from(participants)
      .where(
        and(
          eq(participants.id, participantId),
          eq(participants.availabilitySessionHash, sha256(token)),
          gt(participants.availabilitySessionExpiresAt, now),
        ),
      )
      .get(),
  )
}

export function getAvailability(db: Db, participantId: number): Availability {
  const row = db
    .select({
      slots: participants.availability,
      time_zone: participants.availabilityTimeZone,
      updated_at: participants.availabilityUpdatedAt,
    })
    .from(participants)
    .where(eq(participants.id, participantId))
    .get()
  return {
    slots: row?.slots ? (JSON.parse(row.slots) as number[]) : [],
    time_zone: row?.time_zone ?? null,
    updated_at: row?.updated_at ?? null,
  }
}

// When the players seated in a match are all free together. Players added by hand can't mark
// hours, and those who haven't yet are listed; the overlap covers everyone who has.
export function matchAvailability(db: Db, participantIds: number[]): MatchAvailability {
  const now = currentSlot()
  const players: MatchAvailability['players'] = []
  const marked: Array<Set<number>> = []
  for (const id of participantIds) {
    const row = db
      .select({
        name: participants.name,
        discordId: participants.discordId,
        updatedAt: participants.availabilityUpdatedAt,
      })
      .from(participants)
      .where(eq(participants.id, id))
      .get()
    if (!row) continue
    const status: PlayerTimeStatus = row.discordId === null ? 'not_discord' : row.updatedAt ? 'set' : 'not_set'
    players.push({ id, name: row.name, status })
    if (status === 'set') {
      marked.push(new Set(getAvailability(db, id).slots.filter((slot) => slot >= now)))
    }
  }
  const [first, ...rest] = marked
  const common = first ? [...first].filter((slot) => rest.every((set) => set.has(slot))).sort((a, b) => a - b) : []
  return { players, common }
}

// Keeps marks from the past day onward, up to AVAILABILITY_AHEAD_DAYS ahead; older ones are history
// nobody schedules against.
export function saveAvailability(db: Db, participantId: number, slots: number[], timeZone: string | null): void {
  const from = currentSlot() - 48
  const until = currentSlot() + AVAILABILITY_AHEAD_DAYS * 48
  const clean = [...new Set(slots)]
    .filter((slot) => Number.isInteger(slot) && slot >= from && slot <= until)
    .sort((a, b) => a - b)
  db.update(participants)
    .set({ availability: JSON.stringify(clean), availabilityTimeZone: timeZone, availabilityUpdatedAt: now })
    .where(eq(participants.id, participantId))
    .run()
}
