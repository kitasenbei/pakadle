import { Button, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Tooltip } from '@fluentui/react-components'
import { ArrowUploadRegular, DeleteRegular, ImageRegular } from '@fluentui/react-icons'
import { type ChangeEvent, useRef } from 'react'
import { api } from '../../api/client'
import { keys, useAction } from '../../api/queries'
import { useNotify } from '../../hooks/useNotify'
import { useSession } from '../auth/session'
import { makeThumbnail } from './images'

export interface BackgroundMenuProps {
  eventId: number
  hasBackground: boolean
}

export function BackgroundMenu({ eventId, hasBackground }: BackgroundMenuProps) {
  const notify = useNotify()
  const { limits } = useSession().meta
  const input = useRef<HTMLInputElement>(null)
  const change = useAction((action: () => Promise<unknown>) => action(), [keys.event(eventId), keys.events], {
    onError: notify.error,
  })
  const run = (action: () => Promise<unknown>) => change.mutate(action)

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
    run(async () => {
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
            <Button appearance="subtle" icon={<ImageRegular />} disabled={change.isPending} />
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
              onClick={() => run(() => api.deleteEventBackground(eventId))}
            >
              Remove image
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    </>
  )
}
