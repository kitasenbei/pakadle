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
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { ArrowSyncRegular, CalendarClockRegular, CopyRegular, GlobeClockRegular } from '@fluentui/react-icons'
import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { keys, queries } from '../../api/queries'
import { availabilityUrl } from '../../links'
import { viewerTimeZone } from './availability'
import { useNotify } from '../../hooks/useNotify'
import type { Participant } from '@pakadle/shared'
import { AvailabilityGrid } from './AvailabilityGrid'
import { Note } from '../../components/Note'

const useStyles = makeStyles({
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
})

// What the organizer sees for one Discord sign-up: when they're free, in the organizer's own
// time zone, and the personal link to send them.
export function PlayerTimeDialog({ participant, onClose }: { participant: Participant | null; onClose: () => void }) {
  const styles = useStyles()
  const notify = useNotify()
  const client = useQueryClient()
  const id = participant?.id ?? 0
  const open = participant !== null
  const availabilityQuery = useQuery({ ...queries.participantAvailability(id), enabled: open })
  const linkQuery = useQuery({ ...queries.availabilityLink(id), enabled: open })
  const availability = open ? (availabilityQuery.data ?? null) : null
  const code = open ? (linkQuery.data?.code ?? null) : null
  const renewal = useMutation({
    mutationFn: () => api.availabilityLink(id, true),
    onSuccess: (link) => client.setQueryData(keys.availabilityLink(id), link),
    onError: notify.error,
  })
  const busy = renewal.isPending

  useEffect(() => {
    const failure = availabilityQuery.error ?? linkQuery.error
    if (failure) notify.error(failure)
  }, [availabilityQuery.error, linkQuery.error, notify])

  const renew = () => {
    if (participant) renewal.mutate()
  }

  const url = code ? availabilityUrl(code) : ''
  const updated = availability?.updated_at
    ? new Date(availability.updated_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : null

  return (
    <Dialog open={participant !== null} onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{participant?.name}'s availability</DialogTitle>
          <DialogContent>
            <div className={styles.content}>
              <Field
                label="Availability link"
                hint="They confirm with Discord that it's them before they can mark their hours."
              >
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
                          disabled={!url}
                          onClick={() => void navigator.clipboard.writeText(url)}
                        />
                      </Tooltip>
                      <Tooltip content="Make a new link (the current one will stop working)" relationship="label">
                        <Button
                          appearance="transparent"
                          size="small"
                          icon={<ArrowSyncRegular />}
                          disabled={busy}
                          onClick={renew}
                        />
                      </Tooltip>
                    </>
                  }
                />
              </Field>
              {availability === null ? (
                <Spinner size="small" />
              ) : updated === null ? (
                <Note icon={<CalendarClockRegular />}>They haven't marked their hours yet.</Note>
              ) : (
                <>
                  <Note icon={<GlobeClockRegular />}>
                    Updated {updated}
                    {availability.time_zone ? (
                      <>
                        {' '}
                        from <strong>{availability.time_zone}</strong>
                      </>
                    ) : null}
                    . Shown in your time zone, <strong>{viewerTimeZone()}</strong>.
                  </Note>
                  <AvailabilityGrid slots={new Set(availability.slots)} />
                </>
              )}
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>
              Close
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
