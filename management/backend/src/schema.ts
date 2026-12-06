import { sql } from 'drizzle-orm'
import { blob, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import type { EventColor, GrantScope, MatchStatus, SystemPolicy } from './types'

export const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`

const createdAt = () => text('created_at').notNull().default(now)

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull(),
  isRoot: integer('is_root', { mode: 'boolean' }).notNull().default(false),
  invitedBy: integer('invited_by'),
  createdAt: createdAt(),
  passwordHash: text('password_hash'),
  setupHash: text('setup_hash'),
  setupExpiresAt: text('setup_expires_at'),
  deletedAt: text('deleted_at'),
  deletedBy: integer('deleted_by'),
})

export const sessions = sqliteTable('sessions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  createdAt: createdAt(),
  expiresAt: text('expires_at').notNull(),
})

export const playerSessions = sqliteTable('player_sessions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  tokenHash: text('token_hash').notNull(),
  discordId: text('discord_id').notNull(),
  name: text('name').notNull(),
  createdAt: createdAt(),
  expiresAt: text('expires_at').notNull(),
})

export const policies = sqliteTable('policies', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  systemKey: text('system_key').$type<SystemPolicy>(),
  createdAt: createdAt(),
})

export const policyPermissions = sqliteTable(
  'policy_permissions',
  {
    policyId: integer('policy_id').notNull(),
    permission: text('permission').notNull(),
  },
  (table) => [primaryKey({ columns: [table.policyId, table.permission] })],
)

export const events = sqliteTable('events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ownerId: integer('owner_id').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  background: blob('background', { mode: 'buffer' }),
  backgroundType: text('background_type'),
  backgroundUpdatedAt: text('background_updated_at'),
  createdAt: createdAt(),
  color: text('color').$type<EventColor>(),
  deletedAt: text('deleted_at'),
  deletedBy: integer('deleted_by'),
  registrationCode: text('registration_code'),
  registrationOpen: integer('registration_open', { mode: 'boolean' }).notNull().default(false),
  registrationLimit: integer('registration_limit'),
  playerLimit: integer('player_limit'),
  discordAvatars: integer('discord_avatars', { mode: 'boolean' }).notNull().default(true),
  imageFocusX: real('image_focus_x').notNull().default(50),
  imageFocusY: real('image_focus_y').notNull().default(50),
  thumbnail: blob('thumbnail', { mode: 'buffer' }),
  thumbnailType: text('thumbnail_type'),
})

export const grants = sqliteTable('grants', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  policyId: integer('policy_id').notNull(),
  scope: text('scope').$type<GrantScope>().notNull(),
  eventId: integer('event_id'),
  grantedBy: integer('granted_by'),
  createdAt: createdAt(),
})

export const invites = sqliteTable('invites', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  codeHash: text('code_hash').notNull(),
  createdBy: integer('created_by'),
  policyId: integer('policy_id'),
  scope: text('scope').$type<GrantScope>(),
  eventId: integer('event_id'),
  createdAt: createdAt(),
  expiresAt: text('expires_at').notNull(),
  usedBy: integer('used_by'),
  usedAt: text('used_at'),
})

export const participants = sqliteTable('participants', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  eventId: integer('event_id').notNull(),
  name: text('name').notNull(),
  isRegistered: integer('is_registered', { mode: 'boolean' }).notNull().default(true),
  staysPlaying: integer('stays_playing', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
  discordId: text('discord_id'),
  discordAvatar: text('discord_avatar'),
  availabilityCode: text('availability_code'),
  availability: text('availability'),
  availabilityTimeZone: text('availability_time_zone'),
  availabilityUpdatedAt: text('availability_updated_at'),
  availabilitySessionHash: text('availability_session_hash'),
  availabilitySessionExpiresAt: text('availability_session_expires_at'),
})

export const bans = sqliteTable('bans', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ownerId: integer('owner_id').notNull(),
  discordId: text('discord_id').notNull(),
  name: text('name').notNull(),
  bannedBy: integer('banned_by'),
  eventId: integer('event_id'),
  createdAt: createdAt(),
})

export const stages = sqliteTable('stages', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  eventId: integer('event_id').notNull(),
  name: text('name').notNull(),
  position: integer('position').notNull(),
  format: text('format'),
  isCompleted: integer('is_completed', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
})

export const matches = sqliteTable('matches', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  stageId: integer('stage_id').notNull(),
  roundName: text('round_name'),
  matchStatus: text('match_status').$type<MatchStatus>().notNull().default('scheduled'),
  isCompleted: integer('is_completed', { mode: 'boolean' }).notNull().default(false),
  isBye: integer('is_bye', { mode: 'boolean' }).notNull().default(false),
  scheduledTime: text('scheduled_time'),
  matchLink: text('match_link'),
  refereeName: text('referee_name'),
  forfeitReason: text('forfeit_reason'),
  rematchOfMatchId: integer('rematch_of_match_id'),
  rematchIfWinnerOfMatchId: integer('rematch_if_winner_of_match_id'),
  createdAt: createdAt(),
  updatedAt: text('updated_at').notNull().default(now),
})

export const matchSlots = sqliteTable(
  'match_slots',
  {
    matchId: integer('match_id').notNull(),
    slot: integer('slot').notNull(),
    participantId: integer('participant_id'),
    score: real('score'),
    placing: integer('placing'),
    forfeited: integer('forfeited', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.matchId, table.slot] })],
)

export const advancements = sqliteTable(
  'advancements',
  {
    sourceMatchId: integer('source_match_id').notNull(),
    placing: integer('placing').notNull(),
    targetMatchId: integer('target_match_id').notNull(),
  },
  (table) => [primaryKey({ columns: [table.sourceMatchId, table.placing] })],
)
