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
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { AddRegular, DeleteRegular, KeyResetRegular } from '@fluentui/react-icons'
import { type FormEvent, useState } from 'react'
import { api, errorMessage } from '../api'
import { usePolled } from '../hooks/usePolled'
import { useSession } from '../session'
import { settings } from '../settings'
import { vocabulary } from '../vocabulary'
import { type IssuedAccess, TokenNotice } from './TokenNotice'

const useStyles = makeStyles({
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  form: {
    display: 'flex',
    alignItems: 'flex-end',
    gap: tokens.spacingHorizontalM,
  },
  grow: {
    flexGrow: 1,
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: `${tokens.spacingVerticalXS} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
})

function Referees({ eventId }: { eventId: number }) {
  const styles = useStyles()
  const { limits } = useSession().meta
  const referees = usePolled(() => api.getReferees(eventId), `referees-${eventId}`, settings.polling.events)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [issued, setIssued] = useState<IssuedAccess | null>(null)

  const run = async (action: () => Promise<IssuedAccess | null>) => {
    setBusy(true)
    setError(null)
    try {
      const result = await action()
      if (result) {
        setIssued(result)
      }
      referees.refresh()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  const add = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const result = await api.addReferee(eventId, name.trim())
      setName('')
      return result
    })
  }

  return (
    <div className={styles.content}>
      {error !== null && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {issued !== null && <TokenNotice issued={issued} />}
      <form className={styles.form} onSubmit={add}>
        <Field label="Name" required className={styles.grow}>
          <Input
            value={name}
            maxLength={limits.name_length}
            disabled={busy}
            autoFocus
            onChange={(_, data) => setName(data.value)}
          />
        </Field>
        <Button type="submit" appearance="primary" icon={<AddRegular />} disabled={busy || name.trim() === ''}>
          Add {vocabulary.referee.one}
        </Button>
      </form>
      <div>
        {(referees.data?.referees ?? []).map((referee) => (
          <div key={referee.id} className={styles.row}>
            <span>{referee.name}</span>
            <span>
              <Tooltip content="Issue a new token" relationship="label">
                <Button
                  appearance="subtle"
                  icon={<KeyResetRegular />}
                  disabled={busy}
                  onClick={() => void run(() => api.reissueRefereeToken(eventId, referee.id))}
                />
              </Tooltip>
              <Tooltip content={`Remove ${referee.name}`} relationship="label">
                <Button
                  appearance="subtle"
                  icon={<DeleteRegular />}
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api.removeReferee(eventId, referee.id)
                      return null
                    })
                  }
                />
              </Tooltip>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export interface RefereesDialogProps {
  open: boolean
  eventId: number
  onClose: () => void
}

export function RefereesDialog({ open, eventId, onClose }: RefereesDialogProps) {
  const [wasOpen, setWasOpen] = useState(open)
  const [openCount, setOpenCount] = useState(0)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setOpenCount((total) => total + 1)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!data.open) {
          onClose()
        }
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{vocabulary.referee.Many}</DialogTitle>
          <DialogContent>{openCount > 0 && <Referees key={openCount} eventId={eventId} />}</DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>
              Done
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
