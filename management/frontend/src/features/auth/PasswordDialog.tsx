import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  MessageBar,
  MessageBarBody,
  Spinner,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { zodResolver } from '@hookform/resolvers/zod'
import { FormProvider, useForm } from 'react-hook-form'
import { z } from 'zod'
import { api, errorMessage } from '../../api/client'
import { NewPasswordFields } from './PasswordFields'
import { newPasswordSchema } from './passwordSchema'
import { FormSecretInput } from '../../components/FormFields'
import { useSession } from './session'

const useStyles = makeStyles({
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
})

const changeSchema = (needsCurrent: boolean) =>
  z.intersection(z.object({ current: needsCurrent ? z.string().min(1) : z.string() }), newPasswordSchema)

export interface PasswordDialogProps {
  open: boolean
  onClose: () => void
}

// Changing your own password. The main account, signed in with its recovery key, sets its
// first one here and needs no current password for that.
export function PasswordDialog({ open, onClose }: PasswordDialogProps) {
  const styles = useStyles()
  const { user, hasPassword, refresh } = useSession()
  const form = useForm({
    resolver: zodResolver(changeSchema(hasPassword)),
    mode: 'onChange',
    defaultValues: { current: '', password: '', confirm: '' },
  })
  const { formState, control, reset, setError } = form
  const busy = formState.isSubmitting
  const error = formState.errors.root?.message

  const close = () => {
    reset()
    onClose()
  }

  const submit = form.handleSubmit(async ({ current, password }) => {
    try {
      await api.changePassword(password, hasPassword ? current : undefined)
      refresh()
      close()
    } catch (reason) {
      setError('root', { message: errorMessage(reason) })
    }
  })

  return (
    <Dialog open={open} onOpenChange={(_, data) => !data.open && !busy && close()}>
      <DialogSurface>
        <FormProvider {...form}>
          <form onSubmit={(event) => void submit(event)}>
            <DialogBody>
              <DialogTitle>{hasPassword ? 'Change your password' : 'Set a password'}</DialogTitle>
              <DialogContent>
                <div className={styles.form}>
                  {!hasPassword && (
                    <MessageBar intent="info">
                      <MessageBarBody>
                        You signed in with the recovery key. Set a password so you can sign in as{' '}
                        <strong>{user.name}</strong> normally from now on.
                      </MessageBarBody>
                    </MessageBar>
                  )}
                  {error !== undefined && (
                    <MessageBar intent="error">
                      <MessageBarBody>{error}</MessageBarBody>
                    </MessageBar>
                  )}
                  <input type="text" name="username" autoComplete="username" value={user.name} readOnly hidden />
                  {hasPassword && (
                    <Field label="Current password">
                      <FormSecretInput
                        control={control}
                        name="current"
                        label="current password"
                        disabled={busy}
                        autoComplete="current-password"
                        autoFocus
                      />
                    </Field>
                  )}
                  <NewPasswordFields disabled={busy} autoFocus={!hasPassword} />
                </div>
              </DialogContent>
              <DialogActions>
                <Button appearance="secondary" disabled={busy} onClick={close}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  appearance="primary"
                  disabled={busy || !formState.isValid}
                  icon={busy ? <Spinner size="tiny" /> : undefined}
                >
                  Save password
                </Button>
              </DialogActions>
            </DialogBody>
          </form>
        </FormProvider>
      </DialogSurface>
    </Dialog>
  )
}
