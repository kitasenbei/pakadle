import type { Db } from '../db'
import { addAdvancement, insertMatch, updateMatchFields } from '../store/matches'
import { insertStage } from '../store/stages'
import { type FormatDefinition, at, nextPowerOfTwo } from './types'

function buildRounds(
  db: Db,
  stageId: number,
  size: number,
  participantIds: number[],
  roundName: (matchesInRound: number, roundIndex: number) => string,
): number[][] {
  const rounds: number[][] = []
  const firstRound: number[] = []
  for (let i = 0; i < size / 2; i++) {
    const match = insertMatch(db, {
      stage_id: stageId,
      round_name: roundName(size / 2, 0),
      participant_ids: [participantIds[i] ?? null, participantIds[size - 1 - i] ?? null],
    })
    firstRound.push(match.id)
  }
  rounds.push(firstRound)

  for (let roundIndex = 1; roundIndex < Math.log2(size); roundIndex++) {
    const previous = at(rounds, roundIndex - 1)
    const matchesInRound = previous.length / 2
    const current: number[] = []
    for (let i = 0; i < matchesInRound; i++) {
      current.push(insertMatch(db, { stage_id: stageId, round_name: roundName(matchesInRound, roundIndex) }).id)
    }
    previous.forEach((matchId, i) => addAdvancement(db, matchId, 1, at(current, Math.floor(i / 2))))
    rounds.push(current)
  }
  return rounds
}

function singleRoundName(matchesInRound: number): string {
  if (matchesInRound === 1) return 'Finals'
  if (matchesInRound === 2) return 'Semifinals'
  if (matchesInRound === 4) return 'Quarterfinals'
  return `Round of ${matchesInRound * 2}`
}

function winnerRoundName(matchesInRound: number, roundIndex: number): string {
  if (roundIndex === 0) return `Round of ${matchesInRound * 2}`
  if (matchesInRound === 1) return 'Winner Finals'
  if (matchesInRound === 2) return 'Winner Semifinals'
  if (matchesInRound === 4) return 'Winner Quarterfinals'
  return `Winner Round ${roundIndex + 1}`
}

function loserRoundName(roundIndex: number, roundCount: number): string {
  if (roundIndex === roundCount - 1) return 'Loser Finals'
  if (roundIndex === roundCount - 2) return 'Loser Semifinals'
  return `Loser Round ${roundIndex + 1}`
}

export const singleElimination: FormatDefinition = {
  id: 'single_elimination',
  label: 'Single elimination',
  description: 'A participant is eliminated after one loss.',
  options: [],
  build: ({ db, eventId, participantIds }) => {
    const size = Math.max(2, nextPowerOfTwo(participantIds.length))
    const stage = insertStage(db, { event_id: eventId, name: 'Bracket', format: 'single_elimination' })
    buildRounds(db, stage.id, size, participantIds, singleRoundName)
  },
}

export const doubleElimination: FormatDefinition = {
  id: 'double_elimination',
  label: 'Double elimination',
  description: 'A participant is eliminated after two losses. Ends with a grand final.',
  options: [],
  build: ({ db, eventId, participantIds }) => {
    const size = Math.max(4, nextPowerOfTwo(participantIds.length))
    const format = 'double_elimination'
    const winners = insertStage(db, { event_id: eventId, name: 'Winners Bracket', format })
    const losers = insertStage(db, { event_id: eventId, name: 'Losers Bracket', format })
    const finals = insertStage(db, { event_id: eventId, name: 'Grand Finals', format })

    const winnerRounds = buildRounds(db, winners.id, size, participantIds, winnerRoundName)
    const winnerRoundCount = winnerRounds.length
    const firstRound = at(winnerRounds, 0)

    const loserRoundCount = 2 * (winnerRoundCount - 1)
    const loserRounds: number[][] = []
    for (let roundIndex = 0; roundIndex < loserRoundCount; roundIndex++) {
      const matchesInRound = Math.max(size / 2 ** (Math.floor(roundIndex / 2) + 2), 1)
      const current: number[] = []
      for (let i = 0; i < matchesInRound; i++) {
        current.push(
          insertMatch(db, { stage_id: losers.id, round_name: loserRoundName(roundIndex, loserRoundCount) }).id,
        )
      }
      loserRounds.push(current)
    }

    for (let roundIndex = 0; roundIndex < loserRoundCount - 1; roundIndex++) {
      const current = at(loserRounds, roundIndex)
      const next = at(loserRounds, roundIndex + 1)
      const sameSize = current.length === next.length
      current.forEach((matchId, i) => addAdvancement(db, matchId, 1, at(next, sameSize ? i : Math.floor(i / 2))))
    }

    const firstLoserRound = at(loserRounds, 0)
    firstRound.forEach((matchId, i) => {
      const mirrored = i % 2 === 1 ? firstRound.length - 1 - i : i
      addAdvancement(db, matchId, 2, at(firstLoserRound, Math.floor(mirrored / 2)))
    })
    for (let roundIndex = 1; roundIndex < winnerRoundCount; roundIndex++) {
      const sources = at(winnerRounds, roundIndex)
      const targets = at(loserRounds, 2 * roundIndex - 1)
      sources.forEach((matchId, i) => addAdvancement(db, matchId, 2, at(targets, sources.length - 1 - i)))
    }

    const loserFinals = at(at(loserRounds, loserRoundCount - 1), 0)
    const grandFinals = insertMatch(db, { stage_id: finals.id, round_name: 'Grand Finals' })
    updateMatchFields(db, grandFinals.id, { rematch_if_winner_of_match_id: loserFinals })
    addAdvancement(db, at(at(winnerRounds, winnerRoundCount - 1), 0), 1, grandFinals.id)
    addAdvancement(db, loserFinals, 1, grandFinals.id)
  },
}
