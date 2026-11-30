import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Spinner,
} from '@fluentui/react-components'
import { zodResolver } from '@hookform/resolvers/zod'
import { participantCreateSchema } from '@pakadle/shared'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { api, errorMessage } from '../../api/client'
import { keys, useAction } from '../../api/queries'
import { useSession } from '../auth/session'
import { vocabulary } from '../../vocabulary'
import { FormInput } from '../../components/FormFields'

interface AddParticipantFormProps {
  eventId: number
  onClose: () => void
}

function AddParticipantForm({ eventId, onClose }: AddParticipantFormProps) {
  const { limits } = useSession().meta
  const [lastAdded, setLastAdded] = useState<string | null>(null)
  const { control, handleSubmit, formState, reset, setFocus, setError, clearErrors } = useForm({
    resolver: zodResolver(participantCreateSchema.pick({ name: true })),
    mode: 'onChange',
    defaultValues: { name: '' },
  })
  const add = useAction(
    (name: string) => api.createParticipant(eventId, { name }),
    [keys.participants(eventId), keys.events],
  )
  const saving = add.isPending
  const failure = formState.errors.root?.message

  const submit = handleSubmit(async ({ name }) => {
    try {
      await add.mutateAsync(name)
      setLastAdded(name)
      reset()
    } catch (reason) {
      setError('root', { message: errorMessage(reason) })
    } finally {
      requestAnimationFrame(() => setFocus('name'))
    }
  })

  return (
    <form onSubmit={(event) => void submit(event)}>
      <DialogBody>
        <DialogTitle>Add {vocabulary.participant.many}</DialogTitle>
        <DialogContent>
          <Field
            label="Name"
            required
            validationState={failure !== undefined ? 'error' : lastAdded !== null ? 'success' : 'none'}
            validationMessage={failure ?? (lastAdded !== null ? `Added ${lastAdded}` : undefined)}
          >
            <FormInput
              control={control}
              name="name"
              onValueChange={() => clearErrors('root')}
              maxLength={limits.name_length}
              disabled={saving}
              autoFocus
            />
          </Field>
        </DialogContent>
        <DialogActions>
          <Button appearance="secondary" onClick={onClose}>
            Done
          </Button>
          <Button
            type="submit"
            appearance="primary"
            disabled={saving || !formState.isValid}
            icon={saving ? <Spinner size="tiny" /> : undefined}
          >
            Add
          </Button>
        </DialogActions>
      </DialogBody>
    </form>
  )
}

export interface AddParticipantDialogProps extends AddParticipantFormProps {
  open: boolean
}

export function AddParticipantDialog({ open, eventId, onClose }: AddParticipantDialogProps) {
  const [wasOpen, setWasOpen] = useState(open)
  const [openCount, setOpenCount] = useState(0)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setOpenCount((count) => count + 1)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!data.open) {
          onClose()
        }
      }}
    >
      <DialogSurface>
        <AddParticipantForm key={openCount} eventId={eventId} onClose={onClose} />
      </DialogSurface>
    </Dialog>
  )
}
