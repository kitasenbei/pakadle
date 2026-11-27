import { createHash, randomBytes } from 'node:crypto'
import { type Db, NOW } from '../db'
import type { GrantScope } from '../types'

const INVITE_DAYS = 7

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export interface InviteAccess {
  policy_id: number
  scope: GrantScope
  event_id: number | null
}

export interface Invite {
  id: number
  created_by: number | null
  created_by_name: string | null
  policy_id: number | null
  policy_name: string | null
  scope: GrantScope | null
  event_id: number | null
  event_name: string | null
  expires_at: string
}

const SELECT = `SELECT i.id, i.created_by, creator.name AS created_by_name, i.policy_id, p.name AS policy_name,
    i.scope, i.event_id, e.name AS event_name, i.expires_at
  FROM invites i
  LEFT JOIN users creator ON creator.id = i.created_by
  LEFT JOIN policies p ON p.id = i.policy_id
  LEFT JOIN events e ON e.id = i.event_id`

const PENDING = `i.used_at IS NULL AND i.expires_at > ${NOW}`

export function createInvite(
  db: Db,
  createdBy: number,
  access: InviteAccess | null,
): { id: number; code: string; expiresAt: string } {
  const code = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString()
  const result = db
    .prepare(
      'INSERT INTO invites (code_hash, created_by, policy_id, scope, event_id, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(sha256(code), createdBy, access?.policy_id ?? null, access?.scope ?? null, access?.event_id ?? null, expiresAt)
  return { id: Number(result.lastInsertRowid), code, expiresAt }
}

// Unused, unexpired invites; createdBy narrows them to one person's.
export function listPendingInvites(db: Db, createdBy: number | null): Invite[] {
  return db
    .prepare(`${SELECT} WHERE ${PENDING} AND (? IS NULL OR i.created_by = ?) ORDER BY i.id DESC`)
    .all(createdBy, createdBy) as unknown as Invite[]
}

export function getPendingInvite(db: Db, id: number): Invite | null {
  const row = db.prepare(`${SELECT} WHERE i.id = ? AND ${PENDING}`).get(id)
  return row ? (row as unknown as Invite) : null
}

export function findPendingInviteByCode(db: Db, code: string): Invite | null {
  const row = db.prepare(`${SELECT} WHERE i.code_hash = ? AND ${PENDING}`).get(sha256(code))
  return row ? (row as unknown as Invite) : null
}

export function markInviteUsed(db: Db, id: number, userId: number): void {
  db.prepare(`UPDATE invites SET used_by = ?, used_at = ${NOW} WHERE id = ?`).run(userId, id)
}

export function deleteInvite(db: Db, id: number): void {
  db.prepare('DELETE FROM invites WHERE id = ?').run(id)
}
