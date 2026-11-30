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
import { type SubmitEvent, type ReactNode, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, errorMessage } from '../../api/client'
import { keys, queries, useAction } from '../../api/queries'
import type { RefereeSuggestion } from '@pakadle/shared'
import { usePagedSearch } from '../../hooks/usePagedSearch'
import { useSession } from '../auth/session'
import { vocabulary } from '../../vocabulary'
import { ListPager, ListSearch } from '../../components/ListControls'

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

const NO_SUGGESTIONS = { suggestions: [], total: 0 }

// One page of referee suggestions from the server.
function useSuggestions(eventId: number, search: string, page: number, limit: number) {
  const query = useQuery({
    ...queries.refereeSuggestions(eventId, { search, page, limit }),
    placeholderData: keepPreviousData,
  })
  return query.data ?? (query.isError ? NO_SUGGESTIONS : null)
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
  busy,
  onAdd,
  onClose,
}: {
  eventId: number
  busy: boolean
  onAdd: (name: string) => void
  onClose: () => void
}) {
  const styles = useStyles()
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const result = useSuggestions(eventId, search, page, ALL_PAGE_SIZE)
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
  const referees = useQuery(queries.referees(eventId))
  const refereeList = usePagedSearch(referees.data?.referees ?? [], (referee) => referee.name, 10)
  const [name, setName] = useState('')
  // The handle field searches the server on Enter; typing only narrows what is already shown.
  const [search, setSearch] = useState('')
  const [seeingAll, setSeeingAll] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const suggestions = useSuggestions(eventId, search, 0, SUGGESTED)
  const [added, setAdded] = useState<string | null>(null)
  const action = useAction((task: () => Promise<void>) => task(), [keys.referees(eventId)], {
    onMutate: () => setAdded(null),
  })
  const busy = action.isPending
  const error = action.error ? errorMessage(action.error) : null
  const run = (task: () => Promise<void>) => action.mutate(task)

  const known = suggestions?.suggestions ?? []
  const typed = name.trim()
  const matching = known.filter((suggestion) => suggestion.name.toLowerCase().includes(typed.toLowerCase()))
  const searched = typed === search

  const addHandle = (handle: string) =>
    run(async () => {
      const result = await api.addReferee(eventId, handle)
      setName('')
      setSearch('')
      setAdded(result.user.name)
    })

  const add = (event: SubmitEvent) => {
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
                    run(async () => {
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
      {seeingAll && <AllReferees eventId={eventId} busy={busy} onAdd={addHandle} onClose={() => setSeeingAll(false)} />}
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
