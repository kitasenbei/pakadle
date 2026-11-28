import { Button, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Tooltip } from '@fluentui/react-components'
import { ArrowUploadRegular, DeleteRegular, ImageRegular } from '@fluentui/react-icons'
import { type ChangeEvent, useRef, useState } from 'react'
import { api } from '../api'
import { useNotify } from '../hooks/useNotify'
import { useSession } from '../session'
import { makeThumbnail } from '../thumbnail'

export interface BackgroundMenuProps {
  eventId: number
  hasBackground: boolean
  onChanged: () => void
}

export function BackgroundMenu({ eventId, hasBackground, onChanged }: BackgroundMenuProps) {
  const notify = useNotify()
  const { limits } = useSession().meta
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await action()
      onChanged()
    } catch (reason) {
      notify.error(reason)
    } finally {
      setBusy(false)
    }
  }

  const upload = (change: ChangeEvent<HTMLInputElement>) => {
    const file = change.target.files?.[0]
    change.target.value = ''
    if (!file) {
      return
    }
    if (file.size > limits.background_bytes) {
      notify.error(`The image must be ${limits.background_bytes / 1024 / 1024} MB or smaller`)
      return
    }
    void run(async () => {
      await api.uploadEventBackground(eventId, file)
      // Without a thumbnail the list shows the full image, so a failure here costs nothing else.
      await makeThumbnail(file)
        .then((thumbnail) => api.uploadEventThumbnail(eventId, thumbnail))
        .catch(() => undefined)
    })
  }

  return (
    <>
      <input ref={input} type="file" accept={limits.background_types.join(',')} hidden onChange={upload} />
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <Tooltip content="Event image" relationship="label">
            <Button appearance="subtle" icon={<ImageRegular />} disabled={busy} />
          </Tooltip>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem icon={<ArrowUploadRegular />} onClick={() => input.current?.click()}>
              {hasBackground ? 'Replace image' : 'Upload image'}
            </MenuItem>
            <MenuItem
              icon={<DeleteRegular />}
              disabled={!hasBackground}
              onClick={() => void run(() => api.deleteEventBackground(eventId))}
            >
              Remove image
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    </>
  )
}
