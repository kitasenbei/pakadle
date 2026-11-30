import {
  Button,
  Caption1,
  Field,
  InfoLabel,
  Input,
  Switch,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { ArrowSyncRegular, CopyRegular } from '@fluentui/react-icons'
import { useState } from 'react'
import type { RegistrationUpdateInput } from '@pakadle/shared'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { keys, queries, useAction } from '../../api/queries'
import { registrationUrl } from '../../links'
import { useNotify } from '../../hooks/useNotify'

const useStyles = makeStyles({
  card: {
    flexShrink: 0,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: tokens.spacingHorizontalL,
    padding: tokens.spacingHorizontalM,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.shadow4,
  },
  // Inside another card (an empty event): no frame of its own, controls stacked.
  embedded: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: tokens.spacingVerticalM,
    padding: 0,
    border: 'none',
    boxShadow: 'none',
    width: '100%',
    textAlign: 'left',
  },
  link: {
    flexGrow: 1,
    minWidth: '240px',
  },
  limit: {
    width: '120px',
  },
  // Stacked in an empty event's card, it lines up with the registration link.
  limitStacked: {
    width: '100%',
  },
  limitInput: {
    width: '100%',
    minWidth: 0,
  },
  muted: {
    color: tokens.colorNeutralForeground3,
  },
})

// A number that saves when the field loses focus or Enter is pressed. Empty means no limit.
function LimitField({
  label,
  help,
  saved,
  min,
  stacked,
  disabled,
  onSave,
}: {
  label: string
  help: string
  saved: number | null
  min: number
  stacked: boolean
  disabled: boolean
  onSave: (value: number | null) => void
}) {
  const styles = useStyles()
  const notify = useNotify()
  const [value, setValue] = useState('')
  const [shown, setShown] = useState<number | null | undefined>(undefined)
  if (saved !== shown) {
    setShown(saved)
    setValue(saved === null ? '' : String(saved))
  }
  const save = () => {
    const number = value.trim() === '' ? null : Number(value)
    if (number !== null && (!Number.isInteger(number) || number < min)) {
      notify.error(new Error(`The ${label.toLowerCase()} needs to be a whole number, ${min} or higher`))
      setValue(saved === null ? '' : String(saved))
      return
    }
    if (number !== saved) onSave(number)
  }
  return (
    <Field
      label={<InfoLabel info={help}>{label}</InfoLabel>}
      className={mergeClasses(styles.limit, stacked && styles.limitStacked)}
    >
      <Input
        className={styles.limitInput}
        type="number"
        min={min}
        placeholder="No limit"
        value={value}
        disabled={disabled}
        onChange={(_, data) => setValue(data.value)}
        onBlur={save}
        onKeyDown={(event) => event.key === 'Enter' && save()}
      />
    </Field>
  )
}

const OPEN_HELP =
  "Players sign up through this link with their Discord account and show up in your participant list waiting for approval. Switch on Registered for anyone you want to confirm. They don't get a Pakadle Management account."

// Discord sign-ups for one event: open or close them, share the link, cap the number of players.
export function RegistrationCard({ eventId, embedded = false }: { eventId: number; embedded?: boolean }) {
  const styles = useStyles()
  const notify = useNotify()
  const registration = useQuery(queries.registration(eventId))
  const update = useAction(
    (changes: RegistrationUpdateInput) => api.updateRegistration(eventId, changes),
    [keys.registration(eventId)],
    {
      onError: (error) => {
        notify.error(error)
        void registration.refetch()
      },
    },
  )
  const busy = update.isPending
  const current = registration.data

  const change = (changes: RegistrationUpdateInput) => update.mutate(changes)

  if (!current) return null
  const url = current.code ? registrationUrl(current.code) : null

  return (
    <div className={mergeClasses(styles.card, embedded && styles.embedded)}>
      <Switch
        checked={current.open}
        disabled={busy}
        label={<InfoLabel info={OPEN_HELP}>Open registration with Discord</InfoLabel>}
        onChange={(_, data) => change({ open: data.checked })}
      />
      {url && current.open && (
        <Field label="Registration link" className={styles.link}>
          <Input
            readOnly
            value={url}
            contentAfter={
              <>
                <Tooltip content="Copy link" relationship="label">
                  <Button
                    appearance="transparent"
                    size="small"
                    icon={<CopyRegular />}
                    onClick={() => void navigator.clipboard.writeText(url)}
                  />
                </Tooltip>
                <Tooltip content="Make a new link (the current one will stop working)" relationship="label">
                  <Button
                    appearance="transparent"
                    size="small"
                    icon={<ArrowSyncRegular />}
                    disabled={busy}
                    onClick={() => change({ new_link: true })}
                  />
                </Tooltip>
              </>
            }
          />
        </Field>
      )}
      <LimitField
        label="Player limit"
        help="How many players can be approved, which is how many the bracket takes. Sign-ups past it wait until you raise it or a spot frees up."
        saved={current.player_limit}
        min={2}
        stacked={embedded}
        disabled={busy}
        onSave={(value) => change({ player_limit: value })}
      />
      {current.open && (
        <LimitField
          label="Sign-up cap"
          help="The link stops taking sign-ups once this many people have signed up, approved or waiting, including anyone you added yourself."
          saved={current.limit}
          min={1}
          stacked={embedded}
          disabled={busy}
          onSave={(value) => change({ limit: value })}
        />
      )}
      {!embedded && current.player_limit !== null && (
        <Caption1 className={styles.muted}>
          {current.approved} of {current.player_limit} players approved
          {current.participants > current.approved && `, ${current.participants - current.approved} waiting`}
        </Caption1>
      )}
    </div>
  )
}
