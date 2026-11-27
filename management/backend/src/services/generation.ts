import { type Db, transaction } from '../db'
import { AppError } from '../errors'
import { getFormat, resolveOptions } from '../formats/registry'
import { LIMITS } from '../limits'
import { deleteMatch, getMatch, listMatches, updateMatchFields } from '../store/matches'
import { listRegisteredParticipants, setActiveParticipants } from '../store/participants'
import { deleteAllStages, listStageSummaries, refreshStageCompletion } from '../store/stages'
import type { Match, Placement } from '../types'
import { completeBye } from './progression'

export interface GenerationResult {
  format: string
  stages: Array<{ id: number; name: string }>
  participants_placed: number
  matches: number
  byes: number
}

function shuffled<T>(items: T[]): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j] as T, result[i] as T]
  }
  return result
}

function settleByes(db: Db, eventId: number): { matches: number; byes: number } {
  const matches = listMatches(db, { eventId })
  const byId = new Map(matches.map((match) => [match.id, match]))
  const feeders = new Map<number, Array<{ source: Match; placing: number }>>()
  for (const source of matches) {
    for (const rule of source.advancements) {
      feeders.set(rule.target_match_id, [
        ...(feeders.get(rule.target_match_id) ?? []),
        { source, placing: rule.placing },
      ])
    }
  }

  const known = new Map<number, number>()
  const entrants = (match: Match): number => {
    const cached = known.get(match.id)
    if (cached !== undefined) {
      return cached
    }
    const seated = match.slots.filter((slot) => slot.participant_id !== null).length
    const arriving = (feeders.get(match.id) ?? []).filter(({ source, placing }) => entrants(source) >= placing).length
    const count = seated + arriving
    known.set(match.id, count)
    return count
  }

  const empty = matches.filter((match) => entrants(match) === 0)
  const byes = matches.filter((match) => entrants(match) === 1)
  for (const match of empty) {
    deleteMatch(db, match.id)
    byId.delete(match.id)
  }
  for (const match of byes) {
    updateMatchFields(db, match.id, { is_bye: true })
  }
  for (const match of byes) {
    const current = getMatch(db, match.id)
    if (current && !current.is_completed) {
      completeBye(db, current)
    }
  }
  return { matches: byId.size, byes: byes.length }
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
    const settled = settleByes(db, eventId)
    const stages = listStageSummaries(db, eventId)
    for (const stage of stages) {
      refreshStageCompletion(db, stage.id)
    }
    return {
      format: format.id,
      stages: stages.map((stage) => ({ id: stage.id, name: stage.name })),
      participants_placed: participantIds.length,
      matches: settled.matches,
      byes: settled.byes,
    }
  })
}
