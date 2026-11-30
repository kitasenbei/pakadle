import { z } from 'zod'
import { EVENT_COLORS, GRANT_SCOPES, LIMITS, MATCH_STATUSES, MAX_AVAILABILITY_SLOTS, PLACEMENTS } from './constants'

const name = z.string().trim().min(1).max(LIMITS.name_length)
const isoTime = z.iso.datetime({ offset: true })

export const passwordSchema = z
  .string()
  .min(LIMITS.password_min, { error: `Use at least ${LIMITS.password_min} characters` })
  .max(LIMITS.password_max)

export const loginSchema = z.object({
  handle: z.string().trim().min(1),
  password: z.string().min(1),
  remember: z.boolean().default(false),
})
export type LoginInput = z.input<typeof loginSchema>

export const setupSchema = z.object({ code: z.string().min(1), password: passwordSchema })
export type SetupInput = z.input<typeof setupSchema>

export const joinSchema = z.object({
  code: z.string().min(1),
  handle: name,
  password: passwordSchema,
  remember: z.boolean().default(false),
})
export type JoinInput = z.input<typeof joinSchema>

export const recoverSchema = z.object({ key: z.string().trim().min(1), remember: z.boolean().default(false) })
export type RecoverInput = z.input<typeof recoverSchema>

export const passwordChangeSchema = z.object({ current: z.string().optional(), password: passwordSchema })
export type PasswordChangeInput = z.input<typeof passwordChangeSchema>

export const grantSchema = z.object({
  policy_id: z.number().int().positive(),
  scope: z.enum(GRANT_SCOPES),
  event_id: z.number().int().positive().nullable().optional(),
})
export type GrantInput = z.input<typeof grantSchema>

export const userCreateSchema = z.object({ name, grant: grantSchema.optional() })
export type UserCreateInput = z.input<typeof userCreateSchema>

export const renameSchema = z.object({ name })
export type RenameInput = z.input<typeof renameSchema>

// Without grant the new account organizes its own events; grant null means it starts with no access.
export const inviteSchema = z.object({ grant: grantSchema.nullable().optional() })
export type InviteInput = z.input<typeof inviteSchema>

export const policySchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.round_name_length),
  permissions: z.array(z.string()).max(64),
})
export type PolicyInput = z.input<typeof policySchema>

export const policyUpdateSchema = policySchema.partial()
export type PolicyUpdateInput = z.input<typeof policyUpdateSchema>

export const eventCreateSchema = z.object({
  name,
  description: z.string().trim().max(LIMITS.description_length).nullable().optional(),
  color: z.enum(EVENT_COLORS).nullable().optional(),
  discord_avatars: z.boolean().optional(),
  image_focus_x: z.number().min(0).max(100).optional(),
  image_focus_y: z.number().min(0).max(100).optional(),
})
export type EventCreateInput = z.input<typeof eventCreateSchema>

export const eventUpdateSchema = eventCreateSchema.partial()
export type EventUpdateInput = z.input<typeof eventUpdateSchema>

export const refereeAddSchema = z.object({ name })
export type RefereeAddInput = z.input<typeof refereeAddSchema>

export const registrationUpdateSchema = z.object({
  open: z.boolean().optional(),
  limit: z.number().int().min(1).max(LIMITS.participants_per_generation).nullable().optional(),
  player_limit: z.number().int().min(2).max(LIMITS.participants_per_generation).nullable().optional(),
  new_link: z.boolean().optional(),
})
export type RegistrationUpdateInput = z.input<typeof registrationUpdateSchema>

export const participantCreateSchema = z.object({ name, is_registered: z.boolean().optional() })
export type ParticipantCreateInput = z.input<typeof participantCreateSchema>

export const participantUpdateSchema = participantCreateSchema.partial()
export type ParticipantUpdateInput = z.input<typeof participantUpdateSchema>

export const availabilityLinkSchema = z.object({ renew: z.boolean().default(false) })
export type AvailabilityLinkInput = z.input<typeof availabilityLinkSchema>

export const availabilitySaveSchema = z.object({
  slots: z.array(z.number().int().min(0)).max(MAX_AVAILABILITY_SLOTS),
  time_zone: z.string().max(64).nullable().optional(),
})
export type AvailabilitySaveInput = z.input<typeof availabilitySaveSchema>

export const stageCreateSchema = z.object({ name: z.string().trim().min(1).max(LIMITS.round_name_length) })
export type StageCreateInput = z.input<typeof stageCreateSchema>

export const generateSchema = z.object({
  format: z.string(),
  placement: z.enum(PLACEMENTS).default('entry_order'),
  options: z.record(z.string(), z.unknown()).default({}),
})
export type GenerateInput = z.input<typeof generateSchema>

export const matchCreateSchema = z.object({
  round_name: z.string().trim().max(LIMITS.round_name_length).nullable().optional(),
  slot_count: z.number().int().min(1).max(LIMITS.slots_per_match).default(2),
  participant_ids: z.array(z.number().int().positive().nullable()).max(LIMITS.slots_per_match).default([]),
  scheduled_time: isoTime.nullable().optional(),
  referee_name: z.string().trim().max(LIMITS.name_length).nullable().optional(),
})
export type MatchCreateInput = z.input<typeof matchCreateSchema>

export const slotPatchSchema = z.object({
  slot: z.number().int().min(0),
  participant_id: z.number().int().positive().nullable().optional(),
  score: z.number().nullable().optional(),
  placing: z.number().int().positive().nullable().optional(),
  forfeited: z.boolean().optional(),
})
export type SlotPatch = z.output<typeof slotPatchSchema>

const sideSchema = z.object({ match_id: z.number().int().positive(), slot: z.number().int().min(0) })

// Trades the players on two sides of first-round matches, or moves one onto an empty side.
export const swapSchema = z.object({ from: sideSchema, to: sideSchema })
export type SwapInput = z.input<typeof swapSchema>

export const matchPatchSchema = z.object({
  round_name: z.string().trim().max(LIMITS.round_name_length).nullable().optional(),
  match_status: z.enum(MATCH_STATUSES).optional(),
  scheduled_time: isoTime.nullable().optional(),
  match_link: z.string().trim().max(LIMITS.link_length).nullable().optional(),
  referee_name: z.string().trim().max(LIMITS.name_length).nullable().optional(),
  forfeit_reason: z.string().trim().max(LIMITS.description_length).nullable().optional(),
  slot_count: z.number().int().min(1).max(LIMITS.slots_per_match).optional(),
  slots: z.array(slotPatchSchema).max(LIMITS.slots_per_match).optional(),
})
export type MatchPatch = z.output<typeof matchPatchSchema>
export type MatchPatchInput = z.input<typeof matchPatchSchema>
