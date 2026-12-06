export const MATCH_STATUSES = ['scheduled', 'in_progress', 'completed', 'cancelled', 'forfeit'] as const
export type MatchStatus = (typeof MATCH_STATUSES)[number]

export const FINISHED_STATUSES: readonly MatchStatus[] = ['completed', 'cancelled', 'forfeit']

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

export const PLACEMENTS = ['entry_order', 'random'] as const
export type Placement = (typeof PLACEMENTS)[number]

// An event's accent color. null on an event means the plain white look.
export const EVENT_COLORS = ['red', 'orange', 'green', 'teal', 'blue', 'indigo', 'purple', 'pink'] as const
export type EventColor = (typeof EVENT_COLORS)[number]

export const LIMITS = {
  name_length: 100,
  password_min: 10,
  password_max: 200,
  description_length: 500,
  round_name_length: 50,
  link_length: 255,
  background_bytes: 5 * 1024 * 1024,
  // The small copy the event list shows; the browser makes it when the image is uploaded.
  thumbnail_bytes: 256 * 1024,
  background_types: ['image/png', 'image/jpeg', 'image/webp'],
  participants_per_generation: 256,
  slots_per_match: 16,
} as const

// How far ahead a player can mark, and how much a single save may hold.
export const AVAILABILITY_AHEAD_DAYS = 12 * 7 + 7
export const MAX_AVAILABILITY_SLOTS = AVAILABILITY_AHEAD_DAYS * 48
