import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Spinner,
} from '@fluentui/react-components'
import { type FormEvent, useRef, useState } from 'react'
import { api, errorMessage } from '../api'
import { useSession } from '../session'
import { vocabulary } from '../vocabulary'

interface AddParticipantFormProps {
  eventId: number
  onAdded: () => void
  onClose: () => void
}

function AddParticipantForm({ eventId, onAdded, onClose }: AddParticipantFormProps) {
  const input = useRef<HTMLInputElement>(null)
  const { limits } = useSession().meta
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastAdded, setLastAdded] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (trimmed === '') {
      return
    }
    setSaving(true)
    setError(null)
    try {
      await api.createParticipant(eventId, { name: trimmed })
      setLastAdded(trimmed)
      setName('')
      onAdded()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setSaving(false)
      requestAnimationFrame(() => input.current?.focus())
    }
  }

  return (
    <form onSubmit={submit}>
      <DialogBody>
        <DialogTitle>Add {vocabulary.participant.many}</DialogTitle>
        <DialogContent>
          <Field
            label="Name"
            required
            validationState={error !== null ? 'error' : lastAdded !== null ? 'success' : 'none'}
            validationMessage={error ?? (lastAdded !== null ? `Added ${lastAdded}` : undefined)}
          >
            <Input
              ref={input}
              value={name}
              maxLength={limits.name_length}
              disabled={saving}
              autoFocus
              onChange={(_, data) => {
                setName(data.value)
                setError(null)
              }}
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
            disabled={saving || name.trim() === ''}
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

export function AddParticipantDialog({ open, eventId, onAdded, onClose }: AddParticipantDialogProps) {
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
        <AddParticipantForm key={openCount} eventId={eventId} onAdded={onAdded} onClose={onClose} />
      </DialogSurface>
    </Dialog>
  )
}
