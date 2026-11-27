import {
  Button,
  Caption1,
  Combobox,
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
  Option,
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { AddRegular, DeleteRegular } from '@fluentui/react-icons'
import { type FormEvent, useState } from 'react'
import { api, errorMessage } from '../api'
import { usePagedSearch } from '../hooks/usePagedSearch'
import { usePolled } from '../hooks/usePolled'
import { useSession } from '../session'
import { settings } from '../settings'
import { vocabulary } from '../vocabulary'
import { ListPager, ListSearch } from './ListControls'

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
  optionEvents: {
    display: 'block',
    color: tokens.colorNeutralForeground3,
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
  const refereeList = usePagedSearch(referees.data?.referees ?? [], (referee) => referee.name, 10)
  const suggestions = usePolled(
    () => api.getRefereeSuggestions(eventId),
    `referee-suggestions-${eventId}`,
    settings.polling.events,
  )
  const [name, setName] = useState('')
  const [added, setAdded] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    setAdded(null)
    try {
      await action()
      referees.refresh()
      suggestions.refresh()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  const known = suggestions.data?.suggestions ?? []
  const typed = name.trim().toLowerCase()
  const matching = known.filter((suggestion) => suggestion.name.toLowerCase().includes(typed))

  const add = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const result = await api.addReferee(eventId, name.trim())
      setName('')
      setAdded(result.user.name)
    })
  }

  return (
    <div className={styles.content}>
      {error !== null && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {added !== null && (
        <MessageBar intent="success">
          <MessageBarBody>
            <strong>{added}</strong> can now referee this {vocabulary.event.one}.
          </MessageBarBody>
        </MessageBar>
      )}
      <form className={styles.form} onSubmit={add}>
        <Field
          label={{ children: <InfoLabel info={vocabulary.refereeHandleHelp}>{vocabulary.handle}</InfoLabel> }}
          required
          className={styles.grow}
        >
          <Combobox
            freeform
            value={name}
            maxLength={limits.name_length}
            disabled={busy}
            autoFocus
            onChange={(event) => {
              setName(event.target.value)
            }}
            onOptionSelect={(_, data) => {
              setName(data.optionText ?? '')
            }}
          >
            {matching.map((suggestion) => (
              <Option key={suggestion.id} value={String(suggestion.id)} text={suggestion.name}>
                <span>
                  {suggestion.name}
                  <Caption1 className={styles.optionEvents}>Referees {suggestion.events.join(', ')}</Caption1>
                </span>
              </Option>
            ))}
          </Combobox>
        </Field>
        <Button type="submit" appearance="primary" icon={<AddRegular />} disabled={busy || name.trim() === ''}>
          Add {vocabulary.referee.one}
        </Button>
      </form>
      {(referees.data?.referees.length ?? 0) > 0 && (
        <ListSearch value={refereeList.search} placeholder="Search referees" onChange={refereeList.setSearch} />
      )}
      <div>
        {refereeList.visible.map((referee) => (
          <div key={referee.id} className={styles.row}>
            <span>{referee.name}</span>
            <span>
              <Tooltip content={`Remove ${referee.name}`} relationship="label">
                <Button
                  appearance="subtle"
                  icon={<DeleteRegular />}
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api.removeReferee(eventId, referee.id)
                    })
                  }
                />
              </Tooltip>
            </span>
          </div>
        ))}
      </div>
      <ListPager
        first={refereeList.first}
        shown={refereeList.visible.length}
        total={refereeList.total}
        page={refereeList.page}
        pageCount={refereeList.pageCount}
        onPage={refereeList.setPage}
      />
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
