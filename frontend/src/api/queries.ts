import {
  MutationCache,
  type QueryKey,
  QueryClient,
  queryOptions,
  useMutation,
  type UseMutationOptions,
} from '@tanstack/react-query'
import { settings } from '../settings'
import { ApiError, api } from './client'

export const keys = {
  me: ['me'] as const,
  meta: ['meta'] as const,
  events: ['events'] as const,
  event: (id: number) => ['events', id] as const,
  stages: (eventId: number) => ['events', eventId, 'stages'] as const,
  lateJoiners: (eventId: number) => ['events', eventId, 'stages', 'late'] as const,
  eventBans: (eventId: number) => ['events', eventId, 'bans'] as const,
  participants: (eventId: number) => ['events', eventId, 'participants'] as const,
  registration: (eventId: number) => ['events', eventId, 'registration'] as const,
  referees: (eventId: number) => ['events', eventId, 'referees'] as const,
  refereeSuggestions: (eventId: number, query: { search: string; page: number; limit: number }) =>
    ['events', eventId, 'referees', 'suggestions', query] as const,
  matches: (stageId: number) => ['stages', stageId, 'matches'] as const,
  matchAvailability: (matchId: number) => ['matches', matchId, 'availability'] as const,
  participantAvailability: (participantId: number) => ['participants', participantId, 'availability'] as const,
  availabilityLink: (participantId: number) => ['participants', participantId, 'availability-link'] as const,
  people: ['people'] as const,
  policies: ['policies'] as const,
  invites: ['invites'] as const,
  bans: (search: string, page: number) => ['bans', search, page] as const,
  trash: ['trash'] as const,
  setup: (code: string) => ['setup', code] as const,
  invite: (code: string) => ['invite', code] as const,
  registrationPage: (code: string) => ['registration-page', code] as const,
  availabilityPage: (code: string) => ['availability-page', code] as const,
}

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: { invalidates?: QueryKey[] }
  }
}

export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failures, error) => !(error instanceof ApiError && error.status < 500) && failures < 2,
        refetchOnWindowFocus: false,
      },
    },
    mutationCache: new MutationCache({
      // Returned, so a mutation only settles once the data it changed has been fetched again,
      // and nothing shows the old state in between.
      onSettled: (_data, _error, _variables, _context, mutation) =>
        Promise.all((mutation.meta?.invalidates ?? []).map((key) => client.invalidateQueries({ queryKey: key }))),
    }),
  })
  return client
}

export function useAction<TData, TVariables = void>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidates: QueryKey[],
  options: Omit<UseMutationOptions<TData, Error, TVariables>, 'mutationFn' | 'meta'> = {},
) {
  return useMutation({ mutationFn, meta: { invalidates }, ...options })
}

export const queries = {
  // Signed out is an answer, not an error: the sign-in screen shows instead.
  me: () =>
    queryOptions({
      queryKey: keys.me,
      queryFn: () =>
        api.me().catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 401) return null
          throw error
        }),
      staleTime: Infinity,
    }),
  meta: () => queryOptions({ queryKey: keys.meta, queryFn: api.getMeta, staleTime: Infinity }),
  events: () =>
    queryOptions({ queryKey: keys.events, queryFn: api.getEvents, refetchInterval: settings.polling.events }),
  event: (id: number) =>
    queryOptions({
      queryKey: keys.event(id),
      queryFn: () => api.getEvent(id),
      refetchInterval: settings.polling.event,
    }),
  stages: (eventId: number) =>
    queryOptions({
      queryKey: keys.stages(eventId),
      queryFn: () => api.getStages(eventId),
      refetchInterval: settings.polling.stages,
    }),
  eventBans: (eventId: number) =>
    queryOptions({ queryKey: keys.eventBans(eventId), queryFn: () => api.getEventBans(eventId) }),
  lateJoiners: (eventId: number) =>
    queryOptions({
      queryKey: keys.lateJoiners(eventId),
      queryFn: () => api.getLateJoiners(eventId),
      refetchInterval: settings.polling.participants,
    }),
  participants: (eventId: number) =>
    queryOptions({
      queryKey: keys.participants(eventId),
      queryFn: () => api.getParticipants(eventId),
      refetchInterval: settings.polling.participants,
    }),
  registration: (eventId: number) =>
    queryOptions({
      queryKey: keys.registration(eventId),
      queryFn: () => api.getRegistration(eventId),
      refetchInterval: settings.polling.participants,
    }),
  referees: (eventId: number) =>
    queryOptions({
      queryKey: keys.referees(eventId),
      queryFn: () => api.getReferees(eventId),
      refetchInterval: settings.polling.events,
    }),
  refereeSuggestions: (eventId: number, query: { search: string; page: number; limit: number }) =>
    queryOptions({
      queryKey: keys.refereeSuggestions(eventId, query),
      queryFn: () => api.getRefereeSuggestions(eventId, query),
    }),
  matches: (stageId: number) =>
    queryOptions({
      queryKey: keys.matches(stageId),
      queryFn: () => api.getStageMatches(stageId),
      refetchInterval: settings.polling.matches,
    }),
  matchAvailability: (matchId: number) =>
    queryOptions({ queryKey: keys.matchAvailability(matchId), queryFn: () => api.getMatchAvailability(matchId) }),
  participantAvailability: (participantId: number) =>
    queryOptions({
      queryKey: keys.participantAvailability(participantId),
      queryFn: () => api.getParticipantAvailability(participantId),
    }),
  availabilityLink: (participantId: number) =>
    queryOptions({
      queryKey: keys.availabilityLink(participantId),
      queryFn: () => api.availabilityLink(participantId),
    }),
  people: () =>
    queryOptions({ queryKey: keys.people, queryFn: api.getUsers, refetchInterval: settings.polling.events }),
  policies: () =>
    queryOptions({ queryKey: keys.policies, queryFn: api.getPolicies, refetchInterval: settings.polling.events }),
  invites: () =>
    queryOptions({ queryKey: keys.invites, queryFn: api.getInvites, refetchInterval: settings.polling.events }),
  bans: (search: string, page: number) =>
    queryOptions({ queryKey: keys.bans(search, page), queryFn: () => api.getBans(search, page) }),
  trashedEvents: () =>
    queryOptions({
      queryKey: [...keys.trash, 'events'],
      queryFn: api.getTrashedEvents,
      refetchInterval: settings.polling.events,
    }),
  trashedUsers: () =>
    queryOptions({
      queryKey: [...keys.trash, 'users'],
      queryFn: api.getTrashedUsers,
      refetchInterval: settings.polling.events,
    }),
  setup: (code: string) => queryOptions({ queryKey: keys.setup(code), queryFn: () => api.getSetup(code) }),
  invite: (code: string) => queryOptions({ queryKey: keys.invite(code), queryFn: () => api.checkInvite(code) }),
  registrationPage: (code: string) =>
    queryOptions({ queryKey: keys.registrationPage(code), queryFn: () => api.getRegistrationPage(code) }),
  availabilityPage: (code: string) =>
    queryOptions({ queryKey: keys.availabilityPage(code), queryFn: () => api.getAvailabilityPage(code) }),
}
