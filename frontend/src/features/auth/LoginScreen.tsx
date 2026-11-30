import {
  Button,
  Caption1,
  Checkbox,
  Divider,
  Field,
  Link,
  MessageBar,
  MessageBarBody,
  Spinner,
} from '@fluentui/react-components'
import { zodResolver } from '@hookform/resolvers/zod'
import { type LoginInput, type RecoverInput, loginSchema, recoverSchema } from '@pakadle/shared'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { api, errorMessage } from '../../api/client'
import { vocabulary } from '../../vocabulary'
import { AuthCard } from './AuthCard'
import { useAuthStyles } from './styles'
import { DiscordButton } from './DiscordButton'
import { FormInput, FormSecretInput } from '../../components/FormFields'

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

function Failure({ message }: { message: string | null }) {
  return (
    message !== null && (
      <MessageBar intent="error">
        <MessageBarBody>{message}</MessageBarBody>
      </MessageBar>
    )
  )
}

function SignInButton({ busy, ready }: { busy: boolean; ready: boolean }) {
  return (
    <Button
      type="submit"
      appearance="primary"
      size="large"
      disabled={busy || !ready}
      icon={busy ? <Spinner size="tiny" /> : undefined}
    >
      Sign in
    </Button>
  )
}

function RememberMe({
  checked,
  busy,
  onChange,
}: {
  checked: boolean
  busy: boolean
  onChange: (checked: boolean) => void
}) {
  const styles = useAuthStyles()
  return (
    <Checkbox
      className={styles.remember}
      label="Remember me"
      checked={checked}
      disabled={busy}
      onChange={(_, data) => onChange(data.checked === true)}
    />
  )
}

function PasswordSignIn({ discordOutcome, onSignedIn }: Omit<LoginScreenProps, 'recovering'>) {
  const styles = useAuthStyles()
  const [error, setError] = useState<string | null>(discordOutcome ? (DISCORD_OUTCOMES[discordOutcome] ?? null) : null)
  const { control, handleSubmit, formState } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    mode: 'onChange',
    defaultValues: { handle: '', password: '', remember: false },
  })
  const busy = formState.isSubmitting || formState.isSubmitSuccessful

  const submit = handleSubmit(async ({ handle, password, remember }) => {
    setError(null)
    try {
      await api.login(handle.trim(), password, remember ?? false)
      onSignedIn()
    } catch (reason) {
      setError(errorMessage(reason))
      throw reason
    }
  })

  return (
    <AuthCard onSubmit={(event) => void submit(event).catch(() => undefined)}>
      <Failure message={error} />
      <Field label={vocabulary.handle}>
        <FormInput
          control={control}
          name="handle"
          disabled={busy}
          autoComplete="username"
          autoFocus
          input={{ className: styles.input }}
        />
      </Field>
      <Field label="Password">
        <FormSecretInput
          control={control}
          name="password"
          label="password"
          disabled={busy}
          autoComplete="current-password"
        />
      </Field>
      <Controller
        control={control}
        name="remember"
        render={({ field }) => <RememberMe checked={field.value === true} busy={busy} onChange={field.onChange} />}
      />
      <SignInButton busy={busy} ready={formState.isValid} />
      <Divider>or</Divider>
      <DiscordButton href="/api/player/discord">Sign in with Discord</DiscordButton>
      <Caption1 className={styles.playerHint}>For players: see the events you're registered in.</Caption1>
    </AuthCard>
  )
}

function RecoveryKeySignIn({ onSignedIn }: Pick<LoginScreenProps, 'onSignedIn'>) {
  const styles = useAuthStyles()
  const [error, setError] = useState<string | null>(null)
  const { control, handleSubmit, formState } = useForm<RecoverInput>({
    resolver: zodResolver(recoverSchema),
    mode: 'onChange',
    defaultValues: { key: '', remember: false },
  })
  const busy = formState.isSubmitting || formState.isSubmitSuccessful

  const submit = handleSubmit(async ({ key, remember }) => {
    setError(null)
    try {
      await api.recover(key, remember ?? false)
      onSignedIn()
    } catch (reason) {
      setError(errorMessage(reason))
      throw reason
    }
  })

  return (
    <AuthCard onSubmit={(event) => void submit(event).catch(() => undefined)}>
      <Failure message={error} />
      <Field label="Recovery key" hint="The ADMIN_TOKEN from the server's settings">
        <FormSecretInput
          control={control}
          name="key"
          label="recovery key"
          disabled={busy}
          autoComplete="off"
          autoFocus
        />
      </Field>
      <Controller
        control={control}
        name="remember"
        render={({ field }) => <RememberMe checked={field.value === true} busy={busy} onChange={field.onChange} />}
      />
      <SignInButton busy={busy} ready={formState.isValid} />
      <Link className={styles.switch} href="#/">
        Sign in with a password
      </Link>
    </AuthCard>
  )
}

export function LoginScreen({ recovering, discordOutcome, onSignedIn }: LoginScreenProps) {
  return recovering ? (
    <RecoveryKeySignIn onSignedIn={onSignedIn} />
  ) : (
    <PasswordSignIn discordOutcome={discordOutcome} onSignedIn={onSignedIn} />
  )
}
