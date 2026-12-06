import { and, asc, count, eq, isNull, or, sql } from 'drizzle-orm'
import { type Db, transaction } from '../db'
import { events, grants, participants, policies, policyPermissions, users } from '../schema'
import {
  type Event,
  GLOBAL_PERMISSIONS,
  type Grant,
  NON_DELEGABLE_PERMISSIONS,
  type GrantScope,
  PERMISSIONS,
  type Permission,
  type Policy,
  type RefereeSuggestion,
  type SystemPolicy,
  type User,
} from '../types'

function toPolicy(
  row: { id: number; name: string; systemKey: SystemPolicy | null },
  permissions: Permission[],
): Policy {
  return {
    id: row.id,
    name: row.name,
    system_key: row.systemKey,
    is_builtin: row.systemKey !== null,
    is_locked: row.systemKey === 'owner',
    permissions,
  }
}

function permissionsByPolicy(db: Db): Map<number, Permission[]> {
  const result = new Map<number, Permission[]>()
  for (const row of db.select().from(policyPermissions).all()) {
    result.set(row.policyId, [...(result.get(row.policyId) ?? []), row.permission as Permission])
  }
  for (const [id, permissions] of result) {
    result.set(
      id,
      PERMISSIONS.filter((permission) => permissions.includes(permission)),
    )
  }
  return result
}

function listPolicies(db: Db): Policy[] {
  const permissions = permissionsByPolicy(db)
  return db
    .select({ id: policies.id, name: policies.name, systemKey: policies.systemKey })
    .from(policies)
    .orderBy(sql`${policies.systemKey} IS NULL`, asc(policies.id))
    .all()
    .map((row) => toPolicy(row, permissions.get(row.id) ?? []))
}

export function getPolicy(db: Db, id: number): Policy | null {
  return listPolicies(db).find((policy) => policy.id === id) ?? null
}

export function systemPolicy(db: Db, key: SystemPolicy): Policy {
  const policy = listPolicies(db).find((candidate) => candidate.system_key === key)
  if (!policy) {
    throw new Error(`The built-in ${key} policy is missing`)
  }
  return policy
}

export function findPolicyByName(db: Db, name: string): Policy | null {
  return listPolicies(db).find((policy) => policy.name === name) ?? null
}

function setPolicyPermissions(db: Db, id: number, permissions: Permission[]): void {
  db.delete(policyPermissions).where(eq(policyPermissions.policyId, id)).run()
  for (const permission of new Set(permissions)) {
    db.insert(policyPermissions).values({ policyId: id, permission }).run()
  }
}

export function insertPolicy(db: Db, policy: { name: string; permissions: Permission[] }): Policy {
  return transaction(db, () => {
    const { id } = db.insert(policies).values({ name: policy.name }).returning({ id: policies.id }).get()
    setPolicyPermissions(db, id, policy.permissions)
    return getPolicy(db, id) as Policy
  })
}

export function updatePolicy(db: Db, id: number, fields: { name?: string; permissions?: Permission[] }): void {
  transaction(db, () => {
    if (fields.name !== undefined) {
      db.update(policies).set({ name: fields.name }).where(eq(policies.id, id)).run()
    }
    if (fields.permissions !== undefined) {
      setPolicyPermissions(db, id, fields.permissions)
    }
  })
}

export function deletePolicy(db: Db, id: number): void {
  db.delete(policies).where(eq(policies.id, id)).run()
}

export function countGrantsOfPolicy(db: Db, policyId: number): number {
  return db.select({ total: count() }).from(grants).where(eq(grants.policyId, policyId)).get()?.total ?? 0
}

function grantQuery(db: Db) {
  return db
    .select({
      id: grants.id,
      user_id: grants.userId,
      policy_id: grants.policyId,
      policy_name: policies.name,
      scope: grants.scope,
      event_id: grants.eventId,
      event_name: events.name,
    })
    .from(grants)
    .innerJoin(policies, eq(policies.id, grants.policyId))
    .leftJoin(events, eq(events.id, grants.eventId))
}

// Leaves out access to events in the trash; it comes back with the event.
export function listGrants(db: Db): Grant[] {
  return grantQuery(db)
    .where(or(isNull(grants.eventId), isNull(events.deletedAt)))
    .orderBy(asc(grants.id))
    .all()
}

export function getGrant(db: Db, id: number): Grant | null {
  return grantQuery(db).where(eq(grants.id, id)).get() ?? null
}

export function findGrant(
  db: Db,
  grant: { user_id: number; policy_id: number; scope: GrantScope; event_id: number | null },
): Grant | null {
  return (
    grantQuery(db)
      .where(
        and(
          eq(grants.userId, grant.user_id),
          eq(grants.policyId, grant.policy_id),
          eq(grants.scope, grant.scope),
          sql`${grants.eventId} IS ${grant.event_id}`,
        ),
      )
      .get() ?? null
  )
}

export function insertGrant(
  db: Db,
  grant: { user_id: number; policy_id: number; scope: GrantScope; event_id: number | null; granted_by: number | null },
): Grant {
  const { id } = db
    .insert(grants)
    .values({
      userId: grant.user_id,
      policyId: grant.policy_id,
      scope: grant.scope,
      eventId: grant.event_id,
      grantedBy: grant.granted_by,
    })
    .returning({ id: grants.id })
    .get()
  return getGrant(db, id) as Grant
}

export function deleteGrant(db: Db, id: number): void {
  db.delete(grants).where(eq(grants.id, id)).run()
}

interface HeldPermission {
  permission: Permission
  scope: GrantScope
  event_id: number | null
}

function heldPermissions(db: Db, userId: number): HeldPermission[] {
  return db
    .select({
      permission: sql<Permission>`${policyPermissions.permission}`,
      scope: grants.scope,
      event_id: grants.eventId,
    })
    .from(grants)
    .innerJoin(policyPermissions, eq(policyPermissions.policyId, grants.policyId))
    .where(eq(grants.userId, userId))
    .all()
}

export function ensureOwnerGrant(db: Db, user: User): void {
  const owner = systemPolicy(db, 'owner')
  const grant = { user_id: user.id, policy_id: owner.id, scope: 'all' as const, event_id: null }
  if (!findGrant(db, grant)) {
    insertGrant(db, { ...grant, granted_by: null })
  }
}

export function unrestrictedPermissions(db: Db, user: User): Permission[] {
  if (user.is_root) {
    return [...PERMISSIONS]
  }
  const held = heldPermissions(db, user.id).filter((entry) => entry.scope === 'all')
  return PERMISSIONS.filter((permission) => held.some((entry) => entry.permission === permission))
}

export function grantablePermissions(db: Db, user: User): Permission[] {
  const held = unrestrictedPermissions(db, user)
  return user.is_root ? held : held.filter((permission) => !NON_DELEGABLE_PERMISSIONS.includes(permission))
}

function accessOf(db: Db, userId: number): Permission[] {
  const held = heldPermissions(db, userId)
  return PERMISSIONS.filter((permission) => held.some((entry) => entry.permission === permission))
}

function isWithin(permissions: readonly Permission[], limit: readonly Permission[]): boolean {
  return permissions.every((permission) => limit.includes(permission))
}

export function canActOn(db: Db, actor: User, target: User): boolean {
  if (target.is_root) {
    return false
  }
  return actor.is_root || isWithin(accessOf(db, target.id), grantablePermissions(db, actor))
}

export function grantablePolicies(db: Db, actor: User): Policy[] {
  const grantable = grantablePermissions(db, actor)
  return listPolicies(db).filter((policy) => isWithin(policy.permissions, grantable))
}

export function globalPermissions(db: Db, user: User): Permission[] {
  if (user.is_root) {
    return [...GLOBAL_PERMISSIONS]
  }
  const held = heldPermissions(db, user.id).filter((entry) => entry.scope !== 'event')
  return GLOBAL_PERMISSIONS.filter((permission) => held.some((entry) => entry.permission === permission))
}

export function eventPermissions(db: Db, user: User, event: Pick<Event, 'id' | 'owner_id'>): Permission[] {
  // A player signed in with Discord only sees the events they're a participant in.
  if (user.discord_id !== undefined) {
    const playing = db
      .select({ id: participants.id })
      .from(participants)
      .where(and(eq(participants.eventId, event.id), eq(participants.discordId, user.discord_id)))
      .get()
    return playing ? ['events.view'] : []
  }
  const scoped = PERMISSIONS.filter((permission) => !GLOBAL_PERMISSIONS.includes(permission))
  if (user.is_root) {
    return scoped
  }
  const held = heldPermissions(db, user.id).filter(
    (entry) =>
      entry.scope === 'all' ||
      (entry.scope === 'own' && event.owner_id === user.id) ||
      (entry.scope === 'event' && entry.event_id === event.id),
  )
  return scoped.filter((permission) => held.some((entry) => entry.permission === permission))
}

export function listEventReferees(db: Db, eventId: number): Array<{ id: number; name: string }> {
  return db
    .select({ id: users.id, name: users.name })
    .from(grants)
    .innerJoin(users, eq(users.id, grants.userId))
    .innerJoin(policies, eq(policies.id, grants.policyId))
    .where(
      and(
        eq(grants.scope, 'event'),
        eq(grants.eventId, eventId),
        eq(policies.systemKey, 'referee'),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(asc(users.id))
    .all()
}

export function listGrantsOf(db: Db, userId: number): Grant[] {
  return listGrants(db).filter((grant) => grant.user_id === userId)
}

// People who referee other events the actor manages referees on, and not this one yet. One query
// whatever the size of the site; names starting with the search come first.
export function searchRefereeSuggestions(
  db: Db,
  actor: User,
  eventId: number,
  query: { search: string; offset: number; limit: number },
): { suggestions: RefereeSuggestion[]; total: number } {
  const escaped = query.search.replace(/[\\%_]/g, (character) => `\\${character}`)
  const from = sql`FROM grants g
    JOIN policies p ON p.id = g.policy_id AND p.system_key = 'referee'
    JOIN users u ON u.id = g.user_id AND u.deleted_at IS NULL AND u.is_root = 0
    JOIN events e ON e.id = g.event_id AND e.deleted_at IS NULL
    WHERE g.scope = 'event' AND e.id <> ${eventId} AND u.name LIKE ${`%${escaped}%`} ESCAPE '\\'
      AND u.id NOT IN (
        SELECT here.user_id FROM grants here JOIN policies hp ON hp.id = here.policy_id
        WHERE here.scope = 'event' AND here.event_id = ${eventId} AND hp.system_key = 'referee')
      AND (${actor.is_root ? 1 : 0} = 1 OR EXISTS (
        SELECT 1 FROM grants mine JOIN policy_permissions mp ON mp.policy_id = mine.policy_id
        WHERE mine.user_id = ${actor.id} AND mp.permission = 'referees.manage'
          AND (mine.scope = 'all' OR (mine.scope = 'own' AND e.owner_id = ${actor.id})
            OR (mine.scope = 'event' AND mine.event_id = e.id))))`
  const total = db.get<{ total: number }>(sql`SELECT COUNT(DISTINCT u.id) AS total ${from}`)?.total ?? 0
  // SQLite takes e.name from the row with the highest grant id: the most recent event.
  const suggestions = db.all<RefereeSuggestion & { latest: number }>(
    sql`SELECT u.id, u.name, e.name AS latest_event, MAX(g.id) AS latest, COUNT(DISTINCT e.id) AS event_count ${from}
      GROUP BY u.id ORDER BY u.name LIKE ${`${escaped}%`} ESCAPE '\\' DESC, u.name COLLATE NOCASE, u.id
      LIMIT ${query.limit} OFFSET ${query.offset}`,
  )
  return {
    suggestions: suggestions.map(({ id, name, latest_event, event_count }) => ({
      id,
      name,
      latest_event,
      event_count,
    })),
    total,
  }
}
