import { asc, count, eq, inArray, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { matches, stages } from '../schema'
import type { Stage, StageSummary } from '../types'

const stageColumns = {
  id: stages.id,
  event_id: stages.eventId,
  name: stages.name,
  position: stages.position,
  format: stages.format,
  is_completed: stages.isCompleted,
  created_at: stages.createdAt,
}

export function listStageSummaries(db: Db, eventId: number): StageSummary[] {
  return db
    .select({
      ...stageColumns,
      total_matches: sql`(SELECT COUNT(*) FROM ${matches} WHERE ${matches.stageId} = ${stages.id})`.mapWith(Number),
      completed_matches:
        sql`(SELECT COUNT(*) FROM ${matches} WHERE ${matches.stageId} = ${stages.id} AND ${matches.isCompleted} = 1)`.mapWith(
          Number,
        ),
    })
    .from(stages)
    .where(eq(stages.eventId, eventId))
    .orderBy(asc(stages.position))
    .all()
}

export function getStage(db: Db, id: number): Stage | null {
  return db.select(stageColumns).from(stages).where(eq(stages.id, id)).get() ?? null
}

export function insertStage(db: Db, stage: { event_id: number; name: string; format?: string | null }): Stage {
  const next = db
    .select({ position: sql`COALESCE(MAX(${stages.position}), 0) + 1`.mapWith(Number) })
    .from(stages)
    .where(eq(stages.eventId, stage.event_id))
    .get()
  const { id } = db
    .insert(stages)
    .values({ eventId: stage.event_id, name: stage.name, position: next?.position ?? 1, format: stage.format ?? null })
    .returning({ id: stages.id })
    .get()
  return getStage(db, id) as Stage
}

export function deleteAllStages(db: Db, eventId: number): { stages: number; matches: number } {
  const ofEvent = db.select({ id: stages.id }).from(stages).where(eq(stages.eventId, eventId))
  const matchCount =
    db.select({ total: count() }).from(matches).where(inArray(matches.stageId, ofEvent)).get()?.total ?? 0
  const deleted = db.delete(stages).where(eq(stages.eventId, eventId)).run()
  return { stages: Number(deleted.changes), matches: matchCount }
}

export function refreshStageCompletion(db: Db, stageId: number): void {
  db.update(stages)
    .set({
      isCompleted: sql`(
        EXISTS (SELECT 1 FROM ${matches} WHERE ${matches.stageId} = ${stageId})
        AND NOT EXISTS (SELECT 1 FROM ${matches} WHERE ${matches.stageId} = ${stageId} AND ${matches.isCompleted} = 0)
      )`,
    })
    .where(eq(stages.id, stageId))
    .run()
}
