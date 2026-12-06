import { and, eq } from 'drizzle-orm'
import { type Db, transaction } from '../db'
import { AppError } from '../errors'
import { matchSlots, matches, stages } from '../schema'
import { addBan } from '../store/bans'
import { getEvent } from '../store/events'
import { deleteParticipant, discordIdOf, insertParticipant, updateParticipant } from '../store/participants'
import { addDiscordParticipant, getRegistration, updateRegistration } from '../store/registration'
import type { Participant } from '../types'

// Every change to who is in an event goes through here, so the player limit, the sign-up cap and
// a running bracket hold whichever way the change comes in.

function inRunningBracket(db: Db, participantId: number): boolean {
  return Boolean(
    db
      .select({ id: matchSlots.matchId })
      .from(matchSlots)
      .innerJoin(matches, eq(matches.id, matchSlots.matchId))
      .innerJoin(stages, eq(stages.id, matches.stageId))
      .where(and(eq(matchSlots.participantId, participantId), eq(stages.isCompleted, false)))
      .get(),
  )
}

function placed(db: Db, participantId: number): boolean {
  return Boolean(
    db.select({ id: matchSlots.matchId }).from(matchSlots).where(eq(matchSlots.participantId, participantId)).get(),
  )
}

function eventName(db: Db, eventId: number): string {
  return getEvent(db, eventId)?.name ?? 'This event'
}

function checkRoomToApprove(db: Db, eventId: number): void {
  const { player_limit: limit, approved } = getRegistration(db, eventId)
  if (limit !== null && approved >= limit) {
    throw new AppError(
      409,
      `${eventName(db, eventId)} is full at ${limit} players. Raise the player limit to approve more.`,
    )
  }
}

// Someone with a place in a bracket keeps it: their results and the matches waiting on them
// would otherwise point at nobody.
function checkNotPlaced(db: Db, participant: Participant, action: string): void {
  if (placed(db, participant.id)) {
    throw new AppError(
      409,
      `${participant.name} has a place in the bracket. Take them out of it before you ${action} them.`,
    )
  }
}

export function addParticipant(db: Db, eventId: number, data: { name: string; is_registered?: boolean }): Participant {
  return transaction(db, () => {
    if (data.is_registered !== false) {
      checkRoomToApprove(db, eventId)
    }
    return insertParticipant(db, eventId, data)
  })
}

export function signUpWithDiscord(
  db: Db,
  eventId: number,
  discord: { id: string; name: string; avatar: string | null },
): 'added' | 'already' | 'full' {
  return transaction(db, () => {
    const { limit, participants } = getRegistration(db, eventId)
    if (limit !== null && participants >= limit) {
      return 'full'
    }
    return addDiscordParticipant(db, eventId, discord)
  })
}

export function editParticipant(
  db: Db,
  participant: Participant,
  data: { name?: string; is_registered?: boolean },
): void {
  transaction(db, () => {
    if (data.is_registered === true && !participant.is_registered) {
      checkRoomToApprove(db, participant.event_id)
    }
    if (data.is_registered === false && participant.is_registered) {
      checkNotPlaced(db, participant, 'un-approve')
    }
    updateParticipant(db, participant.id, data)
  })
}

export function removeParticipant(db: Db, participant: Participant): void {
  checkNotPlaced(db, participant, 'remove')
  deleteParticipant(db, participant.id)
}

// Bars a Discord sign-up from the organizer's events and notes the event it happened in. Someone
// who has played in a finished bracket stays in it, so its results keep their name.
export function banParticipant(db: Db, participant: Participant, bannedBy: number): void {
  const discordId = discordIdOf(db, participant.id)
  const event = getEvent(db, participant.event_id)
  if (!discordId || !event) {
    throw new AppError(400, 'Only players who registered with Discord can be banned')
  }
  if (inRunningBracket(db, participant.id)) {
    throw new AppError(409, `${participant.name} is in the bracket. You can ban them once the tournament is over.`)
  }
  transaction(db, () => {
    addBan(db, { ownerId: event.owner_id, discordId, name: participant.name, bannedBy, eventId: event.id })
    if (!placed(db, participant.id)) {
      deleteParticipant(db, participant.id)
    }
  })
}

export function changeRegistration(
  db: Db,
  eventId: number,
  changes: { open?: boolean; limit?: number | null; playerLimit?: number | null; newLink?: boolean },
): void {
  const current = getRegistration(db, eventId)
  const limit = changes.limit === undefined ? current.limit : changes.limit
  const playerLimit = changes.playerLimit === undefined ? current.player_limit : changes.playerLimit
  if (playerLimit !== null && playerLimit < current.approved) {
    throw new AppError(409, `${current.approved} players are already approved. The player limit can't go below that.`)
  }
  if (limit !== null && changes.limit !== undefined && limit < current.participants) {
    throw new AppError(
      409,
      `${current.participants} people have already signed up. The sign-up cap can't go below that.`,
    )
  }
  if (limit !== null && playerLimit !== null && limit < playerLimit) {
    throw new AppError(400, 'The sign-up cap needs room for at least as many people as the player limit.')
  }
  updateRegistration(db, eventId, changes)
}
