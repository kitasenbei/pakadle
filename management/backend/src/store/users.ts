import { createHash, randomBytes } from 'node:crypto'
import { type Db, NOW, type Row } from '../db'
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

// Accounts in the trash are invisible to these, so they cannot sign in or be added anywhere.
export function listUsers(db: Db): User[] {
  return db.prepare(`SELECT ${COLUMNS} FROM users WHERE deleted_at IS NULL ORDER BY id`).all().map(toUser)
}

export function getUser(db: Db, id: number): User | null {
  const row = db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ? AND deleted_at IS NULL`).get(id)
  return row ? toUser(row) : null
}

// Names are the handle people are added by, unique regardless of letter case.
export function findUserByName(db: Db, name: string): User | null {
  const row = db
    .prepare(`SELECT ${COLUMNS} FROM users WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL`)
    .get(name.trim())
  return row ? toUser(row) : null
}

// A handle in the trash stays taken, so restoring that account always works. exceptId lets
// someone keep their own handle while changing its letter case.
export function isHandleTaken(db: Db, name: string, exceptId: number | null = null): boolean {
  return Boolean(
    db.prepare('SELECT 1 FROM users WHERE name = ? COLLATE NOCASE AND id IS NOT ?').get(name.trim(), exceptId),
  )
}

export function renameUser(db: Db, id: number, name: string): void {
  db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name.trim(), id)
}

export interface TrashedUser {
  id: number
  name: string
  deleted_at: string
  deleted_by_name: string | null
}

export function listTrashedUsers(db: Db): TrashedUser[] {
  return db
    .prepare(
      `SELECT u.id, u.name, u.deleted_at, deleter.name AS deleted_by_name
      FROM users u
      LEFT JOIN users deleter ON deleter.id = u.deleted_by
      WHERE u.deleted_at IS NOT NULL
      ORDER BY u.deleted_at DESC`,
    )
    .all() as unknown as TrashedUser[]
}

export function isTrashedUser(db: Db, id: number): boolean {
  return Boolean(db.prepare('SELECT 1 FROM users WHERE id = ? AND deleted_at IS NOT NULL').get(id))
}

// Signs them out and voids any unused password link or invite; their password and access wait for a restore.
export function trashUser(db: Db, id: number, deletedBy: number): void {
  db.prepare(
    `UPDATE users SET deleted_at = ${NOW}, deleted_by = ?, setup_hash = NULL, setup_expires_at = NULL WHERE id = ?`,
  ).run(deletedBy, id)
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id)
  // Their unused invites stop working too; a restore does not bring them back.
  db.prepare('DELETE FROM invites WHERE created_by = ? AND used_at IS NULL').run(id)
}

export function restoreUser(db: Db, id: number): void {
  db.prepare('UPDATE users SET deleted_at = NULL, deleted_by = NULL WHERE id = ?').run(id)
}

// Only the main account has a token: the ADMIN_TOKEN recovery key. Everyone else signs in with a password.
export function findRootByRecoveryKey(db: Db, key: string): User | null {
  const row = db.prepare(`SELECT ${COLUMNS} FROM users WHERE token_hash = ? AND is_root = 1`).get(hashToken(key))
  return row ? toUser(row) : null
}

export function insertUser(
  db: Db,
  user: { name: string; recoveryKey?: string; is_root?: boolean; invited_by?: number | null },
): User {
  // token_hash only means something for the main account; others get a value no key hashes to.
  const tokenHash = user.recoveryKey === undefined ? `none-${newToken()}` : hashToken(user.recoveryKey)
  const result = db
    .prepare('INSERT INTO users (name, token_hash, is_root, invited_by) VALUES (?, ?, ?, ?)')
    .run(user.name, tokenHash, user.is_root ? 1 : 0, user.invited_by ?? null)
  return getUser(db, Number(result.lastInsertRowid)) as User
}

export function deleteUser(db: Db, id: number): void {
  db.prepare('DELETE FROM users WHERE id = ?').run(id)
}

export function countEventsOwnedBy(db: Db, userId: number, includeTrashed = false): number {
  const where = includeTrashed ? '' : ' AND deleted_at IS NULL'
  return Number(db.prepare(`SELECT COUNT(*) AS total FROM events WHERE owner_id = ?${where}`).get(userId)?.total ?? 0)
}

export function ensureRootUser(db: Db, token: string): User {
  const existing = db.prepare('SELECT id FROM users WHERE is_root = 1').get()
  let root: User
  if (existing) {
    const id = Number(existing.id)
    db.prepare('UPDATE users SET token_hash = ? WHERE id = ?').run(hashToken(token), id)
    root = getUser(db, id) as User
  } else {
    root = insertUser(db, { name: 'Main account', recoveryKey: token, is_root: true })
  }
  ensureOwnerGrant(db, root)
  return root
}
