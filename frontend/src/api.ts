import type {
  EventDetails,
  EventInput,
  EventSummary,
  GenerateRequest,
  Grant,
  GrantInput,
  GrantScope,
  Match,
  MatchCreate,
  MatchPatch,
  Meta,
  Participant,
  Person,
  Policy,
  Stage,
  User,
} from './types'

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

let onUnauthorized: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

// The session travels as an HttpOnly cookie the browser sends by itself; no token lives in the page.
async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`/api${path}`, { ...init, credentials: 'same-origin' })
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) {
      onUnauthorized?.()
    }
    const body = (await response.json().catch(() => null)) as { detail?: string } | null
    throw new ApiError(response.status, body?.detail ?? response.statusText)
  }
  return response
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json')
  }
  const response = await send(path, { ...init, headers })
  return (await response.json()) as T
}

function json(method: string, body: unknown): RequestInit {
  return { method, body: JSON.stringify(body) }
}

const remove: RequestInit = { method: 'DELETE' }

export interface RefereeSuggestion {
  id: number
  name: string
  // The most recent of your events they referee, and how many in all.
  latest_event: string
  event_count: number
}

export interface TrashedEvent {
  id: number
  name: string
  owner_name: string
  deleted_at: string
  deleted_by_name: string | null
}

export interface TrashedUser {
  id: number
  name: string
  deleted_at: string
  deleted_by_name: string | null
}

// A one-time link for choosing a password, for a new account or a reset.
export interface IssuedSetup {
  user: { id: number; name: string }
  setup: { code: string; expires_at: string }
}

export function setupUrl(code: string): string {
  return `${window.location.origin}/#/setup/${code}`
}

export function inviteUrl(code: string): string {
  return `${window.location.origin}/#/join/${code}`
}

export interface Invite {
  id: number
  created_by_name: string | null
  policy_name: string | null
  scope: GrantScope | null
  event_name: string | null
  expires_at: string
}

export interface Availability {
  slots: number[]
  time_zone: string | null
  updated_at: string | null
}

export interface MatchAvailability {
  players: Array<{ id: number; name: string; status: 'set' | 'not_set' | 'not_discord' }>
  common: number[]
}

export function availabilityUrl(code: string): string {
  return `${window.location.origin}/#/availability/${code}`
}

export interface Ban {
  id: number
  name: string
  owner_name: string
  banned_by_name: string | null
  created_at: string
}

export interface Registration {
  code: string | null
  open: boolean
  limit: number | null
  participants: number
}

export function registrationUrl(code: string): string {
  return `${window.location.origin}/#/register/${code}`
}

export interface CreatedInvite {
  invite: { id: number; code: string; expires_at: string }
}

export const api = {
  me: () =>
    request<User & { permissions: string[]; is_owner: boolean; has_password: boolean; is_player: boolean }>('/auth/me'),
  getMeta: () => request<Meta>('/meta'),
  login: (handle: string, password: string, remember: boolean) =>
    request<unknown>('/auth/login', json('POST', { handle, password, remember })),
  recover: (key: string, remember: boolean) => request<unknown>('/auth/recover', json('POST', { key, remember })),
  logout: () => request<unknown>('/auth/logout', { method: 'POST' }),
  getSetup: (code: string) => request<{ handle: string }>(`/auth/setup/${encodeURIComponent(code)}`),
  completeSetup: (code: string, password: string) => request<unknown>('/auth/setup', json('POST', { code, password })),
  changePassword: (password: string, current?: string) =>
    request<unknown>('/auth/password', json('PUT', { password, current })),

  getUsers: () => request<{ users: Person[] }>('/users'),
  createUser: (data: { name: string; grant?: GrantInput }) => request<IssuedSetup>('/users', json('POST', data)),
  addGrant: (userId: number, data: GrantInput) => request<Grant>(`/users/${userId}/grants`, json('POST', data)),
  removeGrant: (userId: number, grantId: number) => request<unknown>(`/users/${userId}/grants/${grantId}`, remove),
  getPolicies: () => request<{ policies: Policy[] }>('/policies'),
  createPolicy: (data: { name: string; permissions: string[] }) => request<Policy>('/policies', json('POST', data)),
  updatePolicy: (id: number, data: { name: string; permissions: string[] }) =>
    request<Policy>(`/policies/${id}`, json('PUT', data)),
  deletePolicy: (id: number) => request<unknown>(`/policies/${id}`, remove),
  resetPassword: (id: number) => request<IssuedSetup>(`/users/${id}/setup`, { method: 'POST' }),
  deleteUser: (id: number) => request<unknown>(`/users/${id}`, remove),
  renameUser: (id: number, name: string) => request<unknown>(`/users/${id}`, json('PUT', { name })),
  // Leave the grant out to invite an organizer of their own events (all an ambassador may send).
  createInvite: (grant?: GrantInput | null) => request<CreatedInvite>('/users/invites', json('POST', { grant })),
  getInvites: () => request<{ invites: Invite[] }>('/users/invites'),
  revokeInvite: (id: number) => request<unknown>(`/users/invites/${id}`, remove),
  getRegistrationPage: (code: string) =>
    request<{
      event_name: string
      open: boolean
      full: boolean
      discord: boolean
      has_background: boolean
      image_focus: [number, number]
      avatars: boolean
    }>(`/register/${encodeURIComponent(code)}`),
  getRegistration: (eventId: number) => request<Registration>(`/events/${eventId}/registration`),
  updateRegistration: (eventId: number, changes: { open?: boolean; limit?: number | null; new_link?: boolean }) =>
    request<Registration>(`/events/${eventId}/registration`, json('PUT', changes)),
  getAvailabilityPage: (code: string) =>
    request<{
      event_name: string
      participant_name: string
      avatar_url: string | null
      signed_in: boolean
      availability: Availability | null
    }>(`/availability/${encodeURIComponent(code)}`),
  saveAvailability: (code: string, slots: number[], timeZone: string) =>
    request<Availability>(`/availability/${encodeURIComponent(code)}`, json('PUT', { slots, time_zone: timeZone })),
  getMatchAvailability: (id: number) => request<MatchAvailability>(`/matches/${id}/availability`),
  getParticipantAvailability: (id: number) => request<Availability>(`/participants/${id}/availability`),
  availabilityLink: (id: number, renew = false) =>
    request<{ code: string }>(`/participants/${id}/availability-link`, json('POST', { renew })),
  banParticipant: (id: number) => request<unknown>(`/participants/${id}/ban`, { method: 'POST' }),
  getBans: (search: string, page: number) =>
    request<{ bans: Ban[]; total: number }>(`/bans?search=${encodeURIComponent(search)}&page=${page}`),
  liftBan: (id: number) => request<unknown>(`/bans/${id}`, remove),
  checkInvite: (code: string) =>
    request<{ invited_by: string | null; expires_at: string }>(`/auth/invites/${encodeURIComponent(code)}`),
  join: (code: string, handle: string, password: string, remember: boolean) =>
    request<unknown>('/auth/join', json('POST', { code, handle, password, remember })),

  // The trash: the main account's alone.
  getTrashedEvents: () => request<{ events: TrashedEvent[] }>('/events/trash'),
  getTrashedUsers: () => request<{ users: TrashedUser[] }>('/users/trash'),
  restoreEvent: (id: number) => request<unknown>(`/events/${id}/restore`, { method: 'POST' }),
  purgeEvent: (id: number) => request<unknown>(`/events/${id}/forever`, remove),
  restoreUser: (id: number) => request<unknown>(`/users/${id}/restore`, { method: 'POST' }),
  purgeUser: (id: number) => request<unknown>(`/users/${id}/forever`, remove),

  getEvents: () => request<{ events: EventSummary[] }>('/events'),
  getEvent: (id: number) => request<EventDetails>(`/events/${id}`),
  createEvent: (data: EventInput) => request<EventDetails>('/events', json('POST', data)),
  updateEvent: (id: number, data: EventInput) => request<EventDetails>(`/events/${id}`, json('PUT', data)),
  updateEventFocus: (id: number, x: number, y: number) =>
    request<EventDetails>(`/events/${id}`, json('PUT', { image_focus_x: x, image_focus_y: y })),
  deleteEvent: (id: number) => request<unknown>(`/events/${id}`, remove),
  getEventBackground: (id: number) => send(`/events/${id}/background`).then((response) => response.blob()),
  uploadEventBackground: (id: number, file: Blob) =>
    request<EventDetails>(`/events/${id}/background`, { method: 'PUT', body: file }),
  deleteEventBackground: (id: number) => request<EventDetails>(`/events/${id}/background`, remove),
  uploadEventThumbnail: (id: number, file: Blob) =>
    request<unknown>(`/events/${id}/thumbnail`, { method: 'PUT', body: file }),

  getReferees: (eventId: number) =>
    request<{ referees: Array<{ id: number; name: string }> }>(`/events/${eventId}/referees`),
  getRefereeSuggestions: (eventId: number, query: { search: string; page: number; limit: number }) =>
    request<{ suggestions: RefereeSuggestion[]; total: number }>(
      `/events/${eventId}/referees/suggestions?${new URLSearchParams({
        search: query.search,
        page: String(query.page),
        limit: String(query.limit),
      })}`,
    ),
  // Adds an existing account by its handle; organizers cannot create accounts.
  addReferee: (eventId: number, name: string) =>
    request<{ user: { id: number; name: string } }>(`/events/${eventId}/referees`, json('POST', { name })),
  removeReferee: (eventId: number, userId: number) => request<unknown>(`/events/${eventId}/referees/${userId}`, remove),

  getParticipants: (eventId: number) => request<{ participants: Participant[] }>(`/events/${eventId}/participants`),
  createParticipant: (eventId: number, data: { name: string }) =>
    request<Participant>(`/events/${eventId}/participants`, json('POST', data)),
  updateParticipant: (id: number, data: { name?: string; is_registered?: boolean }) =>
    request<Participant>(`/participants/${id}`, json('PUT', data)),
  deleteParticipant: (id: number) => request<unknown>(`/participants/${id}`, remove),

  getStages: (eventId: number) => request<{ stages: Stage[] }>(`/events/${eventId}/stages`),
  createStage: (eventId: number, name: string) => request<Stage>(`/events/${eventId}/stages`, json('POST', { name })),
  generateStages: (eventId: number, data: GenerateRequest) =>
    request<{ message: string }>(`/events/${eventId}/stages/generate`, json('POST', data)),
  deleteAllStages: (eventId: number) => request<{ message: string }>(`/events/${eventId}/stages`, remove),

  getStageMatches: (stageId: number) => request<{ matches: Match[] }>(`/stages/${stageId}/matches`),
  createMatch: (stageId: number, data: MatchCreate) => request<Match>(`/stages/${stageId}/matches`, json('POST', data)),
  updateMatch: (id: number, data: MatchPatch) => request<{ match: Match }>(`/matches/${id}`, json('PUT', data)),
}
