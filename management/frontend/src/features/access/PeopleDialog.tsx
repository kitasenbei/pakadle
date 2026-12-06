import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
} from '@fluentui/react-components'
import { useState } from 'react'
import { vocabulary } from '../../vocabulary'
import { useCan } from '../auth/session'
import { AccessManager } from './AccessManager'

export interface PeopleDialogProps {
  open: boolean
  onClose: () => void
}

export function PeopleDialog({ open, onClose }: PeopleDialogProps) {
  // Moderators create accounts and reset passwords here; the owner also has the Owner page.
  const createsAccounts = useCan()('tokens.issue')
  const [wasOpen, setWasOpen] = useState(open)
  const [openCount, setOpenCount] = useState(0)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setOpenCount((total) => total + 1)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!data.open) {
          onClose()
        }
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{vocabulary.person.Many}</DialogTitle>
          <DialogContent>
            {openCount > 0 && (
              <AccessManager key={openCount} sections={createsAccounts ? ['access', 'accounts'] : ['access']} />
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>
              Done
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
