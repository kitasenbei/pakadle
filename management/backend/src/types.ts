export const MATCH_STATUSES = ['scheduled', 'in_progress', 'completed', 'cancelled', 'forfeit'] as const
export type MatchStatus = (typeof MATCH_STATUSES)[number]

export const FINISHED_STATUSES: readonly MatchStatus[] = ['completed', 'forfeit']

export const PERMISSIONS = [
  'events.create',
  'events.view',
  'events.edit',
  'events.delete',
  'participants.manage',
  'stages.manage',
  'matches.score',
  'referees.manage',
  'people.manage',
  'tokens.issue',
  'organizers.invite',
  'policies.manage',
] as const
export type Permission = (typeof PERMISSIONS)[number]

export const GLOBAL_PERMISSIONS: readonly Permission[] = [
  'events.create',
  'people.manage',
  'tokens.issue',
  'organizers.invite',
  'policies.manage',
]

export const NON_DELEGABLE_PERMISSIONS: readonly Permission[] = [
  'people.manage',
  'tokens.issue',
  'organizers.invite',
  'policies.manage',
]

export type SystemPolicy = 'owner' | 'referee'

export const GRANT_SCOPES = ['all', 'own', 'event'] as const
export type GrantScope = (typeof GRANT_SCOPES)[number]

export interface Policy {
  id: number
  name: string
  system_key: SystemPolicy | null
  is_builtin: boolean
  is_locked: boolean
  permissions: Permission[]
}

export interface Grant {
  id: number
  user_id: number
  policy_id: number
  policy_name: string
  scope: GrantScope
  event_id: number | null
  event_name: string | null
}

export const PLACEMENTS = ['entry_order', 'random'] as const

// An event's accent color. null on an event means the plain white look.
export const EVENT_COLORS = ['red', 'orange', 'green', 'teal', 'blue', 'indigo', 'purple', 'pink'] as const
export type EventColor = (typeof EVENT_COLORS)[number]
export type Placement = (typeof PLACEMENTS)[number]

export interface User {
  id: number
  name: string
  is_root: boolean
  invited_by: number | null
  created_at: string
  // Set only for a player signed in with Discord: no account (id 0), and view access to the events
  // they're a participant in.
  discord_id?: string
}

export interface Event {
  id: number
  owner_id: number
  name: string
  description: string | null
  color: EventColor | null
  // Show Discord avatars of players who registered with Discord.
  discord_avatars: boolean
  // Where the image stays in view when cropped, as percentages across and down.
  image_focus_x: number
  image_focus_y: number
  has_background: boolean
  background_updated_at: string | null
  created_at: string
}

export interface EventSummary extends Event {
  owner_name: string
  participant_count: number
  total_matches: number
  completed_matches: number
}

export interface Participant {
  id: number
  event_id: number
  name: string
  is_registered: boolean
  stays_playing: boolean
  is_placed: boolean
  // Registered themselves with Discord. avatar_url is their Discord picture, loaded from Discord's
  // servers, and null when the event hides avatars.
  from_discord: boolean
  avatar_url: string | null
  // When the player last said when they're free, through their personal link.
  availability_set_at: string | null
  created_at: string
}

export interface Stage {
  id: number
  event_id: number
  name: string
  position: number
  format: string | null
  is_completed: boolean
  created_at: string
}

export interface StageSummary extends Stage {
  total_matches: number
  completed_matches: number
}

export interface MatchSlot {
  slot: number
  participant_id: number | null
  participant_name: string | null
  // Their Discord picture, when they registered with Discord and the event shows avatars.
  avatar_url: string | null
  score: number | null
  placing: number | null
  forfeited: boolean
}

export interface Advancement {
  placing: number
  target_match_id: number
}

export interface Match {
  id: number
  stage_id: number
  round_name: string | null
  match_status: MatchStatus
  is_completed: boolean
  is_bye: boolean
  scheduled_time: string | null
  match_link: string | null
  referee_name: string | null
  forfeit_reason: string | null
  rematch_of_match_id: number | null
  rematch_if_winner_of_match_id: number | null
  created_at: string
  updated_at: string
  slots: MatchSlot[]
  advancements: Advancement[]
}

export interface ProgressionResult {
  advanced: Array<{ participant_id: number; placing: number; target_match_id: number }>
  rematch_created: boolean
  rematch_match_id: number | null
}
