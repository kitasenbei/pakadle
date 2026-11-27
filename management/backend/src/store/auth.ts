import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { type Db, NOW } from '../db'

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
export function hashPassword(password: string): string {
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
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId)
  return typeof row?.password_hash === 'string' ? row.password_hash : null
}

export function setPassword(db: Db, userId: number, password: string): void {
  db.prepare('UPDATE users SET password_hash = ?, setup_hash = NULL, setup_expires_at = NULL WHERE id = ?').run(
    hashPassword(password),
    userId,
  )
}

export function createSession(db: Db, userId: number, remember: boolean): { token: string; expiresAt: string } {
  const token = secret()
  const expiresAt = inDays(remember ? REMEMBERED_DAYS : SESSION_DAYS)
  db.prepare('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    userId,
    sha256(token),
    expiresAt,
  )
  return { token, expiresAt }
}

export function sessionUserId(db: Db, token: string): number | null {
  const row = db.prepare(`SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ${NOW}`).get(sha256(token))
  return row ? Number(row.user_id) : null
}

export function deleteSession(db: Db, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token))
}

export function deleteSessionsOf(db: Db, userId: number, except: string | null = null): void {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash IS NOT ?').run(
    userId,
    except === null ? null : sha256(except),
  )
}

// A new setup link signs the person out everywhere and clears their password until they use it,
// so a reset locks out whoever might have had the old one.
export function issueSetup(db: Db, userId: number): { code: string; expiresAt: string } {
  const code = secret()
  const expiresAt = inDays(SETUP_DAYS)
  db.prepare('UPDATE users SET password_hash = NULL, setup_hash = ?, setup_expires_at = ? WHERE id = ?').run(
    sha256(code),
    expiresAt,
    userId,
  )
  deleteSessionsOf(db, userId)
  return { code, expiresAt }
}

export function setupUserId(db: Db, code: string): number | null {
  const row = db.prepare(`SELECT id FROM users WHERE setup_hash = ? AND setup_expires_at > ${NOW}`).get(sha256(code))
  return row ? Number(row.id) : null
}

const PLAYER_SESSION_HOURS = 12

export function createPlayerSession(db: Db, discordId: string, name: string): string {
  const token = secret()
  const expires = new Date(Date.now() + PLAYER_SESSION_HOURS * 60 * 60 * 1000).toISOString()
  db.prepare('INSERT INTO player_sessions (token_hash, discord_id, name, expires_at) VALUES (?, ?, ?, ?)').run(
    sha256(token),
    discordId,
    name,
    expires,
  )
  return token
}

export function findPlayerSession(db: Db, token: string): { discord_id: string; name: string } | null {
  const row = db
    .prepare(`SELECT discord_id, name FROM player_sessions WHERE token_hash = ? AND expires_at > ${NOW}`)
    .get(sha256(token))
  return row ? { discord_id: String(row.discord_id), name: String(row.name) } : null
}

export function deletePlayerSession(db: Db, token: string): void {
  db.prepare('DELETE FROM player_sessions WHERE token_hash = ?').run(sha256(token))
}
