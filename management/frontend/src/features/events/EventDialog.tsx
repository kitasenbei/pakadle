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
  Spinner,
  Switch,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { CheckmarkFilled } from '@fluentui/react-icons'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { errorMessage } from '../../api/client'
import { useSession } from '../auth/session'
import { settings } from '../../settings'
import { vocabulary } from '../../vocabulary'
import { type EventColor, type EventCreateInput, type EventListItem, LIMITS, eventCreateSchema } from '@pakadle/shared'
import { FormInput, FormTextarea } from '../../components/FormFields'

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
  value: EventColor | null
  disabled: boolean
  onChange: (value: EventColor | null) => void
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

export type EventDialogTarget = { mode: 'create' } | { mode: 'edit'; event: EventListItem }

interface EventFormProps {
  target: EventDialogTarget
  saving: boolean
  onSavingChange: (saving: boolean) => void
  onSubmit: (target: EventDialogTarget, data: EventCreateInput) => Promise<void>
  onClose: () => void
}

const eventFormSchema = eventCreateSchema.required({ color: true, discord_avatars: true }).extend({
  description: z
    .string()
    .trim()
    .max(LIMITS.description_length)
    .transform((value) => (value === '' ? null : value)),
})

function EventForm({ target, saving, onSavingChange, onSubmit, onClose }: EventFormProps) {
  const styles = useStyles()
  const { limits, discord_registration: discordRegistration } = useSession().meta
  const existing = target.mode === 'edit' ? target.event : null
  const [error, setError] = useState<string | null>(null)
  const { control, handleSubmit, formState } = useForm({
    resolver: zodResolver(eventFormSchema),
    mode: 'onChange',
    defaultValues: {
      name: existing?.name ?? '',
      description: existing?.description ?? '',
      color: existing?.color ?? null,
      discord_avatars: existing?.discord_avatars ?? true,
    },
  })

  const submit = handleSubmit(async (data) => {
    onSavingChange(true)
    setError(null)
    try {
      await onSubmit(target, data)
      onSavingChange(false)
      onClose()
    } catch (reason) {
      setError(errorMessage(reason))
      onSavingChange(false)
    }
  })

  return (
    <form onSubmit={(event) => void submit(event)}>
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
              <FormInput control={control} name="name" maxLength={limits.name_length} disabled={saving} autoFocus />
            </Field>
            <Field label="Description">
              <FormTextarea
                control={control}
                name="description"
                maxLength={limits.description_length}
                rows={3}
                disabled={saving}
              />
            </Field>
            <Field label="Color">
              <Controller
                control={control}
                name="color"
                render={({ field }) => <ColorPicker value={field.value} disabled={saving} onChange={field.onChange} />}
              />
            </Field>
            {discordRegistration && (
              <Controller
                control={control}
                name="discord_avatars"
                render={({ field }) => (
                  <Switch
                    checked={field.value}
                    disabled={saving}
                    label={<InfoLabel info={vocabulary.avatarsHelp}>Show Discord avatars</InfoLabel>}
                    onChange={(_, data) => field.onChange(data.checked)}
                  />
                )}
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
            disabled={saving || !formState.isValid}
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
  onSubmit: (target: EventDialogTarget, data: EventCreateInput) => Promise<void>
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
