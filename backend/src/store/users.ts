import { createHash, randomBytes } from 'node:crypto'
import type { Db, Row } from '../db'
import type { User } from '../types'
import { ensureOwnerGrant } from './access'

const COLUMNS = 'id, name, is_root, invited_by, created_at'

function toUser(row: Row): User {
  return {
    ...(row as unknown as User),
    is_root: row.is_root === 1,
    invited_by: row.invited_by === null ? null : Number(row.invited_by),
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function newToken(): string {
  return randomBytes(24).toString('hex')
}

export function listUsers(db: Db): User[] {
  return db.prepare(`SELECT ${COLUMNS} FROM users ORDER BY id`).all().map(toUser)
}

export function getUser(db: Db, id: number): User | null {
  const row = db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ?`).get(id)
  return row ? toUser(row) : null
}

export function findUserByToken(db: Db, token: string): User | null {
  const row = db.prepare(`SELECT ${COLUMNS} FROM users WHERE token_hash = ?`).get(hashToken(token))
  return row ? toUser(row) : null
}

export function insertUser(
  db: Db,
  user: { name: string; token: string; is_root?: boolean; invited_by?: number | null },
): User {
  const result = db
    .prepare('INSERT INTO users (name, token_hash, is_root, invited_by) VALUES (?, ?, ?, ?)')
    .run(user.name, hashToken(user.token), user.is_root ? 1 : 0, user.invited_by ?? null)
  return getUser(db, Number(result.lastInsertRowid)) as User
}

export function setUserToken(db: Db, id: number, token: string): void {
  db.prepare('UPDATE users SET token_hash = ? WHERE id = ?').run(hashToken(token), id)
}

export function deleteUser(db: Db, id: number): void {
  db.prepare('DELETE FROM users WHERE id = ?').run(id)
}

export function countEventsOwnedBy(db: Db, userId: number): number {
  return Number(db.prepare('SELECT COUNT(*) AS total FROM events WHERE owner_id = ?').get(userId)?.total ?? 0)
}

export function ensureRootUser(db: Db, token: string): User {
  const existing = db.prepare('SELECT id FROM users WHERE is_root = 1').get()
  let root: User
  if (existing) {
    const id = Number(existing.id)
    setUserToken(db, id, token)
    root = getUser(db, id) as User
  } else {
    root = insertUser(db, { name: 'Main account', token, is_root: true })
  }
  ensureOwnerGrant(db, root)
  return root
}
