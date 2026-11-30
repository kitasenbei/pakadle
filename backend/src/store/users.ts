import { createHash, randomBytes } from 'node:crypto'
import { and, asc, count, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import type { Db } from '../db'
import { events, invites, now, sessions, users } from '../schema'
import type { TrashedUser, User } from '../types'
import { ensureOwnerGrant } from './access'

const userColumns = {
  id: users.id,
  name: users.name,
  is_root: users.isRoot,
  invited_by: users.invitedBy,
  created_at: users.createdAt,
}

const sameName = (name: string) => sql`${users.name} = ${name.trim()} COLLATE NOCASE`

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function newToken(): string {
  return randomBytes(24).toString('hex')
}

// Accounts in the trash are invisible to these, so they cannot sign in or be added anywhere.
export function listUsers(db: Db): User[] {
  return db.select(userColumns).from(users).where(isNull(users.deletedAt)).orderBy(asc(users.id)).all()
}

export function getUser(db: Db, id: number): User | null {
  return (
    db
      .select(userColumns)
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .get() ?? null
  )
}

// Names are the handle people are added by, unique regardless of letter case.
export function findUserByName(db: Db, name: string): User | null {
  return (
    db
      .select(userColumns)
      .from(users)
      .where(and(sameName(name), isNull(users.deletedAt)))
      .get() ?? null
  )
}

// A handle in the trash stays taken, so restoring that account always works. exceptId lets
// someone keep their own handle while changing its letter case.
export function isHandleTaken(db: Db, name: string, exceptId: number | null = null): boolean {
  return Boolean(
    db
      .select({ id: users.id })
      .from(users)
      .where(and(sameName(name), sql`${users.id} IS NOT ${exceptId}`))
      .get(),
  )
}

export function renameUser(db: Db, id: number, name: string): void {
  db.update(users).set({ name: name.trim() }).where(eq(users.id, id)).run()
}

export function listTrashedUsers(db: Db): TrashedUser[] {
  const deleter = alias(users, 'deleter')
  return db
    .select({
      id: users.id,
      name: users.name,
      deleted_at: sql<string>`${users.deletedAt}`,
      deleted_by_name: deleter.name,
    })
    .from(users)
    .leftJoin(deleter, eq(deleter.id, users.deletedBy))
    .where(isNotNull(users.deletedAt))
    .orderBy(desc(users.deletedAt))
    .all()
}

export function isTrashedUser(db: Db, id: number): boolean {
  return Boolean(
    db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, id), isNotNull(users.deletedAt)))
      .get(),
  )
}

// Signs them out and voids any unused password link or invite; their password and access wait for a restore.
export function trashUser(db: Db, id: number, deletedBy: number): void {
  db.update(users)
    .set({ deletedAt: now, deletedBy, setupHash: null, setupExpiresAt: null })
    .where(eq(users.id, id))
    .run()
  db.delete(sessions).where(eq(sessions.userId, id)).run()
  // Their unused invites stop working too; a restore does not bring them back.
  db.delete(invites)
    .where(and(eq(invites.createdBy, id), isNull(invites.usedAt)))
    .run()
}

export function restoreUser(db: Db, id: number): void {
  db.update(users).set({ deletedAt: null, deletedBy: null }).where(eq(users.id, id)).run()
}

// Only the main account has a token: the ADMIN_TOKEN recovery key. Everyone else signs in with a password.
export function findRootByRecoveryKey(db: Db, key: string): User | null {
  return (
    db
      .select(userColumns)
      .from(users)
      .where(and(eq(users.tokenHash, hashToken(key)), eq(users.isRoot, true)))
      .get() ?? null
  )
}

export function insertUser(
  db: Db,
  user: { name: string; recoveryKey?: string; is_root?: boolean; invited_by?: number | null },
): User {
  // token_hash only means something for the main account; others get a value no key hashes to.
  const tokenHash = user.recoveryKey === undefined ? `none-${newToken()}` : hashToken(user.recoveryKey)
  const created = db
    .insert(users)
    .values({ name: user.name, tokenHash, isRoot: user.is_root ?? false, invitedBy: user.invited_by ?? null })
    .returning({ id: users.id })
    .get()
  return getUser(db, created.id) as User
}

export function deleteUser(db: Db, id: number): void {
  db.delete(users).where(eq(users.id, id)).run()
}

export function countEventsOwnedBy(db: Db, userId: number, includeTrashed = false): number {
  return (
    db
      .select({ total: count() })
      .from(events)
      .where(and(eq(events.ownerId, userId), includeTrashed ? undefined : isNull(events.deletedAt)))
      .get()?.total ?? 0
  )
}

export function ensureRootUser(db: Db, token: string): User {
  const existing = db.select({ id: users.id }).from(users).where(eq(users.isRoot, true)).get()
  let root: User
  if (existing) {
    db.update(users)
      .set({ tokenHash: hashToken(token) })
      .where(eq(users.id, existing.id))
      .run()
    root = getUser(db, existing.id) as User
  } else {
    root = insertUser(db, { name: 'Main account', recoveryKey: token, is_root: true })
  }
  ensureOwnerGrant(db, root)
  return root
}
