import { randomBytes } from 'node:crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { events, participants } from '../schema'

export interface Registration {
  event_id: number
  event_name: string
  code: string | null
  open: boolean
  limit: number | null
  player_limit: number | null
  participants: number
  approved: number
}

const registrationColumns = {
  event_id: events.id,
  event_name: events.name,
  code: events.registrationCode,
  open: events.registrationOpen,
  limit: events.registrationLimit,
  player_limit: events.playerLimit,
  participants: sql`(SELECT COUNT(*) FROM ${participants} WHERE ${participants.eventId} = ${events.id})`.mapWith(
    Number,
  ),
  approved:
    sql`(SELECT COUNT(*) FROM ${participants} WHERE ${participants.eventId} = ${events.id} AND ${participants.isRegistered} = 1)`.mapWith(
      Number,
    ),
}

export function getRegistration(db: Db, eventId: number): Registration {
  return db.select(registrationColumns).from(events).where(eq(events.id, eventId)).get() as Registration
}

// Only events outside the trash can be registered for.
export function findRegistrationByCode(db: Db, code: string): Registration | null {
  return (
    db
      .select(registrationColumns)
      .from(events)
      .where(and(eq(events.registrationCode, code), isNull(events.deletedAt)))
      .get() ?? null
  )
}

export function updateRegistration(
  db: Db,
  eventId: number,
  changes: { open?: boolean; limit?: number | null; playerLimit?: number | null; newLink?: boolean },
): void {
  const current = getRegistration(db, eventId)
  // The link is made the first time registration opens, and replaced on request, which
  // stops the old one working.
  const code =
    changes.newLink || (current.code === null && changes.open) ? randomBytes(12).toString('base64url') : current.code
  db.update(events)
    .set({
      registrationCode: code,
      registrationOpen: changes.open ?? current.open,
      registrationLimit: changes.limit === undefined ? current.limit : changes.limit,
      playerLimit: changes.playerLimit === undefined ? current.player_limit : changes.playerLimit,
    })
    .where(eq(events.id, eventId))
    .run()
}

// Adds a Discord sign-up as a participant waiting for the organizer's approval. Signing up
// twice for the same event changes nothing.
export function addDiscordParticipant(
  db: Db,
  eventId: number,
  discord: { id: string; name: string; avatar: string | null },
): 'added' | 'already' {
  const { id: discordId, name, avatar } = discord
  const existing = db
    .select({ id: participants.id })
    .from(participants)
    .where(and(eq(participants.eventId, eventId), eq(participants.discordId, discordId)))
    .get()
  if (existing) {
    return 'already'
  }
  db.insert(participants).values({ eventId, name, isRegistered: false, discordId, discordAvatar: avatar }).run()
  return 'added'
}
