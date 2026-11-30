import { FluentProvider, Spinner, Toaster, makeStyles, tokens } from '@fluentui/react-components'
import { Outlet } from '@tanstack/react-router'
import { TOASTER_ID } from './hooks/useNotify'
import { lightTheme } from './theme'

const useStyles = makeStyles({
  root: {
    minHeight: '100vh',
    backgroundColor: tokens.colorNeutralBackground3,
  },
  checking: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
})

export function RootLayout() {
  const styles = useStyles()
  return (
    <FluentProvider theme={lightTheme}>
      <Toaster toasterId={TOASTER_ID} />
      <div className={styles.root}>
        <Outlet />
      </div>
    </FluentProvider>
  )
}

export function SigningIn() {
  const styles = useStyles()
  return (
    <div className={styles.checking}>
      <Spinner size="large" label="Signing in..." />
    </div>
  )
}
