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
import { CursorClickRegular } from '@fluentui/react-icons'
import { type MouseEvent, useState } from 'react'
import { api } from '../../api/client'
import { keys, useAction } from '../../api/queries'
import { useNotify } from '../../hooks/useNotify'
import { Note } from '../../components/Note'

const useStyles = makeStyles({
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
  picker: {
    position: 'relative',
    alignSelf: 'center',
    lineHeight: 0,
    cursor: 'crosshair',
  },
  image: {
    maxWidth: '100%',
    maxHeight: '50vh',
    borderRadius: tokens.borderRadiusMedium,
  },
  marker: {
    position: 'absolute',
    width: '18px',
    height: '18px',
    marginLeft: '-9px',
    marginTop: '-9px',
    borderRadius: tokens.borderRadiusCircular,
    border: `3px solid ${tokens.colorNeutralBackground1}`,
    boxShadow: `0 0 0 1px ${tokens.colorNeutralForeground1}, ${tokens.shadow8}`,
    backgroundColor: tokens.colorBrandBackground,
    pointerEvents: 'none',
  },
  preview: {
    display: 'block',
    width: '100%',
    height: '68px',
    objectFit: 'cover',
    maskImage: 'linear-gradient(to right, transparent, black 20%, black 80%, transparent)',
  },
})

export interface ImageFocusDialogProps {
  open: boolean
  eventId: number
  imageUrl: string
  focus: [number, number]
  onClose: () => void
}

// Picks the part of an event's image that stays in view wherever it is cropped.
export function ImageFocusDialog({ open, eventId, imageUrl, focus, onClose }: ImageFocusDialogProps) {
  const styles = useStyles()
  const notify = useNotify()
  const [point, setPoint] = useState(focus)
  const [wasOpen, setWasOpen] = useState(open)
  const saveFocus = useAction(
    ([x, y]: [number, number]) => api.updateEvent(eventId, { image_focus_x: x, image_focus_y: y }),
    [keys.event(eventId), keys.events],
    { onSuccess: onClose, onError: notify.error },
  )
  const busy = saveFocus.isPending
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setPoint(focus)
  }

  const pick = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = Math.min(100, Math.max(0, ((event.clientX - box.left) / box.width) * 100))
    const y = Math.min(100, Math.max(0, ((event.clientY - box.top) / box.height) * 100))
    setPoint([Math.round(x * 10) / 10, Math.round(y * 10) / 10])
  }

  const save = () => saveFocus.mutate(point)

  return (
    <Dialog open={open} onOpenChange={(_, data) => !data.open && !busy && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Choose what to show</DialogTitle>
          <DialogContent>
            <div className={styles.content}>
              <Note icon={<CursorClickRegular />}>
                Click the part of the image you want to keep in view. It's used for the banner, the event's card and its
                registration page.
              </Note>
              <div className={styles.picker} onClick={pick} role="presentation">
                <img className={styles.image} src={imageUrl} alt="" />
                <span className={styles.marker} style={{ left: `${point[0]}%`, top: `${point[1]}%` }} />
              </div>
              <Field label="Banner preview">
                <img
                  className={styles.preview}
                  src={imageUrl}
                  alt=""
                  style={{ objectPosition: `${point[0]}% ${point[1]}%` }}
                />
              </Field>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button appearance="primary" disabled={busy} onClick={save}>
              Save
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
