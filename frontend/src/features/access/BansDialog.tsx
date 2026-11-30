import {
  Body1,
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Spinner,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { PersonProhibitedRegular } from '@fluentui/react-icons'
import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { queries, useAction } from '../../api/queries'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import type { Ban } from '@pakadle/shared'
import { useNotify } from '../../hooks/useNotify'
import { useSession } from '../auth/session'
import { ListPager, ListSearch } from '../../components/ListControls'
import { Note } from '../../components/Note'

const useStyles = makeStyles({
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  who: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  muted: {
    color: tokens.colorNeutralForeground3,
  },
})

// Matches the server's page size for ban lists.
const BANS_PER_PAGE = 20

// Discord accounts kept out of an organizer's events, with a way to let them back in.
export function BansDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const styles = useStyles()
  const notify = useNotify()
  const { user } = useSession()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  // Searching and paging happen on the server; typing waits a moment before asking.
  const settled = useDebouncedValue(search.trim(), 250)
  const query = useQuery({ ...queries.bans(settled, page), enabled: open, placeholderData: keepPreviousData })
  const bans = query.data?.bans ?? null
  const total = query.data?.total ?? 0
  const liftBan = useAction(api.liftBan, [['bans']], { onError: notify.error })
  const busy = liftBan.isPending

  useEffect(() => {
    if (query.error) notify.error(query.error)
  }, [query.error, notify])

  const lift = (ban: Ban) => liftBan.mutate(ban.id)

  return (
    <Dialog open={open} onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Banned</DialogTitle>
          <DialogContent>
            {bans === null ? (
              <Spinner size="small" />
            ) : total === 0 && search.trim() === '' ? (
              <Note icon={<PersonProhibitedRegular />}>Nobody is banned from your events.</Note>
            ) : (
              <div className={styles.list}>
                <Note icon={<PersonProhibitedRegular />}>
                  {bans.every((ban) => ban.owner_name === user.name)
                    ? "These Discord accounts can't register for your events. Lifting a ban lets them register again."
                    : "These Discord accounts can't register for the events of the organizer shown under each name. Lifting a ban lets them register again."}
                </Note>
                <ListSearch
                  value={search}
                  placeholder="Search by name"
                  onChange={(value) => {
                    setSearch(value)
                    setPage(0)
                  }}
                />
                {bans.length === 0 && <Caption1 className={styles.muted}>No one matches that name.</Caption1>}
                {bans.map((ban) => (
                  <div key={ban.id} className={styles.row}>
                    <span className={styles.who}>
                      <Body1>
                        <strong>{ban.name}</strong>
                      </Body1>
                      <Caption1 className={styles.muted}>
                        {ban.owner_name !== user.name ? `From ${ban.owner_name}'s events · ` : ''}
                        Banned {ban.banned_by_name ? `by ${ban.banned_by_name} ` : ''}on{' '}
                        {new Date(ban.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                      </Caption1>
                    </span>
                    <Button disabled={busy} onClick={() => lift(ban)}>
                      Lift ban
                    </Button>
                  </div>
                ))}
                <ListPager
                  first={page * BANS_PER_PAGE}
                  shown={bans.length}
                  total={total}
                  page={page}
                  pageCount={Math.max(1, Math.ceil(total / BANS_PER_PAGE))}
                  onPage={setPage}
                />
              </div>
            )}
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
