import { Body1, Button, Checkbox, Field, MessageBar, MessageBarBody, Spinner, Title3 } from '@fluentui/react-components'
import { zodResolver } from '@hookform/resolvers/zod'
import { joinSchema } from '@pakadle/shared'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { z } from 'zod'
import { api, errorMessage } from '../../api/client'
import { queries } from '../../api/queries'
import { vocabulary } from '../../vocabulary'
import { AuthCard } from './AuthCard'
import { useAuthStyles } from './styles'
import { NewPasswordFields } from './PasswordFields'
import { BrokenLink, Checking } from './SetupScreen'
import { FormInput } from '../../components/FormFields'

const joinFormSchema = joinSchema
  .omit({ code: true })
  .extend({ confirm: z.string() })
  .refine((values) => values.confirm === values.password, {
    error: 'The passwords do not match',
    path: ['confirm'],
  })

// Where an invite lands: the person picks the handle they'll be known by and a password.
export function JoinScreen({ code, onSignedIn }: { code: string; onSignedIn: () => void }) {
  const styles = useAuthStyles()
  const invite = useQuery({ ...queries.invite(code), retry: false })
  const [error, setError] = useState<string | null>(null)
  const form = useForm({
    resolver: zodResolver(joinFormSchema),
    mode: 'onChange',
    defaultValues: { handle: '', password: '', confirm: '', remember: false },
  })
  const { formState, control } = form
  const busy = formState.isSubmitting || formState.isSubmitSuccessful

  const submit = form.handleSubmit(async ({ handle, password, remember }) => {
    setError(null)
    try {
      await api.join(code, handle, password, remember)
      onSignedIn()
    } catch (reason) {
      setError(errorMessage(reason))
      throw reason
    }
  })

  if (invite.isError) {
    return <BrokenLink title="This invite doesn't work" reason={errorMessage(invite.error)} />
  }
  if (!invite.data) {
    return <Checking label="Checking the invite..." />
  }
  const invitedBy = invite.data.invited_by

  return (
    <FormProvider {...form}>
      <AuthCard onSubmit={(event) => void submit(event).catch(() => undefined)}>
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
          <FormInput
            control={control}
            name="handle"
            disabled={busy}
            autoComplete="username"
            autoFocus
            input={{ className: styles.input }}
          />
        </Field>
        <NewPasswordFields disabled={busy} />
        <Controller
          control={control}
          name="remember"
          render={({ field }) => (
            <Checkbox
              className={styles.remember}
              label="Remember me"
              checked={field.value}
              disabled={busy}
              onChange={(_, data) => field.onChange(data.checked === true)}
            />
          )}
        />
        <Button
          type="submit"
          appearance="primary"
          size="large"
          disabled={busy || !formState.isValid}
          icon={busy ? <Spinner size="tiny" /> : undefined}
        >
          Create account
        </Button>
      </AuthCard>
    </FormProvider>
  )
}
