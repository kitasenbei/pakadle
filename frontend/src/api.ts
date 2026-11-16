import type {
  EventDetails,
  EventInput,
  EventSummary,
  GenerateRequest,
  Grant,
  GrantInput,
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

let accessToken: string | null = null
let onUnauthorized: (() => void) | null = null

export function setAccessToken(token: string | null): void {
  accessToken = token
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function send(path: string, init: RequestInit = {}, token: string | null = accessToken): Promise<Response> {
  const headers = new Headers(init.headers)
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  const response = await fetch(`/api${path}`, { ...init, headers })
  if (!response.ok) {
    if (response.status === 401 && token !== null && token === accessToken) {
      onUnauthorized?.()
    }
    const body = (await response.json().catch(() => null)) as { detail?: string } | null
    throw new ApiError(response.status, body?.detail ?? response.statusText)
  }
  return response
}

async function request<T>(path: string, init: RequestInit = {}, token: string | null = accessToken): Promise<T> {
  const headers = new Headers(init.headers)
  if (typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json')
  }
  const response = await send(path, { ...init, headers }, token)
  return (await response.json()) as T
}

function json(method: string, body: unknown): RequestInit {
  return { method, body: JSON.stringify(body) }
}

const remove: RequestInit = { method: 'DELETE' }

export interface IssuedToken {
  user: { id: number; name: string }
  token: string
}

export const api = {
  me: (token: string) => request<User & { permissions: string[]; is_owner: boolean }>('/auth/me', {}, token),
  getMeta: (token: string) => request<Meta>('/meta', {}, token),

  getUsers: () => request<{ users: Person[] }>('/users'),
  createUser: (data: { name: string; grant?: GrantInput }) => request<IssuedToken>('/users', json('POST', data)),
  addGrant: (userId: number, data: GrantInput) => request<Grant>(`/users/${userId}/grants`, json('POST', data)),
  removeGrant: (userId: number, grantId: number) => request<unknown>(`/users/${userId}/grants/${grantId}`, remove),
  getPolicies: () => request<{ policies: Policy[] }>('/policies'),
  createPolicy: (data: { name: string; permissions: string[] }) => request<Policy>('/policies', json('POST', data)),
  updatePolicy: (id: number, data: { name: string; permissions: string[] }) =>
    request<Policy>(`/policies/${id}`, json('PUT', data)),
  deletePolicy: (id: number) => request<unknown>(`/policies/${id}`, remove),
  reissueToken: (id: number) => request<IssuedToken>(`/users/${id}/token`, { method: 'POST' }),
  deleteUser: (id: number) => request<unknown>(`/users/${id}`, remove),

  getEvents: () => request<{ events: EventSummary[] }>('/events'),
  getEvent: (id: number) => request<EventDetails>(`/events/${id}`),
  createEvent: (data: EventInput) => request<EventDetails>('/events', json('POST', data)),
  updateEvent: (id: number, data: EventInput) => request<EventDetails>(`/events/${id}`, json('PUT', data)),
  deleteEvent: (id: number) => request<unknown>(`/events/${id}`, remove),
  getEventBackground: (id: number) => send(`/events/${id}/background`).then((response) => response.blob()),
  uploadEventBackground: (id: number, file: Blob) =>
    request<EventDetails>(`/events/${id}/background`, { method: 'PUT', body: file }),
  deleteEventBackground: (id: number) => request<EventDetails>(`/events/${id}/background`, remove),

  getReferees: (eventId: number) =>
    request<{ referees: Array<{ id: number; name: string }> }>(`/events/${eventId}/referees`),
  addReferee: (eventId: number, name: string) =>
    request<{ user: { id: number; name: string }; token: string }>(
      `/events/${eventId}/referees`,
      json('POST', { name }),
    ),
  reissueRefereeToken: (eventId: number, userId: number) =>
    request<{ user: { id: number; name: string }; token: string }>(`/events/${eventId}/referees/${userId}/token`, {
      method: 'POST',
    }),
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
