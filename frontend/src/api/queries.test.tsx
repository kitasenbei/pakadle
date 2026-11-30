import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { createQueryClient, useAction } from './queries'

describe('useAction', () => {
  it('refetches the queries it names once the change is done, and leaves the rest alone', async () => {
    const client = createQueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    const loads = { touched: 0, untouched: 0 }
    const { result } = renderHook(
      () => ({
        touched: useQuery({ queryKey: ['touched'], queryFn: () => ++loads.touched }),
        untouched: useQuery({ queryKey: ['untouched'], queryFn: () => ++loads.untouched }),
        action: useAction(() => Promise.resolve('done'), [['touched']]),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.touched.data).toBe(1))

    await act(() => result.current.action.mutateAsync())

    await waitFor(() => expect(result.current.touched.data).toBe(2))
    expect(loads.untouched).toBe(1)
  })
})
