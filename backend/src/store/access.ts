import { type Db, type Row, transaction } from '../db'
import {
  type Event,
  GLOBAL_PERMISSIONS,
  type Grant,
  NON_DELEGABLE_PERMISSIONS,
  type GrantScope,
  PERMISSIONS,
  type Permission,
  type Policy,
  type SystemPolicy,
  type User,
} from '../types'

function toPolicy(row: Row, permissions: Permission[]): Policy {
  const systemKey = (row.system_key as SystemPolicy | null) ?? null
  return {
    id: Number(row.id),
    name: String(row.name),
    system_key: systemKey,
    is_builtin: systemKey !== null,
    is_locked: systemKey === 'owner',
    permissions,
  }
}

function permissionsByPolicy(db: Db): Map<number, Permission[]> {
  const result = new Map<number, Permission[]>()
  for (const row of db.prepare('SELECT policy_id, permission FROM policy_permissions').all()) {
    const id = Number(row.policy_id)
    result.set(id, [...(result.get(id) ?? []), row.permission as Permission])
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
    .prepare('SELECT * FROM policies ORDER BY system_key IS NULL, id')
    .all()
    .map((row) => toPolicy(row, permissions.get(Number(row.id)) ?? []))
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
  db.prepare('DELETE FROM policy_permissions WHERE policy_id = ?').run(id)
  const insert = db.prepare('INSERT INTO policy_permissions (policy_id, permission) VALUES (?, ?)')
  for (const permission of new Set(permissions)) {
    insert.run(id, permission)
  }
}

export function insertPolicy(db: Db, policy: { name: string; permissions: Permission[] }): Policy {
  return transaction(db, () => {
    const result = db.prepare('INSERT INTO policies (name) VALUES (?)').run(policy.name)
    const id = Number(result.lastInsertRowid)
    setPolicyPermissions(db, id, policy.permissions)
    return getPolicy(db, id) as Policy
  })
}

export function updatePolicy(db: Db, id: number, fields: { name?: string; permissions?: Permission[] }): void {
  transaction(db, () => {
    if (fields.name !== undefined) {
      db.prepare('UPDATE policies SET name = ? WHERE id = ?').run(fields.name, id)
    }
    if (fields.permissions !== undefined) {
      setPolicyPermissions(db, id, fields.permissions)
    }
  })
}

export function deletePolicy(db: Db, id: number): void {
  db.prepare('DELETE FROM policies WHERE id = ?').run(id)
}

export function countGrantsOfPolicy(db: Db, policyId: number): number {
  return Number(db.prepare('SELECT COUNT(*) AS total FROM grants WHERE policy_id = ?').get(policyId)?.total ?? 0)
}

function toGrant(row: Row): Grant {
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    policy_id: Number(row.policy_id),
    policy_name: String(row.policy_name),
    scope: row.scope as GrantScope,
    event_id: row.event_id === null ? null : Number(row.event_id),
    event_name: typeof row.event_name === 'string' ? row.event_name : null,
  }
}

const GRANT_SELECT = `SELECT g.*, p.name AS policy_name, e.name AS event_name
  FROM grants g
  JOIN policies p ON p.id = g.policy_id
  LEFT JOIN events e ON e.id = g.event_id`

// Leaves out access to events in the trash; it comes back with the event.
export function listGrants(db: Db): Grant[] {
  return db.prepare(`${GRANT_SELECT} WHERE g.event_id IS NULL OR e.deleted_at IS NULL ORDER BY g.id`).all().map(toGrant)
}

export function getGrant(db: Db, id: number): Grant | null {
  const row = db.prepare(`${GRANT_SELECT} WHERE g.id = ?`).get(id)
  return row ? toGrant(row) : null
}

export function findGrant(
  db: Db,
  grant: { user_id: number; policy_id: number; scope: GrantScope; event_id: number | null },
): Grant | null {
  const row = db
    .prepare(`${GRANT_SELECT} WHERE g.user_id = ? AND g.policy_id = ? AND g.scope = ? AND g.event_id IS ?`)
    .get(grant.user_id, grant.policy_id, grant.scope, grant.event_id)
  return row ? toGrant(row) : null
}

export function insertGrant(
  db: Db,
  grant: { user_id: number; policy_id: number; scope: GrantScope; event_id: number | null; granted_by: number | null },
): Grant {
  const result = db
    .prepare('INSERT INTO grants (user_id, policy_id, scope, event_id, granted_by) VALUES (?, ?, ?, ?, ?)')
    .run(grant.user_id, grant.policy_id, grant.scope, grant.event_id, grant.granted_by)
  return getGrant(db, Number(result.lastInsertRowid)) as Grant
}

export function deleteGrant(db: Db, id: number): void {
  db.prepare('DELETE FROM grants WHERE id = ?').run(id)
}

interface HeldPermission {
  permission: Permission
  scope: GrantScope
  event_id: number | null
}

function heldPermissions(db: Db, userId: number): HeldPermission[] {
  return db
    .prepare(
      `SELECT pp.permission, g.scope, g.event_id FROM grants g
      JOIN policy_permissions pp ON pp.policy_id = g.policy_id
      WHERE g.user_id = ?`,
    )
    .all(userId)
    .map((row) => ({
      permission: row.permission as Permission,
      scope: row.scope as GrantScope,
      event_id: row.event_id === null ? null : Number(row.event_id),
    }))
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
      .prepare('SELECT 1 FROM participants WHERE event_id = ? AND discord_id = ?')
      .get(event.id, user.discord_id)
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
    .prepare(
      `SELECT u.id, u.name FROM grants g
      JOIN users u ON u.id = g.user_id
      JOIN policies p ON p.id = g.policy_id
      WHERE g.scope = 'event' AND g.event_id = ? AND p.system_key = 'referee' AND u.deleted_at IS NULL
      ORDER BY u.id`,
    )
    .all(eventId)
    .map((row) => ({ id: Number(row.id), name: String(row.name) }))
}

export function listGrantsOf(db: Db, userId: number): Grant[] {
  return listGrants(db).filter((grant) => grant.user_id === userId)
}

export interface RefereeSuggestion {
  id: number
  name: string
  // The most recent of the actor's events they referee, and how many there are in all.
  latest_event: string
  event_count: number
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
  const from = `FROM grants g
    JOIN policies p ON p.id = g.policy_id AND p.system_key = 'referee'
    JOIN users u ON u.id = g.user_id AND u.deleted_at IS NULL AND u.is_root = 0
    JOIN events e ON e.id = g.event_id AND e.deleted_at IS NULL
    WHERE g.scope = 'event' AND e.id <> :event AND u.name LIKE :contains ESCAPE '\\'
      AND u.id NOT IN (
        SELECT here.user_id FROM grants here JOIN policies hp ON hp.id = here.policy_id
        WHERE here.scope = 'event' AND here.event_id = :event AND hp.system_key = 'referee')
      AND (:root = 1 OR EXISTS (
        SELECT 1 FROM grants mine JOIN policy_permissions mp ON mp.policy_id = mine.policy_id
        WHERE mine.user_id = :actor AND mp.permission = 'referees.manage'
          AND (mine.scope = 'all' OR (mine.scope = 'own' AND e.owner_id = :actor)
            OR (mine.scope = 'event' AND mine.event_id = e.id))))`
  const params = { event: eventId, contains: `%${escaped}%`, root: actor.is_root ? 1 : 0, actor: actor.id }
  const total = Number(db.prepare(`SELECT COUNT(DISTINCT u.id) AS total ${from}`).get(params)?.total ?? 0)
  // SQLite takes e.name from the row with the highest grant id: the most recent event.
  const suggestions = db
    .prepare(
      `SELECT u.id, u.name, e.name AS latest_event, MAX(g.id) AS latest, COUNT(DISTINCT e.id) AS event_count ${from}
      GROUP BY u.id ORDER BY u.name LIKE :prefix ESCAPE '\\' DESC, u.name COLLATE NOCASE, u.id
      LIMIT :limit OFFSET :offset`,
    )
    .all({ ...params, prefix: `${escaped}%`, limit: query.limit, offset: query.offset })
    .map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      latest_event: String(row.latest_event),
      event_count: Number(row.event_count),
    }))
  return { suggestions, total }
}
