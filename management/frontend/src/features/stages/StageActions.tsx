import {
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  InfoLabel,
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { ArrowSyncRegular, DeleteRegular } from '@fluentui/react-icons'
import { zodResolver } from '@hookform/resolvers/zod'
import { type Format, type GenerateInput, type Placement, stageCreateSchema } from '@pakadle/shared'
import { type ReactElement, useState } from 'react'
import { useForm } from 'react-hook-form'
import { errorMessage } from '../../api/client'
import { useSession } from '../auth/session'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { settings } from '../../settings'
import { vocabulary } from '../../vocabulary'
import { FormInput } from '../../components/FormFields'
import { ConfirmDialog } from '../../components/ConfirmDialog'

const useStyles = makeStyles({
  hint: {
    color: tokens.colorNeutralForeground3,
  },
  options: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: tokens.spacingHorizontalM,
  },
})

// On a phone the labels would crowd out the stage tabs, so there they are icons with a tooltip.
function TabRowButton({
  label,
  description,
  icon,
  onClick,
}: {
  label: string
  description: string
  icon: ReactElement
  onClick: () => void
}) {
  const isNarrow = useMediaQuery(`(max-width: ${settings.narrowBreakpoint}px)`)
  if (isNarrow) {
    return (
      <Tooltip content={description} relationship="label">
        <Button appearance="subtle" size="small" icon={icon} onClick={onClick} />
      </Tooltip>
    )
  }
  return (
    <Tooltip content={description} relationship="description">
      <Button appearance="subtle" size="small" icon={icon} onClick={onClick}>
        {label}
      </Button>
    </Tooltip>
  )
}

function defaults(format: Format | undefined): Record<string, string> {
  return Object.fromEntries((format?.options ?? []).map((option) => [option.key, String(option.default)]))
}

export interface GenerateButtonProps {
  hasStages: boolean
  compact?: boolean
  label?: string
  onGenerate: (request: GenerateInput) => Promise<void>
}

export function GenerateButton({ hasStages, compact = false, label: customLabel, onGenerate }: GenerateButtonProps) {
  const styles = useStyles()
  const { formats, placements } = useSession().meta
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formatId, setFormatId] = useState(formats[0]?.id ?? '')
  const [placementId, setPlacementId] = useState<Placement>(placements[0]?.id ?? 'entry_order')
  const [options, setOptions] = useState<Record<string, string>>(() => defaults(formats[0]))
  const format = formats.find((candidate) => candidate.id === formatId)
  const placement = placements.find((candidate) => candidate.id === placementId)
  const label = customLabel ?? (hasStages ? `Regenerate ${vocabulary.stage.many}` : `Generate ${vocabulary.stage.many}`)

  const confirm = async () => {
    setBusy(true)
    try {
      await onGenerate({
        format: formatId,
        placement: placementId,
        options: Object.fromEntries(Object.entries(options).map(([key, value]) => [key, Number(value)])),
      })
      setOpen(false)
    } catch {
      return
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {compact ? (
        <TabRowButton
          label="Regenerate"
          description={label}
          icon={<ArrowSyncRegular />}
          onClick={() => setOpen(true)}
        />
      ) : (
        <Button appearance="primary" icon={<ArrowSyncRegular />} onClick={() => setOpen(true)}>
          {label}
        </Button>
      )}
      <ConfirmDialog
        open={open}
        title={hasStages ? `Regenerate ${vocabulary.stage.many}` : `Generate ${vocabulary.stage.many}`}
        confirmLabel={hasStages ? 'Regenerate' : 'Generate'}
        busy={busy}
        confirmDisabled={!format}
        onConfirm={() => void confirm()}
        onClose={() => setOpen(false)}
      >
        <Field label="Format">
          <Dropdown
            value={format?.label ?? ''}
            selectedOptions={[formatId]}
            disabled={busy}
            onOptionSelect={(_, data) => {
              const next = formats.find((candidate) => candidate.id === data.optionValue)
              if (next) {
                setFormatId(next.id)
                setOptions(defaults(next))
              }
            }}
          >
            {formats.map((candidate) => (
              <Option key={candidate.id} value={candidate.id}>
                {candidate.label}
              </Option>
            ))}
          </Dropdown>
        </Field>
        {format && <Caption1 className={styles.hint}>{format.description}</Caption1>}
        {format && format.options.length > 0 && (
          <div className={styles.options}>
            {format.options.map((option) => (
              <Field key={option.key} label={{ children: <InfoLabel info={option.help}>{option.label}</InfoLabel> }}>
                <Input
                  type="number"
                  min={option.min}
                  max={option.max}
                  value={options[option.key] ?? ''}
                  disabled={busy}
                  onChange={(_, data) => setOptions((current) => ({ ...current, [option.key]: data.value }))}
                />
              </Field>
            ))}
          </div>
        )}
        <Field label="Placement">
          <Dropdown
            value={placement?.label ?? ''}
            selectedOptions={[placementId]}
            disabled={busy}
            onOptionSelect={(_, data) => {
              const next = placements.find((candidate) => candidate.id === data.optionValue)
              if (next) {
                setPlacementId(next.id)
              }
            }}
          >
            {placements.map((candidate) => (
              <Option key={candidate.id} value={candidate.id}>
                {candidate.label}
              </Option>
            ))}
          </Dropdown>
        </Field>
        {hasStages && (
          <MessageBar intent="warning">
            <MessageBarBody>
              This deletes the existing {vocabulary.stage.many} and {vocabulary.match.many}.
            </MessageBarBody>
          </MessageBar>
        )}
      </ConfirmDialog>
    </>
  )
}

export function DeleteStagesButton({ onDeleteAll }: { onDeleteAll: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const confirm = async () => {
    setBusy(true)
    try {
      await onDeleteAll()
      setOpen(false)
    } catch {
      return
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <TabRowButton
        label="Delete"
        description={`Delete all ${vocabulary.stage.many}`}
        icon={<DeleteRegular />}
        onClick={() => setOpen(true)}
      />
      <ConfirmDialog
        open={open}
        title={`Delete ${vocabulary.stage.many}`}
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void confirm()}
        onClose={() => setOpen(false)}
      >
        <MessageBar intent="warning">
          <MessageBarBody>
            All {vocabulary.stage.many} and {vocabulary.match.many} will be deleted.
          </MessageBarBody>
        </MessageBar>
      </ConfirmDialog>
    </>
  )
}

export interface NewStageDialogProps {
  open: boolean
  onCreate: (name: string) => Promise<void>
  onClose: () => void
}

export function NewStageDialog({ open, onCreate, onClose }: NewStageDialogProps) {
  const { limits } = useSession().meta
  const { control, handleSubmit, formState, reset, setError } = useForm({
    resolver: zodResolver(stageCreateSchema),
    mode: 'onChange',
    defaultValues: { name: '' },
  })
  const busy = formState.isSubmitting
  const error = formState.errors.root?.message
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      reset()
    }
  }

  const submit = handleSubmit(async ({ name }) => {
    try {
      await onCreate(name)
      onClose()
    } catch (reason) {
      setError('root', { message: errorMessage(reason) })
    }
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!data.open && !busy) {
          onClose()
        }
      }}
    >
      <DialogSurface>
        <form onSubmit={(event) => void submit(event)}>
          <DialogBody>
            <DialogTitle>New {vocabulary.stage.one}</DialogTitle>
            <DialogContent>
              <Field
                label="Name"
                required
                validationState={error !== undefined ? 'error' : 'none'}
                validationMessage={error}
              >
                <FormInput
                  control={control}
                  name="name"
                  maxLength={limits.round_name_length}
                  disabled={busy}
                  autoFocus
                />
              </Field>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" appearance="primary" disabled={busy || !formState.isValid}>
                Create
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  )
}
