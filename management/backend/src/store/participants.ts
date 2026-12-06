import { type SQL, and, asc, eq, isNull, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { events, matchSlots, participants } from '../schema'
import type { Participant } from '../types'

// Discord's picture for an account, or the default one Discord shows when there is none.
export function discordAvatarUrl(discordId: string, avatar: string | null): string {
  if (avatar) {
    return `https://cdn.discordapp.com/avatars/${discordId}/${avatar}.png?size=64`
  }
  return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(discordId) >> 22n) % 6n)}.png`
}

// The personal link and its session are secrets; availability itself has its own endpoint.
function selectParticipants(db: Db, where: SQL | undefined): Participant[] {
  return db
    .select({
      id: participants.id,
      event_id: participants.eventId,
      name: participants.name,
      is_registered: participants.isRegistered,
      stays_playing: participants.staysPlaying,
      created_at: participants.createdAt,
      discordId: participants.discordId,
      discordAvatar: participants.discordAvatar,
      availabilityUpdatedAt: participants.availabilityUpdatedAt,
      is_placed:
        sql`EXISTS (SELECT 1 FROM ${matchSlots} WHERE ${matchSlots.participantId} = ${participants.id})`.mapWith(
          Boolean,
        ),
      showAvatar:
        sql`(SELECT ${events.discordAvatars} FROM ${events} WHERE ${events.id} = ${participants.eventId})`.mapWith(
          Boolean,
        ),
    })
    .from(participants)
    .where(where)
    .orderBy(asc(participants.id))
    .all()
    .map(({ discordId, discordAvatar, availabilityUpdatedAt, showAvatar, ...rest }) => ({
      ...rest,
      from_discord: discordId !== null,
      availability_set_at: availabilityUpdatedAt,
      avatar_url: discordId !== null && showAvatar ? discordAvatarUrl(discordId, discordAvatar) : null,
    }))
}

export interface ParticipantFields {
  name?: string
  is_registered?: boolean
  stays_playing?: boolean
}

export function listParticipants(db: Db, eventId: number): Participant[] {
  return selectParticipants(db, eq(participants.eventId, eventId))
}

export function listRegisteredParticipants(db: Db, eventId: number): Participant[] {
  return selectParticipants(db, and(eq(participants.eventId, eventId), eq(participants.isRegistered, true)))
}

export function getParticipant(db: Db, id: number): Participant | null {
  return selectParticipants(db, eq(participants.id, id))[0] ?? null
}

export function insertParticipant(
  db: Db,
  eventId: number,
  participant: { name: string; is_registered?: boolean },
): Participant {
  const { id } = db
    .insert(participants)
    .values({ eventId, name: participant.name, isRegistered: participant.is_registered ?? true })
    .returning({ id: participants.id })
    .get()
  return getParticipant(db, id) as Participant
}

export function updateParticipant(db: Db, id: number, fields: ParticipantFields): void {
  const changes = { name: fields.name, isRegistered: fields.is_registered, staysPlaying: fields.stays_playing }
  if (Object.values(changes).every((value) => value === undefined)) {
    return
  }
  db.update(participants).set(changes).where(eq(participants.id, id)).run()
}

export function deleteParticipant(db: Db, id: number): void {
  db.update(matchSlots)
    .set({ placing: null, score: null, forfeited: false })
    .where(eq(matchSlots.participantId, id))
    .run()
  db.delete(participants).where(eq(participants.id, id)).run()
}

export function setActiveParticipants(db: Db, eventId: number, ids: number[]): void {
  db.update(participants).set({ staysPlaying: false }).where(eq(participants.eventId, eventId)).run()
  for (const id of ids) {
    db.update(participants).set({ staysPlaying: true }).where(eq(participants.id, id)).run()
  }
}

// Only for checks on the server; it never goes out with a participant.
export function discordIdOf(db: Db, participantId: number): string | null {
  return (
    db.select({ discordId: participants.discordId }).from(participants).where(eq(participants.id, participantId)).get()
      ?.discordId ?? null
  )
}

export function playsInAnyEvent(db: Db, discordId: string): boolean {
  return Boolean(
    db
      .select({ id: participants.id })
      .from(participants)
      .innerJoin(events, eq(events.id, participants.eventId))
      .where(and(eq(participants.discordId, discordId), isNull(events.deletedAt)))
      .get(),
  )
}
