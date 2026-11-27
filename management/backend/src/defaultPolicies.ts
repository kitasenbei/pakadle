import { PERMISSIONS, type Permission, type SystemPolicy } from './types'

export interface DefaultPolicy {
  name: string
  system_key: SystemPolicy | null
  permissions: readonly Permission[]
}

const HOSTING: Permission[] = [
  'events.create',
  'events.view',
  'events.edit',
  'events.delete',
  'participants.manage',
  'stages.manage',
  'matches.score',
  'referees.manage',
]

export const DEFAULT_POLICIES: DefaultPolicy[] = [
  { name: 'Owner', system_key: 'owner', permissions: PERMISSIONS },
  { name: 'Referee', system_key: 'referee', permissions: ['events.view', 'matches.score'] },
  { name: 'Administrator', system_key: null, permissions: [...HOSTING, 'people.manage'] },
  { name: 'Organizer', system_key: null, permissions: HOSTING },
  { name: 'Viewer', system_key: null, permissions: ['events.view'] },
  // Runs the community: onboards people (accounts and their access) and can step into any event.
  // Only the owner can hand it out, since its account permissions cannot be delegated.
  {
    name: 'Pakadle Moderation',
    system_key: null,
    permissions: [...HOSTING, 'people.manage', 'tokens.issue'],
  },
]
