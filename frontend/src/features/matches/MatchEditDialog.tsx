import {
  Button,
  Caption1,
  Checkbox,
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
  Spinner,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { useState } from 'react'
import { type Control, Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { errorMessage } from '../../api/client'
import { useEventCan, useSession } from '../auth/session'
import type { Match, MatchCreateInput, MatchPatchInput, MatchStatus, Participant } from '@pakadle/shared'
import { ordinal, vocabulary } from '../../vocabulary'
import { FormInput, FormTextarea } from '../../components/FormFields'

export interface MatchDraft {
  stage_id: number
  stage_name: string
}

const useStyles = makeStyles({
  form: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: tokens.spacingVerticalM,
    columnGap: tokens.spacingHorizontalM,
    '@media (max-width: 480px)': {
      gridTemplateColumns: '1fr',
    },
  },
  wide: {
    gridColumn: '1 / -1',
  },
  sides: {
    gridColumn: '1 / -1',
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) 96px 112px',
    alignItems: 'center',
    gap: tokens.spacingVerticalS,
    columnGap: tokens.spacingHorizontalS,
  },
  sidesWithForfeit: {
    gridTemplateColumns: 'minmax(0, 1fr) 96px 112px auto',
  },
  sidesCreate: {
    gridTemplateColumns: 'minmax(0, 1fr)',
  },
  columnLabel: {
    color: tokens.colorNeutralForeground3,
  },
  fill: {
    minWidth: 0,
    width: '100%',
  },
})

interface SideState {
  participant_id: string
  score: string
  placing: string
  forfeited: boolean
}

interface FormState {
  sides: SideState[]
  match_status: MatchStatus
  scheduled_time: string
  round_name: string
  referee_name: string
  match_link: string
  forfeit_reason: string
}

const NONE = ''
const EMPTY_SIDE: SideState = { participant_id: NONE, score: '', placing: NONE, forfeited: false }

function toLocalInput(iso: string): string {
  const date = new Date(iso)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function initialState(target: Match | MatchDraft): FormState {
  const match = 'id' in target ? target : null
  return {
    sides: match
      ? match.slots.map((slot) => ({
          participant_id: slot.participant_id !== null ? String(slot.participant_id) : NONE,
          score: slot.score !== null ? String(slot.score) : '',
          placing: slot.placing !== null ? String(slot.placing) : NONE,
          forfeited: slot.forfeited,
        }))
      : [{ ...EMPTY_SIDE }, { ...EMPTY_SIDE }],
    match_status: match?.match_status ?? 'scheduled',
    scheduled_time: match?.scheduled_time ? toLocalInput(match.scheduled_time) : '',
    round_name: match?.round_name ?? '',
    referee_name: match?.referee_name ?? '',
    match_link: match?.match_link ?? '',
    forfeit_reason: match?.forfeit_reason ?? '',
  }
}

const idOrNull = (value: string): number | null => (value === NONE ? null : Number(value))
const numberOrNull = (value: string): number | null => (value.trim() === '' ? null : Number(value))
const textOrNull = (value: string): string | null => (value.trim() === '' ? null : value.trim())
const timeOrNull = (value: string): string | null => (value === '' ? null : new Date(value).toISOString())

interface MatchEditFormProps extends Omit<MatchEditDialogProps, 'target'> {
  target: Match | MatchDraft
  saving: boolean
  onSavingChange: (saving: boolean) => void
}

function MatchEditForm({
  target,
  participants,
  saving,
  onSavingChange,
  onSave,
  onCreate,
  onClose,
}: MatchEditFormProps) {
  const styles = useStyles()
  const { limits } = useSession().meta
  const canRestructure = useEventCan()('stages.manage')
  const { control, handleSubmit, formState, setError } = useForm<FormState>({
    defaultValues: initialState(target),
  })
  const { fields, replace } = useFieldArray({ control, name: 'sides' })
  const sides = useWatch({ control, name: 'sides' })
  const status = useWatch({ control, name: 'match_status' })
  const [sideText, setSideText] = useState(() => String(sides.length))
  const existing = 'id' in target ? target : null
  const error = formState.errors.root?.message

  const setSideCount = (value: string) => {
    setSideText(value)
    const wanted = Number(value)
    if (!Number.isInteger(wanted) || wanted < 1 || wanted > limits.slots_per_match) {
      return
    }
    const next = sides.slice(0, wanted)
    while (next.length < wanted) {
      next.push({ ...EMPTY_SIDE })
    }
    replace(next)
  }

  const showsForfeit = status === 'forfeit' || status === 'cancelled'
  const marksForfeits = existing !== null && status === 'forfeit'

  const submit = handleSubmit(async (form) => {
    onSavingChange(true)
    try {
      if (existing) {
        await onSave(existing.id, {
          round_name: textOrNull(form.round_name),
          match_status: form.match_status,
          scheduled_time: timeOrNull(form.scheduled_time),
          match_link: textOrNull(form.match_link),
          referee_name: textOrNull(form.referee_name),
          forfeit_reason: showsForfeit ? textOrNull(form.forfeit_reason) : null,
          slot_count: form.sides.length,
          slots: form.sides.map((side, slot) => ({
            slot,
            participant_id: idOrNull(side.participant_id),
            score: numberOrNull(side.score),
            placing: idOrNull(side.placing),
            forfeited: marksForfeits && side.forfeited,
          })),
        })
      } else {
        await onCreate(target.stage_id, {
          round_name: textOrNull(form.round_name),
          slot_count: form.sides.length,
          participant_ids: form.sides.map((side) => idOrNull(side.participant_id)),
          scheduled_time: timeOrNull(form.scheduled_time),
          referee_name: textOrNull(form.referee_name),
        })
      }
      onSavingChange(false)
      onClose()
    } catch (reason) {
      setError('root', { message: errorMessage(reason) })
      onSavingChange(false)
    }
  })

  return (
    <form onSubmit={(event) => void submit(event)}>
      <DialogBody>
        <DialogTitle>
          {'id' in target ? `Edit ${vocabulary.match.one}` : `New ${vocabulary.match.one} in ${target.stage_name}`}
        </DialogTitle>
        <DialogContent>
          <div className={styles.form}>
            {error !== undefined && (
              <MessageBar intent="error" className={styles.wide}>
                <MessageBarBody>{error}</MessageBarBody>
              </MessageBar>
            )}
            <Field label={{ children: <InfoLabel info={vocabulary.sideHelp}>{vocabulary.side.Many}</InfoLabel> }}>
              <Input
                type="number"
                min={1}
                max={limits.slots_per_match}
                value={sideText}
                disabled={saving || !canRestructure}
                onChange={(_, data) => setSideCount(data.value)}
                onBlur={() => setSideText(String(sides.length))}
              />
            </Field>
            {existing ? (
              <Field label="Status">
                <Controller
                  control={control}
                  name="match_status"
                  render={({ field }) => (
                    <Dropdown
                      className={styles.fill}
                      value={vocabulary.statuses[field.value]}
                      selectedOptions={[field.value]}
                      disabled={saving}
                      onOptionSelect={(_, data) => {
                        if (data.optionValue) {
                          field.onChange(data.optionValue)
                        }
                      }}
                    >
                      {(Object.keys(vocabulary.statuses) as MatchStatus[]).map((option) => (
                        <Option key={option} value={option}>
                          {vocabulary.statuses[option]}
                        </Option>
                      ))}
                    </Dropdown>
                  )}
                />
              </Field>
            ) : (
              <span />
            )}
            <div
              className={mergeClasses(
                styles.sides,
                existing === null && styles.sidesCreate,
                marksForfeits && styles.sidesWithForfeit,
              )}
              role="group"
              aria-label={vocabulary.side.Many}
            >
              {existing && <Caption1 className={styles.columnLabel}>{vocabulary.participant.One}</Caption1>}
              {existing && <Caption1 className={styles.columnLabel}>Score</Caption1>}
              {existing && <Caption1 className={styles.columnLabel}>Placing</Caption1>}
              {marksForfeits && <Caption1 className={styles.columnLabel}>Forfeit</Caption1>}
              {fields.map((field, index) => (
                <SideFields
                  key={field.id}
                  index={index}
                  control={control}
                  sideCount={sides.length}
                  participants={participants}
                  showsResult={existing !== null}
                  canRestructure={canRestructure}
                  marksForfeits={marksForfeits}
                  disabled={saving}
                />
              ))}
            </div>
            <Field label="Round">
              <FormInput control={control} name="round_name" maxLength={limits.round_name_length} disabled={saving} />
            </Field>
            <Field label="Scheduled time">
              <FormInput control={control} name="scheduled_time" type="datetime-local" disabled={saving} />
            </Field>
            <Field label={vocabulary.referee.One}>
              <FormInput control={control} name="referee_name" maxLength={limits.name_length} disabled={saving} />
            </Field>
            {existing && (
              <Field label={`${vocabulary.match.One} link`}>
                <FormInput control={control} name="match_link" maxLength={limits.link_length} disabled={saving} />
              </Field>
            )}
            {existing && showsForfeit && (
              <Field label="Reason" className={styles.wide}>
                <FormTextarea
                  control={control}
                  name="forfeit_reason"
                  maxLength={limits.description_length}
                  disabled={saving}
                />
              </Field>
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
            disabled={saving || (existing === null && sides.every((side) => side.participant_id === NONE))}
            icon={saving ? <Spinner size="tiny" /> : undefined}
          >
            {existing ? 'Save' : 'Create'}
          </Button>
        </DialogActions>
      </DialogBody>
    </form>
  )
}

interface SideFieldsProps {
  index: number
  control: Control<FormState>
  sideCount: number
  participants: Participant[]
  showsResult: boolean
  canRestructure: boolean
  marksForfeits: boolean
  disabled: boolean
}

function SideFields({
  index,
  control,
  sideCount,
  participants,
  showsResult,
  canRestructure,
  marksForfeits,
  disabled,
}: SideFieldsProps) {
  const styles = useStyles()
  const label = `${vocabulary.side.One} ${index + 1}`
  const nameOf = (id: string) => participants.find((participant) => String(participant.id) === id)?.name
  return (
    <>
      <Controller
        control={control}
        name={`sides.${index}.participant_id`}
        render={({ field }) => (
          <Dropdown
            className={styles.fill}
            aria-label={`${label} ${vocabulary.participant.one}`}
            placeholder={label}
            value={nameOf(field.value) ?? ''}
            selectedOptions={[field.value]}
            disabled={disabled || !canRestructure}
            onOptionSelect={(_, data) => field.onChange(data.optionValue ?? NONE)}
          >
            <Option value={NONE}>{vocabulary.unassigned}</Option>
            {participants.map((participant) => (
              <Option key={participant.id} value={String(participant.id)}>
                {participant.name}
              </Option>
            ))}
          </Dropdown>
        )}
      />
      {showsResult && (
        <Controller
          control={control}
          name={`sides.${index}.score`}
          render={({ field }) => (
            <Input
              className={styles.fill}
              type="number"
              step="any"
              aria-label={`${label} score`}
              value={field.value}
              disabled={disabled}
              onChange={(_, data) => field.onChange(data.value)}
            />
          )}
        />
      )}
      {showsResult && (
        <Controller
          control={control}
          name={`sides.${index}.placing`}
          render={({ field }) => (
            <Dropdown
              className={styles.fill}
              aria-label={`${label} placing`}
              value={field.value === NONE ? 'Not placed' : ordinal(Number(field.value))}
              selectedOptions={[field.value]}
              disabled={disabled}
              onOptionSelect={(_, data) => field.onChange(data.optionValue ?? NONE)}
            >
              <Option value={NONE}>Not placed</Option>
              {Array.from({ length: sideCount }, (_, placing) => (
                <Option key={placing} value={String(placing + 1)}>
                  {ordinal(placing + 1)}
                </Option>
              ))}
            </Dropdown>
          )}
        />
      )}
      {marksForfeits && (
        <Controller
          control={control}
          name={`sides.${index}.forfeited`}
          render={({ field }) => (
            <Checkbox
              aria-label={`${label} forfeited`}
              checked={field.value}
              disabled={disabled}
              onChange={(_, data) => field.onChange(data.checked === true)}
            />
          )}
        />
      )}
    </>
  )
}

export interface MatchEditDialogProps {
  target: Match | MatchDraft | null
  participants: Participant[]
  onSave: (matchId: number, data: MatchPatchInput) => Promise<void>
  onCreate: (stageId: number, data: MatchCreateInput) => Promise<void>
  onClose: () => void
}

export function MatchEditDialog({ target, ...formProps }: MatchEditDialogProps) {
  const [saving, setSaving] = useState(false)
  const [previous, setPrevious] = useState(target)
  const [shown, setShown] = useState(target)
  const [openCount, setOpenCount] = useState(0)
  if (target !== previous) {
    setPrevious(target)
    if (target !== null) {
      setShown(target)
      setOpenCount((total) => total + 1)
    }
  }

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(_, data) => {
        if (!data.open && !saving) {
          formProps.onClose()
        }
      }}
    >
      <DialogSurface>
        {shown !== null && (
          <MatchEditForm key={openCount} target={shown} saving={saving} onSavingChange={setSaving} {...formProps} />
        )}
      </DialogSurface>
    </Dialog>
  )
}
