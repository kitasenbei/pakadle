import type { Db, Row } from '../db'
import type { Stage, StageSummary } from '../types'

function toStage<T extends Stage>(row: Row): T {
  return { ...(row as unknown as T), is_completed: row.is_completed === 1 }
}

export function listStageSummaries(db: Db, eventId: number): StageSummary[] {
  return db
    .prepare(
      `SELECT s.*,
        (SELECT COUNT(*) FROM matches m WHERE m.stage_id = s.id) AS total_matches,
        (SELECT COUNT(*) FROM matches m WHERE m.stage_id = s.id AND m.is_completed = 1) AS completed_matches
      FROM stages s
      WHERE s.event_id = ?
      ORDER BY s.position`,
    )
    .all(eventId)
    .map((row) => toStage<StageSummary>(row))
}

export function getStage(db: Db, id: number): Stage | null {
  const row = db.prepare('SELECT * FROM stages WHERE id = ?').get(id)
  return row ? toStage<Stage>(row) : null
}

export function insertStage(db: Db, stage: { event_id: number; name: string; format?: string | null }): Stage {
  const next = db
    .prepare('SELECT COALESCE(MAX(position), 0) + 1 AS position FROM stages WHERE event_id = ?')
    .get(stage.event_id)
  const result = db
    .prepare('INSERT INTO stages (event_id, name, position, format) VALUES (?, ?, ?, ?)')
    .run(stage.event_id, stage.name, Number(next?.position ?? 1), stage.format ?? null)
  return getStage(db, Number(result.lastInsertRowid)) as Stage
}

export function deleteAllStages(db: Db, eventId: number): { stages: number; matches: number } {
  const matches = db
    .prepare('SELECT COUNT(*) AS total FROM matches WHERE stage_id IN (SELECT id FROM stages WHERE event_id = ?)')
    .get(eventId)
  const stages = db.prepare('DELETE FROM stages WHERE event_id = ?').run(eventId).changes
  return { stages: Number(stages), matches: Number(matches?.total ?? 0) }
}

export function refreshStageCompletion(db: Db, stageId: number): void {
  db.prepare(
    `UPDATE stages SET is_completed = (
      EXISTS (SELECT 1 FROM matches WHERE stage_id = ?)
      AND NOT EXISTS (SELECT 1 FROM matches WHERE stage_id = ? AND is_completed = 0)
    ) WHERE id = ?`,
  ).run(stageId, stageId, stageId)
}
