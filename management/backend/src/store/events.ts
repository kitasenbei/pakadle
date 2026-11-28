import { type Db, NOW, type Row, updateRow } from '../db'
import type { Event, EventColor, EventSummary } from '../types'

const COLUMNS = `e.id, e.owner_id, e.name, e.description, e.color, e.discord_avatars, e.image_focus_x, e.image_focus_y, e.created_at,
  e.background IS NOT NULL AS has_background, e.background_updated_at`

function toEvent<T extends Event>(row: Row): T {
  return {
    ...(row as unknown as T),
    has_background: row.has_background === 1,
    discord_avatars: row.discord_avatars === 1,
  }
}

export function listEventSummaries(db: Db, ownerId: number | null): EventSummary[] {
  return db
    .prepare(
      `SELECT ${COLUMNS}, u.name AS owner_name,
        (SELECT COUNT(*) FROM participants p WHERE p.event_id = e.id) AS participant_count,
        (SELECT COUNT(*) FROM matches m JOIN stages s ON s.id = m.stage_id WHERE s.event_id = e.id) AS total_matches,
        (SELECT COUNT(*) FROM matches m JOIN stages s ON s.id = m.stage_id
          WHERE s.event_id = e.id AND m.is_completed = 1) AS completed_matches
      FROM events e
      JOIN users u ON u.id = e.owner_id
      WHERE e.deleted_at IS NULL AND (? IS NULL OR e.owner_id = ?)
      ORDER BY e.id DESC`,
    )
    .all(ownerId, ownerId)
    .map((row) => toEvent<EventSummary>(row))
}

// Events in the trash are invisible here, so every route treats them as not found.
export function getEvent(db: Db, id: number): Event | null {
  const row = db.prepare(`SELECT ${COLUMNS} FROM events e WHERE e.id = ? AND e.deleted_at IS NULL`).get(id)
  return row ? toEvent<Event>(row) : null
}

export interface TrashedEvent {
  id: number
  name: string
  owner_name: string
  deleted_at: string
  deleted_by_name: string | null
}

export function listTrashedEvents(db: Db): TrashedEvent[] {
  return db
    .prepare(
      `SELECT e.id, e.name, owner.name AS owner_name, e.deleted_at, deleter.name AS deleted_by_name
      FROM events e
      JOIN users owner ON owner.id = e.owner_id
      LEFT JOIN users deleter ON deleter.id = e.deleted_by
      WHERE e.deleted_at IS NOT NULL
      ORDER BY e.deleted_at DESC`,
    )
    .all() as unknown as TrashedEvent[]
}

export function isTrashedEvent(db: Db, id: number): boolean {
  return Boolean(db.prepare('SELECT 1 FROM events WHERE id = ? AND deleted_at IS NOT NULL').get(id))
}

export function trashEvent(db: Db, id: number, deletedBy: number): void {
  db.prepare(`UPDATE events SET deleted_at = ${NOW}, deleted_by = ? WHERE id = ?`).run(deletedBy, id)
}

export function restoreEvent(db: Db, id: number): void {
  db.prepare('UPDATE events SET deleted_at = NULL, deleted_by = NULL WHERE id = ?').run(id)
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
  const result = db
    .prepare('INSERT INTO events (owner_id, name, description, color, discord_avatars) VALUES (?, ?, ?, ?, ?)')
    .run(
      event.owner_id,
      event.name,
      event.description ?? null,
      event.color ?? null,
      event.discord_avatars === false ? 0 : 1,
    )
  return getEvent(db, Number(result.lastInsertRowid)) as Event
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
  updateRow(db, 'events', id, { ...fields })
}

export function deleteEvent(db: Db, id: number): void {
  db.prepare('DELETE FROM events WHERE id = ?').run(id)
}

export interface EventBackground {
  data: Uint8Array
  type: string
}

export function getEventBackground(db: Db, id: number): EventBackground | null {
  const row = db.prepare('SELECT background, background_type FROM events WHERE id = ?').get(id)
  if (!row || !(row.background instanceof Uint8Array) || typeof row.background_type !== 'string') {
    return null
  }
  return { data: row.background, type: row.background_type }
}

// A new or removed image also drops its thumbnail, so the list never shows the old picture.
export function setEventBackground(db: Db, id: number, background: EventBackground | null): void {
  db.prepare(
    `UPDATE events SET background = ?, background_type = ?, background_updated_at = ${NOW},
      thumbnail = NULL, thumbnail_type = NULL WHERE id = ?`,
  ).run(background?.data ?? null, background?.type ?? null, id)
}

// The small copy for the event list, or the full image while there is none yet.
export function getEventThumbnail(db: Db, id: number): EventBackground | null {
  const row = db.prepare('SELECT thumbnail, thumbnail_type FROM events WHERE id = ?').get(id)
  if (row && row.thumbnail instanceof Uint8Array && typeof row.thumbnail_type === 'string') {
    return { data: row.thumbnail, type: row.thumbnail_type }
  }
  return getEventBackground(db, id)
}

export function setEventThumbnail(db: Db, id: number, thumbnail: EventBackground): void {
  db.prepare('UPDATE events SET thumbnail = ?, thumbnail_type = ? WHERE id = ?').run(thumbnail.data, thumbnail.type, id)
}
