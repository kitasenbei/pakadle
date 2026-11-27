import {
  Body1,
  Button,
  Caption1,
  MessageBar,
  MessageBarBody,
  Subtitle2,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { ArrowUndoRegular, DeleteRegular } from '@fluentui/react-icons'
import { useState } from 'react'
import { api, errorMessage } from '../api'
import { usePagedSearch } from '../hooks/usePagedSearch'
import { usePolled } from '../hooks/usePolled'
import { settings } from '../settings'
import { vocabulary } from '../vocabulary'
import { ConfirmDialog } from './ConfirmDialog'
import { ListPager, ListSearch } from './ListControls'

const useStyles = makeStyles({
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  section: {
    display: 'flex',
    flexDirection: 'column',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  what: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  detail: {
    color: tokens.colorNeutralForeground3,
  },
  empty: {
    color: tokens.colorNeutralForeground3,
    padding: `${tokens.spacingVerticalS} 0`,
  },
})

type Purging = { kind: 'event' | 'person'; id: number; name: string }

function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function deleted(by: string | null, at: string): string {
  return `Deleted ${by ? `by ${by} ` : ''}on ${when(at)}`
}

// What anyone deleted, kept until the main account restores it or deletes it for good.
export function TrashPanel() {
  const styles = useStyles()
  const events = usePolled(api.getTrashedEvents, 'trash-events', settings.polling.events)
  const people = usePolled(api.getTrashedUsers, 'trash-people', settings.polling.events)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [purging, setPurging] = useState<Purging | null>(null)

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      events.refresh()
      people.refresh()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  const trashedEvents = usePagedSearch(events.data?.events ?? [], (event) => `${event.name} ${event.owner_name}`, 10)
  const trashedPeople = usePagedSearch(people.data?.users ?? [], (person) => person.name, 10)
  const eventList = trashedEvents.visible
  const personList = trashedPeople.visible
  const search = (value: string) => {
    trashedEvents.setSearch(value)
    trashedPeople.setSearch(value)
  }

  return (
    <div className={styles.content}>
      <Body1 className={styles.detail}>
        Anything deleted ends up here, hidden from everyone but you. Restoring something brings it back exactly as it
        was.
      </Body1>
      {error !== null && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      <ListSearch value={trashedEvents.search} placeholder="Search the trash" onChange={search} />
      <div className={styles.section}>
        <Subtitle2>{vocabulary.event.Many}</Subtitle2>
        {eventList.length === 0 && <Caption1 className={styles.empty}>Nothing here.</Caption1>}
        {eventList.map((event) => (
          <div key={event.id} className={styles.row}>
            <span className={styles.what}>
              <span>{event.name}</span>
              <Caption1 className={styles.detail}>
                Owned by {event.owner_name} · {deleted(event.deleted_by_name, event.deleted_at)}
              </Caption1>
            </span>
            <Button
              icon={<ArrowUndoRegular />}
              disabled={busy}
              onClick={() => void run(() => api.restoreEvent(event.id))}
            >
              Restore
            </Button>
            <Button
              appearance="subtle"
              icon={<DeleteRegular />}
              aria-label={`Delete ${event.name} for good`}
              disabled={busy}
              onClick={() => setPurging({ kind: 'event', id: event.id, name: event.name })}
            />
          </div>
        ))}
        <ListPager
          first={trashedEvents.first}
          shown={trashedEvents.visible.length}
          total={trashedEvents.total}
          page={trashedEvents.page}
          pageCount={trashedEvents.pageCount}
          onPage={trashedEvents.setPage}
        />
      </div>
      <div className={styles.section}>
        <Subtitle2>Accounts</Subtitle2>
        {personList.length === 0 && <Caption1 className={styles.empty}>Nothing here.</Caption1>}
        {personList.map((person) => (
          <div key={person.id} className={styles.row}>
            <span className={styles.what}>
              <span>{person.name}</span>
              <Caption1 className={styles.detail}>{deleted(person.deleted_by_name, person.deleted_at)}</Caption1>
            </span>
            <Button
              icon={<ArrowUndoRegular />}
              disabled={busy}
              onClick={() => void run(() => api.restoreUser(person.id))}
            >
              Restore
            </Button>
            <Button
              appearance="subtle"
              icon={<DeleteRegular />}
              aria-label={`Delete ${person.name} for good`}
              disabled={busy}
              onClick={() => setPurging({ kind: 'person', id: person.id, name: person.name })}
            />
          </div>
        ))}
        <ListPager
          first={trashedPeople.first}
          shown={trashedPeople.visible.length}
          total={trashedPeople.total}
          page={trashedPeople.page}
          pageCount={trashedPeople.pageCount}
          onPage={trashedPeople.setPage}
        />
      </div>
      <ConfirmDialog
        open={purging !== null}
        title={`Delete ${purging?.name ?? ''} for good?`}
        confirmLabel="Delete for good"
        busy={busy}
        onConfirm={() => {
          const target = purging
          setPurging(null)
          if (target) {
            void run(() => (target.kind === 'event' ? api.purgeEvent(target.id) : api.purgeUser(target.id)))
          }
        }}
        onClose={() => setPurging(null)}
      >
        {purging?.kind === 'event'
          ? `This permanently deletes it along with all of its ${vocabulary.participant.many}, ${vocabulary.stage.many} and ${vocabulary.match.many}, and it can't be undone.`
          : `This permanently deletes the account and frees up its handle for someone else, and it can't be undone.`}
      </ConfirmDialog>
    </div>
  )
}
