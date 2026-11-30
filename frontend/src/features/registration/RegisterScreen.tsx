import { Body1, Button, Spinner, Title2, makeStyles, tokens } from '@fluentui/react-components'
import { CheckmarkCircleFilled, PeopleQueueRegular, ShieldLockRegular } from '@fluentui/react-icons'
import { useQuery } from '@tanstack/react-query'
import { queries } from '../../api/queries'
import { AuthCard } from '../auth/AuthCard'
import { DiscordButton } from '../auth/DiscordButton'
import { Note } from '../../components/Note'

const useStyles = makeStyles({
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
  const query = useQuery({ ...queries.registrationPage(code), retry: false })
  const event = query.data ?? null

  const shown = result && result in RESULTS ? RESULTS[result as Result] : null
  const start = `/api/register/${encodeURIComponent(code)}/discord`
  const stop = (formEvent: { preventDefault: () => void }) => formEvent.preventDefault()

  if (query.isError) {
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
          {event.waitlist && (
            <Note icon={<PeopleQueueRegular />}>
              Every player spot is taken right now. You can still sign up, and the organizer can confirm you if one
              frees up.
            </Note>
          )}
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
