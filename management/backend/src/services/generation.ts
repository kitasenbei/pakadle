import { type Db, transaction } from '../db'
import { AppError } from '../errors'
import { getFormat, resolveOptions } from '../formats/registry'
import { LIMITS } from '@pakadle/shared'
import { deleteMatch, listMatches } from '../store/matches'
import { listRegisteredParticipants, setActiveParticipants } from '../store/participants'
import { deleteAllStages, listStageSummaries, refreshStageCompletion } from '../store/stages'
import type { Placement } from '../types'
import { reachable, settleByes } from './progression'

export interface GenerationResult {
  format: string
  stages: Array<{ id: number; name: string }>
  participants_placed: number
  matches: number
  byes: number
}

export function shuffled<T>(items: T[]): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j] as T, result[i] as T]
  }
  return result
}

function dropUnreachable(db: Db, eventId: number): void {
  const matches = listMatches(db, { eventId })
  const count = reachable(matches)
  for (const match of matches.filter((candidate) => count(candidate) === 0)) {
    deleteMatch(db, match.id)
  }
}

export function generateStages(
  db: Db,
  eventId: number,
  formatId: string,
  placement: Placement,
  optionInput: Record<string, unknown>,
): GenerationResult {
  const format = getFormat(formatId)
  const options = resolveOptions(format, optionInput)
  const registered = listRegisteredParticipants(db, eventId)
  if (registered.length < 2) {
    throw new AppError(400, 'At least 2 registered participants are required')
  }
  if (registered.length > LIMITS.participants_per_generation) {
    throw new AppError(400, `At most ${LIMITS.participants_per_generation} participants can be placed at once`)
  }
  const ordered = placement === 'random' ? shuffled(registered) : registered
  const participantIds = ordered.map((participant) => participant.id)

  return transaction(db, () => {
    deleteAllStages(db, eventId)
    setActiveParticipants(db, eventId, participantIds)
    format.build({ db, eventId, participantIds, options })
    dropUnreachable(db, eventId)
    settleByes(db, eventId)
    const settled = listMatches(db, { eventId })
    const stages = listStageSummaries(db, eventId)
    for (const stage of stages) {
      refreshStageCompletion(db, stage.id)
    }
    return {
      format: format.id,
      stages: stages.map((stage) => ({ id: stage.id, name: stage.name })),
      participants_placed: participantIds.length,
      matches: settled.length,
      byes: settled.filter((match) => match.is_bye).length,
    }
  })
}
