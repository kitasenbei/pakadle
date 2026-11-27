import { Body1, Button, Spinner, Title2, makeStyles, tokens } from '@fluentui/react-components'
import { CheckmarkCircleFilled, ShieldLockRegular } from '@fluentui/react-icons'
import { useEffect, useState } from 'react'
import { errorMessage } from '../api'
import { api } from '../api'
import { AuthCard } from './LoginScreen'
import { Note } from './Note'

const useStyles = makeStyles({
  discord: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingHorizontalS,
    minHeight: '44px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: '#5865f2',
    color: '#ffffff',
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase400,
    textDecoration: 'none',
    ':hover': { backgroundColor: '#4752c4' },
    ':active': { backgroundColor: '#3c45a5' },
    ':focus-visible': {
      outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '2px',
    },
  },
  note: {
    display: 'flex',
    gap: tokens.spacingHorizontalXS,
    color: tokens.colorNeutralForeground3,
  },
  noteIcon: {
    flexShrink: 0,
    marginTop: '2px',
  },
  // The event's image as a cover across the top of the card: flush with its edges, rounded only
  // where the card is, so it reads as part of the card.
  cover: {
    display: 'block',
    margin: `calc(-1 * ${tokens.spacingVerticalXXL}) calc(-1 * ${tokens.spacingVerticalXXL}) 0`,
    width: `calc(100% + 2 * ${tokens.spacingVerticalXXL})`,
    height: '150px',
    objectFit: 'cover',
    borderRadius: `${tokens.borderRadiusMedium} ${tokens.borderRadiusMedium} 0 0`,
  },
  done: {
    fontSize: '40px',
    color: tokens.colorPaletteGreenForeground1,
  },
})

// Discord's mark, drawn inline so nothing is loaded from Discord until the player chooses to go there.
function DiscordMark() {
  return (
    <svg width="22" height="17" viewBox="0 0 127.14 96.36" aria-hidden fill="currentColor">
      <path d="M107.7 8.07A105.15 105.15 0 0 0 81.47 0a72.06 72.06 0 0 0-3.36 6.83 97.68 97.68 0 0 0-29.11 0A72.37 72.37 0 0 0 45.64 0a105.89 105.89 0 0 0-26.25 8.09C2.79 32.65-1.71 56.6.54 80.21a105.73 105.73 0 0 0 32.17 16.15 77.7 77.7 0 0 0 6.89-11.11 68.42 68.42 0 0 1-10.85-5.18c.91-.66 1.8-1.34 2.66-2a75.57 75.57 0 0 0 64.32 0c.87.71 1.76 1.39 2.66 2a68.68 68.68 0 0 1-10.87 5.19 77 77 0 0 0 6.89 11.1 105.25 105.25 0 0 0 32.19-16.14c2.64-27.38-4.51-51.11-18.9-72.15ZM42.45 65.69C36.18 65.69 31 60 31 53s5-12.74 11.43-12.74S54 46 53.89 53s-5.05 12.69-11.44 12.69Zm42.24 0C78.41 65.69 73.25 60 73.25 53s5-12.74 11.44-12.74S96.23 46 96.12 53s-5.04 12.69-11.43 12.69Z" />
    </svg>
  )
}

// Discord's blurple button, for the pages where a player continues with Discord.
export function DiscordButton({ href, children }: { href: string; children: string }) {
  const styles = useStyles()
  return (
    <a className={styles.discord} href={href}>
      <DiscordMark />
      {children}
    </a>
  )
}

type Result = 'added' | 'already' | 'closed' | 'full' | 'cancelled' | 'failed' | 'unavailable'

const RESULTS: Record<Result, { title: (event: string) => string; body: string; again?: boolean; ok?: boolean }> = {
  added: {
    title: (event) => `You've been registered for ${event}`,
    body: "The organizer will look over your registration and confirm your spot. There's nothing else you need to do here.",
    ok: true,
  },
  already: {
    title: (event) => `You're already registered for ${event}`,
    body: 'This Discord account is already on the list for this event.',
    ok: true,
  },
  closed: {
    title: (event) => `Registration for ${event} is closed`,
    body: "This event isn't taking registrations right now, but the organizer may open them again later.",
  },
  full: {
    title: (event) => `${event} is full`,
    body: 'Every spot has been taken. If one opens up, the organizer can let you know.',
  },
  cancelled: {
    title: () => 'Registration cancelled',
    body: 'You went back before finishing on Discord. Nothing was shared with us.',
    again: true,
  },
  unavailable: {
    title: () => "Registration isn't available",
    body: "You can't register for this event. If you think this is a mistake, contact the organizer.",
  },
  failed: {
    title: () => 'Something went wrong',
    body: "Discord didn't finish the request. Give it another try in a moment.",
    again: true,
  },
}

export interface RegisterScreenProps {
  code: string
  result: string | null
}

// What a player sees when an organizer shares an event's registration link. Signing up needs only
// Discord; no Pakadle Management account is made.
export function RegisterScreen({ code, result }: RegisterScreenProps) {
  const styles = useStyles()
  const [event, setEvent] = useState<Awaited<ReturnType<typeof api.getRegistrationPage>> | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api
      .getRegistrationPage(code)
      .then(setEvent)
      .catch((reason: unknown) => setError(errorMessage(reason)))
  }, [code])

  const shown = result && result in RESULTS ? RESULTS[result as Result] : null
  const start = `/api/register/${encodeURIComponent(code)}/discord`
  const stop = (formEvent: { preventDefault: () => void }) => formEvent.preventDefault()

  if (error !== null) {
    return (
      <AuthCard onSubmit={stop}>
        <Title2>This link isn't valid</Title2>
        <Body1>It may have been replaced with a new one. Ask the organizer for the current link.</Body1>
      </AuthCard>
    )
  }

  if (event === null) {
    return (
      <AuthCard onSubmit={stop}>
        <Spinner label="Loading the event..." />
      </AuthCard>
    )
  }

  const cover = event.has_background ? (
    <img
      className={styles.cover}
      src={`/api/register/${encodeURIComponent(code)}/background`}
      style={{ objectPosition: `${event.image_focus[0]}% ${event.image_focus[1]}%` }}
      alt=""
    />
  ) : null

  if (shown) {
    return (
      <AuthCard onSubmit={stop}>
        {cover}
        {shown.ok && <CheckmarkCircleFilled className={styles.done} />}
        <Title2>{shown.title(event.event_name)}</Title2>
        <Body1>{shown.body}</Body1>
        {shown.again && (
          <Button as="a" href={`#/register/${code}`} appearance="primary">
            Back to registration
          </Button>
        )}
      </AuthCard>
    )
  }

  const unavailable = !event.open ? RESULTS.closed : event.full ? RESULTS.full : null

  return (
    <AuthCard onSubmit={stop}>
      {cover}
      <Title2>{event.event_name}</Title2>
      {unavailable ? (
        <>
          <Body1>
            <strong>{unavailable.title(event.event_name)}.</strong> {unavailable.body}
          </Body1>
        </>
      ) : (
        <>
          <Body1>Register for this event with your Discord account, and the organizer will confirm your spot.</Body1>
          <DiscordButton href={start}>Register with Discord</DiscordButton>
          <Note icon={<ShieldLockRegular />}>
            {event.avatars
              ? "Your Discord display name and avatar will show on this event's participant list. No Pakadle Management account is created."
              : "Only your Discord display name will show on this event's participant list. No Pakadle Management account is created."}
          </Note>
        </>
      )}
    </AuthCard>
  )
}
