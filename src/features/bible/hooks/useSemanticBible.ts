import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  DEFAULT_OFFLINE_TRANSLATION,
  getSemanticIndexSummary,
  SEMANTIC_INDEX_VERSION,
} from '@/features/bible/lib/offlineBibleDb'
import {
  cancelSemanticIndexDownload,
  disableSemanticReranker,
  enableSemanticReranker,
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
  const isDownloading = sync.operation === 'downloading'
  const isWarming = sync.operation === 'warming'
  const isClearing = sync.operation === 'clearing'
  const isBusy = isDownloading || isWarming || isClearing
  const isDownloaded = summary !== null && !isDownloading && !isClearing
  const needsUpdate = Boolean(isDownloaded && summary && summary.version < SEMANTIC_INDEX_VERSION)
  const isSupported = isSemanticSearchSupported()

  return {
    summary,
    isLoadingSummary: summaryQuery.isPending,
    isDownloaded,
    needsUpdate,
    engineReady: sync.engineReady,
    backend: sync.backend,
    rerankerEnabled: sync.rerankerEnabled,
    rerankerReady: sync.rerankerReady,
    rerankerLoading: sync.rerankerLoading,
    rerankerError: sync.rerankerError,
    isSupported,
    isDownloading,
    isWarming,
    isClearing,
    isBusy,
    sync,
    startDownload: () => startSemanticIndexDownload(),
    rebuildIndex: () => startSemanticIndexDownload({ rebuild: true }),
    warmEngine: warmSemanticSearchEngine,
    enableReranker: enableSemanticReranker,
    disableReranker: disableSemanticReranker,
    cancelDownload: cancelSemanticIndexDownload,
    removeIndex: removeSemanticIndexData,
  }
}
