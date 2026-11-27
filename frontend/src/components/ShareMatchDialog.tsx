import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { DatePicker } from '@fluentui/react-datepicker-compat'
import { CalendarClockRegular, CheckmarkRegular, CopyRegular, GlobeClockRegular } from '@fluentui/react-icons'
import { TimePicker, formatDateToTimeString } from '@fluentui/react-timepicker-compat'
import { useEffect, useState } from 'react'
import { type MatchAvailability, api } from '../api'
import type { Match } from '../types'
import { vocabulary } from '../vocabulary'
import { Note } from './Note'

const useStyles = makeStyles({
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
  when: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) 130px',
    gap: tokens.spacingHorizontalM,
  },
  // Fluent's pickers bring a minimum width; let them take only their share of the row.
  picker: {
    width: '100%',
    minWidth: 0,
    '& input': {
      width: '100%',
      minWidth: 0,
    },
  },
  // The message is shown, not edited: selectable text with no field to type into.
  free: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
  windows: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
  },
  preview: {
    margin: 0,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    backgroundColor: tokens.colorNeutralBackground3,
    borderRadius: tokens.borderRadiusMedium,
    userSelect: 'all',
  },
})

function sameMoment(a: Date | null, b: Date | null): boolean {
  return a === b || (a !== null && b !== null && a.getTime() === b.getTime())
}

// A message ready to paste into Discord. Times use Discord's timestamp syntax, which every
// reader sees in their own time zone, with a live "in 3 hours" next to it.
export function shareText(match: Match, eventName: string, when: Date | null): string {
  const round = match.round_name ?? `${vocabulary.match.One} ${match.id}`
  const sides = match.slots.map((slot) => slot.participant_name ?? vocabulary.emptySide).join(' vs ')
  const lines = [`**${eventName} · ${round}**`, sides]
  if (when) {
    const seconds = Math.floor(when.getTime() / 1000)
    lines.push(`<t:${seconds}:F> (<t:${seconds}:R>)`)
  }
  if (match.referee_name) lines.push(`Referee: ${match.referee_name}`)
  if (match.match_link) lines.push(`Link: ${match.match_link}`)
  return lines.join('\n')
}

const SLOT_MS = 30 * 60 * 1000
const MIN_SLOTS = 2
const MAX_WINDOWS = 6

// Shared half-hours joined into stretches of at least an hour, earliest first.
function freeWindows(slots: number[]): Array<{ start: Date; end: Date }> {
  const windows: Array<{ start: Date; end: Date }> = []
  let first = -1
  let last = -1
  const close = () => {
    if (first >= 0 && last - first + 1 >= MIN_SLOTS) {
      windows.push({ start: new Date(first * SLOT_MS), end: new Date((last + 1) * SLOT_MS) })
    }
  }
  for (const slot of slots) {
    if (slot === last + 1) {
      last = slot
    } else {
      close()
      first = slot
      last = slot
    }
  }
  close()
  return windows.slice(0, MAX_WINDOWS)
}

function windowLabel({ start, end }: { start: Date; end: Date }): string {
  const day = start.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
  const time = (date: Date) => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return `${day} · ${time(start)} – ${time(end)}`
}

function names(list: string[]) {
  return list.map((name, index) => (
    <span key={name}>
      {index > 0 ? (index === list.length - 1 ? ' and ' : ', ') : ''}
      <strong>{name}</strong>
    </span>
  ))
}

// The organizer's shortcut: when everyone in the match said they're free, as times to pick.
function FreeTimes({
  matchId,
  picked,
  onPick,
}: {
  matchId: number
  picked: Date | null
  onPick: (start: Date) => void
}) {
  const styles = useStyles()
  const [found, setFound] = useState<MatchAvailability | null>(null)

  useEffect(() => {
    setFound(null)
    api
      .getMatchAvailability(matchId)
      .then(setFound)
      .catch(() => setFound(null))
  }, [matchId])

  if (!found) return null
  const marked = found.players.filter((player) => player.status === 'set')
  const waiting = found.players.filter((player) => player.status === 'not_set')
  const notDiscord = found.players.filter((player) => player.status === 'not_discord')
  if (marked.length === 0 && waiting.length === 0) return null
  const windows = freeWindows(found.common)

  return (
    <Field label="Participants' availability">
      <div className={styles.free}>
        {marked.length > 0 && windows.length > 0 && (
          <div className={styles.windows}>
            {windows.map((window) => (
              <Button
                key={window.start.getTime()}
                size="small"
                appearance={picked?.getTime() === window.start.getTime() ? 'primary' : 'outline'}
                onClick={() => onPick(window.start)}
              >
                {windowLabel(window)}
              </Button>
            ))}
          </div>
        )}
        {marked.length > 0 && windows.length === 0 && waiting.length === 0 && (
          <Note icon={<CalendarClockRegular />}>There's no time in the coming weeks when everyone is free.</Note>
        )}
        {waiting.length > 0 && (
          <Note icon={<CalendarClockRegular />}>
            {names(waiting.map((player) => player.name))} {waiting.length === 1 ? "hasn't" : "haven't"} marked their
            hours yet. Their link is in the Availability column of the participants list.
          </Note>
        )}
        {notDiscord.length > 0 && (
          <Note>
            {names(notDiscord.map((player) => player.name))} didn't register with Discord. Their hours aren't included.
          </Note>
        )}
      </div>
    </Field>
  )
}

export interface ShareMatchDialogProps {
  match: Match | null
  eventName: string
  // Shows when the players are all free, for those who manage the event's participants.
  showFreeTimes: boolean
  // Present when the viewer may change the match: the time they pick is saved on it.
  onSaveTime?: (match: Match, scheduledTime: string | null) => void
  onClose: () => void
}

export function ShareMatchDialog({ match, eventName, showFreeTimes, onSaveTime, onClose }: ShareMatchDialogProps) {
  const styles = useStyles()
  const [shown, setShown] = useState<Match | null>(null)
  const [day, setDay] = useState<Date | null>(null)
  const [time, setTime] = useState<Date | null>(null)
  const [timeText, setTimeText] = useState('')
  const [copied, setCopied] = useState(false)
  if (match !== null && match !== shown) {
    const scheduled = match.scheduled_time ? new Date(match.scheduled_time) : null
    setShown(match)
    setDay(scheduled)
    setTime(scheduled)
    setTimeText(scheduled ? formatDateToTimeString(scheduled) : '')
    setCopied(false)
  }

  // The date and the time are picked apart and put back together in the viewer's time zone.
  const when =
    day && time ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.getHours(), time.getMinutes()) : null
  const problem =
    day && !time ? 'Pick a time too' : !day && (time || timeText.trim() !== '') ? 'Pick a date too' : undefined
  const text = shown ? shareText(shown, eventName, when) : ''

  const pick = (start: Date) => {
    setDay(start)
    setTime(start)
    setTimeText(formatDateToTimeString(start))
    setCopied(false)
  }

  const copy = async () => {
    if (!shown) return
    await navigator.clipboard.writeText(text)
    setCopied(true)
    const before = shown.scheduled_time ? new Date(shown.scheduled_time) : null
    if (onSaveTime && !sameMoment(when, before)) {
      onSaveTime(shown, when ? when.toISOString() : null)
    }
  }

  return (
    <Dialog open={match !== null} onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Share {vocabulary.match.one}</DialogTitle>
          <DialogContent>
            <div className={styles.form}>
              {showFreeTimes && shown && <FreeTimes matchId={shown.id} picked={when} onPick={pick} />}
              <div className={styles.when}>
                <Field label="Date" validationMessage={problem}>
                  <DatePicker
                    className={styles.picker}
                    value={day}
                    placeholder="Pick a date"
                    onSelectDate={(date) => {
                      setDay(date ?? null)
                      setCopied(false)
                    }}
                  />
                </Field>
                <Field label="Time">
                  <TimePicker
                    className={styles.picker}
                    freeform
                    increment={15}
                    placeholder="Pick a time"
                    dateAnchor={day ?? undefined}
                    selectedTime={time}
                    value={timeText}
                    onInput={(event) => setTimeText((event.target as HTMLInputElement).value)}
                    onTimeChange={(_, data) => {
                      setTime(data.selectedTime)
                      setTimeText(data.selectedTimeText ?? '')
                      setCopied(false)
                    }}
                  />
                </Field>
              </div>
              <Field label="Message">
                <pre className={styles.preview}>{text}</pre>
              </Field>
              <Note icon={<GlobeClockRegular />}>
                Paste it into Discord and everyone sees the time in their own time zone.
                {onSaveTime ? ' Copying also saves the time on the match.' : ''}
              </Note>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>
              Close
            </Button>
            <Button
              appearance="primary"
              icon={copied ? <CheckmarkRegular /> : <CopyRegular />}
              disabled={problem !== undefined}
              onClick={() => void copy()}
            >
              {copied ? 'Copied' : 'Copy message'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
