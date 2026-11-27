import { type Db, type Row, updateRow } from '../db'
import type { Participant } from '../types'

const SELECT = `SELECT p.*,
  EXISTS (SELECT 1 FROM match_slots ms WHERE ms.participant_id = p.id) AS is_placed,
  (SELECT e.discord_avatars FROM events e WHERE e.id = p.event_id) AS show_avatar
  FROM participants p`

// Discord's picture for an account, or the default one Discord shows when there is none.
export function discordAvatarUrl(discordId: string, avatar: string | null): string {
  if (avatar) {
    return `https://cdn.discordapp.com/avatars/${discordId}/${avatar}.png?size=64`
  }
  return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(discordId) >> 22n) % 6n)}.png`
}

function toParticipant(row: Row): Participant {
  const {
    discord_id: discordId,
    discord_avatar: avatar,
    show_avatar: showAvatar,
    // The personal link and its session are secrets; availability itself has its own endpoint.
    availability_code: _code,
    availability: _availability,
    availability_time_zone: _timeZone,
    availability_session_hash: _session,
    availability_session_expires_at: _sessionExpires,
    availability_updated_at: availabilityUpdatedAt,
    ...rest
  } = row
  const fromDiscord = typeof discordId === 'string'
  return {
    ...(rest as unknown as Participant),
    is_registered: row.is_registered === 1,
    stays_playing: row.stays_playing === 1,
    is_placed: row.is_placed === 1,
    from_discord: fromDiscord,
    availability_set_at: typeof availabilityUpdatedAt === 'string' ? availabilityUpdatedAt : null,
    avatar_url:
      fromDiscord && showAvatar === 1 ? discordAvatarUrl(discordId, typeof avatar === 'string' ? avatar : null) : null,
  }
}

export interface ParticipantFields {
  name?: string
  is_registered?: boolean
  stays_playing?: boolean
}

export function listParticipants(db: Db, eventId: number): Participant[] {
  return db.prepare(`${SELECT} WHERE p.event_id = ? ORDER BY p.id`).all(eventId).map(toParticipant)
}

export function listRegisteredParticipants(db: Db, eventId: number): Participant[] {
  return db
    .prepare(`${SELECT} WHERE p.event_id = ? AND p.is_registered = 1 ORDER BY p.id`)
    .all(eventId)
    .map(toParticipant)
}

export function getParticipant(db: Db, id: number): Participant | null {
  const row = db.prepare(`${SELECT} WHERE p.id = ?`).get(id)
  return row ? toParticipant(row) : null
}

export function insertParticipant(
  db: Db,
  eventId: number,
  participant: { name: string; is_registered?: boolean },
): Participant {
  const result = db
    .prepare('INSERT INTO participants (event_id, name, is_registered) VALUES (?, ?, ?)')
    .run(eventId, participant.name, (participant.is_registered ?? true) ? 1 : 0)
  return getParticipant(db, Number(result.lastInsertRowid)) as Participant
}

export function updateParticipant(db: Db, id: number, fields: ParticipantFields): void {
  updateRow(db, 'participants', id, { ...fields })
}

export function deleteParticipant(db: Db, id: number): void {
  db.prepare('UPDATE match_slots SET placing = NULL, score = NULL, forfeited = 0 WHERE participant_id = ?').run(id)
  db.prepare('DELETE FROM participants WHERE id = ?').run(id)
}

export function setActiveParticipants(db: Db, eventId: number, ids: number[]): void {
  db.prepare('UPDATE participants SET stays_playing = 0 WHERE event_id = ?').run(eventId)
  const statement = db.prepare('UPDATE participants SET stays_playing = 1 WHERE id = ?')
  for (const id of ids) {
    statement.run(id)
  }
}

// Only for checks on the server; it never goes out with a participant.
export function discordIdOf(db: Db, participantId: number): string | null {
  const row = db.prepare('SELECT discord_id FROM participants WHERE id = ?').get(participantId)
  return typeof row?.discord_id === 'string' ? row.discord_id : null
}
