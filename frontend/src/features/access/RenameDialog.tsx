import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  InfoLabel,
  MessageBar,
  MessageBarBody,
} from '@fluentui/react-components'
import { zodResolver } from '@hookform/resolvers/zod'
import { type Person, renameSchema } from '@pakadle/shared'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { api, errorMessage } from '../../api/client'
import { keys, useAction } from '../../api/queries'
import { vocabulary } from '../../vocabulary'
import { useSession } from '../auth/session'
import { FormInput } from '../../components/FormFields'
import { useAccessStyles } from './styles'

export function RenameDialog({ person, onClose }: { person: Person | null; onClose: () => void }) {
  const styles = useAccessStyles()
  const { meta, user: me, refresh } = useSession()
  const [shown, setShown] = useState<Person | null>(null)
  const { control, handleSubmit, formState, reset, setError } = useForm({
    resolver: zodResolver(renameSchema),
    mode: 'onChange',
    defaultValues: { name: '' },
  })
  const rename = useAction(({ id, name }: { id: number; name: string }) => api.renameUser(id, name), [keys.people])
  const busy = rename.isPending
  const typed = useWatch({ control, name: 'name' })
  const error = formState.errors.root?.message
  if (person !== null && person !== shown) {
    setShown(person)
    reset({ name: person.name })
  }

  const submit = handleSubmit(async ({ name }) => {
    if (!person) return
    try {
      await rename.mutateAsync({ id: person.id, name })
      if (person.id === me.id) refresh()
      onClose()
    } catch (reason) {
      setError('root', { message: errorMessage(reason) })
    }
  })

  return (
    <Dialog open={person !== null} onOpenChange={(_, data) => !data.open && !busy && onClose()}>
      <DialogSurface>
        <form onSubmit={(event) => void submit(event)}>
          <DialogBody>
            <DialogTitle>Change {shown?.name}'s handle</DialogTitle>
            <DialogContent>
              <div className={styles.grantForm}>
                {error !== undefined && (
                  <MessageBar intent="error">
                    <MessageBarBody>{error}</MessageBarBody>
                  </MessageBar>
                )}
                <Field label={{ children: <InfoLabel info={vocabulary.handleHelp}>{vocabulary.handle}</InfoLabel> }}>
                  <FormInput
                    control={control}
                    name="name"
                    maxLength={meta.limits.name_length}
                    disabled={busy}
                    autoFocus
                  />
                </Field>
              </div>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                appearance="primary"
                disabled={busy || !formState.isValid || typed.trim() === shown?.name}
              >
                Save
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  )
}
