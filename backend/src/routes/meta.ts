import { Hono } from 'hono'
import type { Db } from '../db'
import { FORMATS } from '../formats/registry'
import type { AppEnv } from '../http'
import { LIMITS } from '@pakadle/shared'
import { grantablePermissions } from '../store/access'
import {
  EVENT_COLORS,
  FINISHED_STATUSES,
  GLOBAL_PERMISSIONS,
  GRANT_SCOPES,
  type GrantScope,
  MATCH_STATUSES,
  PLACEMENTS,
  type Permission,
} from '../types'

const PLACEMENT_LABELS: Record<(typeof PLACEMENTS)[number], string> = {
  entry_order: 'In the order they were added',
  random: 'Random draw',
}

const PERMISSION_LABELS: Record<Permission, string> = {
  'events.create': 'Create events',
  'events.view': 'View',
  'events.edit': 'Edit name, description, color and background',
  'events.delete': 'Delete',
  'participants.manage': 'Manage participants',
  'stages.manage': 'Manage stages and matches',
  'matches.score': 'Record results',
  'referees.manage': 'Invite referees',
  'people.manage': 'Manage people and their access',
  'tokens.issue': 'Create accounts and reset passwords',
  'organizers.invite': 'Invite organizers',
  'policies.manage': 'Manage policies',
}

const SCOPE_LABELS: Record<GrantScope, string> = {
  all: 'All events',
  own: 'Events they own',
  event: 'One event',
}

export function metaRoutes(db: Db, discordRegistration: boolean): Hono<AppEnv> {
  const router = new Hono<AppEnv>()

  router.get('/', (c) =>
    c.json({
      formats: FORMATS.map(({ id, label, description, options }) => ({ id, label, description, options })),
      placements: PLACEMENTS.map((id) => ({ id, label: PLACEMENT_LABELS[id] })),
      statuses: MATCH_STATUSES.map((id) => ({ id, finished: FINISHED_STATUSES.includes(id) })),
      permissions: grantablePermissions(db, c.get('user')).map((id) => ({
        id,
        label: PERMISSION_LABELS[id],
        global: GLOBAL_PERMISSIONS.includes(id),
      })),
      scopes: GRANT_SCOPES.map((id) => ({ id, label: SCOPE_LABELS[id] })),
      colors: EVENT_COLORS,
      limits: LIMITS,
      discord_registration: discordRegistration,
    }),
  )

  return router
}
