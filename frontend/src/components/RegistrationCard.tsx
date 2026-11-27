import {
  Button,
  Caption1,
  Field,
  InfoLabel,
  Input,
  Switch,
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { ArrowSyncRegular, CopyRegular } from '@fluentui/react-icons'
import { useEffect, useState } from 'react'
import { api, registrationUrl } from '../api'
import { useNotify } from '../hooks/useNotify'
import { usePolled } from '../hooks/usePolled'
import { settings } from '../settings'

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
  link: {
    flexGrow: 1,
    minWidth: '240px',
  },
  limit: {
    width: '120px',
  },
  limitInput: {
    width: '100%',
    minWidth: 0,
  },
  muted: {
    color: tokens.colorNeutralForeground3,
  },
})

const OPEN_HELP =
  "Players register themselves through the link with their Discord account. They're added as participants waiting for your approval: switch on Registered to confirm them. No account is made for them."

// Discord sign-ups for one event: open or close them, share the link, cap the number of players.
export function RegistrationCard({ eventId }: { eventId: number }) {
  const styles = useStyles()
  const notify = useNotify()
  const registration = usePolled(
    () => api.getRegistration(eventId),
    `registration-${eventId}`,
    settings.polling.participants,
  )
  const [limit, setLimit] = useState('')
  const [busy, setBusy] = useState(false)
  const current = registration.data

  useEffect(() => {
    setLimit(current?.limit === null || current?.limit === undefined ? '' : String(current.limit))
  }, [current?.limit])

  const change = (changes: Parameters<typeof api.updateRegistration>[1]) => {
    setBusy(true)
    api
      .updateRegistration(eventId, changes)
      .catch(notify.error)
      .finally(() => {
        setBusy(false)
        registration.refresh()
      })
  }

  const saveLimit = () => {
    const value = limit.trim() === '' ? null : Number(limit)
    if (value !== null && (!Number.isInteger(value) || value < 1)) {
      notify.error(new Error('The player limit is a whole number of 1 or more'))
      return
    }
    if (value !== (current?.limit ?? null)) change({ limit: value })
  }

  if (!current) return null
  const url = current.code ? registrationUrl(current.code) : null

  return (
    <div className={styles.card}>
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
                <Tooltip content="New link (the current one stops working)" relationship="label">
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
      {current.open && (
        <Field
          label={
            <InfoLabel info="Registration stops when the event has this many participants, counting the ones you added yourself. Leave empty for no limit.">
              Player limit
            </InfoLabel>
          }
          className={styles.limit}
        >
          <Input
            className={styles.limitInput}
            type="number"
            min={1}
            placeholder="No limit"
            value={limit}
            disabled={busy}
            onChange={(_, data) => setLimit(data.value)}
            onBlur={saveLimit}
            onKeyDown={(event) => event.key === 'Enter' && saveLimit()}
          />
        </Field>
      )}
      {current.open && current.limit !== null && (
        <Caption1 className={styles.muted}>
          {current.participants} of {current.limit} spots taken
        </Caption1>
      )}
    </div>
  )
}
