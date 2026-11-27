import { type Db, type Row, type SqlValue, toSql, updateRow } from '../db'
import { discordAvatarUrl } from './participants'
import type { Advancement, Match, MatchSlot, MatchStatus } from '../types'

type MatchRow = Omit<Match, 'slots' | 'advancements'>

function toMatchRow(row: Row): MatchRow {
  return {
    ...(row as unknown as MatchRow),
    is_completed: row.is_completed === 1,
    is_bye: row.is_bye === 1,
  }
}

function toSlot(row: Row): MatchSlot {
  return {
    slot: Number(row.slot),
    participant_id: row.participant_id === null ? null : Number(row.participant_id),
    participant_name: typeof row.participant_name === 'string' ? row.participant_name : null,
    avatar_url:
      typeof row.discord_id === 'string' && row.show_avatar === 1
        ? discordAvatarUrl(row.discord_id, typeof row.discord_avatar === 'string' ? row.discord_avatar : null)
        : null,
    score: row.score === null ? null : Number(row.score),
    placing: row.placing === null ? null : Number(row.placing),
    forfeited: row.forfeited === 1,
  }
}

function attach(db: Db, rows: MatchRow[], where: string, params: SqlValue[]): Match[] {
  const slots = new Map<number, MatchSlot[]>()
  const advancements = new Map<number, Advancement[]>()
  const scope = `SELECT id FROM matches ${where}`
  for (const row of db
    .prepare(
      `SELECT ms.*, p.name AS participant_name, p.discord_id, p.discord_avatar,
        (SELECT e.discord_avatars FROM events e WHERE e.id = p.event_id) AS show_avatar
      FROM match_slots ms
      LEFT JOIN participants p ON p.id = ms.participant_id
      WHERE ms.match_id IN (${scope})
      ORDER BY ms.match_id, ms.slot`,
    )
    .all(...params)) {
    const matchId = Number(row.match_id)
    slots.set(matchId, [...(slots.get(matchId) ?? []), toSlot(row)])
  }
  for (const row of db
    .prepare(`SELECT * FROM advancements WHERE source_match_id IN (${scope}) ORDER BY source_match_id, placing`)
    .all(...params)) {
    const matchId = Number(row.source_match_id)
    advancements.set(matchId, [
      ...(advancements.get(matchId) ?? []),
      { placing: Number(row.placing), target_match_id: Number(row.target_match_id) },
    ])
  }
  return rows.map((row) => ({
    ...row,
    slots: slots.get(row.id) ?? [],
    advancements: advancements.get(row.id) ?? [],
  }))
}

interface MatchFilter {
  eventId?: number
  stageId?: number
}

export function listMatches(db: Db, filter: MatchFilter): Match[] {
  const conditions: string[] = []
  const params: SqlValue[] = []
  if (filter.eventId !== undefined) {
    conditions.push('stage_id IN (SELECT id FROM stages WHERE event_id = ?)')
    params.push(filter.eventId)
  }
  if (filter.stageId !== undefined) {
    conditions.push('stage_id = ?')
    params.push(filter.stageId)
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const rows = db
    .prepare(`SELECT * FROM matches ${where} ORDER BY id`)
    .all(...params)
    .map(toMatchRow)
  return attach(db, rows, where, params)
}

export function getMatch(db: Db, id: number): Match | null {
  const row = db.prepare('SELECT * FROM matches WHERE id = ?').get(id)
  return row ? (attach(db, [toMatchRow(row)], 'WHERE id = ?', [id])[0] ?? null) : null
}

export interface NewMatch {
  stage_id: number
  round_name?: string | null
  slot_count?: number
  participant_ids?: Array<number | null>
  scheduled_time?: string | null
  referee_name?: string | null
  rematch_of_match_id?: number | null
}

export function insertMatch(db: Db, match: NewMatch): Match {
  const result = db
    .prepare(
      `INSERT INTO matches (stage_id, round_name, scheduled_time, referee_name, rematch_of_match_id)
      VALUES (?, ?, ?, ?, ?)`,
    )
    .run(
      match.stage_id,
      match.round_name ?? null,
      match.scheduled_time ?? null,
      match.referee_name ?? null,
      match.rematch_of_match_id ?? null,
    )
  const id = Number(result.lastInsertRowid)
  const participants = match.participant_ids ?? []
  const slotCount = Math.max(match.slot_count ?? 2, participants.length)
  const insertSlot = db.prepare('INSERT INTO match_slots (match_id, slot, participant_id) VALUES (?, ?, ?)')
  for (let slot = 0; slot < slotCount; slot++) {
    insertSlot.run(id, slot, participants[slot] ?? null)
  }
  return getMatch(db, id) as Match
}

export interface MatchFields {
  round_name?: string | null
  match_status?: MatchStatus
  is_completed?: boolean
  is_bye?: boolean
  scheduled_time?: string | null
  match_link?: string | null
  referee_name?: string | null
  forfeit_reason?: string | null
  rematch_if_winner_of_match_id?: number | null
}

export function updateMatchFields(db: Db, id: number, fields: MatchFields): void {
  updateRow(db, 'matches', id, { ...fields })
}

export interface SlotFields {
  participant_id?: number | null
  score?: number | null
  placing?: number | null
  forfeited?: boolean
}

export function updateSlot(db: Db, matchId: number, slot: number, fields: SlotFields): void {
  const entries = Object.entries(fields).filter(
    (entry): entry is [string, number | boolean | null] => entry[1] !== undefined,
  )
  if (entries.length === 0) {
    return
  }
  db.prepare(
    `UPDATE match_slots SET ${entries.map(([column]) => `${column} = ?`).join(', ')} WHERE match_id = ? AND slot = ?`,
  ).run(...entries.map(([, value]) => toSql(value)), matchId, slot)
}

export function setSlotCount(db: Db, matchId: number, slotCount: number): void {
  const current = Number(
    db.prepare('SELECT COUNT(*) AS total FROM match_slots WHERE match_id = ?').get(matchId)?.total ?? 0,
  )
  const insertSlot = db.prepare('INSERT INTO match_slots (match_id, slot) VALUES (?, ?)')
  for (let slot = current; slot < slotCount; slot++) {
    insertSlot.run(matchId, slot)
  }
  db.prepare('DELETE FROM match_slots WHERE match_id = ? AND slot >= ?').run(matchId, slotCount)
}

export function addAdvancement(db: Db, sourceMatchId: number, placing: number, targetMatchId: number): void {
  db.prepare('INSERT INTO advancements (source_match_id, placing, target_match_id) VALUES (?, ?, ?)').run(
    sourceMatchId,
    placing,
    targetMatchId,
  )
}

export function deleteMatch(db: Db, id: number): void {
  db.prepare('DELETE FROM matches WHERE id = ?').run(id)
}

export function findRematch(db: Db, matchId: number): Match | null {
  const row = db.prepare('SELECT id FROM matches WHERE rematch_of_match_id = ? ORDER BY id LIMIT 1').get(matchId)
  return row ? getMatch(db, Number(row.id)) : null
}

export function eventIdOfStage(db: Db, stageId: number): number | null {
  const row = db.prepare('SELECT event_id FROM stages WHERE id = ?').get(stageId)
  return row ? Number(row.event_id) : null
}
