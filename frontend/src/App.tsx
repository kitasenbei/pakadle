import {
  Button,
  FluentProvider,
  Hamburger,
  MessageBar,
  MessageBarBody,
  Spinner,
  Text,
  Toaster,
  ToggleButton,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { AddRegular, ArrowLeftRegular, GavelRegular, PeopleFilled } from '@fluentui/react-icons'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, setUnauthorizedHandler } from './api'
import { AddParticipantDialog } from './components/AddParticipantDialog'
import { BackgroundMenu } from './components/BackgroundMenu'
import { EventsCatalogue } from './components/EventsCatalogue'
import { EventsDrawer } from './components/EventsDrawer'
import { ImageFocusDialog } from './components/ImageFocusDialog'
import { JoinScreen, LoginScreen, SetupScreen } from './components/LoginScreen'
import { AvailabilityScreen } from './components/AvailabilityScreen'
import { RegisterScreen } from './components/RegisterScreen'
import { OwnerPage } from './components/OwnerPage'
import { ParticipantsPanel } from './components/ParticipantsPanel'
import { RefereesDialog } from './components/RefereesDialog'
import { SignOutButton } from './components/SignOutButton'
import { NewStageDialog } from './components/StageActions'
import { StagePage } from './components/StagePage'
import { TOASTER_ID } from './hooks/useNotify'
import { useEventBackground } from './hooks/useEventBackground'
import { useMediaQuery } from './hooks/useMediaQuery'
import { usePolled } from './hooks/usePolled'
import { EventAccessProvider, type Session, SessionProvider, useSession } from './session'
import { settings } from './settings'
import { brandTheme, lightTheme } from './theme'
import { vocabulary } from './vocabulary'

const useStyles = makeStyles({
  root: {
    minHeight: '100vh',
    backgroundColor: tokens.colorNeutralBackground3,
  },
  checking: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shell: {
    position: 'relative',
    isolation: 'isolate',
    // dvh follows the phone browser's visible area as its address bar comes and goes.
    height: ['100vh', '100dvh'],
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalL}`,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  // Subtle buttons and text sitting directly on the event color turn white.
  onColor: {
    color: tokens.colorNeutralForeground1,
    '--colorNeutralForeground1': '#ffffff',
    '--colorNeutralForeground2': '#ffffff',
    '--colorNeutralForeground2Hover': '#ffffff',
    '--colorNeutralForeground2Pressed': '#ffffff',
    '--colorNeutralForeground2BrandHover': '#ffffff',
    '--colorNeutralForeground2BrandPressed': '#ffffff',
    '--colorNeutralForegroundDisabled': 'rgba(255, 255, 255, 0.5)',
    '--colorSubtleBackgroundHover': 'rgba(255, 255, 255, 0.16)',
    '--colorSubtleBackgroundPressed': 'rgba(255, 255, 255, 0.24)',
  },
  // Primary buttons on the event color would vanish into it, so they turn white with colored text.
  inverted: {
    '--colorBrandBackground': tokens.colorNeutralBackground1,
    '--colorBrandBackgroundHover': tokens.colorBrandBackground2,
    '--colorBrandBackgroundPressed': tokens.colorBrandBackground2Pressed,
    '--colorBrandBackgroundSelected': tokens.colorBrandBackground2Pressed,
    '--colorNeutralForegroundOnBrand': tokens.colorBrandForeground1,
    '--colorNeutralStrokeOnBrand2': tokens.colorNeutralStroke2,
  },
  // The event's image in the middle of the header bar, fading out to both sides.
  banner: {
    position: 'absolute',
    zIndex: 2,
    left: '50%',
    // The full height of the header strip: from the top of the page to the sheet.
    top: 0,
    transform: 'translateX(-50%)',
    width: 'min(420px, 34%)',
    height: `calc(${tokens.spacingVerticalXL} + 32px + ${tokens.spacingVerticalL})`,
    objectFit: 'cover',
    maskImage: 'linear-gradient(to right, transparent, black 20%, black 80%, transparent)',
    pointerEvents: 'none',
  },
  bannerEditable: {
    pointerEvents: 'auto',
    cursor: 'pointer',
  },
  tabs: {
    position: 'relative',
    zIndex: 1,
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
    overflowX: 'auto',
  },
  sheetRow: {
    flexShrink: 0,
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalXS,
    marginTop: `calc(-1 * ${tokens.spacingVerticalL} - ${tokens.strokeWidthThin})`,
    marginBottom: `calc(-1 * ${tokens.spacingVerticalM})`,
  },
  sheetRowActions: {
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    paddingTop: tokens.spacingVerticalXS,
  },
  sheetRowEnd: {
    marginLeft: 'auto',
    paddingRight: tokens.spacingHorizontalXS,
  },
  // Only the tabs scroll sideways; the buttons on either side stay put and never overlap them.
  sheetTabs: {
    flex: '0 1 auto',
    minWidth: 0,
    overflowX: 'auto',
    scrollbarWidth: 'none',
    scrollPaddingInline: tokens.spacingHorizontalL,
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalXXS,
  },
  sheetTab: {
    flexShrink: 0,
    padding: `${tokens.spacingVerticalSNudge} ${tokens.spacingHorizontalL}`,
    border: `${tokens.strokeWidthThin} solid transparent`,
    borderTopStyle: 'none',
    borderRadius: `0 0 ${tokens.borderRadiusMedium} ${tokens.borderRadiusMedium}`,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground2,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    cursor: 'pointer',
    ':hover': {
      backgroundColor: tokens.colorSubtleBackgroundHover,
      color: tokens.colorNeutralForeground1,
    },
    ':focus-visible': {
      outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '-2px',
    },
  },
  sheetTabSelected: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderTopStyle: 'none',
    boxShadow: `inset 0 calc(-1 * ${tokens.strokeWidthThick}) 0 ${tokens.colorBrandStroke1}`,
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1,
      color: tokens.colorBrandForeground1,
    },
  },
  navigation: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
  },
  eventName: {
    minWidth: 0,
    maxWidth: '480px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  joined: {
    display: 'flex',
  },
  joinedStart: {
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
  },
  joinedEnd: {
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
    borderLeftColor: tokens.colorNeutralStrokeOnBrand2,
  },
  actions: {
    flexShrink: 0,
    display: 'flex',
    gap: tokens.spacingHorizontalS,
  },
  content: {
    position: 'relative',
    zIndex: 1,
    flexGrow: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'auto',
  },
})

type Route =
  | { page: 'catalogue' }
  | { page: 'owner' }
  | { page: 'event'; eventId: number }
  | { page: 'setup'; code: string }
  | { page: 'join'; code: string }
  | { page: 'recover' }
  | { page: 'discord'; outcome: string }
  | { page: 'register'; code: string; result: string | null }
  | { page: 'availability'; code: string; outcome: string | null }

function readRoute(): Route {
  const hash = window.location.hash
  const setup = /^#\/setup\/([A-Za-z0-9_-]+)$/.exec(hash)
  if (setup) {
    return { page: 'setup', code: setup[1] ?? '' }
  }
  const join = /^#\/join\/([A-Za-z0-9_-]+)$/.exec(hash)
  if (join) {
    return { page: 'join', code: join[1] ?? '' }
  }
  const match = /^#\/events\/(\d+)$/.exec(hash)
  if (match) {
    return { page: 'event', eventId: Number(match[1]) }
  }
  const register = /^#\/register\/([A-Za-z0-9_-]+)(?:\/([a-z]+))?$/.exec(hash)
  if (register) {
    return { page: 'register', code: register[1] ?? '', result: register[2] ?? null }
  }
  const availability = /^#\/availability\/([A-Za-z0-9_-]+)(?:\/([a-z]+))?$/.exec(hash)
  if (availability) {
    return { page: 'availability', code: availability[1] ?? '', outcome: availability[2] ?? null }
  }
  const discord = /^#\/discord\/([a-z]+)$/.exec(hash)
  if (discord) {
    return { page: 'discord', outcome: discord[1] ?? '' }
  }
  if (hash === '#/recover') {
    return { page: 'recover' }
  }
  return hash === '#/owner' ? { page: 'owner' } : { page: 'catalogue' }
}

function useRoute(): [Route, (path: string) => void] {
  const [route, setRoute] = useState(readRoute)

  useEffect(() => {
    const onChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  const navigate = useCallback((path: string) => {
    window.location.hash = `#/${path}`
  }, [])

  return [route, navigate]
}

interface WorkspaceProps {
  eventId: number
  onBack: () => void
  onOpenEvent: (eventId: number) => void
  onSignOut: () => void
}

function Workspace({ eventId, onBack, onOpenEvent, onSignOut }: WorkspaceProps) {
  const styles = useStyles()
  const [stageId, setStageId] = useState<number | null>(null)
  const [participantsOpen, setParticipantsOpen] = useState(false)
  const [addingParticipants, setAddingParticipants] = useState(false)
  const [addingStage, setAddingStage] = useState(false)
  const [refereesOpen, setRefereesOpen] = useState(false)
  const [eventsOpen, setEventsOpen] = useState(false)
  const [tabSlot, setTabSlot] = useState<HTMLElement | null>(null)
  const [tabEndSlot, setTabEndSlot] = useState<HTMLElement | null>(null)
  const isNarrow = useMediaQuery(`(max-width: ${settings.narrowBreakpoint}px)`)
  const [focusing, setFocusing] = useState(false)
  const selectedTab = useRef<HTMLButtonElement | null>(null)
  const event = usePolled(() => api.getEvent(eventId), `event-${eventId}`, settings.polling.event)
  const stages = usePolled(() => api.getStages(eventId), `stages-${eventId}`, settings.polling.stages)
  const participants = usePolled(
    () => api.getParticipants(eventId),
    `participants-${eventId}`,
    settings.polling.participants,
  )
  const participantList = participants.data?.participants ?? []
  const stageList = stages.data?.stages ?? []
  const stage = stageList.find((candidate) => candidate.id === stageId) ?? stageList[0] ?? null
  const eventColor = settings.eventColors[event.data?.color ?? '']?.hex ?? null
  const theme = useMemo(() => (eventColor === null ? lightTheme : brandTheme(eventColor)), [eventColor])
  const onColor = eventColor !== null
  const backgroundUrl = useEventBackground(
    eventId,
    event.data?.background_updated_at ?? null,
    event.data?.has_background ?? false,
  )

  const createStage = async (name: string) => {
    const created = await api.createStage(eventId, name)
    setStageId(created.id)
    setParticipantsOpen(false)
    stages.refresh()
  }

  // The tab strip scrolls sideways on narrow screens; keep the open stage's tab in view.
  useEffect(() => {
    selectedTab.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [stage?.id, participantsOpen])

  if (event.loading) {
    return (
      <div className={styles.checking}>
        <Spinner size="large" label={`Loading ${vocabulary.event.one}...`} />
      </div>
    )
  }

  if (event.data === null) {
    return (
      <div className={styles.shell}>
        <MessageBar intent="error">
          <MessageBarBody>{event.error ?? `${vocabulary.event.One} not found`}</MessageBarBody>
        </MessageBar>
        <div>
          <Button icon={<ArrowLeftRegular />} onClick={onBack}>
            All {vocabulary.event.many}
          </Button>
        </div>
      </div>
    )
  }

  const can = (permission: string) => event.data?.permissions.includes(permission) ?? false

  return (
    <EventAccessProvider value={event.data.permissions}>
      <FluentProvider theme={theme}>
        <div
          className={styles.shell}
          style={{
            ...(onColor && { backgroundColor: eventColor }),
          }}
        >
          {backgroundUrl !== null && !isNarrow && (
            <img
              className={mergeClasses(styles.banner, can('events.edit') && styles.bannerEditable)}
              src={backgroundUrl}
              alt=""
              style={{ objectPosition: `${event.data.image_focus_x}% ${event.data.image_focus_y}%` }}
              title={can('events.edit') ? 'Choose what to show' : undefined}
              onClick={can('events.edit') ? () => setFocusing(true) : undefined}
            />
          )}
          {backgroundUrl !== null && (
            <ImageFocusDialog
              open={focusing}
              eventId={eventId}
              imageUrl={backgroundUrl}
              focus={[event.data.image_focus_x, event.data.image_focus_y]}
              onSaved={event.refresh}
              onClose={() => setFocusing(false)}
            />
          )}
          <div className={styles.tabs}>
            <div className={mergeClasses(styles.navigation, onColor && styles.onColor)}>
              <Button
                appearance="subtle"
                icon={<ArrowLeftRegular />}
                aria-label={participantsOpen ? `Back to ${vocabulary.stage.many}` : `All ${vocabulary.event.many}`}
                onClick={participantsOpen ? () => setParticipantsOpen(false) : onBack}
              />
              <Tooltip content={vocabulary.event.Many} relationship="label">
                <Hamburger aria-expanded={eventsOpen} onClick={() => setEventsOpen(true)} />
              </Tooltip>
              <Text weight="semibold" className={styles.eventName}>
                {event.data.name}
              </Text>
              {can('events.edit') && (
                <BackgroundMenu eventId={eventId} hasBackground={event.data.has_background} onChanged={event.refresh} />
              )}
            </div>
            <div className={mergeClasses(styles.actions, onColor && styles.inverted)}>
              <div className={styles.joined}>
                <ToggleButton
                  className={can('participants.manage') ? styles.joinedStart : undefined}
                  appearance="primary"
                  icon={<PeopleFilled />}
                  checked={participantsOpen}
                  aria-label={isNarrow ? vocabulary.participant.Many : undefined}
                  onClick={() => setParticipantsOpen((open) => !open)}
                >
                  {isNarrow ? null : vocabulary.participant.Many}
                </ToggleButton>
                {can('participants.manage') && (
                  <Tooltip content={`Add ${vocabulary.participant.many}`} relationship="label">
                    <Button
                      className={styles.joinedEnd}
                      appearance="primary"
                      icon={<AddRegular />}
                      onClick={() => setAddingParticipants(true)}
                    />
                  </Tooltip>
                )}
              </div>
              {can('referees.manage') &&
                (isNarrow ? (
                  <Tooltip content={vocabulary.referee.Many} relationship="label">
                    <Button icon={<GavelRegular />} onClick={() => setRefereesOpen(true)} />
                  </Tooltip>
                ) : (
                  <Button icon={<GavelRegular />} onClick={() => setRefereesOpen(true)}>
                    {vocabulary.referee.Many}
                  </Button>
                ))}
              <SignOutButton onSignOut={onSignOut} />
            </div>
          </div>
          <div className={styles.content}>
            {participantsOpen ? (
              <ParticipantsPanel eventId={eventId} participants={participantList} onChanged={participants.refresh} />
            ) : (
              <StagePage
                eventId={eventId}
                eventName={event.data.name}
                stages={stages}
                stage={stage}
                tabSlot={tabSlot}
                tabEndSlot={tabEndSlot}
                participants={participantList}
                onNewStage={() => setAddingStage(true)}
                onAddParticipants={() => setAddingParticipants(true)}
              />
            )}
          </div>
          <div className={styles.sheetRow}>
            <span ref={setTabSlot} className={mergeClasses(styles.sheetRowActions, onColor && styles.onColor)} />
            <div
              role="tablist"
              aria-label={vocabulary.stage.Many}
              className={mergeClasses(styles.sheetTabs, onColor && styles.onColor)}
            >
              {stageList.map((tab) => {
                const selected = !participantsOpen && tab.id === stage?.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    ref={selected ? selectedTab : undefined}
                    className={mergeClasses(styles.sheetTab, selected && styles.sheetTabSelected)}
                    onClick={() => {
                      setStageId(tab.id)
                      setParticipantsOpen(false)
                    }}
                  >
                    {tab.name}
                  </button>
                )
              })}
            </div>
            {stageList.length > 0 && can('stages.manage') && (
              <span className={mergeClasses(styles.sheetRowActions, onColor && styles.onColor)}>
                <Tooltip content={`New ${vocabulary.stage.one}`} relationship="label">
                  <Button appearance="subtle" size="small" icon={<AddRegular />} onClick={() => setAddingStage(true)} />
                </Tooltip>
              </span>
            )}
            <span ref={setTabEndSlot} className={mergeClasses(styles.sheetRowActions, styles.sheetRowEnd)} />
          </div>
          <AddParticipantDialog
            open={addingParticipants}
            eventId={eventId}
            onAdded={participants.refresh}
            onClose={() => setAddingParticipants(false)}
          />
          <NewStageDialog open={addingStage} onCreate={createStage} onClose={() => setAddingStage(false)} />
          <RefereesDialog open={refereesOpen} eventId={eventId} onClose={() => setRefereesOpen(false)} />
          <EventsDrawer
            open={eventsOpen}
            currentId={eventId}
            onOpenEvent={onOpenEvent}
            onClose={() => setEventsOpen(false)}
          />
        </div>
      </FluentProvider>
    </EventAccessProvider>
  )
}

function SignedIn({ onSignOut }: { onSignOut: () => void }) {
  const [route, navigate] = useRoute()
  const { isOwner } = useSession()
  const toCatalogue = () => navigate('')
  if (route.page === 'event') {
    return (
      <Workspace
        key={route.eventId}
        eventId={route.eventId}
        onBack={toCatalogue}
        onOpenEvent={(id) => navigate(`events/${id}`)}
        onSignOut={onSignOut}
      />
    )
  }
  if (route.page === 'owner' && isOwner) {
    return <OwnerPage onBack={toCatalogue} onSignOut={onSignOut} />
  }
  return (
    <EventsCatalogue
      onOpen={(eventId) => navigate(`events/${eventId}`)}
      onOwner={() => navigate('owner')}
      onSignOut={onSignOut}
    />
  )
}

export function App() {
  const styles = useStyles()
  const [route, navigate] = useRoute()
  const [session, setSession] = useState<Omit<Session, 'refresh'> | null>(null)
  const [checking, setChecking] = useState(true)

  // The session lives in an HttpOnly cookie, so asking the server is the only way to know it.
  const load = useCallback(async () => {
    try {
      const [{ permissions, is_owner: isOwner, has_password: hasPassword, is_player: isPlayer, ...user }, meta] =
        await Promise.all([api.me(), api.getMeta()])
      setSession({ user, permissions, isOwner, hasPassword, isPlayer, meta })
    } catch {
      setSession(null)
    } finally {
      setChecking(false)
    }
  }, [])

  const signOut = useCallback(() => {
    void api.logout().catch(() => undefined)
    setSession(null)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => setSession(null))
    return () => setUnauthorizedHandler(null)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const signedIn = () => {
    if (route.page === 'setup' || route.page === 'join' || route.page === 'recover' || route.page === 'discord') {
      navigate('')
    }
    void load()
  }

  return (
    <FluentProvider theme={lightTheme}>
      <Toaster toasterId={TOASTER_ID} />
      <div className={styles.root}>
        {route.page === 'availability' ? (
          <AvailabilityScreen key={`${route.code}/${route.outcome}`} code={route.code} outcome={route.outcome} />
        ) : route.page === 'register' ? (
          <RegisterScreen key={route.code} code={route.code} result={route.result} />
        ) : route.page === 'setup' ? (
          <SetupScreen key={route.code} code={route.code} onSignedIn={signedIn} />
        ) : route.page === 'join' ? (
          <JoinScreen key={route.code} code={route.code} onSignedIn={signedIn} />
        ) : checking ? (
          <div className={styles.checking}>
            <Spinner size="large" label="Signing in..." />
          </div>
        ) : session === null ? (
          <LoginScreen
            key={route.page}
            recovering={route.page === 'recover'}
            discordOutcome={route.page === 'discord' ? route.outcome : null}
            onSignedIn={signedIn}
          />
        ) : (
          <SessionProvider value={{ ...session, refresh: () => void load() }}>
            <SignedIn onSignOut={signOut} />
          </SessionProvider>
        )}
      </div>
    </FluentProvider>
  )
}
