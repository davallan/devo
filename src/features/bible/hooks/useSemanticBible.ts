import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  DEFAULT_OFFLINE_TRANSLATION,
  getSemanticIndexSummary,
  SEMANTIC_INDEX_VERSION,
} from '@/features/bible/lib/offlineBibleDb'
import {
  cancelSemanticIndexDownload,
  getSemanticSyncState,
  isSemanticSearchSupported,
  removeSemanticIndexData,
  SEMANTIC_BIBLE_META_QUERY_KEY,
  startSemanticIndexDownload,
  subscribeSemanticSync,
  warmSemanticSearchEngine,
} from '@/features/bible/lib/semanticSearchSync'

/**
 * Exposes persisted semantic index metadata (via TanStack Query) alongside live
 * worker download/model-loading progress and lifecycle controls.
 */
export function useSemanticBible() {
  const sync = useSyncExternalStore(subscribeSemanticSync, getSemanticSyncState)

  const summaryQuery = useQuery({
    queryKey: SEMANTIC_BIBLE_META_QUERY_KEY,
    queryFn: () => getSemanticIndexSummary(DEFAULT_OFFLINE_TRANSLATION),
    staleTime: Infinity,
    gcTime: Infinity,
  })

  const summary = summaryQuery.data ?? null
  const isBusy =
    sync.phase === 'downloading-vectors' ||
    sync.phase === 'loading-model' ||
    sync.phase === 'indexing' ||
    sync.phase === 'clearing'
  const isDownloaded = !isBusy && summary !== null
  const needsUpdate = Boolean(isDownloaded && summary && summary.version < SEMANTIC_INDEX_VERSION)
  const isSupported = isSemanticSearchSupported()

  return {
    summary,
    isLoadingSummary: summaryQuery.isPending,
    isDownloaded,
    needsUpdate,
    engineReady: sync.engineReady,
    backend: sync.backend,
    isSupported,
    isBusy,
    sync,
    startDownload: () => startSemanticIndexDownload(),
    rebuildIndex: () => startSemanticIndexDownload({ rebuild: true }),
    warmEngine: warmSemanticSearchEngine,
    cancelDownload: cancelSemanticIndexDownload,
    removeIndex: removeSemanticIndexData,
  }
}
