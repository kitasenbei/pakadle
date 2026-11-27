import {
  Body1,
  Button,
  Caption1,
  Card,
  Divider,
  Checkbox,
  Field,
  Input,
  type InputProps,
  Link,
  MessageBar,
  MessageBarBody,
  Spinner,
  Title3,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { EyeOffRegular, EyeRegular } from '@fluentui/react-icons'
import { type FormEvent, type ReactNode, useEffect, useState } from 'react'
import { ApiError, api, errorMessage } from '../api'
import background from '../assets/login-background.webp'
import { vocabulary } from '../vocabulary'
import { DiscordButton } from './RegisterScreen'

// Matches the server's LIMITS.password_min; the server is what enforces it.
const PASSWORD_MIN = 10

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
    // Visible so a badge can sit across the top edge.
    overflow: 'visible',
    width: '100%',
    maxWidth: '400px',
    boxSizing: 'border-box',
    padding: tokens.spacingVerticalXXL,
    boxShadow: tokens.shadow28,
  },
  wide: {
    maxWidth: '560px',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  input: {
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
  switch: {
    alignSelf: 'center',
  },
  playerHint: {
    alignSelf: 'center',
    color: tokens.colorNeutralForeground3,
  },
  remember: {
    alignSelf: 'flex-start',
    marginLeft: `calc(-1 * ${tokens.spacingHorizontalS})`,
  },
})

export function AuthCard({
  children,
  wide = false,
  onSubmit,
}: {
  children: ReactNode
  wide?: boolean
  onSubmit: (event: FormEvent) => void
}) {
  const styles = useStyles()
  return (
    <main className={styles.screen}>
      <Card className={mergeClasses(styles.card, wide && styles.wide)}>
        <form className={styles.form} onSubmit={onSubmit}>
          {children}
        </form>
      </Card>
    </main>
  )
}

export function SecretInput(props: Omit<InputProps, 'type' | 'contentAfter'> & { label: string }) {
  const styles = useStyles()
  const [visible, setVisible] = useState(false)
  const { label, ...input } = props
  return (
    <Input
      {...input}
      type={visible ? 'text' : 'password'}
      input={{ className: styles.input }}
      contentAfter={
        <Button
          appearance="transparent"
          size="small"
          icon={visible ? <EyeOffRegular /> : <EyeRegular />}
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
        />
      }
    />
  )
}

export interface LoginScreenProps {
  // The main account's recovery-key sign-in. It is only reachable at #/recover, never linked
  // from the sign-in screen, so nobody else is shown that it exists.
  recovering: boolean
  // What came back from signing in with Discord as a player, when it didn't work.
  discordOutcome: string | null
  onSignedIn: () => void
}

const DISCORD_OUTCOMES: Record<string, string> = {
  none: "This Discord account isn't in any event here yet. Register through an event's link first.",
  cancelled: 'Signing in with Discord was cancelled.',
  failed: "Discord didn't finish the request. Give it another try in a moment.",
}

export function LoginScreen({ recovering, discordOutcome, onSignedIn }: LoginScreenProps) {
  const styles = useStyles()
  const [handle, setHandle] = useState('')
  const [secret, setSecret] = useState('')
  const [remember, setRemember] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(discordOutcome ? (DISCORD_OUTCOMES[discordOutcome] ?? null) : null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await (recovering ? api.recover(secret, remember) : api.login(handle.trim(), secret, remember))
      onSignedIn()
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : errorMessage(reason))
      setBusy(false)
    }
  }

  const ready = recovering ? secret !== '' : handle.trim() !== '' && secret !== ''

  return (
    <AuthCard onSubmit={submit}>
      {error !== null && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {recovering ? (
        <Field label="Recovery key" hint="The ADMIN_TOKEN from the server's settings">
          <SecretInput
            label="recovery key"
            value={secret}
            disabled={busy}
            autoComplete="off"
            autoFocus
            onChange={(_, data) => setSecret(data.value)}
          />
        </Field>
      ) : (
        <>
          <Field label={vocabulary.handle}>
            <Input
              value={handle}
              disabled={busy}
              autoComplete="username"
              autoFocus
              input={{ className: styles.input }}
              onChange={(_, data) => setHandle(data.value)}
            />
          </Field>
          <Field label="Password">
            <SecretInput
              label="password"
              value={secret}
              disabled={busy}
              autoComplete="current-password"
              onChange={(_, data) => setSecret(data.value)}
            />
          </Field>
        </>
      )}
      <Checkbox
        className={styles.remember}
        label="Remember me"
        checked={remember}
        disabled={busy}
        onChange={(_, data) => setRemember(data.checked === true)}
      />
      <Button
        type="submit"
        appearance="primary"
        size="large"
        disabled={busy || !ready}
        icon={busy ? <Spinner size="tiny" /> : undefined}
      >
        Sign in
      </Button>
      {recovering ? (
        <Link className={styles.switch} href="#/">
          Sign in with a password
        </Link>
      ) : (
        <>
          <Divider>or</Divider>
          <DiscordButton href="/api/player/discord">Sign in with Discord</DiscordButton>
          <Caption1 className={styles.playerHint}>For players: see the events you're registered in.</Caption1>
        </>
      )}
    </AuthCard>
  )
}

export interface NewPasswordFieldsProps {
  password: string
  confirm: string
  disabled: boolean
  autoFocus?: boolean
  onPassword: (value: string) => void
  onConfirm: (value: string) => void
}

export function newPasswordProblem(password: string, confirm: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters`
  if (confirm !== password) return 'The passwords do not match'
  return null
}

export function NewPasswordFields({
  password,
  confirm,
  disabled,
  autoFocus,
  onPassword,
  onConfirm,
}: NewPasswordFieldsProps) {
  const short = password !== '' && password.length < PASSWORD_MIN
  const mismatch = confirm !== '' && confirm !== password
  return (
    <>
      <Field
        label="New password"
        hint={`At least ${PASSWORD_MIN} characters`}
        validationState={short ? 'error' : 'none'}
        validationMessage={short ? `Use at least ${PASSWORD_MIN} characters` : undefined}
      >
        <SecretInput
          label="password"
          value={password}
          disabled={disabled}
          autoComplete="new-password"
          autoFocus={autoFocus}
          onChange={(_, data) => onPassword(data.value)}
        />
      </Field>
      <Field
        label="Confirm password"
        validationState={mismatch ? 'error' : 'none'}
        validationMessage={mismatch ? 'The passwords do not match' : undefined}
      >
        <SecretInput
          label="repeated password"
          value={confirm}
          disabled={disabled}
          autoComplete="new-password"
          onChange={(_, data) => onConfirm(data.value)}
        />
      </Field>
    </>
  )
}

export interface SetupScreenProps {
  code: string
  onSignedIn: () => void
}

// Where a one-time password link lands: the person chooses their password and is signed in.
export function SetupScreen({ code, onSignedIn }: SetupScreenProps) {
  const [handle, setHandle] = useState<string | null>(null)
  const [invalid, setInvalid] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api
      .getSetup(code)
      .then((setup) => setHandle(setup.handle))
      .catch((reason: unknown) => setInvalid(errorMessage(reason)))
  }, [code])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api.completeSetup(code, password)
      onSignedIn()
    } catch (reason) {
      setError(errorMessage(reason))
      setBusy(false)
    }
  }

  if (invalid !== null) {
    return (
      <AuthCard onSubmit={(event) => event.preventDefault()}>
        <Title3>This link doesn't work</Title3>
        <Body1>{invalid}. Ask whoever sent it for a new one.</Body1>
        <Button appearance="primary" onClick={() => (window.location.hash = '#/')}>
          Go to sign in
        </Button>
      </AuthCard>
    )
  }

  if (handle === null) {
    return (
      <AuthCard onSubmit={(event) => event.preventDefault()}>
        <Spinner label="Checking the link..." />
      </AuthCard>
    )
  }

  return (
    <AuthCard onSubmit={submit}>
      <Title3>Choose a password</Title3>
      <Body1>
        This is for <strong>{handle}</strong>. From now on, you'll sign in with that handle and the password you choose
        here.
      </Body1>
      {/* Lets password managers save the handle with the new password. */}
      <input type="text" name="username" autoComplete="username" value={handle} readOnly hidden />
      {error !== null && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      <NewPasswordFields
        password={password}
        confirm={confirm}
        disabled={busy}
        autoFocus
        onPassword={setPassword}
        onConfirm={setConfirm}
      />
      <Button
        type="submit"
        appearance="primary"
        size="large"
        disabled={busy || newPasswordProblem(password, confirm) !== null}
        icon={busy ? <Spinner size="tiny" /> : undefined}
      >
        Set password and sign in
      </Button>
    </AuthCard>
  )
}

export interface JoinScreenProps {
  code: string
  onSignedIn: () => void
}

// Where an invite lands: the person picks the handle they'll be known by and a password.
export function JoinScreen({ code, onSignedIn }: JoinScreenProps) {
  const styles = useStyles()
  const [invitedBy, setInvitedBy] = useState<string | null | undefined>(undefined)
  const [invalid, setInvalid] = useState<string | null>(null)
  const [handle, setHandle] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [remember, setRemember] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api
      .checkInvite(code)
      .then((invite) => setInvitedBy(invite.invited_by))
      .catch((reason: unknown) => setInvalid(errorMessage(reason)))
  }, [code])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api.join(code, handle.trim(), password, remember)
      onSignedIn()
    } catch (reason) {
      setError(errorMessage(reason))
      setBusy(false)
    }
  }

  if (invalid !== null) {
    return (
      <AuthCard onSubmit={(event) => event.preventDefault()}>
        <Title3>This invite doesn't work</Title3>
        <Body1>{invalid}. Ask whoever sent it for a new one.</Body1>
        <Button appearance="primary" onClick={() => (window.location.hash = '#/')}>
          Go to sign in
        </Button>
      </AuthCard>
    )
  }

  if (invitedBy === undefined) {
    return (
      <AuthCard onSubmit={(event) => event.preventDefault()}>
        <Spinner label="Checking the invite..." />
      </AuthCard>
    )
  }

  return (
    <AuthCard onSubmit={submit}>
      <Title3>Join Pakadle Management</Title3>
      <Body1>
        {invitedBy ? `${invitedBy} invited you. ` : ''}Choose the handle you'll go by here, and a password to sign in
        with.
      </Body1>
      {error !== null && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      <Field label={vocabulary.handle} hint="Organizers use it to find you and add you to events.">
        <Input
          value={handle}
          disabled={busy}
          autoComplete="username"
          autoFocus
          input={{ className: styles.input }}
          onChange={(_, data) => setHandle(data.value)}
        />
      </Field>
      <NewPasswordFields
        password={password}
        confirm={confirm}
        disabled={busy}
        onPassword={setPassword}
        onConfirm={setConfirm}
      />
      <Checkbox
        className={styles.remember}
        label="Remember me"
        checked={remember}
        disabled={busy}
        onChange={(_, data) => setRemember(data.checked === true)}
      />
      <Button
        type="submit"
        appearance="primary"
        size="large"
        disabled={busy || handle.trim() === '' || newPasswordProblem(password, confirm) !== null}
        icon={busy ? <Spinner size="tiny" /> : undefined}
      >
        Create account
      </Button>
    </AuthCard>
  )
}
