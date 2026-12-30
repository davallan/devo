import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  searchSemanticPalette,
  type SemanticPaletteSearchOptions,
} from '@/features/bible/lib/semanticSearchSync'

const PALETTE_SEMANTIC_DEBOUNCE_MS = 260

/**
 * TanStack Query hook for live semantic results in Command Palette Search Mode.
 * Only activates when the user explicitly enters Search Mode, ensuring zero ONNX/WASM
 * overhead during routine command navigation.
 */
export function useSemanticPaletteSearchQuery(
  rawQuery: string,
  options: SemanticPaletteSearchOptions & {
    enabled: boolean
  },
) {
  const trimmed = rawQuery.trim()
  const [debouncedQuery, setDebouncedQuery] = useState('')

  useEffect(() => {
    if (!options.enabled || trimmed.length < 3) {
      const id = window.setTimeout(() => setDebouncedQuery(''), 0)
      return () => window.clearTimeout(id)
    }
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), PALETTE_SEMANTIC_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [trimmed, options.enabled])

  const shouldQuery = options.enabled && debouncedQuery.length >= 3

  const query = useQuery({
    queryKey: [
      'palette-semantic-search',
      debouncedQuery,
      options.includeTimeline ? 'with-timeline' : 'bible-only',
      options.bibleLimit ?? 4,
      options.timelineLimit ?? 4,
    ] as const,
    queryFn: () =>
      searchSemanticPalette(debouncedQuery, {
        includeTimeline: options.includeTimeline,
        bibleLimit: options.bibleLimit ?? 4,
        timelineLimit: options.timelineLimit ?? 4,
      }),
    enabled: shouldQuery,
    staleTime: Infinity,
    gcTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
    retry: 0,
  })

  return {
    ...query,
    debouncedQuery,
    isActive: shouldQuery,
    isDebouncing: options.enabled && trimmed.length >= 3 && trimmed !== debouncedQuery,
    isPendingSearch:
      options.enabled &&
      trimmed.length >= 3 &&
      (trimmed !== debouncedQuery || (shouldQuery && (query.isPending || query.isFetching))),
  }
}
