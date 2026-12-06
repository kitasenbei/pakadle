import { type Db, transaction } from '../db'
import { AppError } from '../errors'
import { getMatch, listMatches } from '../store/matches'
import { listRegisteredParticipants, updateParticipant } from '../store/participants'
import { listStageSummaries } from '../store/stages'
import type { LateJoinerStatus } from '@pakadle/shared'
import type { Match } from '../types'
import { shuffled } from './generation'
import { applyMatchPatch } from './matchUpdates'

interface Spot {
  matchId: number
  slot: number
}

const settled = (match: Match | undefined) => match !== undefined && match.match_status !== 'scheduled'

// Free sides in the first matches of generated stages that nobody has played yet. A bye counts
// while the one who got through it has not started their next match, since it turns back into a match.
function openSpots(db: Db, eventId: number): Spot[] {
  const generated = new Set(
    listStageSummaries(db, eventId)
      .filter((stage) => stage.format !== null)
      .map((stage) => stage.id),
  )
  const matches = listMatches(db, { eventId }).filter((match) => generated.has(match.stage_id))
  const byId = new Map(matches.map((match) => [match.id, match]))
  const fed = new Set(matches.flatMap((match) => match.advancements.map((rule) => rule.target_match_id)))
  const free = (match: Match) =>
    match.slots.filter((slot) => slot.participant_id === null).map((slot) => ({ matchId: match.id, slot: slot.slot }))

  const entry = matches.filter((match) => !fed.has(match.id))
  const byes = entry.filter(
    (match) => match.is_bye && match.advancements.every((rule) => !settled(byId.get(rule.target_match_id))),
  )
  const unplayed = entry.filter((match) => !match.is_bye && match.match_status === 'scheduled')
  const halfFull = unplayed.filter((match) => match.slots.some((slot) => slot.participant_id !== null))
  const empty = unplayed.filter((match) => match.slots.every((slot) => slot.participant_id === null))
  return [...byes, ...halfFull, ...empty].flatMap(free)
}

function waitingParticipants(db: Db, eventId: number): number[] {
  const seated = new Set(
    listMatches(db, { eventId }).flatMap((match) => match.slots.map((slot) => slot.participant_id)),
  )
  return listRegisteredParticipants(db, eventId)
    .filter((participant) => !seated.has(participant.id))
    .map((participant) => participant.id)
}

export function lateJoinerStatus(db: Db, eventId: number): LateJoinerStatus {
  return {
    waiting: waitingParticipants(db, eventId).length,
    open_spots: openSpots(db, eventId).length,
    rebuild_allowed: listMatches(db, { eventId }).every((match) => match.is_bye || match.match_status === 'scheduled'),
  }
}

// Seats registered participants who are in no match yet into open spots, in random order. Played
// and running matches stay as they are; when there is not room for everyone, nobody is seated.
export function placeLateJoiners(db: Db, eventId: number): { placed: number } {
  return transaction(db, () => {
    const waiting = shuffled(waitingParticipants(db, eventId))
    const spots = openSpots(db, eventId)
    if (waiting.length === 0) {
      throw new AppError(400, 'Everyone registered is already in the bracket.')
    }
    if (waiting.length > spots.length) {
      throw new AppError(
        409,
        `There are ${spots.length} open spots for ${waiting.length} new players. Rebuild the bracket to fit everyone.`,
      )
    }
    waiting.forEach((participantId, index) => {
      const spot = spots[index] as Spot
      applyMatchPatch(db, getMatch(db, spot.matchId) as Match, {
        slots: [{ slot: spot.slot, participant_id: participantId }],
      })
      updateParticipant(db, participantId, { stays_playing: true })
    })
    return { placed: waiting.length }
  })
}
