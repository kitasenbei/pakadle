import {
  Avatar,
  Badge,
  Button,
  Caption1,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableCellLayout,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import {
  CalendarClockRegular,
  ChevronLeftRegular,
  ChevronRightRegular,
  DeleteRegular,
  PersonProhibitedRegular,
} from '@fluentui/react-icons'
import { Fragment, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { keys, queries, useAction } from '../../api/queries'
import { Note } from '../../components/Note'
import { useNotify } from '../../hooks/useNotify'
import { usePagedSearch } from '../../hooks/usePagedSearch'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ListSearch } from '../../components/ListControls'
import { PlayerTimeDialog } from '../availability/PlayerTimeDialog'
import { RegistrationCard } from '../registration/RegistrationCard'
import { useEventCan, useSession } from '../auth/session'
import { settings } from '../../settings'
import type { Participant } from '@pakadle/shared'
import { vocabulary } from '../../vocabulary'

const PAGE_SIZE = settings.participantsPerPage

const useStyles = makeStyles({
  panel: {
    flexGrow: 1,
    minHeight: 0,
    boxSizing: 'border-box',
    overflow: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
    padding: tokens.spacingHorizontalL,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
  },
  pagination: {
    flexShrink: 0,
    alignSelf: 'flex-end',
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    paddingLeft: tokens.spacingHorizontalM,
    color: tokens.colorNeutralForeground2,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.shadow4,
  },
  // Badges wrap under the name instead of squeezing it.
  name: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalXXS,
  },
  // On a phone the other columns keep their size and the table scrolls sideways, so names stay readable.
  table: {
    minWidth: '480px',
  },
  nameColumn: {
    minWidth: '160px',
  },
  // Solid white like the match cards, so names and toggles read cleanly over the event's image.
  tableWrap: {
    flexShrink: 0,
    overflowX: 'auto',
    padding: `0 ${tokens.spacingHorizontalS}`,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.shadow4,
  },
  timeColumn: {
    width: '110px',
  },
  none: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    whiteSpace: 'nowrap',
  },
  statusColumn: {
    width: '92px',
  },
  actionColumn: {
    width: '88px',
  },
  actions: {
    display: 'flex',
    justifyContent: 'flex-end',
  },
})

export interface ParticipantsPanelProps {
  eventId: number
  participants: Participant[]
}

export function ParticipantsPanel({ eventId, participants }: ParticipantsPanelProps) {
  const styles = useStyles()
  const notify = useNotify()
  const canManage = useEventCan()('participants.manage')
  const { discord_registration: discordRegistration } = useSession().meta
  const [timing, setTiming] = useState<Participant | null>(null)
  const [banning, setBanning] = useState<Participant | null>(null)
  const affected = [keys.participants(eventId), keys.events, keys.eventBans(eventId)]
  const bans = useQuery({ ...queries.eventBans(eventId), enabled: canManage })
  const banParticipant = useAction(api.banParticipant, affected, {
    onError: notify.error,
    onSettled: () => setBanning(null),
  })
  const updateParticipant = useAction(
    ({ id, data }: { id: number; data: { is_registered: boolean } }) => api.updateParticipant(id, data),
    affected,
    { onError: notify.error },
  )
  const deleteParticipant = useAction(api.deleteParticipant, affected, { onError: notify.error })

  const ban = (participant: Participant) => banParticipant.mutate(participant.id)
  const list = usePagedSearch(participants, (participant) => participant.name, PAGE_SIZE)
  const { visible, first, page, pageCount } = list
  const setRequestedPage = list.setPage

  const update = (participant: Participant, data: { is_registered: boolean }) =>
    updateParticipant.mutate({ id: participant.id, data })

  const remove = (participant: Participant) => deleteParticipant.mutate(participant.id)

  return (
    <div className={styles.panel}>
      {discordRegistration && canManage && <RegistrationCard eventId={eventId} />}
      <PlayerTimeDialog participant={timing} onClose={() => setTiming(null)} />
      <ConfirmDialog
        open={banning !== null}
        title={`Ban ${banning?.name ?? ''}?`}
        confirmLabel="Ban"
        busy={banParticipant.isPending}
        onConfirm={() => banning && ban(banning)}
        onClose={() => setBanning(null)}
      >
        <span>
          {banning?.is_placed ? (
            <>
              <strong>{banning.name}</strong> keeps their place in this event's results and won't be able to register
              for any of its organizer's events.
            </>
          ) : (
            <>
              <strong>{banning?.name}</strong> will be removed from this event and won't be able to register for any of
              its organizer's events.
            </>
          )}{' '}
          You can lift the ban later from Banned, on the events page.
        </span>
      </ConfirmDialog>
      {participants.length > 0 && (
        <ListSearch
          value={list.search}
          placeholder={`Search ${vocabulary.participant.many}`}
          onChange={list.setSearch}
        />
      )}
      <div className={styles.tableWrap}>
        <Table className={styles.table} aria-label={vocabulary.participant.Many}>
          <TableHeader>
            <TableRow>
              <TableHeaderCell className={styles.nameColumn}>{vocabulary.participant.One}</TableHeaderCell>
              {discordRegistration && <TableHeaderCell className={styles.timeColumn}>Availability</TableHeaderCell>}
              <TableHeaderCell className={styles.statusColumn}>Registered</TableHeaderCell>
              <TableHeaderCell className={styles.actionColumn} />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((participant) => (
              <TableRow key={participant.id}>
                <TableCell>
                  <TableCellLayout
                    media={
                      <Avatar
                        size={28}
                        name={participant.name}
                        image={participant.avatar_url ? { src: participant.avatar_url, alt: '' } : undefined}
                      />
                    }
                  >
                    <span className={styles.name}>
                      {participant.name}
                      {participant.from_discord && !participant.is_registered && (
                        <Badge appearance="tint" color="warning" size="small">
                          Waiting for approval
                        </Badge>
                      )}
                      {participant.is_placed && !participant.stays_playing && (
                        <Badge appearance="tint" color="subtle" size="small">
                          Eliminated
                        </Badge>
                      )}
                    </span>
                  </TableCellLayout>
                </TableCell>
                {discordRegistration && (
                  <TableCell>
                    {participant.from_discord && canManage ? (
                      <Button
                        appearance="subtle"
                        size="small"
                        icon={<CalendarClockRegular />}
                        onClick={() => setTiming(participant)}
                      >
                        {participant.availability_set_at ? 'Set' : 'Not set'}
                      </Button>
                    ) : (
                      <span className={styles.none}>Not applicable</span>
                    )}
                  </TableCell>
                )}
                <TableCell>
                  <Switch
                    checked={participant.is_registered}
                    disabled={!canManage}
                    aria-label={`Registration for ${participant.name}`}
                    onChange={(_, data) => update(participant, { is_registered: data.checked })}
                  />
                </TableCell>
                <TableCell>
                  <span className={styles.actions}>
                    {canManage && participant.from_discord && (
                      <Tooltip content={`Ban ${participant.name} from your events`} relationship="label">
                        <Button
                          appearance="subtle"
                          icon={<PersonProhibitedRegular />}
                          onClick={() => setBanning(participant)}
                        />
                      </Tooltip>
                    )}
                    {canManage && (
                      <Button
                        appearance="subtle"
                        icon={<DeleteRegular />}
                        aria-label={`Delete ${participant.name}`}
                        onClick={() => remove(participant)}
                      />
                    )}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {bans.data && bans.data.bans.length > 0 && (
        <Note icon={<PersonProhibitedRegular />}>
          Banned while signed up here:{' '}
          {bans.data.bans.map((entry, index) => (
            <Fragment key={entry.id}>
              {index > 0 && ', '}
              <strong>{entry.name}</strong>
            </Fragment>
          ))}
          .
        </Note>
      )}
      {pageCount > 1 && (
        <div className={styles.pagination}>
          <Caption1>
            {first + 1}–{first + visible.length} of {list.total}
          </Caption1>
          <Button
            appearance="subtle"
            icon={<ChevronLeftRegular />}
            aria-label="Previous page"
            disabled={page === 0}
            onClick={() => setRequestedPage(page - 1)}
          />
          <Button
            appearance="subtle"
            icon={<ChevronRightRegular />}
            aria-label="Next page"
            disabled={page >= pageCount - 1}
            onClick={() => setRequestedPage(page + 1)}
          />
        </div>
      )}
    </div>
  )
}
