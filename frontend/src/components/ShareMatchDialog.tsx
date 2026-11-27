import {
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Textarea,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { CheckmarkRegular, CopyRegular } from '@fluentui/react-icons'
import { useState } from 'react'
import type { Match } from '../types'
import { vocabulary } from '../vocabulary'

const useStyles = makeStyles({
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
  message: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  muted: {
    color: tokens.colorNeutralForeground3,
  },
})

// datetime-local works in the viewer's own time zone, without seconds or an offset.
function toLocalInput(iso: string): string {
  const date = new Date(iso)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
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

export interface ShareMatchDialogProps {
  match: Match | null
  eventName: string
  // Present when the viewer may change the match: the time they pick is saved on it.
  onSaveTime?: (match: Match, scheduledTime: string | null) => void
  onClose: () => void
}

export function ShareMatchDialog({ match, eventName, onSaveTime, onClose }: ShareMatchDialogProps) {
  const styles = useStyles()
  const [shown, setShown] = useState<Match | null>(null)
  const [when, setWhen] = useState('')
  const [copied, setCopied] = useState(false)
  if (match !== null && match !== shown) {
    setShown(match)
    setWhen(match.scheduled_time ? toLocalInput(match.scheduled_time) : '')
    setCopied(false)
  }

  const date = when === '' ? null : new Date(when)
  const valid = date === null || !Number.isNaN(date.getTime())
  const text = shown && valid ? shareText(shown, eventName, date) : ''

  const copy = async () => {
    if (!shown) return
    await navigator.clipboard.writeText(text)
    setCopied(true)
    const iso = date ? date.toISOString() : null
    const before = shown.scheduled_time ? new Date(shown.scheduled_time).toISOString() : null
    if (onSaveTime && iso !== before) {
      onSaveTime(shown, iso)
    }
  }

  return (
    <Dialog open={match !== null} onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Share {vocabulary.match.one}</DialogTitle>
          <DialogContent>
            <div className={styles.form}>
              <Field label="Date and time" validationMessage={valid ? undefined : 'Pick a valid date and time'}>
                <Input
                  type="datetime-local"
                  value={when}
                  autoFocus
                  onChange={(_, data) => {
                    setWhen(data.value)
                    setCopied(false)
                  }}
                />
              </Field>
              <Field label="Message">
                <Textarea readOnly rows={5} value={text} textarea={{ className: styles.message }} />
              </Field>
              <Caption1 className={styles.muted}>
                Paste it into Discord and everyone sees the time in their own time zone.
                {onSaveTime ? ' Copying also saves the time on the match.' : ''}
              </Caption1>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>
              Close
            </Button>
            <Button
              appearance="primary"
              icon={copied ? <CheckmarkRegular /> : <CopyRegular />}
              disabled={!valid}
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
