import { Button, Card, Checkbox, Field, Input, Spinner, makeStyles, tokens } from '@fluentui/react-components'
import { EyeOffRegular, EyeRegular } from '@fluentui/react-icons'
import { type FormEvent, useState } from 'react'
import { ApiError, api, errorMessage } from '../api'
import background from '../assets/login-background.webp'

const useStyles = makeStyles({
  screen: {
    minHeight: '100vh',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.spacingHorizontalL,
    backgroundImage: `url(${background})`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
  },
  card: {
    width: '100%',
    maxWidth: '400px',
    boxSizing: 'border-box',
    padding: tokens.spacingVerticalXXL,
    boxShadow: tokens.shadow28,
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  tokenInput: {
    ':autofill': {
      boxShadow: `0 0 0 100px ${tokens.colorNeutralBackground1} inset`,
      WebkitTextFillColor: tokens.colorNeutralForeground1,
      caretColor: tokens.colorNeutralForeground1,
      filter: 'none',
    },
    ':-webkit-autofill': {
      boxShadow: `0 0 0 100px ${tokens.colorNeutralBackground1} inset`,
      WebkitTextFillColor: tokens.colorNeutralForeground1,
      caretColor: tokens.colorNeutralForeground1,
    },
  },
  remember: {
    alignSelf: 'flex-start',
    marginLeft: `calc(-1 * ${tokens.spacingHorizontalS})`,
  },
})

export interface LoginScreenProps {
  onAuthenticated: (token: string, remember: boolean) => void
}

export function LoginScreen({ onAuthenticated }: LoginScreenProps) {
  const styles = useStyles()
  const [token, setToken] = useState('')
  const [visible, setVisible] = useState(false)
  const [remember, setRemember] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setChecking(true)
    setError(null)
    try {
      await api.me(token)
      onAuthenticated(token, remember)
    } catch (reason) {
      setError(reason instanceof ApiError && reason.status === 401 ? 'Incorrect token' : errorMessage(reason))
      setChecking(false)
    }
  }

  return (
    <main className={styles.screen}>
      <Card className={styles.card}>
        <form className={styles.form} onSubmit={submit}>
          <Field label="Access token" validationState={error ? 'error' : 'none'} validationMessage={error}>
            <Input
              type={visible ? 'text' : 'password'}
              value={token}
              disabled={checking}
              autoComplete="off"
              autoFocus
              input={{ className: styles.tokenInput }}
              contentAfter={
                <Button
                  appearance="transparent"
                  size="small"
                  icon={visible ? <EyeOffRegular /> : <EyeRegular />}
                  aria-label={visible ? 'Hide token' : 'Show token'}
                  aria-pressed={visible}
                  onClick={() => setVisible((current) => !current)}
                />
              }
              onChange={(_, data) => {
                setToken(data.value)
                setError(null)
              }}
            />
          </Field>
          <Checkbox
            className={styles.remember}
            label="Remember me"
            checked={remember}
            disabled={checking}
            onChange={(_, data) => setRemember(data.checked === true)}
          />
          <Button
            type="submit"
            appearance="primary"
            size="large"
            disabled={checking || token === ''}
            icon={checking ? <Spinner size="tiny" /> : undefined}
          >
            Sign in
          </Button>
        </form>
      </Card>
    </main>
  )
}
