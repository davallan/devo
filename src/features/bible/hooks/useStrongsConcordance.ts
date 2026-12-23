import { useSyncExternalStore } from 'react'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'
import { STRONGS_INDEX_VERSION } from '@/features/bible/lib/offlineBibleDb'
import {
  cancelStrongsDownload,
  getStrongsSyncState,
  isStrongsSupported,
  removeStrongsData,
  startStrongsDownload,
  subscribeStrongsSync,
} from '@/features/bible/lib/strongsSync'

/**
 * Exposes installation state, live progress, and lifecycle controls for the optional
 * offline BSB Strong's Concordance & Hebrew/Greek lexicon add-on.
 */
export function useStrongsConcordance() {
  const { meta, isReady: offlineBibleReady } = useOfflineBible()
  const sync = useSyncExternalStore(subscribeStrongsSync, getStrongsSyncState)

  const isBusy = sync.phase !== 'idle'
  const isReady = offlineBibleReady && Boolean(meta?.strongsReady) && !isBusy
  const needsUpdate = Boolean(
    isReady &&
      meta?.strongsVersion !== undefined &&
      meta.strongsVersion < STRONGS_INDEX_VERSION,
  )

  return {
    offlineBibleReady,
    isReady,
    needsUpdate,
    isSupported: isStrongsSupported(),
    isBusy,
    sync,
    lexiconCount: meta?.strongsLexiconCount ?? null,
    byteLength: meta?.strongsByteLength ?? null,
    downloadedAt: meta?.strongsDownloadedAt ?? null,
    startDownload: startStrongsDownload,
    rebuildIndex: startStrongsDownload,
    cancelDownload: cancelStrongsDownload,
    removeData: removeStrongsData,
  }
}
