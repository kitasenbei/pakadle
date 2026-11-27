import { randomBytes } from 'node:crypto'
import type { Db } from '../db'

export interface Registration {
  event_id: number
  event_name: string
  code: string | null
  open: boolean
  limit: number | null
  participants: number
}

const SELECT = `SELECT e.id AS event_id, e.name AS event_name, e.registration_code AS code,
    e.registration_open AS open, e.registration_limit AS lim,
    (SELECT COUNT(*) FROM participants p WHERE p.event_id = e.id) AS participants
  FROM events e`

function toRegistration(row: Record<string, unknown>): Registration {
  return {
    event_id: Number(row.event_id),
    event_name: String(row.event_name),
    code: typeof row.code === 'string' ? row.code : null,
    open: row.open === 1,
    limit: row.lim === null ? null : Number(row.lim),
    participants: Number(row.participants),
  }
}

export function getRegistration(db: Db, eventId: number): Registration {
  return toRegistration(db.prepare(`${SELECT} WHERE e.id = ?`).get(eventId) as Record<string, unknown>)
}

// Only events outside the trash can be registered for.
export function findRegistrationByCode(db: Db, code: string): Registration | null {
  const row = db.prepare(`${SELECT} WHERE e.registration_code = ? AND e.deleted_at IS NULL`).get(code)
  return row ? toRegistration(row as Record<string, unknown>) : null
}

export function updateRegistration(
  db: Db,
  eventId: number,
  changes: { open?: boolean; limit?: number | null; newLink?: boolean },
): void {
  const current = getRegistration(db, eventId)
  // The link is made the first time registration opens, and replaced on request, which
  // stops the old one working.
  const code =
    changes.newLink || (current.code === null && changes.open) ? randomBytes(12).toString('base64url') : current.code
  db.prepare('UPDATE events SET registration_code = ?, registration_open = ?, registration_limit = ? WHERE id = ?').run(
    code,
    (changes.open ?? current.open) ? 1 : 0,
    changes.limit === undefined ? current.limit : changes.limit,
    eventId,
  )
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
    .prepare('SELECT 1 FROM participants WHERE event_id = ? AND discord_id = ?')
    .get(eventId, discordId)
  if (existing) {
    return 'already'
  }
  db.prepare(
    'INSERT INTO participants (event_id, name, is_registered, discord_id, discord_avatar) VALUES (?, ?, 0, ?, ?)',
  ).run(eventId, name, discordId, avatar)
  return 'added'
}
