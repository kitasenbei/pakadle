import type {
  Availability,
  AvailabilityPage,
  Ban,
  CreatedInvite,
  EventCreateInput,
  EventDetails,
  EventListItem,
  EventUpdateInput,
  GenerateInput,
  Grant,
  GrantInput,
  Invite,
  IssuedSetup,
  LateJoinerStatus,
  Match,
  MatchAvailability,
  MatchCreateInput,
  MatchPatchInput,
  Me,
  Meta,
  Participant,
  ParticipantUpdateInput,
  Person,
  Policy,
  PolicyInput,
  Referee,
  RefereeSuggestion,
  Registration,
  RegistrationPage,
  RegistrationUpdateInput,
  StageSummary,
  SwapInput,
  SwapResult,
  TrashedEvent,
  TrashedUser,
} from '@pakadle/shared'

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

const get = <T>(path: string) => request<T>(path)
const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })
const put = <T>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body) })
const remove = <T = unknown>(path: string) => request<T>(path, { method: 'DELETE' })
const code = (value: string) => encodeURIComponent(value)

interface Done {
  message?: string
  ok?: boolean
}

export const api = {
  me: () => get<Me>('/auth/me'),
  getMeta: () => get<Meta>('/meta'),
  login: (handle: string, password: string, remember: boolean) =>
    post<Done>('/auth/login', { handle, password, remember }),
  recover: (key: string, remember: boolean) => post<Done>('/auth/recover', { key, remember }),
  logout: () => post<Done>('/auth/logout'),
  getSetup: (setup: string) => get<{ handle: string }>(`/auth/setup/${code(setup)}`),
  completeSetup: (setup: string, password: string) => post<Done>('/auth/setup', { code: setup, password }),
  changePassword: (password: string, current?: string) => put<Done>('/auth/password', { password, current }),
  checkInvite: (invite: string) =>
    get<{ invited_by: string | null; expires_at: string }>(`/auth/invites/${code(invite)}`),
  join: (invite: string, handle: string, password: string, remember: boolean) =>
    post<{ user: { id: number; name: string } }>('/auth/join', { code: invite, handle, password, remember }),

  getUsers: () => get<{ users: Person[]; total: number }>('/users'),
  createUser: (data: { name: string; grant?: GrantInput }) => post<IssuedSetup>('/users', data),
  addGrant: (userId: number, data: GrantInput) => post<Grant>(`/users/${userId}/grants`, data),
  removeGrant: (userId: number, grantId: number) => remove(`/users/${userId}/grants/${grantId}`),
  resetPassword: (id: number) => post<IssuedSetup>(`/users/${id}/setup`),
  deleteUser: (id: number) => remove(`/users/${id}`),
  renameUser: (id: number, name: string) => put<{ user: { id: number; name: string } }>(`/users/${id}`, { name }),
  // Leave the grant out to invite an organizer of their own events (all an ambassador may send).
  createInvite: (grant?: GrantInput | null) => post<CreatedInvite>('/users/invites', { grant }),
  getInvites: () => get<{ invites: Invite[] }>('/users/invites'),
  revokeInvite: (id: number) => remove(`/users/invites/${id}`),

  getPolicies: () => get<{ policies: Policy[] }>('/policies'),
  createPolicy: (data: PolicyInput) => post<Policy>('/policies', data),
  updatePolicy: (id: number, data: PolicyInput) => put<Policy>(`/policies/${id}`, data),
  deletePolicy: (id: number) => remove(`/policies/${id}`),

  getBans: (search: string, page: number) =>
    get<{ bans: Ban[]; total: number }>(`/bans?${new URLSearchParams({ search, page: String(page) })}`),
  liftBan: (id: number) => remove(`/bans/${id}`),

  // The trash: the main account's alone.
  getTrashedEvents: () => get<{ events: TrashedEvent[] }>('/events/trash'),
  getTrashedUsers: () => get<{ users: TrashedUser[] }>('/users/trash'),
  restoreEvent: (id: number) => post<EventDetails>(`/events/${id}/restore`),
  purgeEvent: (id: number) => remove(`/events/${id}/forever`),
  restoreUser: (id: number) => post<Done>(`/users/${id}/restore`),
  purgeUser: (id: number) => remove(`/users/${id}/forever`),

  getEvents: () => get<{ events: EventListItem[]; total: number }>('/events'),
  getEvent: (id: number) => get<EventDetails>(`/events/${id}`),
  createEvent: (data: EventCreateInput) => post<EventDetails>('/events', data),
  updateEvent: (id: number, data: EventUpdateInput) => put<EventDetails>(`/events/${id}`, data),
  deleteEvent: (id: number) => remove(`/events/${id}`),
  uploadEventBackground: (id: number, file: Blob) =>
    request<EventDetails>(`/events/${id}/background`, { method: 'PUT', body: file }),
  deleteEventBackground: (id: number) => remove<EventDetails>(`/events/${id}/background`),
  uploadEventThumbnail: (id: number, file: Blob) =>
    request<Done>(`/events/${id}/thumbnail`, { method: 'PUT', body: file }),

  getRegistration: (eventId: number) => get<Registration>(`/events/${eventId}/registration`),
  updateRegistration: (eventId: number, changes: RegistrationUpdateInput) =>
    put<Registration>(`/events/${eventId}/registration`, changes),
  getRegistrationPage: (registration: string) => get<RegistrationPage>(`/register/${code(registration)}`),

  getReferees: (eventId: number) => get<{ referees: Referee[] }>(`/events/${eventId}/referees`),
  getRefereeSuggestions: (eventId: number, query: { search: string; page: number; limit: number }) =>
    get<{ suggestions: RefereeSuggestion[]; total: number }>(
      `/events/${eventId}/referees/suggestions?${new URLSearchParams({
        search: query.search,
        page: String(query.page),
        limit: String(query.limit),
      })}`,
    ),
  // Adds an existing account by its handle; organizers cannot create accounts.
  addReferee: (eventId: number, name: string) => post<{ user: Referee }>(`/events/${eventId}/referees`, { name }),
  removeReferee: (eventId: number, userId: number) => remove(`/events/${eventId}/referees/${userId}`),

  getParticipants: (eventId: number) =>
    get<{ participants: Participant[]; total: number }>(`/events/${eventId}/participants`),
  createParticipant: (eventId: number, data: { name: string }) =>
    post<Participant>(`/events/${eventId}/participants`, data),
  updateParticipant: (id: number, data: ParticipantUpdateInput) => put<Participant>(`/participants/${id}`, data),
  deleteParticipant: (id: number) => remove(`/participants/${id}`),
  banParticipant: (id: number) => post<Done>(`/participants/${id}/ban`),
  getParticipantAvailability: (id: number) => get<Availability>(`/participants/${id}/availability`),
  availabilityLink: (id: number, renew = false) =>
    post<{ code: string }>(`/participants/${id}/availability-link`, { renew }),
  getAvailabilityPage: (availability: string) => get<AvailabilityPage>(`/availability/${code(availability)}`),
  saveAvailability: (availability: string, slots: number[], timeZone: string) =>
    put<Availability>(`/availability/${code(availability)}`, { slots, time_zone: timeZone }),

  getStages: (eventId: number) => get<{ stages: StageSummary[] }>(`/events/${eventId}/stages`),
  createStage: (eventId: number, name: string) => post<StageSummary>(`/events/${eventId}/stages`, { name }),
  generateStages: (eventId: number, data: GenerateInput) => post<Done>(`/events/${eventId}/stages/generate`, data),
  deleteAllStages: (eventId: number) => remove<Done>(`/events/${eventId}/stages`),
  getEventBans: (eventId: number) =>
    get<{ bans: Array<{ id: number; name: string; created_at: string }> }>(`/events/${eventId}/bans`),
  getLateJoiners: (eventId: number) => get<LateJoinerStatus>(`/events/${eventId}/stages/late`),
  placeLateJoiners: (eventId: number) => post<Done>(`/events/${eventId}/stages/late`),

  getStageMatches: (stageId: number) => get<{ matches: Match[] }>(`/stages/${stageId}/matches`),
  createMatch: (stageId: number, data: MatchCreateInput) => post<Match>(`/stages/${stageId}/matches`, data),
  updateMatch: (id: number, data: MatchPatchInput) => put<{ match: Match }>(`/matches/${id}`, data),
  swapSides: (data: SwapInput) => post<SwapResult>('/matches/swap', data),
  getMatchAvailability: (id: number) => get<MatchAvailability>(`/matches/${id}/availability`),
}
