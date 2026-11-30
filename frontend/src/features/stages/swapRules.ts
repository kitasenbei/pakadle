import type { Match, MatchSlot } from '@pakadle/shared'

// The same rules the server applies to a swap, so the bracket can show them before a drop. The
// server still decides: what is shown here may be a few seconds old.

export function firstRoundIds(matches: Match[]): Set<number> {
  const fed = new Set(matches.flatMap((match) => match.advancements.map((rule) => rule.target_match_id)))
  return new Set(matches.filter((match) => !fed.has(match.id)).map((match) => match.id))
}

// Why a side can't take part in a swap, or null when it can.
export function sideBlock(match: Match, firstRound: Set<number>): string | null {
  if (!firstRound.has(match.id)) {
    return `Players reach ${match.round_name ?? 'this round'} through results`
  }
  if (match.slots.some((slot) => slot.score !== null)) {
    return 'This match already has a score'
  }
  if (!match.is_bye && match.match_status !== 'scheduled') {
    return 'This match has already started'
  }
  return null
}

export interface SideRef {
  match_id: number
  slot: number
}

export const sideId = (match: Match, slot: MatchSlot) => `${match.id}:${slot.slot}`

export function parseSideId(id: string): SideRef {
  const [match, slot] = id.split(':').map(Number)
  return { match_id: match as number, slot: slot as number }
}
