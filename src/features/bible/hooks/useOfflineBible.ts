import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  DEFAULT_OFFLINE_TRANSLATION,
  getOfflineMeta,
  isIndexedDbAvailable,
} from '@/features/bible/lib/offlineBibleDb'
import {
  cancelOfflineBibleDownload,
  clearOfflineBible,
  getOfflineBibleSyncState,
  OFFLINE_BIBLE_META_QUERY_KEY,
  startOfflineBibleDownload,
  subscribeOfflineBibleSync,
} from '@/features/bible/lib/offlineBibleSync'

/**
 * Exposes persisted offline BSB metadata (via TanStack Query) alongside live
 * background download/indexing progress and actions.
 */
export function useOfflineBible() {
  const sync = useSyncExternalStore(subscribeOfflineBibleSync, getOfflineBibleSyncState)

  const metaQuery = useQuery({
    queryKey: OFFLINE_BIBLE_META_QUERY_KEY,
    queryFn: () => getOfflineMeta(DEFAULT_OFFLINE_TRANSLATION),
    staleTime: Infinity,
    gcTime: Infinity,
  })

  const meta = metaQuery.data
  const isBusy =
    sync.phase === 'downloading' || sync.phase === 'indexing' || sync.phase === 'clearing'
  const isReady = !isBusy && meta?.status === 'ready'
  const isSupported = isIndexedDbAvailable() && typeof Worker !== 'undefined'

  return {
    meta,
    isLoadingMeta: metaQuery.isPending,
    isReady,
    isSupported,
    isBusy,
    sync,
    startDownload: startOfflineBibleDownload,
    cancelDownload: cancelOfflineBibleDownload,
    clearOffline: clearOfflineBible,
  }
}
