import { useState } from 'react'

// Search and pages for a list that is already loaded. Searching ignores letter case and goes
// back to the first page.
export function usePagedSearch<T>(items: T[], textOf: (item: T) => string, pageSize: number) {
  const [search, setSearchText] = useState('')
  const [requestedPage, setPage] = useState(0)
  const needle = search.trim().toLowerCase()
  const matching = needle === '' ? items : items.filter((item) => textOf(item).toLowerCase().includes(needle))
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize))
  const page = Math.min(requestedPage, pageCount - 1)
  const first = page * pageSize
  return {
    search,
    setSearch: (value: string) => {
      setSearchText(value)
      setPage(0)
    },
    page,
    setPage,
    pageCount,
    first,
    total: matching.length,
    visible: matching.slice(first, first + pageSize),
  }
}
