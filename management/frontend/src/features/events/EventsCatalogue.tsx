import {
  Badge,
  Body1,
  Button,
  Card,
  CardHeader,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Spinner,
  Text,
  Title3,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import {
  AddRegular,
  CalendarStarRegular,
  CheckmarkCircleRegular,
  ClockRegular,
  CloudRegular,
  DeleteRegular,
  EditRegular,
  ErrorCircleRegular,
  KeyRegular,
  MoreHorizontalRegular,
  PeopleRegular,
  PersonAddRegular,
  PersonProhibitedRegular,
  ShieldPersonRegular,
} from '@fluentui/react-icons'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, errorMessage } from '../../api/client'
import { keys, queries, useAction } from '../../api/queries'
import { useNotify } from '../../hooks/useNotify'
import { usePagedSearch } from '../../hooks/usePagedSearch'
import { useCan, useSession } from '../auth/session'
import { thumbnailUrl } from './images'
import { vocabulary } from '../../vocabulary'
import type { EventCreateInput, EventListItem } from '@pakadle/shared'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EventDialog, type EventDialogTarget } from './EventDialog'
import { PeopleDialog } from '../access/PeopleDialog'
import { Note } from '../../components/Note'
import { BansDialog } from '../access/BansDialog'
import { InviteOrganizersDialog } from '../access/InviteOrganizersDialog'
import { ListPager, ListSearch } from '../../components/ListControls'
import { PasswordDialog } from '../auth/PasswordDialog'
import { SignOutButton } from '../auth/SignOutButton'

const EVENTS_PER_PAGE = 24

const useStyles = makeStyles({
  page: {
    minHeight: '100vh',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalL}`,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  // On a phone the buttons wrap onto a second centered row instead of running off the screen.
  footer: {
    marginTop: 'auto',
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: tokens.spacingHorizontalS,
    paddingTop: tokens.spacingVerticalL,
    '& > button': {
      whiteSpace: 'nowrap',
    },
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
    gap: tokens.spacingHorizontalL,
  },
  card: {
    minHeight: '112px',
  },
  cardBody: {
    flexGrow: 1,
    display: 'flex',
    gap: tokens.spacingHorizontalM,
    minWidth: 0,
  },
  cardMain: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
  cardTitle: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: tokens.spacingVerticalXS,
  },
  cardName: {
    overflowWrap: 'anywhere',
  },
  // The event's image as a square on the right, or a grey placeholder when it has none.
  thumb: {
    flexShrink: 0,
    alignSelf: 'flex-start',
    width: '88px',
    height: '88px',
    borderRadius: tokens.borderRadiusMedium,
    objectFit: 'cover',
    display: 'block',
  },
  thumbEmpty: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground3,
    fontSize: '32px',
  },
  description: {
    flexGrow: 1,
    color: tokens.colorNeutralForeground2,
    display: '-webkit-box',
    WebkitLineClamp: 3,
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- clamping to three lines still needs the prefixed box
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  newTile: {
    justifySelf: 'start',
    height: '100%',
    minHeight: '112px',
    aspectRatio: '1',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: `${tokens.strokeWidthThick} dashed ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground3,
    fontSize: '32px',
    cursor: 'pointer',
    ':hover': {
      border: `${tokens.strokeWidthThick} dashed ${tokens.colorBrandStroke1}`,
      backgroundColor: tokens.colorNeutralBackground1,
      color: tokens.colorBrandForeground1,
    },
    ':focus-visible': {
      outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '2px',
    },
  },
  cardActions: {
    display: 'flex',
  },
  details: {
    margin: 0,
    display: 'grid',
    gridTemplateColumns: 'auto auto',
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalXS,
    '& dt': {
      color: tokens.colorNeutralForeground3,
    },
    '& dd': {
      margin: 0,
      fontWeight: tokens.fontWeightSemibold,
      textAlign: 'right',
    },
  },
  empty: {
    alignSelf: 'center',
    alignItems: 'center',
    textAlign: 'center',
    gap: tokens.spacingVerticalM,
    padding: tokens.spacingVerticalXXXL,
    maxWidth: '420px',
    width: '100%',
    boxSizing: 'border-box',
  },
  emptyIcon: {
    fontSize: '48px',
    color: tokens.colorBrandForeground1,
  },
})

interface EventCardProps {
  event: EventListItem
  showOwner: boolean
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
}

function EventCard({ event, showOwner, onOpen, onEdit, onDelete }: EventCardProps) {
  const styles = useStyles()
  const canEdit = event.permissions.includes('events.edit')
  const canDelete = event.permissions.includes('events.delete')

  return (
    <Card className={styles.card} onClick={onOpen} aria-label={`Open ${event.name}`}>
      <div className={styles.cardBody}>
        <div className={styles.cardMain}>
          <CardHeader
            header={
              <span className={styles.cardTitle}>
                <Text weight="semibold" className={styles.cardName}>
                  {event.name}
                </Text>
                {event.my_status && (
                  <Badge
                    appearance="tint"
                    size="small"
                    color={event.my_status === 'accepted' ? 'success' : 'warning'}
                    icon={event.my_status === 'accepted' ? <CheckmarkCircleRegular /> : <ClockRegular />}
                  >
                    {event.my_status === 'accepted' ? 'Accepted' : 'Waiting for approval'}
                  </Badge>
                )}
              </span>
            }
            action={
              <div className={styles.cardActions}>
                <Popover withArrow positioning="below-end">
                  <PopoverTrigger disableButtonEnhancement>
                    <Button
                      appearance="transparent"
                      icon={<ErrorCircleRegular />}
                      aria-label={`Details for ${event.name}`}
                      onClick={(click) => click.stopPropagation()}
                    />
                  </PopoverTrigger>
                  <PopoverSurface onClick={(click) => click.stopPropagation()}>
                    <dl className={styles.details}>
                      <dt>{vocabulary.participant.Many}</dt>
                      <dd>{event.participant_count}</dd>
                      <dt>{vocabulary.match.Many} played</dt>
                      <dd>
                        {event.total_matches > 0
                          ? `${event.completed_matches} of ${event.total_matches}`
                          : `No ${vocabulary.stage.many} yet`}
                      </dd>
                      {showOwner && (
                        <>
                          <dt>Owner</dt>
                          <dd>{event.owner_name}</dd>
                        </>
                      )}
                      <dt>Created</dt>
                      <dd>{new Date(event.created_at).toLocaleDateString()}</dd>
                    </dl>
                  </PopoverSurface>
                </Popover>
                {(canEdit || canDelete) && (
                  <Menu>
                    <MenuTrigger disableButtonEnhancement>
                      <Button
                        appearance="transparent"
                        icon={<MoreHorizontalRegular />}
                        aria-label={`Actions for ${event.name}`}
                        onClick={(click) => click.stopPropagation()}
                      />
                    </MenuTrigger>
                    <MenuPopover onClick={(click) => click.stopPropagation()}>
                      <MenuList>
                        {canEdit && (
                          <MenuItem icon={<EditRegular />} onClick={onEdit}>
                            Edit
                          </MenuItem>
                        )}
                        {canDelete && (
                          <MenuItem icon={<DeleteRegular />} onClick={onDelete}>
                            Delete
                          </MenuItem>
                        )}
                      </MenuList>
                    </MenuPopover>
                  </Menu>
                )}
              </div>
            }
          />
          <Body1 className={styles.description}>{event.description ?? ''}</Body1>
        </div>
        {event.has_background ? (
          <img
            className={styles.thumb}
            src={thumbnailUrl(event)}
            style={{ objectPosition: `${event.image_focus_x}% ${event.image_focus_y}%` }}
            alt=""
          />
        ) : (
          <span className={mergeClasses(styles.thumb, styles.thumbEmpty)} aria-hidden>
            <CloudRegular />
          </span>
        )}
      </div>
    </Card>
  )
}

export interface EventsCatalogueProps {
  onOpen: (eventId: number) => void
  onOwner: () => void
}

export function EventsCatalogue({ onOpen, onOwner }: EventsCatalogueProps) {
  const styles = useStyles()
  const notify = useNotify()
  const { user, isOwner, hasPassword, isPlayer } = useSession()
  // The main account, signed in with its recovery key, is asked to set a password straight away.
  const [passwordOpen, setPasswordOpen] = useState(!hasPassword && !isPlayer)
  const [bansOpen, setBansOpen] = useState(false)
  const [invitingOrganizers, setInvitingOrganizers] = useState(false)
  const can = useCan()
  const events = useQuery(queries.events())
  const updateEvent = useAction(
    ({ id, data }: { id: number; data: EventCreateInput }) => api.updateEvent(id, data),
    [keys.events],
  )
  const createEvent = useAction(api.createEvent, [keys.events])
  const deleteEvent = useAction(api.deleteEvent, [keys.events])
  const [peopleOpen, setPeopleOpen] = useState(false)
  const managesPeople = can('people.manage')
  const [dialog, setDialog] = useState<EventDialogTarget | null>(null)
  const [deleting, setDeleting] = useState<EventListItem | null>(null)
  const [lastDeleting, setLastDeleting] = useState<EventListItem | null>(null)
  if (deleting !== null && deleting !== lastDeleting) {
    setLastDeleting(deleting)
  }

  const submit = async (target: EventDialogTarget, data: EventCreateInput) => {
    if (target.mode === 'edit') {
      await updateEvent.mutateAsync({ id: target.event.id, data })
      return
    }
    const created = await createEvent.mutateAsync(data)
    onOpen(created.id)
  }

  const confirmDelete = async () => {
    if (!deleting) {
      return
    }
    try {
      await deleteEvent.mutateAsync(deleting.id)
      setDeleting(null)
    } catch (reason) {
      notify.error(reason)
    }
  }

  const all = events.data?.events ?? []
  const paged = usePagedSearch(all, (event) => `${event.name} ${event.description ?? ''}`, EVENTS_PER_PAGE)
  const list = paged.visible

  return (
    <div className={styles.page}>
      {isPlayer && (
        <Note>
          Signed in with Discord as <strong>{user.name}</strong>. These are the events you're registered in.
        </Note>
      )}
      {events.isError && (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage(events.error)}</MessageBarBody>
        </MessageBar>
      )}
      {events.isPending ? (
        <Spinner size="large" label={`Loading ${vocabulary.event.many}...`} />
      ) : all.length === 0 && !events.isError ? (
        <Card className={styles.empty}>
          <CalendarStarRegular className={styles.emptyIcon} />
          <Title3>No {vocabulary.event.many} yet</Title3>
          {can('events.create') && (
            <Button appearance="primary" icon={<AddRegular />} onClick={() => setDialog({ mode: 'create' })}>
              New {vocabulary.event.one}
            </Button>
          )}
        </Card>
      ) : (
        <>
          {all.length > 0 && (
            <ListSearch
              value={paged.search}
              placeholder={`Search ${vocabulary.event.many}`}
              onChange={paged.setSearch}
            />
          )}
          <div className={styles.grid}>
            {list.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                showOwner={event.owner_id !== user.id}
                onOpen={() => onOpen(event.id)}
                onEdit={() => setDialog({ mode: 'edit', event })}
                onDelete={() => setDeleting(event)}
              />
            ))}
            {can('events.create') && (
              <Tooltip content={`New ${vocabulary.event.one}`} relationship="label">
                <button type="button" className={styles.newTile} onClick={() => setDialog({ mode: 'create' })}>
                  <AddRegular />
                </button>
              </Tooltip>
            )}
          </div>
          <ListPager
            first={paged.first}
            shown={paged.visible.length}
            total={paged.total}
            page={paged.page}
            pageCount={paged.pageCount}
            onPage={paged.setPage}
          />
        </>
      )}
      <div className={styles.footer}>
        {managesPeople && (
          <Button icon={<PeopleRegular />} onClick={() => setPeopleOpen(true)}>
            {vocabulary.person.Many}
          </Button>
        )}
        {isOwner && (
          <Button icon={<ShieldPersonRegular />} onClick={onOwner}>
            Owner
          </Button>
        )}
        {!isPlayer && (
          <Button icon={<KeyRegular />} onClick={() => setPasswordOpen(true)}>
            Password
          </Button>
        )}
        {can('organizers.invite') && !can('tokens.issue') && (
          <Button icon={<PersonAddRegular />} onClick={() => setInvitingOrganizers(true)}>
            Invite organizers
          </Button>
        )}
        {!isPlayer && (can('events.create') || isOwner) && (
          <Button icon={<PersonProhibitedRegular />} onClick={() => setBansOpen(true)}>
            Banned
          </Button>
        )}
        <SignOutButton labelled />
      </div>
      <BansDialog open={bansOpen} onClose={() => setBansOpen(false)} />
      <InviteOrganizersDialog open={invitingOrganizers} onClose={() => setInvitingOrganizers(false)} />
      <PasswordDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      {managesPeople && <PeopleDialog open={peopleOpen} onClose={() => setPeopleOpen(false)} />}
      <EventDialog target={dialog} onSubmit={submit} onClose={() => setDialog(null)} />
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${vocabulary.event.one}`}
        confirmLabel="Delete"
        busy={deleteEvent.isPending}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      >
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody>
            <strong>{lastDeleting?.name}</strong> and all of its {vocabulary.participant.many}, {vocabulary.stage.many}{' '}
            and {vocabulary.match.many} will move to the trash,{' '}
            {user.is_root
              ? 'and you can bring it back from the Trash on the Owner page.'
              : 'where only the owner can bring it back.'}
          </MessageBarBody>
        </MessageBar>
      </ConfirmDialog>
    </div>
  )
}
