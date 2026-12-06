import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { and, eq, gt, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { now, playerSessions, sessions, users } from '../schema'

// Remembered sessions last a month; others end with the browser and, at the latest, after a day.
const REMEMBERED_DAYS = 30
const SESSION_DAYS = 1
const SETUP_DAYS = 7
const SCRYPT = { N: 16384, r: 8, p: 1 }
const KEY_LENGTH = 64

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function secret(): string {
  return randomBytes(32).toString('base64url')
}

function inDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
}

// Stored as scrypt$N$r$p$salt$hash, so the cost can be raised later without breaking old hashes.
function hashPassword(password: string): string {
  const salt = randomBytes(16)
  const hash = scryptSync(password, salt, KEY_LENGTH, SCRYPT)
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$')
}

export function verifyPassword(password: string, stored: string): boolean {
  const [kind, N, r, p, salt, hash] = stored.split('$')
  if (kind !== 'scrypt' || !salt || !hash) {
    return false
  }
  const expected = Buffer.from(hash, 'base64')
  const actual = scryptSync(password, Buffer.from(salt, 'base64'), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  })
  return timingSafeEqual(actual, expected)
}

// A password hash to compare against when the handle does not exist, so a wrong handle
// takes as long to refuse as a wrong password and does not reveal which handles exist.
export const DECOY_HASH = hashPassword(secret())

export function passwordHashOf(db: Db, userId: number): string | null {
  return db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId)).get()?.hash ?? null
}

export function setPassword(db: Db, userId: number, password: string): void {
  db.update(users)
    .set({ passwordHash: hashPassword(password), setupHash: null, setupExpiresAt: null })
    .where(eq(users.id, userId))
    .run()
}

export function createSession(db: Db, userId: number, remember: boolean): { token: string; expiresAt: string } {
  const token = secret()
  const expiresAt = inDays(remember ? REMEMBERED_DAYS : SESSION_DAYS)
  db.insert(sessions)
    .values({ userId, tokenHash: sha256(token), expiresAt })
    .run()
  return { token, expiresAt }
}

export function sessionUserId(db: Db, token: string): number | null {
  const row = db
    .select({ userId: sessions.userId })
    .from(sessions)
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, now)))
    .get()
  return row?.userId ?? null
}

export function deleteSession(db: Db, token: string): void {
  db.delete(sessions)
    .where(eq(sessions.tokenHash, sha256(token)))
    .run()
}

export function deleteSessionsOf(db: Db, userId: number, except: string | null = null): void {
  const kept = except === null ? null : sha256(except)
  db.delete(sessions)
    .where(and(eq(sessions.userId, userId), sql`${sessions.tokenHash} IS NOT ${kept}`))
    .run()
}

// A new setup link signs the person out everywhere and clears their password until they use it,
// so a reset locks out whoever might have had the old one.
export function issueSetup(db: Db, userId: number): { code: string; expiresAt: string } {
  const code = secret()
  const expiresAt = inDays(SETUP_DAYS)
  db.update(users)
    .set({ passwordHash: null, setupHash: sha256(code), setupExpiresAt: expiresAt })
    .where(eq(users.id, userId))
    .run()
  deleteSessionsOf(db, userId)
  return { code, expiresAt }
}

export function setupUserId(db: Db, code: string): number | null {
  const row = db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.setupHash, sha256(code)), gt(users.setupExpiresAt, now)))
    .get()
  return row?.id ?? null
}

const PLAYER_SESSION_HOURS = 12

export function createPlayerSession(db: Db, discordId: string, name: string): string {
  const token = secret()
  const expires = new Date(Date.now() + PLAYER_SESSION_HOURS * 60 * 60 * 1000).toISOString()
  db.insert(playerSessions)
    .values({ tokenHash: sha256(token), discordId, name, expiresAt: expires })
    .run()
  return token
}

export function findPlayerSession(db: Db, token: string): { discord_id: string; name: string } | null {
  return (
    db
      .select({ discord_id: playerSessions.discordId, name: playerSessions.name })
      .from(playerSessions)
      .where(and(eq(playerSessions.tokenHash, sha256(token)), gt(playerSessions.expiresAt, now)))
      .get() ?? null
  )
}

export function deletePlayerSession(db: Db, token: string): void {
  db.delete(playerSessions)
    .where(eq(playerSessions.tokenHash, sha256(token)))
    .run()
}
