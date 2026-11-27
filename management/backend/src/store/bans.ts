import type { Db } from '../db'

export interface Ban {
  id: number
  name: string
  owner_name: string
  banned_by_name: string | null
  created_at: string
}

export function isBanned(db: Db, ownerId: number, discordId: string): boolean {
  return Boolean(db.prepare('SELECT 1 FROM bans WHERE owner_id = ? AND discord_id = ?').get(ownerId, discordId))
}

export function addBan(db: Db, ban: { ownerId: number; discordId: string; name: string; bannedBy: number }): void {
  db.prepare(
    'INSERT INTO bans (owner_id, discord_id, name, banned_by) VALUES (?, ?, ?, ?) ON CONFLICT (owner_id, discord_id) DO NOTHING',
  ).run(ban.ownerId, ban.discordId, ban.name, ban.bannedBy)
}

// One organizer's bans, or everyone's when ownerId is null, newest first: a page of them whose
// name contains the search text, and how many match in all.
export function listBans(
  db: Db,
  ownerId: number | null,
  query: { search: string; offset: number; limit: number },
): { bans: Ban[]; total: number } {
  const where = `WHERE (? IS NULL OR b.owner_id = ?) AND b.name LIKE ? ESCAPE '\\'`
  const like = `%${query.search.replace(/[\\%_]/g, (character) => `\\${character}`)}%`
  const params = [ownerId, ownerId, like]
  const total = Number(db.prepare(`SELECT COUNT(*) AS total FROM bans b ${where}`).get(...params)?.total ?? 0)
  const bans = db
    .prepare(
      `SELECT b.id, b.name, owner.name AS owner_name, u.name AS banned_by_name, b.created_at FROM bans b
      JOIN users owner ON owner.id = b.owner_id
      LEFT JOIN users u ON u.id = b.banned_by
      ${where} ORDER BY b.created_at DESC, b.id DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, query.limit, query.offset) as unknown as Ban[]
  return { bans, total }
}

export function deleteBan(db: Db, ownerId: number | null, banId: number): boolean {
  return (
    db.prepare('DELETE FROM bans WHERE id = ? AND (? IS NULL OR owner_id = ?)').run(banId, ownerId, ownerId).changes > 0
  )
}
