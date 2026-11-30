import type { EventColor, GrantScope, MatchStatus, Permission, Placement, SystemPolicy } from './constants'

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

export interface Me extends User {
  has_password: boolean
  is_player: boolean
  permissions: Permission[]
  is_owner: boolean
}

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

export interface Person extends Omit<User, 'invited_by'> {
  grants: Grant[]
}

export interface IssuedSetup {
  user: { id: number; name: string }
  setup: { code: string; expires_at: string }
}

export interface Invite {
  id: number
  created_by: number | null
  created_by_name: string | null
  policy_id: number | null
  policy_name: string | null
  scope: GrantScope | null
  event_id: number | null
  event_name: string | null
  expires_at: string
}

export interface CreatedInvite {
  invite: { id: number; code: string; expires_at: string }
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

export interface EventDetails extends Event {
  permissions: Permission[]
}

export interface EventSummary extends Event {
  owner_name: string
  participant_count: number
  total_matches: number
  completed_matches: number
}

export interface EventListItem extends EventSummary {
  permissions: Permission[]
  // Only for a player signed in with Discord: whether the organizer accepted them.
  my_status?: 'accepted' | 'pending'
}

export interface TrashedEvent {
  id: number
  name: string
  owner_name: string
  deleted_at: string
  deleted_by_name: string | null
}

export interface TrashedUser {
  id: number
  name: string
  deleted_at: string
  deleted_by_name: string | null
}

export interface Referee {
  id: number
  name: string
}

export interface RefereeSuggestion {
  id: number
  name: string
  // The most recent of the actor's events they referee, and how many there are in all.
  latest_event: string
  event_count: number
}

export interface Registration {
  code: string | null
  open: boolean
  // How many can sign up through the link, approved or waiting.
  limit: number | null
  // How many can be approved, which is how many the bracket takes.
  player_limit: number | null
  participants: number
  approved: number
}

export interface RegistrationPage {
  event_name: string
  open: boolean
  full: boolean
  // Every player spot is taken, but people can still sign up and wait for one.
  waitlist: boolean
  discord: boolean
  has_background: boolean
  image_focus: [number, number]
  avatars: boolean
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

export interface Availability {
  slots: number[]
  time_zone: string | null
  updated_at: string | null
}

export interface AvailabilityPage {
  event_name: string
  participant_name: string
  avatar_url: string | null
  signed_in: boolean
  availability: Availability | null
}

export type PlayerTimeStatus = 'set' | 'not_set' | 'not_discord'

export interface MatchAvailability {
  players: Array<{ id: number; name: string; status: PlayerTimeStatus }>
  // Half-hours from now on when every player who marked their hours is free.
  common: number[]
}

export interface Ban {
  id: number
  name: string
  owner_name: string
  banned_by_name: string | null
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

export interface SwapResult {
  // Participants who now go through a bye without playing, and those who no longer do.
  forwarded: number[]
  unforwarded: number[]
}

// Registered participants who are in no match yet, and the free spots they could take.
export interface LateJoinerStatus {
  waiting: number
  open_spots: number
  rebuild_allowed: boolean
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
  placements: Array<{ id: Placement; label: string }>
  statuses: Array<{ id: MatchStatus; finished: boolean }>
  permissions: Array<{ id: Permission; label: string; global: boolean }>
  scopes: Array<{ id: GrantScope; label: string }>
  discord_registration: boolean
  colors: EventColor[]
  limits: {
    name_length: number
    description_length: number
    round_name_length: number
    link_length: number
    background_bytes: number
    background_types: readonly string[]
    participants_per_generation: number
    slots_per_match: number
  }
}
