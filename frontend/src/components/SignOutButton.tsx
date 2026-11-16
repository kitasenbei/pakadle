import { Button, Text, Tooltip } from '@fluentui/react-components'
import { SignOutRegular } from '@fluentui/react-icons'
import { useState } from 'react'
import { ConfirmDialog } from './ConfirmDialog'

export interface SignOutButtonProps {
  labelled?: boolean
  onSignOut: () => void
}

export function SignOutButton({ labelled = false, onSignOut }: SignOutButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      {labelled ? (
        <Button icon={<SignOutRegular />} onClick={() => setOpen(true)}>
          Sign out
        </Button>
      ) : (
        <Tooltip content="Sign out" relationship="label">
          <Button icon={<SignOutRegular />} onClick={() => setOpen(true)} />
        </Tooltip>
      )}
      <ConfirmDialog
        open={open}
        title="Sign out"
        confirmLabel="Sign out"
        busy={false}
        onConfirm={onSignOut}
        onClose={() => setOpen(false)}
      >
        <Text>You will need your access token to sign in again.</Text>
      </ConfirmDialog>
    </>
  )
}
