import type { Match } from '@pakadle/shared'
import { vocabulary } from '../../vocabulary'

// A message ready to paste into Discord. Times use Discord's timestamp syntax, which every
// reader sees in their own time zone, with a live "in 3 hours" next to it.
export function shareText(match: Match, eventName: string, when: Date | null): string {
  const round = match.round_name ?? `${vocabulary.match.One} ${match.id}`
  const sides = match.slots.map((slot) => slot.participant_name ?? vocabulary.emptySide).join(' vs ')
  const lines = [`**${eventName} · ${round}**`, sides]
  if (when) {
    const seconds = Math.floor(when.getTime() / 1000)
    lines.push(`<t:${seconds}:F> (<t:${seconds}:R>)`)
  }
  if (match.referee_name) lines.push(`Referee: ${match.referee_name}`)
  if (match.match_link) lines.push(`Link: ${match.match_link}`)
  return lines.join('\n')
}
