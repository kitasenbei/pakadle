import { useEffect, useState } from 'react'
import { api } from '../api'

export function useEventBackground(eventId: number, version: string | null, enabled: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled) {
      setUrl(null)
      return
    }
    let cancelled = false
    let created: string | null = null
    api
      .getEventBackground(eventId)
      .then((blob) => {
        if (!cancelled) {
          created = URL.createObjectURL(blob)
          setUrl(created)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUrl(null)
        }
      })
    return () => {
      cancelled = true
      if (created !== null) {
        URL.revokeObjectURL(created)
      }
    }
  }, [eventId, version, enabled])

  return url
}
