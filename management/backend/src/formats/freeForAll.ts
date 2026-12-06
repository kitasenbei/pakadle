import { LIMITS } from '@pakadle/shared'
import { addAdvancement, insertMatch } from '../store/matches'
import { insertStage } from '../store/stages'
import { type FormatDefinition, at } from './types'

export const freeForAll: FormatDefinition = {
  id: 'free_for_all',
  label: 'Free-for-all heats',
  description: 'Matches have several sides. The top finishers of each match advance.',
  options: [
    {
      key: 'sides',
      label: 'Sides per match',
      help: 'How many participants compete against each other in one match.',
      min: 3,
      max: LIMITS.slots_per_match,
      default: 4,
    },
    {
      key: 'advance',
      label: 'Advance per match',
      help: 'How many of them move on to the next round.',
      min: 1,
      max: LIMITS.slots_per_match / 2,
      default: 2,
    },
  ],
  validate: (options) =>
    (options.advance ?? 0) * 2 > (options.sides ?? 0) ? 'At most half of the sides in a match can advance' : null,
  build: ({ db, eventId, participantIds, options }) => {
    const sides = options.sides as number
    const advance = options.advance as number
    const stage = insertStage(db, { event_id: eventId, name: 'Heats', format: 'free_for_all' })

    const heatCounts: number[] = []
    let entrants = participantIds.length
    for (;;) {
      const heats = entrants <= sides ? 1 : Math.ceil(entrants / sides)
      heatCounts.push(heats)
      if (heats === 1) {
        break
      }
      entrants = heats * advance
    }

    const roundName = (roundIndex: number): string => {
      const fromEnd = heatCounts.length - 1 - roundIndex
      if (fromEnd === 0) return 'Final'
      if (fromEnd === 1) return 'Semifinals'
      return `Round ${roundIndex + 1}`
    }

    let previous: number[] = []
    heatCounts.forEach((heats, roundIndex) => {
      const incoming = roundIndex === 0 ? participantIds.length : previous.length * advance
      const current: number[] = []
      for (let heat = 0; heat < heats; heat++) {
        const seats = Math.ceil((incoming - heat) / heats)
        const seated = roundIndex === 0 ? participantIds.filter((_, index) => index % heats === heat) : undefined
        current.push(
          insertMatch(db, {
            stage_id: stage.id,
            round_name: roundName(roundIndex),
            slot_count: seats,
            participant_ids: seated,
          }).id,
        )
      }
      for (let placing = 1; placing <= advance && roundIndex > 0; placing++) {
        previous.forEach((matchId, index) => {
          const entrant = (placing - 1) * previous.length + index
          addAdvancement(db, matchId, placing, at(current, entrant % heats))
        })
      }
      previous = current
    })
  },
}
