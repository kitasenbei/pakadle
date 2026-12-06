import { Link, Toast, ToastTitle, useToastController } from '@fluentui/react-components'
import { type ReactNode, useCallback, useMemo } from 'react'
import { errorMessage } from '../api/client'

export const TOASTER_ID = 'app-toaster'

export interface Notify {
  error: (reason: unknown) => void
  // A short confirmation, with an optional action such as Undo.
  success: (message: ReactNode, action?: { label: string; onClick: () => void }) => void
}

export function useNotify(): Notify {
  const { dispatchToast } = useToastController(TOASTER_ID)

  const error = useCallback(
    (reason: unknown) => {
      dispatchToast(
        <Toast>
          <ToastTitle>{errorMessage(reason)}</ToastTitle>
        </Toast>,
        { intent: 'error' },
      )
    },
    [dispatchToast],
  )

  const success = useCallback(
    (message: ReactNode, action?: { label: string; onClick: () => void }) => {
      dispatchToast(
        <Toast>
          <ToastTitle action={action ? <Link onClick={action.onClick}>{action.label}</Link> : undefined}>
            {message}
          </ToastTitle>
        </Toast>,
        { intent: 'success', timeout: 8000 },
      )
    },
    [dispatchToast],
  )

  return useMemo(() => ({ error, success }), [error, success])
}
