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
  Input,
  MessageBar,
  MessageBarBody,
  Spinner,
  Switch,
  Textarea,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { CheckmarkFilled } from '@fluentui/react-icons'
import { type FormEvent, useState } from 'react'
import { errorMessage } from '../api'
import { useSession } from '../session'
import { settings } from '../settings'
import { vocabulary } from '../vocabulary'
import type { EventInput, EventSummary } from '../types'

const useStyles = makeStyles({
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
  swatches: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
    // Room for the selection ring, which the dialog would otherwise clip.
    padding: '4px',
  },
  swatch: {
    width: '32px',
    height: '32px',
    padding: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.borderRadiusCircular,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    color: '#ffffff',
    fontSize: '16px',
    cursor: 'pointer',
    ':focus-visible': {
      outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '2px',
    },
    ':disabled': {
      cursor: 'default',
      opacity: 0.5,
    },
  },
  swatchWhite: {
    backgroundColor: '#ffffff',
    color: tokens.colorNeutralForeground1,
  },
  swatchSelected: {
    boxShadow: `0 0 0 2px ${tokens.colorNeutralBackground1}, 0 0 0 4px ${tokens.colorNeutralForeground1}`,
  },
})

interface ColorPickerProps {
  value: string | null
  disabled: boolean
  onChange: (value: string | null) => void
}

function ColorPicker({ value, disabled, onChange }: ColorPickerProps) {
  const styles = useStyles()
  const { colors } = useSession().meta
  const options = [
    { id: null, label: 'White', hex: null },
    ...colors.flatMap((id) => {
      const color = settings.eventColors[id]
      return color ? [{ id, label: color.label, hex: color.hex }] : []
    }),
  ]

  return (
    <div role="radiogroup" aria-label="Color" className={styles.swatches}>
      {options.map((option) => {
        const selected = option.id === value
        return (
          <Tooltip key={option.id ?? 'white'} content={option.label} relationship="label">
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              className={mergeClasses(
                styles.swatch,
                option.hex === null && styles.swatchWhite,
                selected && styles.swatchSelected,
              )}
              style={option.hex === null ? undefined : { backgroundColor: option.hex }}
              onClick={() => onChange(option.id)}
            >
              {selected && <CheckmarkFilled />}
            </button>
          </Tooltip>
        )
      })}
    </div>
  )
}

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
  const [color, setColor] = useState<string | null>(existing?.color ?? null)
  const [avatars, setAvatars] = useState(existing?.discord_avatars ?? true)
  const { discord_registration: discordRegistration } = useSession().meta
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    onSavingChange(true)
    setError(null)
    try {
      await onSubmit(target, {
        name: name.trim(),
        description: description.trim() === '' ? null : description.trim(),
        color,
        discord_avatars: avatars,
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
            <Field label="Color">
              <ColorPicker value={color} disabled={saving} onChange={setColor} />
            </Field>
            {discordRegistration && (
              <Switch
                checked={avatars}
                disabled={saving}
                label={<InfoLabel info={vocabulary.avatarsHelp}>Show Discord avatars</InfoLabel>}
                onChange={(_, data) => setAvatars(data.checked)}
              />
            )}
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
