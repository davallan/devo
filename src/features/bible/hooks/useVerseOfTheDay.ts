import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'
import { getVerseOfTheDayDataset } from '@/features/bible/lib/offlineBibleDb'
import {
  cancelVerseOfTheDayDownload,
  downloadVerseOfTheDayDataset,
  getVerseOfTheDaySyncState,
  isVerseOfTheDaySupported,
  removeVerseOfTheDayDataset,
  resolveVerseOfTheDay,
  setVerseOfTheDayEnabled,
  subscribeVerseOfTheDaySync,
  VERSE_OF_THE_DAY_DATASET_QUERY_KEY,
} from '@/features/bible/lib/verseOfTheDay'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'

/**
 * Exposes Verse of the Day add-on dataset state, toggle controls, and today's
 * deterministically picked offline verse via TanStack Query.
 */
export function useVerseOfTheDay(options?: { resolveToday?: boolean }) {
  const resolveToday = options?.resolveToday ?? false
  const todayKey = useTodayDateKey()
  const { isReady: offlineBibleReady } = useOfflineBible()
  const sync = useSyncExternalStore(subscribeVerseOfTheDaySync, getVerseOfTheDaySyncState)

  const datasetQuery = useQuery({
    queryKey: VERSE_OF_THE_DAY_DATASET_QUERY_KEY,
    queryFn: getVerseOfTheDayDataset,
    staleTime: Infinity,
    gcTime: Infinity,
  })

  const dataset = datasetQuery.data ?? null
  const isDownloading = sync.phase === 'downloading'
  const isClearing = sync.phase === 'clearing'
  const isBusy = isDownloading || isClearing
  const isDownloaded = dataset !== null && !isDownloading && !isClearing
  const isEnabled = sync.enabled
  const isActive = offlineBibleReady && isDownloaded && isEnabled
  const isSupported = isVerseOfTheDaySupported()

  const todayVerseQuery = useQuery({
    queryKey: ['verse-of-the-day-entry', todayKey, dataset?.downloadedAt ?? 0],
    queryFn: () => resolveVerseOfTheDay(todayKey, dataset),
    enabled: resolveToday && isActive,
    staleTime: Infinity,
    gcTime: 1000 * 60 * 60 * 12,
  })

  return {
    todayKey,
    dataset,
    isLoadingDataset: datasetQuery.isPending,
    offlineBibleReady,
    isDownloaded,
    isEnabled,
    isActive,
    isSupported,
    isDownloading,
    isClearing,
    isBusy,
    sync,
    todayVerse: todayVerseQuery.data ?? null,
    isLoadingVerse: todayVerseQuery.isPending && isActive,
    verseError:
      todayVerseQuery.error instanceof Error ? todayVerseQuery.error.message : null,
    enable: async () => {
      if (dataset) {
        setVerseOfTheDayEnabled(true)
      } else {
        await downloadVerseOfTheDayDataset()
      }
    },
    disable: () => setVerseOfTheDayEnabled(false),
    refresh: () => downloadVerseOfTheDayDataset({ rebuild: true }),
    remove: removeVerseOfTheDayDataset,
    cancel: cancelVerseOfTheDayDownload,
  }
}
