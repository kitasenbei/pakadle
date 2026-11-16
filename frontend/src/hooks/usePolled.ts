import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../api'

export interface Polled<T> {
  data: T | null
  error: string | null
  loading: boolean
  refresh: () => void
}

export function usePolled<T>(fetcher: (() => Promise<T>) | null, key: string, intervalMs = 3000): Polled<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(fetcher !== null)
  const [tick, setTick] = useState(0)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  const enabled = fetcher !== null

  useEffect(() => {
    setData(null)
    setError(null)
    setLoading(enabled)
  }, [key, enabled])

  useEffect(() => {
    if (!enabled) {
      return
    }
    let cancelled = false
    const load = () => {
      const current = fetcherRef.current
      if (!current) {
        return
      }
      current()
        .then((result) => {
          if (!cancelled) {
            setData(result)
            setError(null)
          }
        })
        .catch((reason: unknown) => {
          if (!cancelled) {
            setError(errorMessage(reason))
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false)
          }
        })
    }
    load()
    const timer = setInterval(load, intervalMs)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [key, enabled, intervalMs, tick])

  const refresh = useCallback(() => setTick((value) => value + 1), [])

  return { data, error, loading, refresh }
}
