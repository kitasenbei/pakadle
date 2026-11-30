import { Toast, ToastTitle, useToastController } from '@fluentui/react-components'
import { useCallback, useMemo } from 'react'
import { errorMessage } from '../api/client'

export const TOASTER_ID = 'app-toaster'

export interface Notify {
  error: (reason: unknown) => void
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

  return useMemo(() => ({ error }), [error])
}
