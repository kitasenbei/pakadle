import { useQuery } from '@tanstack/react-query'
import { Outlet, useLocation } from '@tanstack/react-router'
import { useEffect } from 'react'
import { setUnauthorizedHandler } from '../../api/client'
import { keys, queries } from '../../api/queries'
import { SigningIn } from '../../App'
import { queryClient } from '../../queryClient'
import { LoginScreen } from './LoginScreen'
import { useSignIn } from './session'
import { SessionProvider } from './SessionProvider'

// Everything past the sign-in screen. The session lives in an HttpOnly cookie, so asking the server
// is the only way to know it.
export function SessionGate() {
  const me = useQuery(queries.me())
  const meta = useQuery({ ...queries.meta(), enabled: Boolean(me.data) })
  const signIn = useSignIn()

  useEffect(() => {
    setUnauthorizedHandler(() => queryClient.setQueryData(keys.me, null))
    return () => setUnauthorizedHandler(null)
  }, [])

  if (me.isPending || (me.data && meta.isPending)) {
    return <SigningIn />
  }
  if (!me.data || !meta.data) {
    return <SignInScreen onSignedIn={() => void signIn()} />
  }
  return (
    <SessionProvider me={me.data} meta={meta.data}>
      <Outlet />
    </SessionProvider>
  )
}

function SignInScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const recovering = pathname === '/recover'
  const discordOutcome = /^\/discord\/([a-z]+)$/.exec(pathname)?.[1] ?? null
  return (
    <LoginScreen
      key={recovering ? 'recover' : 'sign-in'}
      recovering={recovering}
      discordOutcome={discordOutcome}
      onSignedIn={onSignedIn}
    />
  )
}
