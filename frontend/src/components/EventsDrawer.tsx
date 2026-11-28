import {
  Button,
  MessageBar,
  MessageBarBody,
  NavDrawer,
  NavDrawerBody,
  NavDrawerHeader,
  NavItem,
  Spinner,
  Text,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { CloudRegular, DismissRegular } from '@fluentui/react-icons'
import { api } from '../api'
import { usePolled } from '../hooks/usePolled'
import { settings } from '../settings'
import { thumbnailUrl } from '../thumbnail'
import { vocabulary } from '../vocabulary'

const useStyles = makeStyles({
  // Fluent stacks the drawer header; the title and close button share one row here.
  header: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
  },
  item: {
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
  },
  thumb: {
    flexShrink: 0,
    width: '40px',
    height: '40px',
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
    fontSize: '20px',
  },
  name: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  status: {
    padding: tokens.spacingHorizontalM,
  },
})

export interface EventsDrawerProps {
  open: boolean
  currentId: number
  onOpenEvent: (eventId: number) => void
  onClose: () => void
}

/** Every event you can see, with its picture, to jump between them without going back to the list. */
export function EventsDrawer({ open, currentId, onOpenEvent, onClose }: EventsDrawerProps) {
  const styles = useStyles()
  // The list is only fetched while the drawer is open.
  const events = usePolled(open ? api.getEvents : null, 'events-drawer', settings.polling.events)
  const list = events.data?.events ?? []

  return (
    <NavDrawer
      type="overlay"
      open={open}
      selectedValue={String(currentId)}
      onOpenChange={(_, data) => !data.open && onClose()}
      onNavItemSelect={(_, data) => {
        const id = Number(data.value)
        onClose()
        if (id !== currentId) {
          onOpenEvent(id)
        }
      }}
    >
      <NavDrawerHeader className={styles.header}>
        <Text weight="semibold" size={400}>
          {vocabulary.event.Many}
        </Text>
        <Tooltip content="Close" relationship="label">
          <Button appearance="subtle" icon={<DismissRegular />} onClick={onClose} />
        </Tooltip>
      </NavDrawerHeader>
      <NavDrawerBody>
        {events.loading && <Spinner className={styles.status} size="small" />}
        {events.error !== null && (
          <MessageBar intent="error">
            <MessageBarBody>{events.error}</MessageBarBody>
          </MessageBar>
        )}
        {list.map((event) => (
          <NavItem key={event.id} value={String(event.id)} className={styles.item}>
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
            <span className={styles.name}>{event.name}</span>
          </NavItem>
        ))}
      </NavDrawerBody>
    </NavDrawer>
  )
}
