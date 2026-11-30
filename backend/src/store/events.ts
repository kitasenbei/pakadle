import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import type { Db } from '../db'
import { events, matches, participants, stages, users, now } from '../schema'
import type { Event, EventColor, EventSummary, TrashedEvent } from '../types'

const eventColumns = {
  id: events.id,
  owner_id: events.ownerId,
  name: events.name,
  description: events.description,
  color: events.color,
  discord_avatars: events.discordAvatars,
  image_focus_x: events.imageFocusX,
  image_focus_y: events.imageFocusY,
  created_at: events.createdAt,
  has_background: sql`${events.background} IS NOT NULL`.mapWith(Boolean),
  background_updated_at: events.backgroundUpdatedAt,
}

const countOf = (query: ReturnType<typeof sql>) => query.mapWith(Number)

export function listEventSummaries(db: Db, ownerId: number | null): EventSummary[] {
  return db
    .select({
      ...eventColumns,
      owner_name: users.name,
      participant_count: countOf(
        sql`(SELECT COUNT(*) FROM ${participants} WHERE ${participants.eventId} = ${events.id})`,
      ),
      total_matches: countOf(
        sql`(SELECT COUNT(*) FROM ${matches} JOIN ${stages} ON ${stages.id} = ${matches.stageId} WHERE ${stages.eventId} = ${events.id})`,
      ),
      completed_matches: countOf(
        sql`(SELECT COUNT(*) FROM ${matches} JOIN ${stages} ON ${stages.id} = ${matches.stageId}
          WHERE ${stages.eventId} = ${events.id} AND ${matches.isCompleted} = 1)`,
      ),
    })
    .from(events)
    .innerJoin(users, eq(users.id, events.ownerId))
    .where(and(isNull(events.deletedAt), ownerId === null ? undefined : eq(events.ownerId, ownerId)))
    .orderBy(desc(events.id))
    .all()
}

// Events in the trash are invisible here, so every route treats them as not found.
export function getEvent(db: Db, id: number): Event | null {
  return (
    db
      .select(eventColumns)
      .from(events)
      .where(and(eq(events.id, id), isNull(events.deletedAt)))
      .get() ?? null
  )
}

export function listTrashedEvents(db: Db): TrashedEvent[] {
  const owner = alias(users, 'owner')
  const deleter = alias(users, 'deleter')
  return db
    .select({
      id: events.id,
      name: events.name,
      owner_name: owner.name,
      deleted_at: sql<string>`${events.deletedAt}`,
      deleted_by_name: deleter.name,
    })
    .from(events)
    .innerJoin(owner, eq(owner.id, events.ownerId))
    .leftJoin(deleter, eq(deleter.id, events.deletedBy))
    .where(isNotNull(events.deletedAt))
    .orderBy(desc(events.deletedAt))
    .all()
}

export function isTrashedEvent(db: Db, id: number): boolean {
  return Boolean(
    db
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.id, id), isNotNull(events.deletedAt)))
      .get(),
  )
}

export function trashEvent(db: Db, id: number, deletedBy: number): void {
  db.update(events).set({ deletedAt: now, deletedBy }).where(eq(events.id, id)).run()
}

export function restoreEvent(db: Db, id: number): void {
  db.update(events).set({ deletedAt: null, deletedBy: null }).where(eq(events.id, id)).run()
}

export function insertEvent(
  db: Db,
  event: {
    owner_id: number
    name: string
    description?: string | null
    color?: EventColor | null
    discord_avatars?: boolean
  },
): Event {
  const created = db
    .insert(events)
    .values({
      ownerId: event.owner_id,
      name: event.name,
      description: event.description ?? null,
      color: event.color ?? null,
      discordAvatars: event.discord_avatars !== false,
    })
    .returning({ id: events.id })
    .get()
  return getEvent(db, created.id) as Event
}

export function updateEvent(
  db: Db,
  id: number,
  fields: {
    name?: string
    description?: string | null
    color?: EventColor | null
    discord_avatars?: boolean
    image_focus_x?: number
    image_focus_y?: number
  },
): void {
  const changes = {
    name: fields.name,
    description: fields.description,
    color: fields.color,
    discordAvatars: fields.discord_avatars,
    imageFocusX: fields.image_focus_x,
    imageFocusY: fields.image_focus_y,
  }
  if (Object.values(changes).every((value) => value === undefined)) {
    return
  }
  db.update(events).set(changes).where(eq(events.id, id)).run()
}

export function deleteEvent(db: Db, id: number): void {
  db.delete(events).where(eq(events.id, id)).run()
}

export interface EventBackground {
  data: Uint8Array
  type: string
}

export function getEventBackground(db: Db, id: number): EventBackground | null {
  const row = db
    .select({ data: events.background, type: events.backgroundType })
    .from(events)
    .where(eq(events.id, id))
    .get()
  return row?.data && row.type !== null ? { data: row.data, type: row.type } : null
}

// A new or removed image also drops its thumbnail, so the list never shows the old picture.
export function setEventBackground(db: Db, id: number, background: EventBackground | null): void {
  db.update(events)
    .set({
      background: background ? Buffer.from(background.data) : null,
      backgroundType: background?.type ?? null,
      backgroundUpdatedAt: now,
      thumbnail: null,
      thumbnailType: null,
    })
    .where(eq(events.id, id))
    .run()
}

// The small copy for the event list, or the full image while there is none yet.
export function getEventThumbnail(db: Db, id: number): EventBackground | null {
  const row = db
    .select({ data: events.thumbnail, type: events.thumbnailType })
    .from(events)
    .where(eq(events.id, id))
    .get()
  if (row?.data && row.type !== null) {
    return { data: row.data, type: row.type }
  }
  return getEventBackground(db, id)
}

export function setEventThumbnail(db: Db, id: number, thumbnail: EventBackground): void {
  db.update(events)
    .set({ thumbnail: Buffer.from(thumbnail.data), thumbnailType: thumbnail.type })
    .where(eq(events.id, id))
    .run()
}

export function playerStatus(db: Db, eventId: number, discordId: string): 'accepted' | 'pending' {
  const row = db
    .select({ isRegistered: participants.isRegistered })
    .from(participants)
    .where(and(eq(participants.eventId, eventId), eq(participants.discordId, discordId)))
    .get()
  return row?.isRegistered ? 'accepted' : 'pending'
}
