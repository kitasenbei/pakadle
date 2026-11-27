import {
  Avatar,
  Body1,
  Button,
  Caption1,
  MessageBar,
  MessageBarBody,
  Spinner,
  Subtitle1,
  Title2,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { CheckmarkRegular, GlobeClockRegular } from '@fluentui/react-icons'
import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api'
import { viewerTimeZone } from '../availability'
import { AvailabilityGrid } from './AvailabilityGrid'
import { AuthCard } from './LoginScreen'
import { Note } from './Note'
import { DiscordButton } from './RegisterScreen'

const useStyles = makeStyles({
  muted: {
    color: tokens.colorNeutralForeground3,
  },
  // The player's avatar sits on the card's top edge, half outside it, with their name below.
  badge: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalXS,
    marginTop: `calc(-1 * ${tokens.spacingVerticalXXL} - 36px)`,
  },
  avatar: {
    border: `4px solid ${tokens.colorNeutralBackground1}`,
    borderRadius: tokens.borderRadiusCircular,
    boxShadow: tokens.shadow8,
  },
  count: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
  },
})

const OUTCOMES: Record<string, { title: string; body: string }> = {
  mismatch: {
    title: 'This link belongs to someone else',
    body: "The Discord account you used isn't the one that registered. Sign in to Discord as the right account and open the link again.",
  },
  cancelled: { title: 'Nothing changed', body: 'You went back before finishing on Discord.' },
  failed: {
    title: 'Something went wrong',
    body: "Discord didn't finish the request. Give it another try in a moment.",
  },
  invalid: {
    title: "This link isn't valid",
    body: 'It may have been replaced with a new one. Ask the organizer for the current link.',
  },
}

export interface AvailabilityScreenProps {
  code: string
  outcome: string | null
}

// A player's own page for marking when they're free. They prove with Discord that they're the
// player first, so a forwarded link is no use to anyone else.
export function AvailabilityScreen({ code, outcome }: AvailabilityScreenProps) {
  const styles = useStyles()
  const [page, setPage] = useState<Awaited<ReturnType<typeof api.getAvailabilityPage>> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [slots, setSlots] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const timeZone = viewerTimeZone()

  useEffect(() => {
    api
      .getAvailabilityPage(code)
      .then((loaded) => {
        setPage(loaded)
        setSlots(new Set(loaded.availability?.slots ?? []))
      })
      .catch((reason: unknown) => setError(errorMessage(reason)))
  }, [code])

  const stop = (event: { preventDefault: () => void }) => event.preventDefault()
  const shown = outcome ? OUTCOMES[outcome] : undefined

  if (shown || error !== null) {
    const message = shown ?? OUTCOMES.invalid!
    return (
      <AuthCard onSubmit={stop}>
        <Title2>{message.title}</Title2>
        <Body1>{message.body}</Body1>
        {shown && outcome !== 'invalid' && (
          <Button as="a" href={`#/availability/${code}`} appearance="primary">
            Back
          </Button>
        )}
      </AuthCard>
    )
  }

  if (page === null) {
    return (
      <AuthCard onSubmit={stop}>
        <Spinner label="Loading..." />
      </AuthCard>
    )
  }

  const badge = (
    <div className={styles.badge}>
      <Avatar
        className={styles.avatar}
        size={72}
        name={page.participant_name}
        image={page.avatar_url ? { src: page.avatar_url, alt: '' } : undefined}
      />
      <Subtitle1>{page.participant_name}</Subtitle1>
    </div>
  )

  if (!page.signed_in) {
    return (
      <AuthCard onSubmit={stop}>
        {badge}
        <Title2>When can you play?</Title2>
        <Body1>
          <strong>{page.participant_name}</strong>, the organizer of <strong>{page.event_name}</strong>, wants to know
          when you're free. Confirm it's you with Discord, then mark the hours that work for you.
        </Body1>
        <DiscordButton href={`/api/availability/${encodeURIComponent(code)}/discord`}>
          Continue with Discord
        </DiscordButton>
      </AuthCard>
    )
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.saveAvailability(code, [...slots], timeZone)
      setSaved(true)
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard wide onSubmit={stop}>
      {badge}
      <Title2>When can you play?</Title2>
      <Body1>
        Mark the hours you're free for <strong>{page.event_name}</strong>. Press and drag to mark several at once, and
        use the arrows to move between weeks.
      </Body1>
      <Note icon={<GlobeClockRegular />}>
        Times are in your time zone, <strong>{timeZone}</strong>.
      </Note>
      <AvailabilityGrid
        slots={slots}
        onChange={(next) => {
          setSlots(next)
          setSaved(false)
        }}
      />
      {saved && (
        <MessageBar intent="success">
          <MessageBarBody>Saved. The organizer can see it now, and you can come back to change it.</MessageBarBody>
        </MessageBar>
      )}
      <div className={styles.actions}>
        <span className={styles.count}>
          <Caption1 className={styles.muted}>{slots.size / 2} hours marked</Caption1>
          {slots.size > 0 && (
            <Button
              appearance="transparent"
              size="small"
              onClick={() => {
                setSlots(new Set())
                setSaved(false)
              }}
            >
              Unmark all
            </Button>
          )}
        </span>
        <Button
          appearance="primary"
          disabled={busy}
          icon={saved ? <CheckmarkRegular /> : undefined}
          onClick={() => void save()}
        >
          {saved ? 'Saved' : 'Save'}
        </Button>
      </div>
    </AuthCard>
  )
}
