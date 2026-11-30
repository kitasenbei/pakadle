import { type SQL, and, asc, count, eq, gte, inArray, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { advancements, events, matchSlots, matches, now, participants, stages } from '../schema'
import type { Advancement, Match, MatchSlot, MatchStatus } from '../types'
import { discordAvatarUrl } from './participants'

const matchColumns = {
  id: matches.id,
  stage_id: matches.stageId,
  round_name: matches.roundName,
  match_status: matches.matchStatus,
  is_completed: matches.isCompleted,
  is_bye: matches.isBye,
  scheduled_time: matches.scheduledTime,
  match_link: matches.matchLink,
  referee_name: matches.refereeName,
  forfeit_reason: matches.forfeitReason,
  rematch_of_match_id: matches.rematchOfMatchId,
  rematch_if_winner_of_match_id: matches.rematchIfWinnerOfMatchId,
  created_at: matches.createdAt,
  updated_at: matches.updatedAt,
}

function attach(db: Db, rows: Array<Omit<Match, 'slots' | 'advancements'>>, where: SQL | undefined): Match[] {
  const scope = db.select({ id: matches.id }).from(matches).where(where)
  const slots = new Map<number, MatchSlot[]>()
  const rules = new Map<number, Advancement[]>()
  const slotRows = db
    .select({
      matchId: matchSlots.matchId,
      slot: matchSlots.slot,
      participantId: matchSlots.participantId,
      score: matchSlots.score,
      placing: matchSlots.placing,
      forfeited: matchSlots.forfeited,
      participantName: participants.name,
      discordId: participants.discordId,
      discordAvatar: participants.discordAvatar,
      showAvatar:
        sql`(SELECT ${events.discordAvatars} FROM ${events} WHERE ${events.id} = ${participants.eventId})`.mapWith(
          Boolean,
        ),
    })
    .from(matchSlots)
    .leftJoin(participants, eq(participants.id, matchSlots.participantId))
    .where(inArray(matchSlots.matchId, scope))
    .orderBy(asc(matchSlots.matchId), asc(matchSlots.slot))
    .all()
  for (const row of slotRows) {
    const slot: MatchSlot = {
      slot: row.slot,
      participant_id: row.participantId,
      participant_name: row.participantName,
      avatar_url: row.discordId !== null && row.showAvatar ? discordAvatarUrl(row.discordId, row.discordAvatar) : null,
      score: row.score,
      placing: row.placing,
      forfeited: row.forfeited,
    }
    slots.set(row.matchId, [...(slots.get(row.matchId) ?? []), slot])
  }
  const ruleRows = db
    .select()
    .from(advancements)
    .where(inArray(advancements.sourceMatchId, scope))
    .orderBy(asc(advancements.sourceMatchId), asc(advancements.placing))
    .all()
  for (const row of ruleRows) {
    rules.set(row.sourceMatchId, [
      ...(rules.get(row.sourceMatchId) ?? []),
      { placing: row.placing, target_match_id: row.targetMatchId },
    ])
  }
  return rows.map((row) => ({ ...row, slots: slots.get(row.id) ?? [], advancements: rules.get(row.id) ?? [] }))
}

interface MatchFilter {
  eventId?: number
  stageId?: number
}

export function listMatches(db: Db, filter: MatchFilter): Match[] {
  const where = and(
    filter.eventId === undefined
      ? undefined
      : inArray(matches.stageId, db.select({ id: stages.id }).from(stages).where(eq(stages.eventId, filter.eventId))),
    filter.stageId === undefined ? undefined : eq(matches.stageId, filter.stageId),
  )
  const rows = db.select(matchColumns).from(matches).where(where).orderBy(asc(matches.id)).all()
  return attach(db, rows, where)
}

export function getMatch(db: Db, id: number): Match | null {
  const where = eq(matches.id, id)
  const row = db.select(matchColumns).from(matches).where(where).get()
  return row ? (attach(db, [row], where)[0] ?? null) : null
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
  const { id } = db
    .insert(matches)
    .values({
      stageId: match.stage_id,
      roundName: match.round_name ?? null,
      scheduledTime: match.scheduled_time ?? null,
      refereeName: match.referee_name ?? null,
      rematchOfMatchId: match.rematch_of_match_id ?? null,
    })
    .returning({ id: matches.id })
    .get()
  const seated = match.participant_ids ?? []
  const slotCount = Math.max(match.slot_count ?? 2, seated.length)
  for (let slot = 0; slot < slotCount; slot++) {
    db.insert(matchSlots)
      .values({ matchId: id, slot, participantId: seated[slot] ?? null })
      .run()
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
  const changes = {
    roundName: fields.round_name,
    matchStatus: fields.match_status,
    isCompleted: fields.is_completed,
    isBye: fields.is_bye,
    scheduledTime: fields.scheduled_time,
    matchLink: fields.match_link,
    refereeName: fields.referee_name,
    forfeitReason: fields.forfeit_reason,
    rematchIfWinnerOfMatchId: fields.rematch_if_winner_of_match_id,
  }
  if (Object.values(changes).every((value) => value === undefined)) {
    return
  }
  db.update(matches)
    .set({ ...changes, updatedAt: now })
    .where(eq(matches.id, id))
    .run()
}

export interface SlotFields {
  participant_id?: number | null
  score?: number | null
  placing?: number | null
  forfeited?: boolean
}

export function updateSlot(db: Db, matchId: number, slot: number, fields: SlotFields): void {
  const changes = {
    participantId: fields.participant_id,
    score: fields.score,
    placing: fields.placing,
    forfeited: fields.forfeited,
  }
  if (Object.values(changes).every((value) => value === undefined)) {
    return
  }
  db.update(matchSlots)
    .set(changes)
    .where(and(eq(matchSlots.matchId, matchId), eq(matchSlots.slot, slot)))
    .run()
}

export function setSlotCount(db: Db, matchId: number, slotCount: number): void {
  const current =
    db.select({ total: count() }).from(matchSlots).where(eq(matchSlots.matchId, matchId)).get()?.total ?? 0
  for (let slot = current; slot < slotCount; slot++) {
    db.insert(matchSlots).values({ matchId, slot }).run()
  }
  db.delete(matchSlots)
    .where(and(eq(matchSlots.matchId, matchId), gte(matchSlots.slot, slotCount)))
    .run()
}

export function addAdvancement(db: Db, sourceMatchId: number, placing: number, targetMatchId: number): void {
  db.insert(advancements).values({ sourceMatchId, placing, targetMatchId }).run()
}

export function deleteMatch(db: Db, id: number): void {
  db.delete(matches).where(eq(matches.id, id)).run()
}

export function findRematch(db: Db, matchId: number): Match | null {
  const row = db
    .select({ id: matches.id })
    .from(matches)
    .where(eq(matches.rematchOfMatchId, matchId))
    .orderBy(asc(matches.id))
    .limit(1)
    .get()
  return row ? getMatch(db, row.id) : null
}

export function eventIdOfStage(db: Db, stageId: number): number | null {
  return db.select({ eventId: stages.eventId }).from(stages).where(eq(stages.id, stageId)).get()?.eventId ?? null
}

export function finishedFeeders(db: Db, targetMatchId: number): Array<{ match: Match; placing: number }> {
  return db
    .select({ id: advancements.sourceMatchId, placing: advancements.placing })
    .from(advancements)
    .innerJoin(matches, eq(matches.id, advancements.sourceMatchId))
    .where(and(eq(advancements.targetMatchId, targetMatchId), eq(matches.isCompleted, true)))
    .all()
    .map((row) => ({ match: getMatch(db, row.id) as Match, placing: row.placing }))
}

// The results that send someone into a match, earliest match first.
export function feederRules(db: Db, targetMatchId: number): Array<{ source_match_id: number; placing: number }> {
  return db
    .select({ source_match_id: advancements.sourceMatchId, placing: advancements.placing })
    .from(advancements)
    .where(eq(advancements.targetMatchId, targetMatchId))
    .orderBy(asc(advancements.sourceMatchId), asc(advancements.placing))
    .all()
}
