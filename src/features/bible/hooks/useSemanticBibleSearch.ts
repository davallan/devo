import { useEffect, useState, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  getSemanticSyncState,
  searchSemanticBible,
  subscribeSemanticSync,
  type SemanticBibleSearchFilters,
} from '@/features/bible/lib/semanticSearchSync'

const SEMANTIC_SEARCH_DEBOUNCE_MS = 280

/** Debounced TanStack Query hook for client-side semantic vector search over BSB passages. */
export function useSemanticBibleSearchQuery(
  rawQuery: string,
  filters: SemanticBibleSearchFilters,
  enabled: boolean,
) {
  const sync = useSyncExternalStore(subscribeSemanticSync, getSemanticSyncState)
  const [debouncedQuery, setDebouncedQuery] = useState(rawQuery.trim())

  useEffect(() => {
    const trimmed = rawQuery.trim()
    if (!trimmed) {
      const id = window.setTimeout(() => setDebouncedQuery(''), 0)
      return () => window.clearTimeout(id)
    }
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), SEMANTIC_SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [rawQuery])

  const hasQueryableInput = debouncedQuery.length >= 3
  const testamentKey = filters.testament ?? 'all'
  const bookKey = filters.bookId ?? 'all'
  const modeKey = sync.rerankerEnabled ? 'rerank' : 'base'
  const queryKey = [
    'bible-semantic-search',
    debouncedQuery,
    testamentKey,
    bookKey,
    filters.limit ?? 25,
    modeKey,
  ] as const

  return useQuery({
    queryKey,
    queryFn: () => searchSemanticBible(debouncedQuery, filters),
    enabled: enabled && hasQueryableInput,
    // Keep previous page only when expanding `limit` for the exact same query and scope;
    // any new query or filter change clears stale hits so loading placeholders appear cleanly.
    placeholderData: (previousData, previousQuery) => {
      const prevKey = previousQuery?.queryKey
      if (
        previousData &&
        Array.isArray(prevKey) &&
        prevKey[1] === debouncedQuery &&
        prevKey[2] === testamentKey &&
        prevKey[3] === bookKey &&
        prevKey[5] === modeKey
      ) {
        return previousData
      }
      return undefined
    },
    staleTime: Infinity,
    gcTime: 1000 * 60 * 10,
    refetchOnWindowFocus: false,
    retry: 0,
  })
}
