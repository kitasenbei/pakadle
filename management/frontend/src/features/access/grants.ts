import type { GrantInput, Policy } from '@pakadle/shared'

export function grantReady(grant: GrantInput): boolean {
  return grant.policy_id > 0 && (grant.scope !== 'event' || grant.event_id !== null)
}

export function defaultGrant(policies: Policy[]): GrantInput {
  const organizer =
    policies.find((policy) => policy.name === 'Organizer') ?? policies.find((policy) => !policy.is_builtin)
  return { policy_id: organizer?.id ?? 0, scope: 'own', event_id: null }
}
