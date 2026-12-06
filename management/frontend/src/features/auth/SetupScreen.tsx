import { Body1, Button, MessageBar, MessageBarBody, Spinner, Title3 } from '@fluentui/react-components'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { api, errorMessage } from '../../api/client'
import { queries } from '../../api/queries'
import { AuthCard } from './AuthCard'
import { NewPasswordFields } from './PasswordFields'
import { newPasswordSchema } from './passwordSchema'

export function BrokenLink({ title, reason }: { title: string; reason: string }) {
  return (
    <AuthCard onSubmit={(event) => event.preventDefault()}>
      <Title3>{title}</Title3>
      <Body1>{reason}. Ask whoever sent it for a new one.</Body1>
      <Button appearance="primary" onClick={() => (window.location.hash = '#/')}>
        Go to sign in
      </Button>
    </AuthCard>
  )
}

export function Checking({ label }: { label: string }) {
  return (
    <AuthCard onSubmit={(event) => event.preventDefault()}>
      <Spinner label={label} />
    </AuthCard>
  )
}

// Where a one-time password link lands: the person chooses their password and is signed in.
export function SetupScreen({ code, onSignedIn }: { code: string; onSignedIn: () => void }) {
  const setup = useQuery({ ...queries.setup(code), retry: false })
  const [error, setError] = useState<string | null>(null)
  const form = useForm({
    resolver: zodResolver(newPasswordSchema),
    mode: 'onChange',
    defaultValues: { password: '', confirm: '' },
  })
  const { formState } = form
  const busy = formState.isSubmitting || formState.isSubmitSuccessful

  const submit = form.handleSubmit(async ({ password }) => {
    setError(null)
    try {
      await api.completeSetup(code, password)
      onSignedIn()
    } catch (reason) {
      setError(errorMessage(reason))
      throw reason
    }
  })

  if (setup.isError) {
    return <BrokenLink title="This link doesn't work" reason={errorMessage(setup.error)} />
  }
  if (!setup.data) {
    return <Checking label="Checking the link..." />
  }

  return (
    <FormProvider {...form}>
      <AuthCard onSubmit={(event) => void submit(event).catch(() => undefined)}>
        <Title3>Choose a password</Title3>
        <Body1>
          This is for <strong>{setup.data.handle}</strong>. From now on, you'll sign in with that handle and the
          password you choose here.
        </Body1>
        {/* Lets password managers save the handle with the new password. */}
        <input type="text" name="username" autoComplete="username" value={setup.data.handle} readOnly hidden />
        {error !== null && (
          <MessageBar intent="error">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}
        <NewPasswordFields disabled={busy} autoFocus />
        <Button
          type="submit"
          appearance="primary"
          size="large"
          disabled={busy || !formState.isValid}
          icon={busy ? <Spinner size="tiny" /> : undefined}
        >
          Set password and sign in
        </Button>
      </AuthCard>
    </FormProvider>
  )
}
