import { type Db, transaction } from '../db'
import { AppError } from '../errors'
import type { SwapResult } from '@pakadle/shared'
import { getMatch, listMatches } from '../store/matches'
import { getStage } from '../store/stages'
import type { Match } from '../types'
import { applyMatchPatch } from './matchUpdates'

interface Side {
  match_id: number
  slot: number
}

// Who each completed bye in the stage sends on without a match.
function forwardedIn(db: Db, stageId: number): Set<number> {
  return new Set(
    listMatches(db, { stageId })
      .filter((match) => match.is_bye && match.is_completed)
      .flatMap((match) => match.slots.flatMap((slot) => (slot.participant_id === null ? [] : [slot.participant_id]))),
  )
}

// Only first-round matches of a generated stage that nobody has started can be rearranged. Later
// rounds are filled by results, and a free side there is kept for the result that will fill it.
function checkRearrangeable(db: Db, match: Match, stageMatches: Match[]): void {
  const stage = getStage(db, match.stage_id)
  if (!stage || stage.format === null) {
    throw new AppError(409, 'Players in a stage you build yourself are changed in each match')
  }
  if (stageMatches.some((other) => other.advancements.some((rule) => rule.target_match_id === match.id))) {
    throw new AppError(409, 'Players reach this round through results')
  }
  if (match.slots.some((slot) => slot.score !== null)) {
    throw new AppError(409, 'This match already has a score')
  }
  if (!match.is_bye && match.match_status !== 'scheduled') {
    throw new AppError(409, 'This match has already started')
  }
}

export function swapSides(db: Db, from: Side, to: Side): SwapResult {
  return transaction(db, () => {
    const source = getMatch(db, from.match_id)
    const target = getMatch(db, to.match_id)
    if (!source || !target) {
      throw new AppError(404, 'Match not found')
    }
    if (source.stage_id !== target.stage_id) {
      throw new AppError(409, 'Players can only be swapped within the same stage')
    }
    const moving = source.slots[from.slot]?.participant_id ?? null
    if (!target.slots[to.slot] || moving === null) {
      throw new AppError(400, 'There is nobody on that side to move')
    }
    const stageMatches = listMatches(db, { stageId: source.stage_id })
    checkRearrangeable(db, source, stageMatches)
    checkRearrangeable(db, target, stageMatches)
    const displaced = target.slots[to.slot]?.participant_id ?? null
    const before = forwardedIn(db, source.stage_id)

    if (source.id === target.id) {
      // Within one match the sides trade places whole, so a bye keeps its result.
      const placingAt = (slot: number) => source.slots[slot]?.placing ?? null
      applyMatchPatch(db, source, {
        slots: [
          { slot: from.slot, participant_id: displaced, placing: placingAt(to.slot) },
          { slot: to.slot, participant_id: moving, placing: placingAt(from.slot) },
        ],
      })
    } else {
      applyMatchPatch(db, source, { slots: [{ slot: from.slot, participant_id: null }] })
      applyMatchPatch(db, getMatch(db, target.id) as Match, { slots: [{ slot: to.slot, participant_id: moving }] })
      if (displaced !== null) {
        applyMatchPatch(db, getMatch(db, source.id) as Match, {
          slots: [{ slot: from.slot, participant_id: displaced }],
        })
      }
    }

    const after = forwardedIn(db, source.stage_id)
    return {
      forwarded: [...after].filter((id) => !before.has(id)),
      unforwarded: [...before].filter((id) => !after.has(id)),
    }
  })
}
