export type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled' | 'forfeit'
export type GrantScope = 'all' | 'own' | 'event'

export interface User {
  id: number
  name: string
  is_root: boolean
  created_at: string
}

export interface FormatOption {
  key: string
  label: string
  help: string
  min: number
  max: number
  default: number
}

export interface Format {
  id: string
  label: string
  description: string
  options: FormatOption[]
}

export interface Meta {
  formats: Format[]
  placements: Array<{ id: string; label: string }>
  statuses: Array<{ id: MatchStatus; finished: boolean }>
  permissions: Array<{ id: string; label: string; global: boolean }>
  scopes: Array<{ id: GrantScope; label: string }>
  discord_registration: boolean
  colors: string[]
  limits: {
    name_length: number
    description_length: number
    round_name_length: number
    link_length: number
    background_bytes: number
    background_types: string[]
    participants_per_generation: number
    slots_per_match: number
  }
}

export interface EventDetails {
  id: number
  owner_id: number
  name: string
  description: string | null
  color: string | null
  discord_avatars: boolean
  image_focus_x: number
  image_focus_y: number
  has_background: boolean
  background_updated_at: string | null
  created_at: string
  permissions: string[]
}

export interface EventSummary extends EventDetails {
  // Only for a player signed in with Discord: whether the organizer accepted them.
  my_status?: 'accepted' | 'pending'
  owner_name: string
  participant_count: number
  total_matches: number
  completed_matches: number
}

export interface Policy {
  id: number
  name: string
  is_builtin: boolean
  is_locked: boolean
  permissions: string[]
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

export interface GrantInput {
  policy_id: number
  scope: GrantScope
  event_id: number | null
}

export interface Person extends User {
  grants: Grant[]
}

export interface EventInput {
  name: string
  description: string | null
  color: string | null
  discord_avatars: boolean
}

export interface Participant {
  id: number
  event_id: number
  name: string
  is_registered: boolean
  stays_playing: boolean
  is_placed: boolean
  from_discord: boolean
  avatar_url: string | null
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
  total_matches: number
  completed_matches: number
}

export interface MatchSlot {
  slot: number
  participant_id: number | null
  participant_name: string | null
  avatar_url: string | null
  score: number | null
  placing: number | null
  forfeited: boolean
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
  slots: MatchSlot[]
  advancements: Array<{ placing: number; target_match_id: number }>
}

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

export interface MatchCreate {
  round_name?: string | null
  slot_count: number
  participant_ids: Array<number | null>
  scheduled_time?: string | null
  referee_name?: string | null
}

export interface GenerateRequest {
  format: string
  placement: string
  options: Record<string, number>
}

export interface MatchDraft {
  stage_id: number
  stage_name: string
}
