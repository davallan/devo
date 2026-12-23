import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  searchSemanticBible,
  type SemanticBibleSearchFilters,
} from '@/features/bible/lib/semanticSearchSync'

const SEMANTIC_SEARCH_DEBOUNCE_MS = 280

/** Debounced TanStack Query hook for client-side semantic vector search over BSB passages. */
export function useSemanticBibleSearchQuery(
  rawQuery: string,
  filters: SemanticBibleSearchFilters,
  enabled: boolean,
) {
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

  return useQuery({
    queryKey: [
      'bible-semantic-search',
      debouncedQuery,
      filters.testament ?? 'all',
      filters.bookId ?? 'all',
      filters.limit ?? 25,
    ] as const,
    queryFn: () => searchSemanticBible(debouncedQuery, filters),
    enabled: enabled && hasQueryableInput,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    gcTime: 1000 * 60 * 10,
    refetchOnWindowFocus: false,
    retry: 0,
  })
}
