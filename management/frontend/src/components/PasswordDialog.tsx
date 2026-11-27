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
import { type FormEvent, useState } from 'react'
import { api, errorMessage } from '../api'
import { useSession } from '../session'
import { NewPasswordFields, SecretInput, newPasswordProblem } from './LoginScreen'

const useStyles = makeStyles({
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
})

export interface PasswordDialogProps {
  open: boolean
  onClose: () => void
  onChanged: () => void
}

// Changing your own password. The main account, signed in with its recovery key, sets its
// first one here and needs no current password for that.
export function PasswordDialog({ open, onClose, onChanged }: PasswordDialogProps) {
  const styles = useStyles()
  const { user, hasPassword } = useSession()
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = () => {
    setCurrent('')
    setPassword('')
    setConfirm('')
    setError(null)
    onClose()
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api.changePassword(password, hasPassword ? current : undefined)
      onChanged()
      close()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(_, data) => !data.open && !busy && close()}>
      <DialogSurface>
        <form onSubmit={submit}>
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
                {error !== null && (
                  <MessageBar intent="error">
                    <MessageBarBody>{error}</MessageBarBody>
                  </MessageBar>
                )}
                <input type="text" name="username" autoComplete="username" value={user.name} readOnly hidden />
                {hasPassword && (
                  <Field label="Current password">
                    <SecretInput
                      label="current password"
                      value={current}
                      disabled={busy}
                      autoComplete="current-password"
                      autoFocus
                      onChange={(_, data) => setCurrent(data.value)}
                    />
                  </Field>
                )}
                <NewPasswordFields
                  password={password}
                  confirm={confirm}
                  disabled={busy}
                  autoFocus={!hasPassword}
                  onPassword={setPassword}
                  onConfirm={setConfirm}
                />
              </div>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" disabled={busy} onClick={close}>
                Cancel
              </Button>
              <Button
                type="submit"
                appearance="primary"
                disabled={busy || (hasPassword && current === '') || newPasswordProblem(password, confirm) !== null}
                icon={busy ? <Spinner size="tiny" /> : undefined}
              >
                Save password
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  )
}
