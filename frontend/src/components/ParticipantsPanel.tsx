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
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { CalendarClockRegular, ChevronLeftRegular, ChevronRightRegular, DeleteRegular } from '@fluentui/react-icons'
import { useState } from 'react'
import { api } from '../api'
import { useNotify } from '../hooks/useNotify'
import { PlayerTimeDialog } from './PlayerTimeDialog'
import { RegistrationCard } from './RegistrationCard'
import { useEventCan, useSession } from '../session'
import { settings } from '../settings'
import type { Participant } from '../types'
import { vocabulary } from '../vocabulary'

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
    backgroundColor: tokens.colorNeutralBackgroundAlpha,
    // Same surface as the bracket sheet: the event's image under a white wash.
    backgroundImage: `linear-gradient(${settings.backdrop.veil}, ${settings.backdrop.veil}), var(--workspace-image, none)`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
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
  name: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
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
    width: '44px',
  },
})

export interface ParticipantsPanelProps {
  eventId: number
  participants: Participant[]
  onChanged: () => void
}

export function ParticipantsPanel({ eventId, participants, onChanged }: ParticipantsPanelProps) {
  const styles = useStyles()
  const notify = useNotify()
  const canManage = useEventCan()('participants.manage')
  const { discord_registration: discordRegistration } = useSession().meta
  const [timing, setTiming] = useState<Participant | null>(null)
  const [requestedPage, setRequestedPage] = useState(0)
  const pageCount = Math.max(1, Math.ceil(participants.length / PAGE_SIZE))
  const page = Math.min(requestedPage, pageCount - 1)
  const first = page * PAGE_SIZE
  const visible = participants.slice(first, first + PAGE_SIZE)

  const update = (participant: Participant, data: { is_registered: boolean }) => {
    api.updateParticipant(participant.id, data).catch(notify.error).finally(onChanged)
  }

  const remove = (participant: Participant) => {
    api.deleteParticipant(participant.id).catch(notify.error).finally(onChanged)
  }

  return (
    <div className={styles.panel}>
      {discordRegistration && canManage && <RegistrationCard eventId={eventId} />}
      <PlayerTimeDialog participant={timing} onClose={() => setTiming(null)} />
      <div className={styles.tableWrap}>
        <Table aria-label={vocabulary.participant.Many}>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>{vocabulary.participant.One}</TableHeaderCell>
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
                  {canManage && (
                    <Button
                      appearance="subtle"
                      icon={<DeleteRegular />}
                      aria-label={`Delete ${participant.name}`}
                      onClick={() => remove(participant)}
                    />
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {participants.length > PAGE_SIZE && (
        <div className={styles.pagination}>
          <Caption1>
            {first + 1}–{first + visible.length} of {participants.length}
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
