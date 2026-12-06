import { type Db, transaction } from '../db'
import { AppError, ProgressionError } from '../errors'
import { LIMITS, type MatchPatch } from '@pakadle/shared'
import {
  eventIdOfStage,
  feederRules,
  finishedFeeders,
  getMatch,
  listMatches,
  setSlotCount,
  updateMatchFields,
  updateSlot,
} from '../store/matches'
import { getParticipant } from '../store/participants'
import { getStage, listStageSummaries, refreshStageCompletion } from '../store/stages'
import { FINISHED_STATUSES, type Match, type MatchSlot, type ProgressionResult } from '../types'
import { progressMatch, retractProgression, settleByes } from './progression'

type SlotState = Omit<MatchSlot, 'participant_name' | 'avatar_url'>

function resize(slots: SlotState[], slotCount: number): SlotState[] {
  if (slotCount < 1 || slotCount > LIMITS.slots_per_match) {
    throw new AppError(400, `A match can have from 1 to ${LIMITS.slots_per_match} sides`)
  }
  if (slots.slice(slotCount).some((slot) => slot.participant_id !== null)) {
    throw new AppError(400, 'Remove the participants from the extra sides before reducing the number of sides')
  }
  const resized = slots.slice(0, slotCount)
  for (let slot = resized.length; slot < slotCount; slot++) {
    resized.push({ slot, participant_id: null, score: null, placing: null, forfeited: false })
  }
  return resized
}

function fillLastPlacing(slots: SlotState[]): void {
  const seated = slots.filter((slot) => slot.participant_id !== null)
  const unplaced = seated.filter((slot) => slot.placing === null)
  const placings = seated.flatMap((slot) => (slot.placing === null ? [] : [slot.placing])).sort((a, b) => a - b)
  const contiguous = placings.every((placing, index) => placing === index + 1)
  const last = unplaced[0]
  if (unplaced.length === 1 && last && placings.length > 0 && contiguous) {
    last.placing = seated.length
  }
}

function validate(db: Db, eventId: number | null, slots: SlotState[]): void {
  const seen = new Set<number>()
  const placings = new Set<number>()
  for (const slot of slots) {
    if (slot.participant_id !== null) {
      if (getParticipant(db, slot.participant_id)?.event_id !== eventId) {
        throw new AppError(400, 'Participant not found')
      }
      if (seen.has(slot.participant_id)) {
        throw new AppError(400, 'A participant can only take one side of a match')
      }
      seen.add(slot.participant_id)
    }
    if (slot.placing !== null) {
      if (slot.participant_id === null) {
        throw new AppError(400, 'Only a side with a participant can be given a placing')
      }
      if (slot.placing > slots.length) {
        throw new AppError(400, `Placings in this match go from 1 to ${slots.length}`)
      }
      if (placings.has(slot.placing)) {
        throw new AppError(400, 'Two sides cannot share the same placing')
      }
      placings.add(slot.placing)
    }
  }
}

const seatedIn = (slots: SlotState[]) =>
  new Set(slots.flatMap((slot) => (slot.participant_id === null ? [] : [slot.participant_id])))

const nameOf = (db: Db, id: number) => getParticipant(db, id)?.name ?? 'This participant'

const roundOf = (match: Match) => match.round_name ?? `match ${match.id}`

// Someone who reached this match through a recorded result leaves it only when that result is reopened.
function checkMoves(db: Db, before: Match, slots: SlotState[]): boolean {
  const was = seatedIn(before.slots)
  const now = seatedIn(slots)
  const leaving = [...was].filter((id) => !now.has(id))
  const arriving = [...now].filter((id) => !was.has(id))
  // In a generated bracket the later rounds fill from results, and each free side there is kept
  // for the result that will take it.
  if (arriving.length > 0 && getStage(db, before.stage_id)?.format != null && feederRules(db, before.id).length > 0) {
    throw new AppError(409, `Players reach ${roundOf(before)} through results. Rearrange the first round instead.`)
  }
  for (const id of arriving) {
    if (getParticipant(db, id)?.is_registered === false) {
      throw new AppError(
        409,
        `${nameOf(db, id)} is still waiting for approval. Approve them before putting them in a match.`,
      )
    }
  }
  for (const id of leaving) {
    const feeder = finishedFeeders(db, before.id).find(({ match, placing }) =>
      match.slots.some((slot) => slot.placing === placing && slot.participant_id === id),
    )
    if (feeder) {
      throw new AppError(
        409,
        `${nameOf(db, id)} is here because of the result of ${roundOf(feeder.match)}. Reopen that match to change it.`,
      )
    }
  }
  return leaving.length > 0 || [...now].some((id) => !was.has(id))
}

// In a generated bracket a participant waits in one match at a time. Stages built by hand can
// line up several, such as every game of a round robin.
function checkOneOpenMatch(db: Db, eventId: number): void {
  const generated = new Set(
    listStageSummaries(db, eventId)
      .filter((stage) => stage.format !== null)
      .map((stage) => stage.id),
  )
  const waiting = new Map<number, Match>()
  const undecided = (match: Match, slot: MatchSlot) =>
    !match.is_completed || (match.match_status === 'cancelled' && !match.is_bye && slot.placing === null)
  for (const match of listMatches(db, { eventId }).filter((candidate) => generated.has(candidate.stage_id))) {
    for (const slot of match.slots.filter((candidate) => undecided(match, candidate))) {
      const id = slot.participant_id
      const other = id === null ? undefined : waiting.get(id)
      if (id !== null && other) {
        throw new AppError(
          409,
          `${nameOf(db, id)} would be in both ${roundOf(other)} and ${roundOf(match)}. Take them out of one first.`,
        )
      }
      if (id !== null) {
        waiting.set(id, match)
      }
    }
  }
}

function outcome(isCompleted: boolean, slots: SlotState[]): string | null {
  if (!isCompleted) {
    return null
  }
  return slots
    .filter((slot) => slot.participant_id !== null)
    .map((slot) => `${slot.participant_id}:${slot.placing ?? '-'}`)
    .sort()
    .join(',')
}

export function applyMatchPatch(
  db: Db,
  before: Match,
  patch: MatchPatch,
): { match: Match; progression: ProgressionResult | null } {
  let slots: SlotState[] = before.slots.map(({ participant_name: _name, ...slot }) => ({ ...slot }))
  if (patch.slot_count !== undefined) {
    slots = resize(slots, patch.slot_count)
  }
  for (const change of patch.slots ?? []) {
    const slot = slots[change.slot]
    if (!slot) {
      throw new AppError(400, `This match has no side ${change.slot + 1}`)
    }
    if (change.participant_id !== undefined) slot.participant_id = change.participant_id
    if (change.score !== undefined) slot.score = change.score
    if (change.placing !== undefined) slot.placing = change.placing
    if (change.forfeited !== undefined) slot.forfeited = change.forfeited
  }
  for (const slot of slots) {
    if (slot.participant_id === null) {
      slot.placing = null
      slot.forfeited = false
    }
  }

  const moved = checkMoves(db, before, slots)
  // A bye only stands for "this side had no opponent", so a change of who is in it makes it a match to play.
  const unbye = before.is_bye && moved
  if (unbye && patch.match_status === undefined) {
    for (const slot of slots) {
      slot.placing = null
      slot.score = null
    }
  }

  const status = patch.match_status ?? (unbye ? 'scheduled' : before.match_status)
  const isCompleted =
    patch.match_status === undefined ? before.is_completed && !unbye : FINISHED_STATUSES.includes(status)
  if (isCompleted) {
    fillLastPlacing(slots)
  }
  if (patch.match_status !== undefined && status !== 'forfeit') {
    const explicit = new Set((patch.slots ?? []).filter((change) => change.forfeited !== undefined).map((c) => c.slot))
    for (const slot of slots) {
      if (!explicit.has(slot.slot)) {
        slot.forfeited = false
      }
    }
  }
  const eventId = eventIdOfStage(db, before.stage_id)
  validate(db, eventId, slots)
  if (moved && isCompleted && before.is_completed && !before.is_bye) {
    throw new AppError(409, `Reopen ${roundOf(before)} before changing who played in it.`)
  }
  const sameResult = outcome(isCompleted, slots) === outcome(before.is_completed, before.slots)
  if (before.is_bye && !unbye && (status !== before.match_status || !sameResult)) {
    throw new AppError(409, `${roundOf(before)} has no opponent, so it has no result to change.`)
  }

  return transaction(db, () => {
    const resultChanged = outcome(before.is_completed, before.slots) !== outcome(isCompleted, slots)
    if (before.is_completed && resultChanged) {
      retractProgression(db, before)
    }
    updateMatchFields(db, before.id, {
      round_name: patch.round_name,
      match_status: unbye ? status : patch.match_status,
      is_completed: isCompleted,
      is_bye: unbye ? false : undefined,
      scheduled_time: patch.scheduled_time,
      match_link: patch.match_link,
      referee_name: patch.referee_name,
      forfeit_reason: patch.forfeit_reason,
    })
    setSlotCount(db, before.id, slots.length)
    for (const slot of slots) {
      updateSlot(db, before.id, slot.slot, {
        participant_id: slot.participant_id,
        score: slot.score,
        placing: slot.placing,
        forfeited: slot.forfeited,
      })
    }
    refreshStageCompletion(db, before.stage_id)

    const updated = getMatch(db, before.id) as Match
    let progression: ProgressionResult | null = null
    try {
      if (updated.is_completed && resultChanged) {
        progression = progressMatch(db, updated)
      }
      if (eventId !== null) {
        settleByes(db, eventId)
      }
    } catch (error) {
      if (error instanceof ProgressionError) {
        throw new AppError(409, error.message)
      }
      throw error
    }
    if (eventId !== null) {
      checkOneOpenMatch(db, eventId)
    }
    return { match: getMatch(db, before.id) as Match, progression }
  })
}
