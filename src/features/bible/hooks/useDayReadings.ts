import { type QueryClient, useQuery } from '@tanstack/react-query'
import { getDailyReading, type ReadingPlan } from '@/features/bible/data/readingPlan'
import { ensureDayCache, fetchEsvPassage, getStoredEsvApiKey } from '@/features/bible/lib/esvApi'
import { formatDateKey } from '@/lib/date'

export function esvPassageQueryKey(dateKey: string, reference: string) {
  return ['esv-passage', dateKey, reference] as const
}

/**
 * Rebuilds the ESV passage cache for the given date and plan, evicting any
 * previously cached days so we stay within ESV.org caching limits while
 * prefetching all of the day's passages to avoid repeated API calls.
 */
export function rebuildDayReadingsCache(
  queryClient: QueryClient,
  date: Date,
  planId: ReadingPlan['id'],
): void {
  const dateKey = formatDateKey(date)
  const dailyReading = getDailyReading(date, planId)

  ensureDayCache(dateKey)
  queryClient.removeQueries({
    queryKey: ['esv-passage'],
    predicate: (query) => query.queryKey[1] !== dateKey,
  })

  if (!getStoredEsvApiKey()) return

  for (const passage of dailyReading.passages) {
    void queryClient.prefetchQuery({
      queryKey: esvPassageQueryKey(dateKey, passage.reference),
      queryFn: () => fetchEsvPassage(passage.reference, dateKey),
      staleTime: Infinity,
      gcTime: Infinity,
    })
  }
}

/**
 * Queries a single ESV passage for the active day, reusing any prefetched or
 * day-cached response without issuing duplicate API requests.
 */
export function usePassageQuery(dateKey: string, reference: string | undefined) {
  return useQuery({
    queryKey: esvPassageQueryKey(dateKey, reference ?? ''),
    queryFn: () => fetchEsvPassage(reference!, dateKey),
    enabled: Boolean(reference),
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    retry: (failureCount, error) => {
      const msg = error instanceof Error ? error.message : ''
      if (msg === 'ESV_API_KEY_MISSING' || msg === 'ESV_API_KEY_INVALID') {
        return false
      }
      return failureCount < 1
    },
  })
}
