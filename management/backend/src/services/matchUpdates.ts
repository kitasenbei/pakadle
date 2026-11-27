import { type Db, transaction } from '../db'
import { AppError, ProgressionError } from '../errors'
import { LIMITS } from '../limits'
import { eventIdOfStage, getMatch, setSlotCount, updateMatchFields, updateSlot } from '../store/matches'
import { getParticipant } from '../store/participants'
import { refreshStageCompletion } from '../store/stages'
import { FINISHED_STATUSES, type Match, type MatchSlot, type MatchStatus, type ProgressionResult } from '../types'
import { progressMatch, retractProgression } from './progression'

export interface SlotPatch {
  slot: number
  participant_id?: number | null
  score?: number | null
  placing?: number | null
  forfeited?: boolean
}

export interface MatchPatch {
  round_name?: string | null
  match_status?: MatchStatus
  scheduled_time?: string | null
  match_link?: string | null
  referee_name?: string | null
  forfeit_reason?: string | null
  slot_count?: number
  slots?: SlotPatch[]
}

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

  const status = patch.match_status ?? before.match_status
  const isCompleted = patch.match_status === undefined ? before.is_completed : FINISHED_STATUSES.includes(status)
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
  validate(db, eventIdOfStage(db, before.stage_id), slots)

  return transaction(db, () => {
    if (before.is_completed && outcome(true, before.slots) !== outcome(isCompleted, slots)) {
      retractProgression(db, before)
    }
    updateMatchFields(db, before.id, {
      round_name: patch.round_name,
      match_status: patch.match_status,
      is_completed: isCompleted,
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
    if (!updated.is_completed) {
      return { match: updated, progression: null }
    }
    try {
      const progression = progressMatch(db, updated)
      return { match: getMatch(db, before.id) as Match, progression }
    } catch (error) {
      if (error instanceof ProgressionError) {
        throw new AppError(409, error.message)
      }
      throw error
    }
  })
}
