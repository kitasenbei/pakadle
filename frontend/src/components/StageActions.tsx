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
import { type FormEvent, useState } from 'react'
import { errorMessage } from '../api'
import { useSession } from '../session'
import type { Format, GenerateRequest } from '../types'
import { vocabulary } from '../vocabulary'
import { ConfirmDialog } from './ConfirmDialog'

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

function defaults(format: Format | undefined): Record<string, string> {
  return Object.fromEntries((format?.options ?? []).map((option) => [option.key, String(option.default)]))
}

export interface GenerateButtonProps {
  hasStages: boolean
  compact?: boolean
  label?: string
  onGenerate: (request: GenerateRequest) => Promise<void>
}

export function GenerateButton({ hasStages, compact = false, label: customLabel, onGenerate }: GenerateButtonProps) {
  const styles = useStyles()
  const { formats, placements } = useSession().meta
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formatId, setFormatId] = useState(formats[0]?.id ?? '')
  const [placementId, setPlacementId] = useState(placements[0]?.id ?? '')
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
        <Tooltip content={label} relationship="label">
          <Button appearance="subtle" size="small" icon={<ArrowSyncRegular />} onClick={() => setOpen(true)} />
        </Tooltip>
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
            onOptionSelect={(_, data) => setPlacementId(data.optionValue ?? placementId)}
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
      <Tooltip content={`Delete all ${vocabulary.stage.many}`} relationship="label">
        <Button appearance="subtle" size="small" icon={<DeleteRegular />} onClick={() => setOpen(true)} />
      </Tooltip>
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
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setName('')
      setError(null)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onCreate(name.trim())
      onClose()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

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
        <form onSubmit={submit}>
          <DialogBody>
            <DialogTitle>New {vocabulary.stage.one}</DialogTitle>
            <DialogContent>
              <Field
                label="Name"
                required
                validationState={error !== null ? 'error' : 'none'}
                validationMessage={error ?? undefined}
              >
                <Input
                  value={name}
                  maxLength={limits.round_name_length}
                  disabled={busy}
                  autoFocus
                  onChange={(_, data) => setName(data.value)}
                />
              </Field>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" appearance="primary" disabled={busy || name.trim() === ''}>
                Create
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  )
}
