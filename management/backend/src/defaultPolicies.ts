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
]
