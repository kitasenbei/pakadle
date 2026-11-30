import {
  Navigate,
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useNavigate,
} from '@tanstack/react-router'
import { RootLayout } from './App'
import { OwnerPage } from './features/access/OwnerPage'
import { JoinScreen } from './features/auth/JoinScreen'
import { SetupScreen } from './features/auth/SetupScreen'
import { SessionGate } from './features/auth/SessionGate'
import { useSession, useSignIn } from './features/auth/session'
import { AvailabilityScreen } from './features/availability/AvailabilityScreen'
import { EventsCatalogue } from './features/events/EventsCatalogue'
import { RegisterScreen } from './features/registration/RegisterScreen'
import { Workspace } from './features/workspace/Workspace'

const rootRoute = createRootRoute({ component: RootLayout })

const availabilityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/availability/$code/{-$outcome}',
  component: function Availability() {
    const { code, outcome } = availabilityRoute.useParams()
    return <AvailabilityScreen key={`${code}/${outcome ?? ''}`} code={code} outcome={outcome ?? null} />
  },
})

const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/register/$code/{-$result}',
  component: function Register() {
    const { code, result } = registerRoute.useParams()
    return <RegisterScreen key={code} code={code} result={result ?? null} />
  },
})

const setupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/setup/$code',
  component: function Setup() {
    const { code } = setupRoute.useParams()
    const signedIn = useSignedIn()
    return <SetupScreen key={code} code={code} onSignedIn={signedIn} />
  },
})

const joinRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/join/$code',
  component: function Join() {
    const { code } = joinRoute.useParams()
    const signedIn = useSignedIn()
    return <JoinScreen key={code} code={code} onSignedIn={signedIn} />
  },
})

function useSignedIn() {
  const signIn = useSignIn()
  const navigate = useNavigate()
  return () => {
    void navigate({ to: '/' })
    void signIn()
  }
}

const sessionRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'session',
  component: SessionGate,
})

const catalogueRoute = createRoute({
  getParentRoute: () => sessionRoute,
  path: '/',
  component: function Catalogue() {
    const navigate = useNavigate()
    return (
      <EventsCatalogue
        onOpen={(eventId) => void navigate({ to: '/events/$eventId', params: { eventId } })}
        onOwner={() => void navigate({ to: '/owner' })}
      />
    )
  },
})

const eventRoute = createRoute({
  getParentRoute: () => sessionRoute,
  path: '/events/$eventId',
  params: {
    parse: ({ eventId }) => ({ eventId: Number(eventId) }),
    stringify: ({ eventId }) => ({ eventId: String(eventId) }),
  },
  component: function Event() {
    const { eventId } = eventRoute.useParams()
    const navigate = useNavigate()
    return (
      <Workspace
        key={eventId}
        eventId={eventId}
        onBack={() => void navigate({ to: '/' })}
        onOpenEvent={(id) => void navigate({ to: '/events/$eventId', params: { eventId: id } })}
      />
    )
  },
})

const ownerRoute = createRoute({
  getParentRoute: () => sessionRoute,
  path: '/owner',
  component: function Owner() {
    const { isOwner } = useSession()
    const navigate = useNavigate()
    return isOwner ? <OwnerPage onBack={() => void navigate({ to: '/' })} /> : <Navigate to="/" />
  },
})

const recoverRoute = createRoute({
  getParentRoute: () => sessionRoute,
  path: '/recover',
  component: () => <Navigate to="/" />,
})

const discordRoute = createRoute({
  getParentRoute: () => sessionRoute,
  path: '/discord/$outcome',
  component: () => <Navigate to="/" />,
})

const routeTree = rootRoute.addChildren([
  availabilityRoute,
  registerRoute,
  setupRoute,
  joinRoute,
  sessionRoute.addChildren([catalogueRoute, eventRoute, ownerRoute, recoverRoute, discordRoute]),
])

export const router = createRouter({
  routeTree,
  history: createHashHistory(),
  defaultNotFoundComponent: () => <Navigate to="/" />,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
