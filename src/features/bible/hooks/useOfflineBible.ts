import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  DEFAULT_OFFLINE_TRANSLATION,
  getCachedChapterCount,
  getOfflineMeta,
  isIndexedDbAvailable,
  OFFLINE_BIBLE_SCHEMA_VERSION,
} from '@/features/bible/lib/offlineBibleDb'
import {
  cancelOfflineBibleDownload,
  getOfflineBibleSyncState,
  OFFLINE_BIBLE_CHAPTER_COUNT_QUERY_KEY,
  OFFLINE_BIBLE_META_QUERY_KEY,
  rebuildOfflineBible,
  removeOfflineBibleDatabase,
  startOfflineBibleDownload,
  subscribeOfflineBibleSync,
} from '@/features/bible/lib/offlineBibleSync'

/**
 * Exposes persisted offline BSB metadata (via TanStack Query) alongside live
 * background download/indexing progress and database management actions.
 */
export function useOfflineBible() {
  const sync = useSyncExternalStore(subscribeOfflineBibleSync, getOfflineBibleSyncState)

  const metaQuery = useQuery({
    queryKey: OFFLINE_BIBLE_META_QUERY_KEY,
    queryFn: () => getOfflineMeta(DEFAULT_OFFLINE_TRANSLATION),
    staleTime: Infinity,
    gcTime: Infinity,
  })

  const chapterCountQuery = useQuery({
    queryKey: OFFLINE_BIBLE_CHAPTER_COUNT_QUERY_KEY,
    queryFn: getCachedChapterCount,
    staleTime: 1000 * 30,
  })

  const meta = metaQuery.data
  const cachedChapterCount = chapterCountQuery.data ?? 0
  const isBusy =
    sync.phase === 'downloading' || sync.phase === 'indexing' || sync.phase === 'clearing'
  const isReady = !isBusy && meta?.status === 'ready'
  const needsRebuild = Boolean(
    isReady && meta && meta.schemaVersion < OFFLINE_BIBLE_SCHEMA_VERSION,
  )
  const hasStoredData = isReady || cachedChapterCount > 0 || Boolean(meta && meta.status !== 'idle')
  const isSupported = isIndexedDbAvailable() && typeof Worker !== 'undefined'

  return {
    meta,
    cachedChapterCount,
    isLoadingMeta: metaQuery.isPending,
    isReady,
    needsRebuild,
    hasStoredData,
    isSupported,
    isBusy,
    sync,
    startDownload: () => startOfflineBibleDownload(),
    rebuildDatabase: rebuildOfflineBible,
    cancelDownload: cancelOfflineBibleDownload,
    removeDatabase: removeOfflineBibleDatabase,
  }
}
