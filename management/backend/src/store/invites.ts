import { createHash, randomBytes } from 'node:crypto'
import { type SQL, and, desc, eq, gt, isNull } from 'drizzle-orm'
import type { Db } from '../db'
import { events, invites, now, policies, users } from '../schema'
import type { GrantScope, Invite } from '../types'

const INVITE_DAYS = 7

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export interface InviteAccess {
  policy_id: number
  scope: GrantScope
  event_id: number | null
}

function pending(db: Db, where: SQL | undefined) {
  return db
    .select({
      id: invites.id,
      created_by: invites.createdBy,
      created_by_name: users.name,
      policy_id: invites.policyId,
      policy_name: policies.name,
      scope: invites.scope,
      event_id: invites.eventId,
      event_name: events.name,
      expires_at: invites.expiresAt,
    })
    .from(invites)
    .leftJoin(users, eq(users.id, invites.createdBy))
    .leftJoin(policies, eq(policies.id, invites.policyId))
    .leftJoin(events, eq(events.id, invites.eventId))
    .where(and(isNull(invites.usedAt), gt(invites.expiresAt, now), where))
}

export function createInvite(
  db: Db,
  createdBy: number,
  access: InviteAccess | null,
): { id: number; code: string; expiresAt: string } {
  const code = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString()
  const { id } = db
    .insert(invites)
    .values({
      codeHash: sha256(code),
      createdBy,
      policyId: access?.policy_id ?? null,
      scope: access?.scope ?? null,
      eventId: access?.event_id ?? null,
      expiresAt,
    })
    .returning({ id: invites.id })
    .get()
  return { id, code, expiresAt }
}

// Unused, unexpired invites; createdBy narrows them to one person's.
export function listPendingInvites(db: Db, createdBy: number | null): Invite[] {
  return pending(db, createdBy === null ? undefined : eq(invites.createdBy, createdBy))
    .orderBy(desc(invites.id))
    .all()
}

export function getPendingInvite(db: Db, id: number): Invite | null {
  return pending(db, eq(invites.id, id)).get() ?? null
}

export function findPendingInviteByCode(db: Db, code: string): Invite | null {
  return pending(db, eq(invites.codeHash, sha256(code))).get() ?? null
}

export function markInviteUsed(db: Db, id: number, userId: number): void {
  db.update(invites).set({ usedBy: userId, usedAt: now }).where(eq(invites.id, id)).run()
}

export function deleteInvite(db: Db, id: number): void {
  db.delete(invites).where(eq(invites.id, id)).run()
}
