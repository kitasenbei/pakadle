import { type Db, transaction } from '../db'
import { AppError, ProgressionError } from '../errors'
import {
  deleteMatch,
  feederRules,
  findRematch,
  getMatch,
  insertMatch,
  listMatches,
  updateMatchFields,
  updateSlot,
} from '../store/matches'
import { getParticipant, updateParticipant } from '../store/participants'
import { getStage, listStageSummaries, refreshStageCompletion } from '../store/stages'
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

function completeBye(db: Db, match: Match): void {
  const entrant = match.slots.find((slot) => slot.participant_id !== null)
  if (!entrant) {
    return
  }
  updateSlot(db, match.id, entrant.slot, { placing: 1 })
  updateMatchFields(db, match.id, { match_status: 'completed', is_completed: true })
  progressMatch(db, getMatch(db, match.id) as Match)
}

// How many participants can still reach each match: those seated, plus one for each unfinished
// feeder that will have someone at the placing it sends here.
export function reachable(matches: Match[]): (match: Match) => number {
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
  const count = (match: Match): number => {
    const cached = known.get(match.id)
    if (cached !== undefined) {
      return cached
    }
    const seated = match.slots.filter((slot) => slot.participant_id !== null).length
    const arriving = (feeders.get(match.id) ?? []).filter(
      ({ source, placing }) => !source.is_completed && count(source) >= placing,
    ).length
    known.set(match.id, seated + arriving)
    return seated + arriving
  }
  return count
}

// A generated match is a bye exactly while one participant can reach it. Edits change who can
// reach what, so this runs after each one and turns byes into matches to play and back.
export function settleByes(db: Db, eventId: number): void {
  const generated = new Set(
    listStageSummaries(db, eventId)
      .filter((stage) => stage.format !== null)
      .map((stage) => stage.id),
  )
  const inScope = () => listMatches(db, { eventId }).filter((match) => generated.has(match.stage_id))
  // Each pass settles one match, and a match changes at most twice (bye lost, then gained again).
  for (let pass = 0, limit = 3 * inScope().length + 1; pass < limit; pass++) {
    const matches = inScope()
    const count = reachable(matches)
    const seatedOne = (match: Match) => match.slots.some((slot) => slot.participant_id !== null)
    const lost = matches.find((match) => match.is_bye && count(match) !== 1)
    if (lost) {
      reopenBye(db, lost)
      continue
    }
    const bye = matches.find(
      (match) => !match.is_completed && count(match) === 1 && (!match.is_bye || seatedOne(match)),
    )
    if (!bye) {
      return
    }
    updateMatchFields(db, bye.id, { is_bye: true })
    if (seatedOne(bye)) {
      completeBye(db, getMatch(db, bye.id) as Match)
    }
  }
  throw new Error(`Byes in event ${eventId} did not settle`)
}

function reopenBye(db: Db, match: Match): void {
  retractProgression(db, match)
  for (const slot of match.slots) {
    updateSlot(db, match.id, slot.slot, { placing: null, score: null, forfeited: false })
  }
  updateMatchFields(db, match.id, { is_bye: false, is_completed: false, match_status: 'scheduled' })
  refreshStageCompletion(db, match.stage_id)
}

// Each feeding result has its own side: the earlier match fills the upper one. The order that
// results come in then never changes where someone sits.
function sideFor(db: Db, target: Match, source: number, placing: number) {
  const feeders = feederRules(db, target.id)
  const index = feeders.findIndex((rule) => rule.source_match_id === source && rule.placing === placing)
  const own = feeders.length === target.slots.length ? target.slots[index] : undefined
  return own && own.participant_id === null ? own : target.slots.find((slot) => slot.participant_id === null)
}

function seat(db: Db, matchId: number, participantId: number, source: number, placing: number): boolean {
  const target = getMatch(db, matchId)
  if (!target) {
    return false
  }
  if (target.slots.some((slot) => slot.participant_id === participantId)) {
    throw new ProgressionError(
      `${getParticipant(db, participantId)?.name ?? 'This participant'} is already in ${label(target)}`,
    )
  }
  const free = sideFor(db, target, source, placing)
  if (!free) {
    throw new ProgressionError(`${label(target)} has no free place left`)
  }
  updateSlot(db, target.id, free.slot, { participant_id: participantId })
  if (target.is_bye && !target.is_completed) {
    completeBye(db, getMatch(db, target.id) as Match)
  } else if (target.is_completed && !target.is_bye) {
    updateParticipant(db, participantId, { stays_playing: false })
  }
  return true
}

function unseat(db: Db, matchId: number, participantId: number): void {
  const target = getMatch(db, matchId)
  const seated = target?.slots.find((slot) => slot.participant_id === participantId)
  if (!target || !seated) {
    return
  }
  if (target.is_completed && target.is_bye) {
    retractProgression(db, target)
    updateMatchFields(db, target.id, { match_status: 'scheduled', is_completed: false })
    refreshStageCompletion(db, target.stage_id)
  } else if (target.is_completed) {
    if (target.match_status !== 'cancelled' || seated.placing !== null) {
      throw new AppError(409, `${label(target)} was already played with this result. Reopen that match first.`)
    }
    updateParticipant(db, participantId, { stays_playing: true })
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
      if (participantId !== null && seat(db, rule.target_match_id, participantId, match.id, rule.placing)) {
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

    if (!rematchNeeded && (participantAt(match, 1) !== null || getStage(db, match.stage_id)?.format != null)) {
      for (const participantId of staysWithoutAdvancing(match)) {
        updateParticipant(db, participantId, { stays_playing: false })
      }
    }

    refreshStageCompletion(db, match.stage_id)
    return result
  })
}
