import { type QueryClient, useQuery } from '@tanstack/react-query'
import { type ChapterRef, getDailyReading, type ReadingPlan } from '@/features/bible/data/readingPlan'
import {
  ensureDayCache,
  fetchBsbChapterAudioTimings,
  fetchBsbPassage,
} from '@/features/bible/lib/bsbApi'
import { formatDateKey } from '@/lib/date'

export function bsbPassageQueryKey(dateKey: string, reference: string) {
  return ['bsb-passage', dateKey, reference] as const
}

/**
 * Rebuilds the BSB passage cache for the given date and plan, evicting any
 * previously cached days while prefetching all of the day's passages.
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
    queryKey: ['bsb-passage'],
    predicate: (query) => query.queryKey[1] !== dateKey,
  })

  for (const passage of dailyReading.passages) {
    if (!passage.chapters || passage.chapters.length === 0) continue
    const chapters = passage.chapters
    void queryClient.prefetchQuery({
      queryKey: bsbPassageQueryKey(dateKey, passage.reference),
      queryFn: () => fetchBsbPassage(passage.reference, chapters, dateKey),
      staleTime: Infinity,
      gcTime: Infinity,
    })
  }
}

/**
 * Queries a single BSB passage for the active day, reusing any prefetched or
 * day-cached response without issuing duplicate API requests.
 */
export function usePassageQuery(
  dateKey: string,
  reference: string | undefined,
  chapters: ChapterRef[] | undefined,
) {
  return useQuery({
    queryKey: bsbPassageQueryKey(dateKey, reference ?? ''),
    queryFn: () => fetchBsbPassage(reference!, chapters!, dateKey),
    enabled: Boolean(reference && chapters && chapters.length > 0),
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    retry: 1,
  })
}

/**
 * Queries verse-level audio timings for a single chapter and reader when available.
 * Timings are an optional progressive enhancement for follow-along highlighting.
 */
export function useChapterAudioTimingsQuery(
  bookId: string | undefined,
  chapter: number | undefined,
  reader: string | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['bsb-audio-timings', bookId ?? '', chapter ?? 0, reader ?? ''] as const,
    queryFn: () => fetchBsbChapterAudioTimings(bookId!, chapter!, reader!),
    enabled: Boolean(enabled && bookId && chapter && reader),
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    retry: 0,
  })
}
