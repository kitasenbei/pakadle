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
  Textarea,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { type FormEvent, useState } from 'react'
import { errorMessage } from '../api'
import { useEventCan, useSession } from '../session'
import type { Match, MatchCreate, MatchDraft, MatchPatch, MatchStatus, Participant } from '../types'
import { ordinal, vocabulary } from '../vocabulary'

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
  const [form, setForm] = useState<FormState>(() => initialState(target))
  const [error, setError] = useState<string | null>(null)
  const [sideText, setSideText] = useState(() => String(form.sides.length))
  const existing = 'id' in target ? target : null

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [field]: value }))
    setError(null)
  }
  const setSide = (index: number, change: Partial<SideState>) => {
    set(
      'sides',
      form.sides.map((side, position) => (position === index ? { ...side, ...change } : side)),
    )
  }
  const setSideCount = (value: string) => {
    setSideText(value)
    const wanted = Number(value)
    if (!Number.isInteger(wanted) || wanted < 1 || wanted > limits.slots_per_match) {
      return
    }
    const sides = form.sides.slice(0, wanted)
    while (sides.length < wanted) {
      sides.push({ ...EMPTY_SIDE })
    }
    set('sides', sides)
  }

  const showsForfeit = form.match_status === 'forfeit' || form.match_status === 'cancelled'
  const marksForfeits = existing !== null && form.match_status === 'forfeit'
  const nameOf = (id: string) => participants.find((participant) => String(participant.id) === id)?.name

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    onSavingChange(true)
    setError(null)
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
      setError(errorMessage(reason))
      onSavingChange(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <DialogBody>
        <DialogTitle>
          {'id' in target ? `Edit ${vocabulary.match.one}` : `New ${vocabulary.match.one} in ${target.stage_name}`}
        </DialogTitle>
        <DialogContent>
          <div className={styles.form}>
            {error !== null && (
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
                onBlur={() => setSideText(String(form.sides.length))}
              />
            </Field>
            {existing ? (
              <Field label="Status">
                <Dropdown
                  className={styles.fill}
                  value={vocabulary.statuses[form.match_status]}
                  selectedOptions={[form.match_status]}
                  disabled={saving}
                  onOptionSelect={(_, data) => {
                    if (data.optionValue) {
                      set('match_status', data.optionValue as MatchStatus)
                    }
                  }}
                >
                  {(Object.keys(vocabulary.statuses) as MatchStatus[]).map((status) => (
                    <Option key={status} value={status}>
                      {vocabulary.statuses[status]}
                    </Option>
                  ))}
                </Dropdown>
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
              {form.sides.map((side, index) => (
                <SideFields
                  key={index}
                  index={index}
                  side={side}
                  sideCount={form.sides.length}
                  participants={participants}
                  selectedName={nameOf(side.participant_id)}
                  showsResult={existing !== null}
                  canRestructure={canRestructure}
                  marksForfeits={marksForfeits}
                  disabled={saving}
                  onChange={(change) => setSide(index, change)}
                />
              ))}
            </div>
            <Field label="Round">
              <Input
                value={form.round_name}
                maxLength={limits.round_name_length}
                disabled={saving}
                onChange={(_, data) => set('round_name', data.value)}
              />
            </Field>
            <Field label="Scheduled time">
              <Input
                type="datetime-local"
                value={form.scheduled_time}
                disabled={saving}
                onChange={(_, data) => set('scheduled_time', data.value)}
              />
            </Field>
            <Field label={vocabulary.referee.One}>
              <Input
                value={form.referee_name}
                maxLength={limits.name_length}
                disabled={saving}
                onChange={(_, data) => set('referee_name', data.value)}
              />
            </Field>
            {existing && (
              <Field label={`${vocabulary.match.One} link`}>
                <Input
                  value={form.match_link}
                  maxLength={limits.link_length}
                  disabled={saving}
                  onChange={(_, data) => set('match_link', data.value)}
                />
              </Field>
            )}
            {existing && showsForfeit && (
              <Field label="Reason" className={styles.wide}>
                <Textarea
                  value={form.forfeit_reason}
                  maxLength={limits.description_length}
                  disabled={saving}
                  onChange={(_, data) => set('forfeit_reason', data.value)}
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
            disabled={saving || (existing === null && form.sides.every((side) => side.participant_id === NONE))}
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
  side: SideState
  sideCount: number
  participants: Participant[]
  selectedName: string | undefined
  showsResult: boolean
  canRestructure: boolean
  marksForfeits: boolean
  disabled: boolean
  onChange: (change: Partial<SideState>) => void
}

function SideFields({
  index,
  side,
  sideCount,
  participants,
  selectedName,
  showsResult,
  canRestructure,
  marksForfeits,
  disabled,
  onChange,
}: SideFieldsProps) {
  const styles = useStyles()
  const label = `${vocabulary.side.One} ${index + 1}`
  return (
    <>
      <Dropdown
        className={styles.fill}
        aria-label={`${label} ${vocabulary.participant.one}`}
        placeholder={label}
        value={selectedName ?? ''}
        selectedOptions={[side.participant_id]}
        disabled={disabled || !canRestructure}
        onOptionSelect={(_, data) => onChange({ participant_id: data.optionValue ?? NONE })}
      >
        <Option value={NONE}>{vocabulary.unassigned}</Option>
        {participants.map((participant) => (
          <Option key={participant.id} value={String(participant.id)}>
            {participant.name}
          </Option>
        ))}
      </Dropdown>
      {showsResult && (
        <Input
          className={styles.fill}
          type="number"
          step="any"
          aria-label={`${label} score`}
          value={side.score}
          disabled={disabled}
          onChange={(_, data) => onChange({ score: data.value })}
        />
      )}
      {showsResult && (
        <Dropdown
          className={styles.fill}
          aria-label={`${label} placing`}
          value={side.placing === NONE ? 'Not placed' : ordinal(Number(side.placing))}
          selectedOptions={[side.placing]}
          disabled={disabled}
          onOptionSelect={(_, data) => onChange({ placing: data.optionValue ?? NONE })}
        >
          <Option value={NONE}>Not placed</Option>
          {Array.from({ length: sideCount }, (_, placing) => (
            <Option key={placing} value={String(placing + 1)}>
              {ordinal(placing + 1)}
            </Option>
          ))}
        </Dropdown>
      )}
      {marksForfeits && (
        <Checkbox
          aria-label={`${label} forfeited`}
          checked={side.forfeited}
          disabled={disabled}
          onChange={(_, data) => onChange({ forfeited: data.checked === true })}
        />
      )}
    </>
  )
}

export interface MatchEditDialogProps {
  target: Match | MatchDraft | null
  participants: Participant[]
  onSave: (matchId: number, data: MatchPatch) => Promise<void>
  onCreate: (stageId: number, data: MatchCreate) => Promise<void>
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
