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
import { type FormEvent, type ReactNode, useEffect, useState } from 'react'
import { type RefereeSuggestion, api, errorMessage } from '../api'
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
  listNote: {
    display: 'block',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    color: tokens.colorNeutralForeground3,
  },
  listFooter: {
    display: 'flex',
    justifyContent: 'center',
    padding: tokens.spacingVerticalXS,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  allList: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: `${tokens.spacingVerticalXS} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
})

const SUGGESTED = 8
const ALL_PAGE_SIZE = 10

// One page of referee suggestions from the server; asks again when the search, page or version changes.
function useSuggestions(eventId: number, search: string, page: number, limit: number, version: number) {
  const [result, setResult] = useState<{ suggestions: RefereeSuggestion[]; total: number } | null>(null)
  useEffect(() => {
    let live = true
    api
      .getRefereeSuggestions(eventId, { search, page, limit })
      .then((answer) => live && setResult(answer))
      .catch(() => live && setResult({ suggestions: [], total: 0 }))
    return () => {
      live = false
    }
  }, [eventId, search, page, limit, version])
  return result
}

function RefereesOf({ suggestion }: { suggestion: RefereeSuggestion }) {
  const others = suggestion.event_count - 1
  return (
    <>
      Referees <strong>{suggestion.latest_event}</strong>
      {others > 0 && ` and ${others} more`}
    </>
  )
}

// Everyone who referees your other events, with search and pages, to add from directly.
function AllReferees({
  eventId,
  version,
  busy,
  onAdd,
  onClose,
}: {
  eventId: number
  version: number
  busy: boolean
  onAdd: (name: string) => void
  onClose: () => void
}) {
  const styles = useStyles()
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const result = useSuggestions(eventId, search, page, ALL_PAGE_SIZE, version)
  const total = result?.total ?? 0
  const shown = result?.suggestions ?? []
  const pageCount = Math.max(1, Math.ceil(total / ALL_PAGE_SIZE))
  if (result && page > 0 && page >= pageCount) setPage(pageCount - 1)

  return (
    <Dialog open onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Possible {vocabulary.referee.many}</DialogTitle>
          <DialogContent className={styles.allList}>
            <ListSearch
              value={text}
              placeholder={`Search ${vocabulary.referee.many}`}
              onChange={(value) => {
                setText(value)
                if (value === '') {
                  setSearch('')
                  setPage(0)
                }
              }}
              onSubmit={() => {
                setSearch(text.trim())
                setPage(0)
              }}
            />
            {result && shown.length === 0 && (
              <Caption1 className={styles.listNote}>
                {search === '' ? (
                  `Nobody referees your other ${vocabulary.event.many} yet.`
                ) : (
                  <>
                    Nobody matches <strong>{search}</strong>.
                  </>
                )}
              </Caption1>
            )}
            <div>
              {shown.map((suggestion) => (
                <div key={suggestion.id} className={styles.row}>
                  <span>
                    {suggestion.name}
                    <Caption1 className={styles.optionEvents}>
                      <RefereesOf suggestion={suggestion} />
                    </Caption1>
                  </span>
                  <Button size="small" icon={<AddRegular />} disabled={busy} onClick={() => onAdd(suggestion.name)}>
                    Add
                  </Button>
                </div>
              ))}
            </div>
            <ListPager
              first={page * ALL_PAGE_SIZE}
              shown={shown.length}
              total={total}
              page={page}
              pageCount={pageCount}
              onPage={setPage}
            />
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

function Referees({ eventId }: { eventId: number }) {
  const styles = useStyles()
  const { limits } = useSession().meta
  const referees = usePolled(() => api.getReferees(eventId), `referees-${eventId}`, settings.polling.events)
  const refereeList = usePagedSearch(referees.data?.referees ?? [], (referee) => referee.name, 10)
  const [name, setName] = useState('')
  // The handle field searches the server on Enter; typing only narrows what is already shown.
  const [search, setSearch] = useState('')
  const [version, setVersion] = useState(0)
  const [seeingAll, setSeeingAll] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const suggestions = useSuggestions(eventId, search, 0, SUGGESTED, version)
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
      setVersion((current) => current + 1)
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  const known = suggestions?.suggestions ?? []
  const typed = name.trim()
  const matching = known.filter((suggestion) => suggestion.name.toLowerCase().includes(typed.toLowerCase()))
  const searched = typed === search

  const addHandle = (handle: string) =>
    void run(async () => {
      const result = await api.addReferee(eventId, handle)
      setName('')
      setSearch('')
      setAdded(result.user.name)
    })

  const add = (event: FormEvent) => {
    event.preventDefault()
    addHandle(name.trim())
  }

  let note: ReactNode = null
  if (suggestions && matching.length === 0) {
    if (!searched) note = 'Press Enter to search all your referees'
    else if (search === '') note = `Nobody referees your other ${vocabulary.event.many} yet`
    else
      note = (
        <>
          Nobody matches <strong>{search}</strong>
        </>
      )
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
            open={listOpen}
            onOpenChange={(_, data) => setListOpen(data.open)}
            onOptionSelect={(_, data) => {
              setName(data.optionText ?? '')
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !searched) {
                event.preventDefault()
                setSearch(typed)
                // Fluent closes the list on Enter; keep it open to show the results.
                setTimeout(() => setListOpen(true))
              }
            }}
          >
            {matching.map((suggestion) => (
              <Option key={suggestion.id} value={String(suggestion.id)} text={suggestion.name}>
                <span>
                  {suggestion.name}
                  <Caption1 className={styles.optionEvents}>
                    <RefereesOf suggestion={suggestion} />
                  </Caption1>
                </span>
              </Option>
            ))}
            {note !== null && <Caption1 className={styles.listNote}>{note}</Caption1>}
            {(suggestions?.total ?? 0) > known.length && (
              <div className={styles.listFooter}>
                <Button
                  appearance="transparent"
                  size="small"
                  onClick={() => {
                    setListOpen(false)
                    setSeeingAll(true)
                  }}
                >
                  See all possible referees
                </Button>
              </div>
            )}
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
      {seeingAll && (
        <AllReferees
          eventId={eventId}
          version={version}
          busy={busy}
          onAdd={addHandle}
          onClose={() => setSeeingAll(false)}
        />
      )}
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
