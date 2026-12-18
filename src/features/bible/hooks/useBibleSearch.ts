import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  type BibleSearchFilters,
  searchOfflineBible,
} from '@/features/bible/lib/bibleSearchEngine'
import { parseSearchQuery } from '@/features/bible/lib/bibleSearchTokenizer'

const SEARCH_DEBOUNCE_MS = 160

/** Debounced TanStack Query hook for full-text search against the offline IndexedDB Bible index. */
export function useBibleSearchQuery(
  rawQuery: string,
  filters: BibleSearchFilters,
  enabled: boolean,
) {
  const [debouncedQuery, setDebouncedQuery] = useState(rawQuery)

  useEffect(() => {
    const trimmed = rawQuery.trim()
    if (!trimmed) {
      const id = window.setTimeout(() => setDebouncedQuery(''), 0)
      return () => window.clearTimeout(id)
    }
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [rawQuery])

  const parsed = parseSearchQuery(debouncedQuery)
  const hasQueryableInput =
    parsed.requiredTokens.length > 0 &&
    (parsed.phrases.length > 0 || parsed.requiredTokens.some((token) => token.length >= 2))

  return useQuery({
    queryKey: [
      'bible-search',
      debouncedQuery,
      filters.testament ?? 'all',
      filters.bookId ?? 'all',
      filters.limit ?? 50,
    ] as const,
    queryFn: () => searchOfflineBible(debouncedQuery, filters),
    enabled: enabled && hasQueryableInput,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    gcTime: 1000 * 60 * 10,
    refetchOnWindowFocus: false,
  })
}
