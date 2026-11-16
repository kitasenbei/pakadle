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
  MessageBar,
  MessageBarBody,
  Spinner,
  Textarea,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { type FormEvent, useState } from 'react'
import { errorMessage } from '../api'
import { useSession } from '../session'
import { vocabulary } from '../vocabulary'
import type { EventInput, EventSummary } from '../types'

const useStyles = makeStyles({
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
})

export type EventDialogTarget = { mode: 'create' } | { mode: 'edit'; event: EventSummary }

interface EventFormProps {
  target: EventDialogTarget
  saving: boolean
  onSavingChange: (saving: boolean) => void
  onSubmit: (target: EventDialogTarget, data: EventInput) => Promise<void>
  onClose: () => void
}

function EventForm({ target, saving, onSavingChange, onSubmit, onClose }: EventFormProps) {
  const styles = useStyles()
  const { limits } = useSession().meta
  const existing = target.mode === 'edit' ? target.event : null
  const [name, setName] = useState(existing?.name ?? '')
  const [description, setDescription] = useState(existing?.description ?? '')
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    onSavingChange(true)
    setError(null)
    try {
      await onSubmit(target, {
        name: name.trim(),
        description: description.trim() === '' ? null : description.trim(),
      })
      onSavingChange(false)
      onClose()
    } catch (reason) {
      setError(errorMessage(reason))
      onSavingChange(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <DialogBody>
        <DialogTitle>{existing ? `Edit ${vocabulary.event.one}` : `New ${vocabulary.event.one}`}</DialogTitle>
        <DialogContent>
          <div className={styles.form}>
            {error !== null && (
              <MessageBar intent="error">
                <MessageBarBody>{error}</MessageBarBody>
              </MessageBar>
            )}
            <Field label="Name" required>
              <Input
                value={name}
                maxLength={limits.name_length}
                disabled={saving}
                autoFocus
                onChange={(_, data) => setName(data.value)}
              />
            </Field>
            <Field label="Description">
              <Textarea
                value={description}
                maxLength={limits.description_length}
                rows={3}
                disabled={saving}
                onChange={(_, data) => setDescription(data.value)}
              />
            </Field>
          </div>
        </DialogContent>
        <DialogActions>
          <Button appearance="secondary" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            appearance="primary"
            disabled={saving || name.trim() === ''}
            icon={saving ? <Spinner size="tiny" /> : undefined}
          >
            {existing ? 'Save' : 'Create'}
          </Button>
        </DialogActions>
      </DialogBody>
    </form>
  )
}

export interface EventDialogProps {
  target: EventDialogTarget | null
  onSubmit: (target: EventDialogTarget, data: EventInput) => Promise<void>
  onClose: () => void
}

export function EventDialog({ target, onSubmit, onClose }: EventDialogProps) {
  const [saving, setSaving] = useState(false)
  const [previous, setPrevious] = useState(target)
  const [shown, setShown] = useState(target)
  const [openCount, setOpenCount] = useState(0)
  if (target !== previous) {
    setPrevious(target)
    if (target !== null) {
      setShown(target)
      setOpenCount((count) => count + 1)
    }
  }

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(_, data) => {
        if (!data.open && !saving) {
          onClose()
        }
      }}
    >
      <DialogSurface>
        {shown !== null && (
          <EventForm
            key={openCount}
            target={shown}
            saving={saving}
            onSavingChange={setSaving}
            onSubmit={onSubmit}
            onClose={onClose}
          />
        )}
      </DialogSurface>
    </Dialog>
  )
}
