import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getBibleGraphDirectory } from '@/features/bible/lib/offlineBibleDb'
import {
  BIBLE_GRAPH_DIRECTORY_QUERY_KEY,
  type BibleGraphEntityType,
  cancelBibleGraphDownload,
  downloadBibleGraphDirectory,
  fetchTheographicChapter,
  fetchTheographicEntity,
  getBibleGraphSyncState,
  isBibleGraphSupported,
  removeBibleGraphData,
  setBibleGraphEnabled,
  subscribeBibleGraphSync,
} from '@/features/bible/lib/theographicApi'

/**
 * Exposes Bible Graph Data (Theographic) add-on state, offline directory index,
 * and download/toggle/remove lifecycle controls via TanStack Query.
 */
export function useBibleGraph() {
  const sync = useSyncExternalStore(subscribeBibleGraphSync, getBibleGraphSyncState)

  const directoryQuery = useQuery({
    queryKey: BIBLE_GRAPH_DIRECTORY_QUERY_KEY,
    queryFn: getBibleGraphDirectory,
    staleTime: Infinity,
    gcTime: Infinity,
  })

  const directory = directoryQuery.data ?? null
  const isDownloading = sync.phase === 'downloading'
  const isClearing = sync.phase === 'clearing'
  const isBusy = isDownloading || isClearing
  const isDownloaded = directory !== null && !isDownloading && !isClearing
  const isEnabled = sync.enabled
  const isActive = isDownloaded && isEnabled
  const isSupported = isBibleGraphSupported()

  return {
    directory,
    isLoadingDirectory: directoryQuery.isPending,
    isDownloaded,
    isEnabled,
    isActive,
    isSupported,
    isDownloading,
    isClearing,
    isBusy,
    sync,
    enable: async () => {
      if (directory) {
        setBibleGraphEnabled(true)
      } else {
        await downloadBibleGraphDirectory()
      }
    },
    disable: () => setBibleGraphEnabled(false),
    refresh: () => downloadBibleGraphDirectory({ rebuild: true }),
    remove: removeBibleGraphData,
    cancel: cancelBibleGraphDownload,
  }
}

/** Loads People, Places, and Events for a single Bible chapter when Bible Graph Data is active. */
export function useTheographicChapter(bookId: string, chapter: number, enabled: boolean) {
  return useQuery({
    queryKey: ['bible-graph-chapter', bookId.toUpperCase(), chapter],
    queryFn: () => fetchTheographicChapter(bookId, chapter),
    enabled: enabled && Boolean(bookId) && chapter >= 1,
    staleTime: 1000 * 60 * 60 * 24,
    gcTime: 1000 * 60 * 60 * 24,
  })
}

/** Loads detailed metadata for a single Person, Place, Event, or People Group. */
export function useTheographicEntity(
  type: BibleGraphEntityType,
  id: string,
  enabled = true,
) {
  return useQuery({
    queryKey: ['bible-graph-entity', type, id],
    queryFn: () => fetchTheographicEntity(type, id),
    enabled: enabled && Boolean(id),
    staleTime: 1000 * 60 * 60 * 24,
    gcTime: 1000 * 60 * 60 * 24,
  })
}
