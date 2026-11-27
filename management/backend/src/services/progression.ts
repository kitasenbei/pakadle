import { type Db, transaction } from '../db'
import { AppError, ProgressionError } from '../errors'
import { deleteMatch, findRematch, getMatch, insertMatch, updateMatchFields, updateSlot } from '../store/matches'
import { updateParticipant } from '../store/participants'
import { refreshStageCompletion } from '../store/stages'
import type { Match, ProgressionResult } from '../types'

function participantAt(match: Match, placing: number): number | null {
  return match.slots.find((slot) => slot.placing === placing)?.participant_id ?? null
}

function label(match: Match): string {
  return match.round_name ?? `Match ${match.id}`
}

function staysWithoutAdvancing(match: Match): number[] {
  const advancing = new Set(match.advancements.map((rule) => rule.placing))
  return match.slots
    .filter((slot) => slot.participant_id !== null && slot.placing !== 1)
    .filter((slot) => slot.placing === null || !advancing.has(slot.placing))
    .map((slot) => slot.participant_id as number)
}

export function completeBye(db: Db, match: Match): void {
  const entrant = match.slots.find((slot) => slot.participant_id !== null)
  if (!entrant) {
    return
  }
  updateSlot(db, match.id, entrant.slot, { placing: 1 })
  updateMatchFields(db, match.id, { match_status: 'completed', is_completed: true })
  progressMatch(db, getMatch(db, match.id) as Match)
}

function seat(db: Db, matchId: number, participantId: number): boolean {
  const target = getMatch(db, matchId)
  if (!target) {
    return false
  }
  if (target.slots.some((slot) => slot.participant_id === participantId)) {
    return true
  }
  const free = target.slots.find((slot) => slot.participant_id === null)
  if (!free) {
    throw new ProgressionError(`${label(target)} has no free place left`)
  }
  updateSlot(db, target.id, free.slot, { participant_id: participantId })
  if (target.is_bye && !target.is_completed) {
    completeBye(db, getMatch(db, target.id) as Match)
  }
  return true
}

function unseat(db: Db, matchId: number, participantId: number): void {
  const target = getMatch(db, matchId)
  const seated = target?.slots.find((slot) => slot.participant_id === participantId)
  if (!target || !seated) {
    return
  }
  if (target.is_completed) {
    if (!target.is_bye) {
      throw new AppError(409, `${label(target)} was already played with this result. Reopen that match first.`)
    }
    retractProgression(db, target)
    updateMatchFields(db, target.id, { match_status: 'scheduled', is_completed: false })
    refreshStageCompletion(db, target.stage_id)
  }
  updateSlot(db, target.id, seated.slot, { participant_id: null, placing: null, score: null, forfeited: false })
}

function needsRematch(db: Db, match: Match): boolean {
  if (match.rematch_if_winner_of_match_id === null || match.rematch_of_match_id !== null) {
    return false
  }
  const source = getMatch(db, match.rematch_if_winner_of_match_id)
  const winner = participantAt(match, 1)
  return source !== null && winner !== null && participantAt(source, 1) === winner
}

export function retractProgression(db: Db, match: Match): void {
  if (!match.is_completed) {
    return
  }
  transaction(db, () => {
    for (const rule of match.advancements) {
      const participantId = participantAt(match, rule.placing)
      if (participantId !== null) {
        unseat(db, rule.target_match_id, participantId)
      }
    }
    const rematch = findRematch(db, match.id)
    if (rematch) {
      if (rematch.is_completed) {
        throw new AppError(409, `${label(rematch)} was already played. Reopen that match first.`)
      }
      deleteMatch(db, rematch.id)
    }
    for (const participantId of staysWithoutAdvancing(match)) {
      updateParticipant(db, participantId, { stays_playing: true })
    }
  })
}

export function progressMatch(db: Db, match: Match): ProgressionResult {
  if (!match.is_completed) {
    throw new ProgressionError('Only a finished match can advance its participants')
  }
  return transaction(db, () => {
    const result: ProgressionResult = { advanced: [], rematch_created: false, rematch_match_id: null }

    for (const rule of match.advancements) {
      const participantId = participantAt(match, rule.placing)
      if (participantId !== null && seat(db, rule.target_match_id, participantId)) {
        result.advanced.push({
          participant_id: participantId,
          placing: rule.placing,
          target_match_id: rule.target_match_id,
        })
      }
    }

    const rematchNeeded = needsRematch(db, match)
    if (rematchNeeded) {
      const existing = findRematch(db, match.id)
      if (existing) {
        result.rematch_match_id = existing.id
      } else {
        const rematch = insertMatch(db, {
          stage_id: match.stage_id,
          round_name: `${label(match)} Reset`,
          participant_ids: match.slots.map((slot) => slot.participant_id),
          rematch_of_match_id: match.id,
        })
        result.rematch_created = true
        result.rematch_match_id = rematch.id
      }
    }

    if (!rematchNeeded && participantAt(match, 1) !== null) {
      for (const participantId of staysWithoutAdvancing(match)) {
        updateParticipant(db, participantId, { stays_playing: false })
      }
    }

    refreshStageCompletion(db, match.stage_id)
    return result
  })
}
