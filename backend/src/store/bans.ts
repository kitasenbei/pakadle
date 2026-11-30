import { and, count, desc, eq, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import type { Db } from '../db'
import { bans, users } from '../schema'
import type { Ban } from '../types'

export function isBanned(db: Db, ownerId: number, discordId: string): boolean {
  return Boolean(
    db
      .select({ id: bans.id })
      .from(bans)
      .where(and(eq(bans.ownerId, ownerId), eq(bans.discordId, discordId)))
      .get(),
  )
}

export function addBan(
  db: Db,
  ban: { ownerId: number; discordId: string; name: string; bannedBy: number; eventId?: number },
): void {
  db.insert(bans)
    .values({
      ownerId: ban.ownerId,
      discordId: ban.discordId,
      name: ban.name,
      bannedBy: ban.bannedBy,
      eventId: ban.eventId ?? null,
    })
    .onConflictDoNothing({ target: [bans.ownerId, bans.discordId] })
    .run()
}

// One organizer's bans, or everyone's when ownerId is null, newest first: a page of them whose
// name contains the search text, and how many match in all.
export function listBans(
  db: Db,
  ownerId: number | null,
  query: { search: string; offset: number; limit: number },
): { bans: Ban[]; total: number } {
  const like = `%${query.search.replace(/[\\%_]/g, (character) => `\\${character}`)}%`
  const where = and(
    ownerId === null ? undefined : eq(bans.ownerId, ownerId),
    sql`${bans.name} LIKE ${like} ESCAPE '\\'`,
  )
  const total = db.select({ total: count() }).from(bans).where(where).get()?.total ?? 0
  const owner = alias(users, 'owner')
  const bannedBy = alias(users, 'banned_by_user')
  const page = db
    .select({
      id: bans.id,
      name: bans.name,
      owner_name: owner.name,
      banned_by_name: bannedBy.name,
      created_at: bans.createdAt,
    })
    .from(bans)
    .innerJoin(owner, eq(owner.id, bans.ownerId))
    .leftJoin(bannedBy, eq(bannedBy.id, bans.bannedBy))
    .where(where)
    .orderBy(desc(bans.createdAt), desc(bans.id))
    .limit(query.limit)
    .offset(query.offset)
    .all()
  return { bans: page, total }
}

export function deleteBan(db: Db, ownerId: number | null, banId: number): boolean {
  const deleted = db
    .delete(bans)
    .where(and(eq(bans.id, banId), ownerId === null ? undefined : eq(bans.ownerId, ownerId)))
    .run()
  return Number(deleted.changes) > 0
}

// The people banned while signed up for this event, for its participants list.
export function listEventBans(db: Db, eventId: number): Array<{ id: number; name: string; created_at: string }> {
  return db
    .select({ id: bans.id, name: bans.name, created_at: bans.createdAt })
    .from(bans)
    .where(eq(bans.eventId, eventId))
    .orderBy(desc(bans.createdAt), desc(bans.id))
    .all()
}
