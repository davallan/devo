import { useEffect, useState, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  getSemanticSyncState,
  searchSemanticTimeline,
  subscribeSemanticSync,
  type SemanticTimelineSearchFilters,
} from '@/features/bible/lib/semanticSearchSync'

const SEMANTIC_TIMELINE_DEBOUNCE_MS = 280

/** Debounced TanStack Query hook for client-side semantic vector search over Bible Timeline events. */
export function useSemanticTimelineSearchQuery(
  rawQuery: string,
  filters: SemanticTimelineSearchFilters,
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
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), SEMANTIC_TIMELINE_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [rawQuery])

  const hasQueryableInput = debouncedQuery.length >= 3
  const eraKey = filters.eraId ?? 'all'
  const modeKey = sync.rerankerEnabled ? 'rerank' : 'base'
  const queryKey = [
    'bible-timeline-semantic-search',
    debouncedQuery,
    eraKey,
    filters.limit ?? 40,
    modeKey,
  ] as const

  const query = useQuery({
    queryKey,
    queryFn: () => searchSemanticTimeline(debouncedQuery, filters),
    enabled: enabled && hasQueryableInput,
    staleTime: Infinity,
    gcTime: 1000 * 60 * 10,
    refetchOnWindowFocus: false,
    retry: 0,
  })

  return {
    ...query,
    debouncedQuery,
    isDebouncing: rawQuery.trim().length >= 3 && rawQuery.trim() !== debouncedQuery,
  }
}
