import type { MatchStatus } from './types'

export interface Noun {
  one: string
  many: string
  One: string
  Many: string
}

function noun(one: string, many: string): Noun {
  const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)
  return { one, many, One: capitalize(one), Many: capitalize(many) }
}

export const vocabulary = {
  event: noun('event', 'events'),
  participant: noun('participant', 'participants'),
  stage: noun('stage', 'stages'),
  match: noun('match', 'matches'),
  side: noun('side', 'sides'),
  referee: noun('referee', 'referees'),
  person: noun('person', 'people'),
  policy: noun('policy', 'policies'),
  statuses: {
    scheduled: 'Scheduled',
    in_progress: 'Live',
    completed: 'Completed',
    cancelled: 'Cancelled',
    forfeit: 'Forfeit',
  } satisfies Record<MatchStatus, string>,
  sideHelp: 'A side is one participant in a match. Most matches have 2 sides facing each other.',
  bye: 'Bye',
  emptySide: 'TBD',
  unassigned: 'Unassigned',
  forfeitMark: 'FF',
}

export function count(total: number, word: Noun): string {
  return `${total} ${total === 1 ? word.one : word.many}`
}

export function ordinal(placing: number): string {
  const tens = placing % 100
  if (tens >= 11 && tens <= 13) return `${placing}th`
  const suffix = ['th', 'st', 'nd', 'rd'][placing % 10] ?? 'th'
  return `${placing}${suffix}`
}
