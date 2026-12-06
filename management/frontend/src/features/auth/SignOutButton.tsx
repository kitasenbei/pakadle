import { Button, Tooltip } from '@fluentui/react-components'
import { SignOutRegular } from '@fluentui/react-icons'
import { useState } from 'react'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { useSignOut } from './session'

export function SignOutButton({ labelled = false }: { labelled?: boolean }) {
  const [open, setOpen] = useState(false)
  const onSignOut = useSignOut()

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
        title="Sign out?"
        confirmLabel="Sign out"
        busy={false}
        onConfirm={onSignOut}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
